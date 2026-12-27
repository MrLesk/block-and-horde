import {
  charge,
  chargeCode,
  readCharge,
  validCharge,
  validLanding,
  knockCode,
  readKnock,
  validKnock,
} from "../charge.ts";
import { COLOSSUS, LASHER, canFitGiant } from "../infected.ts";
import {
  COLS,
  ROWS,
  W,
  H,
  S,
  grid,
  rocketPoint,
  armorCapacity,
  equipment,
  supplies,
  startingStock,
  isSlot,
  isLob,
  isStructure,
  variants,
  PISTOL,
  UZI,
  SHOTGUN,
  BAZOOKA,
  MINIGUN,
  FLAMETHROWER,
  SNIPER,
  LAUNCHER,
  FORTIFIED,
  SPIKES,
  BLAST_WALL,
  TURRET,
  SNARE,
  GRENADE,
  type World,
  type Effect,
  type Player,
  type Zombie,
  type Wall,
  type Grenade,
  type Projectile,
  type Gun,
  type Slot,
  type Structure,
} from "../game.ts";
import { propAt, validDamage } from "../props.ts";
import { MAX_PLAYERS } from "../session.ts";
import { Reader, Writer, diff, readRows, type Rows, type RowTemplate } from "./codec.ts";
import { tile, pixelTile, tileCenter, type Data } from "./state.ts";
import { PAGE_HEIGHT, PAGE_WIDTH, type Rect } from "./layout.ts";
import { readActor, writeActor, stride, walk, vitals, healthOf, armorOf, validVitals } from "./appearance.ts";

// Visibility uses fixed 7 x 6 tile pages. Changing authority boundaries
// doesn't change page addresses or the way the camera selects them.
const ACROSS = COLS / PAGE_WIDTH,
  DOWN = ROWS / PAGE_HEIGHT;
export const PAGES = ACROSS * DOWN;
export const page = (x: number, y: number) =>
  Math.min(ACROSS - 1, Math.max(0, Math.floor(x / PAGE_WIDTH))) +
  ACROSS * Math.min(DOWN - 1, Math.max(0, Math.floor(y / PAGE_HEIGHT)));
export const pointPage = (p: { x: number; y: number }) => page(grid(p.x), grid(p.y));
export const pageRect = (p: number): Rect => {
  const left = (p % ACROSS) * PAGE_WIDTH,
    top = Math.floor(p / ACROSS) * PAGE_HEIGHT;
  return { left, top, right: left + PAGE_WIDTH, bottom: top + PAGE_HEIGHT };
};
export type Pages = Map<number, Rows>;
export type Patch = { page: number; full: boolean; data: Uint8Array };
export type Stage = { tick: number; patches: Patch[]; events: Effect[] };
export type Picture = Pick<World, "players" | "zombies" | "walls" | "crates" | "grenades" | "rockets" | "propDamage">;
export function blank(): Picture {
  return { players: [], zombies: [], walls: [], crates: [], grenades: [], rockets: [] };
}
export const PLAYER = 0,
  ZOMBIE = 1,
  WALL = 2,
  CRATE = 3,
  TOSS = 4,
  ROCKET = 5,
  PROP = 6;
const until = (t: number, duration: number) => (duration ? t + duration : 0);
const left = (t: number, deadline: number) => Math.max(0, deadline - t);
export const key = (type: number, id: number) => id * 8 + type;
export const identity = (k: number) => Math.floor(k / 8);
export const kind = (k: number) => k % 8;
export function rowsFor(pages: Pages, index: number) {
  let rows = pages.get(index);
  if (!rows) pages.set(index, (rows = new Map()));
  return rows;
}

