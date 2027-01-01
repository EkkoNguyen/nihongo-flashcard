import { defineConfig, devices } from "@playwright/test";
import { randomUUID } from "node:crypto";

const databaseName = `browser_${randomUUID().replaceAll("-", "")}_test`;
process.env.MVP_BROWSER_DATABASE = databaseName;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  globalTeardown: "./e2e/teardown.ts",
  use: {
    baseURL: "http://127.0.0.1:15173",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    {
      name: "mobile",
      use: { ...devices["iPhone 13"], defaultBrowserType: "chromium" },
    },
  ],
  webServer: [
    {
      // Keep the API running even if a separate build touches shared output.
      command:
        "pnpm --filter @nihongo/shared build && pnpm --filter @nihongo/api exec tsx src/server.ts",
      url: "http://127.0.0.1:13000/health",
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        NODE_ENV: "test",
        OBOE_PREVIEW_MAIL: "1",
        EMAIL_FROM: "",
        BREVO_API_KEY: "",
        BREVO_FROM: "",
        EMAIL_PROVIDER: "resend",
        EMAIL_API_KEY: "",
        API_HOST: "127.0.0.1",
        API_PORT: "13000",
        MONGODB_URI: "mongodb://127.0.0.1:27017",
        MONGODB_DATABASE: databaseName,
        BETTER_AUTH_SECRET: "browser-test-only-secret-12345678901234567890",
        BETTER_AUTH_URL: "http://127.0.0.1:13000",
        WEB_ORIGIN: "http://127.0.0.1:15173",
      },
    },
    {
      command:
        "pnpm --filter @nihongo/web exec vite --host 127.0.0.1 --port 15173",
      url: "http://127.0.0.1:15173",
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        VITE_API_BASE_URL: "http://127.0.0.1:13000",
        WEB_ORIGIN: "http://127.0.0.1:15173",
      },
    },
  ],
});
