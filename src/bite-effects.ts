import { W, coord, grid, type Effect, type Game, type Player, type TurretTarget, type Zombie } from "./game.ts";
import { COLOSSUS, LASHER, center, obstruction } from "./infected.ts";
import { surface } from "./scenery.ts";

const duration = 250;
const ink = "#141424";

// Give a nearby player a few frames to see the arms come up. This is
// anticipation only. The lunge and the contact marks require a real hit.
export function windingUp(g: Game, z: Zombie, p: Player | TurretTarget) {
  if (z.delay <= 0 || z.delay > 5 || ("health" in p && (!p.health || p.inv > z.delay))) return false;
  if (z.kind === LASHER) return g.canLash(z.x, z.y, p);
  if (Math.max(Math.abs(p.x - coord(z.x)), Math.abs(p.y - coord(z.y))) > 18) return false;
  const x = grid(p.x),
    y = grid(p.y);
  if (Math.abs(x - z.x) > 1 || Math.abs(y - z.y) > 1) return false;
  const target = "tile" in p ? p.tile : -1;
  return obstruction(z.x, z.y, x, y, (i) => i !== target && !!(g.terrain[i] || g.barriers[i])) < 0;
}

type Bite = {
  start: number;
  who?: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
  dx: number;
  dy: number;
  blocked: boolean;
  zombie?: number;
  kind?: number;
};

// Three tapered cuts in the same whole-pixel grid as the character art.
// Paint each phase once, including its outline against bright backgrounds.
function swipe(frame: number, blocked: boolean) {
  const c = surface(17, 17);
  for (const k of [-1, 0, 1]) {
    const start = Math.max(0, (frame - 2) * 3) + Math.abs(k);
    const end = Math.min(10, 4 + frame * 4) - Math.abs(k);
    for (let i = start; i <= end; i++) {
      const x = 3 + Math.round(i + (i * (10 - i)) / 16) + k * 2;
      const y = 2 + i - k * 2;
      const thin = i === start || i === end;
      c.fillStyle = blocked ? "#173664" : "#68132f";
      c.fillRect(x - 1, y + 1, 2, 1);
      c.fillStyle = blocked ? "#3eaeff" : "#ff3a27";
      c.fillRect(x, y, thin ? 1 : 2, 1);
      if (!thin) {
        c.fillStyle = blocked ? "#d5fcff" : frame < 3 ? "#fff6be" : "#ff9f45";
        c.fillRect(x + 1, y, 1, 1);
      }
    }
  }
  return c.canvas;
}
const swipes: HTMLCanvasElement[] = new Array(5);
const blocks: HTMLCanvasElement[] = new Array(5);

// Keep the tentacle above the barricade and snap the curve to the
// same pixel grid as the Lasher. The light tip marks the actual hit.
function lash(c: CanvasRenderingContext2D, hit: Bite, t: number) {
  const reach = Math.min(1, (1 - t) * 1.65);
  const side = hit.dx < 0 ? -1 : 1;
  const x = hit.x + 5 * side,
    y = hit.y - 6;
  const dx = (hit.tx - x) * reach,
    dy = (hit.ty - 6 - y) * reach;
  const vertical = Math.abs(hit.dy) > Math.abs(hit.dx);
  const ax = vertical ? side * 22 * (1 - t) : 0,
    ay = vertical ? 0 : -30 * (1 - t);
  const steps = Math.min(64, Math.ceil(Math.max(Math.abs(dx) + Math.abs(ax), Math.abs(dy) + Math.abs(ay))));
  if (!steps) return;
  for (let layer = 0; layer < 3; layer++) {
    c.fillStyle = layer === 0 ? ink : layer === 1 ? "#972475" : "#ff68b1";
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const px = x + Math.round(dx * u + ax * u * (1 - u)),
        py = y + Math.round(dy * u + ay * u * (1 - u));
      const size = layer === 2 ? 1 : (u < 0.4 ? 5 : 4) - 2 * layer;
      const offset = layer === 2 ? -1 : 0;
      c.fillRect(
        px - (size >> 1) + (vertical ? offset : 0),
        py - (size >> 1) + (vertical ? 0 : offset),
        size,
        size,
      );
    }
  }
  c.fillStyle = "#ffb6dd";
  for (let i = 1; i < 4; i++) {
    const u = i / 5;
    c.fillRect(x + Math.round(dx * u + ax * u * (1 - u)), y + Math.round(dy * u + ay * u * (1 - u)), 1, 1);
  }
  const tx = x + Math.round(dx),
    ty = y + Math.round(dy);
  c.fillStyle = ink;
  c.fillRect(tx - 2, ty - 2, 5, 5);
  c.fillStyle = "#ff68b1";
  c.fillRect(tx - 1, ty - 1, 3, 3);
  c.fillStyle = "#ffedbc";
  if (t < 0.4) {
    c.fillRect(tx - 3, ty, 7, 1);
    c.fillRect(tx, ty - 3, 1, 7);
  }
  c.fillRect(tx, ty, 1, 1);
}

