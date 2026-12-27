import { W, H, isSlot, isStructure, GRENADE, MAX_ARMOR, type Player } from "../game.ts";
import type { Reader, Writer } from "./codec.ts";

// Encode a straight walk of 1..7 steps, including blocked movement on
// either axis. Infer the stride from the *actor's* walk counter. Other
// areas can advance by different amounts between two camera updates.
// Bits 0..3 select a direction, bit 4 is facing, bits 5..7 hold steps-1.
const directions = [
  [0, 0],
  [3, 0],
  [-3, 0],
  [0, 3],
  [0, -3],
  [2, 2],
  [2, -2],
  [-2, 2],
  [-2, -2],
  [2, 0],
  [-2, 0],
  [0, 2],
  [0, -2],
];
const offsets = new Int8Array(49).fill(-1);
for (const [i, [x, y]] of directions.entries()) offsets[x + 3 + (y + 3) * 7] = i;

export function stride(a: number[], b: number[]) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    steps = (24 + b[2] - a[2]) % 24;
  if (!dx && !dy && !steps) return 13 | (b[4] < 0 ? 16 : 0);
  if (
    steps > 0 &&
    steps <= 7 &&
    Math.abs(dx) <= 3 * steps &&
    Math.abs(dy) <= 3 * steps &&
    dx % steps === 0 &&
    dy % steps === 0
  ) {
    const dir = offsets[dx / steps + 3 + (dy / steps + 3) * 7];
    if (dir !== -1) {
      return ((steps - 1) << 5) | (b[4] < 0 ? 16 : 0) | dir;
    }
  }
  return -1;
}

export function walk(a: number[], n: number) {
  if (n === 13 || n === 29) {
    a[4] = n === 13 ? 1 : -1;
    return;
  }
  if (n < 0 || n >= 224) throw Error("Invalid stride");
  const dir = directions[n & 15],
    steps = 1 + (n >> 5);
  if (!dir) throw Error("Invalid stride");
  a[0] += dir[0] * steps;
  a[1] += dir[1] * steps;
  a[2] = (a[2] + steps) % 24;
  a[4] = n & 16 ? -1 : 1;
}

export const pose = (p: number[]) => p[2] + (p[4] < 0 ? 32 : 0);
// Keep health and armor in one field so a hit changes one value. A zero
// still means down. Unarmored players still take one byte. While alive,
// distinguish a broken vest from a fresh spawn for cross-border rescues.
const HP_RANGE = 128;
export function vitals(p: Player) {
  if (!Number.isSafeInteger(p.health) || p.health < 0 || p.health > 100) return -1;
  if (p.armor === undefined) return p.health;
  if (!Number.isSafeInteger(p.armor) || p.armor < 0 || (!p.health && p.armor)) return -1;
  return p.health ? p.health + HP_RANGE * (p.armor + 1) : 0;
}
export const healthOf = (value: number) => value % HP_RANGE;
export const armorOf = (value: number) => Math.floor(value / HP_RANGE) - 1;
export function validVitals(value: number, limit = MAX_ARMOR) {
  if (value === 0) return true;
  const hp = healthOf(value);
  const armor = armorOf(value);
  return hp > 0 && hp <= 100 && (armor < 0 || (limit > 0 && armor <= limit));
}
export function writeActor(out: Writer, p: number[]) {
  out
    .uint(p[0])
    .uint(p[1])
    .byte(pose(p))
    .uint(p[5])
    .int(p[6])
    .byte(p[8] * 16 + p[9])
    .byte(p[15]);
}
export function allowedSlots(slot: number, gun: number) {
  return isSlot(slot) && isSlot(gun) && !isStructure(gun) && gun !== GRENADE;
}
// Both a nearby observer and a newly connected camera start with the same
// private fields cleared. New supplies stay private by default.
const visible = [0, 1, 2, 4, 5, 6, 8, 9, 15, 18];
export function publicActor(fields: number, source?: number[]) {
  const row = new Array<number>(fields).fill(0);
  row[3] = row[17] = -1; // No input receipt or rapid-fire timer.
  if (source) for (const i of visible) row[i] = source[i];
  return row;
}
export function readActor(r: Reader, fields: number) {
  const x = r.uint(W - 1),
    y = r.uint(H - 1),
    f = r.byte(),
    hp = r.uint(),
    inv = r.int(),
    slots = r.byte(),
    revive = r.byte();
  const slot = slots >> 4,
    gun = slots & 15;
  if ((f & 31) > 23 || f >= 64 || !validVitals(hp) || !allowedSlots(slot, gun)) throw Error("Invalid actor");
  const row = publicActor(fields);
  row[0] = x;
  row[1] = y;
  row[2] = f & 31;
  row[4] = f & 32 ? -1 : 1;
  row[5] = hp;
  row[6] = inv;
  row[8] = slot;
  row[9] = gun;
  row[15] = revive;
  return row;
}
