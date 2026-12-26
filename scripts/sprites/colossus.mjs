import { colors } from "../../src/zombie-art.ts";
import { COLOSSUS } from "../../src/infected.ts";
import {
  leftStep,
  rightStep,
  windup,
  strike,
  dazedFrame,
  brace,
  rushLeft,
  rushRight,
} from "../../src/sprite-layout.ts";
import {
  model,
  renderModel,
  signs,
  ink,
  light as bone,
  tooth,
  ash,
  slate,
  rust,
  scar,
  gold,
  silver,
  steel,
  rim,
} from "./volume.mjs";

const [skin, crown, shade, muscle, fire] = colors[COLOSSUS];
const silverLight = "#c3d6cc",
  ember = "#ff562f",
  blood = "#cc2830",
  raw = "#f04a2d";

// A broken restraint runs across the giant's back. Keep the two forearms
// separate from the shoulders so the heavy punches read from either side.
export function colossus(pose) {
  const m = model(51, 42);
  const { block, part, dot, path, stamp } = m;
  const lifted = pose === windup,
    slam = pose === strike,
    dazed = pose === dazedFrame;
  const crouch = pose === brace,
    rush = pose === rushLeft || pose === rushRight;
  const charging = crouch || rush;
  const step = pose === leftStep || pose === rushLeft ? 1 : pose === rightStep || pose === rushRight ? -1 : 0;
  const low = dazed ? 6 : crouch ? 4 : rush ? 3 : slam ? 2 : 0;
  const lean = dazed ? 3 : crouch ? 1 : rush || slam ? 5 : lifted ? -1 : 0;
  const leg = crouch ? -2 : step * (rush ? 5 : 3);
  const marks = {
    k: ink,
    h: shade,
    s: skin,
    H: crown,
    r: rust,
    R: scar,
    e: gold,
    w: bone,
    a: tooth,
    i: steel,
    I: silver,
    L: silverLight,
    m: muscle,
    f: fire,
  };
  for (const sign of signs) {
    const x = sign * 6,
      y = sign * leg,
      up = Number(y < 0 && !crouch) * (rush ? 3 : 1);
    part(x, 0, 6, 8, 7, 6, ash, 1);
    part(x, y, up, 8, 10, 5, skin, 1);
    part(x, y + 3, up, 8, 7, 4, skin, 1);
    part(x, y, up + 4, 8, 9, 7 - up, ash, 1);
    part(x, y + 3, up + 6, 6, 3, 3, slate);
    part(x, y + 3, up + 4, 7, 3, 1, ink);
    for (const d of [-2, 1]) block(x + d, y + 6, up + 1, 1, 1, 2, shade);
    block(x - 3, y + 5, up + 3, 5, 1, 1, crown);
    block(x - 3, y - 5, up + 2, 5, 1, 1, shade);
    dot(x - 2, y + 4, up + 7, steel);
  }
  part(0, 0, 9, 20, 11, 4, ink, 1);
  part(0, 5, 9, 6, 3, 4, silver);
  part(0, 6, 10, 4, 1, 2, steel);
  dot(-1, 6, 11, gold);
  part(0, 0, 12, 22, 13, 16 - low, muscle, 2);
  part(0, -1, 18 - low, 26, 13, 12, blood, 3);
  // The sternum and the broken links stay visible during the deep crouch.
  for (let k = 0; k < 4; k++) {
    part(0, -7, 14 + k * 3 - low, 4, 3, 2, tooth, 1);
    part(0, -8, 15 + k * 3 - low, 3, 2, 1, bone);
    for (const sign of signs) {
      part(sign * 5, -7, 15 + k * 3 - low, 4, 1, 2, muscle);
      block(sign * 6 - 1, -7, 16 + k * 3 - low, 2, 1, 1, fire);
      path(
        [
          [sign * 6, 4, 14 + k * 3],
          [sign * 4, 7, 13 + k * 3],
          [sign, 7, 13 + k * 3],
        ],
        k % 2 ? bone : tooth,
        2,
        2,
        2,
      );
    }
    part(0, 7, 13 + k * 3, 2, 1, 2, rust);
  }
  for (let k = 0; k < 8; k++) {
    const x = 2 * k - 7,
      z = 12 + k * 2 - Math.round(low * 0.55);
    part(x, -9, z, 4, 2, 3, ink);
    part(x, -10, z, 3, 1, 2, k % 2 ? steel : silver);
    dot(x, -10, z, ink);
    dot(x - 1, -10, z + 1, rim);
  }
  for (const sign of signs) {
    const x = sign * 13;
    const armored = sign < 0;
    const swing = -step * sign;
    const y = -1 + (rush ? 4 * swing : crouch ? -3 * sign : 2 * swing);
    const z = 18 - low + (lifted ? 2 : 0) + (rush && swing > 0 ? 2 : 0);
    part(x, y, z, 12, 13, 12, raw, 3);
    part(x, y, z + 10, 9, 9, 3, fire, 1);
    part(x, y + 1, z + 12, 4, 2, 1, "#ffb461");
    for (let k = 0; k < 3; k++) {
      block(x - 3 + k, y + 6, z + 4 + k, 3, 1, 2, muscle);
      block(x - 2 + k, y - 6, z + 5 - k, 3, 1, 2, muscle);
      block(sign < 0 ? -19 : 18, y - 2 + k, z + 7 - k, 1, 3, 2, muscle);
      block(sign < 0 ? -19 : 18, y - 2 + k, z + 5 - k, 1, 1, 1, fire);
    }
    // One riveted pauldron with a broken yellow paint stripe. The uncovered
    // side has a deep gash edged with torn muscle and exposed bone.
    if (armored) {
      part(x, y, z + 9, 13, 13, 5, ink, 2);
      part(x, y, z + 10, 13, 13, 5, steel, 2);
      part(x, y, z + 14, 11, 11, 1, silver, 1);
      part(x + 1, y, z + 14, 3, 11, 1, gold);
      for (const side of signs) {
        block(x - 4, y + side * 6, z + 12, 9, 1, 1, silverLight);
        block(x, y + side * 6, z + 11, 3, 1, 2, gold);
        dot(x + 3, y + side * 4, z + 14, rim);
        dot(x - 3, y + side * 4, z + 14, ink);
      }
      for (const t of [-3, 0, 3]) part(x - 6, y + t, z + 11, 1, 2, 2, rim);
      stamp(x - 4, y + 6, z + 12, ["LIiiIeIiL", "iikieeeik", "iiiiiiiii"], marks);
    } else {
      stamp(x - 3, y + 6, z + 9, ["mffRrRf", "Rfrrrmm", "rrrakmm", "mkwwrmf", "mfrmmff", "ffmmfff"], marks);
      stamp(x + 5, y - 3, z + 9, ["fRmRrr", "mmrkmf", "rrakmf", "mkwrRf", "mfrRmm", "ffmmmR"], marks, true);
      path(
        [
          [x - 1, y - 4, z + 11],
          [x + 2, y - 2, z + 12],
          [x + 3, y + 3, z + 10],
        ],
        muscle,
        2,
        2,
        2,
      );
    }
    // Steel spikes on the armor, exposed bone on the torn shoulder.
    for (const outer of [false, true]) {
      const base = x + sign * (outer ? 3 : -1);
      const back = y + (outer ? 1 : -4);
      const top = z + (armored ? 14 : 12);
      part(base, back, top - 1, 6, 5, 2, armored ? steel : rust, 1);
      part(base, back, top, 5, 4, 1, charging ? ember : armored ? gold : muscle);
      for (let k = 0; k < (outer ? 6 : 5); k++) {
        const width = Math.max(1, 4 - Math.floor(k * 0.7));
        const sx = base + sign * (outer ? k : Math.floor(k / 2));
        const sy = back - (outer ? Math.floor(k / 2) : k);
        part(sx, sy, top + 1 + k, width, width, 1, armored ? silver : tooth);
        block(sx - (width >> 1), sy, top + 1 + k, width, 1, 1, armored ? rim : bone);
      }
    }
    const cuffZ = lifted ? 20 : slam ? 11 : charging ? z - 3 : Math.max(6, z - 8);
    const cuffY = y + (lifted ? 5 : slam ? 6 : charging ? 7 : 0);
    path(
      [
        [x, y, z + 2],
        [x, y, z - 4],
        [x, cuffY, cuffZ + 2],
      ],
      muscle,
      9,
      9,
      6,
    );
    part(x, cuffY, cuffZ, 10, 11, 6, ink, 1);
    part(x, cuffY, cuffZ + 1, 10, 11, 4, silver, 1);
    part(x, cuffY, cuffZ + 3, 10, 11, 1, steel);
    block(x - 3, cuffY - 5, cuffZ + 4, 6, 1, 1, rim);
    for (const d of [-3, 1]) {
      block(x + d, cuffY - 5, cuffZ + 2, 2, 1, 2, steel);
      dot(x + d, cuffY - 5, cuffZ + 3, bone);
    }
    // Heat travels through the broken restraints as the giant braces.
    const band = charging ? ember : steel;
    const stripe = charging ? "#fff599" : gold;
    const edge = x + (armored ? -5 : 4);
    block(edge, cuffY - 4, cuffZ + 1, 1, 9, 4, band);
    block(x - 4, cuffY + 5, cuffZ + 1, 8, 1, 4, band);
    for (let i = 0; i < 3; i++) {
      for (const d of [-3, 1]) {
        block(edge, cuffY + d + i, cuffZ + 1 + i, 1, 2, 1, stripe);
        block(x + d + i, cuffY + 5, cuffZ + 1 + i, 2, 1, 1, stripe);
      }
    }
    // Dangling fragment of chain swings with the cuff.
    const link = x + sign * 5;
    for (let i = 0; i < 2; i++) {
      const sy = cuffY - 2 + i * (step || 1),
        sz = cuffZ - i * 3;
      part(link + sign * i, sy, sz, 3, 3, 4, ink, 1);
      part(link + sign * i, sy, sz + 1, 3, 3, 2, i ? silver : steel);
      dot(link + sign * i, sy + 1, sz + 2, rim);
    }
    const fy = cuffY + (lifted || slam || charging ? 4 : 1),
      fz = lifted ? cuffZ + 4 : slam ? cuffZ : charging ? cuffZ - 2 : cuffZ - 5;
    part(x, fy + 1, fz, 8, 9, 7, skin, 1);
    block(x - 3, fy + 5, fz + 4, 6, 1, 1, crown);
    for (const d of [-2, 0, 2]) block(x + d, fy + 5, fz + 1, 1, 1, 3, shade);
    for (const d of [-2, 1]) part(x + 4 * sign, fy + d, fz + 3, 1, 2, 2, crown);
    if (charging) {
      // The leading knuckles and the vents on the back of the shoulders
      // light up together, so the brace reads from every direction.
      part(x, fy + 5, fz + 1, 9, 3, 5, rust, 1);
      part(x, fy + 6, fz + 2, 9, 2, 3, ember);
      for (const d of [-3, 0, 3]) {
        block(x + d - 1, fy + 6, fz + 3, 2, 2, 2, stripe);
        block(x + d - 1, y - 7, z + 6, 2, 2, 3, gold);
      }
    }
  }
  // Scar across the crown, torn cheek and deep eye sockets.
  const y = 7 + lean,
    z = 20 - low - (rush || dazed ? 2 : 0);
  part(0, y - 1, z, 16, 14, 16, skin, 2);
  part(0, y - 1, z + 14, 12, 10, 2, crown, 1);
  path(
    [
      [-4, y - 6, z + 14],
      [-4, y - 2, z + 15],
      [-2, y + 2, z + 15],
      [-2, y + 4, z + 13],
    ],
    rust,
    2,
    2,
    2,
  );
  block(-3, y - 8, z + 10, 5, 1, 2, shade);
  block(2, y - 8, z + 11, 3, 1, 2, shade);
  block(-2, y - 8, z + 11, 1, 1, 3, muscle);
  for (const sign of signs) {
    const eye = sign * 4;
    part(eye, y + 5, z + 7, 6, 3, 5, ink);
    const edge = sign < 0 ? -8 : 7;
    block(edge, y + 2, z + 7, 1, 4, 5, ink);
    if (dazed) {
      for (let i = -1; i <= 1; i++)
        for (const s of signs) {
          dot(eye + i, y + 6, z + 9 + i * s, bone);
          dot(edge, y + 4 + i, z + 9 + i * s, bone);
        }
    } else {
      block(eye - 2, y + 6, z + 8, 4, 1, 2, ember);
      block(eye - 1, y + 6, z + 8, 2, 1, 2, "#ffffae");
      block(eye - 2 * sign - 1, y + 6, z + 10, 3, 1, 1, muscle);
      block(edge, y + 3, z + 8, 1, 3, 2, ember);
      block(edge, y + 4, z + 8, 1, 1, 2, "#ffffae");
    }
    block(sign < 0 ? -8 : 6, y - 2, z + 5, 2, 5, 4, shade, 1);
    block(edge, y + 2, z + 2, 1, 4, 4, ink);
    block(edge, y + 3, z + 4, 1, 1, 2, bone);
    block(edge, y, z + 11, 1, 2, 3, shade);
    block(edge, y + 1, z + 10, 1, 2, 1, muscle);
    block(edge, y + 2, z + 11, 1, 3, 1, muscle);
    block(edge, y + 4, z + 12, 1, 1, 1, scar);
    block(edge, y + 2, z + 3, 1, 1, 2, muscle);
    block(sign < 0 ? -7 : 6, y + 5, z + 2, 1, 2, 4, ink);
  }
  block(-6, y + 5, z + 1, 12, 3, 5, ink);
  block(-4, y + 7, z + 2, 6, 1, 1, muscle);
  for (let i = -5; i < 5; i += 2) block(i, y + 7, z + 3, 1, 1, 2, bone);
  block(3, y + 7, z + 1, 2, 1, 3, muscle);
  path(
    [
      [5, y + 6, z + 7],
      [4, y + 6, z + 4],
      [5, y + 6, z + 1],
    ],
    muscle,
    2,
    1,
    2,
  );
  block(-3, y + 6, z + 12, 2, 1, 2, scar);
  return renderModel(m, true);
}
