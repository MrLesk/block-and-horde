import { Game, checksum, resumeCheckpoint, type World } from "./game.ts";
import { type StepDecoder } from "./wire.ts";

import { HISTORY_STEPS as MAX_STEPS } from "./session.ts"; // 400 ms at 30 Hz
type Arrival = [afterTick: number, id: number];
export type Checkpoint = { tick: number; hash: number; recent?: string[]; arrivals?: Arrival[] };
const MAX_BYTES = 36 * 1024;
const MAX_ARRIVALS = 128;

// Keep the already encoded inputs for peers that need to catch up.
// Each incoming WebRTC buffer stays immutable after delivery. The receiver
// clears this history at each departure, pause or snapshot boundary.
export class RecentSteps {
  private steps: Uint8Array[] = [];
  private joins: Arrival[] = [];
  private total = 0;
  // Joins affect the budget for the wave, even if the player has not yet
  // registered for the election. Keep the order seen by this browser.
  joined(tick: number, id: number) {
    if (this.last !== tick) {
      this.clear();
      this.last = tick;
    }
    if (this.joins.length >= MAX_ARRIVALS) this.joins.shift();
    this.joins.push([tick, id]);
  }
  arrivals(tick: number) {
    const relevant = this.joins.filter(([at]) => at >= tick - MAX_STEPS && at <= tick);
    return relevant.length ? relevant : undefined;
  }
  private last = 0;
  clear() {
    this.steps.length = this.joins.length = 0;
    this.total = this.last = 0;
  }
  remember(tick: number, bytes: Uint8Array) {
    if (tick !== this.last + 1) this.clear();
    this.last = tick;
    this.steps.push(bytes);
    this.total += bytes.length;
    while (this.steps.length > MAX_STEPS || this.total > MAX_BYTES) this.total -= this.steps.shift()!.length;
  }
  encode(tick: number) {
    if (tick !== this.last || !this.steps.length) return;
    return this.steps.map((bytes) => btoa(String.fromCharCode(...bytes)));
  }
}

// Some survivors have received a few more steps than the replacement.
// Restore a local copy from before that point and replay the replacement's
// normal log. Only accept the result if its full checkpoint hash agrees.
// Two staggered saves cover up to MAX_STEPS of lead without cloning a
// world on every step. World entities have only scalar fields.
type Save = { world: World; decoder: StepDecoder };
export class Rewind {
  private last?: Save;
  private older?: Save;
  clear() {
    this.older = this.last = undefined;
  }
  remember(w: World, decoder: StepDecoder, own: number) {
    if (w.players.length < 3 || (this.last && (w.tick + own) % MAX_STEPS)) return;
    this.older = this.last;
    this.last = {
      decoder: decoder.copy(),
      world: {
        ...w,
        players: w.players.map((p) => ({ ...p })),
        zombies: w.zombies.map((z) => ({ ...z })),
        walls: w.walls.map((wall) => ({ ...wall })),
        grenades: w.grenades.map((g) => ({ ...g })),
        rockets: w.rockets.map((r) => ({ ...r })),
        crates: w.crates.map((b) => ({ ...b })),
      },
    };
  }
  restore(previous: World, roster: number[], checkpoint: Checkpoint, own: number) {
    const lead = previous.tick - checkpoint.tick;
    if (!(lead > 0 && lead <= MAX_STEPS)) return;
    for (const save of [this.last, this.older]) {
      if (save && save.world.tick <= checkpoint.tick)
        return catchUp(save.world, roster, checkpoint, save.decoder, own);
    }
  }
}

// Decode only the missing suffix against the previous leader's baseline.
// Simulate in isolation with no UI or effects. The normal full snapshot
// remains the recovery path if the log, roster or resulting state differs.
export function catchUp(
  previous: World | undefined,
  roster: number[],
  checkpoint: Checkpoint,
  decoder: StepDecoder | undefined,
  own: number,
) {
  if (!previous) return;
  const missing = checkpoint.tick - previous.tick;
  const { recent = [], arrivals = [] } = checkpoint;
  if (!missing) {
    const current = resumeCheckpoint(previous, roster, checkpoint);
    if (current || !Array.isArray(arrivals) || !arrivals.length) return current;
  }
  if (
    (missing > 0 && !decoder) ||
    !Number.isInteger(missing) ||
    missing < 0 ||
    !Array.isArray(arrivals) ||
    arrivals.length > MAX_ARRIVALS ||
    arrivals.some(
      (pair, i) =>
        !Array.isArray(pair) ||
        pair.length !== 2 ||
        !Number.isSafeInteger(pair[0]) ||
        pair[0] < 0 ||
        pair[0] > checkpoint.tick ||
        (i > 0 && pair[0] < arrivals[i - 1][0]) ||
        !Number.isInteger(pair[1]) ||
        pair[1] < 1 ||
        pair[1] > 0xffffffff,
    ) ||
    !Array.isArray(recent) ||
    missing > recent.length ||
    recent.length > MAX_STEPS
  )
    return;
  if (
    recent.some((s) => typeof s !== "string") ||
    recent.reduce((size, s) => size + s.length, 0) > (MAX_BYTES * 4) / 3 + MAX_STEPS * 4
  )
    return;
  const game = new Game([], 0, structuredClone(previous));
  const known = new Set(previous.players.map((p) => p.id));
  let next = 0;
  for (let i = recent.length - missing; i <= recent.length; i++) {
    while (next < arrivals.length && arrivals[next][0] <= game.w.tick) {
      const [at, id] = arrivals[next++];
      if (at !== game.w.tick || known.has(id)) continue;
      if (!game.addPlayer(id)) return;
      known.add(id);
    }
    if (i === recent.length) break;
    let bytes;
    try {
      bytes = Uint8Array.from(atob(recent[i]), (c) => c.charCodeAt(0));
    } catch {
      return;
    }
    const step = decoder!.decode(bytes, own);
    if (!step || step.seq !== game.w.tick + 1) return;
    game.step(step.inputs, step.skip, step.moves);
    if (step.hash !== undefined && step.hash !== checksum(game.w)) return;
  }
  return resumeCheckpoint(game.w, roster, checkpoint);
}
