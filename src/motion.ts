import { HZ, type Player } from "./game.ts";
import { PAIR_THRESHOLD } from "./wire.ts";

type Position = Pick<Player, "id" | "x" | "y">;
const HISTORY = 5;

// Keep a short visual history for remote actors. A late packet or two ticks
// delivered together should not make them freeze and then jump. The clock
// only reads confirmed positions. Local input never waits for this buffer.
export class Motion {
  private frames = Array.from({ length: HISTORY }, () => ({ tick: -1, positions: [] as Position[] }));
  private lastTime = -1;
  private cursor = 0;
  private a?: Position[];
  private b?: Position[];
  private weight = 0;
  reset() {
    this.lastTime = -1;
    for (const frame of this.frames) frame.tick = -1;
  }
  capture(tick: number, players: Player[]) {
    const frame = this.frames[tick % HISTORY];
    frame.tick = tick;
    frame.positions.length = players.length;
    for (let i = 0; i < players.length; i++) {
      const p = players[i],
        prev = (frame.positions[i] ??= { id: p.id, x: 0, y: 0 });
      prev.id = p.id;
      prev.x = p.x;
      prev.y = p.y;
    }
  }
  // Returns the fractional tick to use for other moving objects as well.
  advance(tick: number, players: number, now: number, age: number, guest: boolean, paused: boolean) {
    const delay = guest ? (players > PAIR_THRESHOLD ? 2.5 : 1.5) : 1;
    const target = Math.min(tick, Math.max(0, tick - delay + age));
    if (
      paused ||
      !guest ||
      this.lastTime < 0 ||
      now - this.lastTime > 150 ||
      this.cursor > tick ||
      tick - this.cursor > HISTORY
    ) {
      this.cursor = paused ? tick : target;
    } else {
      const dt = (Math.max(0, now - this.lastTime) * HZ) / 1000;
      const error = target - (this.cursor + dt);
      // Correct drift over several frames, never rewinding or extrapolating.
      const speed = 1 + Math.max(-0.15, Math.min(0.25, error * 0.16));
      this.cursor = Math.min(tick, this.cursor + dt * speed);
    }
    this.lastTime = paused ? -1 : now;
    const from = Math.floor(this.cursor);
    const a = this.frames[from % HISTORY],
      b = this.frames[(from + 1) % HISTORY];
    this.a = a.tick === from && from < tick ? a.positions : undefined;
    this.b = b.tick === from + 1 && from + 1 < tick ? b.positions : undefined;
    this.weight = this.cursor - from;
    return this.cursor + 1;
  }
  position(index: number, p: Position) {
    const a = this.a?.[index];
    if (a?.id !== p.id) return p;
    const b = this.b?.[index] ?? p;
    if (b.id !== p.id) return p;
    return { id: p.id, x: a.x + (b.x - a.x) * this.weight, y: a.y + (b.y - a.y) * this.weight };
  }
}
