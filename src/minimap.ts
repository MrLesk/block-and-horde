import { COLS, ROWS, W, H, S, type Game, type Player } from "./game.ts";
import { COLOSSUS } from "./infected.ts";
import { ACROSS, BLOCK, type MapTiles } from "./regions/minimap.ts";
import type { Arena } from "./render.ts";
import { PAD, surface } from "./scenery.ts";
import { drawSignal, type TeamOrders } from "./map-orders.ts";

const ink = "#100f1c",
  you = "#ffca53",
  ally = "#54efff",
  zombie = "#ff5357",
  wall = "#fff1d2",
  down = "#ff88bd";
export const mapKey =
  '<div class="map-key">' +
  [
    ["you", you, "You"],
    ["ally", ally, "Ally"],
    ["zombie", zombie, "Zombie"],
    ["wall", wall, "Wall"],
    ["down", down, "Down"],
  ]
    .map(
      ([shape, color, label]) =>
        '<span><i class="pin-' + shape + '" style="background:' + color + '"></i>' + label + "</span>",
    )
    .join("") +
  "</div>";

// The map and bird view use tile coordinates. A short phone crops the
// top of the game canvas, so the visible edge can be below the camera.
export function viewBounds(arena: Arena) {
  const left = Math.max(0, arena.x / S),
    top = Math.max(0, arena.worldPoint(0, 0).y / S);
  const right = Math.min(COLS, (arena.x + arena.canvas.width) / S);
  const bottom = Math.min(ROWS, (arena.y + arena.canvas.height) / S);
  const inside = (x: number, y: number) => x >= left && x < right && y >= top && y < bottom;
  return { left, top, right, bottom, inside };
}

// Replace the slower co-op overview inside the camera with the live frame.
// Use the same block center on both sides so a horde can't vanish at the edge.
export function fieldPositions(
  game: Game,
  map: MapTiles | undefined,
  inside: ReturnType<typeof viewBounds>["inside"],
  enemy: (x: number, y: number, size: number) => void,
  defense: (x: number, y: number) => void,
) {
  if (map) {
    for (const i of map.zombies) {
      const x = ((i % ACROSS) + 0.5) * BLOCK,
        y = (Math.floor(i / ACROSS) + 0.5) * BLOCK;
      if (!inside(x, y)) enemy(x, y, 1);
    }
  }
  const middle = (n: number) => (Math.floor(n / BLOCK) + 0.5) * BLOCK;
  for (const z of game.w.zombies) {
    if (map && !inside(middle(z.x), middle(z.y))) continue;
    const size = z.kind === COLOSSUS ? 2 : 1;
    enemy(z.x + size / 2, z.y + size / 2, size);
  }
  if (map) {
    for (const i of map.walls) {
      const x = (i % COLS) + 0.5,
        y = Math.floor(i / COLS) + 0.5;
      if (!inside(x, y)) defense(x, y);
    }
  }
  for (const b of game.w.walls) if (!map || inside(b.x + 0.5, b.y + 0.5)) defense(b.x + 0.5, b.y + 0.5);
}

// Two pixels per tile keep single defenses visible and adjacent walls joined.
// The backing image uses the same roads and obstacles as the main camera.
export class Minimap {
  private ground = surface(COLS * 2, ROWS * 2);
  private groundVersion = -1;
  private ctx: CanvasRenderingContext2D;
  private arena: Arena;
  private frame: HTMLButtonElement;
  private bounds = { left: Infinity, top: 0, right: 0, bottom: 0 };
  private next = 0;
  private compact = false;
  tiles?: MapTiles;
  constructor(
    canvas: HTMLCanvasElement,
    arena: Arena,
    private orders: TeamOrders,
  ) {
    this.arena = arena;
    const c = this.ground;
    canvas.width = c.canvas.width;
    canvas.height = c.canvas.height;
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = "high";
    this.ctx = canvas.getContext("2d")!;
    canvas.insertAdjacentHTML("afterend", mapKey);
    const frame = canvas.parentElement as HTMLButtonElement;
    this.frame = frame;
    // Measure the unscaled box, so shrinking near a corner never causes
    // the map to alternate between the two sizes.
    const size = new ResizeObserver(() => {
      const { offsetLeft: left, offsetTop: top } = frame;
      this.bounds = { left, top, right: left + frame.offsetWidth, bottom: top + frame.offsetHeight };
      this.compact = canvas.clientWidth < 160;
    });
    size.observe(frame);
    size.observe(arena.canvas);
  }

