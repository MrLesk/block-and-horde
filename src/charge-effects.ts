import { aimX, aimY, charge } from "./charge.ts";
import { S } from "./grid.ts";
import { surface } from "./scenery.ts";

type Canvas = CanvasRenderingContext2D;
const ink = "#260f25",
  gold = "#ffc445",
  light = "#fff4ba",
  hot = "#ff512e";
const radius = charge.radius;

// Draw at the arena's native resolution. The warning ring and impact
// share the exact same damage radius, even on a zoomed phone camera.
function disk(c: Canvas, r: number, color: string) {
  c.fillStyle = color;
  for (let y = -r; y <= r; y++) {
    const x = Math.round(Math.sqrt(r * r - y * y));
    c.fillRect(-x, y, 2 * x + 1, 1);
  }
}
function ring(r: number, distance: number, rim: string, inside: string) {
  const size = r + 2;
  const c = surface(size * 2 + 1, size * 2 + 1);
  c.translate(size, size);
  disk(c, r + 1, "#351023cc");
  disk(c, r, rim);
  c.globalCompositeOperation = "destination-out";
  disk(c, r - distance, ink);
  c.globalCompositeOperation = "source-over";
  disk(c, r - distance, inside);
  return c.canvas;
}
const warning = ring(radius, 2, hot, "#f3302545");
const shockMs = 430;
const shockRadius = (frame: number) => Math.round(radius * (1 - (1 - (frame + 1) / 10) ** 3));
const shockFrame = (age: number, reduced: boolean) =>
  reduced ? 9 : Math.min(9, Math.floor((Math.max(0, age) * 15) / shockMs));
const shock = Array.from({ length: 10 }, (_, i) =>
  ring(shockRadius(i), i < 4 ? 3 : 1, i < 4 ? light : gold, i < 3 ? "#ffe49a88" : "#ff552020"),
);

// Break the pavement under the shock wave. Bake the hot seams and the
// dark cracks separately so they can cool without repainting every pixel.
export const CRASH_MS = 1050;
const cracks = surface(2 * radius + 1, 2 * radius + 1);
const seams = surface(cracks.canvas.width, cracks.canvas.height);
cracks.fillStyle = ink;
for (let i = 0; i < 9; i++) {
  const angle = (i * 2 * Math.PI) / 9 + 0.18;
  const dx = Math.cos(angle),
    dy = Math.sin(angle);
  for (let r = 3; r < radius - 1 - (i % 4); r++) {
    const bend = Math.abs(((r + i * 4) % 9) - 4) - 2;
    const x = radius + Math.round(dx * r - dy * bend);
    const y = radius + Math.round(dy * r + dx * bend);
    const width = r > 18 ? 2 : 3;
    cracks.fillRect(x - 1, y - 1, width, width);
    seams.fillStyle = r < 11 ? light : r < 18 ? gold : hot;
    seams.fillRect(x, y, 1, 1);
  }
}
export function drawCracks(c: Canvas, x: number, y: number, age: number, reduced: boolean) {
  const size = shockRadius(shockFrame(age, reduced));
  c.save();
  c.translate(x, y);
  const span = 2 * size + 1;
  c.globalAlpha = Math.min(1, (CRASH_MS - age) / 550);
  c.drawImage(cracks.canvas, -size, -size, span, span);
  if (age < shockMs) {
    c.globalAlpha = Math.min(1, (shockMs - age) / 240);
    c.drawImage(seams.canvas, -size, -size, span, span);
  }
  c.restore();
}

function chevron(c: Canvas, x: number, lit: boolean) {
  for (let i = -5; i <= 5; i++) {
    const n = x - Math.abs(i);
    c.fillStyle = ink;
    c.fillRect(n - 1, i, 5, 1);
    c.fillStyle = lit ? light : gold;
    c.fillRect(n, i, 3, 1);
  }
}
export function drawLane(c: Canvas, x: number, y: number, end: number, time: number, reduced: boolean) {
  const tx = aimX(end),
    ty = aimY(end);
  const length = Math.hypot(tx - x, ty - y);
  const phase = reduced ? 0 : Math.floor(time * 1.4) % 18;
  c.save();
  c.translate(x, y);
  c.rotate(Math.atan2(ty - y, tx - x));
  const lane = Math.max(0, length - radius + 2);
  if (lane) {
    c.fillStyle = "#ef392545";
    c.fillRect(0, -S, lane, 2 * S + 1);
    for (const edge of [-S, S]) {
      c.fillStyle = ink;
      c.fillRect(0, edge - 1, lane, 3);
      c.fillStyle = hot;
      c.fillRect(0, edge, lane, 1);
      c.fillStyle = gold;
      for (let i = phase; i < lane; i += 18) c.fillRect(i, edge, Math.min(7, lane - i), 1);
    }
    for (let i = phase + 12; i < lane; i += 18) chevron(c, i, i >= lane - 18);
  }
  c.restore();
  c.drawImage(warning, tx - radius - 2, ty - radius - 2);
  // Four inward ticks remain readable around a fighter in the middle.
  c.save();
  c.translate(tx, ty);
  for (let i = 0; i < 4; i++) {
    c.rotate(Math.PI / 2);
    chevron(c, -radius + (reduced ? 4 : 3 + Math.floor(phase / 4)), true);
  }
  c.restore();
}

