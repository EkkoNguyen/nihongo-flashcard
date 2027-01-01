import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe } from "vitest";
import { MongoClient } from "mongodb";
import type { FastifyInstance, LightMyRequestResponse } from "fastify";

const mongoUri = process.env.MVP_TEST_MONGODB_URI;
if (
  mongoUri &&
  !/^mongodb:\/\/(localhost|127\.0\.0\.1)(:27017)?\/?$/.test(mongoUri)
) {
  throw new Error("MVP integration tests require the local MongoDB instance.");
}

export function describeApi(name: string, suite: () => void) {
  describe.skipIf(!mongoUri)(name, suite);
}
export function useTestApp() {
  const databaseName = `mvp_${randomUUID().replaceAll("-", "")}_test`;
  let client: MongoClient;
  let app: FastifyInstance;
  let recoveryUrl = "";
  const media = new Map<string, Buffer>();
  const failDelivery = new Set<string>();
  const mail = new Map<string, { url: string; code: string }>();

  beforeAll(async () => {
    process.env.BETTER_AUTH_SECRET =
      "local-test-only-secret-12345678901234567890";
    process.env.BETTER_AUTH_URL = "http://localhost:3000";
    process.env.WEB_ORIGIN = "http://localhost:5173";
    client = new MongoClient(mongoUri!);
    await client.connect();
    const { createAuth } =
      await import("../modules/identity/presentation/auth.js");
    const { createApp } = await import("../app.js");
    const { setupProductCollections } = await import("../db/schema.js");
    const db = client.db(databaseName);
    await setupProductCollections(db);
    app = await createApp({
      auth: createAuth(
        db,
        async ({ url }) => {
          recoveryUrl = url;
        },
        undefined,
        async ({ email, url, code }) => {
          if (failDelivery.has(email)) throw new Error("mail offline");
          mail.set(email, { url, code });
        },
      ),
      db,
      mediaStore: {
        async put(data) {
          const key = randomUUID();
          media.set(key, data);
          return key;
        },
        async get(key) {
          const data = media.get(key);
          if (!data) throw new Error("Missing audio");
          return data;
        },
        async delete(key) {
          media.delete(key);
        },
      },
      logger: false,
    });
  });

  afterAll(async () => {
    await app?.close();
    if (client) {
      await client.db(databaseName).dropDatabase();
      await client.close();
    }
  });

  return {
    mail,
    failDelivery,
    async register(options: {
      method: "POST";
      url: string;
      headers: Record<string, string>;
      payload: { name?: string; email: string; password: string };
    }): Promise<LightMyRequestResponse> {
      const response = await app.inject(options);
      if (response.statusCode !== 202) return response;
      const { email, password } = options.payload;
      return app.inject({
        url: "/api/activation/complete",
        method: "POST",
        headers: options.headers,
        payload: {
          id: response.json().id,
          code: mail.get(email.toLowerCase())?.code,
          password,
        },
      });
    },
    get app() {
      return app;
    },
    get db() {
      return client.db(databaseName);
    },
    media,
    get recoveryUrl() {
      return recoveryUrl;
    },
    set recoveryUrl(value: string) {
      recoveryUrl = value;
    },
  };
}
