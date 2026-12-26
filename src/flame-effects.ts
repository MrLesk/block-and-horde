import { equipment, FLAMETHROWER, type Game } from "./game.ts";

export const FLAME_MS = 150;
export type FlameTrail = {
  x: number;
  y: number;
  ux: number;
  uy: number;
  reach?: number;
};

export function drawFlame(
  c: CanvasRenderingContext2D,
  game: Game,
  trail: FlameTrail,
  muzzleX: number,
  muzzleY: number,
  age: number,
  reduced: boolean,
) {
  const { x, y, ux, uy } = trail;
  const reach = (trail.reach ??= game.ray(
    x,
    y,
    ux,
    uy,
    equipment[FLAMETHROWER].range,
  ));
  const muzzle = (muzzleX - x) * ux + (muzzleY - y + 8) * uy;
  if (reach <= muzzle) return;
  const phase = reduced ? 0.35 : age;
  const length = (reach - muzzle) * Math.min(1, 0.6 + phase * 2);
  c.save();
  c.translate(muzzleX, muzzleY);
  c.rotate(Math.atan2(uy, ux));
  for (let d = 0; d < length; d += 3) {
    const t = d / length;
    const flicker = Math.sin(d * 0.35 - phase * 18);
    const center = Math.round(Math.sin(d * 0.13 - phase * 9) * 2 * t);
    const taper = Math.min(1, (1 - t) * 9);
    const width = Math.max(1, Math.round((2 + 7 * t + flicker) * taper));
    const core = Math.max(1, Math.round(width * (0.7 - 0.35 * t)));
    const step = Math.min(3, length - d);
    c.fillStyle = flicker > 0.2 ? "#ff6d2b" : "#e04a28";
    c.fillRect(d, center - Math.floor(width / 2), step, width);
    c.fillStyle = t < 0.28 ? "#fff1be" : t < 0.7 ? "#ffc35e" : "#ff9e43";
    c.fillRect(d, center - Math.floor(core / 2), step, core);
  }
  // A few embers come off the end of the stream without widening its core.
  if (length > 24) {
    c.fillStyle = "#ffb052";
    for (let i = 0; i < 4; i++) {
      const t = (phase * 0.6 + i * 0.27) % 1;
      const d = Math.floor(length * (0.73 + 0.25 * t));
      const side = (i % 2 ? 1 : -1) * Math.round(3 + 3 * t);
      c.fillRect(d, side, 2, 1);
    }
  }
  c.restore();
}
