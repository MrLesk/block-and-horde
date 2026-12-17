import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
const dir = "tmp/sprites/";
await mkdir(dir, { recursive: true });
// Use Daniel White's MIT-licensed Sprite Stacking tools only when exporting art or running the lab.
// Verify even an existing cache entry before importing or bundling it.
export const revision = "9a0bb145e9cb0c8a013cc032704e64efd505934a";
async function pinned(source, file, digest) {
  const path = dir + file;
  const cached = await readFile(path).catch((e) => {
    if (e.code !== "ENOENT") throw e;
  });
  let bytes = cached;
  if (!bytes) {
    const url = "https://raw.githubusercontent.com/danielwh2/sprite-stacking/" + revision + "/" + source;
    const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw Error(url + " returned " + res.status);
    bytes = Buffer.from(await res.arrayBuffer());
  }
  assert.equal(createHash("sha256").update(bytes).digest("hex"), digest, "Unexpected file at " + path);
  if (!cached) await writeFile(path, bytes);
  return bytes.toString();
}
await pinned(
  "skills/sprite-stacking/scripts/runtime.js",
  "runtime.js",
  "5447491154420e4a2fb9cea6b3a368bf4cdc34c209d2421960853163b9574a89",
);
export const license = await pinned(
  "LICENSE",
  "LICENSE",
  "f18804c99164e7b8d7210d5e2f0f86028be21dfdf861d9a3a763c54722e41893",
);
