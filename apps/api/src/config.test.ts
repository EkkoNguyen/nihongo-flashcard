import { describe, expect, it } from "vitest";
import { parseConfig } from "./config.js";

describe("environment configuration", () => {
  it("provides safe local defaults", () => {
    expect(parseConfig({})).toMatchObject({
      NODE_ENV: "development",
      API_HOST: "0.0.0.0",
      API_PORT: 3000,
      WEB_ORIGIN: "http://localhost:5173",
      MONGODB_DATABASE: "kotoba_loop_dev",
    });
  });

  it("rejects invalid ports and non-MongoDB connection URLs", () => {
    expect(() => parseConfig({ API_PORT: "not-a-port" })).toThrow();
    expect(() =>
      parseConfig({ MONGODB_URI: "https://example.invalid/database" }),
    ).toThrow(/MONGODB_URI/);
  });

  it("honors the hosting port and requires explicit production settings", () => {
    const hosted = {
      NODE_ENV: "production",
      PORT: "10000",
      WEB_ORIGIN: "https://study.example.test",
      BETTER_AUTH_URL: "https://study.example.test",
      BETTER_AUTH_SECRET: "x".repeat(48),
      OBOE_ORIGIN_SECRET: "y".repeat(48),
      MONGODB_URI: "mongodb+srv://cluster.example.test/",
      MONGODB_DATABASE: "oboe_pilot",
    };
    expect(parseConfig(hosted).API_PORT).toBe(10000);
    for (const invalid of [
      { MONGODB_URI: undefined },
      { MONGODB_DATABASE: undefined },
      { MONGODB_DATABASE: "oboe_test" },
      { BETTER_AUTH_SECRET: undefined },
      { OBOE_ORIGIN_SECRET: undefined },
      { OBOE_ORIGIN_SECRET: hosted.BETTER_AUTH_SECRET },
      { WEB_ORIGIN: "http://study.example.test" },
      { BETTER_AUTH_URL: "http://localhost:3000" },
      { WEB_ORIGIN: "https://study.example.test/path" },
      { PORT: "65536" },
    ]) {
      expect(() => parseConfig({ ...hosted, ...invalid })).toThrow();
    }
  });

  it("allows only an explicit credential-free startup before Atlas is configured", () => {
    const initial = { NODE_ENV: "production", OBOE_PROVISIONING: "1" };
    expect(parseConfig(initial).MONGODB_URI).toBeUndefined();
    expect(() =>
      parseConfig({ ...initial, BREVO_API_KEY: "private" }),
    ).toThrow();
    expect(() =>
      parseConfig({ ...initial, MONGODB_URI: "mongodb://db" }),
    ).toThrow();
  });
});
