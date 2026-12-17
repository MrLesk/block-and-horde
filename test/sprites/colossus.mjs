// One set of layers drives the live renderer and the offline PNG exporter.
// +Y faces the player at the bottom of the screen. Z starts at the soles.
import { colors } from "../../src/zombie-art.ts";
import { COLOSSUS } from "../../src/infected.ts";
import {
  applyOutlines,
  createStage,
  decodeStripVolume,
  drawVolumeInverse,
  makeLight,
  packRgba,
  rotAxis,
} from "../../tmp/sprites/runtime.js";

export const width = 42,
  height = 48,
  angles = 16,
  poses = ["Turn", "Brace", "Charge"];
// Only the turn can use intermediate angles. Pack the two locked poses
// and their damage flashes together in one row of the sheet.
export const cells = [];
for (let pose = 0; pose < poses.length; pose++)
  for (const hit of [false, true])
    for (let angle = 0; angle < angles; angle += pose === 0 ? 1 : angles / 4) cells.push([angle, pose, hit]);
const [skin, crown, shade, muscle, fire] = colors[COLOSSUS];
const ink = "#141424",
  iron = "#49516a",
  steel = "#8297a4",
  bone = "#fff2cc";
const palette = new Map();
function rgba(hex) {
  if (!palette.has(hex)) {
    const n = parseInt(hex.slice(1), 16);
    palette.set(hex, packRgba(n >> 16, (n >> 8) & 255, n & 255));
  }
  return palette.get(hex);
}