// A paused countdown is stored as a negative duration. Encoding an
// absolute deadline for a timer that isn't ticking would change every
// player's row on every single frame of the opening build break.
const timer = (tick: number, n: number, paused: boolean) => (paused && n ? -n - 1 : until(tick, n));
const timeLeft = (tick: number, n: number) => (n < 0 ? -n - 1 : left(tick, n));
export function playerRow(p: Player, t: number, sample = -1, generation = 0, w?: World) {
  const row = [
    p.x,
    p.y,
    p.walk,
    sample,
    p.face,
    vitals(p),
    timer(t, p.inv, !p.health || w?.wave === 0),
    p.cool,
    p.slot,
    p.gun,
    p.ammo,
    p.grenades,
    p.shells,
    p.rockets,
    p.belt,
    p.revive,
    p.kills,
    p.rapid === undefined ? -1 : timer(t, p.rapid, !p.health || !!w?.intermission),
    generation,
    p.barricades,
    p.packs,
    p.built,
    p.looted,
    p.fuel,
    p.rounds,
    p.fortified,
    p.spikes,
    p.blastWalls,
    p.turrets,
    p.drum,
    p.snares,
    p.lastBite ?? 0,
  ];
  if (p.knockback) row.push(knockCode(p.knockback));
  return row;
}
export function zombieRow(z: Zombie, t: number) {
  const row = [tile(z.x, z.y), z.from, z.moved, t + z.delay, z.hp, until(t, z.hit), z.kind];
  if (z.charge) row.push(chargeCode(z.charge));
  return row;
}

