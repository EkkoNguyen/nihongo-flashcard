import cors from "@fastify/cors";
import Fastify, { type FastifyInstance } from "fastify";
import { apiHealthSchema } from "@nihongo/shared";
import { config } from "./config.js";
import { registerAuthRoutes, type Auth } from "./auth.js";
import { registerDeckRoutes } from "./decks.js";
import type { Db } from "mongodb";
import multipart from "@fastify/multipart";
import type { MediaStore } from "./media.js";
import { registerReviewRoutes } from "./reviews.js";
import { registerStudySessions } from "./studySessions.js";
import { resolveEmailConfig } from "./emailDelivery.js";

export type AppOptions = {
  logger?: boolean;
  webOrigin?: string;
  auth?: Auth;
  db?: Db;
  mediaStore?: MediaStore;
};

export const createApp = async (
  options: AppOptions = {},
): Promise<FastifyInstance> => {
  const app = Fastify({
    logger: options.logger ?? config.NODE_ENV !== "test",
    bodyLimit: 1_048_576,
  });

  const allowedWebOrigin = options.webOrigin ?? config.WEB_ORIGIN;
  await app.register(cors, {
    origin: (origin, callback) => {
      callback(null, origin === allowedWebOrigin ? origin : false);
    },
    credentials: true,
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
  });
  await app.register(multipart, {
    limits: { files: 1, fileSize: 5 * 1024 * 1024 },
  });

  app.addHook("onRequest", async (request, reply) => {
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
    registerDeckRoutes(app, options.db, options.auth, options.mediaStore);
    registerReviewRoutes(app, options.db, options.auth);
    registerStudySessions(app, options.db, options.auth);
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

  app.setErrorHandler((error, request, reply) => {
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
