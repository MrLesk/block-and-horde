import type { Player, TurretTarget, Zombie } from "./game.ts";
import { S, COLS, ROWS, idx } from "./grid.ts";
import { canFitGiant, center, obstruction, wideCells } from "./infected.ts";
import { HZ } from "./wave-budget.ts";

// The player chooses the direction, never the distance. A diagonal stride
// covers more ground, so the giant takes fewer, slightly longer strides.
export const charge = {
  windup: Math.round(1.1 * HZ),
  stride: 3,
  recovery: 3 * HZ,
  vulnerable: 2,
  cooldown: 6, // ordinary turns before the next charge, with or without a daze
  strides: 6,
  // A three-tile throw slows as the player lands. Keep the source
  // longer than even six blast-wall fuses, but less than one cooldown.
  throwSteps: [9, 8, 7, 5, 4, 3],
  remember: 3 * HZ,
  contact: S + 4, // half the giant's width plus the player's collision radius
  radius: 2.25 * S,
  damage: 70,
  force: 650,
} as const;

const moving = ["windup", "rush", "breach"] as const;
// After breaking a wall at a diagonal corner the next flank can still
// touch that row. A blast trap can pause the rush halfway through a stride.
const breaches = [undefined, true, "corner", "midpoint"] as const;
export type Lane = {
  readonly phase: (typeof moving)[number];
  readonly target: number;
  readonly pierced?: (typeof breaches)[number];
  readonly wall?: true;
};
export type Charge =
  Lane | { readonly phase: "dazed" } | { readonly phase: "cooldown"; readonly turns: number };

// The first four directions start at east, the next four at southeast.
// Opposite directions differ by bit 1 in both groups.
export type Knockback = { readonly by: number; readonly direction: number; readonly age: number };
export const knockCode = (k: Knockback) => k.by * 1024 + k.age * 8 + k.direction;
export const validKnock = (n: number) =>
  Number.isSafeInteger(n) && n >= 1024 && n < 0x100000000 * 1024 && n % 1024 < 8 * charge.remember;
export const readKnock = (n: number): Knockback => ({
  by: Math.floor(n / 1024),
  age: Math.floor((n % 1024) / 8),
  direction: n % 8,
});
export const throwX = [1, 0, -1, 0, 1, -1, -1, 1] as const;
export const throwY = [0, 1, 0, -1, 1, 1, -1, -1] as const;
export const diagonalStride = (stride: number) => Math.abs(Math.abs(stride) - 2 * COLS) === 2;
export const validStride = (stride: number) =>
  Math.abs(stride) === 2 || Math.abs(stride) === 2 * COLS || diagonalStride(stride);
const diagonalSteps = Math.floor(charge.strides * Math.SQRT1_2);
const strideCount = (stride: number) => (diagonalStride(stride) ? diagonalSteps : charge.strides);
export const strideTicks = (stride: number) =>
  diagonalStride(stride) ? Math.round(charge.stride * Math.SQRT2) : charge.stride;
export function fullRun(a: number, b: number) {
  const stride = strideToward(a, b);
  return stride !== 0 && b - a === stride * strideCount(stride);
}

// A stop between strides can place the impact on an odd grid line.
export function validLanding(at: number) {
  const x = at % COLS,
    y = Math.floor(at / COLS);
  return x > 0 && x + 2 < COLS && y > 0 && y + 2 < ROWS;
}
export const aimX = (at: number) => ((at % COLS) + 1) * S;
export const aimY = (at: number) => (Math.floor(at / COLS) + 1) * S;
export const strideToward = (start: number, end: number) =>
  2 * idx(Math.sign(aimX(end) - aimX(start)), Math.sign(aimY(end) - aimY(start)));

// Diagonal footprints meet at a corner. Trace all four tiles between
// positions so the shoulders cannot pass through a building on the way.
export function clearStride(start: number, stride: number, terrain: Uint8Array) {
  if (!canFitGiant(start + stride, (i) => !terrain[i])) return false;
  if (!diagonalStride(stride)) return true;
  const solid = (i: number) => !!terrain[i];
  return wideCells.every((offset) => {
    const a = start + offset,
      b = a + stride;
    return obstruction(a % COLS, Math.floor(a / COLS), b % COLS, Math.floor(b / COLS), solid) < 0;
  });
}

