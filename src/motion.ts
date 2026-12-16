import { HZ, WALK_STEP, type Player } from "./game.ts";
import { PAIR_THRESHOLD } from "./wire.ts";

type Position = Pick<Player, "id" | "x" | "y">;
const HISTORY = 8;
const MAX_DELAY = 4.5;

// Correct small timing errors over several frames. Neither clock should
// run backwards or race to catch up with a burst of late packets.
function advanceClock(from: number, target: number, dt: number, limit: number) {
  const error = target - (from + dt);
  const speed = 1 + Math.max(-0.15, Math.min(0.25, error * 0.16));
  return Math.min(limit, from + dt * speed);
}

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
  private lastTick = -1;
  private arrival = 0;
  private delay = 0;
  private animation = 0;
  private readonly local = { id: 0, x: 0, y: 0 };
  private a?: (typeof this.frames)[number];
  private b?: (typeof this.frames)[number];
  private weight = 0;
  reset() {
    this.lastTime = -1;
    this.local.id = 0;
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
  // Draw local movement at screen refresh speed. Chase only the position
  // already predicted by the game. A blocked move can never cross a wall.
  // Keep the fractional distance here, then round the sprite and camera
  // together. Rounding each step would make a 120 Hz screen move too fast.
  follow(p: Position, elapsed: number) {
    const out = this.local;
    const dx = p.x - out.x,
      dy = p.y - out.y;
    const distance = Math.hypot(dx, dy);
    if (out.id !== p.id || elapsed <= 0 || elapsed > 100 || distance > 4 * WALK_STEP) {
      out.id = p.id;
      out.x = p.x;
      out.y = p.y;
    } else if (distance) {
      const speed = WALK_STEP + Math.max(0, distance - WALK_STEP) * 0.5;
      const fraction = Math.min(1, (elapsed * HZ * speed) / (1000 * distance));
      out.x += dx * fraction;
      out.y += dy * fraction;
    }
    return out;
  }
  // Remote players need two confirmed poses. Projectiles and zombies
  // already have an end point, so they can finish the known trajectory
  // during a short gap without predicting a hit or a new direction.
  advance(tick: number, players: number, now: number, age: number, guest: boolean, paused: boolean) {
    const base = guest ? (players > PAIR_THRESHOLD ? 2.5 : 1.5) : 1;
    const target = Math.max(0, tick - base + age);
    if (
      paused ||
      !guest ||
      this.lastTime < 0 ||
      now - this.lastTime > 150 ||
      this.cursor > tick ||
      tick - this.cursor > HISTORY
    ) {
      this.arrival = now;
      this.delay = base;
      this.cursor = paused ? tick : Math.min(tick, target);
      this.animation = this.cursor + 1;
    } else {
      const dt = (Math.max(0, now - this.lastTime) * HZ) / 1000;
      if (tick !== this.lastTick) {
        // Build just enough history for a late camera update. Once the
        // link settles, shed one extra tick of delay every two seconds.
        const gap = (Math.max(0, now - this.arrival) * HZ) / 1000;
        this.arrival = now;
        this.delay = Math.max(base, Math.min(MAX_DELAY, gap), this.delay - gap / (2 * HZ));
      }
      this.cursor = advanceClock(this.cursor, tick - this.delay + age, dt, tick);
      this.animation = advanceClock(this.animation, target + 1, dt, tick + MAX_DELAY);
    }
    this.lastTick = tick;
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
    return this.animation;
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
