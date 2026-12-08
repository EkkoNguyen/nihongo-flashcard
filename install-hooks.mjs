import { existsSync } from "node:fs";

if (
  !process.env.CI &&
  process.env.HUSKY !== "0" &&
  process.env.NODE_ENV !== "production" &&
  existsSync(".git")
) {
  const { default: husky } = await import("husky");
  const message = husky();
  if (message) throw new Error(message);
}