// Absolute deadlines make untouched timers free. A walker that is waiting
// 20 steps does not need to be sent 20 times.
export function picture(w: World, m: Data) {
  const pages: Pages = new Map(),
    t = w.tick;
  for (const p of w.players)
    rowsFor(pages, pointPage(p)).set(
      key(PLAYER, p.id),
      playerRow(p, t, m.samples[p.id], m.generations[p.id], w),
    );
  for (const z of w.zombies) rowsFor(pages, page(z.x, z.y)).set(key(ZOMBIE, z.id), zombieRow(z, t));
  for (const b of w.walls)
    rowsFor(pages, page(b.x, b.y)).set(key(WALL, tile(b.x, b.y)), [b.kind, b.hp, b.pressure, b.who, b.fuse]);
  for (const keyId in w.propDamage) {
    const id = +keyId;
    rowsFor(pages, page(id % COLS, Math.floor(id / COLS))).set(key(PROP, id), [w.propDamage[id]]);
  }
  for (const b of w.crates) rowsFor(pages, pointPage(b)).set(key(CRATE, pixelTile(b.x, b.y)), [b.end]);
  let i = 0;
  for (const g of w.grenades)
    rowsFor(pages, pointPage(g)).set(key(TOSS, i++), [g.who, g.x, g.y, g.tx, g.ty, g.end, g.kind]);
  i = 0;
  for (const r of w.rockets)
    rowsFor(pages, pointPage(rocketPoint(r, t))).set(key(ROCKET, i++), [
      r.who,
      r.x,
      r.y,
      r.tx,
      r.ty,
      r.end,
      r.start,
    ]);
  return pages;
}
// Only simulation and backup copies need the last bite. Movement
// prediction never applies incoming damage, so cameras omit this tail.
// The camera omits trailing supplies while they match their starting amounts.
export const EXTRA_STOCK = ([FLAMETHROWER, SNIPER, FORTIFIED, SPIKES, BLAST_WALL, TURRET, LAUNCHER, SNARE] as const).map(
  (id) => startingStock(equipment[id]),
);
export const STOCK_START = 23;
export const CAMERA_FIELDS = STOCK_START + EXTRA_STOCK.length;
export const PLAYER_FIELDS = CAMERA_FIELDS + 1;
const stockColumn = {
  ammo: 10,
  grenades: 11,
  shells: 12,
  rockets: 13,
  belt: 14,
  barricades: 19,
  fuel: 23,
  rounds: 24,
  fortified: 25,
  spikes: 26,
  blastWalls: 27,
  turrets: 28,
  drum: 29,
  snares: 30,
};
const lengths = [PLAYER_FIELDS, 7, 5, 1, 7, 7, 1];
// The same player can throw hand grenades while launcher rounds are airborne.
const tossLimit = MAX_PLAYERS * (equipment[GRENADE].capacity + equipment[LAUNCHER].capacity);
export function valid(k: number, a: number[], publicView = false) {
  const type = kind(k),
    id = identity(k);
  const size =
    type === PLAYER && a[PLAYER_FIELDS]
      ? PLAYER_FIELDS + 1
      : type === ZOMBIE && a[6] === COLOSSUS && a[7]
        ? 8
        : lengths[type];
  if (size !== a.length || !a.every(Number.isSafeInteger)) throw Error("Invalid entity");
  if (type === PLAYER) {
    if (
      !id ||
      id > 0xffffffff ||
      a[0] < 0 ||
      a[0] >= W ||
      a[1] < 0 ||
      a[1] >= H ||
      a[3] < -1 ||
      a[3] > 65535 ||
      !validVitals(a[5], publicView ? undefined : armorCapacity(a[22])) ||
      !isSlot(a[8]) ||
      !isSlot(a[9]) ||
      isStructure(a[9]) ||
      a[20] < 0 ||
      a[21] < 0 ||
      a[22] < 0 ||
      a[CAMERA_FIELDS] < 0 ||
      a[CAMERA_FIELDS] >= charge.damage ||
      (a[PLAYER_FIELDS] && !validKnock(a[PLAYER_FIELDS])) ||
      a[9] === GRENADE
    )
      throw Error("Invalid player");
    for (const { stock, capacity } of supplies) {
      const count = a[stockColumn[stock]];
      if (count < 0 || count > capacity) throw Error("Invalid player");
    }
  } else if (type === ZOMBIE) {
    if (
      !id ||
      a[0] < 0 ||
      a[0] >= COLS * ROWS ||
      a[1] < 0 ||
      a[1] >= COLS * ROWS ||
      a[4] < 1 ||
      !variants[a[6]] ||
      (a[6] === COLOSSUS && (!canFitGiant(a[0], () => true) || !validCharge(a[7] ?? 0, a[0])))
    )
      throw Error("Invalid zombie");
  } else if (type === WALL) {
    if (id >= COLS * ROWS || !isSlot(a[0]) || !isStructure(a[0])) throw Error("Invalid wall");
  } else if (type === PROP) {
    if (!validDamage(id, a[0])) throw Error("Invalid prop damage");
  } else if (type === CRATE && id >= COLS * ROWS) throw Error("Invalid crate");
  else if (
    (type === ROCKET || type === TOSS) &&
    (id >= (type === TOSS ? tossLimit : MAX_PLAYERS * 4) ||
      (type === TOSS && !isLob(a[6])) ||
      a[1] < 0 ||
      a[1] >= W ||
      a[2] < 0 ||
      a[2] >= H ||
      a[3] < -W ||
      a[3] > W * 2 ||
      a[4] < -H ||
      a[4] > H * 2)
  )
    throw Error("Invalid projectile");
}
export function player(id: number, a: number[], tick: number): Player {
  const p: Player = {
    id,
    x: a[0],
    y: a[1],
    walk: a[2],
    face: a[4],
    health: healthOf(a[5]),
    inv: timeLeft(tick, a[6]),
    cool: a[7],
    slot: a[8] as Slot,
    gun: a[9] as Gun,
    ammo: a[10],
    grenades: a[11],
    shells: a[12],
    rockets: a[13],
    belt: a[14],
    revive: a[15],
    kills: a[16],
    barricades: a[19],
    packs: a[20],
    built: a[21],
    looted: a[22],
    fuel: a[23],
    rounds: a[24],
    fortified: a[25],
    spikes: a[26],
    blastWalls: a[27],
    turrets: a[28],
    drum: a[29],
    snares: a[30],
  };
  const armor = armorOf(a[5]);
  if (armor >= 0) p.armor = armor;
  else if (!p.health && p.looted) p.armor = 0;
  if (a[CAMERA_FIELDS]) p.lastBite = a[CAMERA_FIELDS];
  if (a[PLAYER_FIELDS]) p.knockback = readKnock(a[PLAYER_FIELDS]);
  if (a[17] !== -1) p.rapid = timeLeft(tick, a[17]);
  return p;
}
export function zombie(id: number, a: number[], tick: number): Zombie {
  const z: Zombie = {
    id,
    x: a[0] % COLS,
    y: Math.floor(a[0] / COLS),
    from: a[1],
    moved: a[2],
    delay: a[3] - tick,
    hp: a[4],
    hit: left(tick, a[5]),
    kind: a[6],
  };
  if (a[7]) z.charge = readCharge(a[7]);
  return z;
}
export function wall(i: number, a: number[]): Wall {
  return {
    x: i % COLS,
    y: Math.floor(i / COLS),
    kind: a[0] as Structure,
    hp: a[1],
    pressure: a[2],
    who: a[3],
    fuse: a[4],
  };
}
function cast(a: number[]): Projectile {
  return { who: a[0], x: a[1], y: a[2], tx: a[3], ty: a[4], end: a[5] };
}
export function readPicture(pages: Pages, tick: number, m?: Data): Picture {
  const out = blank();
  for (const rows of pages.values())
    for (const [k, a] of rows) {
      const id = identity(k);
      switch (kind(k)) {
        case PLAYER:
          out.players.push(player(id, a, tick));
          if (m) {
            if (a[3] >= 0) m.samples[id] = a[3];
            if (a[18]) m.generations[id] = a[18];
          }
          break;
        case ZOMBIE:
          out.zombies.push(zombie(id, a, tick));
          break;
        case WALL:
          out.walls.push(wall(id, a));
          break;
        case PROP:
          (out.propDamage ??= {})[id] = a[0];
          break;
        case CRATE:
          out.crates.push({ ...tileCenter(id), end: a[0] });
          break;
        case TOSS:
          out.grenades.push({ ...cast(a), kind: a[6] as Grenade["kind"] });
          break;
        case ROCKET:
          out.rockets.push({ ...cast(a), start: a[6] });
          break;
      }
    }
  // Rendering already sorts visible actors by depth. Only a restored
  // simulation needs stable iteration order for every actor on the map.
  if (!m) return out;
  out.players.sort((a, b) => a.id - b.id);
  out.zombies.sort((a, b) => a.id - b.id);
  // Page insertion order can differ between a fresh picture and a
  // standby that received incremental patches. Use a canonical order
  // when restoring simultaneous events, down to the last tie.
  const at = (a: { x: number; y: number }, b: { x: number; y: number }) => a.y - b.y || a.x - b.x;
  const byEnd = (a: Projectile, b: Projectile) =>
    a.end - b.end || a.who - b.who || at(a, b) || a.ty - b.ty || a.tx - b.tx;
  out.walls.sort(at);
  out.crates.sort((a, b) => a.end - b.end || at(a, b));
  out.grenades.sort((a, b) => byEnd(a, b) || a.kind - b.kind);
  out.rockets.sort((a, b) => a.start - b.start || byEnd(a, b));
  return out;
}

