import { COLS, ROWS, HZ, TURRET, type Effect } from "../game.ts";
import { MAX_PLAYERS } from "../session.ts";
import { propAt } from "../props.ts";
import type { Reader, Writer } from "./codec.ts";
import { type Pages, kind, identity, PLAYER, WALL, ZOMBIE, PROP } from "./scene.ts";
import { healthOf } from "./appearance.ts";
import { pixelTile } from "./state.ts";
import { contains, type Rect } from "./layout.ts";

// Map data is for display. Only the normal camera supplies poses,
// inventory, collision and targeting. Faraway hordes share one dot
// per four-by-four block to bound the cost even at the 1,400 zombie cap.
export const MAP_INTERVAL = HZ / 2;
export const BLOCK = 4;
export const ACROSS = COLS / BLOCK;
const field = ["zombies", "walls", "destroyed"] as const;
const layers = [...field, "allies", "down"] as const;
const activities = [
  "Ready",
  "Moving",
  "Firing",
  "Building",
  "Repairing",
  "Removing",
  "Throwing",
  "Down",
  "Reviving",
] as const;
export type Activity = (typeof activities)[number];
export type Teammate = { tile: number; health: number; activity: Activity };
type Team = Map<number, Teammate>;
export type MapTiles = Record<(typeof layers)[number], Set<number>> & { team: Team };
const empty = (): MapTiles => ({
  zombies: new Set(),
  walls: new Set(),
  destroyed: new Set(),
  allies: new Set(),
  down: new Set(),
  team: new Map(),
});

// A quick shot or repair can begin and end between two map samples.
const actions: Partial<Record<Effect["type"], Activity>> = {
  fire: "Firing",
  place: "Building",
  repair: "Repairing",
  remove: "Removing",
  toss: "Throwing",
};
export function trackActions(recent: Map<number, Activity>, events: Effect[]) {
  for (const e of events) {
    if (e.gun === TURRET) continue;
    const activity = actions[e.type];
    if (activity && e.who) recent.set(e.who, activity);
  }
}

export function mapTiles(pages: Pages, recent?: Map<number, Activity>, prior?: MapTiles) {
  const tiles = empty();
  for (const rows of pages.values())
    for (const [k, a] of rows) {
      switch (kind(k)) {
        case PLAYER: {
          const id = identity(k),
            tile = pixelTile(a[0], a[1]),
            health = healthOf(a[5]);
          const last = prior?.team.get(id);
          const activity = !health
            ? a[15]
              ? "Reviving"
              : "Down"
            : (recent?.get(id) ?? (last && last.tile !== tile ? "Moving" : "Ready"));
          (health ? tiles.allies : tiles.down).add(tile);
          tiles.team.set(id, { tile, health, activity });
          break;
        }
        case PROP:
          if (a[0] === propAt[identity(k)]?.hp) tiles.destroyed.add(identity(k));
          break;
        case WALL:
          tiles.walls.add(identity(k));
          break;
        case ZOMBIE:
          tiles.zombies.add(Math.floor((a[0] % COLS) / BLOCK) + ACROSS * Math.floor(a[0] / (COLS * BLOCK)));
          break;
      }
    }
  return tiles;
}

