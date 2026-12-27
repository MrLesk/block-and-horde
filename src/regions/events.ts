import { validStride, validLanding } from "../charge.ts";
import { LASHER, COLOSSUS } from "../infected.ts";
import { propAt, removable } from "../props.ts";
import { WOOD_DROP, GORE, BAZOOKA, BLAST_WALL, COLS, GRENADE, isLob, H, ROWS, W, hitLimit, isSlot, isStructure } from "../game.ts";
import { decodeInput, encodeInput, type Sample } from "../wire.ts";
import { MAX_PLAYERS } from "../session.ts";
import { Reader, Writer } from "./codec.ts";
import { MAX_REGIONS } from "./layout.ts";
import { PLAYER_FIELDS, PLAYER, ZOMBIE, player, zombie, valid, playerRow, zombieRow } from "./scene.ts";
import { MAX_HINT, type Action, type Gift, type Letter, type Project } from "./state.ts";

// Use the same lossless format for an in-flight action on the wire and
// in both replicas. A shot keeps its exact direction across every border.
// Actor timers are remaining durations relative to the receiving clock.
const kinds = [
  "arrive",
  "zombie",
  "ray",
  "propHit",
  "opened",
  "free",
  "impact",
  "award",
  "count",
  "rocket",
  "blast",
  "spawn",
  "offer",
  "drop",
  "spent",
  "claim",
  "construct",
  "pack",
  "edge",
  "strike",
  "budget",
  "rehome",
  "drain",
  "ready",
  "check",
  "checked",
  "end",
  "crash",
  "flame",
  "turret",
] as const satisfies readonly Action["k"][];
const maxCell = COLS * ROWS - 1;
function writeProject(b: Writer, p: Project) {
  b.uint(p.x).uint(p.y).uint(p.who).byte(p.kind);
}
function readProject(r: Reader): Project {
  const x = r.uint(COLS - 1),
    y = r.uint(ROWS - 1),
    who = r.uint(0xffffffff),
    kind = r.byte();
  if (!isSlot(kind) || !isStructure(kind)) throw Error("Invalid structure");
  return { x, y, who, kind };
}
function writeGift(b: Writer, g: Gift) {
  switch (g.k) {
    case "placed":
      b.byte(7);
      break;
    case "refund":
      b.byte(6).byte(g.kind);
      break;
    case "credit":
      b.byte(0).uint(g.n);
      break;
    case "pickup":
      b.byte(1).uint(g.x).uint(g.y);
      break;
    case "bite":
      b.byte(g.kind === LASHER ? 4 : g.kind === COLOSSUS ? 5 : 2)
        .uint(g.x)
        .uint(g.y)
        .uint(g.damage);
      break;
    case "error":
      b.byte(3).text(g.msg);
      break;
  }
}
function readGift(r: Reader): Gift {
  const tag = r.byte();
  switch (tag) {
    case 0:
      return { k: "credit", n: r.uint() };
    case 1:
      return { k: "pickup", x: r.uint(W - 1), y: r.uint(H - 1) };
    case 2:
      return { k: "bite", x: r.uint(W - 1), y: r.uint(H - 1), damage: r.uint() };
    case 4:
    case 5:
      return {
        k: "bite",
        x: r.uint(W - 1),
        y: r.uint(H - 1),
        damage: r.uint(),
        kind: tag === 4 ? LASHER : COLOSSUS,
      };
    case 7:
      return { k: "placed" };
    case 6: {
      const kind = r.byte();
      if (!isSlot(kind) || !isStructure(kind)) throw Error("Invalid defense refund");
      return { k: "refund", kind };
    }
    case 3:
      return { k: "error", msg: r.text(200) };
    default:
      throw Error("Invalid award");
  }
}