// The sparks build up while the fists are braced, then stream backward on launch.
export function drawSparks(c: Canvas, x: number, y: number, left: number) {
  const elapsed = Math.floor(charge.windup / 2) - left;
  for (let i = 0; i < 12; i++) {
    const age = elapsed - i;
    if (age < 0 || age > 10) continue;
    const side = i % 2 ? 1 : -1;
    const reach = 10 + ((i * 7) % 9) + age;
    c.fillStyle = age < 3 ? light : age < 7 ? gold : hot;
    c.fillRect(x + side * reach, y - 6 - age * 2 - (i % 3) * 4, age < 6 ? 2 : 1, 2);
  }
}

export function drawRush(c: Canvas, x: number, y: number, target: number, time: number) {
  c.save();
  c.translate(x, y - 11);
  c.rotate(Math.atan2(aimY(target) - y, aimX(target) - x));
  // Two bright streaks follow the fists. Cinders break off behind them.
  for (let side = -1; side <= 1; side += 2) {
    const length = 30 + (Math.floor(time * 4 + side * 5) % 12);
    const edge = 11 * side;
    c.fillStyle = "#a62232aa";
    c.fillRect(-length, edge - 1, length, 3);
    c.fillRect(10 - length, edge - 2, length - 10, 5);
    c.fillStyle = hot;
    c.fillRect(3 - length, edge, length - 3, 1);
    c.fillRect(8 - length, edge - 1, length - 8, 3);
    c.fillStyle = light;
    c.fillRect(13 - length, edge, length - 13, 1);
    for (let i = 0; i < 6; i++) {
      const age = Math.floor(time * 7 + i * 13 + side * 3) % 44;
      c.fillStyle = age < 22 ? gold : "#ff773dad";
      c.fillRect(-14 - age, side * (i * 3 + Math.floor(age / 9)), age < 22 ? 6 : 3, (i % 2) + 1);
    }
  }
  c.restore();
}

export function drawAlert(c: Canvas, x: number, y: number, progress: number) {
  c.fillStyle = ink;
  c.fillRect(x - 4, y - 54, 9, 14);
  c.fillStyle = progress < 0.7 ? gold : "#ff6333";
  c.fillRect(x - 2, y - 53, 5, 5);
  c.fillRect(x - 1, y - 48, 3, 2);
  c.fillRect(x - 1, y - 44, 3, 3);
  c.fillStyle = light;
  c.fillRect(x - 1, y - 53, 1, 3);
  c.fillStyle = gold;
  c.fillRect(x - 16, y - 34, Math.round(32 * progress), 1);
}

const star = surface(9, 9);
[
  "....#....",
  "...#w#...",
  "...#w#...",
  "###www###",
  ".#wGGGG#.",
  "..#GGG#..",
  "..#G#G#..",
  ".#G#.#G#.",
  "..#...#..",
].forEach((row, y) =>
  [...row].forEach((pixel, x) => {
    if (pixel === ".") return;
    star.fillStyle = pixel === "#" ? ink : pixel === "w" ? light : gold;
    star.fillRect(x, y, 1, 1);
  }),
);

// A small 2× sign and a shrinking gold line make the vulnerable
// window visible even with motion effects disabled.
const bonus = surface(15, 9);
bonus.fillStyle = ink;
bonus.fillRect(0, 0, 15, 9);
bonus.fillStyle = gold;
["###.#...#", "..#..#.#.", "###...#..", "#....#.#.", "###.#...#"].forEach((row, y) => {
  for (let x = 0; x < row.length; x++) if (row[x] === "#") bonus.fillRect(x + 3, y + 2, 1, 1);
});
export function drawStars(c: Canvas, x: number, y: number, time: number, left: number) {
  c.drawImage(bonus.canvas, x - 7, y - 47);
  c.fillStyle = gold;
  c.fillRect(x - 16, y - 34, Math.round(32 * Math.max(0, Math.min(1, left / charge.recovery))), 1);
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3 + time * 0.145;
    const px = x + Math.round(15 * Math.cos(a)),
      py = y - 29 + Math.round(2 * Math.sin(a));
    c.drawImage(star.canvas, px - 4, py - 4);
  }
}

export function drawCrash(c: Canvas, x: number, y: number, age: number, reduced: boolean) {
  if (age >= shockMs) return;
  const t = Math.max(0, age / shockMs);
  c.save();
  c.globalAlpha = Math.min(1, (1 - t) * 2);
  const sprite = shock[shockFrame(age, reduced)];
  c.drawImage(sprite, x - (sprite.width >> 1), y - (sprite.height >> 1));
  if (!reduced)
    for (let i = 0; i < 17; i++) {
      const r = (8 + 27 * t) * (1 + 0.12 * (i % 3));
      const a = i * 2.4;
      const px = Math.round(x + Math.cos(a) * r);
      const py = Math.round(y + Math.sin(a) * r - ((i % 5) + 2) * 9 * t * (1 - t));
      c.fillStyle = ink;
      c.fillRect(px - 1, py - 1, 4, 4);
      c.fillStyle = i % 2 ? "#e68b44" : light;
      c.fillRect(px, py, 2, 2);
    }
  c.restore();
}
