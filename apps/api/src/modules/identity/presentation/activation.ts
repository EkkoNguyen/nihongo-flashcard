import { DeliveryFailure } from "../../../emailDelivery.js";
import { createHmac, randomBytes, randomInt } from "node:crypto";
import { fromNodeHeaders } from "better-auth/node";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { isIP } from "node:net";
import { type Db, MongoServerError } from "mongodb";
import { z } from "zod";
import { config } from "../../../config.js";
import type { Auth } from "./auth.js";
import {
  carryGuestSessions,
  handoffSchema,
  resolveHandoff,
} from "../../study/application/guestHandoff.js";

export type ActivationMail = (data: {
  email: string;
  url: string;
  code: string;
}) => Promise<void>;
const minute = 60000;
const hour = 60 * minute;
const key = () => randomBytes(32).toString("hex");
const digest = (input: string) =>
  createHmac("sha256", config.BETTER_AUTH_SECRET!).update(input).digest("hex");
const handle = z.string().regex(/^[a-f0-9]{64}$/);
const identity = z.object({ id: handle });
const signup = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  name: z.string().trim().min(1).max(100),
});
const completion = identity.extend({
  password: z.string().min(8).max(128),
  code: z
    .string()
    .regex(/^\d{6}$/)
    .optional(),
  link: handle.optional(),
  handoff: handoffSchema.optional(),
});
type Pending = {
  _id: string;
  id: string;
  email: string;
  name: string;
  state: "pending" | "consumed" | "cancelled";
  codeDigest: string;
  linkDigest: string;
  attempts: number;
  retryAt: Date;
  codeUntil: Date;
  expiresAt: Date;
};

const invalid = (reply: FastifyReply) =>
  reply.code(400).send({ error: "INVALID_PROOF" });
const inactive = (reply: FastifyReply) =>
  reply.code(409).send({ error: "INACTIVE" });
const limited = (reply: FastifyReply, retryAt: Date) =>
  reply.code(429).send({ error: "RATE_LIMITED", retryAt });
const summary = (p: Pending) => ({
  id: p.id,
  email: p.email,
  retryAt: p.retryAt,
  codeUntil: p.codeUntil,
  expiresAt: p.expiresAt,
  attemptsLeft: Math.max(0, 5 - p.attempts),
  now: new Date(),
});