function writeAction(b: Writer, op: Action) {
  b.byte(kinds.indexOf(op.k));
  switch (op.k) {
    case "arrive": {
      b.uint(op.p.id * 2 + Number(!!op.p.knockback));
      for (const value of playerRow(op.p, 0, op.sample, op.generation)) b.int(value);
      b.uint((op.back ?? -1) + 1)
        .uint(op.held)
        .uint(op.wave)
        .byte(+op.rest);
      break;
    }
    case "zombie": {
      b.uint(op.z.id);
      for (const value of zombieRow(op.z, 0)) b.int(value);
      if (op.z.kind === COLOSSUS && !op.z.charge) b.int(0);
      b.uint((op.back ?? -1) + 1)
        .int(op.age)
        .uint(op.stamps?.length ?? 0);
      if (op.stamps) for (const stamp of op.stamps) b.uint(stamp);
      break;
    }
    case "propHit":
      b.uint(op.id).byte(op.gun).uint(op.who);
      break;
    case "opened":
      b.uint(op.id);
      break;
    case "ray": {
      const a = op.ray;
      b.uint(a.who)
        .byte(a.gun)
        .uint(a.x)
        .uint(a.y)
        .float(a.ux)
        .float(a.uy)
        .float(a.start)
        .float(a.end)
        .byte(a.left)
        .byte(a.skip.length);
      for (const id of a.skip) b.uint(id);
      break;
    }
    case "free":
      b.uint(op.cell).int(op.actor);
      break;
    case "turret":
    case "impact":
      b.uint(op.z).uint(op.x).uint(op.y).uint(op.who);
      if (op.k === "impact") b.byte(op.gun).float(op.ux).float(op.uy);
      break;
    case "flame": {
      const { who, x, y, ux, uy, friendlyFire } = op.flame;
      b.uint(who).uint(x).uint(y).float(ux).float(uy).byte(+friendlyFire);
      break;
    }
    case "award":
      b.uint(op.who);
      writeGift(b, op.gift);
      break;
    case "count": {
      const a = op.report;
      b.uint(a.kills).uint(a.down).uint(a.users).int(a.focus).uint(a.busy).uint(a.space);
      break;
    }
    case "rocket": {
      const a = op.r;
      b.uint(a.who).uint(a.x).uint(a.y).int(a.tx).int(a.ty).int(a.end).int(a.start).uint(op.tick);
      break;
    }
    case "blast":
      b.uint(op.token)
        .uint(op.hit.who)
        .int(op.hit.tx)
        .int(op.hit.ty)
        .byte(2 * op.kind + Number(op.friendlyFire));
      break;
    case "spawn":
      b.uint(op.who).byte(op.left);
      break;
    case "offer":
      b.uint(op.cell).byte(+op.lucky).byte(op.tier);
      break;
    case "drop":
      b.uint(op.cell).byte(op.tier);
      break;
    case "spent":
      b.uint(op.cell);
      break;
    case "claim":
      b.uint(op.who).uint(op.x).uint(op.y).uint(op.cell).uint(op.expires);
      break;
    case "construct":
      b.uint(op.who)
        .uint(op.x)
        .uint(op.y)
        .byte(op.reserved)
        .byte(Number((op.c as Sample).sample !== undefined))
        .raw(encodeInput(op.c));
      break;
    case "pack":
      break;
    case "edge":
      b.uint(op.tile).byte(+!!op.wall);
      if (op.wall) {
        writeProject(b, op.wall);
        b.int(op.wall.hp).uint(op.wall.pressure).uint(op.wall.fuse);
      }
      break;
    case "crash":
      b.uint(op.at).uint(op.by).int(op.stride);
      break;
    case "strike":
      b.uint(op.tile).uint(op.force);
      break;
    case "budget":
      b.uint(op.wave).uint(op.peak).uint(op.next).uint(op.count).uint(op.ordinal).byte(+op.fresh);
      break;
    case "rehome":
      b.uint(op.next).uint(op.count).uint(op.ordinal).uint(op.wave).uint(op.hops).uint(op.slots);
      break;
    case "drain":
    case "ready":
      b.uint(op.revision);
      break;
    case "check":
      b.uint(op.check).uint(op.count);
      break;
    case "checked":
      b.uint(op.check).byte(+op.down);
      break;
    case "end":
      break;
    default:
      op satisfies never;
  }
}