  draw(now: number, game: Game, me: Player, focus: Player) {
    if (now < this.next) return;
    this.next = now + 1000 / 20;
    const c = this.ctx,
      arena = this.arena,
      w = game.w;
    if (this.groundVersion !== arena.groundVersion) {
      const g = this.ground;
      g.drawImage(arena.ground, PAD, PAD, W, H, 0, 0, g.canvas.width, g.canvas.height);
      g.fillStyle = "#0e1025ae";
      g.fillRect(0, 0, g.canvas.width, g.canvas.height);
      this.groundVersion = arena.groundVersion;
    }
    const box = this.bounds;
    const pos = arena.screenPoint(focus.x, focus.y);
    const from = arena.worldPoint(box.left, box.top);
    const to = arena.worldPoint(box.right, box.bottom);
    const behind = (x: number, y: number) =>
      x > from.x - S && x < to.x + S && y >= from.y && y < to.y + 2 * S;
    const near =
      (pos.x > box.left - 44 && pos.y < box.bottom + 58) || w.players.some((p) => behind(p.x, p.y));
    this.frame.classList.toggle("near-player", near);
    this.frame.disabled = !me.health;
    const extra = this.compact || near ? 1 : 0;
    // Let incoming enemies show through the terrain. The markers and
    // camera outline stay bright even on a narrow phone.
    const covered =
      w.zombies.some((z) => behind(z.x * S, z.y * S)) || w.walls.some((b) => behind(b.x * S, b.y * S));
    if (covered) {
      c.clearRect(0, 0, c.canvas.width, c.canvas.height);
      c.globalAlpha = 0.42;
    }
    c.drawImage(this.ground.canvas, 0, 0);
    c.globalAlpha = 1;
    const px = (value: number) => Math.round((value * 2) / S);
    const { left, top, right, bottom, inside } = viewBounds(arena);
    const width = (right - left) * 2,
      height = (bottom - top) * 2;
    c.fillStyle = "#e5f4ff15";
    c.fillRect(left * 2, top * 2, width, height);
    c.lineWidth = 2 + extra;
    c.strokeStyle = "#c8d6edbc";
    c.strokeRect(left * 2 + 1, top * 2 + 1, width - 2, height - 2);
    const map = game.viewOnly ? this.tiles : undefined;
    const dot = (x: number, y: number, radius: number) =>
      c.fillRect(x - radius, y - radius, 2 * radius + 1, 2 * radius + 1);
    fieldPositions(
      game,
      map,
      inside,
      (x, y, size) => {
        c.fillStyle = zombie;
        dot(x * 2, y * 2, 2 * size + extra);
      },
      (x, y) => {
        c.fillStyle = wall;
        dot(x * 2, y * 2, 1 + extra);
      },
    );
    const distant = (cells: Set<number>, draw: (x: number, y: number) => void) => {
      for (const i of cells) {
        const x = (i % COLS) + 0.5,
          y = Math.floor(i / COLS) + 0.5;
        if (!inside(x, y)) draw(x * 2, y * 2);
      }
    };
    const friend = (x: number, y: number) => {
      c.fillStyle = ink;
      dot(x, y, 4 + 2 * extra);
      c.fillStyle = ally;
      dot(x, y, 3 + 2 * extra);
    };
    const fallen = (x: number, y: number) => {
      const r = 5 + 2 * extra,
        t = 1 + extra;
      c.fillStyle = ink;
      c.fillRect(x - r - 1, y - t - 1, 2 * r + 3, 2 * t + 3);
      c.fillRect(x - t - 1, y - r - 1, 2 * t + 3, 2 * r + 3);
      c.fillStyle = down;
      c.fillRect(x - r, y - t, 2 * r + 1, 2 * t + 1);
      c.fillRect(x - t, y - r, 2 * t + 1, 2 * r + 1);
    };
    for (const order of this.orders.active)
      drawSignal(c, order, (order.tile % COLS) * 2 + 1, Math.floor(order.tile / COLS) * 2 + 1, 8 + 4 * extra);
    if (map) {
      distant(map.allies, friend);
      distant(map.down, fallen);
    }
    for (const p of w.players) {
      if (p.id === me.id) continue;
      const x = px(p.x),
        y = px(p.y);
      if (!map || inside(p.x / S, p.y / S)) (p.health ? friend : fallen)(x, y);
    }
    const r = 5 + 2 * extra;
    const x = Math.max(r, Math.min(c.canvas.width - r, px(me.x)));
    const y = Math.max(r, Math.min(c.canvas.height - r, px(me.y)));
    c.beginPath();
    c.moveTo(x - r, y - r + 2);
    c.lineTo(x + r, y - r + 2);
    c.lineTo(x, y + r);
    c.closePath();
    c.lineJoin = "round";
    c.strokeStyle = ink;
    c.lineWidth = 2;
    c.stroke();
    c.fillStyle = you;
    c.fill();
  }
}
