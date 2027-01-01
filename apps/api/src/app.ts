import { registerGuestTransfer } from "./modules/study/presentation/guestTransfer.js";
import { registerQueueRoutes } from "./modules/review/presentation/queues.js";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { registerSettingsRoutes } from "./modules/planning/presentation/settings.js";
import cors from "@fastify/cors";
import Fastify, { type FastifyInstance } from "fastify";
import { apiHealthSchema } from "@nihongo/shared";
import { config } from "./config.js";
import {
  registerAuthRoutes,
  type Auth,
} from "./modules/identity/presentation/auth.js";
import { requireSession } from "./modules/identity/presentation/requireSession.js";
import { registerSharingRoutes } from "./modules/community/presentation/sharing.js";
import { registerPublicDecksRoutes } from "./modules/community/presentation/publicDecks.js";
import { registerCardsRoutes } from "./modules/decks/presentation/cards.js";
import { registerImportRoutes } from "./modules/decks/presentation/import.js";
import { registerMediaRoutes } from "./modules/decks/presentation/media.js";
import { registerDecksRoutes } from "./modules/decks/presentation/decks.js";
import type { Db } from "mongodb";
import multipart from "@fastify/multipart";
import type { MediaStore } from "./media.js";
import { registerReviewRoutes } from "./modules/review/presentation/reviews.js";
import { registerStudySessions } from "./modules/study/presentation/studySessions.js";
import { resolveEmailConfig } from "./emailDelivery.js";

export type AppOptions = {
  logger?: boolean;
  originSecret?: string;
  webOrigin?: string;
  auth?: Auth;
  db?: Db;
  mediaStore?: MediaStore;
};

export const createApp = async (
  options: AppOptions = {},
): Promise<FastifyInstance> => {
  const app = Fastify({
    requestIdHeader: false,
    genReqId: () => randomUUID(),
    logger: options.logger ?? config.NODE_ENV !== "test",
    // Authentication URLs can contain single-use tokens.
    logController: new Fastify.LogController({
      disableRequestLogging: config.NODE_ENV === "production",
    }),
    bodyLimit: 1_048_576,
  });

  const allowedWebOrigin = options.webOrigin ?? config.WEB_ORIGIN;
  const originSecret = options.originSecret ?? config.OBOE_ORIGIN_SECRET;
  await app.register(cors, {
    origin: (origin, callback) => {
      callback(null, origin === allowedWebOrigin ? origin : false);
    },
    credentials: true,
    exposedHeaders: ["x-request-id"],
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
  });
  await app.register(multipart, {
    limits: { files: 1, fileSize: 5 * 1024 * 1024 },
  });

  app.addHook("onRequest", async (request, reply) => {
    reply.header("x-request-id", request.id);
    if (originSecret) {
      const path = request.routeOptions.url;
      const publicRead =
        ["GET", "HEAD"].includes(request.method) &&
        (path === "/health" ||
          path === "/ready" ||
          path === "/api/public-decks");
      const proof = request.headers["x-oboe-origin"];
      delete request.headers["x-oboe-origin"];
      if (!publicRead && request.method !== "OPTIONS") {
        if (
          typeof proof !== "string" ||
          Buffer.byteLength(proof) !== Buffer.byteLength(originSecret) ||
          !timingSafeEqual(Buffer.from(proof), Buffer.from(originSecret))
        )
          return reply.code(403).send({ error: "FORBIDDEN" });
        reply.header("cache-control", "private, no-store");
      }
    }
    const origin = request.headers.origin;
    if (
      origin &&
      origin !== allowedWebOrigin &&
      !["GET", "HEAD", "OPTIONS"].includes(request.method)
    ) {
      return reply.status(403).send({ error: "FORBIDDEN" });
    }
  });

  if (options.auth) registerAuthRoutes(app, options.auth, options.db);
  app.get("/api/password-reset-availability", async () => ({
    available: Boolean(resolveEmailConfig(config)),
  }));
  if (options.auth && options.db) {
    const { auth, db, mediaStore } = options;
    registerPublicDecksRoutes(app, db);
    app.register(async (routes) => {
      requireSession(routes, auth);
      registerSharingRoutes(routes, db);
      registerDecksRoutes(routes, db, mediaStore);
      registerCardsRoutes(routes, db, mediaStore);
      registerImportRoutes(routes, db);
      registerMediaRoutes(routes, db, mediaStore);
      registerReviewRoutes(routes, db);
      registerQueueRoutes(routes, db);
      registerSettingsRoutes(routes, db);
      registerStudySessions(routes, db);
      registerGuestTransfer(routes, db);
    });
  }

  app.get(
    "/health",
    {
      schema: { response: { 200: apiHealthSchema } },
    },
    async () => ({
      status: "ok" as const,
      service: "kotoba-loop-api" as const,
      timestamp: new Date().toISOString(),
    }),
  );

  app.get("/ready", async (_request, reply) => {
    reply.header("cache-control", "no-store");
    if (options.auth && options.db) {
      try {
        await options.db.command({ ping: 1 }, { timeoutMS: 2_000 });
        return { status: "ready" };
      } catch {
        // Database errors can include private cluster details.
      }
    }
    return reply.code(503).send({ status: "unavailable" });
  });

  app.addHook("onResponse", async (request, reply) => {
    if (reply.statusCode >= 500)
      request.log.error(
        {
          method: request.method,
          route: request.routeOptions.url,
          status: reply.statusCode,
          elapsedMs: Math.round(reply.elapsedTime),
        },
        "Request failed",
      );
  });
  app.setErrorHandler((error, request, reply) => {
    if (config.NODE_ENV !== "production")
      request.log.error({ err: error }, "Request failed");
    const candidateStatus =
      typeof error === "object" && error !== null && "statusCode" in error
        ? error.statusCode
        : undefined;
    const statusCode =
      typeof candidateStatus === "number" && candidateStatus < 500
        ? candidateStatus
        : 500;
    const message =
      error instanceof Error ? error.message : "An unexpected error occurred.";
    return reply.status(statusCode).send({
      error: statusCode === 500 ? "INTERNAL_SERVER_ERROR" : "BAD_REQUEST",
      message: statusCode === 500 ? "An unexpected error occurred." : message,
    });
  });

  return app;
};
