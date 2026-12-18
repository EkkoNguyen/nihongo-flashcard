import { fromNodeHeaders } from "better-auth/node";
import type { FastifyInstance } from "fastify";
import type { Auth } from "./auth.js";
export function requireSession(routes: FastifyInstance, auth: Auth) {
  routes.addHook("preHandler", async (request, reply) => {
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(request.headers),
    });
    if (!session) return reply.status(401).send({ error: "UNAUTHORIZED" });
    request.userId = session.user.id;
  });
}
declare module "fastify" {
  interface FastifyRequest {
    userId: string;
  }
}
