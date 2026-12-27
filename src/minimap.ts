import { COLS, ROWS, W, H, S, type Game, type Player } from "./game.ts";
import { COLOSSUS } from "./infected.ts";
import { ACROSS, BLOCK, type MapTiles } from "./regions/minimap.ts";
import type { Arena } from "./render.ts";
import { PAD, surface } from "./scenery.ts";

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

// Two pixels per tile keep single defenses visible and adjacent walls joined.
// The backing image uses the same roads and obstacles as the main camera.
export class Minimap {
  private ground = surface(COLS * 2, ROWS * 2);
  private ctx: CanvasRenderingContext2D;
  private arena: Arena;
  private frame: HTMLElement;
  private bounds = { left: Infinity, top: 0, right: 0, bottom: 0 };
  private next = 0;
  private compact = false;
  tiles?: MapTiles;
  constructor(canvas: HTMLCanvasElement, arena: Arena) {
    this.arena = arena;
    const c = this.ground;
    canvas.width = c.canvas.width;
    canvas.height = c.canvas.height;
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = "high";
    c.drawImage(arena.ground, PAD, PAD, W, H, 0, 0, canvas.width, canvas.height);
    c.fillStyle = "#0e1025ae";
    c.fillRect(0, 0, canvas.width, canvas.height);
    this.ctx = canvas.getContext("2d")!;
    canvas.insertAdjacentHTML("afterend", mapKey);
    const frame = canvas.parentElement!;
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

  draw(now: number, game: Game, me: Player, focus: Player, mouse: { x: number; y: number } | null) {
    if (now < this.next) return;
    this.next = now + 1000 / 20;
    const c = this.ctx,
      arena = this.arena,
      w = game.w;
    const box = this.bounds;
    const pos = arena.screenPoint(focus.x, focus.y);
    const from = arena.worldPoint(box.left, box.top);
    const to = arena.worldPoint(box.right, box.bottom);
    const behind = (x: number, y: number) =>
      x > from.x - S && x < to.x + S && y >= from.y && y < to.y + 2 * S;
    const near =
      (pos.x > box.left - 44 && pos.y < box.bottom + 58) || w.players.some((p) => behind(p.x, p.y));
    this.frame.classList.toggle("near-player", near);
    this.frame.classList.toggle(
      "aim-through",
      !!mouse && mouse.x >= box.left && mouse.x <= box.right && mouse.y >= box.top && mouse.y <= box.bottom,
    );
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
    // The top of the game canvas is cropped on short touch screens.
    const px = (value: number) => Math.round((value * 2) / S);
    const left = Math.max(0, px(arena.x)),
      top = Math.max(0, px(arena.worldPoint(0, 0).y));
    const right = Math.min(COLS * 2, px(arena.x + arena.canvas.width));
    const bottom = Math.min(ROWS * 2, px(arena.y + arena.canvas.height));
    c.fillStyle = "#e5f4ff15";
    c.fillRect(left, top, right - left, bottom - top);
    c.lineWidth = 2 + extra;
    c.strokeStyle = "#c8d6edbc";
    c.strokeRect(left + 1, top + 1, right - left - 2, bottom - top - 2);

    // In co-op, replace the slower overview inside the camera with the
    // current frame. New walls and nearby hits show up immediately.
    const map = game.viewOnly ? this.tiles : undefined;
    const inside = (x: number, y: number) => x >= left && x < right && y >= top && y < bottom;
    const distant = (cells: Set<number>, draw: (x: number, y: number) => void) => {
      for (const i of cells) {
        const x = (i % COLS) * 2 + 1,
          y = Math.floor(i / COLS) * 2 + 1;
        if (!inside(x, y)) draw(x, y);
      }
    };
    const dot = (x: number, y: number, radius: number) =>
      c.fillRect(x - radius, y - radius, 2 * radius + 1, 2 * radius + 1);
    c.fillStyle = zombie;
    if (map) {
      for (const i of map.zombies) {
        const x = (i % ACROSS) * BLOCK * 2 + BLOCK,
          y = Math.floor(i / ACROSS) * BLOCK * 2 + BLOCK;
        if (!inside(x, y)) dot(x, y, 2 + extra);
      }
    }
    // Use the same block center on both sides of the camera edge. The
    // camera carries a margin of at least four tiles around the screen.
    const middle = (n: number) => Math.floor(n / BLOCK) * BLOCK * 2 + BLOCK;
    for (const z of w.zombies) {
      if (map && !inside(middle(z.x), middle(z.y))) continue;
      const size = z.kind === COLOSSUS ? 2 : 1;
      dot(z.x * 2 + size, z.y * 2 + size, 2 * size + extra);
    }
    c.fillStyle = wall;
    const barricade = (x: number, y: number) => dot(x, y, 1 + extra);
    if (map) distant(map.walls, barricade);
    for (const b of w.walls) {
      const x = b.x * 2 + 1,
        y = b.y * 2 + 1;
      if (!map || inside(x, y)) barricade(x, y);
    }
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
    if (map) {
      distant(map.allies, friend);
      distant(map.down, fallen);
    }
    for (const p of w.players) {
      if (p.id === me.id) continue;
      const x = px(p.x),
        y = px(p.y);
      if (!map || inside(x, y)) (p.health ? friend : fallen)(x, y);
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