// For an ordinary zombie step both peers already know the starting
// tile, deadline and variant. Encode just the move, or a blocked step.
// Check every implied field, so knockback, hits and clock changes
// always fall back to explicit values.
const BLOCKED = 5,
  MOVE = 7;
function direction(from: number, to: number, variant: number) {
  const x = (to % COLS) - (from % COLS),
    y = (to - from - x) / COLS;
  const size = variant === COLOSSUS ? 2 : 1;
  if (Math.abs(x) > size || Math.abs(y) > size || x % size || y % size) return -1;
  return (y / size + 1) * 3 + x / size + 1;
}
function shifted(cell: number, code: number, variant: number) {
  const size = variant === COLOSSUS ? 2 : 1;
  const x = (cell % COLS) + ((code % 3) - 1) * size,
    y = Math.floor(cell / COLS) + (Math.floor(code / 3) - 1) * size;
  if (x < 0 || x >= COLS || y < 0 || y >= ROWS) throw Error("Outside the map");
  return y * COLS + x;
}
// A new view can include fresh or already moving zombies. The first
// range holds fresh spawns. The other nine add a previous direction.
const SPAWNS = COLS * ROWS * 8;
export const initial: RowTemplate = {
  write(out, id, a) {
    if (kind(id) === PLAYER) {
      // Only a public appearance has this exact set of private defaults.
      // Keep the generation that identifies its latest border crossing.
      if (
        a.length !== PLAYER_FIELDS ||
        a[3] !== -1 ||
        a[7] ||
        a[10] ||
        a[11] ||
        a[12] ||
        a[13] ||
        a[14] ||
        a[16] ||
        a[17] !== -1 ||
        a[2] < 0 ||
        a[2] >= 24 ||
        Math.abs(a[4]) !== 1 ||
        a[15] < 0 ||
        a[15] > 255
      )
        return false;
      // All fields after the crossing generation are private.
      for (let i = 19; i < PLAYER_FIELDS; i++) if (a[i]) return false;
      out.uint(id).byte(3);
      writeActor(out, a);
      out.uint(a[18]);
      return true;
    }
    if (kind(id) !== ZOMBIE || a.length !== 7 || a[6] >= 8 || a[5] !== 0) return false;
    const type = variants[a[6]];
    if (!type || a[4] !== type.hp) return false;
    const fresh = a[0] === a[1] && a[2] === -30;
    const offset = fresh ? 0 : direction(a[0], a[1], a[6]) + 1;
    if (!fresh && (!offset || a[3] !== a[2] + type.stepTicks)) return false;
    out
      .uint(id)
      .byte(3)
      .uint(offset * SPAWNS + a[0] * 8 + a[6])
      .int(a[3]);
    return true;
  },
  read(input, id) {
    if (kind(id) === PLAYER) {
      const row = readActor(input, PLAYER_FIELDS);
      row[18] = input.uint();
      return row;
    }
    if (kind(id) !== ZOMBIE) throw Error("Invalid initial state");
    const at = input.uint(SPAWNS * 10 - 1),
      cell = (at % SPAWNS) >> 3,
      variant = at & 7;
    const type = variants[variant];
    if (!type) throw Error("Invalid initial variant");
    const due = input.int(),
      dir = Math.floor(at / SPAWNS) - 1;
    const fresh = dir < 0;
    return [
      cell,
      fresh ? cell : shifted(cell, dir, variant),
      fresh ? -30 : due - type.stepTicks,
      due,
      type.hp,
      0,
      variant,
    ];
  },
  change(id, row, old, mask) {
    if (
      kind(id) === PLAYER &&
      row.length === PLAYER_FIELDS &&
      !(mask & ~46) &&
      row[2] >= 0 &&
      row[2] < 24 &&
      Math.abs(row[4]) === 1
    ) {
      const code = stride(old, row);
      return code < 0 ? 0 : 5 + 2 * code;
    }
    if (
      mask > 30 ||
      kind(id) !== ZOMBIE ||
      row.length !== 7 ||
      row[3] - old[3] !== variants[row[6]]?.stepTicks
    )
      return 0;
    if (mask === 16) return BLOCKED;
    if (row[1] !== old[0] || row[2] !== old[3]) return 0;
    const dir = direction(old[0], row[0], row[6]);
    return dir < 0 ? 0 : MOVE + 2 * dir;
  },
  advance(id, row, code) {
    if (kind(id) === PLAYER && row.length === PLAYER_FIELDS && code >= 5) {
      walk(row, (code - 5) / 2);
      return true;
    }
    if (kind(id) !== ZOMBIE || row.length !== 7 || code < BLOCKED || code > MOVE + 16) return false;
    const type = variants[row[6]];
    if (!type) return false;
    if (code !== BLOCKED) {
      const next = shifted(row[0], (code - MOVE) / 2, row[6]);
      row[1] = row[0];
      row[0] = next;
      row[2] = row[3];
    }
    row[3] += type.stepTicks;
    return true;
  },
};
export function changes(next: Pages, prev: Pages): Patch[] {
  const patches: Patch[] = [];
  for (const p of new Set([...next.keys(), ...prev.keys()])) {
    const old = prev.get(p),
      rows = next.get(p);
    // One empty page replaces every removed row after a chain of blasts.
    if (old?.size && !rows?.size) {
      patches.push(snapshot(next, p));
      continue;
    }
    const out = new Writer();
    diff(out, rows, old, initial);
    if (!out.length) continue;
    if (old && rows && old.size >= 6 && rows.size * 3 <= old.size) {
      const replacement = snapshot(next, p);
      if (replacement.data.length < out.length) {
        patches.push(replacement);
        continue;
      }
    }
    patches.push({ page: p, full: false, data: out.done() });
  }
  return patches;
}
export function snapshot(pages: Pages, p: number): Patch {
  const out = new Writer();
  diff(out, pages.get(p), undefined, initial);
  return { page: p, full: true, data: out.done() };
}
// A public appearance never includes the crate count that sets the private limit.
const validAppearance = (k: number, a: number[]) => valid(k, a, true);
export function apply(pages: Pages, patches: Patch[], publicView = false) {
  for (const patch of patches) {
    if (patch.full) pages.delete(patch.page);
    const rows = rowsFor(pages, patch.page);
    readRows(patch.data, rows, publicView ? validAppearance : valid, false, initial);
    if (!rows.size) pages.delete(patch.page);
    if (rows.size > MAX_PLAYERS * 6 + COLS * ROWS) throw Error("Overfull page");
  }
}

