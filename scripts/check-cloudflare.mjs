import { chromium, expect } from "@playwright/test";
import { createServer } from "node:http";
import { extname } from "node:path";
import { once } from "node:events";
import { files, headerText } from "./cloudflare-assets.mjs";

// Serve an immutable copy of the audited guest assets. Never serve the checkout,
// Wrangler's dev endpoints, or new files added after the snapshot.
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".json": "application/json",
  ".txt": "text/plain",
};
const headers = Object.fromEntries(
  headerText
    .trim()
    .split("\n")
    .slice(1)
    .map((line) => [
      line.slice(0, line.indexOf(":")).trim(),
      line.slice(line.indexOf(":") + 1).trim(),
    ]),
);
const server = createServer((req, res) => {
  const key = req.url.split("?")[0];
  const file = files.get(key === "/" ? "/index.html" : key);
  if (!file || !["GET", "HEAD"].includes(req.method)) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, {
    ...headers,
    "Content-Type": types[extname(key)] ?? "text/html; charset=utf-8",
  });
  res.end(file);
});
const keep = process.argv.includes("--serve");
server.listen(keep ? 8788 : 0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
let browser;
try {
  browser = await chromium.launch();
  for (const width of [390, 1280]) {
    const page = await browser.newPage({
      viewport: { width, height: 844 },
      locale: "vi-VN",
    });
    page.setDefaultTimeout(6000);
    const problems = [];
    page.on("pageerror", (e) => problems.push(e.message));
    page.on("response", (r) => {
      if (r.status() >= 400)
        problems.push(r.status() + " " + new URL(r.url()).pathname);
    });
    await page.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (
        url.origin !== origin ||
        url.pathname.startsWith("/api/") ||
        url.pathname === "/health"
      ) {
        problems.push("Unexpected network request " + url.pathname);
        await route.abort();
      } else await route.continue();
    });
    const button = (name) => page.getByRole("button", { name });
    const start = () =>
      button(/Học ngay/)
        .first()
        .click();
    await page.goto(origin);
    await expect(page.getByText(/Bản học khách/)).toBeVisible();
    await expect(button(/Đăng nhập|Lưu vào thư viện/)).toHaveCount(0);
    await page.evaluate(() => globalThis.document.fonts.ready);
    expect(
      await page.evaluate(
        () => globalThis.document.documentElement.scrollWidth,
      ),
    ).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: "test-results/cloudflare/home-" + width + ".png",
    });
    await page.getByRole("button", { name: "Khám phá", exact: true }).click();
    await expect(page.getByRole("searchbox")).toBeVisible();
    await expect(page.getByText("Nguồn bộ thẻ")).toHaveCount(0);
    await button("Tổng quan").click();
    await start();
    await button(/Nhớ nghĩa/).click();
    await button(/Lật thẻ/).click();
    await button("Thẻ tiếp theo").click();
    await expect(page.getByText("2 / 32", { exact: true })).toBeVisible();
    await page.reload();
    await start();
    await button("Tiếp tục phiên học").click();
    await expect(button(/水 · Lật thẻ/)).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "nước", exact: true }),
    ).toBeHidden();
    await page.screenshot({
      path: "test-results/cloudflare/resume-" + width + ".png",
    });
    expect(problems).toEqual([]);
    await page.close();
    console.log("Guest artifact passed at " + width + " px");
  }
} catch (err) {
  server.close();
  throw err;
} finally {
  await browser?.close();
  if (!keep) server.close();
}
if (keep) console.log("Serving verified guest snapshot on " + origin);
