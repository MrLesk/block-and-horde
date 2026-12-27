// The simulation only uses fixed steps and integers. Snapshots contain plain JSON.
// The cells used for navigation and crowd occupancy are independent of the camera.
import {
  charge,
  chargeCode,
  chargeTarget,
  fullRun,
  knockCode,
  throwX,
  throwY,
  type Knockback,
  aimX,
  aimY,
  clearStride,
  diagonalStride,
  inStride,
  strideTicks,
  strideToward,
  inSlam,
  type Charge,
  type Lane,
} from "./charge.ts";
import { S, COLS, ROWS, W, H, CX, CY, coord, grid, idx, inMap } from "./grid.ts";
import {
  LASHER,
  BLOATER,
  COLOSSUS,
  variants,
  zombieKind,
  dropsCrate,
  lootRoll,
  wideCells,
  center,
  hitRadius,
  occupy,
  ColossusPath,
  obstruction,
} from "./infected.ts";
export { S, COLS, ROWS, W, H, CX, CY, coord, grid } from "./grid.ts";
export { variants, zombieKind, dropsCrate } from "./infected.ts";

import { clearProp, propAt, props, removable, terrain, type Prop, type PropDamage } from "./props.ts";
export { props, terrain, type Prop } from "./props.ts";

import { isEntrance, SAFE_DISTANCE, spawnChoices } from "./spawn.ts";
import { ACTIVE_LIMIT, HZ, openingPack, waveBudget, wavePace } from "./wave-budget.ts";
export { ACTIVE_LIMIT, HZ, waveBudget };
export const WALK_STEP = 3;
export const CRATE_TICKS = 12 * HZ,
  CRATE_GAP = 8 * HZ,
  CRATE_HEALTH = 25,
  RAPID_TICKS = 5 * HZ;
// Personal pickups count even when the vest is full. A broken vest keeps
// its level for the next crate, including after a revive.
export const ARMOR_CRATES = [1, 3, 6] as const;
export const ARMOR_PLATE = 10;
export const MAX_ARMOR = ARMOR_CRATES.length * ARMOR_PLATE;
export function armorLevel(looted: number) {
  let level = 0;
  while (level < ARMOR_CRATES.length && looted >= ARMOR_CRATES[level]) level++;
  return level;
}
export const armorCapacity = (looted: number) => armorLevel(looted) * ARMOR_PLATE;
export const WALL_HP = 360,
  BUILD_RANGE = 88,
  BUILD_TILES = Math.ceil(BUILD_RANGE / S);
const LASH_RANGE = 3 * S,
  AUTO_RANGE = 10 * S,
  CAMP_RADIUS = BUILD_TILES;
export const KILLS_PER_BARRICADE = 10,
  REVIVE_TICKS = 2 * HZ;
export const PISTOL = 0,
  UZI = 1,
  BARRICADE = 2,
  FORTIFIED = 3,
  GRENADE = 4,
  SHOTGUN = 5,
  SPIKES = 6,
  BAZOOKA = 7,
  BLAST_WALL = 8,
  MINIGUN = 9,
  FLAMETHROWER = 10,
  SNIPER = 11,
  TURRET = 12,
  LAUNCHER = 13,
  SNARE = 14;
// "after" counts completed waves. The next wave starts on the last kill.
export const equipment = [
  { name: "Pistol", icon: "pistol", after: 0, manual: 10, auto: 14, damage: 1 },
  {
    name: "Uzi",
    icon: "uzi",
    after: 0,
    manual: 4,
    auto: 6,
    damage: 2,
    maxHits: 2,
    stock: "ammo",
    capacity: 60,
    refill: 32,
    crate: 32,
    shared: 4,
  },
  {
    name: "Barricade",
    icon: "barricade",
    after: 0,
    stock: "barricades",
    capacity: 16,
    refill: 6,
    hp: WALL_HP,
  },
  {
    name: "Fortified wall",
    icon: "fortified",
    after: 0,
    stock: "fortified",
    capacity: 12,
    refill: 2,
    hp: 1000,
  },
  {
    name: "Grenade",
    icon: "grenade",
    after: 0,
    stock: "grenades",
    capacity: 6,
    refill: 1,
    crate: 2,
    shared: 0,
    flight: 14,
    radius: 5 * S,
    damage: 3,
    wallDamage: 180,
  },
  {
    name: "Shotgun",
    icon: "shotgun",
    after: 1,
    tip: "Seven shots in a wide spread",
    // Offsets on either side of the center shot.
    spread: [-0.39, -0.26, -0.13, 0.13, 0.26, 0.39],
    manual: 13,
    auto: 19,
    damage: 1,
    range: 150,
    stock: "shells",
    capacity: 20,
    refill: 10,
    crate: 10,
    shared: 1,
  },
  {
    name: "Spike wall",
    icon: "spikes",
    after: 2,
    tip: "Hurts zombies that attack it",
    stock: "spikes",
    capacity: 8,
    refill: 1,
    hp: 40,
    damage: 1,
  },
  {
    name: "Bazooka",
    icon: "bazooka",
    after: 3,
    tip: "Rockets explode on impact",
    manual: 26,
    auto: 30,
    damage: 5,
    wallDamage: 360,
    radius: 6 * S,
    stock: "rockets",
    capacity: 5,
    refill: 2,
    crate: 2,
    shared: 0,
  },
  {
    name: "Blast wall",
    icon: "blastwall",
    after: 4,
    tip: "Zombie hits and blasts set it off",
    stock: "blastWalls",
    capacity: 4,
    refill: 1,
    hp: 1,
    fuse: 9,
    radius: 5 * S,
    damage: 4,
    wallDamage: 240,
  },
  {
    name: "Minigun",
    icon: "minigun",
    after: 5,
    tip: "Tears through packed crowds",
    manual: 1,
    auto: 3,
    damage: 1,
    maxHits: 2,
    stock: "belt",
    capacity: 180,
    refill: 84,
    crate: 84,
    shared: 10,
  },
  {
    name: "Flamethrower",
    icon: "flamethrower",
    after: 6,
    tip: "Hits groups of zombies at close range",
    manual: 3,
    auto: 5,
    damage: 1,
    range: 8 * S,
    coneSlope: 0.1,
    stock: "fuel",
    capacity: 90,
    refill: 42,
    crate: 48,
    shared: 6,
  },
  {
    name: "Sniper",
    icon: "sniper",
    after: 7,
    tip: "Pierces up to 8 zombies in a line",
    manual: 30,
    auto: 36,
    damage: 5,
    maxHits: 8,
    range: 40 * S,
    stock: "rounds",
    capacity: 12,
    refill: 6,
    crate: 6,
    shared: 1,
  },
  {
    name: "Turret",
    icon: "turret",
    after: 8,
    tip: "Auto-fires over barricades",
    stock: "turrets",
    capacity: 2,
    initial: 0,
    refill: 0,
    crate: 1,
    hp: 24,
    damage: 1,
    range: 8 * S,
    interval: HZ / 2,
  },
  {
    name: "Grenade Launcher",
    icon: "launcher",
    after: 15,
    tip: "Lob six rounds over cover",
    manual: 8,
    auto: 12,
    damage: 6,
    wallDamage: 240,
    radius: 4 * S,
    range: 24 * S,
    flight: 10,
    stock: "drum",
    capacity: 6,
    refill: 2,
    crate: 2,
    shared: 0,
  },
  {
    name: "Snare",
    icon: "snare",
    after: 0,
    tip: "Holds one zombie for 30s. Killing it breaks the snare",
    stock: "snares",
    capacity: 3,
    refill: 1,
    hp: 30 * HZ,
  },
] as const;
export const supplies = equipment.filter((item) => "stock" in item);
const ammoSupplies = supplies.filter((item) => "shared" in item);
export function startingStock(item: (typeof supplies)[number]) {
  return "initial" in item ? item.initial : item.capacity;
}
function restock(p: Player, item: (typeof supplies)[number], amount: number) {
  const before = p[item.stock];
  p[item.stock] = Math.min(item.capacity, before + amount);
  return p[item.stock] > before;
}
export type Slot = Gun | Structure | typeof GRENADE;
export type Gun =
  | typeof PISTOL
  | typeof UZI
  | typeof SHOTGUN
  | typeof BAZOOKA
  | typeof MINIGUN
  | typeof FLAMETHROWER
  | typeof SNIPER
  | typeof LAUNCHER;
export function hitLimit(gun: Gun) {
  const item = equipment[gun];
  return "maxHits" in item ? item.maxHits : 1;
}
export const defenseSlots = [BARRICADE, FORTIFIED, SPIKES, BLAST_WALL, TURRET, SNARE] as const;
export type Structure = (typeof defenseSlots)[number];
export function returnDefense(p: Builder, kind: Structure) {
  const { stock, capacity } = equipment[kind];
  if (p[stock] < capacity) p[stock]++;
}
// Slot IDs stay stable in saved games and on the wire. This is the order players see.
export const toolbar: readonly Slot[] = [
  PISTOL,
  UZI,
  GRENADE,
  SHOTGUN,
  BAZOOKA,
  MINIGUN,
  FLAMETHROWER,
  SNIPER,
  LAUNCHER,
  ...defenseSlots,
];
export const isStructure = (slot?: Slot): slot is Structure => slot !== undefined && "hp" in equipment[slot];
export const isSlot = (value: unknown): value is Slot =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value < equipment.length;
export const overlapsPlayer = (x: number, y: number, px: number, py: number) =>
  Math.abs(px - coord(x)) < 11 && Math.abs(py - coord(y)) < 11;
export const cleared = (w: World) => Math.max(0, w.wave - (w.intermission ? 0 : 1));
export const hasSupply = (p: Player, slot: Slot) => {
  const item = equipment[slot];
  // An empty build slot can still repair another defense or salvage a wall.
  return "hp" in item || !("stock" in item) || p[item.stock] > 0;
};
// Step down without wrapping. A held trigger must never select a grenade.
export function lowerGun(p: Player, from: Slot, completed: number): Gun {
  for (let i = toolbar.indexOf(from) - 1; i >= 0; i--) {
    const slot = toolbar[i];
    if (slot !== GRENADE && !isStructure(slot) && equipment[slot].after <= completed && hasSupply(p, slot))
      return slot;
  }
  return PISTOL;
}
// The controls and network encoder also need to know if a shot can fire this tick.
export const cooldownStep = (p: Player) => (p.rapid ? 2 : 1);

export type Player = {
  id: number;
  x: number;
  y: number;
  face: number;
  health: number;
  armor?: number; // Absent before the first pickup, zero when broken.
  inv: number;
  lastBite?: number;
  knockback?: Knockback;
  cool: number;
  slot: Slot;
  gun: Gun;
  ammo: number;
  grenades: number;
  shells: number;
  rockets: number;
  belt: number;
  fuel: number;
  rounds: number;
  drum: number;
  walk: number;
  revive: number;
  kills: number;
  built: number;
  looted: number;
  barricades: number;
  fortified: number;
  spikes: number;
  blastWalls: number;
  turrets: number;
  snares: number;
  packs: number;
  rapid?: number;
};
export type Builder = Pick<Player, "id" | "x" | "y" | "built" | (typeof equipment)[Structure]["stock"]>;
export type Zombie = {
  id: number;
  kind: number;
  x: number;
  y: number;
  from: number;
  moved: number;
  delay: number;
  hp: number;
  hit: number;
  charge?: Charge;
};
export type Wall = {
  x: number;
  y: number;
  kind: Structure;
  hp: number;
  pressure: number;
  who: number;
  fuse: number;
};
// Turret positions use the same world coordinates as players for aiming.
// The wall itself stays in tile coordinates and owns all damage.
export type TurretTarget = {
  wall: Wall;
  x: number;
  y: number;
  tile: number;
  distance?: Uint16Array;
};
export type Projectile = { who: number; x: number; y: number; tx: number; ty: number; end: number };
export type Grenade = Projectile & { kind: typeof GRENADE | typeof LAUNCHER };
export const isLob = (slot: unknown): slot is Grenade["kind"] => slot === GRENADE || slot === LAUNCHER;
export type Rocket = Projectile & { start: number };
export type Crate = { x: number; y: number; end: number };
// One tile plus the player's four-pixel radius allows a pass in the next row.
const CRATE_REACH = S + 4;
export const inCrateRange = (p: Pick<Player, "x" | "y">, crate: Crate) =>
  (p.x - crate.x) ** 2 + (p.y - crate.y) ** 2 <= CRATE_REACH ** 2;

