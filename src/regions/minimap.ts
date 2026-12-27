import { COLS, ROWS, HZ } from "../game.ts";
import type { Reader, Writer } from "./codec.ts";
import { type Pages, kind, identity, PLAYER, WALL, ZOMBIE } from "./scene.ts";
import { pixelTile } from "./state.ts";
import type { Rect } from "./layout.ts";

// These are occupied tiles, never actors. Only the normal camera supplies
// poses, inventory, collision and targeting. Faraway hordes share one dot
// per four-by-four block to bound the cost even at the 1,400 zombie cap.
export const MAP_INTERVAL = HZ / 2;
export const BLOCK = 4;
export const ACROSS = COLS / BLOCK;
const layers = ["zombies", "walls", "allies", "down"] as const;
export type MapTiles = Record<(typeof layers)[number], Set<number>>;
const empty = (): MapTiles => ({
  zombies: new Set(),
  walls: new Set(),
  allies: new Set(),
  down: new Set(),
});

export function mapTiles(pages: Pages) {
  const tiles = empty();
  for (const rows of pages.values())
    for (const [k, a] of rows) {
      switch (kind(k)) {
        case PLAYER:
          (a[5] ? tiles.allies : tiles.down).add(pixelTile(a[0], a[1]));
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
export function writeMap(out: Writer, next: MapTiles, prior?: MapTiles) {
  let changed = false;
  for (const layer of layers) {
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
  return changed;
}

export function readMap(r: Reader, prior?: MapTiles, area?: Rect) {
  const next = prior ? { ...prior } : empty();
  for (const layer of layers) {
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
      if (area) {
        const x = (i % width) * step,
          y = Math.floor(i / width) * step;
        if (x + step <= area.left || y + step <= area.top || x >= area.right || y >= area.bottom)
          throw Error("Minimap cell outside area");
      }
      if (!cells.delete(i)) cells.add(i);
    }
  }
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
      for (const part of this.parts.values())
        for (const layer of layers) for (const i of part[layer]) merged[layer].add(i);
      this.merged = merged;
    }
    return this.merged;
  }
}