function layers(pose) {
  const w = 40,
    l = 40,
    h = 36;
  const strip = new Uint32Array(w * l * h);
  // Overlapping beveled solids. Keep the iron cuffs, torn cheek, ribs and scar
  // from the original boss visible as it turns away from the camera.
  function block(x, y, z, sx, sy, sz, color, bevel = 0) {
    if (x < -w / 2 || x + sx > w / 2 || y < -l / 2 || y + sy > l / 2 || z < 0 || z + sz > h)
      throw new Error("Colossus part outside slice strip");
    const paint = rgba(color);
    for (let k = 0; k < sz; k++)
      for (let j = 0; j < sy; j++)
        for (let i = 0; i < sx; i++) {
          const a = Math.min(i, sx - i - 1),
            b = Math.min(j, sy - j - 1),
            c = Math.min(k, sz - k - 1);
          if (Math.min(a + b, a + c, b + c) < bevel) continue;
          strip[(y + j + l / 2) * w * h + (z + k) * w + x + i + w / 2] = paint;
        }
  }
  const low = [0, 4, 2][pose];
  const lean = [0, 2, 4][pose];
  for (const sign of [-1, 1]) {
    const x = sign * 6,
      y = sign * [0, -2, 4][pose];
    block(x - 4, y - 4, 0, 8, 11, 5, skin, 1);
    block(x - 4, y - 4, 4, 8, 9, 8, "#3d3748", 1);
    block(x - 3, y + 4, 5, 6, 1, 3, "#5b5467");
    for (const d of [-2, 1]) block(x + d, y + 6, 1, 1, 1, 2, shade);
  }
  block(-10, -5, 9, 20, 11, 4, ink, 1);
  block(-3, 5, 9, 6, 2, 4, steel);
  block(-2, 6, 10, 4, 1, 2, iron);
  block(-11, -6, 12, 22, 13, 16 - low, muscle, 2);
  block(-13, -7, 18 - low, 26, 13, 12, "#d63230", 3);
  // Spine and torn fabric on the back, ribs on the front.
  for (let k = 0; k < 4; k++) {
    block(-2, -8, 14 + k * 3 - low, 4, 2, 2, "#c89d76");
    for (const sign of [-1, 1]) {
      block(sign * 5 - 2, -7, 15 + k * 3 - low, 4, 1, 2, muscle);
      block(sign * 6 - 1, -7, 16 + k * 3 - low, 2, 1, 1, fire);
    }
    block(-6, 6, 13 + k * 3, 12, 2, 2, k % 2 ? bone : "#cfaa7f");
    block(-1, 7, 13 + k * 3, 2, 1, 2, muscle);
  }
  for (const sign of [-1, 1]) {
    const x = sign * 13,
      y = [-1, -1 - 3 * sign, -1 - 5 * sign][pose];
    const z = 18 - low + (sign < 0 && pose ? 3 : 0);
    block(x - 6, y - 6, z, 12, 13, 12, "#e73728", 3);
    block(x - 4, y - 4, z + 10, 8, 9, 3, fire, 1);
    block(x - 2, y + 1, z + 12, 4, 2, 1, "#ffaf5d");
    block(x - 2, y + 6, z + 8, 3, 1, 2, fire);
    // Strips of exposed muscle follow the shoulder around to the back.
    for (let k = 0; k < 3; k++) {
      block(x - 3 + k, y + 6, z + 4 + k, 3, 1, 2, muscle);
      block(x - 2 + k, y - 6, z + 5 - k, 3, 1, 2, muscle);
      block(sign < 0 ? -19 : 18, y - 2 + k, z + 7 - k, 1, 3, 2, muscle);
      block(sign < 0 ? -19 : 18, y - 2 + k, z + 5 - k, 1, 1, 1, fire);
    }
    block(x + 1, y + 6, z + 2, 1, 1, 3, "#711634");
    block(x, y + 6, z + 3, 2, 1, 1, "#ffaf5d");
    block(x - 5, y - 5, z - 6, 10, 10, 9, muscle, 2);
    const cuff = y + [0, 3, -3][pose];
    block(x - 5, cuff - 4, z - 8, 10, 11, 6, ink, 1);
    block(x - 5, cuff - 4, z - 7, 10, 11, 4, steel, 1);
    block(x - 4, cuff + 6, z - 5, 6, 1, 1, bone);
    block(x + (sign < 0 ? -5 : 4), cuff - 2, z - 5, 1, 6, 1, bone);
    for (const d of [-2, 1]) {
      block(x + d, cuff + 6, z - 6, 2, 1, 2, iron);
      block(x + (sign < 0 ? -5 : 4), cuff + d, z - 6, 1, 2, 2, iron);
    }
    const fist = cuff + (pose === 1 ? 3 : 0);
    block(x - 4, fist - 2, z - 13, 8, 10, 7, skin, 1);
    block(x - 3, fist + 7, z - 10, 6, 1, 1, crown);
    for (const d of [-2, 1]) block(x + d, fist + 7, z - 12, 1, 1, 3, shade);
  }
  const y = 7 + lean,
    z = 20 - low - (pose === 2 ? 3 : 0);
  block(-8, y - 8, z, 16, 14, 16, skin, 2);
  block(-6, y - 6, z + 14, 12, 10, 2, crown, 1);
  block(-4, y - 3, z + 15, 2, 6, 1, muscle);
  block(-3, y + 3, z + 13, 2, 3, 2, muscle);
  block(-3, y - 8, z + 10, 5, 1, 2, shade);
  block(2, y - 8, z + 11, 3, 1, 2, shade);
  block(-2, y - 8, z + 11, 1, 1, 3, muscle);
  for (const sign of [-1, 1]) {
    const eye = sign * 4;
    block(eye - 3, y + 5, z + 7, 6, 2, 5, ink);
    block(eye - 2, y + 6, z + 8, 4, 1, 2, "#ff9426");
    block(eye - 1, y + 6, z + 8, 2, 1, 2, "#ffffae");
    block(eye - 2 * sign - 1, y + 6, z + 10, 3, 1, 1, muscle);
    block(sign < 0 ? -8 : 6, y - 2, z + 5, 2, 5, 4, shade, 1);
    const edge = sign < 0 ? -8 : 7;
    block(edge, y + 2, z + 7, 1, 4, 5, ink);
    block(edge, y + 3, z + 8, 1, 3, 2, "#ff9426");
    block(edge, y + 4, z + 8, 1, 1, 2, "#ffffae");
    block(edge, y + 2, z + 2, 1, 4, 4, ink);
    block(edge, y + 3, z + 4, 1, 1, 2, bone);
    block(edge, y, z + 11, 1, 2, 3, shade);
    block(edge, y + 1, z + 10, 1, 2, 1, muscle);
    block(edge, y + 2, z + 11, 1, 3, 1, muscle);
    block(edge, y + 4, z + 12, 1, 1, 1, "#ed3830");
    block(edge, y + 2, z + 3, 1, 1, 2, muscle);
    block(sign < 0 ? -7 : 6, y + 5, z + 2, 1, 2, 4, ink);
  }
  block(-6, y + 5, z + 1, 12, 3, 5, ink);
  block(-4, y + 7, z + 2, 6, 1, 1, muscle);
  for (let i = -5; i < 5; i += 2) block(i, y + 7, z + 3, 1, 1, 2, bone);
  block(3, y + 7, z + 1, 2, 1, 3, muscle);
  return decodeStripVolume({ width: w * h, height: l, data: new Uint8Array(strip.buffer) }, { w, l, h });
}

export function renderer() {
  const volumes = poses.map((_, i) => layers(i));
  const stage = createStage(width, height);
  const squash = 0.32;
  const view = { originX: width / 2, originY: 41, squash, light: makeLight([-0.5, 0.45, 0.8], squash) };
  const outlineCol = rgba(ink),
    flash = rgba("#ffedbc");
  const pixels = new Uint8ClampedArray(stage.buf32.buffer);
  return (angle, pose, hit) => {
    stage.clear(0);
    const M = rotAxis("z", (angle / angles - 0.25) * 2 * Math.PI);
    const volume = volumes[pose];
    const [x, y] = volume.pivot;
    drawVolumeInverse(stage, volume, { M, bx: -M[0] * x - M[1] * y, by: -M[3] * x - M[4] * y, bz: 0 }, view);
    applyOutlines(stage, { outlineCol });
    // Ink the far side of a deep crease, for example where a fist overlaps a leg.
    const { buf32: buf, zBuf: depth, idBuf } = stage;
    for (let i = 0; i < buf.length; i++) {
      if (!idBuf[i]) continue;
      const nearer = depth[i] + 4;
      if (
        depth[i - 1] > nearer ||
        depth[i + 1] > nearer ||
        depth[i - width] > nearer ||
        depth[i + width] > nearer
      )
        buf[i] = outlineCol;
      else if (hit && buf[i] !== outlineCol) buf[i] = flash;
    }
    return pixels;
  };
}
