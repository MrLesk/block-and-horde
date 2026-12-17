import type { Player, Zombie } from "./game.ts";
import { S, COLS, ROWS, idx } from "./grid.ts";
import { canFitGiant, center, obstruction } from "./infected.ts";
import { HZ } from "./wave-budget.ts";

// A rush uses the same aligned two-tile strides as a walking Colossus.
// One last stride is the reach of its fists. The mark stays on the floor
// where the victim stood, even after they dodge or leave the game.
export const charge = {
  windup: Math.round(1.1 * HZ),
  stride: 3,
  recovery: 3 * HZ,
  vulnerable: 2,
  cooldown: 6, // ordinary turns after the stun
  strides: 6,
  radius: 2.25 * S,
  damage: 70,
  force: 650,
} as const;

const moving = ["windup", "rush", "breach"] as const;
export type Lane = {
  readonly phase: (typeof moving)[number];
  readonly target: number;
  readonly pierced?: true;
};
export type Charge =
  Lane | { readonly phase: "dazed" } | { readonly phase: "cooldown"; readonly turns: number };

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
    if (Math.abs(along) < 5 * S || Math.abs(along) > charge.strides * 2 * S || Math.abs(across) > S * 1.5)
      continue;
    const distance = dx * dx + dy * dy;
    if (distance > best || (distance === best && p.id >= owner)) continue;
    const step = Math.sign(along) * (horizontal ? 2 : 2 * COLS);
    const end = start + step * Math.round(Math.abs(along) / (2 * S));
    let i = start;
    while (i !== end && canFitGiant(i + step, (j) => !terrain[j])) i += step;
    if (i !== end) continue;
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
  const lane = 2 * state.target + Number(!!state.pierced);
  return 2 + lane * moving.length + moving.indexOf(state.phase);
}
export function readCharge(code: number): Charge {
  if (code === 1) return { phase: "dazed" };
  if (code < 0) return { phase: "cooldown", turns: -code };
  const lane = Math.floor((code - 2) / moving.length);
  return {
    phase: moving[(code - 2) % moving.length],
    target: lane >> 1,
    ...(lane & 1 ? { pierced: true } : {}),
  };
}
export function validCharge(code: number, start: number) {
  if (!Number.isSafeInteger(code) || code < -charge.cooldown || code >= 2 + 2 * COLS * ROWS * moving.length)
    return false;
  if (code <= 1) return true;
  const lane = readCharge(code);
  if (!("target" in lane) || (lane.pierced && lane.phase === "windup")) return false;
  const target = lane.target;
  const x = Math.abs((start % COLS) - (target % COLS));
  const y = Math.abs(Math.floor(start / COLS) - Math.floor(target / COLS));
  return (!x || !y) && x + y > 0 && x + y <= charge.strides * 2 && canFitGiant(target, () => true);
}