// The reliable channel lets each layer send just the cells that switched
// on or off. A first view, or a layer with lots of motion, starts fresh.
export function writeMap(out: Writer, next: MapTiles, prior?: MapTiles, detailed = false) {
  let changed = false;
  for (const layer of detailed ? field : layers) {
    const cells = next[layer],
      before = prior?.[layer];
    let edits: number[] = [];
    if (before) {
      for (const i of before) if (!cells.has(i)) edits.push(i);
      for (const i of cells) if (!before.has(i)) edits.push(i);
    }
    const replace = !before || edits.length > cells.size;
    if (replace) edits = [...cells];
    if (replace || edits.length) changed = true;
    out.uint(edits.length * 2 + Number(replace));
    let last = 0;
    for (const i of edits.sort((a, b) => a - b)) {
      out.uint(i - last);
      last = i;
    }
  }
  // Area workers and expanded maps get player IDs and actions instead of
  // anonymous dots. Regular cameras still pay only for occupied tiles.
  if (detailed) {
    const ids: number[] = [];
    for (const [id, p] of next.team) {
      const old = prior?.team.get(id);
      if (!old || old.tile !== p.tile || old.health !== p.health || old.activity !== p.activity) ids.push(id);
    }
    if (prior) for (const id of prior.team.keys()) if (!next.team.has(id)) ids.push(id);
    if (ids.length) changed = true;
    out.uint(ids.length);
    for (const id of ids) {
      const p = next.team.get(id);
      out.uint(id).uint(p ? p.tile + 1 : 0);
      if (p) out.byte(p.health).byte(activities.indexOf(p.activity));
    }
  }
  return changed;
}

export function readMap(r: Reader, prior?: MapTiles, area?: Rect, detailed = false) {
  const next = prior ? { ...prior } : empty();
  for (const layer of detailed ? field : layers) {
    const step = layer === "zombies" ? BLOCK : 1;
    const width = COLS / step,
      count = width * (ROWS / step);
    const header = r.uint(count * 2 + 1);
    const replace = header & 1;
    if (!replace && !prior) throw Error("Missing minimap baseline");
    if (!header) continue;
    const cells = replace ? new Set<number>() : new Set(next[layer]);
    next[layer] = cells;
    let i = 0;
    for (let n = 0; n < header >> 1; n++) {
      const gap = r.uint(count - 1);
      i += gap;
      if (i >= count || (n && !gap)) throw Error("Invalid minimap cell");
      if (layer === "destroyed" && (propAt[i]?.id !== i || !propAt[i]?.hp)) throw Error("Invalid minimap prop");
      if (area) {
        const x = (i % width) * step,
          y = Math.floor(i / width) * step;
        if (x + step <= area.left || y + step <= area.top || x >= area.right || y >= area.bottom)
          throw Error("Minimap cell outside area");
      }
      if (!cells.delete(i)) cells.add(i);
    }
  }
  if (detailed) {
    next.team = new Map(prior?.team);
    const count = r.uint(2 * MAX_PLAYERS);
    for (let i = 0; i < count; i++) {
      const id = r.uint(0xffffffff),
        tile = r.uint(COLS * ROWS) - 1;
      if (!id) throw Error("Invalid minimap player");
      if (tile < 0) {
        next.team.delete(id);
        continue;
      }
      const health = r.uint(100),
        activity = activities[r.byte()];
      if (!activity || (area && !contains(area, tile % COLS, Math.floor(tile / COLS))))
        throw Error("Invalid minimap teammate");
      next.team.set(id, { tile, health, activity });
    }
    if (next.team.size > MAX_PLAYERS) throw Error("Overfull minimap");
    next.allies = new Set();
    next.down = new Set();
    for (const p of next.team.values()) (p.health ? next.allies : next.down).add(p.tile);
  } else if (next.team.size) next.team = new Map();
  return next;
}

// Area clocks are independent. Build one shared image for all cameras on
// this browser. Two areas can contribute to the same block along a border.
export class MapFeed {
  private parts = new Map<number, MapTiles>();
  private merged?: MapTiles;
  update(area: number, tiles: MapTiles) {
    this.parts.set(area, tiles);
    this.merged = undefined;
  }
  part(area: number) {
    return this.parts.get(area);
  }
  get current() {
    if (!this.merged) {
      if (this.parts.size <= 1) return this.parts.values().next().value;
      const merged = empty();
      for (const part of this.parts.values()) {
        for (const layer of layers) for (const i of part[layer]) merged[layer].add(i);
        for (const [id, p] of part.team) merged.team.set(id, p);
      }
      this.merged = merged;
    }
    return this.merged;
  }
}
