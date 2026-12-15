// KanjiVG © Ulrich Apel, CC BY-SA 3.0. https://kanjivg.tagaini.net/
// Rebuild the per-codepoint-block data from the original 2025-08-16 release.
import { mkdir, writeFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";

const url =
  "https://github.com/KanjiVG/kanjivg/releases/download/r20250816/kanjivg-20250816.xml.gz";
const response = await fetch(url);
if (!response.ok)
  throw new Error(`KanjiVG download failed: ${response.status}`);
const archive = Buffer.from(await response.arrayBuffer());
if (
  createHash("sha256").update(archive).digest("hex") !==
  "b36579789775ea912d5e98356bf243f54fb953fa3b58a16c2d6995f252e2a3e2"
)
  throw new Error("KanjiVG release checksum mismatch");
const xml = gunzipSync(archive).toString("utf8");
const blocks = new Map();
for (const match of xml.matchAll(
  /<kanji id="kvg:kanji_([0-9a-f]+)">([\s\S]*?)<\/kanji>/g,
)) {
  const codepoint = parseInt(match[1], 16);
  if (!(
    (codepoint >= 0x3400 && codepoint <= 0x9fff) ||
    (codepoint >= 0x20000 && codepoint <= 0x2fa1f)
  ))
    continue;
  const paths = [...match[2].matchAll(/<path\b[^>]*\bd="([^"]+)"/g)].map(
    (path) => path[1],
  );
  if (!paths.length) continue;
  const block = (codepoint >>> 8).toString(16);
  if (!blocks.has(block)) blocks.set(block, {});
  blocks.get(block)[String.fromCodePoint(codepoint)] = paths;
}
if (blocks.size < 50) throw new Error("KanjiVG data is incomplete");
await mkdir("apps/web/public/kanji-strokes", { recursive: true });
for (const [block, characters] of blocks) {
  await writeFile(
    `apps/web/public/kanji-strokes/${block}.json`,
    JSON.stringify(characters),
  );
}
console.log(`Built ${blocks.size} KanjiVG data blocks.`);
