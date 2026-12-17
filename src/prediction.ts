import { HZ, type Command, type Effect, type Game, type Player } from "./game.ts";
import type { Sample } from "./wire.ts";

const HISTORY = Math.ceil(HZ / 2);
// Area routes include the time to save on another browser. Keep a little
// more history for those paths, without assuming that silence means lag.
const MAX_LEAD = Math.ceil(HZ * 0.8);
const confirmed = (sample: number, ack: number) => ((ack - sample) & 65535) < 32768;

// The shared world always remains on a confirmed tick. Render a private copy
// of just our player, reapplying unconfirmed input to each new host position.
export class Prediction {
  player?: Player;
  // Continue numbering after a tab refresh. An area discards old samples.
  sequence = 0;
  private horizon = HISTORY;
  private lastAck?: number;
  private widerFor = 0;
  // A slow path can move up to six tiles ahead of the view. Keep this
  // request stable while the measured delay varies by a sample or two.
  get widerView() {
    return this.widerFor > 0;
  }
  private queue: (Command & { sample: number })[] = [];
  private shots: { sample: number; gun: Effect["gun"] }[] = [];
  private correctionX = 0;
  private correctionY = 0;
  private correctedAt = 0;
  private scratch: Effect[] = [];
  reset() {
    this.player = undefined;
    this.horizon = HISTORY;
    this.lastAck = undefined;
    this.widerFor = 0;
    this.queue.length = this.shots.length = 0;
    this.correctionX = this.correctionY = 0;
  }
  sample(game: Game, me: Player, input: Command, show: (e: Effect) => void): Sample {
    const sample = (this.sequence = (this.sequence + 1) & 65535);
    const cmd = { ...input, sample };
    if (this.widerFor && this.horizon === HISTORY) this.widerFor--;
    const ahead = this.queue.length;
    const capacity = game.viewOnly ? MAX_LEAD : HISTORY;
    if (ahead >= capacity) this.queue.shift();
    this.queue.push(cmd);
    if (ahead >= Math.min(capacity, this.horizon)) return cmd;
    if (!this.player) this.player = { ...me };
    this.scratch.length = 0;
    game.control(this.player, cmd, this.scratch);
    for (const e of this.scratch) {
      this.shots.push({ sample, gun: e.gun });
      show(e);
    }
    if (this.shots.length > 64) this.shots.splice(0, this.shots.length - 64);
    return cmd;
  }
  played(e: Effect, ack?: number) {
    if (ack === undefined || e.type !== "fire") return false;
    const i = this.shots.findIndex((s) => s.gun === e.gun && confirmed(s.sample, ack));
    if (i < 0) return false;
    this.shots.splice(i, 1);
    return true;
  }
  reconcile(game: Game, me: Player, ack: number | undefined, now: number) {
    if (!me.health || !this.player) {
      this.reset();
      return;
    }
    if (ack !== undefined) {
      // Only a second, advancing receipt can extend prediction. Leave
      // four samples of room for jitter. A stuck or repeated receipt
      // cannot push the limit forward. Normal paths keep the old cap.
      const lag = (this.sequence - ack) & 65535;
      if (
        game.viewOnly &&
        lag <= MAX_LEAD &&
        this.lastAck !== ack &&
        (this.lastAck === undefined || confirmed(this.lastAck, ack))
      ) {
        if (this.lastAck !== undefined) this.horizon = Math.min(MAX_LEAD, Math.max(HISTORY, lag + 4));
        if (this.horizon > HISTORY) this.widerFor = 2 * HZ;
        this.lastAck = ack;
      }
      while (this.queue.length && confirmed(this.queue[0].sample, ack)) this.queue.shift();
      while (this.shots.length && confirmed(this.shots[0].sample, ack)) this.shots.shift();
    }
    const before = this.visual(now)!;
    const predicted = (this.player = { ...me });
    this.scratch.length = 0;
    const limit = game.viewOnly ? this.horizon : HISTORY;
    for (let i = Math.max(0, this.queue.length - limit); i < this.queue.length; i++)
      game.control(predicted, this.queue[i], this.scratch);
    const dx = before.x - predicted.x,
      dy = before.y - predicted.y;
    // Smooth only modest corrections. Teleports and resets snap immediately.
    this.correctionX = Math.abs(dx) <= 9 ? dx : 0;
    this.correctionY = Math.abs(dy) <= 9 ? dy : 0;
    this.correctedAt = now;
  }
  visual(now: number) {
    if (!this.player) return;
    const fade = Math.max(0, 1 - (now - this.correctedAt) / 80);
    if (!fade || !(this.correctionX || this.correctionY)) return this.player;
    return {
      ...this.player,
      x: this.player.x + this.correctionX * fade,
      y: this.player.y + this.correctionY * fade,
    };
  }
}