function gun(r: Reader) {
  const n = r.byte();
  if (!isSlot(n) || isStructure(n) || n === GRENADE) throw Error("Invalid weapon index");
  return n;
}
function axis(r: Reader) {
  const v = r.float();
  if (Math.abs(v) > 1.000001) throw Error("Invalid direction");
  return v;
}
function readAction(r: Reader): Action {
  const k = kinds[r.byte()];
  switch (k) {
    case "arrive": {
      const tag = r.uint(0x1ffffffff),
        id = Math.floor(tag / 2),
        row = Array.from({ length: PLAYER_FIELDS + (tag & 1) }, () => r.int());
      valid(id * 8 + PLAYER, row);
      const back = r.uint(W * H) - 1;
      return {
        k,
        p: player(id, row, 0),
        ...(row[3] >= 0 ? { sample: row[3] } : {}),
        ...(back < 0 ? {} : { back }),
        held: r.uint(maxCell),
        generation: row[18],
        wave: r.uint(),
        rest: !!r.uint(1),
      };
    }
    case "zombie": {
      const id = r.uint(),
        row = Array.from({ length: 7 }, () => r.int());
      if (row[6] === COLOSSUS) {
        const charge = r.int();
        if (charge) row.push(charge);
      }
      valid(id * 8 + ZOMBIE, row);
      const back = r.uint(maxCell + 1) - 1,
        age = r.int(),
        n = r.uint(16);
      return {
        k,
        z: zombie(id, row, 0),
        ...(back < 0 ? {} : { back }),
        age,
        ...(n ? { stamps: Array.from({ length: n }, () => r.uint()) } : {}),
      };
    }
    case "propHit":
    case "opened": {
      const id = r.uint(maxCell), p = propAt[id];
      if (!p?.hp || p.id !== id || (k === "opened" && !removable(p))) throw Error("Invalid prop");
      return k === "opened" ? { k, id } : { k, id, gun: gun(r), who: r.uint(0xffffffff) };
    }
    case "ray": {
      const who = r.uint(0xffffffff),
        weapon = gun(r),
        limit = hitLimit(weapon);
      const ray = {
        who,
        gun: weapon,
        x: r.uint(W - 1),
        y: r.uint(H - 1),
        ux: axis(r),
        uy: axis(r),
        start: r.float(),
        end: r.float(),
        left: r.uint(limit),
        skip: [] as number[],
      };
      if (!ray.left || ray.start < 0 || ray.end > W + H || ray.start > ray.end) throw Error("Invalid trace");
      const count = r.uint(limit - ray.left);
      for (let i = 0; i < count; i++) ray.skip.push(r.uint());
      return { k, ray };
    }
    case "free":
      return { k, cell: r.uint(maxCell), actor: r.int() };
    case "turret":
    case "impact": {
      const hit = { z: r.uint(), x: r.uint(COLS - 1), y: r.uint(ROWS - 1), who: r.uint(0xffffffff) };
      return k === "turret" ? { k, ...hit } : { k, ...hit, gun: gun(r), ux: axis(r), uy: axis(r) };
    }
    case "flame": {
      const who = r.uint(0xffffffff),
        x = r.uint(W - 1),
        y = r.uint(H - 1),
        ux = axis(r),
        uy = axis(r),
        friendlyFire = !!r.uint(1);
      if (Math.abs(ux * ux + uy * uy - 1) > 1e-6) throw Error("Invalid flame direction");
      return { k, flame: { who, x, y, ux, uy, friendlyFire } };
    }
    case "award":
      return { k, who: r.uint(0xffffffff), gift: readGift(r) };
    case "count":
      return {
        k,
        report: {
          kills: r.uint(),
          down: r.uint(MAX_PLAYERS),
          users: r.uint(MAX_PLAYERS),
          focus: r.int(),
          busy: r.uint(),
          space: r.uint(MAX_HINT),
        },
      };
    case "rocket":
      return {
        k,
        r: {
          who: r.uint(0xffffffff),
          x: r.uint(W - 1),
          y: r.uint(H - 1),
          tx: r.int(),
          ty: r.int(),
          end: r.int(),
          start: r.int(),
        },
        tick: r.uint(),
      };
    case "blast": {
      const token = r.uint(),
        hit = { who: r.uint(0xffffffff), tx: r.int(), ty: r.int() },
        tag = r.byte(),
        kind = tag >> 1;
      if (kind !== BAZOOKA && kind !== BLAST_WALL && !isLob(kind) && kind !== GORE)
        throw Error("Invalid blast");
      return { k, token, hit, kind, friendlyFire: !!(tag & 1) };
    }
    case "spawn":
      return { k, who: r.uint(0xffffffff), left: r.uint(MAX_REGIONS) };
    case "offer":
      return { k, cell: r.uint(maxCell), lucky: !!r.uint(1), tier: r.uint(WOOD_DROP) };
    case "drop":
      return { k, cell: r.uint(maxCell), tier: r.uint(WOOD_DROP) };
    case "spent":
      return { k, cell: r.uint(maxCell) };
    case "claim":
      return {
        k,
        who: r.uint(0xffffffff),
        x: r.uint(W - 1),
        y: r.uint(H - 1),
        cell: r.uint(maxCell),
        expires: r.uint(),
      };
    case "construct": {
      const who = r.uint(0xffffffff),
        x = r.uint(W - 1),
        y = r.uint(H - 1),
        reserved = r.byte(),
        has = r.uint(1),
        c = decodeInput(r.raw(8));
      if (!c || !(c.action === 1 || c.action === 2)) throw Error("Invalid construction request");
      if (!has) delete c.sample;
      if (reserved !== 0 && (c.action === 2 || !isSlot(reserved) || !isStructure(reserved)))
        throw Error("Invalid defense reservation");
      return { k, who, x, y, reserved, c };
    }
    case "pack":
      return { k };
    case "edge": {
      const tile = r.uint(maxCell);
      if (!r.uint(1)) return { k, tile };
      const wall = { ...readProject(r), hp: r.int(), pressure: r.uint(), fuse: r.uint() };
      if (wall.x + wall.y * COLS !== tile) throw Error("Incorrect wall location");
      return { k, tile, wall };
    }
    case "crash": {
      const at = r.uint(maxCell);
      const by = r.uint(0xffffffff),
        stride = r.int();
      if (!validLanding(at) || !by || (stride && !validStride(stride))) throw Error("Invalid landing");
      return { k, at, by, stride };
    }
    case "strike":
      return { k, tile: r.uint(maxCell), force: r.uint() };
    case "budget":
      return {
        k,
        wave: r.uint(),
        peak: r.uint(MAX_PLAYERS),
        next: r.uint(),
        count: r.uint(),
        ordinal: r.uint(),
        fresh: !!r.uint(1),
      };
    case "rehome":
      return {
        k,
        next: r.uint(),
        count: r.uint(),
        ordinal: r.uint(),
        wave: r.uint(),
        hops: r.uint(),
        slots: r.uint(),
      };
    case "drain":
    case "ready":
      return { k, revision: r.uint() };
    case "check":
      return { k, check: r.uint(), count: r.uint(MAX_PLAYERS) };
    case "checked":
      return { k, check: r.uint(), down: !!r.uint(1) };
    case "end":
      return { k };
    default:
      throw Error("Unknown area operation");
  }
}

// A directed batch has an implicit source, destination and sequence
// after its first entry. A standby can have many senders and stores the
// addresses explicitly. Both use the same validated action decoder.
export function writeLetters(b: Writer, letters: Letter[], direct = false) {
  b.uint(letters.length);
  if (direct && letters.length) b.uint(letters[0].seq);
  for (const e of letters) {
    if (!direct) b.byte(e.from).byte(e.to).uint(e.seq);
    b.uint(e.phase);
    writeAction(b, e.op);
  }
}
export function readLetters(r: Reader, from?: number, to?: number) {
  const count = r.uint(10000),
    first = from !== undefined && count ? r.uint() : 0;
  const out: Letter[] = [];
  for (let i = 0; i < count; i++) {
    const a = from ?? r.uint(MAX_REGIONS - 1),
      b = to ?? r.uint(MAX_REGIONS - 1);
    const seq = from === undefined ? r.uint() : first + i;
    if (a === b || !seq || !Number.isSafeInteger(seq)) throw Error("Invalid area route");
    out.push({ from: a, to: b, seq, phase: r.uint(), op: readAction(r) });
  }
  return out;
}
