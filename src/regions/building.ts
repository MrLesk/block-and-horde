import {
  BUILD_RANGE,
  COLS,
  ROWS,
  coord,
  grid,
  wallCells,
  equipment,
  terrain,
  cleared,
  isStructure,
  BARRICADE,
  type Game,
  type Player,
  type Command,
  type Wall,
} from "../game.ts";
import { mix } from "../areas.ts";
import { distance, type Directory } from "./layout.ts";
import { pixelTile, tile, offeredPlanks, type Mail, type Build, type Project, type Gift } from "./state.ts";

export function inReach(x: number, y: number, c: Command) {
  return c.ax * c.ax + c.ay * c.ay <= BUILD_RANGE ** 2 && x > 0 && x < COLS - 1 && y > 0 && y < ROWS - 1;
}

// A wall belongs to its middle tile. The few walls that span a boundary
// hold their other cells before spending anything. Failed jobs release
// their holds immediately, so two simultaneous builds cannot deadlock.
export class Construction {
  space?: number[];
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
  private error(id: number, msg: string) {
    this.give(id, { k: "error", msg });
  }
  request(p: Player, c: Command) {
    const x = grid(p.x + c.ax),
      y = grid(p.y + c.ay);
    if (!inReach(x, y, c)) return this.error(p.id, "Out of reach");
    const wall = this.game.barriers[tile(x, y)];
    const area = this.d.at(wall?.x ?? x, wall?.y ?? y);
    this.post.post(area, { k: "construct", who: p.id, x: p.x, y: p.y, c });
  }
  start(who: number, px: number, py: number, c: Command) {
    const { w } = this.game,
      m = this.post.data;
    const x = grid(px + c.ax),
      y = grid(py + c.ay);
    if (!inReach(x, y, c)) return this.error(who, "Out of reach");
    const wall = this.game.barriers[tile(x, y)];
    if (this.d.at(wall?.x ?? x, wall?.y ?? y) !== this.post.area) return this.error(who, "Space blocked");
    if (wall?.fuse) return this.error(who, "Already triggered");
    if (wall && m.locks[tile(wall.x, wall.y)]) return this.error(who, "Space blocked");
    if (c.action === 2) {
      if (!wall) return this.error(who, "Aim at a wall");
      const n = equipment[wall.kind].salvage;
      this.game.remove(wall);
      m.coins += n;
      m.spent -= n;
      this.game.events.push({ who, type: "remove", x: coord(wall.x), y: coord(wall.y), msg: "+" + n });
      return;
    }
    const kind = wall?.kind ?? (isStructure(c.slot) ? c.slot : BARRICADE);
    const item = equipment[kind];
    if (item.after > cleared(w)) return this.error(who, "Still locked");
    if (wall && wall.hp >= item.hp) return this.error(who, "Already repaired");
    const p: Project = {
      x: wall?.x ?? x,
      y: wall?.y ?? y,
      vertical: wall?.vertical ?? c.vertical,
      who,
      kind,
    };
    const key = ++m.serial * this.d.layout.regions.length + this.post.area;
    const waiting: number[] = [];
    if (wall) m.locks[tile(wall.x, wall.y)] = key;
    else {
      if (!this.reserve(key, p)) return this.error(who, "Space blocked");
      for (const i of wallCells(p)) {
        const other = this.d.tiles[i];
        if (other === this.post.area || waiting.includes(other)) continue;
        waiting.push(other);
        this.post.post(other, { k: "reserve", key, project: p });
      }
    }
    const job: Build = {
      key,
      project: p,
      repair: !!wall,
      cost: wall ? 1 : item.cost,
      waiting,
      rejected: false,
      reserved: 0,
      donors: [],
      retry: false,
    };
    m.jobs[key] = job;
    if (!waiting.length) this.fund(job);
  }
  reserve(key: number, p: Project) {
    const { w, barriers, crowd } = this.game,
      m = this.post.data;
    const cells = wallCells(p);
    for (const i of cells) {
      const x = i % COLS,
        y = Math.floor(i / COLS);
      if (x < 1 || y < 1 || x >= COLS - 1 || y >= ROWS - 1 || terrain[i]) return false;
      if (this.d.tiles[i] !== this.post.area) continue;
      if (
        barriers[i] ||
        crowd[i] ||
        m.locks[i] ||
        m.holds[i] !== undefined ||
        w.crates.some((b) => pixelTile(b.x, b.y) === i) ||
        w.players.some((o) => Math.abs(o.x - coord(x)) < 11 && Math.abs(o.y - coord(y)) < 11)
      )
        return false;
    }
    for (const i of cells)
      if (this.d.tiles[i] === this.post.area) {
        m.locks[i] = key;
        crowd[i] = -1;
      }
    return true;
  }
  unlock(key: number) {
    const m = this.post.data;
    for (const i in m.locks)
      if (m.locks[i] === key) {
        delete m.locks[i];
        if (this.game.crowd[+i] === -1 && m.holds[i] === undefined) this.game.crowd[+i] = 0;
      }
  }
  reply(from: number, key: number, yes: boolean) {
    const job = this.post.data.jobs[key];
    if (!job || !job.waiting.includes(from)) return;
    job.waiting.splice(job.waiting.indexOf(from), 1);
    if (!yes) job.rejected = true;
    if (!job.waiting.length) this.fund(job);
  }
  // Use local planks first. Ask only areas reporting spare wood, in
  // parallel and for at most the missing amount. A busy donor may have
  // spent its share already. Allow one retry with different donors.
  private fund(job: Build) {
    if (job.rejected) return this.finish(job);
    const m = this.post.data;
    const local = Math.min(job.cost - job.reserved, m.coins);
    m.coins -= local;
    job.reserved += local;
    let need = job.cost - job.reserved;
    if (!need || job.retry || !this.space) return this.finish(job);
    job.retry = job.donors.length > 0;
    const home = this.post.area;
    const offers = [];
    for (const [area, hint] of this.space.entries()) {
      const spare = offeredPlanks(hint);
      if (!spare || area === home || job.donors.includes(area)) continue;
      const rank =
        Math.min(need, spare) * 4 +
        Number(this.d.linked(home, area)) * 2 +
        mix(area ^ mix(job.key)) / 0x100000000;
      offers.push({ area, spare, rank });
    }
    offers.sort((a, b) => b.rank - a.rank);
    if (offers.reduce((n, o) => n + o.spare, 0) < need) return this.finish(job);
    for (const { area, spare } of offers) {
      const n = Math.min(need, spare);
      job.waiting.push(area);
      job.donors.push(area);
      this.post.post(area, { k: "borrow", key: job.key, need: n });
      need -= n;
      if (!need) break;
    }
  }
  borrow(from: number, key: number, need: number) {
    if (key % this.d.layout.regions.length !== from) throw Error("Invalid plank request");
    const m = this.post.data,
      n = Math.min(m.coins, need);
    m.coins -= n;
    this.post.post(from, { k: "pledge", key, n });
  }
  pledge(from: number, key: number, n: number) {
    const job = this.post.data.jobs[key];
    if (!job || !job.waiting.includes(from) || !job.donors.includes(from) || job.reserved + n > job.cost)
      throw Error("Invalid plank reply");
    job.reserved += n;
    job.waiting.splice(job.waiting.indexOf(from), 1);
    if (!job.waiting.length) this.fund(job);
  }
  private finish(job: Build) {
    const { key, project: p, cost, reserved, repair, rejected } = job;
    const { who, x, y, kind, vertical } = p;
    const m = this.post.data;
    const b = this.game.barriers[tile(x, y)];
    const item = equipment[kind];
    const valid = repair ? b && !b.fuse && b.kind === kind && b.hp < item.hp : !b;
    const at = { who, x: coord(x), y: coord(y) };
    if (rejected || !valid || reserved < cost) {
      m.coins += reserved;
      this.error(
        who,
        rejected || !valid ? "Space blocked" : "Need " + cost + (cost === 1 ? " plank" : " planks"),
      );
    } else {
      m.spent += cost;
      if (repair && b) {
        b.hp = Math.min(item.hp, b.hp + item.repair);
        this.game.events.push({ ...at, type: "repair" });
      } else {
        this.game.place(x, y, vertical, kind, who);
        this.publish(this.game.w.walls[this.game.w.walls.length - 1], true);
        this.game.events.push({ ...at, type: "place", msg: "-" + cost });
      }
    }
    this.unlock(key);
    if (!repair) {
      const remote = new Set(wallCells(p).map((i) => this.d.tiles[i]));
      for (const a of remote) if (a !== this.post.area) this.post.post(a, { k: "release", key });
    }
    delete m.jobs[key];
  }
  publish(wall: Wall, present: boolean) {
    for (let i = 0; i < this.d.layout.regions.length; i++) {
      if (i === this.post.area || distance(this.d.layout.regions[i], wall.x, wall.y) > 2) continue;
      this.post.post(i, { k: "edge", tile: tile(wall.x, wall.y), wall: present ? { ...wall } : undefined });
    }
  }
}
