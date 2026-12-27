import { COLS, ROWS, W, H, S, grid, idx } from "./grid.ts";
import type { Game, Player } from "./game.ts";
import type { Arena } from "./render.ts";
import { PAD, surface } from "./scenery.ts";
import { fieldPositions, viewBounds } from "./minimap.ts";
import { drawSignal, orderColor, type Signal, type Order } from "./map-orders.ts";
import type { MapTiles, Teammate } from "./regions/minimap.ts";

export type Member = Teammate & { id: number; name: string; x: number; y: number };

export function members(game: Game, map: MapTiles | undefined, me: Player, label: (id: number) => string) {
  const people = new Map<number, Member>();
  for (const [id, p] of map?.team ?? []) {
    people.set(id, {
      ...p,
      id,
      name: label(id),
      x: (p.tile % COLS) + 0.5,
      y: Math.floor(p.tile / COLS) + 0.5,
    });
  }
  // Update visible positions and health at the normal camera rate. Keep
  // the latest confirmed action even after the muzzle flash has ended.
  for (const actor of game.w.players) {
    const p = actor.id === me.id ? me : actor;
    const activity = p.health
      ? (people.get(p.id)?.activity ?? (p.cool ? "Firing" : "Ready"))
      : p.revive
        ? "Reviving"
        : "Down";
    people.set(p.id, {
      id: p.id,
      name: p.id === me.id ? "You" : label(p.id),
      x: p.x / S,
      y: p.y / S,
      tile: idx(grid(p.x), grid(p.y)),
      health: p.health,
      activity,
    });
  }
  return people;
}

const ink = "#100e1b",
  gold = "#ffca53",
  cyan = "#54efff",
  pink = "#ff88bd";
type Box = { x: number; y: number; w: number; h: number };
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max));

