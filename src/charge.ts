import type { Player, Zombie } from "./game.ts";
import { S, COLS, ROWS, idx } from "./grid.ts";
import { canFitGiant, center, obstruction } from "./infected.ts";
import { HZ } from "./wave-budget.ts";

// The player chooses the direction, never the distance. The red lane
// follows six two-tile strides, clipped only by solid scenery and edges.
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
export type Lane = {
  readonly phase: (typeof moving)[number];
  readonly target: number;
  readonly pierced?: true;
  readonly wall?: true;
};
export type Charge =
  Lane | { readonly phase: "dazed" } | { readonly phase: "cooldown"; readonly turns: number };

// Direction 0..3 means right, down, left, up. Only a struck player
// needs this extra state. The age travels with the player on a handoff.
export type Knockback = { readonly by: number; readonly direction: number; readonly age: number };
export const knockCode = (k: Knockback) => k.by * 512 + k.age * 4 + k.direction;
export const validKnock = (n: number) =>
  Number.isSafeInteger(n) && n >= 512 && n < 0x100000000 * 512 && n % 512 < 4 * charge.remember;
export const readKnock = (n: number): Knockback => ({
  by: Math.floor(n / 512),
  age: Math.floor((n % 512) / 4),
  direction: n % 4,
});
export const throwX = [1, 0, -1, 0] as const;
export const throwY = [0, 1, 0, -1] as const;
export const fullRun = (a: number, b: number) =>
  Math.abs(a - b) === charge.strides * 2 || Math.abs(a - b) === charge.strides * 2 * COLS;

// A stop between strides can place the impact on an odd grid line.
export function validLanding(at: number) {
  const x = at % COLS,
    y = Math.floor(at / COLS);
  return x > 0 && x + 2 < COLS && y > 0 && y + 2 < ROWS;
}
export const aimX = (at: number) => ((at % COLS) + 1) * S;
export const aimY = (at: number) => (Math.floor(at / COLS) + 1) * S;
export const strideToward = (start: number, end: number) =>
  Math.sign(end - start) * (Math.abs(end - start) >= COLS ? 2 * COLS : 2);

// Point-blank targets still get the normal swing. Pick one real fighter
// in a straight lane. A distant area's anonymous path hint cannot be hit.
export function chargeTarget(z: Zombie, players: Player[], terrain: Uint8Array) {
  const x = center(z, "x"),
    y = center(z, "y"),
    start = idx(z.x, z.y);
  let target: number | undefined,
    best = Infinity,
    owner = Infinity;
  for (const p of players) {
    if (!p.health || !p.id || p.inv > charge.windup) continue;
    const dx = p.x - x,
      dy = p.y - y;
    const horizontal = Math.abs(dx) >= Math.abs(dy);
    const along = horizontal ? dx : dy,
      across = horizontal ? dy : dx;
    if (
      Math.abs(along) < 5 * S ||
      Math.abs(along) > charge.strides * 2 * S ||
      Math.abs(across) > charge.contact
    )
      continue;
    const distance = dx * dx + dy * dy;
    if (distance > best || (distance === best && p.id >= owner)) continue;
    const step = Math.sign(along) * (horizontal ? 2 : 2 * COLS);
    let end = start,
      steps = 0;
    while (steps < charge.strides && canFitGiant(end + step, (j) => !terrain[j])) {
      end += step;
      steps++;
    }
    // Never start a charge at someone on the far side of a solid prop.
    if (steps < Math.round(Math.abs(along) / (2 * S))) continue;
    target = end;
    best = distance;
    owner = p.id;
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
  const lane = 4 * state.target + 2 * Number(!!state.wall) + Number(!!state.pierced);
  return 2 + lane * moving.length + moving.indexOf(state.phase);
}
export function readCharge(code: number): Charge {
  if (code === 1) return { phase: "dazed" };
  if (code < 0) return { phase: "cooldown", turns: -code };
  const lane = Math.floor((code - 2) / moving.length);
  return {
    phase: moving[(code - 2) % moving.length],
    target: lane >> 2,
    ...(lane & 2 ? { wall: true } : {}),
    ...(lane & 1 ? { pierced: true } : {}),
  };
}
export function validCharge(code: number, start: number) {
  if (!Number.isSafeInteger(code) || code < -charge.cooldown || code >= 2 + 4 * COLS * ROWS * moving.length)
    return false;
  if (code <= 1) return true;
  const lane = readCharge(code);
  if (!("target" in lane) || (lane.pierced && lane.phase === "windup")) return false;
  const target = lane.target;
  const x = Math.abs((start % COLS) - (target % COLS));
  const y = Math.abs(Math.floor(start / COLS) - Math.floor(target / COLS));
  return (!x || !y) && x + y > 0 && x + y <= charge.strides * 2 && canFitGiant(target, () => true);
}
