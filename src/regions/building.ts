import {
  BARRICADE,
  BUILD_TILES,
  canReachBlock,
  defenseSlots,
  equipment,
  grid,
  isStructure,
  type Builder,
  type Game,
  type Player,
  type Command,
  type Structure,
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
    // Keep walls within building reach visible across borders. A repair
    // needs a spare of the wall on the tile, even with another tool selected.
    const wall = this.game.structureAt(tile(x, y));
    const kind = wall?.kind ?? (isStructure(c.slot) ? c.slot : BARRICADE);
    const stock = equipment[kind].stock;
    const reserved = c.action !== 2 && p[stock] > 0 ? kind : 0;
    if (reserved) p[stock]--;
    this.post.post(area, { k: "construct", who: p.id, x: p.x, y: p.y, reserved, c });
  }
  start(who: number, x: number, y: number, reserved: Structure | 0, c: Command) {
    const p: Builder = {
      id: who, x, y, built: 0, barricades: 0, fortified: 0, spikes: 0, blastWalls: 0, turrets: 0, snares: 0,
    };
    if (reserved) p[equipment[reserved].stock] = 1;
    this.apply(p, c);
    // A failed attempt returns its reservation. Salvaging returns the
    // actual wall. Both follow the player through any area handoff.
    if (p.built) this.give(who, { k: "placed" });
    for (const kind of defenseSlots) if (p[equipment[kind].stock]) this.give(who, { k: "refund", kind });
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
      if (i === this.post.area || distance(this.d.layout.regions[i], wall.x, wall.y) > BUILD_TILES) continue;
      this.post.post(i, { k: "edge", tile: tile(wall.x, wall.y), wall: present ? { ...wall } : undefined });
    }
  }
}
