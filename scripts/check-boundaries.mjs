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

const lint = new ESLint();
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
