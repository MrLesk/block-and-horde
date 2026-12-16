import { equipment, gore, GRENADE, rocketPoint, type Grenade, type Rocket } from "./game.ts";
import { surface } from "./scenery.ts";

const { radius, flight } = equipment[GRENADE];
const circle = Math.PI * 2;
const size = radius + 16;
const steps = 16;

// Paint the flash, rolling smoke and sparks once on a coarse pixel grid.
function burstFrame(index: number, toxic: boolean) {
  const c = surface(size, size);
  const t = index / steps;
  const center = size / 2;
  function blob(x: number, y: number, r: number, color: string) {
    c.fillStyle = color;
    for (let j = -Math.floor(r); j <= r; j++) {
      const w = Math.round(Math.sqrt(r * r - j * j));
      c.fillRect(Math.round(center + x) - w, Math.round(center + y) + j, 2 * w + 1, 1);
    }
  }
  const spread = 1 - (1 - t) ** 4;
  if (toxic) {
    // Splashes and airborne droplets, kept distinct from fire and smoke.
    for (let i = 0; i < 18; i++) {
      const a = (i * circle) / 18;
      const d = (radius / 2) * (0.55 + ((i * 3) % 7) * 0.075) * spread;
      const x = Math.round(Math.cos(a) * d),
        y = Math.round(Math.sin(a) * d + 18 * t * (t - 0.8));
      const r = 1 + (6 - (i % 4)) * (1 - t);
      blob(x, y, r + 1, "#30303b");
      blob(x, y, r, "#699b29");
      blob(x, y - 1, r * 0.68, i % 3 ? "#c8ed29" : "#f5ff8b");
    }
    if (t < 0.44) blob(0, 0, 13 * (1 - t / 0.44), "#f3ff7e");
    return c.canvas;
  }
  const edge = (radius * spread) / 2;
  for (let i = 0; i < 12; i++) {
    const angle = (i * circle) / 12;
    const r = (8 + ((i * 3) % 5)) * (1 - t);
    const x = Math.cos(angle) * edge * 0.79;
    const y = Math.sin(angle) * edge * 0.79 - 7 * t;
    blob(x, y, r + 1, "#372134");
    blob(x, y - 1, r, t < 0.32 ? "#bd3d24" : "#675055");
    if (t < 0.55) blob(x, y - 3, r * 0.75, t < 0.25 ? "#ff8c26" : "#a26b54");
  }
  if (t < 0.5) {
    const r = (radius / 2) * (0.51 + spread * 0.65) * (1 - 2 * t);
    blob(0, 0, r, "#ff6029");
    for (let i = 0; i < 8; i++) {
      const a = (i * circle) / 8;
      blob(Math.cos(a) * r * 0.76, Math.sin(a) * r * 0.76, r * 0.53, "#ffb532");
    }
    blob(0, 0, r * 0.9, "#ffe372");
    blob(0, 0, r * 0.65, "#fff9c2");
  }
  for (let i = 0; i < 34; i++) {
    const a = i * 2.4,
      d = (18 + ((i * 13) % 20)) * Math.sqrt(spread);
    c.fillStyle = i % 3 ? "#ffb337" : "#ffef98";
    c.fillRect(Math.round(center + Math.cos(a) * d), Math.round(center + Math.sin(a) * d), 1, 2);
  }
  return c.canvas;
}

// Build the two short sequences with the other sprites, before play.
const frames = Array.from({ length: 2 * steps }, (_, i) => burstFrame(i % steps, i >= steps));

export function drawBurst(c: CanvasRenderingContext2D, x: number, y: number, t: number, reach: number) {
  const index = Math.min(steps - 1, Math.floor(t * steps));
  const toxic = reach === gore.radius;
  const frame = frames[index + (toxic ? steps : 0)];
  c.globalAlpha = Math.min(1, (1 - t) * 1.6);
  const scaled = Math.round((size * reach) / radius);
  c.drawImage(frame, x - scaled, y - scaled, scaled * 2, scaled * 2);
  c.globalAlpha = 1;
}

