import {
  charge,
  chargeCode,
  readCharge,
  validCharge,
  type Charge,
  type Knockback,
  knockCode,
  readKnock,
  validKnock,
} from "./charge.ts";
import { COLOSSUS, canFitGiant } from "./infected.ts";
import { COLS, ROWS, GRENADE, armorCapacity, isLob, isSlot, isStructure, supplies, variants, type World } from "./game.ts";
import { validDamage } from "./props.ts";
import { MAX_PLAYERS } from "./session.ts";

// Repeated field names dominate the full copy sent on a mid-game join.
// Keep JSON's exact numbers and existing ordered transport. Both sides use
// a fixed, versioned column order. A new field must be accounted for here.
const tables = ["players", "zombies", "walls", "grenades", "rockets", "crates"] as const;
type Table = (typeof tables)[number];
type Columns<T> = { [K in keyof T]-?: 0 };
const fields = {
  players: {
    id: 0,
    x: 0,
    y: 0,
    face: 0,
    health: 0,
    inv: 0,
    cool: 0,
    slot: 0,
    gun: 0,
    ammo: 0,
    grenades: 0,
    shells: 0,
    rockets: 0,
    belt: 0,
    walk: 0,
    revive: 0,
    kills: 0,
    built: 0,
    looted: 0,
    barricades: 0,
    fortified: 0,
    spikes: 0,
    blastWalls: 0,
    turrets: 0,
    snares: 0,
    packs: 0,
    rapid: 0,
    lastBite: 0,
    fuel: 0,
    rounds: 0,
    drum: 0,
    armor: 0,
    knockback: 0,
  },
  zombies: { id: 0, kind: 0, x: 0, y: 0, from: 0, moved: 0, delay: 0, hp: 0, hit: 0, charge: 0 },
  walls: { x: 0, y: 0, kind: 0, hp: 0, pressure: 0, who: 0, fuse: 0 },
  grenades: { who: 0, x: 0, y: 0, tx: 0, ty: 0, end: 0, kind: 0 },
  rockets: { who: 0, x: 0, y: 0, tx: 0, ty: 0, end: 0, start: 0 },
  crates: { x: 0, y: 0, end: 0 },
} satisfies { [K in Table]: Columns<World[K][number]> };
const layout = tables.map((table) => ({ table, columns: Object.keys(fields[table]) }));
type Row = (number | null)[];
type Snapshot = Omit<World, Table> & Record<Table, Row[]>;
const counters = [
  "seed",
  "tick",
  "wave",
  "peak",
  "spawning",
  "spawned",
  "countdown",
  "intermission",
  "kills",
  "packs",
  "nextId",
] as const;
const isGun = (value: unknown) => isSlot(value) && value !== GRENADE && !isStructure(value);

export function packWorld(world: World) {
  const packed = { ...world } as unknown as Snapshot;
  for (const { table, columns } of layout) {
    const source: Record<string, number | Charge | Knockback | undefined>[] = world[table];
    const rows: Row[] = [];
    for (const entity of source) {
      const row: Row = [];
      for (const column of columns) {
        const value = entity[column];
        // Omit the optional tails for ordinary zombies and players.
        if ((column === "charge" || column === "knockback") && !value) continue;
        if (typeof value === "object") row.push("phase" in value ? chargeCode(value) : knockCode(value));
        else row.push(value ?? null);
      }
      rows.push(row);
    }
    packed[table] = rows;
  }
  return packed;
}

export function unpackWorld(packed: Snapshot): World | undefined {
  if (
    !packed ||
    packed.tick < 0 ||
    typeof packed.over !== "boolean" ||
    typeof packed.friendlyFire !== "boolean" ||
    (packed.combo !== undefined &&
      (!Number.isSafeInteger(packed.combo?.start) || !Number.isSafeInteger(packed.combo.kills))) ||
    (packed.lastTier !== undefined && ![0, 1, 2].includes(packed.lastTier)) ||
    counters.some((key) => !Number.isSafeInteger(packed[key])) ||
    (packed.lastDrop !== undefined && !Number.isSafeInteger(packed.lastDrop))
  )
    return;
  if (packed.propDamage !== undefined) {
    const damage = packed.propDamage;
    if (!damage || typeof damage !== "object" || Array.isArray(damage)) return;
    for (const key in damage)
      if (String(+key) !== key || !validDamage(+key, damage[key])) return;
  }
  if (packed.pendingSpawns !== undefined) {
    if (!Array.isArray(packed.pendingSpawns) || !packed.pendingSpawns.length) return;
    let end = 0,
      total = 0;
    for (const range of packed.pendingSpawns) {
      if (!Array.isArray(range) || range.length !== 2 || !range.every(Number.isSafeInteger)) return;
      const [first, count] = range;
      if (first < end || count < 1) return;
      end = first + count;
      total += count;
    }
    if (total > packed.spawning || end > packed.spawned + total) return;
  }
  const world = { ...packed } as Record<string, unknown>;
  for (const { table, columns } of layout) {
    const rows = packed[table];
    const max = table === "players" ? MAX_PLAYERS : Math.max(COLS * ROWS, MAX_PLAYERS * 4);
    if (!Array.isArray(rows) || rows.length > max) return;
    const entities = [];
    for (const row of rows) {
      if (
        !Array.isArray(row) ||
        (row.length !== columns.length &&
          !((table === "zombies" || table === "players") && row.length === columns.length - 1))
      )
        return;
      const entity: Record<string, number | Charge | Knockback> = {};
      for (let i = 0; i < row.length; i++) {
        const value = row[i],
          name = columns[i];
        if (value === null && (name === "rapid" || name === "lastBite" || name === "armor")) continue;
        if (!Number.isSafeInteger(value)) return;
        if (name === "charge") {
          if (entity.kind !== COLOSSUS || !value || !validCharge(value, row[2]! + COLS * row[3]!)) return;
          entity.charge = readCharge(value);
        } else if (name === "knockback") {
          if (!value || !validKnock(value)) return;
          entity.knockback = readKnock(value);
        } else entity[name] = value!;
      }
      entities.push(entity);
    }
    world[table] = entities;
  }
  // Avoid invalid lookups in the simulation and renderer when a peer
  // supplies an incomplete copy or an unknown item or enemy type.
  const result = world as World;
  const ids = new Set<number>();
  if (!result.players.length) return;
  for (const p of result.players) {
    if (p.id < 1 || p.id > 0xffffffff || ids.has(p.id) || !isSlot(p.slot) || !isGun(p.gun)) return;
    if (p.looted < 0 || p.health < 0 || p.health > 100) return;
    if (p.armor !== undefined && (!p.looted || p.armor < 0 || p.armor > (p.health ? armorCapacity(p.looted) : 0))) return;
    if (p.lastBite !== undefined && (!p.inv || p.lastBite < 1 || p.lastBite >= charge.damage)) return;
    for (const { stock, capacity } of supplies) if (p[stock] < 0 || p[stock] > capacity) return;
    ids.add(p.id);
  }
  if (
    result.zombies.some(
      (z) => !variants[z.kind] || (z.kind === COLOSSUS && !canFitGiant(z.x + COLS * z.y, () => true)),
    ) ||
    result.walls.some((b) => !isSlot(b.kind) || !isStructure(b.kind)) ||
    result.grenades.some((g) => !isLob(g.kind))
  )
    return;
  return result;
}
