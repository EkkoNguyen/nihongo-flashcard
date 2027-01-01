import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Integration suites create databases and indexes on the same local mongod.
    maxWorkers: 3,
    exclude: ["**/node_modules/**", "**/dist/**", "**/coverage/**"],
  },
});
