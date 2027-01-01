import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/node_modules/**",
      "**/.wrangler/**",
      "coverage/**",
      "test-results/**",
      "playwright-report/**",
      ".agents/**",
      ".codex/**",
      ".superpowers/brainstorm/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{js,mjs,cjs}"],
    languageOptions: { globals: globals.node },
  },
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
  },
  {
    files: ["packages/shared/src/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "react",
                "react/*",
                "react-dom",
                "react-dom/*",
                "fastify",
                "@fastify/*",
                "mongodb",
                "mongodb/*",
                "**/apps/**",
                "@nihongo/api",
                "@nihongo/web",
              ],
              message:
                "Shared contracts must work in both the browser and the API.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["apps/web/src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "fastify",
                "@fastify/*",
                "mongodb",
                "mongodb/*",
                "@nihongo/api",
                "@nihongo/api/*",
                "**/api/src/**",
              ],
              message:
                "Use the API client and shared contracts instead of server internals.",
            },
          ],
        },
      ],
    },
  },
  {
    files: [
      "apps/api/src/modules/*/domain/**/*.ts",
      "apps/api/src/modules/*/application/**/*.ts",
    ],
    // Existing adapters need a separate migration before the same rule can cover them.
    ignores: [
      "apps/api/src/modules/study/application/guestHandoff.ts",
      "apps/api/src/modules/decks/application/copyStarter.ts",
      "apps/api/src/modules/planning/application/reminderJob.ts",
      "apps/api/src/modules/planning/application/reminderJob.test.ts",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "fastify",
                "fastify/*",
                "@fastify/*",
                "mongodb",
                "mongodb/*",
                "**/presentation/**",
                "**/infrastructure/**",
              ],
              message:
                "Keep HTTP and database adapters outside domain and use cases.",
            },
          ],
        },
      ],
    },
  },
);
