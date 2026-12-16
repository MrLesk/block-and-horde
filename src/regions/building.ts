import {
  BARRICADE,
  canReachBlock,
  equipment,
  grid,
  isStructure,
  type Builder,
  type Game,
  type Player,
  type Command,
  type Wall,
} from "../game.ts";
import { distance, type Directory } from "./layout.ts";
import { tile, type Mail, type Gift } from "./state.ts";

// The player owns the supplies. Only the area containing the target
// cell can decide whether a block can be placed, repaired or removed.
export class Construction {
  private game: Game;
  private post: Mail;
  private d: Directory;
  private give: (id: number, g: Gift) => void;
  constructor(game: Game, mail: Mail, d: Directory, give: (id: number, g: Gift) => void) {
    this.game = game;
    this.post = mail;
    this.d = d;
    this.give = give;
  }
  request(p: Player, c: Command) {
    const x = grid(p.x + c.ax),
      y = grid(p.y + c.ay);
    if (!canReachBlock(p.x, p.y, x, y)) return this.give(p.id, { k: "error", msg: "Out of reach" });
    const area = this.d.at(x, y);
    if (area === this.post.area) return this.apply(p, c);
    // Reserve at most one block. The destination may see a repair
    // instead, or a teammate may win a race for the same tile.
    const kind = isStructure(c.slot) ? c.slot : BARRICADE;
    const wood = c.action === 2 ? 0 : Math.min(p.wood, equipment[kind].cost);
    p.wood -= wood;
    this.post.post(area, { k: "construct", who: p.id, x: p.x, y: p.y, wood, c });
  }
  start(who: number, x: number, y: number, wood: number, c: Command) {
    const p = { id: who, x, y, wood, built: 0 };
    this.apply(p, c);
    // The usual ordered award route follows a player through a handoff.
    // Replayed mail can neither spend nor return the same plank twice.
    if (p.built) this.give(who, { k: "placed" });
    if (p.wood) this.give(who, { k: "refund", n: p.wood });
  }
  private apply(p: Builder, c: Command) {
    const x = grid(p.x + c.ax),
      y = grid(p.y + c.ay);
    if (!canReachBlock(p.x, p.y, x, y) || this.d.at(x, y) !== this.post.area)
      return this.give(p.id, { k: "error", msg: "Out of reach" });
    const walls = this.game.w.walls,
      before = walls.length;
    const msg = this.game.construct(p, c);
    if (msg) this.give(p.id, { k: "error", msg });
    else if (walls.length > before) this.publish(walls[before], true);
  }
  publish(wall: Wall, present: boolean) {
    for (let i = 0; i < this.d.layout.regions.length; i++) {
      if (i === this.post.area || distance(this.d.layout.regions[i], wall.x, wall.y) > 2) continue;
      this.post.post(i, { k: "edge", tile: tile(wall.x, wall.y), wall: present ? { ...wall } : undefined });
    }
  }
}
