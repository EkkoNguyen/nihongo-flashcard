import { readdir, readFile, writeFile, lstat } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const mode = process.argv.includes("--connected")
  ? "cloudflare-connected"
  : "cloudflare-guest";
const dir = fileURLToPath(
  new URL("../apps/web/dist/" + mode + "/", import.meta.url),
);
const allowed =
  /^(index\.html|favicon\.svg|_headers|assets\/[\w.-]+\.(js|css|woff2)|fonts\/[\w.-]+\.(woff2|txt)|images\/[\w./-]+\.(png|webp|svg)|kanji-strokes\/[\w.-]+\.(json|txt))$/;
const entries = await readdir(dir, { recursive: true });
export const files = new Map();
for (const name of entries) {
  const path = join(dir, name);
  const stat = await lstat(path);
  if (stat.isDirectory()) continue;
  const key = name.replaceAll("\\", "/");
  if (!stat.isFile() || !allowed.test(key) || stat.size > 25 * 1024 * 1024)
    throw new Error("Unexpected Cloudflare asset: " + key);
  if (key === "_headers") continue;
  const data = await readFile(path);
  if (/\.(html|js|css)$/.test(key)) {
    const body = data.toString("utf8");
    if (
      /https?:\/\/(localhost|127\.0\.0\.1)(:|\/)|CLOUDFLARE_API_TOKEN|OBOE_ORIGIN_SECRET|xkeysib-|mongodb(\+srv)?:\/\//i.test(
        body,
      )
    )
      throw new Error("Local API or private configuration in " + key);
  }
  files.set("/" + key, data);
}
if (!files.has("/index.html") || files.size + 1 > 20000)
  throw new Error("Invalid Cloudflare asset set");
export const headerText = `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Content-Security-Policy: default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:
  X-Frame-Options: DENY
`;
await writeFile(join(dir, "_headers"), headerText);
console.log(files.size + " static files verified for " + mode);
