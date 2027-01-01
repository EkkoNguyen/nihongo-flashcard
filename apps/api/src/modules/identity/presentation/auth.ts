import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { betterAuth } from "better-auth";
import { fromNodeHeaders } from "better-auth/node";
import type { FastifyInstance } from "fastify";
import { MongoServerError, type Db } from "mongodb";
import { createHash, randomUUID } from "node:crypto";
import { config } from "../../../config.js";
import {
  createEmailSender,
  resolveEmailConfig,
} from "../../../emailDelivery.js";
import { authEmail } from "../infrastructure/authEmail.js";
import { registerActivation, type ActivationMail } from "./activation.js";
import { AsyncLocalStorage } from "node:async_hooks";

type ResetMail = (input: { email: string; url: string }) => Promise<void>;

export const createAuth = (
  db: Db,
  sendResetMail?: ResetMail,
  sendVerificationMail?: ResetMail,
  sendActivationMail?: ActivationMail,
) => {
  if (!config.BETTER_AUTH_SECRET) {
    throw new Error("BETTER_AUTH_SECRET must contain at least 32 characters.");
  }
  const mailConfig =
    config.NODE_ENV === "test" ? undefined : resolveEmailConfig(config);
  const delivery = mailConfig ? createEmailSender(mailConfig) : undefined;
  const sendMail =
    sendResetMail ??
    (delivery
      ? async ({ email, url }: { email: string; url: string }) =>
          delivery({
            email,
            ...authEmail("reset", url),
          })
      : undefined);
  const verifyMail =
    sendVerificationMail ??
    (delivery
      ? async ({ email, url }: { email: string; url: string }) =>
          delivery({
            email,
            ...authEmail("verify", url),
          })
      : undefined);
  const approvedAddress = new AsyncLocalStorage<string>();
  const auth = betterAuth({
    database: mongodbAdapter(db),
    secret: config.BETTER_AUTH_SECRET,
    baseURL: config.BETTER_AUTH_URL,
    trustedOrigins: [config.WEB_ORIGIN],
    // The public route only issues a challenge. Only the server calls signUpEmail.
    disabledPaths: ["/sign-up/email"],
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            if (approvedAddress.getStore() !== user.email)
              throw new Error("ACTIVATION_REQUIRED");
            return { data: { ...user, emailVerified: true } };
          },
        },
      },
    },
    ...(verifyMail
      ? {
          emailVerification: {
            sendOnSignUp: false,
            sendOnSignIn: true,
            sendVerificationEmail: async ({
              user,
              url,
            }: {
              user: { email: string };
              url: string;
            }) => {
              const link = new URL(url);
              const callback = link.searchParams.get("callbackURL");
              if (!callback || callback === "/")
                link.searchParams.set("callbackURL", config.WEB_ORIGIN);
              await verifyMail({ email: user.email, url: link.toString() });
            },
          },
        }
      : {}),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      revokeSessionsOnPasswordReset: true,
      onPasswordReset: async ({ user }) => {
        await db.collection("verification").deleteMany({
          identifier: { $regex: "^reset-password:" },
          value: user.id,
        });
      },
      ...(sendMail
        ? {
            sendResetPassword: async ({ user, url }) => {
              void sendMail({ email: user.email, url }).catch(() => {
                console.error("Password recovery email could not be sent.");
              });
            },
          }
        : {}),
    },
    advanced: {
      useSecureCookies: config.NODE_ENV === "production",
      ...(config.OBOE_ORIGIN_SECRET
        ? { ipAddress: { ipAddressHeaders: ["x-oboe-ip"] } }
        : {}),
    },
  });
  const activationMail: ActivationMail | undefined =
    sendActivationMail ??
    (delivery
      ? async ({ email, code, url }) =>
          delivery({ email, ...authEmail("verify", url, code) })
      : undefined);
  const createActivatedUser = (name: string, email: string, password: string) =>
    approvedAddress.run(email, () =>
      auth.api.signUpEmail({ body: { name, email, password } }),
    );
  return Object.assign(auth, { activationMail, createActivatedUser });
};

export type Auth = ReturnType<typeof createAuth>;

export const registerAuthRoutes = (
  app: FastifyInstance,
  auth: Auth,
  db?: Db,
) => {
  if (db) registerActivation(app, auth, db);
  app.route({
    method: ["GET", "POST"],
    url: "/api/auth/*",
    logLevel: "silent",
    handler: async (request, reply) => {
      const headers = fromNodeHeaders(request.headers);
      const url = new URL(request.url, config.BETTER_AUTH_URL);
      const body =
        request.method === "POST" && request.body !== undefined
          ? JSON.stringify(request.body)
          : undefined;
      let lock: { id: string; owner: string } | undefined;
      const payload = request.body as { token?: unknown } | undefined;
      const token =
        typeof payload?.token === "string"
          ? payload.token
          : url.searchParams.get("token");
      if (
        db &&
        request.method === "POST" &&
        url.pathname === "/api/auth/reset-password" &&
        token
      ) {
        const verification = await db
          .collection<{ identifier: string; value: string; expiresAt: Date }>(
            "verification",
          )
          .findOne({
            identifier: `reset-password:${token}`,
            expiresAt: { $gt: new Date() },
          });
        if (verification) {
          const id = createHash("sha256")
            .update(verification.value)
            .digest("hex");
          const owner = randomUUID();
          const now = new Date();
          try {
            await db
              .collection<{ _id: string; owner: string; expiresAt: Date }>(
                "passwordResetLocks",
              )
              .updateOne(
                { _id: id, expiresAt: { $lte: now } },
                { $set: { owner, expiresAt: new Date(now.getTime() + 60000) } },
                { upsert: true },
              );
            lock = { id, owner };
          } catch (error) {
            if (error instanceof MongoServerError && error.code === 11000)
              return reply.status(429).send({ error: "RESET_IN_PROGRESS" });
            throw error;
          }
        }
      }
      try {
        const response = await auth.handler(
          new Request(url, { method: request.method, headers, body }),
        );
        reply.status(response.status);
        response.headers.forEach((value, name) => {
          if (name !== "set-cookie") reply.header(name, value);
        });
        const cookies = response.headers.getSetCookie();
        if (cookies.length) reply.header("set-cookie", cookies);
        return reply.send(await response.text());
      } finally {
        if (lock && db)
          await db
            .collection<{ _id: string; owner: string }>("passwordResetLocks")
            .deleteOne({ _id: lock.id, owner: lock.owner })
            .catch(() =>
              request.log.warn("Password reset lock cleanup failed"),
            );
      }
    },
  });
};