// The large map has its own full-resolution terrain. Keep all seven columns
// and five rows in view. Pointer coordinates always refer to the field alone.
export class BirdMap {
  private groundVersion = -1;
  private ground = surface(1, 1);
  private ctx: CanvasRenderingContext2D;
  private width = 0;
  private height = 0;
  constructor(
    readonly canvas: HTMLCanvasElement,
    private arena: Arena,
  ) {
    this.ctx = canvas.getContext("2d", { alpha: false })!;
  }
  tileAt(clientX: number, clientY: number) {
    const r = this.canvas.getBoundingClientRect();
    const x = Math.floor(((clientX - r.left) * COLS) / r.width);
    const y = Math.floor(((clientY - r.top) * ROWS) / r.height);
    return idx(clamp(x, 0, COLS - 1), clamp(y, 0, ROWS - 1));
  }
  resize() {
    const { width, height } = this.canvas.getBoundingClientRect();
    if (!width || !height) return;
    this.width = width;
    this.height = height;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const c = this.ground;
    this.canvas.width = c.canvas.width = Math.round(width * ratio);
    this.canvas.height = c.canvas.height = Math.round(height * ratio);
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = "high";
    this.groundVersion = this.arena.groundVersion;
    c.drawImage(this.arena.ground, PAD, PAD, W, H, 0, 0, c.canvas.width, c.canvas.height);
    c.fillStyle = "#10122666";
    c.fillRect(0, 0, c.canvas.width, c.canvas.height);
    c.fillStyle = "#e1dfec3d";
    for (let i = 1; i < 7; i++) c.fillRect(Math.round((c.canvas.width * i) / 7), 0, ratio, c.canvas.height);
    for (let i = 1; i < 5; i++) c.fillRect(0, Math.round((c.canvas.height * i) / 5), c.canvas.width, ratio);
  }
  draw(
    game: Game,
    map: MapTiles | undefined,
    team: Map<number, Member>,
    own: number,
    orders: Signal[],
    cursor: number | undefined,
    kind: Order["kind"],
    highlight?: number,
  ) {
    if (this.groundVersion !== this.arena.groundVersion) this.resize();
    const { ctx: c, width, height } = this;
    if (!width || !height) return;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(this.ground.canvas, 0, 0);
    c.setTransform(this.canvas.width / width, 0, 0, this.canvas.height / height, 0, 0);
    const tile = width / COLS,
      unit = clamp(width / 780, 0.75, 1.35);
    const xOf = (i: number) => ((i % COLS) + 0.5) * tile;
    const yOf = (i: number) => (Math.floor(i / COLS) + 0.5) * tile;
    const { left, top, right, bottom, inside } = viewBounds(this.arena);
    c.fillStyle = "#e6f4ff0d";
    c.strokeStyle = "#d2e7ff83";
    c.lineWidth = 1.5;
    c.fillRect(left * tile, top * tile, (right - left) * tile, (bottom - top) * tile);
    c.strokeRect(left * tile, top * tile, (right - left) * tile, (bottom - top) * tile);
    const square = (x: number, y: number, r: number, color: string) => {
      c.fillStyle = color;
      c.fillRect(x - r, y - r, 2 * r, 2 * r);
    };
    fieldPositions(
      game,
      map,
      inside,
      (x, y, size) => {
        const r = unit * (size === 1 ? 2.45 : 4.7);
        square(x * tile, y * tile, r + unit, "#441928");
        square(x * tile, y * tile, r, "#ff525a");
      },
      (x, y) => {
        const r = Math.max(tile / 2, 1.4);
        square(x * tile, y * tile, r + 1, "#4d271b");
        square(x * tile, y * tile, r, "#fff1d2");
        if (tile >= 4) square(x * tile, y * tile, r - 1, "#dda057");
      },
    );
    const tags: Box[] = [];
    const textSize = Math.round(19 * unit);
    c.font = textSize + "px Jersey,monospace";
    c.textAlign = "center";
    c.textBaseline = "middle";
    const tag = (name: string, x: number, y: number, color: string) => {
      const w = Math.min(width / 3, Math.ceil(c.measureText(name).width + 14)),
        h = textSize + 4;
      const a = clamp(x - w / 2, 2, width - w - 2);
      for (const b of [y - 12 * unit - h, y + 12 * unit, y - 15 * unit - h * 2, y + 15 * unit + h]) {
        if (
          b < 2 ||
          b + h > height - 2 ||
          tags.some((t) => a < t.x + t.w + 2 && a + w + 2 > t.x && b < t.y + t.h + 1 && b + h + 1 > t.y)
        )
          continue;
        tags.push({ x: a, y: b, w, h });
        c.fillStyle = "#100e1cf2";
        c.fillRect(a, b, w, h);
        c.fillStyle = color;
        c.fillText(name, a + w / 2, b + h / 2, w - 9);
        break;
      }
    };
    const people = [...team.values()];
    const color = (p: Member) => (p.id === own ? gold : p.health ? cyan : pink);
    function drawPlayer(p: Member) {
      const r = unit * (p.id === own ? 8 : 5);
      const x = clamp(p.x * tile, r, width - r),
        y = clamp(p.y * tile, r, height - r);
      if (p.id === highlight) {
        c.beginPath();
        c.arc(x, y, 13 * unit, 0, Math.PI * 2);
        c.lineWidth = 2;
        c.strokeStyle = color(p);
        c.stroke();
      }
      if (p.id === own) {
        c.beginPath();
        c.moveTo(x - r, y - r + 2);
        c.lineTo(x + r, y - r + 2);
        c.lineTo(x, y + r);
        c.closePath();
        c.strokeStyle = ink;
        c.lineWidth = 4 * unit;
        c.stroke();
        c.fillStyle = gold;
        c.fill();
      } else if (!p.health) {
        square(x, y, r + 2, ink);
        c.fillStyle = pink;
        c.fillRect(x - r, y - r / 3, 2 * r, (2 * r) / 3);
        c.fillRect(x - r / 3, y - r, (2 * r) / 3, 2 * r);
      } else {
        square(x, y, r + 2 * unit, ink);
        square(x, y, r, cyan);
      }
    }
    // Reserve names for orders, the focused player and you. In a crowd
    // show nearby names on demand and leave every individual dot visible.
    for (const o of orders) tag(o.kind + " · " + o.name, xOf(o.tile), yOf(o.tile), orderColor[o.kind]);
    const focus = highlight && team.get(highlight);
    const me = team.get(own)!;
    if (focus && focus !== me)
      tag(focus.name + " · " + focus.activity, focus.x * tile, focus.y * tile, color(focus));
    tag("You", me.x * tile, me.y * tile, gold);
    if (people.length <= 16)
      for (const p of people) {
        if (p === me || p === focus) continue;
        const name = p.activity !== "Ready" && people.length <= 6 ? p.name + " · " + p.activity : p.name;
        tag(name, p.x * tile, p.y * tile, color(p));
      }
    for (const o of orders) drawSignal(c, o, xOf(o.tile), yOf(o.tile), 10 * unit);
    for (const p of people) if (p !== me && p !== focus) drawPlayer(p);
    if (focus && focus !== me) drawPlayer(focus);
    drawPlayer(me);
    if (cursor !== undefined) {
      const x = xOf(cursor),
        y = yOf(cursor),
        r = 12 * unit;
      c.strokeStyle = orderColor[kind];
      c.lineWidth = 2;
      c.strokeRect(x - r, y - r, r * 2, r * 2);
      square(x, y, 1.5, orderColor[kind]);
    }
  }
}
