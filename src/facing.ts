import { charge, strideTicks, type Lane } from "./charge.ts";
import type { Command, Player, Zombie } from "./game.ts";
import { COLS, idx } from "./grid.ts";
import { brace, directions, idleFrame, rushLeft, rushRight } from "./sprite-layout.ts";

// East = 0, south = 4. Most of the horde is on a grid axis. Keep the
// general angle calculation for free aim, bites and non-grid movement.
export function bearing(dx: number, dy: number) {
  if (!dy) return dx < 0 ? 8 : 0;
  if (!dx) return dy < 0 ? 12 : 4;
  if (dx === dy) return dx < 0 ? 10 : 2;
  if (dx === -dy) return dx < 0 ? 6 : 14;
  return Math.round(Math.atan2(dy, dx) * (directions / (2 * Math.PI))) & (directions - 1);
}

export function chargePose(z: Zombie, lane: Lane, reduced: boolean) {
  if (lane.phase === "windup") return z.delay * 2 > charge.windup ? idleFrame : brace;
  const duration = strideTicks(idx(z.x, z.y) - z.from);
  return !reduced && Math.floor(z.moved / duration) % 2 ? rushRight : rushLeft;
}

// Turn along the shortest arc, then hold the locked lane. A dodge during
// the warning must never make the giant turn toward a different target.
export function chargeBearing(z: Zombie, lane: Lane, reduced: boolean) {
  const at = idx(z.x, z.y);
  const start = bearing(z.x - (z.from % COLS), z.y - Math.floor(z.from / COLS));
  const end =
    lane.target === at ? start : bearing((lane.target % COLS) - z.x, Math.floor(lane.target / COLS) - z.y);
  if (reduced || lane.phase !== "windup" || z.from === at) return end;
  const t = (charge.windup - z.delay) / (charge.windup * 0.32);
  if (t >= 1) return end;
  const diff = ((end - start + 24) & 15) - 8;
  return (start + Math.round(diff * Math.max(t, 0))) & 15;
}

type Direction = { x: number; y: number };
type Last = Direction & { px: number; py: number; face: number; seen: number };

// Remote snapshots already contain motion and shot endpoints. Remember the
// last heading between snapshots without adding aim updates to the protocol.
export class Headings {
  private last = new Map<number, Last>();
  private frame = 0;

  reset() {
    this.frame = 0;
    this.last.clear();
  }

  begin() {
    if (++this.frame % 120 === 0)
      for (const [id, entry] of this.last) if (this.frame - entry.seen > 120) this.last.delete(id);
  }

  player(p: Player, input?: Command, shot?: Direction): Direction {
    let last = this.last.get(p.id);
    if (!last) {
      last = { px: p.x, py: p.y, face: p.face, x: p.face, y: 0, seen: this.frame };
      this.last.set(p.id, last);
    }
    const dx = p.x - last.px,
      dy = p.y - last.py;
    if (shot) {
      last.x = shot.x;
      last.y = shot.y;
    } else if (input && (input.ax || input.ay)) {
      last.x = input.ax;
      last.y = input.ay;
    } else if (input && (input.dx || input.dy)) {
      last.x = input.dx;
      last.y = input.dy;
    } else if (!input && !p.knockback && (dx || dy) && Math.abs(dx) <= 24 && Math.abs(dy) <= 24) {
      last.x = dx;
      last.y = dy;
    } else if (p.face !== last.face) {
      last.x = p.face;
      last.y = 0;
    }
    last.px = p.x;
    last.py = p.y;
    last.face = p.face;
    last.seen = this.frame;
    return last;
  }
}
