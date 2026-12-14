import { HZ, type Player } from "./game.ts";
import { PAIR_THRESHOLD } from "./wire.ts";

type Position = Pick<Player, "id" | "x" | "y">;
const HISTORY = 5;

// Keep a short visual history for remote actors. A late packet or two ticks
// delivered together should not make them freeze and then jump. The clock
// only reads confirmed positions. Local input never waits for this buffer.
export class Motion {
  private frames = Array.from({ length: HISTORY }, () => ({
    tick: -1,
    positions: [] as Position[],
    index: new Map<number, number>(),
  }));
  private lastTime = -1;
  private cursor = 0;
  private a?: (typeof this.frames)[number];
  private b?: (typeof this.frames)[number];
  private weight = 0;
  reset() {
    this.lastTime = -1;
    this.a = this.b = undefined;
    for (const frame of this.frames) frame.tick = -1;
  }
  capture(tick: number, players: Player[]) {
    const frame = this.frames[tick % HISTORY];
    frame.tick = tick;
    frame.index.clear();
    frame.positions.length = players.length;
    for (let i = 0; i < players.length; i++) {
      const p = players[i],
        prev = (frame.positions[i] ??= { id: p.id, x: 0, y: 0 });
      frame.index.set(p.id, i);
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
    // Area updates can skip a tick, and a camera crossing can insert an
    // actor anywhere in the visible list. Interpolate between actual samples
    // on either side of the cursor and keep each player's identity stable.
    this.a = this.b = undefined;
    for (const frame of this.frames) {
      if (frame.tick < 0 || frame.tick >= tick || frame.tick < tick - HISTORY) continue;
      if (frame.tick <= this.cursor) {
        if (!this.a || frame.tick > this.a.tick) this.a = frame;
      } else if (!this.b || frame.tick < this.b.tick) this.b = frame;
    }
    const a = this.a?.tick ?? tick,
      b = this.b?.tick ?? tick;
    this.weight = a === b ? 1 : (this.cursor - a) / (b - a);
    return this.cursor + 1;
  }
  position(index: number, p: Position) {
    if (!this.a) return p;
    const a =
      this.a.positions[index]?.id === p.id
        ? this.a.positions[index]
        : this.a.positions[this.a.index.get(p.id) ?? -1];
    if (!a) return p;
    const b = !this.b
      ? p
      : this.b.positions[index]?.id === p.id
        ? this.b.positions[index]
        : this.b.positions[this.b.index.get(p.id) ?? -1];
    if (!b || Math.abs(b.x - a.x) > 24 || Math.abs(b.y - a.y) > 24) return p;
    return { id: p.id, x: a.x + (b.x - a.x) * this.weight, y: a.y + (b.y - a.y) * this.weight };
  }
}
