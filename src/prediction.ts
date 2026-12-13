import { HZ, type Command, type Effect, type Game, type Player } from "./game.ts";
import type { Sample } from "./wire.ts";

const HISTORY = Math.ceil(HZ / 2);
const confirmed = (sample: number, ack: number) => ((ack - sample) & 65535) < 32768;

// The shared world always remains on a confirmed tick. Render a private copy
// of just our player, reapplying unconfirmed input to each new host position.
export class Prediction {
  player?: Player;
  private sequence = 0;
  private queue: (Command & { sample: number })[] = [];
  private shots: { sample: number; gun: Effect["gun"] }[] = [];
  private correctionX = 0;
  private correctionY = 0;
  private correctedAt = 0;
  private scratch: Effect[] = [];
  reset() {
    this.player = undefined;
    this.queue.length = this.shots.length = 0;
    this.correctionX = this.correctionY = 0;
  }
  sample(game: Game, me: Player, input: Command, show: (e: Effect) => void): Sample {
    const sample = (this.sequence = (this.sequence + 1) & 65535);
    const cmd = { ...input, sample };
    if (this.queue.length === HISTORY) {
      // Do not allow a network stall to predict through half the map.
      this.queue.shift();
      this.queue.push(cmd);
      return cmd;
    }
    this.queue.push(cmd);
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
      while (this.queue.length && confirmed(this.queue[0].sample, ack)) this.queue.shift();
      while (this.shots.length && confirmed(this.shots[0].sample, ack)) this.shots.shift();
    }
    const before = this.visual(now)!;
    const predicted = (this.player = { ...me });
    this.scratch.length = 0;
    for (const c of this.queue) game.control(predicted, c, this.scratch);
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
