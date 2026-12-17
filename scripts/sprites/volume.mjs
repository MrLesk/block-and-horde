// Offline art tools. Model space is centered at the feet. +Y is the face, +Z is up.
import {
  createStage,
  decodeStripVolume,
  drawVolumeInverse,
  makeLight,
  applyOutlines,
  packRgba,
  rotAxis,
} from "../../tmp/sprites/runtime.js";
import { directions } from "../../src/sprite-layout.ts";
// Small hand-painted patterns use a 32 pixel grid. Leave room for extended
// attacks and their outline. Packing removes this temporary margin.
const margin = 3;
export const foot = 27 + margin,
  giantFoot = 46,
  giantTile = 52,
  tile = 32 + margin * 2;
export const ink = "#141424",
  light = "#fff2cc",
  tooth = "#d6b187",
  ash = "#3d3748",
  slate = "#63566c",
  rust = "#741433",
  scar = "#ed3830",
  gold = "#ffac23",
  silver = "#8297a4",
  steel = "#49516a",
  rim = "#cbd8dc";
export const signs = [-1, 1];
const palette = new Map();
export function rgba(color) {
  if (!color) return 0;
  if (!palette.has(color)) {
    const hex = parseInt(color.slice(1), 16);
    palette.set(color, packRgba(hex >> 16, (hex >> 8) & 255, hex & 255));
  }
  return palette.get(color);
}
export function model(size = 33, h = 24) {
  const w = size,
    l = size,
    half = w >> 1;
  const data = new Uint32Array(w * l * h);
  const index = (x, y, z) => ((y + half) * h + z) * w + x + half;
  function block(x, y, z, sx, sy, sz, c, r = 0) {
    if (
      ![x, y, z, sx, sy, sz].every(Number.isInteger) ||
      x < -half ||
      y < -half ||
      z < 0 ||
      x + sx > w - half ||
      y + sy > l - half ||
      z + sz > h
    )
      throw Error("Part outside volume " + [x, y, z, sx, sy, sz]);
    const paint = rgba(c);
    for (let k = 0; k < sz; k++)
      for (let j = 0; j < sy; j++)
        for (let i = 0; i < sx; i++) {
          const a = Math.min(i, sx - i - 1),
            b = Math.min(j, sy - j - 1),
            d = Math.min(k, sz - k - 1);
          if (Math.min(a + b, a + d, b + d) >= r) data[index(x + i, y + j, z + k)] = paint;
        }
  }
  const dot = (x, y, z, c) => block(x, y, z, 1, 1, 1, c);
  const part = (x, y, z, sx, sy, sz, c, r = 0) => block(x - (sx >> 1), y - (sy >> 1), z, sx, sy, sz, c, r);
  function path(points, c, d = 1, dy = d, dz = d) {
    for (let k = 1; k < points.length; k++) {
      const a = points[k - 1],
        b = points[k],
        n = Math.max(...b.map((v, i) => Math.abs(v - a[i])), 1);
      for (let j = 0; j <= n; j++) {
        const [x, y, z] = b.map((v, i) => Math.round(a[i] + ((v - a[i]) * j) / n));
        part(x, y, z, d, dy, dz, c);
      }
    }
  }
  // Paint a small pixel pattern on the front, back or side of a part.
  function stamp(x, y, z, rows, colors, side = false) {
    for (const [j, row] of rows.entries())
      for (const [i, s] of [...row].entries()) {
        if (s === ".") continue;
        if (!colors[s]) throw Error("Missing pixel color " + s);
        dot(x + (!side ? i : 0), y + (side ? i : 0), z - j, colors[s]);
      }
  }
  function finish() {
    const normals = new Uint8ClampedArray(data.length * 4);
    // Estimate the exposed surface of each voxel from its neighbors.
    for (let y = -half; y < l - half; y++)
      for (let x = -half; x < w - half; x++)
        for (let z = 0; z < h; z++) {
          const i = index(x, y, z);
          if (!data[i]) continue;
          let nx = 0,
            ny = 0,
            nz = 0;
          for (let dz = -1; dz <= 1; dz++)
            for (let dy = -1; dy <= 1; dy++)
              for (let dx = -1; dx <= 1; dx++) {
                if (
                  y + dy < -half ||
                  y + dy >= l - half ||
                  z + dz < 0 ||
                  z + dz >= h ||
                  x + dx < -half ||
                  x + dx >= w - half ||
                  !data[index(x + dx, y + dy, z + dz)]
                )
                  continue;
                const weight = 1 / Math.max(1, dx * dx + dy * dy + dz * dz);
                nx -= weight * dx;
                ny -= weight * dy;
                nz -= weight * dz;
              }
          const norm = 127.5 / (Math.hypot(nx, ny, nz) || 1);
          normals.set([127.5 + nx * norm, 127.5 + ny * norm, 127.5 + nz * norm, 255], 4 * i);
        }
    const strip = (data) => ({ width: w * h, height: l, data });
    return decodeStripVolume(strip(new Uint8Array(data.buffer)), { w, l, h }, { normals: strip(normals) });
  }
  return { block, dot, part, path, stamp, finish };
}
export function renderModel(model, big = false) {
  const size = big ? giantTile : tile,
    cy = big ? giantFoot - 3 : foot - 2;
  const volume = model.finish(),
    stage = createStage(size, size);
  const squash = big ? 0.32 : 0.3;
  const view = { originX: size / 2, originY: cy, squash, light: makeLight([-0.53, 0.57, 0.74], squash) };
  const outlineCol = rgba(ink);
  return (angle) => {
    stage.clear(0);
    const M = rotAxis("z", (angle / directions - 0.25) * Math.PI * 2);
    const [x, y] = volume.pivot;
    drawVolumeInverse(stage, volume, { M, bx: -M[0] * x - M[1] * y, by: -M[3] * x - M[4] * y, bz: 0 }, view);
    applyOutlines(stage, { outlineCol });
    const { buf32: b, zBuf: z, idBuf: id } = stage;
    for (let i = 0; i < b.length; i++) {
      if (!id[i]) continue;
      const near = z[i] + (big ? 4 : 3.3);
      if (z[i - 1] > near || z[i + 1] > near || z[i - size] > near || z[i + size] > near) b[i] = outlineCol;
    }
    return b.slice();
  };
}

// Retouch individual pixels after projection. This keeps small eyes, goggles and
// teeth readable when a one-voxel detail falls between two pixel centers.
export function detail(pixels, x, y, rows, colors, mirror = false) {
  const size = Math.sqrt(pixels.length);
  x += margin;
  y += margin;
  for (const [j, row] of rows.entries())
    for (const [i, s] of [...row].entries()) {
      if (s === ".") continue;
      const u = mirror ? size - x - i : x + i,
        pos = (y + j) * size + u;
      if (!colors[s]) throw Error("Missing pixel color " + s);
      if (pixels[pos] && pixels[pos - 1] && pixels[pos + 1] && pixels[pos - size] && pixels[pos + size])
        pixels[pos] = rgba(colors[s]);
    }
}
