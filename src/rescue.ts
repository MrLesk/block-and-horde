import type { Rescue } from "./regions/spectate.ts";

type Point = { x: number; y: number };
type Box = { left: number; top: number; right: number; bottom: number };

// Stay on the ray from the actual player, even near a map corner where
// the camera stops scrolling. Stop just short of the cross on the body.
export function rescuePoint(from: Point, to: Point, view: Box, blocked: Box[]) {
  const dx = to.x - from.x,
    dy = to.y - from.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 28) return;
  const ux = dx / distance,
    uy = dy / distance;
  const edge = (pos: number, dir: number, start: number, end: number) =>
    dir > 0 ? (end - pos - 10) / dir : dir < 0 ? (start - pos + 10) / dir : Infinity;
  const limit = Math.min(edge(from.x, ux, view.left, view.right), edge(from.y, uy, view.top, view.bottom));
  let reach = Math.min(distance - 16, limit);
  // A corner with two overlapping controls needs a second check. Only
  // move inward when the marker itself would be covered.
  while (reach >= 12) {
    const x = from.x + reach * ux,
      y = from.y + reach * uy;
    if (!blocked.some((b) => x >= b.left && x <= b.right && y >= b.top && y <= b.bottom))
      return { x: Math.round(x), y: Math.round(y), ux, uy, edge: reach < distance - 16 };
    reach -= 2;
  }
}

// A tiny pink chevron. Away from the body it carries a matching first-aid
// cross to distinguish it from the gold crate and the player's own marker.
export class RescueArrow {
  target?: Rescue;
  private refresh = 0;
  private blocked: Box[] = [];
  resize() {
    this.refresh = 0;
  }
  draw(c: CanvasRenderingContext2D, now: number, player: Point, target: Rescue, camera: Point, crop: number) {
    const { width, height } = c.canvas;
    if (this.refresh <= now) {
      this.refresh = now + 250;
      const frame = c.canvas.getBoundingClientRect();
      this.blocked = [];
      for (const id of [
        "you",
        "teammates",
        "wave",
        "skip",
        "utility",
        "tally",
        "minimap-frame",
        "weapons",
        "defenses",
        "selected",
        "guide",
        "unlock",
        "hint",
        "stick",
        "attack",
        "touchbuild",
        "salvage",
      ]) {
        const rect = document.getElementById(id)?.getBoundingClientRect();
        if (!rect?.width || !rect.height) continue;
        this.blocked.push({
          left: ((rect.left - frame.left) * width) / frame.width - 9,
          right: ((rect.right - frame.left) * width) / frame.width + 9,
          top: ((rect.top - frame.top) * height) / frame.height - 9,
          bottom: ((rect.bottom - frame.top) * height) / frame.height + 9,
        });
      }
    }
    const marker = rescuePoint(
      { x: player.x - camera.x, y: player.y - camera.y - 9 },
      { x: target.x - camera.x, y: target.y - camera.y - 9 },
      { left: 0, top: crop, right: width, bottom: height },
      this.blocked,
    );
    if (!marker) return;
    const { x, y, ux, uy, edge } = marker;
    c.save();
    c.translate(camera.x + x, camera.y + y);
    c.globalAlpha = edge ? 0.98 : 0.87;
    const ink = "#281327";
    if (edge) {
      const px = -Math.round(ux * 9),
        py = -Math.round(uy * 9);
      c.fillStyle = ink;
      c.fillRect(px - 5, py - 2, 11, 5);
      c.fillRect(px - 2, py - 5, 5, 11);
      c.fillStyle = "#ff7584";
      c.fillRect(px - 4, py - 1, 9, 3);
      c.fillRect(px - 1, py - 4, 3, 9);
    }
    c.rotate(Math.atan2(uy, ux));
    c.beginPath();
    c.moveTo(6, 0);
    c.lineTo(-2, -5);
    c.lineTo(0, 0);
    c.lineTo(-2, 5);
    c.closePath();
    c.lineJoin = "round";
    c.lineWidth = 3;
    c.strokeStyle = ink;
    c.stroke();
    c.fillStyle = "#ff7584";
    c.fill();
    c.fillStyle = "#fff1d2";
    c.fillRect(1, -1, 2, 2);
    c.restore();
  }
}