const names: Effect["type"][] = [
  "place",
  "repair",
  "remove",
  "break",
  "hit",
  "kill",
  "fire",
  "toss",
  "burst",
  "ouch",
  "barricade",
  "pickup",
  "wave",
  "revive",
  "down",
  "error",
];
// Trails use two 11-bit pixel positions and two signed 10-bit offsets.
// The high bit of each position travels with the shooter ID so shots
// across the whole arena can use the same five coordinate bytes. Zombie hits
// land at the center of a tile. Reserve 15 for the general form, including
// any future effect with a longer trail, a subtitle or an off-grid hit.
const guns: (Gun | typeof TURRET)[] = [PISTOL, UZI, SHOTGUN, BAZOOKA, MINIGUN, FLAMETHROWER, SNIPER, TURRET];
const EXTENDED = 15;
// Hit and kill code 7 are free. Colossus hits are between tiles and always use
// extended coordinates. A wall slam only needs the impacted tile.
const SLAM = names.indexOf("hit") * 16 + 7;
const CHARGE = names.indexOf("kill") * 16 + 7;
// Pickups and player hits never carry a blast origin. Reuse that flag
// for a one-byte armor cue without changing ordinary events.
const armorCues = ["upgrade", "repair", "block", "depleted", "break"] as const;
// Wall breaks never carry the pellet flag. Reuse these codes for scenery
// impacts and for a zombie hitting a turret from another tile.
const CHIP = names.indexOf("break") * 16 + 8;
const SHATTER = CHIP + 1;
const TURRET_STRIKE = CHIP + 2;
export function writeEvent(w: Writer, e: Effect) {
  if (e.type === "turretStrike") {
    w.byte(TURRET_STRIKE).uint(pixelTile(e.x, e.y)).uint(pixelTile(e.tx!, e.ty!)).byte(e.kind!);
    return;
  }
  if (e.type === "chip" || e.type === "shatter") {
    w.byte(e.type === "chip" ? CHIP : SHATTER).uint(pixelTile(e.x, e.y));
    return;
  }
  if (e.type === "windup" || e.type === "crash") {
    // Giant centers are grid intersections, not tile centers.
    w.byte(CHARGE).uint(pixelTile(e.x, e.y) * 2 + Number(e.type === "crash"));
    return;
  }
  if (e.type === "slam") {
    w.byte(SLAM).uint(pixelTile(e.x, e.y));
    return;
  }
  const tag = names.indexOf(e.type) * 16;
  if (e.type === "fire") {
    const gun = guns.indexOf(e.gun!);
    const code = gun + (e.pellet ? guns.length : 0);
    const x = Math.round(e.x),
      y = Math.round(e.y);
    const dx = Math.round(e.tx!) - x + 512,
      dy = Math.round(e.ty!) - y + 512;
    if (
      gun >= 0 &&
      code < EXTENDED &&
      !e.msg &&
      !e.burst &&
      x >= 0 &&
      x < 2048 &&
      y >= 0 &&
      y < 2048 &&
      dx >= 0 &&
      dx < 1024 &&
      dy >= 0 &&
      dy < 1024
    ) {
      const quadrant = (x >> 10) + 2 * (y >> 10);
      w.byte(tag + code).uint(4 * (e.who ?? 0) + quadrant);
      w.byte(x).byte(y).byte(dx).byte(dy);
      w.byte(((x >> 8) & 3) | (((y >> 8) & 3) << 2) | ((dx >> 8) << 4) | ((dy >> 8) << 6));
      return;
    }
    w.byte(tag + EXTENDED);
  } else if (e.type === "hit" || e.type === "kill") {
    const { x, y } = e,
      kind = e.kind!;
    if (
      !e.msg &&
      !e.pellet &&
      e.tx === undefined &&
      kind >= 0 &&
      kind < 7 &&
      x >= 0 &&
      x < W &&
      y >= 0 &&
      y < H &&
      x % S === S / 2 &&
      y % S === S / 2
    ) {
      w.byte(tag + kind + (e.burst ? 8 : 0))
        .uint(e.who ?? 0)
        .uint(pixelTile(x, y));
      if (e.burst) w.int(e.burst.tx).int(e.burst.ty);
      return;
    }
    w.byte(tag + EXTENDED);
  }
  // Player hits never carry pellets. A special hit with a bite origin
  // draws a tentacle. One without an origin lifts the player instead.
  const special =
    e.type === "ouch" || e.type === "down" ? e.kind === (e.tx === undefined ? COLOSSUS : LASHER) : !!e.pellet;
  const flags = Number(e.tx !== undefined) | (+!!e.msg << 1) | (+!!(e.burst || e.armor) << 2) | (+special << 3);
  w.byte(tag + flags)
    .int(Math.round(e.x))
    .int(Math.round(e.y))
    .uint(e.who ?? 0);
  if (flags & 1) w.int(Math.round(e.tx!)).int(Math.round(e.ty!));
  if (e.type === "fire") w.byte(e.gun!);
  if (e.type === "kill" || e.type === "hit") w.byte(e.kind!);
  if (e.type === "burst") w.byte(e.radius!);
  if (flags & 2) w.text(e.msg!);
  if (e.armor) w.byte(armorCues.indexOf(e.armor));
  if (e.burst) w.int(e.burst.tx).int(e.burst.ty);
}
export function readEvent(r: Reader) {
  let flags = r.byte();
  if (flags === TURRET_STRIKE) {
    const target = tileCenter(r.uint(COLS * ROWS - 1));
    const from = tileCenter(r.uint(COLS * ROWS - 1));
    const kind = r.byte();
    if (kind >= COLOSSUS) throw Error("Invalid turret strike");
    return { type: "turretStrike", ...target, tx: from.x, ty: from.y, kind } as Effect;
  }
  if (flags === CHIP || flags === SHATTER) {
    const id = r.uint(COLS * ROWS - 1), p = propAt[id];
    if (!p?.hp || p.id !== id || (flags === SHATTER && p.type !== "crates")) throw Error("Invalid prop effect");
    return { type: flags === CHIP ? "chip" : "shatter", x: p.cx, y: p.cy } as Effect;
  }
  if (flags === CHARGE) {
    const n = r.uint(2 * COLS * ROWS - 1),
      i = n >> 1;
    if (!validLanding(i - COLS - 1)) throw Error("Invalid giant hit");
    return { type: n & 1 ? "crash" : "windup", x: (i % COLS) * S, y: Math.floor(i / COLS) * S } as Effect;
  }
  if (flags === SLAM) return { type: "slam", ...tileCenter(r.uint(COLS * ROWS - 1)) } as Effect;
  const type = names[flags >> 4],
    code = flags & 15;
  if (type === "fire" || type === "hit" || type === "kill") {
    if (code !== EXTENDED) {
      if (type === "fire") {
        const source = r.uint(4 * 0xffffffff + 3),
          who = Math.floor(source / 4),
          a = r.byte(),
          b = r.byte(),
          c = r.byte(),
          d = r.byte(),
          hi = r.byte();
        const x = a + ((hi & 3) << 8) + ((source & 1) << 10),
          y = b + ((hi & 12) << 6) + ((source & 2) << 9);
        const e: Effect = {
          type,
          x,
          y,
          tx: x + c + ((hi & 48) << 4) - 512,
          ty: y + d + ((hi & 192) << 2) - 512,
          gun: guns[code % guns.length],
        };
        if (code >= guns.length) e.pellet = true;
        if (who) e.who = who;
        return e;
      }
      const who = r.uint(0xffffffff),
        kind = code & 7;
      if (kind >= 7 || !variants[kind]) throw Error("Invalid hit");
      const e: Effect = { type, ...tileCenter(r.uint(COLS * ROWS - 1)), kind };
      if (who) e.who = who;
      if (code & 8) e.burst = { who, tx: r.int(), ty: r.int() };
      return e;
    }
    flags = r.byte();
    if (names[flags >> 4] !== type) throw Error("Invalid effect extension");
  }
  const x = r.int(),
    y = r.int(),
    who = r.uint(0xffffffff);
  const event: Effect = { type, x, y };
  if (who) event.who = who;
  if (flags & 1) {
    event.tx = r.int();
    event.ty = r.int();
  }
  if (type === "fire") {
    const gun = r.byte();
    if (!isSlot(gun) || (isStructure(gun) && gun !== TURRET) || gun === GRENADE) throw Error("Invalid effect");
    event.gun = gun;
  }
  if (type === "kill" || type === "hit") {
    event.kind = r.byte();
    if (!variants[event.kind]) throw Error("Invalid effect");
  }
  if (type === "burst") event.radius = r.byte();
  if (flags & 2) event.msg = r.text(200);
  if (flags & 4) {
    if (type === "pickup" || type === "ouch" || type === "down") {
      const code = r.byte();
      if (code >= armorCues.length || (code < 2) !== (type === "pickup")) throw Error("Invalid armor cue");
      event.armor = armorCues[code];
    } else event.burst = { who, tx: r.int(), ty: r.int() };
  }
  if (flags & 8) {
    if (type === "ouch" || type === "down") event.kind = event.tx === undefined ? COLOSSUS : LASHER;
    else event.pellet = true;
  }
  return event;
}
export function packStage(w: Writer, s: Stage) {
  w.uint(s.tick).uint(s.patches.length);
  for (const p of s.patches) w.uint(p.page + (p.full ? PAGES : 0)).bytes(p.data);
  w.uint(s.events.length);
  for (const e of s.events) writeEvent(w, e);
}
export function readStage(r: Reader): Stage {
  const tick = r.uint(0xffffffff);
  const changes = r.uint(PAGES),
    patches: Patch[] = [],
    events: Effect[] = [];
  for (let i = 0; i < changes; i++) {
    const tag = r.uint(2 * PAGES - 1);
    patches.push({ page: tag % PAGES, full: tag >= PAGES, data: r.bytes() });
  }
  const n = r.uint(10000);
  for (let i = 0; i < n; i++) events.push(readEvent(r));
  return { tick, patches, events };
}
