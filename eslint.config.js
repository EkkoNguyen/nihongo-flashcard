import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/node_modules/**",
      "coverage/**",
      "test-results/**",
      "playwright-report/**",
      ".agents/**",
      ".codex/**",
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
    files: [
      "apps/api/src/modules/*/domain/**/*.ts",
      "apps/api/src/modules/review/application/**/*.ts",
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
                "Keep HTTP and database adapters outside domain and review use cases.",
            },
          ],
        },
      ],
    },
  },
);
