import { CELL_COUNT, cellAddress } from "./area-address.ts";
import { grid, type World } from "./game.ts";
import { MAX_PLAYERS } from "./session.ts";

export const BORDER = 0xb6;
const EXIT = 0x8000,
  HEADER = 9,
  ENTRY = 6;
type Position = { cell: number; seen: number };
type Send = (id: number, bytes: Uint8Array<ArrayBuffer>) => boolean;

// Membership is advisory. A newly assigned owner starts from its own world.
// Only physical crossings, admissions and departures can emit a notice.
// There is no broadcast, rotating recipient or idle timer.
export class Borders {
  private tracked = new Map<number, Position>();
  private ready = false;
  private latest = 0;
  readonly stats = { crossings: 0, arrivals: 0, departures: 0, packets: 0, bytes: 0, received: 0 };
  clear() {
    this.tracked.clear();
    this.ready = false;
    this.latest = 0;
    for (const key of Object.keys(this.stats) as (keyof typeof this.stats)[]) this.stats[key] = 0;
  }
  track(world: World, hub: number, version: number, owner: (cell: number) => number, send: Send) {
    const tick = world.tick + 1;
    let changes: Map<number, number[]> | undefined;
    const record = (id: number, to: number, cell: number) => {
      if (!to || to === hub) return;
      changes ??= new Map();
      let list = changes.get(to);
      if (!list) changes.set(to, (list = []));
      list.push(id, cell);
    };
    for (const p of world.players) {
      const cell = cellAddress(grid(p.x), grid(p.y));
      const prev = this.tracked.get(p.id);
      if (!prev) {
        if (this.ready) {
          this.stats.arrivals++;
          record(p.id, owner(cell), cell);
        }
        this.tracked.set(p.id, { cell, seen: tick });
        continue;
      }
      prev.seen = tick;
      if (prev.cell === cell) continue;
      // Evaluate BOTH positions on the same map. Reassignment alone is silent.
      const a = owner(prev.cell),
        b = owner(cell);
      if (a !== b) {
        this.stats.crossings++;
        record(p.id, a, prev.cell | EXIT);
        record(p.id, b, cell);
      }
      prev.cell = cell;
    }
    if (this.tracked.size > world.players.length)
      for (const [id, p] of this.tracked) {
        if (p.seen === tick) continue;
        this.tracked.delete(id);
        this.stats.departures++;
        record(id, owner(p.cell), p.cell | EXIT);
      }
    this.ready = true;
    if (!changes) return;
    for (const [to, entries] of changes) {
      const bytes = new Uint8Array(HEADER + (ENTRY * entries.length) / 2);
      const view = new DataView(bytes.buffer);
      bytes[0] = BORDER;
      view.setUint32(1, version, true);
      view.setUint32(5, tick, true);
      for (let j = 0, k = HEADER; j < entries.length; j += 2, k += ENTRY) {
        view.setUint32(k, entries[j], true);
        view.setUint16(k + 4, entries[j + 1], true);
      }
      if (send(to, bytes)) {
        this.stats.bytes += bytes.length;
        this.stats.packets++;
      }
    }
  }
  // The receiving owner only counts events for its own subscription.
  // Never apply a network notice to a player's position or inventory.
  receive(data: Uint8Array, version: number, owns: (cell: number) => boolean) {
    if (
      data[0] !== BORDER ||
      data.length <= HEADER ||
      (data.length - HEADER) % ENTRY ||
      data.length > HEADER + MAX_PLAYERS * 2 * ENTRY
    )
      return false;
    const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const tick = v.getUint32(5, true);
    if (v.getUint32(1, true) !== version || tick <= this.latest) return false;
    for (let i = HEADER; i < data.length; i += ENTRY) {
      const cell = v.getUint16(i + 4, true) & ~EXIT;
      if (!v.getUint32(i, true) || cell >= CELL_COUNT || !owns(cell)) return false;
    }
    this.latest = tick;
    this.stats.received += (data.length - HEADER) / ENTRY;
    return true;
  }
}