// A Bloater's death uses the normal blast rules, including cross-area credit.
export const GORE = equipment.length;
export type BlastKind = Grenade["kind"] | typeof BAZOOKA | typeof BLAST_WALL | typeof GORE;
export const gore = { radius: 3 * S, damage: 3, wallDamage: 120 };
export const playerDamage = (damage: number) => damage * 10;
export const payload = (kind: BlastKind) => (kind === GORE ? gore : equipment[kind]);
export type Impact = Pick<Grenade, "who" | "tx" | "ty">;
export type Flame = { who: number; x: number; y: number; ux: number; uy: number; friendlyFire: boolean };
export type Command = {
  slot?: Slot;
  dx: number;
  dy: number;
  ax: number;
  ay: number;
  fire: 0 | 1 | 2;
  action: 0 | 1 | 2 | 3; // None, build, salvage, toss. Each is consumed once by the host.
};
export const idle = (): Command => ({ dx: 0, dy: 0, ax: 0, ay: 0, fire: 0, action: 0 });
export type Frame = Record<number, Command>;
export type World = {
  seed: number;
  tick: number;
  wave: number;
  peak: number;
  spawning: number;
  spawned: number;
  // Gaps in the spawn sequence after merging areas that ran at different
  // speeds. Each pair is the first unspent ordinal and the length of a run.
  pendingSpawns?: [number, number][];
  countdown: number;
  intermission: number;
  kills: number;
  packs: number;
  nextId: number;
  over: boolean;
  players: Player[];
  zombies: Zombie[];
  walls: Wall[];
  grenades: Grenade[];
  rockets: Rocket[];
  crates: Crate[];
  propDamage?: PropDamage;
  lastDrop?: number;
  lastTier?: number;
  combo?: { start: number; kills: number };
  friendlyFire: boolean;
};
// A one-time find shares the live crate cap and spacing with kill drops,
// but it neither consumes nor waits for the kill streak cooldown.
export const WOOD_DROP = 3;
export const crateLimit = (w: World) => Math.min(16, 2 + w.peak);
// A quick streak can earn two extra drops during the ordinary cooldown.
// Higher tiers can bypass the timer once, never the spacing or live limit.
export function crateTier(w: World) {
  // Checkpoints and neighboring areas can share the previous window.
  const prior = w.combo && w.tick - w.combo.start < 2 * HZ ? w.combo : undefined;
  const n = (prior?.kills ?? 0) + 1;
  w.combo = { start: prior?.start ?? w.tick, kills: n };
  return n >= 16 ? 2 : n >= 6 ? 1 : 0;
}
export const canDrop = (w: World, active = w.crates.length, tier = 0) =>
  active < crateLimit(w) &&
  (tier === WOOD_DROP || w.lastDrop === undefined ||
    tier > (w.lastTier ?? 0) ||
    w.tick - w.lastDrop >= CRATE_GAP / Math.sqrt(w.peak));
export function recordDrop(w: World, tier: number) {
  if (tier === WOOD_DROP) return;
  w.lastDrop = w.tick;
  w.lastTier = tier;
}
export type Effect = {
  type:
    | "place"
    | "repair"
    | "remove"
    | "break"
    | "shatter"
    | "chip"
    | "turretStrike"
    | "hit"
    | "kill"
    | "fire"
    | "toss"
    | "burst"
    | "slam"
    | "windup"
    | "crash"
    | "ouch"
    | "barricade"
    | "pickup"
    | "wave"
    | "revive"
    | "down"
    | "error";
  x: number;
  y: number;
  tx?: number;
  ty?: number;
  who?: number;
  msg?: string;
  armor?: "upgrade" | "repair" | "block" | "depleted" | "break";
  gun?: Gun | typeof TURRET;
  pellet?: boolean;
  radius?: number;
  burst?: Impact;
  kind?: number;
  // Local effect metadata only. The observer can follow a shared target as it moves.
  zombie?: number;
};
export type Plan = {
  x: number;
  y: number;
  kind: Structure;
  existing?: Wall;
  recover?: boolean;
  error?: string;
};
export function rocketPoint(r: Rocket, tick: number) {
  const t = Math.min(1, (tick - r.start) / (r.end - r.start));
  return { x: Math.round(r.x + (r.tx - r.x) * t), y: Math.round(r.y + (r.ty - r.y) * t) };
}
// Use the very same landing point for the aim marker and the simulation.
export function grenadeTarget(p: Player, { ax, ay }: Pick<Command, "ax" | "ay">, kind: Grenade["kind"] = GRENADE) {
  const scale = kind === LAUNCHER ? Math.max(1, Math.hypot(ax, ay) / equipment[LAUNCHER].range) : 1;
  return {
    x: Math.max(S, Math.min(W - S - 1, p.x + Math.round(ax / scale))),
    y: Math.max(S, Math.min(H - S - 1, p.y + Math.round(ay / scale))),
  };
}
const cell = (p: Pick<Player, "x" | "y">) => idx(grid(p.x), grid(p.y));
const dirs = [-COLS, 1, COLS, -1, -COLS + 1, COLS + 1, COLS - 1, -COLS - 1];
// Test the snapped tile's center. Sliding within a tile must not change its range.
export const canReachBlock = (px: number, py: number, x: number, y: number) =>
  inMap(x, y) && (coord(x) - px) ** 2 + (coord(y) - py) ** 2 <= BUILD_RANGE ** 2;
// Keep each tile's legal steps in the original
// direction order so ties still favor the same player in every browser.
class Routes {
  tiles: Uint16Array;
  // Tile IDs fit in 16 bits, but each tile has up to eight route entries.
  end: Uint32Array;
  constructor(ground: Uint8Array, walls?: (Wall | undefined)[], base?: Routes) {
    this.tiles = base ? base.tiles.slice() : new Uint16Array(ground.length * 8);
    this.end = base ? base.end.slice() : new Uint32Array(ground.length);
    if (!base) for (let i = 0; i < ground.length; i++) this.update(i, ground, walls);
  }
  update(i: number, terrain: Uint8Array, walls?: (Wall | undefined)[]) {
    if (!inMap(i % COLS, Math.floor(i / COLS)) || terrain[i]) return;
    let end = i * 8;
    for (let k = 0; k < dirs.length; k++) {
      const j = i + dirs[k];
      if (!inMap(j % COLS, Math.floor(j / COLS)) || terrain[j] || walls?.[j]) continue;
      if (k >= 4) {
        const a = i + dirs[k - 4],
          b = i + dirs[(k - 3) % 4];
        if (terrain[a] || terrain[b] || walls?.[a] || walls?.[b]) continue;
      }
      this.tiles[end++] = j;
    }
    this.end[i] = end;
  }
}
const initialRoutes = new Routes(terrain);
export const wallCell = (w: Pick<Wall, "x" | "y">) => idx(w.x, w.y);
export const living = (w: World) => w.players.filter((p) => p.health > 0);

