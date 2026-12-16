import { H, S, W, type World } from "./game.ts";
import { PAD } from "./camera.ts";
import type { Arena } from "./render.ts";
import type { Directory } from "./regions/layout.ts";

const palette = ["#62eada", "#f79ab6", "#9ebaff", "#f6ca75", "#baed85", "#d9a8ff"];
export const areaColor = (index: number) => palette[index % palette.length];
export const areaName = (index: number) => "A" + (index + 1);

function tag(
  c: CanvasRenderingContext2D,
  d: Directory,
  area: number,
  x: number,
  y: number,
  compact: boolean,
) {
  const color = areaColor(area);
  const label = areaName(area) + (compact ? "" : " / P" + d.layout.workers[area]);
  const width = Math.ceil(c.measureText(label).width / 2) + 4;
  c.fillStyle = "#100f1cf2";
  c.fillRect(x - width, y, width * 2, 15);
  c.fillStyle = color;
  c.fillRect(x - width, y, width * 2, 1);
  c.fillText(label, x, y + 12);
}

// Draw in exactly the same world transform as walls, including camera
// shake. Keep the shading under the players but the labels above crowds.
export function drawAreas(
  c: CanvasRenderingContext2D,
  arena: Arena,
  d: Directory,
  layer: "ground" | "labels",
) {
  c.save();
  c.font = "14px Jersey";
  c.textAlign = "center";
  const { x, y, canvas } = arena;
  // On short phones in portrait the build timer and start button use
  // the first 210 CSS pixels. Leave space for both above the labels.
  const portrait = window.innerWidth <= 610 && window.innerWidth < window.innerHeight;
  const row = portrait ? Math.max(0.26, Math.min(0.39, 220 / window.innerHeight)) : 0.26;
  const top = y + Math.round(canvas.height * row);
  for (const [i, r] of d.layout.regions.entries()) {
    const l = r.left * S,
      t = r.top * S,
      w = (r.right - r.left) * S,
      h = (r.bottom - r.top) * S;
    const left = Math.max(x, l),
      right = Math.min(x + canvas.width, l + w);
    const bottom = Math.min(y + canvas.height, t + h);
    if (left >= right || Math.max(t, y) >= bottom) continue;
    if (layer === "labels") {
      const ty = Math.max(t + 6, top);
      if (right - left >= 37 && bottom > ty + 18) {
        tag(c, d, i, Math.round((left + right) / 2), ty, right - left < 70);
      }
      continue;
    }
    const color = areaColor(i);
    c.fillStyle = color + "12";
    c.fillRect(l, t, w, h);
    c.setLineDash([]);
    c.lineWidth = 3;
    c.strokeStyle = "#100f1c99";
    c.strokeRect(l + 1.5, t + 1.5, w - 3, h - 3);
    c.lineWidth = 1;
    c.strokeStyle = color;
    c.setLineDash([6, 3]);
    c.strokeRect(l + 1.5, t + 1.5, w - 3, h - 3);
  }
  c.restore();
}

// Show the full assignment, but only draw players actually received by
// this client's camera. No extra position stream is sent to debug rooms.
export function drawOverview(
  c: CanvasRenderingContext2D,
  arena: Arena,
  d: Directory,
  world: World,
  you: number,
  host: number,
) {
  const { width, height } = c.canvas;
  c.drawImage(arena.ground, PAD, PAD, W, H, 0, 0, width, height);
  c.fillStyle = "#0e0b20b8";
  c.fillRect(0, 0, width, height);
  c.save();
  c.scale(width / W, height / H);
  c.font = "14px Jersey";
  c.textAlign = "center";
  c.lineWidth = 5;
  for (const [i, r] of d.layout.regions.entries()) {
    const x = r.left * S,
      y = r.top * S,
      w = (r.right - r.left) * S,
      h = (r.bottom - r.top) * S;
    const color = areaColor(i);
    c.fillStyle = color + "36";
    c.fillRect(x, y, w, h);
    c.strokeStyle = color;
    c.strokeRect(x + 2.5, y + 2.5, w - 5, h - 5);
    c.save();
    const scale = Math.min(3.9, w / 66, h / 60);
    c.translate(x + w * 0.5, y + 0.11 * h);
    c.scale(scale, scale);
    tag(c, d, i, 0, 0, w < 185 || h < 115);
    c.restore();
  }
  c.strokeStyle = "#fff4d6c9";
  c.lineWidth = 4;
  c.setLineDash([12, 9]);
  c.strokeRect(arena.x, arena.y, arena.canvas.width, arena.canvas.height);
  c.setLineDash([]);
  const marker = (id: number, x: number, y: number) => {
    const size = you === id ? 15 : 12;
    c.fillStyle = "#0c0a18";
    c.fillRect(x - size - 5, y - size - 5, size * 2 + 10, size * 2 + 10);
    c.fillStyle = you === id ? "#ffca53" : "#fff7e2";
    c.fillRect(x - size, y - size, size * 2, size * 2);
    if (id === host) {
      c.lineWidth = 5;
      c.strokeStyle = "#ffca53";
      c.beginPath();
      c.arc(x, y, size + 12, 0, 2 * Math.PI);
      c.stroke();
    }
  };
  for (const p of world.players) if (p.id !== you) marker(p.id, p.x, p.y);
  const me = world.players.find((p) => p.id === you);
  if (me) marker(you, me.x, me.y);
  c.restore();
}
