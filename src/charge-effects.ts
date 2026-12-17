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
const shock = Array.from({ length: 10 }, (_, i) =>
  ring(
    Math.round(radius * (1 - (1 - (i + 1) / 10) ** 3)),
    i < 4 ? 3 : 1,
    i < 4 ? light : gold,
    i < 3 ? "#ffe49a88" : "#ff552020",
  ),
);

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
  const length = Math.abs(tx - x) + Math.abs(ty - y);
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

export function drawRush(c: Canvas, x: number, y: number, target: number, time: number) {
  c.save();
  c.translate(x, y - 6);
  c.rotate(Math.atan2(aimY(target) - y, aimX(target) - x));
  for (let i = 0; i < 6; i++) {
    const trail = Math.floor(time * 5 + i * 7) % 19;
    c.fillStyle = i % 2 ? "#ffd371be" : "#e35532cc";
    c.fillRect(-14 - trail, i * 5 - 12, 4 + Math.floor(trail / 2), 1);
    if (i % 2) {
      c.fillStyle = "#d9996088";
      c.fillRect(-19 - trail, i * 6 - 16, 3, 2);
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
  const t = Math.max(0, age / 430);
  c.save();
  c.globalAlpha = Math.min(1, (1 - t) * 2);
  const sprite = shock[reduced ? 9 : Math.min(9, Math.floor(t * 15))];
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
