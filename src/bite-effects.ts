import { S, W, coord, grid, terrain, type Effect, type Game, type Player, type Zombie } from "./game.ts";
import { COLOSSUS, LASHER, center, obstruction } from "./infected.ts";
import { surface } from "./scenery.ts";

const duration = 250;
const ink = "#141424";

// Give a nearby player a few frames to see the arms come up. This is
// anticipation only. The lunge and the contact marks require a real hit.
export function windingUp(g: Game, z: Zombie, p: Player) {
  if (z.delay <= 0 || z.delay > 5 || !p.health || p.inv > z.delay) return false;
  const dx = p.x - coord(z.x),
    dy = p.y - coord(z.y);
  if (z.kind === LASHER ? dx * dx + dy * dy > (3 * S) ** 2 : Math.max(Math.abs(dx), Math.abs(dy)) > 18)
    return false;
  const x = grid(p.x),
    y = grid(p.y);
  if (z.kind !== LASHER && (Math.abs(x - z.x) > 1 || Math.abs(y - z.y) > 1)) return false;
  return obstruction(z.x, z.y, x, y, (i) => !!(terrain[i] || g.barriers[i])) < 0;
}

type Bite = {
  start: number;
  who: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
  dx: number;
  dy: number;
  zombie?: number;
  kind?: number;
};

// Three tapered cuts in the same whole-pixel grid as the character art.
// Paint each phase once, including its outline against bright backgrounds.
function swipe(frame: number) {
  const c = surface(17, 17);
  for (const k of [-1, 0, 1]) {
    const start = Math.max(0, (frame - 2) * 3) + Math.abs(k);
    const end = Math.min(10, 4 + frame * 4) - Math.abs(k);
    for (let i = start; i <= end; i++) {
      const x = 3 + Math.round(i + (i * (10 - i)) / 16) + k * 2;
      const y = 2 + i - k * 2;
      const thin = i === start || i === end;
      c.fillStyle = "#68132f";
      c.fillRect(x - 1, y + 1, 2, 1);
      c.fillStyle = "#ff3a27";
      c.fillRect(x, y, thin ? 1 : 2, 1);
      if (!thin) {
        c.fillStyle = frame < 3 ? "#fff6be" : "#ff9f45";
        c.fillRect(x + 1, y, 1, 1);
      }
    }
  }
  return c.canvas;
}
const swipes: HTMLCanvasElement[] = new Array(5);

function lash(c: CanvasRenderingContext2D, hit: Bite, t: number) {
  const reach = Math.min(1, 1.35 - t);
  const x = hit.x,
    y = hit.y - 9;
  const tx = x + (hit.tx - x) * reach,
    ty = y + (hit.ty - 6 - y) * reach;
  c.beginPath();
  c.moveTo(x, y);
  c.quadraticCurveTo((x + tx) / 2, (y + ty) / 2 - 12 * (1 - t), tx, ty);
  c.strokeStyle = ink;
  c.lineWidth = 4;
  c.stroke();
  c.strokeStyle = "#ff5ab2";
  c.lineWidth = 2;
  c.stroke();
  c.lineWidth = 1;
  c.fillStyle = "#fff1bc";
  c.fillRect(Math.round(tx) - 1, Math.round(ty) - 1, 3, 3);
}

export class Bites {
  // A tile has one occupant. Match by its confirmed center, then pin the
  // ID so a replacement in the same tile cannot inherit the animation.
  private active = new Map<number, Bite>();
  clear() {
    this.active.clear();
  }
  add(e: Effect, own: number, now: number) {
    if (e.tx === undefined || e.ty === undefined || !e.who) return;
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
      who: e.who,
      start: now,
    });
  }
  expire(now: number) {
    for (const [key, hit] of this.active) if (now - hit.start >= duration) this.active.delete(key);
  }
  attacker(z: Zombie) {
    if (!this.active.size) return;
    const hit = this.active.get(center(z, "x") + center(z, "y") * W);
    if (!hit || (hit.zombie !== undefined && hit.zombie !== z.id)) return;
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
      c.drawImage((swipes[frame] ??= swipe(frame)), -8, -8);
      c.restore();
    }
  }
}
