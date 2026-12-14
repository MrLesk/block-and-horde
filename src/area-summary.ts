import { AREA_COUNT, CELL_COUNT, LEAVES } from "./area-address.ts";
import type { PlacementObserver } from "./placement-observer.ts";

// Only requested by the room owner when they open the paused area map.
// The compact summary is numeric and contains no player or network details.
export function areaSummary(observer: PlacementObserver) {
  const s = observer.latest,
    current = observer.liveAreas;
  if (!s || !current) return;
  const cells =
    current.cells ??
    current.owners.flatMap((id, i) =>
      Array.from({ length: LEAVES }, (_, j) => (j < LEAVES / 2 ? id : (current.east?.[i] ?? id))),
    );
  const stats = observer.shards.report(),
    events = observer.routes.borders.stats;
  return {
    leader: s.leader,
    tick: current.tick,
    eligible: s.eligible,
    active: s.areas.map((g) => Number(!!g.fight)),
    cells,
    applied: stats.applied,
    missed: stats.expired,
    ignored: stats.rejected,
    crossings: events.crossings,
    bytes: events.bytes,
    byOwner: stats.byOwner.sort((a, b) => b[1] - a[1]).slice(0, 100),
  };
}
export type AreaSummary = NonNullable<ReturnType<typeof areaSummary>>;
export function validSummary(s: AreaSummary | undefined): s is AreaSummary {
  const valid = (n: number) => Number.isSafeInteger(n) && n >= 0;
  const list = (a: number[], length: number) => Array.isArray(a) && a.length === length && a.every(valid);
  return (
    !!s &&
    [s.leader, s.tick, s.eligible, s.applied, s.missed, s.ignored, s.crossings, s.bytes].every(valid) &&
    list(s.active, AREA_COUNT) &&
    list(s.cells, CELL_COUNT) &&
    Array.isArray(s.byOwner) &&
    s.byOwner.length <= 100 &&
    s.byOwner.every((row) => list(row, 2))
  );
}
