import { BUILD_RANGE, COLS, ROWS, S, coord, grid, idle, type Game, type Player, type Slot } from "./game.ts";

type Point = { x: number; y: number };
type Tile = Point & { slot: Slot; first: boolean };
// A fast swipe can cover the full diameter of the player's build range in one frame.
const limit = Math.ceil((2 * BUILD_RANGE) / S) + 1;

// Keep map tiles, not mouse offsets. Walking between steps must not move a queued wall.
export class BuildStroke {
  private pending: Tile[] = [];
  private visited = new Set<number>();
  private last?: Point;
  private slot?: Slot;
  armed = false;
  get active() {
    return this.slot !== undefined;
  }
  begin(slot: Slot, point: Point, armOnly = false) {
    this.slot = slot;
    this.visited.clear();
    this.last = undefined;
    this.armed = armOnly;
    this.extend(point);
  }
  private add(x: number, y: number) {
    if (this.slot === undefined || this.pending.length >= limit) return;
    const key = y * (COLS + 2) + x;
    if (this.visited.has(key)) return;
    this.pending.push({ x, y, slot: this.slot, first: !this.visited.size });
    this.visited.add(key);
  }
  extend(point: Point | null) {
    if (this.slot === undefined) return;
    // Do not connect a line across a menu, joystick or button.
    if (!point) {
      this.last = undefined;
      return;
    }
    const x = Math.max(-1, Math.min(COLS, grid(point.x)));
    const y = Math.max(-1, Math.min(ROWS, grid(point.y)));
    const last = this.last;
    if (!last) {
      if (!this.armed) this.add(x, y);
    } else {
      const dx = x - last.x,
        dy = y - last.y;
      const steps = Math.max(Math.abs(dx), Math.abs(dy));
      if (!steps) return;
      // A stationary long press on touch remains a cancellable single-block preview.
      if (this.armed) {
        this.armed = false;
        this.add(last.x, last.y);
      }
      for (let i = 1; i <= steps; i++)
        this.add(Math.round(last.x + (dx * i) / steps), Math.round(last.y + (dy * i) / steps));
    }
    this.last = { x, y };
  }
  end() {
    this.slot = undefined;
    this.armed = false;
    this.last = undefined;
    this.visited.clear();
  }
  cancel() {
    this.end();
    this.pending.length = 0;
  }
  // Send at most one ordinary build command per simulation step. Only the initial
  // press can repair a wall. Sweeping over a damaged wall should cost nothing.
  take(game: Game, p: Player) {
    while (this.pending.length) {
      const tile = this.pending.shift()!;
      const command = idle();
      command.action = 1;
      command.slot = tile.slot;
      command.ax = coord(tile.x) - p.x;
      command.ay = coord(tile.y) - p.y;
      if (tile.first) return command;
      const plan = game.plan(p, command);
      if (!plan.error && !plan.existing) return command;
    }
  }
}