export function registerActivation(app: FastifyInstance, auth: Auth, db: Db) {
  function clientIp(request: FastifyRequest) {
    const ip = request.headers["x-oboe-ip"];
    return config.OBOE_ORIGIN_SECRET && typeof ip === "string" && isIP(ip)
      ? ip
      : request.ip;
  }
  const pending = db.collection<Pending>("activationRequests");
  const limits = db.collection<{ _id: string; count: number; expiresAt: Date }>(
    "activationRequests",
  );
  const preview =
    config.NODE_ENV === "test" &&
    process.env.OBOE_PREVIEW_MAIL === "1" &&
    config.API_HOST === "127.0.0.1" &&
    new URL(config.WEB_ORIGIN).hostname === "127.0.0.1" &&
    /^mongodb:\/\/(127\.0\.0\.1|localhost)(:27017)?\/?$/.test(
      config.MONGODB_URI ?? "",
    ) &&
    /^(browser_[a-f0-9]{32}_test|oboe_guest_preview)$/.test(db.databaseName);
  async function allow(bucket: string, max: number, now: Date) {
    const _id = "limit:" + digest(bucket);
    try {
      await limits.updateOne(
        { _id, expiresAt: { $lte: now } },
        { $set: { count: 0, expiresAt: new Date(now.getTime() + hour) } },
        { upsert: true },
      );
    } catch (e) {
      if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
    }
    const result = await limits.updateOne(
      { _id, count: { $lt: max } },
      { $inc: { count: 1 } },
    );
    if (result.modifiedCount) return null;
    return (
      (await limits.findOne({ _id }))?.expiresAt ??
      new Date(now.getTime() + hour)
    );
  }
  async function issue(
    input: { email: string; name: string },
    ip: string,
    reply: FastifyReply,
    prior?: Pending,
  ) {
    const { email, name } = input;
    const sample = preview && email.endsWith("@example.test");
    if (!auth.activationMail && !sample)
      return reply.code(503).send({ error: "MAIL_UNAVAILABLE" });
    const now = new Date();
    const _id = "pending:" + digest(email);
    const current = prior ?? (await pending.findOne({ _id }));
    if (current && current.retryAt > now)
      return limited(reply, current.retryAt);
    const until =
      (await allow("ip:" + ip, 60, now)) ??
      (await allow("address:" + email, 5, now));
    if (until) return limited(reply, until);
    const code = String(randomInt(1_000_000)).padStart(6, "0");
    const link = key();
    const id = key();
    const row: Pending = {
      _id,
      id,
      email,
      name,
      state: "pending",
      codeDigest: digest(id + code),
      linkDigest: digest(id + link),
      attempts: 0,
      retryAt: new Date(+now + minute),
      codeUntil: new Date(+now + 10 * minute),
      expiresAt: new Date(+now + 24 * hour),
    };
    try {
      if (current) {
        const changed = await pending.replaceOne(
          { _id, id: current.id, state: current.state, retryAt: { $lte: now } },
          row,
        );
        if (!changed.modifiedCount) return inactive(reply);
      } else await pending.insertOne(row);
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000)
        return limited(reply, row.retryAt);
      throw e;
    }
    const url = new URL("/activate#activate=" + link, config.WEB_ORIGIN).href;
    if (!sample) {
      try {
        await auth.activationMail!({ email, code, url });
      } catch (error) {
        const retryAt = new Date(Date.now() + minute);
        app.log.warn(
          {
            requestId: reply.request.id,
            operation: prior ? "resend" : "signup",
            ...(error instanceof DeliveryFailure
              ? {
                  provider: error.provider,
                  status: error.status,
                  reason: error.reason,
                }
              : { reason: "transport" }),
          },
          "Activation mail unavailable",
        );
        if (current)
          await pending.replaceOne(
            { id, state: "pending" },
            { ...current, retryAt },
          );
        else
          await pending.updateOne(
            { id, state: "pending" },
            { $set: { state: "cancelled", retryAt, expiresAt: retryAt } },
          );
        return reply
          .header("retry-after", "60")
          .code(503)
          .send({ error: "MAIL_UNAVAILABLE", retryAt });
      }
    }
    return reply
      .code(202)
      .send({ ...summary(row), ...(sample ? { preview: { code, url } } : {}) });
  }
  const options = { logLevel: "silent" as const, bodyLimit: 16384 };
  app.post("/api/auth/sign-up/email", options, async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const body = signup.safeParse(req.body);
    if (!body.success) return invalid(reply);
    return issue(body.data, clientIp(req), reply);
  });
  for (const action of ["status", "resend", "cancel"]) {
    app.post("/api/activation/" + action, options, async (req, reply) => {
      reply.header("Cache-Control", "no-store");
      const body = identity.safeParse(req.body);
      if (!body.success) return invalid(reply);
      const filter = {
        id: body.data.id,
        state: "pending" as const,
        expiresAt: { $gt: new Date() },
      };
      if (action === "cancel") {
        const result = await pending.updateOne(filter, {
          $set: { state: "cancelled" },
        });
        return result.modifiedCount ? reply.code(204).send() : inactive(reply);
      }
      const current = await pending.findOne(filter);
      if (!current) return inactive(reply);
      if (action === "resend")
        return issue(current, clientIp(req), reply, current);
      return summary(current);
    });
  }

  app.post("/api/activation/complete", options, async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const data = completion.safeParse(req.body);
    if (!data.success) return invalid(reply);
    const { id, code, link, password } = data.data;
    let items;
    try {
      items = data.data.handoff ? resolveHandoff(data.data.handoff) : undefined;
    } catch {
      return reply.status(400).send({ error: "INVALID_GUEST_PROGRESS" });
    }
    if (Boolean(code) === Boolean(link)) return invalid(reply);
    const headers = fromNodeHeaders(req.headers);
    if (await auth.api.getSession({ headers })) return inactive(reply);
    const now = new Date();
    const filter = { id, state: "pending" as const, expiresAt: { $gt: now } };
    const proof = link
      ? { linkDigest: digest(id + link) }
      : {
          codeDigest: digest(id + code),
          codeUntil: { $gt: now },
          attempts: { $lt: 5 },
        };
    const accepted = await pending.findOneAndUpdate(
      { ...filter, ...proof },
      { $set: { state: "consumed" } },
      { returnDocument: "before" },
    );
    if (!accepted) {
      if (code)
        await pending.updateOne(
          { ...filter, attempts: { $lt: 5 }, codeUntil: { $gt: now } },
          { $inc: { attempts: 1 } },
        );
      return (await pending.findOne(filter)) ? invalid(reply) : inactive(reply);
    }
    const { email, name } = accepted;
    const existing = () =>
      reply.code(422).send({ code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" });
    if (await db.collection("user").findOne({ email })) return existing();
    const result = await auth.createActivatedUser(name, email, password);
    if (!result.user.emailVerified) return existing();
    let linked;
    if (items) {
      try {
        linked = await carryGuestSessions(db, result.user.id, items);
      } catch {
        return reply.status(503).send({ error: "IMPORT_FAILED" });
      }
    }
    const login = await auth.api.signInEmail({
      headers,
      body: { email, password },
      asResponse: true,
    });
    if (!login.ok) return reply.code(409).send({ error: "SIGN_IN_REQUIRED" });
    reply.header("set-cookie", login.headers.getSetCookie());
    return { user: result.user, linked };
  });
}
