import { Directory, type Layout } from "./layout.ts";
import { Journal, Standby } from "./journal.ts";
import type { Copy } from "./state.ts";

// A stopped coordinator can be replaced with the same map boundaries.
// Keep all healthy primaries and the old player routes. The replacement can
// boot from a neighboring standby without a world copy on the room owner.
export function replaceWorkers(
  before: Directory,
  roster: number[],
  pool: number[],
  owner: number,
  sources: number[],
): Layout | undefined {
  const n = before.layout.regions.length;
  const live = new Set(roster);
  if (
    sources.length !== n ||
    sources.some((id) => !live.has(id)) ||
    roster.some((id) => !before.seats.has(id))
  )
    return;
  const usable = new Set(pool.filter((id) => id !== owner && live.has(id)));
  if (usable.size < n) return;
  const prior = before.layout.workers;
  const workers = Array.from({ length: Math.min(Math.max(4, n), usable.size) }, (_, i) => {
    const keep = prior[i];
    return usable.delete(keep) ? keep : 0;
  });
  const spare = [...usable];
  for (let i = 0; i < workers.length; i++) if (!workers[i]) workers[i] = spare.shift()!;
  const layout: Layout = { workers, regions: before.layout.regions, seats: [] };
  const loads = new Uint16Array(n);
  for (const id of roster) {
    let via = workers.indexOf(id);
    if (via < 0) {
      const old = before.seats.get(id)!;
      const giving = sources.indexOf(id);
      // A coordinator giving up its area may now be a regular player.
      // Its one gameplay connection goes to the replacement.
      via = giving >= 0 ? giving : old < n ? old : loads.indexOf(Math.min(...loads));
      loads[via]++;
    }
    layout.seats.push([id, via]);
  }
  return transferable(new Directory(layout), sources) ? layout : undefined;
}

export function transferable(d: Directory, sources: number[]) {
  const { regions, workers } = d.layout;
  return (
    Array.isArray(sources) &&
    sources.length === regions.length &&
    sources.every((id, i) => workers[i] === id || d.neighbors(workers[i]).includes(id))
  );
}

// Use the normal replica decoder and all of its consistency checks. This
// reserved tag is only accepted before opening the replacement clock.
export const TRANSFER = 255;
export function transferBytes(area: number, copy: Copy) {
  const journal = new Journal();
  const data = journal.record(copy, { ack: [], out: copy.m.out }, []);
  const bytes = new Uint8Array(data.length + 2);
  bytes[0] = TRANSFER;
  bytes[1] = area;
  bytes.set(data, 2);
  return bytes;
}
export function unpackTransfer(data: Uint8Array, merging = false) {
  const standby = new Standby();
  if (data[0] !== TRANSFER || standby.append(data.subarray(2)) !== 1) throw Error("Invalid area transfer");
  const part = standby.snapshot();
  if (!!part.m.ledger !== (data[1] === 0 && !merging)) throw Error("Wrong transfer address");
  return part;
}
