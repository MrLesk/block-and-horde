import { icon } from "./art.ts";
import { COLS, coord } from "./grid.ts";
import type { Arena } from "./render.ts";
import type { MapOrder } from "./room.ts";

export type Order = Omit<MapOrder, "type" | "match">;
export type Signal = Order & { name: string; until: number; pin: HTMLElement };
export const orderColor = { Attack: "#ff7856", Defend: "#62f7b0" };
export const ORDER_LIFE = 10_000;
export const zone = (tile: number) =>
  String.fromCharCode(65 + Math.floor((tile % COLS) / 24)) + (1 + Math.floor(tile / (24 * COLS)));

// Markers belong to this match's UI. They never become attacks, build
// requests, or persistent objects in a checkpoint.
export class TeamOrders {
  private layer = document.getElementById("team-orders")!;
  active: Signal[] = [];

  add(order: Order, name: string, now: number) {
    this.remove(this.active.findIndex((o) => o.id === order.id));
    if (this.active.length === 8) this.remove(0);
    const pin = document.createElement("div");
    pin.className = "team-order";
    pin.style.color = orderColor[order.kind];
    pin.innerHTML = "<span></span>" + icon(order.kind === "Attack" ? "target" : "shield");
    pin.firstElementChild!.textContent = order.kind + " " + zone(order.tile) + " · " + name;
    this.layer.append(pin);
    this.active.push({ ...order, name, pin, until: now + ORDER_LIFE });
  }
  private remove(i: number) {
    if (i !== -1) this.active.splice(i, 1)[0].pin.remove();
  }
  reset() {
    this.active.length = 0;
    this.layer.replaceChildren();
  }
  draw(now: number, arena: Arena) {
    while (this.active.length && now >= this.active[0].until) this.remove(0);
    for (const { tile, pin, until } of this.active) {
      const { x, y } = arena.screenPoint(coord(tile % COLS), coord(Math.floor(tile / COLS)));
      pin.style.left = x + "px";
      pin.style.top = y + "px";
      pin.style.opacity = String(Math.min(1, (until - now) / 400));
    }
  }
}

export function drawSignal(c: CanvasRenderingContext2D, order: Signal, x: number, y: number, r: number) {
  c.save();
  // Keep the command readable even at the edge of a map. Aim and the
  // world marker still use the chosen tile at full precision.
  const scale = c.getTransform();
  const margin = 1.15 * r;
  const cx = Math.max(margin, Math.min(x, c.canvas.width / scale.a - margin));
  const cy = Math.max(margin, Math.min(y, c.canvas.height / scale.d - margin));
  c.translate(cx, cy);
  c.fillStyle = "#13111f";
  c.strokeStyle = orderColor[order.kind];
  c.lineWidth = r * 0.26;
  c.lineJoin = "round";
  c.beginPath();
  if (order.kind === "Attack") {
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.fill();
    for (let i = 0; i < 4; i++) {
      c.moveTo(r * 0.52, 0);
      c.lineTo(r * 1.35, 0);
      c.rotate(Math.PI / 2);
    }
  } else {
    c.moveTo(0, -r);
    c.lineTo(r, -0.65 * r);
    c.quadraticCurveTo(r, 0.65 * r, 0, r * 1.2);
    c.quadraticCurveTo(-r, 0.65 * r, -r, -0.65 * r);
    c.closePath();
    c.fill();
  }
  c.stroke();
  c.fillStyle = "#fff1d2";
  c.fillRect(-r * 0.18, -r * 0.18, r * 0.36, r * 0.36);
  c.restore();
}