export function cleanInput(c: Partial<Command> | null): Command {
  const num = (v: unknown, limit: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.round(Math.max(-limit, Math.min(limit, v))) : 0;
  return {
    ...(isSlot(c?.slot) ? { slot: c.slot } : {}),
    dx: num(c?.dx, 1),
    dy: num(c?.dy, 1),
    ax: num(c?.ax, W),
    ay: num(c?.ay, H),
    fire: c?.fire === 1 ? 1 : c?.fire === 2 ? 2 : 0,
    action: c?.action === 1 || c?.action === 2 || c?.action === 3 ? c.action : 0,
  };
}

// One four-bit decision for each zombie whose movement timer expires.
// 0 waits, 1..8 move, 9..12 press a wall, 13 checks for contact.
const CONTACT = 13;
export type HordeTurn = {
  pick(z: Zombie): number | undefined;
  record(action: number, accepted: boolean): void;
};

export class Game {
  w: World;
  viewOnly = false;
  events: Effect[] = [];
  // Derived state is rebuilt on admission and resync. Nothing here travels on the wire.
  terrain = terrain;
  private directRoutes = initialRoutes;
  protected blastProps = props;
  crowd = new Int32Array(COLS * ROWS);
  barriers: Array<Wall | undefined> = new Array(COLS * ROWS);
  // Snares occupy a building tile but never block paths or shots. The crowd
  // already permits only one zombie per tile, even after a resync.
  protected snares = new Map<number, Wall>();
  protected turrets = new Map<number, TurretTarget>();
  distance = new Uint16Array(COLS * ROWS);
  private goal = new Uint16Array(COLS * ROWS);
  private detour = new Uint16Array(COLS * ROWS);
  private distantWalls = false;
  private detourRoutes?: Routes;
  queue = new Uint16Array(COLS * ROWS);
  sources = "";
  constructor(ids = [1], seed = 12345, snapshot?: World) {
    this.w = snapshot ?? {
      seed,
      tick: 0,
      // The first simulation step starts wave one with the confirmed roster.
      wave: 0,
      peak: 0,
      spawning: 0,
      spawned: 0,
      countdown: 0,
      intermission: 0,
      kills: 0,
      packs: 0,
      friendlyFire: false,
      nextId: 1,
      over: false,
      players: [],
      zombies: [],
      walls: [],
      grenades: [],
      rockets: [],
      crates: [],
    };
    if (snapshot) {
      this.restoreTerrain();
      for (const p of snapshot.players) {
        // Older local saves can contain surplus ammo or lack newer supplies.
        for (const item of supplies) p[item.stock] = Math.min(item.capacity, p[item.stock] ?? startingStock(item));
      }
      for (const z of snapshot.zombies) occupy(this.crowd, z);
      for (const wall of snapshot.walls) this.indexWall(wall);
    } else {
      // Keep the starter camp's three runs. Each block can be repaired or salvaged on its own.
      for (let x = -4; x <= 4; x++) this.place(CX + x, CY - 5);
      for (let y = -3; y <= 2; y++) this.place(CX - 6, CY + y);
      for (let x = 1; x <= 6; x++) this.place(CX + x, CY + 4);
      for (const id of ids) this.addPlayer(id);
    }
  }
  // A partial view is never stepped. Reuse its collision grid for local
  // prediction and placement previews as new pages arrive.
  display(w: World, events: Effect[]) {
    this.viewOnly = true;
    this.w = w;
    this.restoreTerrain();
    this.events = events;
    this.crowd.fill(0);
    this.barriers.fill(undefined);
    this.snares.clear();
    this.turrets.clear();
    this.indexed = false;
    this.detourRoutes = undefined;
    this.sources = "";
    for (const z of w.zombies) occupy(this.crowd, z);
    for (const wall of w.walls) this.indexWall(wall);
  }
  private restoreTerrain() {
    // Camera pages can be replaced as a viewer moves or starts another run.
    if (this.terrain !== terrain) this.terrain.set(terrain);
    for (const id in this.w.propDamage) {
      const p = propAt[+id]!;
      if (this.w.propDamage[+id] === p.hp && removable(p)) this.openProp(p);
    }
  }
  protected openProp(p: Prop) {
    if (this.terrain === terrain) this.terrain = terrain.slice();
    clearProp(this.terrain, p);
    if (this.viewOnly) return;
    this.sources = "";
    this.giantPath = undefined;
    for (const turret of this.turrets.values()) turret.distance = undefined;
    // The shared starting routes are immutable. Only cells in and beside
    // the opening gain legal steps, including diagonal corner checks.
    if (this.directRoutes === initialRoutes) this.directRoutes = new Routes(this.terrain, undefined, initialRoutes);
    for (let y = p.y - 1; y <= p.y + p.h; y++)
      for (let x = p.x - 1; x <= p.x + p.w; x++) {
        const i = idx(x, y);
        this.directRoutes.update(i, this.terrain);
        this.detourRoutes?.update(i, this.terrain, this.barriers);
      }
  }
  random(n: number) {
    this.w.seed = (Math.imul(this.w.seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((this.w.seed / 4294967296) * n);
  }
  indexWall(wall: Wall, present = true) {
    const i = wallCell(wall);
    if (wall.kind === SNARE) {
      if (present) this.snares.set(i, wall);
      else this.snares.delete(i);
      return;
    }
    this.sources = "";
    this.barriers[i] = present ? wall : undefined;
    if (wall.kind === TURRET) {
      if (present) this.turrets.set(i, { wall, tile: i, x: coord(wall.x), y: coord(wall.y) });
      else this.turrets.delete(i);
    }
    // Only the eight neighbors can step onto or diagonally past a changed cell.
    if (this.detourRoutes) for (const dir of dirs) this.detourRoutes.update(i + dir, this.terrain, this.barriers);
  }
  structureAt(i: number) {
    return this.barriers[i] ?? this.snares.get(i);
  }
  snareFor(z: Zombie) {
    if (!this.snares.size) return;
    const i = idx(z.x, z.y);
    if (z.kind !== COLOSSUS) return this.snares.get(i);
    // A Colossus covers four tiles. Use just one snare at a time.
    for (const offset of wideCells) {
      const trap = this.snares.get(i + offset);
      if (trap) return trap;
    }
  }
  place(x: number, y: number, kind: Structure = BARRICADE, who = 0) {
    const wall = { x, y, kind, hp: equipment[kind].hp, pressure: 0, who, fuse: 0 };
    this.w.walls.push(wall);
    this.indexWall(wall);
  }
  remove(wall: Wall) {
    this.w.walls.splice(this.w.walls.indexOf(wall), 1);
    this.indexWall(wall, false);
  }
  // Mark the small exclusion rectangle around each player once per admission.
  // Search only the new border as each ring grows. A crowded camp uses one
  // free tile per person so that the horde still has room around it.
  private joinMask = new Uint8Array(COLS * ROWS);
  addPlayer(id: number, allow?: (x: number, y: number) => boolean) {
    const w = this.w;
    if (w.players.some((p) => p.id === id) || w.over) return false;
    // Spread new arrivals across the existing formation in very large rooms.
    const anchor =
      w.players.length >= 650 ? w.players[(Math.imul(id, 2654435761) >>> 0) % w.players.length] : undefined;
    const lead = anchor?.health ? anchor : w.players.find((p) => p.health > 0);
    const x0 = lead ? grid(lead.x) : CX,
      y0 = lead ? grid(lead.y) : CY;
    const pad = w.players.length < 650 ? 15 : S - 1;
    const blocked = this.joinMask;
    blocked.fill(0);
    for (const p of w.players) {
      const left = Math.ceil((p.x - pad - S / 2) / S),
        right = grid(p.x + pad - S / 2);
      const top = Math.ceil((p.y - pad - S / 2) / S),
        bottom = grid(p.y + pad - S / 2);
      for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) blocked[idx(x, y)] = 1;
    }
    let spot = -1;
    search: for (let d = 0; d < Math.max(COLS, ROWS); d++) {
      for (let y = y0 - d; y <= y0 + d; y++) {
        const stride = Math.abs(y - y0) === d ? 1 : d * 2;
        for (let x = x0 - d; x <= x0 + d; x += stride) {
          const i = idx(x, y);
          if (
            !inMap(x, y) ||
            (allow && !allow(x, y)) ||
            blocked[i] ||
            this.terrain[i] ||
            this.crowd[i] ||
            this.barriers[i]
          )
            continue;
          spot = i;
          break search;
        }
      }
    }
    if (spot < 0) return false;
    w.players.push({
      id,
      x: coord(spot % COLS),
      y: coord(Math.floor(spot / COLS)),
      face: 1,
      health: 100,
      inv: 60,
      cool: 0,
      slot: PISTOL,
      gun: PISTOL,
      ammo: equipment[UZI].capacity,
      grenades: equipment[GRENADE].capacity,
      shells: equipment[SHOTGUN].capacity,
      rockets: equipment[BAZOOKA].capacity,
      belt: equipment[MINIGUN].capacity,
      fuel: equipment[FLAMETHROWER].capacity,
      rounds: equipment[SNIPER].capacity,
      drum: equipment[LAUNCHER].capacity,
      walk: 0,
      revive: 0,
      kills: 0,
      built: 0,
      looted: 0,
      barricades: equipment[BARRICADE].capacity,
      fortified: equipment[FORTIFIED].capacity,
      spikes: equipment[SPIKES].capacity,
      blastWalls: equipment[BLAST_WALL].capacity,
      turrets: equipment[TURRET].initial,
      snares: equipment[SNARE].capacity,
      packs: w.packs,
    });
    if (w.players.length > w.peak) {
      // A late join increases the remaining load immediately, without replaying the elapsed wave.
      if (w.wave && w.peak && !w.intermission) {
        const before = waveBudget(w.wave, w.peak);
        const extra = waveBudget(w.wave, w.players.length) - before;
        w.spawning += Math.max(4, Math.ceil(((w.spawning + w.zombies.length) * extra) / before));
        w.countdown = 0;
      }
      w.peak = w.players.length;
    }
    return true;
  }
  leave(id: number) {
    this.w.players = this.w.players.filter((p) => p.id !== id);
    if (!living(this.w).length) this.w.over = true;
  }
  startWave() {
    const w = this.w;
    w.peak = w.players.length;
    w.spawning = waveBudget(w.wave, w.peak);
    w.spawned = 0;
    delete w.pendingSpawns;
    w.intermission = 0;
    w.countdown = 0;
    this.events.push({ type: "wave", x: 0, y: 0 });
    const opening = Math.min(w.spawning, openingPack(w.wave, w.peak));
    this.spawnBatch(opening);
  }
  private spawnBatch(count: number) {
    if (count <= 0) return;
    const w = this.w,
      targets = living(w);
    if (!targets.length) return;
    const choices = spawnChoices(
      targets.map(cell),
      w.peak,
      (i) => !this.terrain[i] && !this.barriers[i] && !this.crowd[i],
      (n) => this.random(n),
    );
    for (let n = 0; n < count; n++) {
      const range = w.pendingSpawns?.[0];
      const ordinal = range?.[0] ?? w.spawned;
      let kind = zombieKind(w.wave, ordinal);
      let spot = kind === COLOSSUS ? choices.giant(SAFE_DISTANCE) : -1;
      if (spot < 0) {
        spot = choices.single();
        if (spot < 0) break;
        // A packed arena can still admit a Brute instead of a giant.
        if (kind === COLOSSUS) kind = 2;
      }
      this.spawnAt(spot, w.nextId++, ordinal, kind);
      w.spawned++;
      if (range) {
        range[0]++;
        if (!--range[1]) w.pendingSpawns!.shift();
        if (!w.pendingSpawns!.length) delete w.pendingSpawns;
      }
    }
  }
  protected spawnAt(spot: number, id: number, ordinal: number, kind = zombieKind(this.w.wave, ordinal)) {
    const w = this.w,
      type = variants[kind];
    const z: Zombie = {
      id,
      kind,
      x: spot % COLS,
      y: Math.floor(spot / COLS),
      from: spot,
      moved: -30,
      delay: this.random(type.stepTicks) + 1,
      hp: type.hp,
      hit: 0,
    };
    occupy(this.crowd, z);
    w.zombies.push(z);
    w.spawning--;
  }
  occupiedByPlayer(x: number, y: number) {
    return this.w.players.some((p) => overlapsPlayer(x, y, p.x, p.y));
  }
  // Shared by local previews, solo play and the area that owns the target tile.
  canPlace(x: number, y: number) {
    const i = idx(x, y);
    return (
      inMap(x, y) &&
      !isEntrance(x, y) &&
      !this.terrain[i] &&
      !this.structureAt(i) &&
      !this.crowd[i] &&
      !this.w.crates.some((b) => grid(b.x) === x && grid(b.y) === y) &&
      !this.occupiedByPlayer(x, y)
    );
  }
  plan(p: Builder, c: Command): Plan {
    const x = grid(p.x + c.ax),
      y = grid(p.y + c.ay);
    const kind = isStructure(c.slot) ? c.slot : BARRICADE;
    const plan: Plan = { x, y, kind };
    if (equipment[kind].after > cleared(this.w)) return { ...plan, error: "Still locked" };
    if (!canReachBlock(p.x, p.y, x, y)) return { ...plan, error: "Out of reach" };
    const existing = this.structureAt(idx(x, y));
    if (existing) {
      plan.existing = existing;
      plan.kind = existing.kind;
      if (existing.fuse) return { ...plan, error: "Already triggered" };
      if (existing.kind === SNARE && this.crowd[idx(x, y)] > 0) return { ...plan, error: "Snare occupied" };
      const item = equipment[existing.kind];
      if (c.action === 2) {
        if (existing.who && existing.who !== p.id) plan.error = "Only the builder can salvage";
        // Returning a damaged wall would allow free repairs by picking it up.
        else plan.recover = existing.hp === item.hp && p[item.stock] < item.capacity;
        return plan;
      }
      if (existing.hp >= item.hp) return { ...plan, error: "Already repaired" };
    } else if (c.action === 2) return { ...plan, error: "Aim at a defense" };
    else if (isEntrance(x, y)) return { ...plan, error: "Keep the map edge clear" };
    const item = equipment[plan.kind];
    if (!p[item.stock]) {
      const error = plan.kind === TURRET ? "Find a turret in a gold crate" : "No " + item.name.toLowerCase() + "s left";
      return { ...plan, error };
    }
    if (!existing && (overlapsPlayer(x, y, p.x, p.y) || !this.canPlace(x, y)))
      return { ...plan, error: "Space blocked" };
    return plan;
  }
  build(p: Player, c: Command) {
    const msg = this.construct(p, c);
    if (msg) this.events.push({ type: "error", x: p.x, y: p.y, who: p.id, msg });
  }
  construct(p: Builder, c: Command) {
    const { x, y, kind, existing, recover, error } = this.plan(p, c);
    const item = equipment[kind];
    const at = { x: coord(x), y: coord(y), who: p.id };
    if (error) return error;
    if (existing && c.action === 2) {
      this.remove(existing);
      if (recover) returnDefense(p, kind);
      // Another area may own the player's inventory. Only the removal
      // is certain here. The supply count reflects any returned wall.
      this.events.push({ ...at, type: "remove" });
      return;
    }
    p[item.stock]--;
    if (existing) {
      existing.hp = item.hp;
      this.events.push({ ...at, type: "repair" });
    } else {
      this.place(x, y, kind, p.id);
      p.built++;
      this.events.push({ ...at, type: "place" });
    }
  }
  move(p: Player, c: Command) {
    const start = this.indexed ? cell(p) : 0;
    const push = p.knockback;
    const distance = push && charge.throwSteps[push.age];
    const clear = (x: number, y: number) => {
      for (let u = grid(x - 4); u <= grid(x + 4); u++)
        for (let v = grid(y - 4); v <= grid(y + 4); v++) {
          const i = idx(u, v);
          if (!inMap(u, v) || this.terrain[i]) return false;
          // Knockback or a late border update can leave a moving player's
          // edge inside a blocked tile. Allow retreat and sideways movement.
          const mob = this.crowd[i];
          // A rush can overlap a player for a few frames. Let them
          // escape the giant's four tiles, even if a wall cut a throw short.
          const blocking =
            mob && !(distance && mob === push?.by) && !(mob > 0 && mob === this.crowd[cell(p)]);
          if (
            (blocking || this.barriers[i]) &&
            ((u - grid(p.x)) * (x - p.x) > 0 || (v - grid(p.y)) * (y - p.y) > 0)
          )
            return false;
        }
      return true;
    };
    if (push && distance) {
      // Use the ordinary collision grid throughout the throw. Moving a
      // pixel at a time stops at the near edge of a one-tile barricade.
      const pixels = push.direction < 4 ? distance : Math.round(distance * Math.SQRT1_2);
      for (let n = 0; n < pixels; n++) {
        const x = p.x + throwX[push.direction],
          y = p.y + throwY[push.direction];
        if (!clear(x, y)) break;
        p.x = x;
        p.y = y;
      }
    } else {
      const step = c.dx && c.dy ? 2 : WALK_STEP;
      const x = p.x + c.dx * step,
        y = p.y + c.dy * step;
      if (clear(x, p.y)) p.x = x;
      if (clear(p.x, y)) p.y = y;
    }
    if (push) {
      if (push.age + 1 >= charge.remember) delete p.knockback;
      else p.knockback = { ...push, age: push.age + 1 };
    }
    if (this.indexed && cell(p) !== start) {
      this.playerCounts[start]--;
      this.playerCounts[cell(p)]++;
    }
    p.walk = c.dx || c.dy ? (p.walk + 1) % 24 : 0;
    if (c.ax || c.dx) p.face = Math.sign(c.ax || c.dx);
  }
  // The horde already limits occupancy to one zombie per tile. During a
  // crowded combat step index those objects directly. Keep the index current
  // on every kill and knockback, even within a single volley.
  private indexed = false;
  private byTile: (Zombie | undefined)[] = new Array(COLS * ROWS);
  private playerCounts = new Uint16Array(COLS * ROWS);
  private candidates: Zombie[] = [];
  private giants: Zombie[] = [];
  private indexCombat() {
    this.indexed = this.w.players.length >= 8 && this.w.zombies.length >= 64;
    if (!this.indexed) return;
    this.byTile.fill(undefined);
    // A wide target can intersect a ray outside the normal three-cell
    // search. Check each rare giant once, regardless of its four cells.
    this.giants.length = 0;
    for (const z of this.w.zombies) {
      if (z.kind === COLOSSUS) this.giants.push(z);
      else this.byTile[idx(z.x, z.y)] = z;
    }
    this.playerCounts.fill(0);
    for (const p of this.w.players) this.playerCounts[cell(p)]++;
  }
  protected nearby(x: number, y: number, r: number, _turret = false) {
    return this.nearbyLocal(x, y, r);
  }
  private nearbyLocal(x: number, y: number, r: number) {
    if (!this.indexed) return this.w.zombies;
    const minX = Math.max(1, grid(x - r)),
      maxX = Math.min(COLS - 2, grid(x + r));
    const minY = Math.max(1, grid(y - r)),
      maxY = Math.min(ROWS - 2, grid(y + r));
    const list = this.candidates;
    list.length = 0;
    for (const z of this.giants) if (z.hp > 0) list.push(z);
    for (let gy = minY; gy <= maxY; gy++) {
      const row = gy * COLS;
      for (let gx = minX; gx <= maxX; gx++) {
        const z = this.byTile[row + gx];
        if (z) list.push(z);
      }
    }
    return list;
  }
  protected trace(p: Pick<Player, "x" | "y">, ux: number, uy: number, max: number) {
    if (!this.indexed) return this.w.zombies;
    // Visit the major axis once. At each tile centre the 9-unit hit band
    // spans at most 9*sqrt(2) units on either side, within three 12-unit cells.
    const horizontal = Math.abs(ux) >= Math.abs(uy);
    const a = horizontal ? p.x : p.y,
      b = horizontal ? p.y : p.x;
    const u = horizontal ? ux : uy,
      slope = (horizontal ? uy : ux) / u;
    const stride = horizontal ? 1 : COLS,
      step = horizontal ? COLS : 1;
    const end = a + max * u;
    const low = Math.max(1, grid(Math.min(a, end) - 9)),
      high = Math.min((horizontal ? COLS : ROWS) - 2, grid(Math.max(a, end) + 9));
    const list = this.candidates;
    list.length = 0;
    for (const z of this.giants) if (z.hp > 0) list.push(z);
    for (let i = low; i <= high; i++) {
      const j = grid(b + (coord(i) - a) * slope);
      if (j < 0 || j >= (horizontal ? ROWS : COLS)) continue;
      const center = i * stride + j * step;
      for (let t = center - step; t <= center + step; t += step) {
        const z = this.byTile[t];
        if (z) list.push(z);
      }
    }
    return list;
  }
  // Built defenses never intercept a shot. Only solid scenery limits its range.
  ray(x: number, y: number, ux: number, uy: number, limit: number) {
    for (let r = 1; r < limit; r += 3) {
      const a = grid(x + ux * r),
        b = grid(y + uy * r);
      if (!inMap(a, b) || this.terrain[idx(a, b)]) return r;
    }
    return limit;
  }
  private autoTarget(x: number, y: number, range: number, source: Gun | typeof TURRET) {
    let best: Zombie | undefined;
    let nearest = range ** 2;
    for (const z of this.nearby(x, y, range, source === TURRET)) {
      const dx = center(z, "x") - x,
        dy = center(z, "y") - y,
        d2 = dx * dx + dy * dy;
      if (z.hp <= 0 || d2 > nearest || (d2 === nearest && best && z.id >= best.id)) continue;
      const d = Math.sqrt(d2) || 1;
      if (source !== LAUNCHER && this.ray(x, y, dx / d, dy / d, d) < d) continue;
      nearest = d2;
      best = z;
    }
    return best;
  }
  protected turretHit(z: Zombie, who: number) {
    // The builder can be down, in another area or gone. Never spend the
    // builder's ammo or treat the turret as a player for friendly fire.
    this.damageZombie(z, equipment[TURRET].damage, this.w.players.find((p) => p.id === who), undefined, who);
  }
  private fireTurrets() {
    const w = this.w,
      item = equipment[TURRET];
    if (w.wave <= item.after || w.intermission) return;
    // Stagger shots by tile without storing a timer. Recovery may reorder
    // walls, so simultaneous shots also use tile order for kill credit.
    const due = w.walls.filter(
      (wall) => wall.kind === TURRET && (w.tick + wallCell(wall)) % item.interval === 0,
    );
    if (due.length > 1) due.sort((a, b) => wallCell(a) - wallCell(b));
    for (const wall of due) {
      const x = coord(wall.x),
        y = coord(wall.y);
      const z = this.autoTarget(x, y, item.range, TURRET);
      if (!z) continue;
      this.events.push({
        type: "fire",
        gun: TURRET,
        who: wall.who,
        x,
        y,
        tx: center(z, "x"),
        ty: center(z, "y"),
      });
      this.turretHit(z, wall.who);
    }
  }
  fire(p: Player, c: Command, preview?: Effect[]) {
    // Auto-fire keeps using the last gun, even while building or holding a grenade.
    // A held or delayed manual shot for an empty gun must not spend the
    // new gun's ammo before the controls have switched (especially rockets).
    if (c.fire !== 2 && (p.slot !== p.gun || (c.slot !== undefined && c.slot !== p.gun))) return;
    const gun = p.gun,
      item = equipment[gun];
    const w = this.w;
    if (w.intermission || !w.wave || item.after > cleared(w) || !hasSupply(p, gun)) return;
    let ax = c.ax,
      ay = c.ay;
    if (c.fire === 2) {
      const range = gun === FLAMETHROWER ? equipment[FLAMETHROWER].range : AUTO_RANGE;
      const z = this.autoTarget(p.x, p.y, range, gun);
      if (!z) return;
      ax = center(z, "x") - p.x;
      ay = center(z, "y") - p.y;
      if (!ax && !ay) return;
    }
    if (!ax && !ay && gun !== LAUNCHER) ax = p.face;
    if (ax) p.face = Math.sign(ax);
    p.cool = c.fire === 2 ? item.auto : item.manual;
    if ("stock" in item && --p[item.stock] === 0) {
      p.gun = lowerGun(p, gun, cleared(w));
      if (p.slot === gun) p.slot = p.gun;
    }
    if (gun === LAUNCHER) {
      const { x: tx, y: ty } = grenadeTarget(p, { ax, ay }, gun);
      if (!preview) this.lob(p, gun, tx, ty);
      (preview ?? this.events).push({ type: "fire", gun, x: p.x, y: p.y, tx, ty, who: p.id });
      return;
    }
    const len = Math.sqrt(ax * ax + ay * ay),
      ux = ax / len,
      uy = ay / len;
    if (gun === BAZOOKA) {
      const reach = this.ray(p.x, p.y, ux, uy, Math.min(380, len));
      const tx = p.x + Math.round(ux * reach),
        ty = p.y + Math.round(uy * reach);
      if (!preview)
        w.rockets.push({
          who: p.id,
          x: p.x,
          y: p.y,
          tx,
          ty,
          start: w.tick,
          end: w.tick + Math.ceil(reach / 18),
        });
      (preview ?? this.events).push({ type: "fire", gun, x: p.x, y: p.y, tx, ty, who: p.id });
      return;
    }
    if (gun === FLAMETHROWER) {
      const { range } = equipment[FLAMETHROWER];
      (preview ?? this.events).push({
        type: "fire",
        gun,
        x: p.x,
        y: p.y,
        tx: p.x + ux * range,
        ty: p.y + uy * range,
        who: p.id,
      });
      if (!preview) {
        this.spray({ who: p.id, x: p.x, y: p.y, ux, uy, friendlyFire: w.friendlyFire }, p);
        const reach = this.ray(p.x, p.y, ux, uy, range);
        this.hitScenery(p.x + ux * reach, p.y + uy * reach, gun, p.id);
      }
      return;
    }
    this.shoot(p, gun, ux, uy, false, preview);
    if (gun === SHOTGUN) {
      // A fixed fan keeps every browser in sync without consuming spawn randomness.
      for (const spread of equipment[SHOTGUN].spread) {
        const n = Math.sqrt(1 + spread * spread);
        this.shoot(p, gun, (ux - spread * uy) / n, (uy + spread * ux) / n, true, preview);
      }
    }
  }
  protected spray(flame: Flame, owner?: Player) {
    const { x, y, ux, uy, who, friendlyFire } = flame;
    const { range, coneSlope, damage } = equipment[FLAMETHROWER];
    const reaches = (tx: number, ty: number) => {
      const dx = tx - x,
        dy = ty - y,
        along = dx * ux + dy * uy,
        distance = dx * dx + dy * dy;
      if (along <= 0 || distance > range ** 2 || Math.abs(dx * uy - dy * ux) > along * coneSlope)
        return false;
      const r = Math.sqrt(distance);
      return this.ray(x, y, dx / r, dy / r, r) === r;
    };
    for (const z of this.nearbyLocal(x, y, range))
      if (z.hp > 0 && reaches(center(z, "x"), center(z, "y"))) this.damageZombie(z, damage, owner, undefined, who);
    if (friendlyFire)
      for (const p of this.w.players)
        if (p.id !== who && p.health && !p.inv && reaches(p.x, p.y)) this.hitPlayer(p, damage);
  }
  protected shotRange(p: Player, gun: Gun, ux: number, uy: number) {
    const item = equipment[gun];
    return this.ray(p.x, p.y, ux, uy, "range" in item ? item.range : 380);
  }
  shoot(p: Player, gun: Gun, ux: number, uy: number, pellet = false, preview?: Effect[]) {
    const max = this.shotRange(p, gun, ux, uy);
    const hits = this.hits(this.trace(p, ux, uy, max), p.x, p.y, ux, uy, max, hitLimit(gun), p.id);
    const spent = hits.length === hitLimit(gun);
    const reach = spent ? hits[hits.length - 1].along : max;
    (preview ?? this.events).push({
      type: "fire",
      gun,
      pellet,
      x: p.x,
      y: p.y,
      tx: p.x + ux * reach,
      ty: p.y + uy * reach,
      who: p.id,
    });
    if (preview) return;
    // Apply the farthest hit first so knockback can free the next tile.
    for (let i = hits.length - 1; i >= 0; i--) this.impact(hits[i].target, p, gun, ux, uy);
    if (!spent) this.hitScenery(p.x + ux * max, p.y + uy * max, gun, p.id);
  }
  protected hitScenery(x: number, y: number, gun: Gun, who: number) {
    const p = propAt[idx(grid(x), grid(y))];
    if (p?.hp && this.terrain[p.id] && this.w.propDamage?.[p.id] !== p.hp) this.shootProp(p, gun, who);
  }
  protected shootProp(p: Prop, gun: Gun, who: number) {
    this.damageProp(p, equipment[gun].damage, who, this.w.friendlyFire);
  }
  private damageProp(p: Prop, amount: number, who: number, friendlyFire: boolean) {
    const w = this.w;
    const before = w.propDamage?.[p.id] ?? 0;
    if (before >= p.hp) return;
    const damage = Math.min(before + amount, p.hp);
    // Rewind points and area splits can retain the previous record.
    w.propDamage = { ...w.propDamage, [p.id]: damage };
    if (damage < p.hp) {
      this.events.push({ type: "chip", x: p.cx, y: p.cy });
      return;
    }
    if (removable(p)) this.clearScenery(p);
    if (p.type === "crates") {
      this.events.push({ type: "shatter", x: p.cx, y: p.cy });
      if (lootRoll(w.seed, -p.id) < 25) this.woodLoot(p);
      return;
    }
    // A fuel cache has the force of a grenade. Vehicles hit as hard as
    // blast walls, and keep their original blocking footprint as wrecks.
    this.bursts.push({
      hit: { who, tx: p.cx, ty: p.cy },
      kind: p.type === "barrels" ? GRENADE : BLAST_WALL,
      friendlyFire,
    });
  }
  protected clearScenery(p: Prop) {
    this.openProp(p);
  }
  protected woodLoot(p: Prop) {
    this.dropCrate(coord(p.id % COLS), coord(Math.floor(p.id / COLS)), WOOD_DROP);
  }
  protected hits(
    candidates: Zombie[],
    x: number,
    y: number,
    ux: number,
    uy: number,
    max: number,
    limit: number,
    who: number,
    start = 0,
    skip?: readonly number[],
  ) {
    // Keep only the nearest targets, even when the tile index visits them out of order.
    // Equal distances favor the earlier zombie ID, then players in roster order.
    const hits: { target: Zombie | Player; along: number }[] = [];
    function consider(target: Zombie | Player, along: number) {
      let i = hits.length;
      while (i > 0) {
        const prev = hits[i - 1];
        if (prev.along < along || (prev.along === along && ("health" in target || prev.target.id < target.id)))
          break;
        i--;
      }
      if (i >= limit) return;
      for (let j = Math.min(hits.length, limit - 1); j > i; j--) hits[j] = hits[j - 1];
      hits[i] = { target, along };
    }
    for (const z of candidates) {
      const dx = center(z, "x") - x,
        dy = center(z, "y") - y;
      const along = dx * ux + dy * uy;
      if (
        z.hp <= 0 ||
        along < start ||
        along >= max ||
        Math.abs(dx * uy - dy * ux) > hitRadius(z) ||
        skip?.includes(z.id) ||
        hits.some((hit) => hit.target.id === z.id)
      )
        continue;
      consider(z, along);
    }
    // A player belongs to exactly one area. Only that area can accept
    // a hit. Do not spend a hit on the shooter or a downed teammate.
    if (this.w.friendlyFire)
      for (const p of this.w.players) {
        if (!p.health || p.id === who) continue;
        const dx = p.x - x,
          dy = p.y - y,
          along = dx * ux + dy * uy;
        if (along <= 0 || along < start || along >= max || Math.abs(dx * uy - dy * ux) > 6) continue;
        consider(p, along);
      }
    return hits;
  }
  protected impact(z: Zombie | Player, p: Player | undefined, gun: Gun, ux: number, uy: number) {
    if ("health" in z) return this.hitPlayer(z, equipment[gun].damage);
    const w = this.w;
    this.damageZombie(z, equipment[gun].damage, p);
    if (z.hp > 0 && !variants[z.kind].heavy && !this.snareFor(z)) {
      const nx = z.x + Math.round(ux),
        ny = z.y + Math.round(uy),
        ni = idx(nx, ny);
      if (
        inMap(nx, ny) &&
        !this.terrain[ni] &&
        !this.crowd[ni] &&
        !this.barriers[ni] &&
        (this.indexed ? !this.playerCounts[ni] : !w.players.some((o) => cell(o) === ni))
      )
        this.shift(z, ni);
      z.delay += 3;
    }
  }
  // A single volley or chain of explosions can only hurt a player once
  // during the short grace period. Player damage never earns a reward.
  private hitPlayer(p: Player, damage: number) {
    if (p.health && !p.inv) this.hurt(p, playerDamage(damage), 9);
  }
  // All player attacks share this zombie-only damage and scoring rule.
  damageZombie(
    z: Zombie,
    damage: number,
    owner: Player | undefined,
    burst?: Impact,
    credit = owner?.id ?? burst?.who,
  ) {
    if (z.hp <= 0) return;
    const w = this.w,
      x = center(z, "x"),
      y = center(z, "y");
    z.hp -= z.charge?.phase === "dazed" ? damage * charge.vulnerable : damage;
    z.hit = 4;
    this.events.push({
      type: z.hp > 0 ? "hit" : "kill",
      x,
      y,
      who: credit,
      burst,
      kind: z.kind,
      zombie: z.id,
    });
    if (z.hp > 0) return;
    const trap = this.snareFor(z);
    if (trap) this.pressure(trap, trap.hp, burst);
    occupy(this.crowd, z, 0);
    if (z.kind === BLOATER) this.bursts.push({ hit: { who: credit ?? 0, tx: x, ty: y }, kind: GORE });
    if (this.indexed) this.byTile[idx(z.x, z.y)] = undefined;
    w.kills++;
    if (owner && this.creditKills(owner, 1) && !burst)
      this.events.push({ type: "barricade", x, y, who: owner.id });
    this.rewards(z, x, y);
  }
  protected creditKills(p: Player, n: number) {
    const earned =
      Math.floor((p.kills + n) / KILLS_PER_BARRICADE) - Math.floor(p.kills / KILLS_PER_BARRICADE);
    p.kills += n;
    return earned > 0 && restock(p, equipment[BARRICADE], earned);
  }
  protected rewards(z: Zombie, x: number, y: number) {
    const w = this.w;
    const tier = crateTier(w);
    // The first kill teaches the pickup. Leave space between subsequent
    // drops so one explosion cannot cover the screen in prizes.
    if (tier || w.kills === 1 || dropsCrate(w.seed, z.id, z.kind)) this.dropCrate(x, y, tier);
  }
  private dropCrate(x: number, y: number, tier: number) {
    const w = this.w;
    if (
      canDrop(w, w.crates.length, tier) &&
      !w.crates.some((b) => (x - b.x) ** 2 + (y - b.y) ** 2 < (3 * S) ** 2)
    ) {
      recordDrop(w, tier);
      w.crates.push({ x, y, end: w.tick + CRATE_TICKS });
    }
  }
  protected removeCrate(index: number) {
    this.w.crates.splice(index, 1);
  }
  protected collect(p: Player) {
    const w = this.w;
    for (let i = 0; i < w.crates.length; i++) {
      const crate = w.crates[i];
      if (!inCrateRange(p, crate)) continue;
      this.removeCrate(i);
      this.pickup(p, crate.x, crate.y);
      return;
    }
  }
  protected pickup(p: Player, x: number, y: number) {
    const wave = cleared(this.w);
    const health = Math.min(CRATE_HEALTH, 100 - p.health);
    p.health += health;
    let ammo = false,
      defenses = false,
      turret = false;
    for (const item of supplies) {
      if (item.after > wave) continue;
      // Only the collector gets a turret. Only weapon ammo has a team share.
      if (item.stock === "turrets") turret = restock(p, item, item.crate);
      else if ("hp" in item) {
        if (restock(p, item, item.refill)) defenses = true;
      } else if (restock(p, item, item.crate - item.shared)) ammo = true;
    }
    const previous = armorCapacity(p.looted);
    p.looted++;
    const capacity = armorCapacity(p.looted);
    const armor = capacity > previous ? "upgrade" : p.armor !== capacity ? "repair" : undefined;
    p.armor = capacity;
    this.sharePack();
    p.rapid = RAPID_TICKS;
    const rewards = [];
    if (health) rewards.push("+" + health + " HP");
    if (ammo) rewards.push("+Ammo");
    if (defenses) rewards.push("+Defenses");
    if (turret) rewards.push("+Turret");
    const msg = rewards.join("  ") || (armor ? undefined : "Supplies full");
    this.events.push({ type: "pickup", x, y, who: p.id, msg, armor });
  }
  // Include the collector in the small shared portion. When an avatar
  // crosses a border, its count prevents both lost and repeated rewards.
  protected sharePack() {
    this.w.packs++;
    for (const p of this.w.players) this.catchUpPacks(p);
  }
  protected catchUpPacks(p: Player) {
    const n = this.w.packs - p.packs;
    if (n <= 0) return;
    for (const item of ammoSupplies)
      if (item.shared && item.after <= cleared(this.w)) restock(p, item, n * item.shared);
    p.packs = this.w.packs;
  }
  toss(p: Player, c: Command) {
    if (!p.grenades || this.w.intermission) {
      this.events.push({
        type: "error",
        who: p.id,
        x: p.x,
        y: p.y,
        msg: !p.grenades ? "Out of grenades" : "Wait for the next wave",
      });
      return;
    }
    p.grenades--;
    if (!p.grenades && p.slot === GRENADE) p.slot = p.gun = lowerGun(p, GRENADE, cleared(this.w));
    const target = grenadeTarget(p, c);
    this.lob(p, GRENADE, target.x, target.y);
    this.events.push({ type: "toss", x: p.x, y: p.y, who: p.id });
  }
  private lob(p: Player, kind: Grenade["kind"], tx: number, ty: number) {
    const { tick, grenades } = this.w;
    const end = tick + equipment[kind].flight;
    // A faster round can overtake a hand grenade. Keep equal deadlines in firing order.
    let i = grenades.length;
    while (i && grenades[i - 1].end > end) i--;
    grenades.splice(i, 0, { who: p.id, x: p.x, y: p.y, tx, ty, end, kind });
  }
  light(wall: Wall) {
    if (!wall.fuse) wall.fuse = this.w.tick + equipment[BLAST_WALL].fuse;
  }
  private bursts: { hit: Impact; kind: BlastKind; friendlyFire?: boolean }[] = [];
  protected resolveBursts() {
    // Defer until the current volley ends. A chain can append new deaths
    // without recursing or overwriting the spatial query in progress.
    if (!this.bursts.length) return;
    for (const { hit, kind, friendlyFire } of this.bursts) this.explode(hit, kind, friendlyFire);
    this.bursts.length = 0;
  }
  explode(hit: Impact, kind: BlastKind, friendlyFire = this.w.friendlyFire) {
    const w = this.w,
      { radius, damage, wallDamage } = payload(kind);
    const { tx: x, ty: y, who } = hit;
    const owner = w.players.find((p) => p.id === who);
    const before = w.kills,
      previous = owner?.barricades ?? 0;
    const targets = this.nearby(x, y, radius);
    // A tile query must award drops in the same order as a full scan.
    if (this.indexed) targets.sort((a, b) => a.id - b.id);
    for (const z of targets) {
      const extra = z.kind === COLOSSUS ? S / 2 : 0;
      if ((center(z, "x") - x) ** 2 + (center(z, "y") - y) ** 2 <= (radius + extra) ** 2)
        this.damageZombie(z, damage, owner, hit);
    }
    // A Bloater is an enemy even when a teammate gets credit for its kills.
    if (kind === GORE || friendlyFire)
      for (const p of w.players)
        if ((p.x - x) ** 2 + (p.y - y) ** 2 <= radius ** 2) this.hitPlayer(p, damage);
    // Only the owning area has these walls. A direct blast deals full
    // damage within two tiles, then half out to the edge of the circle.
    // Blast walls always light their fuse, even with friendly fire off.
    for (let i = w.walls.length - 1; i >= 0; i--) {
      const wall = w.walls[i];
      if (wall.fuse || wall.kind === SNARE || (!friendlyFire && wall.kind !== BLAST_WALL)) continue;
      const d2 = (coord(wall.x) - x) ** 2 + (coord(wall.y) - y) ** 2;
      if (d2 <= radius ** 2) this.pressure(wall, d2 <= (2 * S) ** 2 ? wallDamage : wallDamage / 2, hit);
    }
    // A blast must reach the center. Count a multi-tile vehicle once,
    // and record the destruction before queuing any chain reaction.
    for (const p of this.blastProps) {
      if (!p.hp || w.propDamage?.[p.id] === p.hp) continue;
      if ((p.cx - x) ** 2 + (p.cy - y) ** 2 <= radius ** 2)
        this.damageProp(p, damage, who, friendlyFire);
    }
    const kills = w.kills - before,
      gained = (owner?.barricades ?? 0) - previous;
    let msg = kills > 1 ? kills + " kills" : "";
    if (gained) msg += (msg ? "   " : "") + "+" + gained + (gained === 1 ? " barricade" : " barricades");
    this.events.push({ type: "burst", x, y, who, radius, msg });
  }
  resolveExplosives() {
    const w = this.w;
    while (w.grenades.length && w.grenades[0].end <= w.tick) {
      const g = w.grenades.shift()!;
      this.explode(g, g.kind);
    }
    for (let i = 0; i < w.rockets.length; i++) {
      const r = w.rockets[i];
      if (r.start === w.tick) continue;
      const from = rocketPoint(r, w.tick - 1),
        to = rocketPoint(r, w.tick);
      const dx = to.x - from.x,
        dy = to.y - from.y;
      // Sweep the full step, so a moving zombie cannot slip between updates.
      let contact = Infinity;
      const check = (x: number, y: number, radius: number) => {
        const t = Math.max(0, Math.min(1, (x * dx + y * dy) / (dx * dx + dy * dy || 1)));
        if (t < contact && (x - dx * t) ** 2 + (y - dy * t) ** 2 <= radius ** 2) contact = t;
      };
      for (const z of this.nearby(from.x, from.y, 28))
        if (z.hp > 0) check(center(z, "x") - from.x, center(z, "y") - from.y, hitRadius(z));
      if (w.friendlyFire)
        for (const p of w.players) if (p.health && p.id !== r.who) check(p.x - from.x, p.y - from.y, 6);
      if (contact === Infinity && w.tick < r.end) continue;
      const t = Math.min(1, contact);
      this.explode({ who: r.who, tx: from.x + Math.round(dx * t), ty: from.y + Math.round(dy * t) }, BAZOOKA);
      w.rockets.splice(i--, 1);
    }
    // A detonation can remove several earlier blocks. Collect due fuses
    // first so we never skip a trap or run a newly lit fuse immediately.
    let due: Wall[] | undefined;
    for (let i = w.walls.length - 1; i >= 0; i--) {
      const wall = w.walls[i];
      if (wall.fuse && wall.fuse <= w.tick) (due ??= []).push(wall);
    }
    if (due)
      for (const wall of due) {
        this.remove(wall);
        this.explode({ who: wall.who, tx: coord(wall.x), ty: coord(wall.y) }, BLAST_WALL);
      }
    this.resolveBursts();
  }
  strike(wall: Wall, z: Zombie, force: number, immediate = false) {
    // The attacker owns the swing, even across a border. Giants already
    // show a slam or a charge impact.
    if (wall.kind === TURRET && z.kind !== COLOSSUS)
      this.events.push({
        type: "turretStrike",
        x: coord(wall.x),
        y: coord(wall.y),
        tx: coord(z.x),
        ty: coord(z.y),
        kind: z.kind,
      });
    this.applyStrike(wall, z, force, immediate);
  }
  protected applyStrike(wall: Wall, z: Zombie, force: number, immediate: boolean) {
    if (immediate) this.pressure(wall, force);
    else if (wall.kind === BLAST_WALL) this.light(wall);
    else wall.pressure += force;
    if (wall.kind === SPIKES) {
      this.damageZombie(
        z,
        equipment[SPIKES].damage,
        this.w.players.find((p) => p.id === wall.who),
      );
    }
  }
  shift(z: Zombie, i: number) {
    z.from = idx(z.x, z.y);
    z.moved = this.w.tick;
    occupy(this.crowd, z, 0);
    if (this.indexed && z.kind !== COLOSSUS) {
      this.byTile[z.from] = undefined;
      this.byTile[i] = z;
    }
    z.x = i % COLS;
    z.y = Math.floor(i / COLS);
    occupy(this.crowd, z);
  }
  // Compare centers before choosing a route. Equal distances favor players,
  // then the lower turret tile, independent of wall order after recovery.
  closerTurret(z: Zombie, players = this.w.players) {
    if (!this.turrets.size) return null;
    const x = center(z, "x"),
      y = center(z, "y");
    let best: TurretTarget | null = null,
      nearest = Infinity;
    for (const turret of this.turrets.values()) {
      const d = (turret.x - x) ** 2 + (turret.y - y) ** 2;
      if (d > nearest || (d === nearest && best && turret.tile >= best.tile)) continue;
      best = turret;
      nearest = d;
    }
    for (const p of players)
      if (p.health && (p.x - x) ** 2 + (p.y - y) ** 2 <= nearest) return null;
    return best;
  }
  // The horde shares one field of distances to living players. Only compute
  // an alternate route if someone left walls behind away from the camp.
  paths(targets: Player[]) {
    const key = targets.map(cell).join(",") || "-";
    if (this.sources === key) return;
    this.sources = key;
    this.flood(targets, this.distance, this.directRoutes);
    this.distantWalls = targets.length > 0 && this.w.walls.some(
      (wall) => wall.kind !== SNARE && this.distance[idx(wall.x, wall.y)] > CAMP_RADIUS,
    );
    if (this.distantWalls) {
      this.detourRoutes ??= new Routes(this.terrain, this.barriers);
      this.flood(targets, this.detour, this.detourRoutes);
    }
  }
  private flood(targets: Pick<Player, "x" | "y">[], d: Uint16Array, routes: Routes, until?: number) {
    const q = this.queue,
      trackGoals = d === this.distance;
    d.fill(65535);
    let start = 0,
      end = 0;
    for (const p of targets) {
      const i = cell(p);
      if (d[i]) {
        d[i] = 0;
        if (trackGoals) this.goal[i] = i;
        q[end++] = i;
      }
    }
    while (start < end) {
      const i = q[start++];
      // Finish the ring containing the requesting zombie so every equally
      // short step is available, even when the route is reused later.
      if (until !== undefined && d[i] >= d[until]) break;
      for (let k = i * 8; k < routes.end[i]; k++) {
        const j = routes.tiles[k];
        if (d[j] !== 65535) continue;
        d[j] = d[i] + 1;
        if (trackGoals) this.goal[j] = this.goal[i];
        q[end++] = j;
      }
    }
  }
  // Read only. An area coordinator can evaluate its slice against a confirmed
  // world without advancing timers, spending resources or moving any entity.
  zombieAction(z: Zombie, tick: number, turret = this.closerTurret(z)) {
    if (z.kind === COLOSSUS) return 0;
    const i = idx(z.x, z.y),
      type = variants[z.kind];
    // Take short detours around abandoned barricades. At the camp, or
    // against a sealed perimeter, keep pushing directly into the walls.
    const direct = this.distance[i];
    let path: Uint16Array = this.distance;
    if (turret) {
      // The target never moves. Share its route until scenery opens or
      // the turret is removed, pushing through defenses that guard it.
      if (!turret.distance || turret.distance[i] === 65535) {
        turret.distance ??= new Uint16Array(COLS * ROWS);
        this.flood([turret], turret.distance, this.directRoutes, i);
      }
      path = turret.distance;
    } else if (this.distantWalls && direct > CAMP_RADIUS && this.detour[i] <= direct + CAMP_RADIUS)
      path = this.detour;
    const dist = path[i];
    if (dist <= 1) {
      // Face-on hits use ordinary wall pressure, including the crowd bonus.
      if (turret && dist === 1) {
        const dir = dirs.indexOf(turret.tile - i);
        if (dir < 4) return 9 + dir;
      }
      return CONTACT;
    }
    let best = -1,
      score = dist * 16 + 6;
    let wall = 0,
      move = 0;
    const offset = (z.id + tick) % 4;
    // Break ties in the direction of the target. Stagger straight and
    // diagonal steps by slope so everyone doesn't merge into four lines.
    const goal = turret?.tile ?? this.goal[i],
      dx = (goal % COLS) - z.x,
      dy = Math.floor(goal / COLS) - z.y,
      ax = Math.abs(dx),
      ay = Math.abs(dy);
    const roll = (z.id * 37 + Math.floor(tick / type.stepTicks) * 71) % 101;
    const diagonal = roll * Math.max(ax, ay) < 101 * Math.min(ax, ay);
    const route =
      (ax >= ay || diagonal ? Math.sign(dx) : 0) + (ay >= ax || diagonal ? Math.sign(dy) * COLS : 0);
    for (let k = 0; k < 8; k++) {
      const dir = (k < 4 ? 0 : 4) + ((k + offset) % 4);
      const step = dirs[dir],
        j = i + step,
        v = path[j];
      if (v > dist || this.terrain[j]) continue;
      if (dir >= 4) {
        const a = i + dirs[dir - 4],
          b = i + dirs[(dir - 3) % 4];
        if (this.terrain[a] || this.terrain[b] || this.barriers[a] || this.barriers[b]) continue;
      }
      const b = this.barriers[j];
      if (b) {
        if (v < dist && dir < 4) {
          wall = 9 + dir;
        }
        continue;
      }
      if (this.crowd[j] || v === 0 || (turret && this.distance[j] === 0)) continue;
      const s = v * 16 + (step === route ? 0 : dir >= 4 ? 2 : 1);
      if (s < score) {
        best = j;
        move = dir + 1;
        score = s;
      }
    }

    if (wall && (best < 0 || path[best] >= dist)) return wall;
    return best >= 0 && (path[best] < dist || (z.id + Math.floor(tick / type.stepTicks)) % 5 === 0)
      ? move
      : 0;
  }
  private reach = new Uint8Array(COLS * ROWS);
  private markPlayers(targets: Player[]) {
    this.reach.fill(0);
    for (const p of targets) {
      const i = cell(p);
      for (let k = i * 8; k < this.directRoutes.end[i]; k++) this.reach[this.directRoutes.tiles[k]] |= 1;
      this.reach[i] = 3;
    }
  }
  // Check against live occupancy, including moves already committed by a
  // different area this tick. A plan grants no ability to change health.
  private legal(i: number, action: number) {
    if (this.reach[i]) return action === CONTACT;
    if (action === 0) return true;
    if (action >= 9) return action <= 12 && !!this.barriers[i + dirs[action - 9]];
    const d = action - 1;
    const j = i + dirs[d];
    if (
      this.terrain[j] ||
      this.barriers[j] ||
      this.crowd[j] ||
      this.reach[j] === 3 ||
      !inMap(j % COLS, Math.floor(j / COLS))
    )
      return false;
    if (d < 4) return true;
    const a = i + dirs[d - 4],
      b = i + dirs[(d - 3) % 4];
    return !this.terrain[a] && !this.terrain[b] && !this.barriers[a] && !this.barriers[b];
  }
  // The tentacle goes over one straight row. An oblique strike can
  // touch several blocks in that row. At 45 degrees either orientation
  // works, but the whole crossing must fit the same row.
  canLash(x: number, y: number, p: Pick<Player, "x" | "y">, slack = 0) {
    if ((coord(x) - p.x) ** 2 + (coord(y) - p.y) ** 2 > (LASH_RANGE + slack) ** 2) return false;
    const tx = grid(p.x),
      ty = grid(p.y);
    const dx = Math.abs(tx - x),
      dy = Math.abs(ty - y);
    let vertical = dx >= dy,
      horizontal = dy >= dx;
    let first: Wall | undefined;
    return (
      obstruction(x, y, tx, ty, (i) => {
        if (this.terrain[i]) return true;
        const wall = this.barriers[i];
        if (!wall || i === idx(tx, ty)) return false;
        first ??= wall;
        vertical &&= wall.x === first.x;
        horizontal &&= wall.y === first.y;
        return !vertical && !horizontal;
      }) < 0
    );
  }
  private lash(z: Zombie, targets: Player[], turret?: TurretTarget | null) {
    if (turret) {
      if (!this.canLash(z.x, z.y, turret)) return false;
      this.strike(turret.wall, z, variants[LASHER].force);
      return true;
    }
    const x = coord(z.x),
      y = coord(z.y);
    let victim: Player | undefined,
      nearest = LASH_RANGE ** 2 + 1;
    for (const p of targets) {
      if (!p.health || p.inv || !p.id) continue;
      const d = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (d >= nearest || !this.canLash(z.x, z.y, p)) continue;
      victim = p;
      nearest = d;
    }
    if (!victim) return false;
    this.bite(victim, variants[LASHER].bite, z);
    return true;
  }
  // Check all four cells before moving anyone. The vacated footprint
  // gives each displaced zombie a unique, already clear landing tile.
  protected displaced(step: number) {
    const list: Zombie[] = [];
    for (const offset of wideCells) {
      const id = this.crowd[step + offset];
      if (!id) continue;
      const small = this.w.zombies.find((z) => z.id === id);
      if (!small || small.kind === COLOSSUS || !small.hp || this.snareFor(small)) return;
      list.push(small);
    }
    return list;
  }
  protected shove(z: Zombie, delta: number) {
    z.from = idx(z.x, z.y);
    z.moved = this.w.tick;
    z.x = (z.from + delta) % COLS;
    z.y = Math.floor((z.from + delta) / COLS);
    z.delay = Math.max(z.delay, Math.ceil(variants[z.kind].stepTicks / 2));
  }
  protected giantStep(z: Zombie, step: number) {
    const small = this.displaced(step);
    if (!small) return;
    const back = idx(z.x, z.y);
    this.shift(z, step);
    if (idx(z.x, z.y) !== step) return;
    for (const other of small) {
      this.shove(other, back - step);
      occupy(this.crowd, other);
    }
  }
  private slam(z: Zombie, wall: Wall, other?: Wall) {
    this.events.push({ type: "slam", x: coord(wall.x), y: coord(wall.y) });
    this.strike(wall, z, variants[COLOSSUS].force);
    if (other && z.hp > 0) this.strike(other, z, variants[COLOSSUS].force);
  }
  // A stride sends players sideways. The final slam throws radially.
  // Choose the open side if the nearer one is immediately blocked.
  private throwDirection(p: Player, at: number, by: number, stride: number) {
    const dx = p.x - aimX(at),
      dy = p.y - aimY(at);
    // Choose a perpendicular to the lane, then use the player's side
    // of that line to decide which way along it to throw.
    let first = (stride ? Math.abs(stride) === 2 * COLS : Math.abs(dx) >= Math.abs(dy)) ? 0 : 1;
    if (diagonalStride(stride)) first = Math.abs(stride) > 2 * COLS ? 7 : 4;
    const offset = dx * throwX[first] + dy * throwY[first];
    if (offset < 0 || (!offset && p.id % 2)) first ^= 2;
    const open = (dir: number) => {
      for (const distance of [S, 2 * S]) {
        const n = dir < 4 ? distance : Math.round(distance * Math.SQRT1_2);
        const x = grid(p.x + n * throwX[dir]),
          y = grid(p.y + n * throwY[dir]);
        const i = idx(x, y);
        if (!inMap(x, y) || this.terrain[i] || this.barriers[i] || (this.crowd[i] && this.crowd[i] !== by))
          return false;
      }
      return true;
    };
    // Try the opposite side (bit 1) before changing axes (bit 0).
    if (open(first)) return first;
    if (open(first ^ 2)) return first ^ 2;
    if (open(first ^ 1)) return first ^ 1;
    return open(first ^ 3) ? first ^ 3 : first;
  }
  // Apply only to players owned here.
  protected groundHit(at: number, by: number, stride = 0) {
    for (const p of this.w.players) {
      if (!p.health || (p.inv && !p.lastBite) || p.knockback?.by === by) continue;
      if (stride) {
        if (!inStride(at, stride, p.x, p.y)) continue;
      } else if (!inSlam(at, p.x, p.y, this.terrain)) continue;
      // Count a recent bite toward the same damage total. Spawn and
      // revive protection still block the whole hit, including the throw.
      const hit = this.hurt(p, charge.damage - (p.lastBite ?? 0), 18);
      hit.kind = COLOSSUS;
      if (p.health) p.knockback = { by, direction: this.throwDirection(p, at, by, stride), age: 0 };
    }
    if (stride) return;
    for (let i = this.w.walls.length - 1; i >= 0; i--) {
      const wall = this.w.walls[i];
      if (wall.kind === SNARE || !inSlam(at, coord(wall.x), coord(wall.y), this.terrain)) continue;
      this.pressure(wall, charge.force);
    }
  }
  protected pressure(wall: Wall, force: number, burst?: Impact) {
    if (wall.kind === BLAST_WALL) this.light(wall);
    else if ((wall.hp -= force) <= 0) {
      this.remove(wall);
      this.events.push({ type: "break", x: coord(wall.x), y: coord(wall.y), ...(burst && { burst }) });
    }
  }
  private crash(z: Zombie, at: number, stop: "wall" | "distance" | "crowd") {
    // Only a wall that stops the rush can daze the giant. A hit or a
    // miss keeps the ordinary turn delay set by horde, even if the
    // slam damages nearby blocks or it broke a row along the way.
    if (stop === "wall") {
      z.charge = { phase: "dazed" };
      z.delay = charge.recovery;
    } else z.charge = { phase: "cooldown", turns: charge.cooldown };
    this.groundHit(at, z.id);
    this.events.push({ type: "crash", x: aimX(at), y: aimY(at) });
  }
  private rush(z: Zombie, lane: Lane) {
    const start = idx(z.x, z.y);
    const stride = strideToward(start, lane.target);
    const step = start + stride;
    if (!clearStride(start, stride, this.terrain)) return this.crash(z, start, "wall");

    // Advance the footprint one tile at a time. A diagonal move enters
    // three cells, the leading corner and one block on either flank.
    const ahead = stride / 2;
    const dx = Math.sign((step % COLS) - z.x),
      dy = ahead - dx;
    const face = start + ahead + Number(dx > 0) + (dy > 0 ? COLS : 0);
    let pierced = lane.pierced;
    for (let rank = 0; rank < 2; rank++) {
      const row = face + rank * ahead;
      const cells = dx && dy ? [row, row - dx, row - dy] : [row, row + (dx ? COLS : 1)];
      const walls = cells.map((i) => this.barriers[i]).filter((wall) => !!wall);
      // The next flank can still be part of the same straight wall
      // that the leading corner just broke, even across a handoff.
      const corner = diagonalStride(stride) && this.barriers[row]?.kind === FORTIFIED;
      const continuation = pierced === (rank === 0 ? "corner" : "midpoint");
      const fortified = walls.some((wall) => wall.kind === FORTIFIED);
      if (fortified && pierced && (!continuation || corner)) {
        // Land short. The second layer takes the slam, but someone
        // standing immediately behind it is outside the impact radius.
        return this.crash(z, start + rank * ahead, "wall");
      }
      if (walls.some((wall) => wall.kind === BLAST_WALL)) {
        // Let the fuse run. A single explosive trap cannot cancel the
        // rush, but its explosion can still kill the giant.
        // The first explosion can light the next rank in the same stride.
        // Wait for that chain. A fresh, unlit replacement still blocks it.
        if (lane.phase === "breach" && !walls.some((wall) => wall.fuse)) return this.crash(z, step, "wall");
        for (const wall of walls) if (wall.kind === BLAST_WALL) this.strike(wall, z, charge.force, true);
        z.charge = { ...lane, phase: "breach", ...(pierced && { pierced }) };
        z.delay = equipment[BLAST_WALL].fuse + 1;
        return;
      }
      if (corner) pierced = rank === 0 ? "midpoint" : "corner";
      else if (continuation || fortified) pierced = true;
      for (const wall of walls) {
        // An edge strike and a transfer share one ordered channel.
        // Remove the block before placing any of the four occupied tiles.
        this.strike(wall, z, equipment[wall.kind].hp, true);
        if (!z.hp) return;
      }
    }

    // Bodies do not end a charge. Move the entire footprint before the
    // impact so the last stride also crosses into its destination area.
    this.giantStep(z, step);
    if (idx(z.x, z.y) !== step) return this.crash(z, step, "crowd");
    if (this.snareFor(z)) {
      delete z.charge;
      return;
    }
    if (step === lane.target) return this.crash(z, step, lane.wall ? "wall" : "distance");
    this.groundHit(step, z.id, stride);
    z.charge = { ...lane, phase: "rush", ...(pierced && { pierced }) };
    z.delay = strideTicks(stride);
  }
  private giantPath?: ColossusPath;
  private stomp(z: Zombie, targets: (Player | TurretTarget)[]) {
    const state = z.charge;
    if (state && "target" in state) return this.rush(z, state);
    if (state) {
      const turns = state.phase === "dazed" ? charge.cooldown : state.turns;
      if (turns === 1) delete z.charge;
      else z.charge = { phase: "cooldown", turns: turns - 1 };
    }
    this.giantPath ??= new ColossusPath(this.terrain);
    const { target, step } = this.giantPath.route(z, targets, this.crowd);
    const type = variants[COLOSSUS];
    if (target) {
      const tx = grid(target.x),
        ty = grid(target.y);
      const x = Math.max(z.x, Math.min(z.x + 1, tx)),
        y = Math.max(z.y, Math.min(z.y + 1, ty));
      const blocked = obstruction(x, y, tx, ty, (i) => !!this.barriers[i]);
      if (blocked >= 0) this.slam(z, this.barriers[blocked]!);
      else if ("id" in target && !target.inv && target.id) this.bite(target, type.bite, z);
    } else if (step !== undefined) {
      // Take a first walking step on entry so the giant is visible.
      // Never interrupt a close-range swing to aim at a second player.
      if (!state && z.from !== idx(z.x, z.y)) {
        const at = chargeTarget(z, targets, this.terrain);
        if (at !== undefined) {
          z.charge = { phase: "windup", target: at, ...(!fullRun(idx(z.x, z.y), at) && { wall: true }) };
          z.delay = charge.windup;
          this.events.push({ type: "windup", x: center(z, "x"), y: center(z, "y") });
          return;
        }
      }
      // Swing at the front rank, up to two blocks. Never clip through
      // the back rank while it is still intact.
      const delta = step - idx(z.x, z.y);
      const ahead = delta / 2,
        across = Math.abs(delta) === 2 ? COLS : 1;
      const face = step + (delta < 0 ? -ahead : 0);
      for (const row of [face, face + ahead]) {
        const a = this.barriers[row],
          b = this.barriers[row + across];
        if (a) return this.slam(z, a, b);
        if (b) return this.slam(z, b);
      }
      this.giantStep(z, step);
    }
  }
  horde(orders?: HordeTurn | Uint8Array, targets = living(this.w)) {
    const w = this.w;
    const replay = orders instanceof Uint8Array ? orders : undefined;
    const live = orders instanceof Uint8Array ? undefined : orders;
    let n = 0,
      prepared = false;
    if (orders) this.markPlayers(targets);
    for (const a of w.walls) a.pressure = 0;
    for (const z of w.zombies) {
      const i = idx(z.x, z.y),
        type = variants[z.kind];
      if (z.hp <= 0) continue;
      if (z.hit) z.hit--;
      const trap = this.snareFor(z);
      if (trap) {
        // One health per occupied tick, independent of movement or attack speed.
        // Breakage releases the survivor on its next turn.
        if (z.charge) delete z.charge;
        this.pressure(trap, 1);
        continue;
      }
      if (!targets.length && !this.turrets.size && !z.charge) continue;
      if (--z.delay > 0) continue;
      z.delay = type.stepTicks;
      const proposed = replay ? replay[n++] : live?.pick(z);
      const turret = this.closerTurret(z, targets);
      // These turns use geometry beyond the single-cell movement code.
      // Re-evaluate them identically on live and replayed steps.
      if (z.kind === COLOSSUS || (z.kind === LASHER && this.lash(z, targets, turret))) {
        if (z.kind === COLOSSUS) this.stomp(z, turret ? [turret] : targets);
        live?.record(0, false);
        continue;
      }
      let action: number;
      if (!turret && proposed !== undefined && this.legal(i, proposed)) {
        action = proposed;
        live?.record(action, true);
      } else {
        if (!prepared) {
          this.paths(targets);
          prepared = true;
        }
        action = this.zombieAction(z, w.tick, turret);
        live?.record(action, false);
      }
      if (action === CONTACT) {
        if (turret) {
          const wall = turret.wall;
          const corner = this.barriers[idx(z.x, wall.y)] ?? this.barriers[idx(wall.x, z.y)];
          this.strike(corner ?? wall, z, type.force);
          continue;
        }
        const x = coord(z.x),
          y = coord(z.y);
        for (const p of targets) {
          if (p.health <= 0 || Math.abs(p.x - x) > 18 || Math.abs(p.y - y) > 18) continue;
          if (this.ray(x, y, (p.x - x) / S, (p.y - y) / S, S) < S) continue;
          const side = idx(z.x, grid(p.y)),
            other = idx(grid(p.x), z.y);
          // At a corner the target can be one diagonal step away but behind
          // timber. Keep attacking that timber instead of waiting forever.
          const corner = this.barriers[side] ?? this.barriers[other];
          if (corner) {
            this.strike(corner, z, type.force);
            break;
          }
          if (p.inv) continue;
          this.bite(p, type.bite, z);
          break;
        }
      } else if (action >= 9) {
        const wallDir = dirs[action - 9];
        let force: number = type.force;
        for (let n = 1; n < 5; n++) {
          if (!this.crowd[i - n * wallDir]) break;
          force += 2;
        }
        this.strike(this.barriers[i + wallDir]!, z, force);
      } else if (action) this.shift(z, i + dirs[action - 1]);
    }
    for (let i = w.walls.length - 1; i >= 0; i--) {
      const wall = w.walls[i];
      if (!wall.fuse && wall.pressure && (wall.hp -= wall.pressure) <= 0) {
        this.remove(wall);
        this.events.push({ type: "break", x: coord(wall.x), y: coord(wall.y) });
      }
    }
    this.resolveBursts();
  }
  protected bite(p: Player, damage: number, z: Zombie) {
    this.takeBite(p, damage, center(z, "x"), center(z, "y"), z.kind);
  }
  protected takeBite(p: Player, damage: number, x: number, y: number, kind?: number) {
    const hit = this.hurt(p, damage, 18, x, y);
    if (kind === LASHER) hit.kind = kind;
    if (p.health && damage > 0 && damage < charge.damage) p.lastBite = damage;
  }
  protected hurt(p: Player, damage: number, grace: number, tx?: number, ty?: number) {
    let armor: Effect["armor"];
    if (p.armor) {
      const absorbed = Math.min(damage, p.armor);
      p.armor -= absorbed;
      damage -= absorbed;
      armor = damage ? "break" : p.armor ? "block" : "depleted";
    }
    p.health = Math.max(0, p.health - damage);
    if (!p.health && p.knockback) delete p.knockback;
    p.inv = grace;
    if (p.lastBite) delete p.lastBite;
    // Keep the source of the accepted attack. The closest zombie on a
    // later camera frame may be a different one, especially in a crowd.
    const hit: Effect = { type: p.health ? "ouch" : "down", x: p.x, y: p.y, who: p.id, tx, ty };
    if (armor) hit.armor = armor;
    this.events.push(hit);
    return hit;
  }
  // The prediction path uses a copy of one player and collects cosmetic
  // events only. Inventory, construction, kills and health stay authoritative.
  control(p: Player, c: Command, preview?: Effect[]) {
    const w = this.w;
    if (!p.health) return;
    if (p.inv && w.wave) {
      p.inv--;
      if (!p.inv && p.lastBite) delete p.lastBite;
    }
    const pace = cooldownStep(p);
    if (p.rapid && !w.intermission) p.rapid--;
    if (c.slot !== undefined) {
      if (equipment[c.slot].after > cleared(w)) {
        p.cool = Math.max(0, p.cool - pace);
        this.move(p, c);
        return;
      }
      p.slot = hasSupply(p, c.slot) ? c.slot : lowerGun(p, c.slot, cleared(w));
      if (p.slot !== GRENADE && !isStructure(p.slot)) p.gun = p.slot;
    }
    if (!preview) {
      if (c.action === 3) this.toss(p, c);
      else if (c.action) this.build(p, c);
    }
    this.move(p, c);
    // Advance just the gun twice during rapid fire. This also doubles odd
    // firing rates and the minigun without repeating movement or throws.
    for (let t = 0; t < pace; t++) {
      if (p.cool) p.cool--;
      if (!c.fire || p.cool) continue;
      const gun = p.gun;
      this.fire(p, c, preview);
      if (!p.cool || gun !== p.gun) break;
    }
  }
  protected advancePlayers(frame: Frame, rescuers = this.w.players) {
    const w = this.w;
    w.tick++;
    // All drops have the same lifetime and stay in creation order.
    while (w.crates.length && w.crates[0].end <= w.tick) this.removeCrate(0);
    const priorKills = w.kills;
    this.indexCombat();
    for (const p of w.players) {
      if (p.health <= 0) {
        // A rescuer taking hits or still protected from their own revive
        // can't sustain a chain of revives. A hit can leave health at 100
        // once they have armor, even when it takes the last point.
        const near = rescuers.some(
          (q) =>
            q.health > 0 &&
            (!q.inv || (q.health === 100 && q.armor === undefined)) &&
            (q.x - p.x) ** 2 + (q.y - p.y) ** 2 < 36 ** 2,
        );
        p.revive = near ? p.revive + 1 : 0;
        if (p.revive >= REVIVE_TICKS) {
          p.health = 60;
          p.inv = 60;
          p.revive = 0;
          this.events.push({ type: "revive", x: p.x, y: p.y, who: p.id });
        }
        continue;
      }
      const command = frame[p.id] ?? idle();
      const thrown = p.knockback && p.knockback.age < charge.throwSteps.length;
      this.control(p, command);
      // Only confirmed movement can win a shared pickup. The next player
      // sees the remaining crates, even when both arrive on the same tick.
      if (thrown || command.dx || command.dy) this.collect(p);
    }
    this.fireTurrets();
    this.resolveExplosives();
    this.indexed = false;
    if (w.kills !== priorKills) w.zombies = w.zombies.filter((z) => z.hp > 0);
  }
  step(frame: Frame, skip = false, orders?: HordeTurn | Uint8Array) {
    const w = this.w;
    this.events = [];
    if (w.over || this.viewOnly) return;
    this.advancePlayers(frame);
    // Only the debug room requests a countdown before play.
    if (!w.wave || w.intermission) {
      if (!w.intermission || --w.intermission === 0 || skip) {
        w.wave++;
        this.startWave();
      }
      return;
    }
    if (w.spawning && --w.countdown <= 0) {
      // Space larger packs out slightly when their size increases.
      const pace = wavePace(w.wave);
      const batch = Math.min(w.spawning, w.peak * pace.batch, ACTIVE_LIMIT - w.zombies.length);
      this.spawnBatch(batch);
      w.countdown = pace.interval;
    }
    const before = w.kills;
    this.horde(orders);
    if (before !== w.kills) w.zombies = w.zombies.filter((z) => z.hp > 0);
    if (!living(w).length) {
      w.over = true;
      return;
    }
    if (
      !w.zombies.length &&
      !w.spawning &&
      !w.rockets.length &&
      !w.grenades.length &&
      !w.walls.some((a) => a.fuse)
    ) {
      for (const p of w.players) this.refill(p);
      w.wave++;
      this.startWave();
    }
  }
  protected refill(p: Player, wave = this.w.wave) {
    for (const item of supplies) if (item.after <= wave) restock(p, item, item.refill);
    p.health = Math.min(100, p.health ? p.health + 22 : 60);
    p.revive = 0;
  }
}

// A cheap drift check includes ordering, random state and gameplay timers.
export function checksum(w: World) {
  let h = 2166136261;
  const add = (n: number) => {
    h = Math.imul(h ^ n, 16777619);
  };
  for (const n of [
    w.seed,
    w.tick,
    w.wave,
    w.peak,
    w.spawning,
    w.spawned,
    w.countdown,
    w.intermission,
    w.kills,
    w.packs,
    w.lastTier ?? 0,
    w.combo?.start ?? -1,
    w.combo?.kills ?? 0,
    Number(w.friendlyFire),
    w.nextId,
    +w.over,
  ])
    add(n);
  if (w.pendingSpawns)
    for (const [first, count] of w.pendingSpawns) {
      add(first);
      add(count);
    }
  // A standby reconstructs rows from individual fields. Hash the schema
  // in a fixed order, independent of how each JavaScript object was built.
  for (const p of w.players) {
    add(p.id);
    add(p.x);
    add(p.y);
    add(p.face);
    add(p.health);
    if (p.armor !== undefined) add(p.armor);
    add(p.inv);
    if (p.lastBite) add(p.lastBite);
    if (p.knockback) add(knockCode(p.knockback));
    add(p.cool);
    add(p.slot);
    add(p.gun);
    add(p.ammo);
    add(p.grenades);
    add(p.shells);
    add(p.rockets);
    add(p.belt);
    const fuel = p.fuel ?? equipment[FLAMETHROWER].capacity;
    const rounds = p.rounds ?? equipment[SNIPER].capacity;
    if (fuel !== equipment[FLAMETHROWER].capacity || rounds !== equipment[SNIPER].capacity) {
      add(fuel);
      add(rounds);
    }
    if (p.drum !== equipment[LAUNCHER].capacity) add(p.drum);
    add(p.walk);
    add(p.revive);
    add(p.kills);
    add(p.built);
    add(p.looted);
    add(p.barricades);
    add(p.fortified);
    add(p.spikes);
    add(p.blastWalls);
    add(p.turrets);
    add(p.snares);
    add(p.packs);
    if (p.rapid !== undefined) add(p.rapid);
  }
  for (const g of w.grenades) {
    add(g.kind);
    add(g.who);
    add(g.x);
    add(g.y);
    add(g.tx);
    add(g.ty);
    add(g.end);
  }
  for (const r of w.rockets) {
    add(r.who);
    add(r.x);
    add(r.y);
    add(r.tx);
    add(r.ty);
    add(r.start);
    add(r.end);
  }
  for (const id in w.propDamage) {
    add(+id);
    add(w.propDamage[+id]);
  }
  if (w.lastDrop !== undefined) add(w.lastDrop);
  for (const b of w.crates) {
    add(b.x);
    add(b.y);
    add(b.end);
  }
  for (const z of w.zombies) {
    add(z.id);
    add(z.kind);
    add(z.x);
    add(z.y);
    add(z.hp);
    add(z.delay);
    if (z.charge) add(chargeCode(z.charge));
  }
  for (const a of w.walls) {
    add(a.x);
    add(a.kind);
    add(a.y);
    add(a.hp);
    add(a.who);
    add(a.fuse);
  }
  return h >>> 0;
}

// Include transient animation state, too, for the one-time takeover check.
// The cheaper periodic drift check stays compatible with older browsers.
export function checkpointHash(w: World) {
  let h = checksum(w);
  for (const z of w.zombies) {
    h = Math.imul(h ^ z.from, 16777619);
    h = Math.imul(h ^ z.moved, 16777619);
    h = Math.imul(h ^ z.hit, 16777619);
  }
  for (const a of w.walls) h = Math.imul(h ^ a.pressure, 16777619);
  return h >>> 0;
}

// A returning player often has the replacement's exact copy, apart from the
// people who just left. Build the candidate without mutating the old world.
// If even one field differs the caller must request a private snapshot.
export function resumeCheckpoint(
  previous: World | undefined,
  roster: number[],
  checkpoint: { tick: number; hash: number },
): World | undefined {
  if (!previous || previous.tick !== checkpoint.tick) return;
  const keep = new Set(roster);
  const players = previous.players.filter((p) => keep.has(p.id));
  const next = { ...previous, players, over: previous.over || !players.some((p) => p.health) };
  if (players.length === keep.size && checkpointHash(next) === checkpoint.hash) return next;
  // A last-moment membership message can reach the new coordinator just
  // before the old one exits. Replay the same deterministic admission on
  // an isolated candidate, then accept it only if the entire copy matches.
  if (players.length >= keep.size || previous.over) return;
  const present = new Set(players.map((p) => p.id));
  const game = new Game([], 0, { ...previous, players: previous.players.slice() });
  for (const id of keep) if (!present.has(id) && !game.addPlayer(id)) return;
  game.w.players = game.w.players.filter((p) => keep.has(p.id));
  if (checkpointHash(game.w) === checkpoint.hash) return game.w;
}
