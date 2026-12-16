import { gore, type Effect } from "./game.ts";

// The simulation has already applied every hit and reward. Sample only
// the debris and Bloater clouds, before they can delay the next position
// update on an ordered connection. Spread them across the entire chain.
export function combatEffects(events: Effect[]) {
  if (events.length <= 12) return events;
  let debris = 0,
    clouds = 0;
  for (const e of events) {
    if (e.burst) debris++;
    else if (e.type === "burst" && e.radius === gore.radius) clouds++;
  }
  if (debris <= 32 && clouds <= 12) return events;
  let d = 0,
    c = 0;
  return events.filter((e) => {
    if (e.burst) {
      if (d++ % Math.ceil(debris / 32)) return false;
    } else if (e.type === "burst" && e.radius === gore.radius) {
      if (c++ % Math.ceil(clouds / 12)) return false;
    }
    return true;
  });
}