export class Bites {
  // A tile has one occupant. Match by its confirmed center, then pin the
  // ID so a replacement in the same tile cannot inherit the animation.
  private active = new Map<number, Bite>();
  clear() {
    this.active.clear();
  }
  add(e: Effect, own: number, now: number) {
    if (e.tx === undefined || e.ty === undefined || (!e.who && e.type !== "turretStrike")) return;
    if (this.active.size >= 24 && e.who !== own) return;
    const dx = e.x - e.tx,
      dy = e.y - e.ty;
    const length = Math.hypot(dx, dy) || 1;
    this.active.set(e.tx + e.ty * W, {
      x: e.tx,
      y: e.ty,
      tx: e.x,
      ty: e.y,
      dx: dx / length,
      dy: dy / length,
      blocked: e.armor === "block" || e.armor === "depleted",
      who: e.who,
      kind: e.kind,
      start: now,
    });
  }
  expire(now: number) {
    for (const [key, hit] of this.active) if (now - hit.start >= duration) this.active.delete(key);
  }
  attacker(z: Zombie) {
    if (!this.active.size) return;
    const hit = this.active.get(center(z, "x") + center(z, "y") * W);
    if (
      !hit ||
      (hit.zombie !== undefined && hit.zombie !== z.id) ||
      (hit.kind !== undefined && hit.kind !== z.kind)
    )
      return;
    hit.zombie = z.id;
    hit.kind = z.kind;
    return hit;
  }
  draw(
    c: CanvasRenderingContext2D,
    now: number,
    reduced: boolean,
    focus: { id: number; x: number; y: number },
  ) {
    for (const hit of this.active.values()) {
      const t = reduced ? 0.3 : Math.max(0, (now - hit.start) / duration);
      if (hit.kind === LASHER) {
        lash(c, hit, t);
        continue;
      }
      // Anchor the cut on the struck side of the visible player, even if
      // local movement prediction is ahead of the confirmed position.
      const local = hit.who === focus.id;
      const x = local ? focus.x : hit.tx,
        y = local ? focus.y : hit.ty;
      const offset = hit.kind === COLOSSUS ? 6 : 3;
      const frame = Math.floor(t * 6);
      if (frame >= swipes.length) continue;
      c.save();
      c.translate(Math.round(x - hit.dx * offset), Math.round(y - 7 - hit.dy * offset));
      c.scale(hit.dx < 0 ? -1 : 1, hit.dy < -0.5 ? -1 : 1);
      if (frame >= 3) c.globalAlpha = 0.75;
      const cuts = hit.blocked ? blocks : swipes;
      c.drawImage((cuts[frame] ??= swipe(frame, hit.blocked)), -8, -8);
      c.restore();
    }
  }
}
