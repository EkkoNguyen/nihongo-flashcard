import tseslint from "typescript-eslint";
import { ESLint } from "eslint";
import assert from "node:assert/strict";

const rules = [
  {
    path: "apps/web/src/features/home/example.tsx",
    forbidden: [
      "@nihongo/api",
      "mongodb",
      "fastify",
      "../../../../api/src/app.js",
    ],
    allowed: ["react", "@nihongo/shared"],
  },
  {
    path: "packages/shared/src/example.ts",
    forbidden: ["fastify", "react", "mongodb", "../../../apps/web/src/main.js"],
    allowed: ["./study.js"],
  },
  ...["domain", "application"].map((layer) => ({
    path: `apps/api/src/modules/review/${layer}/example.ts`,
    forbidden: [
      "fastify",
      "mongodb",
      "../presentation/test.js",
      "../infrastructure/db.js",
    ],
    allowed: [layer === "domain" ? "@nihongo/shared" : "../domain/test.js"],
  })),
];

// These synthetic paths have no TypeScript program. Check the import
// restrictions independently, then exercise typed rules on a real project file.
const lint = new ESLint({
  overrideConfig: tseslint.configs.disableTypeChecked,
});
let checked = 0;
for (const { path, forbidden, allowed } of rules) {
  for (const dependency of [...forbidden, ...allowed]) {
    const [result] = await lint.lintText(`import "${dependency}";`, {
      filePath: path,
    });
    const expected = forbidden.includes(dependency)
      ? ["no-restricted-imports"]
      : [];
    assert.deepEqual(
      result.messages.map((m) => m.ruleId),
      expected,
      `${path} importing ${dependency}`,
    );
    checked++;
  }
}
console.log(`${checked} import boundary checks passed.`);
// In CI, single-run inference reads the real file from disk and ignores the
// input passed to lintText. Only the in-memory regression probe needs overlays.
const probe = new ESLint({
  overrideConfig: {
    languageOptions: {
      parserOptions: { disallowAutomaticSingleRunInference: true },
    },
  },
});
const [typed] = await probe.lintText("Promise.resolve(1);", {
  filePath: "e2e/journey.spec.ts",
});
assert.deepEqual(
  typed.messages.map((m) => m.ruleId),
  ["@typescript-eslint/no-floating-promises"],
);
console.log("Unobserved promise detection passed.");
