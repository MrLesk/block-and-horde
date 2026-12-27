// Regular builds use the packed WebP. The modelling tools only run here.
import assert from "node:assert/strict";
import { presets } from "../../src/survivors.ts";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { PNG } from "pngjs";
import { COLOSSUS, variants } from "../../src/infected.ts";
import {
  directions,
  brace,
  rushLeft,
  rushRight,
  strike,
  rightStep,
  frameId,
} from "../../src/sprite-layout.ts";
import "./runtime.mjs";
const { fighter } = await import("./fighters.mjs");
const { infected } = await import("./infected.mjs");
const { colossus } = await import("./colossus.mjs");
const { rgba, ink, tile, giantTile, foot, giantFoot } = await import("./volume.mjs");

const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const hit = rgba("#ffedbc"),
  outline = rgba(ink),
  hot = rgba("#ff482f");
const frames = [],
  unique = new Set();
function paint(kind, pose, angle, pixels, flash) {
  const giant = kind === COLOSSUS,
    size = giant ? giantTile : tile;
  const id = frameId(kind, pose, angle, flash);
  const name = [variants[kind]?.name ?? kind, pose, angle].join("/");
  assert(!frames[id], "Repeated slot " + name);
  const data = new Uint32Array(pixels.length);
  let left = size,
    top = size,
    right = 0,
    bottom = 0;
  for (let i = 0; i < pixels.length; i++) {
    const x = i % size,
      y = Math.floor(i / size);
    let color = pixels[i];
    if (!color) {
      // The orange rim marks the exact contact frames, including a rush.
      if (
        (pose !== strike && pose < rushLeft) ||
        !(pixels[i - 1] || pixels[i + 1] || pixels[i - size] || pixels[i + size])
      )
        continue;
      color = hot;
    } else if (flash && color !== outline) color = hit;
    left = Math.min(x, left);
    right = Math.max(x, right);
    top = Math.min(y, top);
    bottom = Math.max(y, bottom);
    data[i] = color;
  }
  // Any clipped outline makes the export fail, including a single pixel.
  assert(
    left > 0 && top > 0 && right < size - 1 && bottom < size - 1 && left <= right,
    "Invalid bounds for " + name,
  );
  frames[id] = {
    id,
    data,
    size,
    left,
    top,
    w: right - left + 1,
    h: bottom - top + 1,
    dx: left - size / 2,
    dy: top - (giant ? giantFoot : foot),
  };
}
for (let kind = -presets.length; kind <= COLOSSUS; kind++) {
  const last = kind < 0 ? rightStep : kind === COLOSSUS ? rushRight : strike;
  for (let pose = 0; pose <= last; pose++) {
    const render = kind < 0 ? fighter(kind, pose) : kind === COLOSSUS ? colossus(pose) : infected(kind, pose);
    for (let angle = 0; angle < directions; angle += pose >= brace ? 2 : 1) {
      const pixels = render(angle);
      const id = hash(pixels);
      assert(!unique.has(id), "Duplicate pose " + [kind, pose, angle]);
      unique.add(id);
      paint(kind, pose, angle, pixels, false);
      paint(kind, pose, angle, pixels, true);
    }
  }
}
assert.equal(frames.length, 1936);
assert.equal(frames.length, unique.size * 2);

// Pack tight rectangles on rows of similar height. One transparent pixel
// between neighbors prevents bleeding. Foot offsets keep every turn on the same spot.
const width = 1024,
  coords = [];
let x = 1,
  y = 1,
  height = 0;
for (const f of [...frames].sort((a, b) => b.h - a.h || a.id - b.id)) {
  if (x + f.w >= width) {
    x = 1;
    y = height;
  }
  coords[f.id] = [x, y, f.w, f.h, f.dx, f.dy];
  height = Math.max(height, y + f.h + 1);
  x += f.w + 1;
}
const sheet = new PNG({ width, height });
for (const f of frames) {
  const [x, y] = coords[f.id];
  for (let row = 0; row < f.h; row++) {
    const src = (row + f.top) * f.size + f.left;
    for (let col = 0; col < f.w; col++)
      sheet.data.writeUInt32LE(f.data[src + col], 4 * ((row + y) * width + x + col));
  }
}

const temp = "tmp/sprites/export/";
await mkdir(temp, { recursive: true });
await writeFile(temp + "actors.png", PNG.sync.write(sheet));
execFileSync("cwebp", ["-quiet", "-z", "9", "-exact", temp + "actors.png", "-o", temp + "actors.webp"]);
execFileSync("dwebp", ["-quiet", temp + "actors.webp", "-o", temp + "check.png"]);
const decoded = PNG.sync.read(await readFile(temp + "check.png"));
assert(sheet.data.equals(decoded.data), "Lossless export changed pixels");
const bytes = await readFile(temp + "actors.webp");
await writeFile("assets/actors.webp", bytes);
await writeFile("assets/actors.json", JSON.stringify({ width, height, sha256: hash(bytes), coords }) + "\n");
console.log(frames.length, "frames verified,", width, "×", height, bytes.length, "bytes");