export function drawRocket(c: CanvasRenderingContext2D, r: Rocket, tick: number) {
  const head = rocketPoint(r, tick);
  for (let i = 1; i < 10 && tick - i / 3 >= r.start; i++) {
    const tail = rocketPoint(r, tick - i / 3);
    c.fillStyle = i < 3 ? "#ff8e37" : i < 6 ? "#d19a72bb" : "#c2a99766";
    const n = 2 + Math.floor(i / 2);
    c.fillRect(tail.x - n, tail.y - 8 - n - (i % 3), 2 * n, 2 * n);
  }
  c.save();
  c.translate(head.x, head.y - 8);
  c.rotate(Math.atan2(r.ty - r.y, r.tx - r.x));
  c.fillStyle = "#141424";
  c.fillRect(-6, -3, 10, 6);
  c.fillStyle = "#ffba36";
  c.fillRect(-12, -2, 7, 4);
  c.fillStyle = "#fff6be";
  c.fillRect(-10, -1, 5, 2);
  c.fillStyle = "#a9cb68";
  c.fillRect(-5, -2, 6, 4);
  c.fillStyle = "#fc5338";
  c.fillRect(1, -2, 2, 4);
  c.fillRect(3, -1, 2, 2);
  c.restore();
}

export function drawGrenade(c: CanvasRenderingContext2D, x: number, y: number) {
  c.fillStyle = "#141424";
  c.fillRect(x - 3, y - 3, 7, 7);
  c.fillRect(x - 1, y - 5, 3, 2);
  c.fillStyle = "#85a447";
  c.fillRect(x - 2, y - 2, 5, 5);
  c.fillStyle = "#ffe66e";
  c.fillRect(x - 2, y, 5, 1);
  c.fillStyle = "#fffae5";
  c.fillRect(x - 1, y - 2, 2, 1);
}

export function drawMarker(c: CanvasRenderingContext2D, x: number, y: number, progress?: number) {
  c.save();
  c.beginPath();
  c.arc(x, y, radius, 0, circle);
  c.fillStyle = progress === undefined ? "#ffda5510" : "#ff782333";
  c.fill();
  c.setLineDash([5, 4]);
  c.strokeStyle = progress === undefined ? "#ffe47bce" : "#ff9f3d";
  c.stroke();
  if (progress !== undefined) {
    c.setLineDash([]);
    c.lineWidth = 2;
    c.beginPath();
    c.arc(x, y, radius, -Math.PI / 2, progress * circle - Math.PI / 2);
    c.strokeStyle = "#fff2af";
    c.stroke();
  }
  c.restore();
}

const arcHeight = (t: number) => Math.round((1 - t) * (9 + 156 * t));

export function drawArc(c: CanvasRenderingContext2D, x: number, y: number, tx: number, ty: number) {
  const steps = Math.ceil((Math.hypot(tx - x, ty - y) + 60) / 10);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const px = Math.round(x + (tx - x) * t),
      py = Math.round(y + (ty - y) * t) - arcHeight(t);
    c.fillStyle = "#141424";
    c.fillRect(px - 2, py - 2, 4, 4);
    c.fillStyle = "#ffda65";
    c.fillRect(px - 1, py - 1, 2, 2);
  }
  drawGrenade(c, tx, ty);
}

export function drawFlight(c: CanvasRenderingContext2D, g: Grenade, tick: number) {
  const t = Math.min(1, 1 - (g.end - tick) / flight);
  const x = Math.round(g.x + (g.tx - g.x) * t),
    y = Math.round(g.y + (g.ty - g.y) * t);
  const height = arcHeight(t);
  c.fillStyle = "#14142498";
  c.fillRect(x - 3, y - 1, 7, 3);
  c.save();
  c.translate(x, y - height);
  c.rotate(t * circle * 1.5);
  drawGrenade(c, 0, 0);
  c.restore();
}