// Measure perpendicular distance from the red lane and allow half a
// stride forward and back. This covers the gap between diagonal poses.
export function inStride(at: number, stride: number, x: number, y: number) {
  const dx = x - aimX(at),
    dy = y - aimY(at);
  if (!diagonalStride(stride)) return Math.abs(dx) <= charge.contact && Math.abs(dy) <= charge.contact;
  const offset = Math.abs(stride) > 2 * COLS ? dy : -dy;
  return Math.abs(dx - offset) <= charge.contact * Math.SQRT2 && Math.abs(dx + offset) <= 2 * S;
}

// Point-blank targets still get the normal swing. A distant area's
// anonymous path hint cannot be hit.
export function chargeTarget(z: Zombie, targets: (Player | TurretTarget)[], terrain: Uint8Array) {
  const x = center(z, "x"),
    y = center(z, "y"),
    start = idx(z.x, z.y);
  let target: number | undefined,
    best = Infinity,
    owner = Infinity;
  for (const p of targets) {
    if ("id" in p && (!p.health || !p.id || p.inv > charge.windup)) continue;
    const id = "id" in p ? p.id : p.tile;
    const dx = p.x - x,
      dy = p.y - y;
    const ax = Math.abs(dx),
      ay = Math.abs(dy);
    const diagonal = Math.min(ax, ay) > charge.contact;
    const along = diagonal ? (ax + ay) * Math.SQRT1_2 : Math.max(ax, ay);
    if (along < 5 * S || along > charge.strides * 2 * S) continue;
    if (diagonal && Math.abs(ax - ay) > charge.contact * Math.SQRT2) continue;
    const distance = dx * dx + dy * dy;
    if (distance > best || (distance === best && id >= owner)) continue;
    const step = 2 * idx(diagonal || ax > ay ? Math.sign(dx) : 0, diagonal || ay > ax ? Math.sign(dy) : 0);
    let end = start,
      steps = 0;
    while (steps < strideCount(step) && clearStride(end, step, terrain)) {
      end += step;
      steps++;
    }
    // Never start a charge at someone on the far side of a solid prop.
    if (steps < Math.round(along / (2 * S * (diagonal ? Math.SQRT2 : 1)))) continue;
    target = end;
    best = distance;
    owner = id;
  }
  return target;
}

// The shock reaches nearby blocks and players, but never cuts through
// solid scenery. Start on the closest of the four tiles under the mark.
export function inSlam(at: number, x: number, y: number, terrain: Uint8Array) {
  const cx = aimX(at),
    cy = aimY(at);
  if ((x - cx) ** 2 + (y - cy) ** 2 > charge.radius ** 2) return false;
  const ax = cx / S - Number(x < cx),
    ay = cy / S - Number(y < cy);
  return obstruction(ax, ay, Math.floor(x / S), Math.floor(y / S), (i) => !!terrain[i]) < 0;
}

// Only the giant needs an extra integer in a saved or transferred row.
// All timed phases use its normal action delay, on the receiving clock.
export function chargeCode(state: Charge | undefined) {
  if (!state) return 0;
  if (state.phase === "cooldown") return -state.turns;
  if (state.phase === "dazed") return 1;
  const lane = 8 * state.target + 4 * Number(!!state.wall) + breaches.indexOf(state.pierced);
  return 2 + lane * moving.length + moving.indexOf(state.phase);
}
export function readCharge(code: number): Charge {
  if (code === 1) return { phase: "dazed" };
  if (code < 0) return { phase: "cooldown", turns: -code };
  const lane = Math.floor((code - 2) / moving.length);
  const pierced = breaches[lane & 3];
  return {
    phase: moving[(code - 2) % moving.length],
    target: lane >> 3,
    ...(lane & 4 ? { wall: true } : {}),
    ...(pierced && { pierced }),
  };
}
export function validCharge(code: number, start: number) {
  if (!Number.isSafeInteger(code) || code < -charge.cooldown || code >= 2 + 8 * COLS * ROWS * moving.length)
    return false;
  if (code <= 1) return true;
  const lane = readCharge(code);
  if (!("target" in lane) || (lane.pierced && lane.phase === "windup")) return false;
  const target = lane.target;
  const x = Math.abs((start % COLS) - (target % COLS));
  const y = Math.abs(Math.floor(start / COLS) - Math.floor(target / COLS));
  if (x && y && x !== y) return false;
  if (typeof lane.pierced === "string" && x !== y) return false;
  if (lane.pierced === "midpoint" && lane.phase !== "breach") return false;
  const length = Math.max(x, y);
  return (
    length > 0 && length <= 2 * strideCount(strideToward(start, target)) && canFitGiant(target, () => true)
  );
}
