import { HZ } from "../game.ts";
import type { Load } from "../placement.ts";

// Stay on the current clock through the overlap. Otherwise a single
// player repeatedly reconnecting at the boundary can freeze the match.
export const OWNER_LIMIT = 20;
const RETURN_AT = 16;
const EARLY_AT = 8;
const EARLY_RETURN_AT = 5;

export class AreaPolicy {
  // Explicit small-area trials use the same placement and safety checks.
  force = false;
  early = false;
  private strikes = 0;
  private previous?: { at: number; tick: number };
  get startAt() {
    return this.force ? EARLY_AT : OWNER_LIMIT + 1;
  }
  keepAreas(players: number) {
    return players > (this.early ? EARLY_RETURN_AT : RETURN_AT);
  }
  reset() {
    this.previous = undefined;
    this.strikes = 0;
    this.early = false;
  }
  // The host produces one load report a second while the game is running.
  // Ignore a pause, repeated sample or game restart. Don't react to one
  // expensive frame, or to the queue of a single slow guest.
  wantsAreas(
    players: number,
    sample: Pick<Load, "tick" | "stepMs" | "hidden">,
    now: number,
    congested: number,
  ) {
    if (players >= this.startAt) return true;
    if (players < EARLY_AT) {
      this.reset();
      return false;
    }
    const last = this.previous;
    if (last && last.tick === sample.tick && now >= last.at && now - last.at < 3500) return this.strikes >= 3;
    this.previous = { at: now, tick: sample.tick };
    const delta = last ? now - last.at : 0;
    const valid = last && delta > 0 && delta < 3500 && sample.tick > last.tick;
    if (!valid) this.strikes = 0;
    const stalled = valid && delta >= 850 && (sample.tick - last.tick) * 1000 < 0.7 * HZ * delta;
    const overloaded = sample.hidden || sample.stepMs >= 16 || stalled || congested >= 2;
    this.strikes = overloaded ? this.strikes + 1 : 0;
    return this.strikes >= 3;
  }
}
