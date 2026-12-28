import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import sharp from "sharp";
import { cardNames } from "./build.mjs";

// Chat clients often crop a preview to the central square. Keep the artwork
// clear of captions and put the title and any challenge target in the HTML.
for (const name of process.argv.includes("--article") ? ["architecture"] : cardNames) {
  const path = "assets/share/" + name + ".jpg";
  const bytes = await sharp("assets/share/art/" + name + ".webp")
    .resize(1200, 630)
    .jpeg({ quality: 88, chromaSubsampling: "4:4:4", mozjpeg: true })
    .toBuffer();
  assert.ok(bytes.length < 600_000, "Oversized preview " + path);
  await writeFile(path, bytes);
  console.log(path, Math.round(bytes.length / 1000), "kB");
}
