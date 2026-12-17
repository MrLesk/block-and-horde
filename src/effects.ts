import { gore, type Effect } from "./game.ts";

// The simulation has already applied every hit and reward. Sample only
// the debris and Bloater clouds, before they can delay the next position
// update on an ordered connection. Spread them across the entire chain.
export function combatEffects(events: Effect[]) {
  if (events.length < 2) return events;
  let breaches = 0,
    debris = 0,
    clouds = 0;
  for (const e of events) {
    if (e.type === "break" && e.burst) breaches++;
    else if (e.burst) debris++;
    else if (e.type === "burst" && e.radius === gore.radius) clouds++;
  }
  if (debris <= 32 && clouds <= 12 && breaches <= 1) return events;
  // Every broken tile changes the map. One warning per explosion is
  // enough for the camera, even if a rocket destroys a whole row.
  let lastBreach: Effect["burst"];
  let d = 0,
    c = 0;
  return events.filter((e) => {
    if (e.type === "break" && e.burst) {
      if (e.burst === lastBreach) return false;
      lastBreach = e.burst;
    } else if (e.burst) {
      if (d++ % Math.ceil(debris / 32)) return false;
    } else if (e.type === "burst" && e.radius === gore.radius) {
      if (c++ % Math.ceil(clouds / 12)) return false;
    }
    return true;
  });
}
