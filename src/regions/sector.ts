import { propAt, props, type Prop } from "../props.ts";
import { charge, aimX, aimY, diagonalStride } from "../charge.ts";
import { COLOSSUS, LASHER, center, occupy, canFitGiant, wideCells } from "../infected.ts";
import {
  Game,
  COLS,
  S,
  W,
  HZ,
  payload,
  type BlastKind,
  SPIKES,
  hitLimit,
  FLAMETHROWER,
  CRATE_TICKS,
  coord,
  grid,
  overlapsPlayer,
  WOOD_DROP,
  equipment,
  returnDefense,
  cleared,
  rocketPoint,
  canDrop,
  inCrateRange,
  crateTier,
  recordDrop,
  dropsCrate,
  living,
  type Player,
  type Zombie,
  type Wall,
  type Crate,
  type Command,
  type Frame,
  type Effect,
  type Gun,
  type Flame,
  type Impact,
} from "../game.ts";
import type { Sample } from "../wire.ts";
import { Directory, contains, distance, type Rect } from "./layout.ts";
import { Construction } from "./building.ts";
import { Waves, spawn } from "./waves.ts";
import {
  Mail,
  tile,
  occupiedPlayerTiles,
  pixelTile,
  tileCenter,
  type Action,
  type Copy,
  type Data,
  type Gift,
  type Letter,
  type Ray,
} from "./state.ts";

export const PLAYER_FRINGE = 10;
export type Fringe = {
  players: Player[];
  zombies: Zombie[];
  crates: Crate[];
  focus: number[];
  // Null until every nearby owner reports its first committed positions.
  spawnTiles?: ReadonlyMap<number, number[]> | null;
  space?: number[];
};
export const emptyFringe = (): Fringe => ({ players: [], zombies: [], crates: [], focus: [] });
const playerTile = (p: Player) => pixelTile(p.x, p.y);

// Only the entities in w are writable. Neighbor observations are never
// appended to w. They can influence collision checks or cause a message,
// but cannot be damaged, collected or used to spend someone else's stock.
export class Sector extends Game {
  readonly area: number;
  readonly bounds: Rect;
  readonly d: Directory;
  readonly m: Data;
  readonly mail: Mail;
  readonly works: Construction;
  readonly waves: Waves;
  private fringe = emptyFringe();
  private credit = 0;
  private blast = 0;
  private areaBlast = false;
  private boundaryZombies: Zombie[] = [];
  private origins = new Map<number, number>();
  private sentReport = false;
  private offered = -1;
  readonly stats = { arrivals: 0, departures: 0, shots: 0, remoteHits: 0, claims: 0 };
  constructor(area: number, d: Directory, copy: Copy) {
    super([], 0, copy.w);
    this.d = d;
    this.area = area;
    this.bounds = d.layout.regions[area];
    this.m = copy.m;
    this.blastProps = props.filter((p) => d.tiles[p.id] === area);
    for (const id of this.m.opened ?? []) this.openProp(propAt[id]!);
    this.mail = new Mail(area, this.m, this.w);
    this.works = new Construction(this, this.mail, d, (id, g) => this.give(id, g));
    this.waves = new Waves(this.w, this.mail, d);
    for (const wall of Object.values(this.m.edges)) this.indexWall(wall);
  }
  get copy(): Copy {
    return { w: this.w, m: this.m };
  }
  private local(id: number) {
    return this.w.players.find((p) => p.id === id);
  }
  private nearbyAreas(x: number, y: number, r: number, visit: (area: number) => void) {
    const rects = this.d.layout.regions;
    for (let i = 0; i < rects.length; i++)
      if (i !== this.area && distance(rects[i], grid(x), grid(y)) * S <= r + 2 * S) visit(i);
  }
  private give(who: number, gift: Gift) {
    if (!who || !this.d.seats.has(who)) return;
    const p = this.local(who);
    if (!p) {
      const area = this.m.next[who];
      if (area !== undefined && area !== this.area) this.mail.post(area, { k: "award", who, gift });
      return;
    }
    switch (gift.k) {
      case "credit":
        if (this.creditKills(p, gift.n)) this.events.push({ type: "barricade", x: p.x, y: p.y, who });
        return;
      case "placed":
        p.built++;
        return;
      case "refund":
        returnDefense(p, gift.kind);
        return;
      case "pickup":
        this.pickup(p, gift.x, gift.y);
        return;
      case "bite": {
        if (!p.health || p.inv) return;
        // Allow one step of movement in transit. A newly built second
        // row at the victim's side must still stop a delayed tentacle.
        if (gift.kind === LASHER) {
          if (!this.canLash(grid(gift.x), grid(gift.y), p, 4)) return;
        } else {
          const reach = gift.kind === COLOSSUS ? 3 * S + 4 : 22;
          if (Math.abs(p.x - gift.x) > reach || Math.abs(p.y - gift.y) > reach) return;
        }
        this.takeBite(p, gift.damage, gift.x, gift.y, gift.kind);
        return;
      }
      case "error":
        this.events.push({ who, type: "error", x: p.x, y: p.y, msg: gift.msg });
        return;
    }
  }
  occupiedByPlayer(x: number, y: number) {
    return super.occupiedByPlayer(x, y) || this.fringe.players.some((p) => overlapsPlayer(x, y, p.x, p.y));
  }
  build(p: Player, c: Command) {
    this.works.request(p, c);
  }
  remove(wall: Wall) {
    this.works.publish(wall, false);
    super.remove(wall);
  }
  snareFor(z: Zombie) {
    // A crossing isn't final until the destination accepts it. Never spend
    // the neighboring area's copy of a trap on a hit in transit.
    if (this.snares.size && this.d.at(z.x, z.y) === this.area) return super.snareFor(z);
  }
  protected bite(p: Player, damage: number, z: Zombie) {
    if (this.local(p.id) === p) super.bite(p, damage, z);
    else if (p.id > 0)
      this.mail.post(this.d.player(p), {
        k: "award",
        who: p.id,
        gift: {
          k: "bite",
          damage,
          x: center(z, "x"),
          y: center(z, "y"),
          ...(z.kind === LASHER || z.kind === COLOSSUS ? { kind: z.kind } : {}),
        },
      });
  }
  protected applyStrike(wall: Wall, z: Zombie, force: number, immediate: boolean) {
    const dst = this.d.at(wall.x, wall.y);
    this.credit = wall.who;
    if (dst === this.area) super.applyStrike(wall, z, force, immediate);
    else {
      this.mail.post(dst, { k: "strike", tile: tile(wall.x, wall.y), force });
      if (wall.kind === SPIKES) this.damageZombie(z, equipment[SPIKES].damage, this.local(wall.who));
    }
    this.credit = 0;
  }
  protected groundHit(at: number, by: number, stride = 0) {
    super.groundHit(at, by, stride);
    // Each owner handles only its own players. A stride entirely inside
    // this area costs no traffic, regardless of how many players it hits.
    const x = aimX(at),
      y = aimY(at),
      r = !stride ? charge.radius : diagonalStride(stride) ? 2 * S : charge.contact;
    const b = this.bounds;
    if (x - r >= b.left * S && x + r < b.right * S && y - r >= b.top * S && y + r < b.bottom * S) return;
    this.nearbyAreas(x, y, r, (to) => this.mail.post(to, { k: "crash", at, by, stride }));
  }
  protected removeCrate(index: number) {
    const c = this.w.crates[index];
    super.removeCrate(index);
    this.mail.post(0, { k: "spent", cell: pixelTile(c.x, c.y) });
  }
  protected collect(p: Player) {
    const n = this.w.crates.length;
    super.collect(p);
    if (n !== this.w.crates.length) return;
    // The crate owner checks an observed position from another owner. A
    // regular client never names the crate or claims its own reward.
    for (const b of this.fringe.crates) {
      if (!inCrateRange(p, b)) continue;
      this.mail.post(this.d.player(b), {
        k: "claim",
        who: p.id,
        x: p.x,
        y: p.y,
        cell: pixelTile(b.x, b.y),
        expires: b.end,
      });
      break;
    }
  }
  private claim(op: Extract<Action, { k: "claim" }>) {
    if (!this.d.seats.has(op.who)) return;
    const i = this.w.crates.findIndex((b) => pixelTile(b.x, b.y) === op.cell && b.end === op.expires);
    if (i < 0) return;
    const c = this.w.crates[i];
    if (c.end <= this.w.tick || !inCrateRange(op, c)) return;
    this.removeCrate(i);
    this.give(op.who, { k: "pickup", x: c.x, y: c.y });
    this.stats.claims++;
  }
  protected sharePack() {
    // One small ordered notification per area, independent of player count.
    this.mail.post(0, { k: "pack" });
  }
  // At most one proposal for each streak milestone per step. Area zero
  // checks spacing and cooldown for the whole arena, including other fights.
  protected rewards(z: Zombie, x: number, y: number) {
    const { w } = this;
    const tier = crateTier(w);
    const offer = w.tick * 3 + tier;
    if (this.offered === offer || !canDrop(w, w.crates.length, tier)) return;
    const lucky = !!tier || dropsCrate(w.seed, z.id, z.kind);
    if (w.kills !== 1 && !lucky) return;
    if (w.crates.some((c) => (x - c.x) ** 2 + (y - c.y) ** 2 < (3 * S) ** 2)) return;
    this.offered = offer;
    const cell = this.m.holds[z.from] === z.id ? z.from : pixelTile(x, y);
    this.mail.post(0, { k: "offer", cell, lucky, tier });
  }
  protected woodLoot(p: Prop) {
    this.mail.post(0, { k: "offer", cell: p.id, lucky: true, tier: WOOD_DROP });
  }
  private offer(area: number, cell: number, lucky: boolean, tier: number) {
    const b = this.m.ledger!,
      { w } = this;
    if (this.d.tiles[cell] !== area || !canDrop(w, b.supplies.length, tier)) return;
    if (tier === WOOD_DROP && (propAt[cell]?.id !== cell || propAt[cell]?.type !== "crates")) return;
    if (!lucky && (b.base > 0 || w.lastDrop !== undefined)) return;
    const { x, y } = tileCenter(cell);
    for (const other of b.supplies) {
      const o = tileCenter(other);
      if ((x - o.x) ** 2 + (y - o.y) ** 2 < (3 * S) ** 2) return;
    }
    b.supplies.push(cell);
    recordDrop(w, tier);
    this.mail.post(area, { k: "drop", cell, tier });
  }
  damageZombie(
    z: Zombie,
    damage: number,
    owner: Player | undefined,
    burst?: Impact,
    who = owner?.id ?? burst?.who ?? this.credit,
  ) {
    if (z.hp <= 0) return;
    if (this.blast) {
      const ids = (this.m.blasts[z.id] ??= []);
      if (ids.includes(this.blast)) return;
      ids.push(this.blast);
      if (ids.length > 16) ids.shift();
    }
    super.damageZombie(z, damage, owner, burst, who);
    if (who && !owner) {
      if (z.hp <= 0) this.give(who, { k: "credit", n: 1 });
    }
    if (z.hp <= 0) {
      // Knockback can start a crossing before a second hit in the same
      // step. There will be no destination to release the original cell.
      this.release(z.from, z.id);
      delete this.m.blasts[z.id];
      this.m.cap++;
    }
  }
  private detonate(op: Extract<Action, { k: "blast" }>, remote: boolean) {
    this.blast = op.token;
    this.areaBlast = true;
    const before = this.events.length;
    super.explode(op.hit, op.kind, op.friendlyFire);
    this.areaBlast = false;
    this.blast = 0;
    // The origin publishes the single shared audiovisual effect.
    if (remote && this.events.length > before && this.events[this.events.length - 1].type === "burst")
      this.events.pop();
  }
  explode(hit: Impact, kind: BlastKind, friendlyFire = this.w.friendlyFire) {
    // An area might have resumed with a different switch setting before
    // this blast arrives. Everyone uses the rule at the time of impact.
    const token = ++this.m.serial * this.d.layout.regions.length + this.area;
    const point = { who: hit.who, tx: hit.tx, ty: hit.ty };
    const op = { k: "blast", token, hit: point, kind, friendlyFire } as const;
    this.detonate(op, false);
    this.nearbyAreas(hit.tx, hit.ty, payload(kind).radius + S, (to) => this.mail.post(to, op));
  }
  protected nearby(x: number, y: number, r: number, turret = false) {
    const visible = super.nearby(x, y, r);
    // Turrets can see farther across the border than the collision strip.
    // Only the owner of the actual zombie can apply the hit.
    const remote = turret ? this.fringe.zombies : this.boundaryZombies;
    return this.areaBlast || !remote.length ? visible : visible.concat(remote);
  }
  private zombieOwner(z: Zombie) {
    const to = this.d.at(z.x, z.y);
    // A held tile can also belong to a crossing accepted by a neighbor
    // whose receipt has not reached us yet. Only hit the exact local object.
    if (to !== this.area && this.m.holds[z.from] === z.id && this.w.zombies.includes(z)) return this.area;
    return to;
  }
  protected shootProp(p: Prop, gun: Gun, who: number) {
    // A long vehicle or a pair of boxes can straddle an area boundary.
    // Send only a direct hit. Blasts already visit each affected owner.
    const to = this.d.tiles[p.id];
    if (to === this.area) super.shootProp(p, gun, who);
    else this.mail.post(to, { k: "propHit", id: p.id, gun, who });
  }
  protected clearScenery(p: Prop) {
    super.clearScenery(p);
    for (let i = 0; i < this.d.layout.regions.length; i++)
      if (i !== this.area) this.mail.post(i, { k: "opened", id: p.id });
  }
  protected turretHit(z: Zombie, who: number) {
    this.stats.shots++;
    const to = this.zombieOwner(z);
    if (to === this.area) super.turretHit(z, who);
    else this.mail.post(to, { k: "turret", z: z.id, x: z.x, y: z.y, who });
  }
  protected spray(flame: Flame, owner?: Player) {
    super.spray(flame, owner);
    this.stats.shots++;
    // Each area applies the same cone to its own targets.
    this.nearbyAreas(flame.x, flame.y, equipment[FLAMETHROWER].range, (to) =>
      this.mail.post(to, { k: "flame", flame }),
    );
  }
  // Clip a hitscan ray at each border. Only the next intersected owner
  // receives the unspent part. The narrow read-only strip catches shots
  // skimming a corner without sending every zombie to the shooter.
  shoot(p: Player, gun: Gun, ux: number, uy: number, pellet = false, preview?: Effect[]) {
    if (preview) return super.shoot(p, gun, ux, uy, pellet, preview);
    const end = this.shotRange(p, gun, ux, uy);
    const ray: Ray = {
      who: p.id,
      x: p.x,
      y: p.y,
      gun,
      ux,
      uy,
      start: 0,
      end,
      left: hitLimit(gun),
      skip: [],
    };
    const reach = this.cast(ray);
    this.events.push({
      type: "fire",
      who: p.id,
      x: p.x,
      y: p.y,
      tx: p.x + ux * reach,
      ty: p.y + uy * reach,
      gun,
      pellet,
    });
    this.stats.shots++;
  }
  private cast(ray: Ray): number {
    const { x, y, ux, uy, gun, who, start, end, left, skip } = ray;
    const b = this.bounds;
    const endX = ux === 0 ? Infinity : ((ux > 0 ? b.right : b.left) * S - x) / ux;
    const endY = uy === 0 ? Infinity : ((uy > 0 ? b.bottom : b.top) * S - y) / uy;
    const stop = Math.max(start, Math.min(endX, endY, end));
    const candidates = this.trace({ x, y }, ux, uy, end);
    const hits = this.hits(
      this.boundaryZombies.length ? candidates.concat(this.boundaryZombies) : candidates,
      x,
      y,
      ux,
      uy,
      stop,
      left,
      who,
      start,
      skip,
    );
    for (let i = hits.length - 1; i >= 0; i--) {
      const z = hits[i].target;
      if ("health" in z) {
        this.impact(z, this.local(who), gun, ux, uy);
        continue;
      }
      const to = this.zombieOwner(z);
      if (to === this.area) {
        this.credit = who;
        this.impact(z, this.local(who), gun, ux, uy);
        this.credit = 0;
      } else this.mail.post(to, { k: "impact", z: z.id, x: z.x, y: z.y, who, gun, ux, uy });
    }
    if (hits.length === left) return hits[left - 1].along;
    if (stop < end) {
      const next = this.d.at(grid(x + ux * (stop + 1e-5)), grid(y + uy * (stop + 1e-5)));
      if (next !== this.area) {
        // A neighbor may see the same zombies after they move or take knockback.
        const seen = skip.slice();
        for (const { target } of hits) if ("hp" in target) seen.push(target.id);
        this.mail.post(next, {
          k: "ray",
          ray: { ...ray, start: stop, left: left - hits.length, skip: seen },
        });
      }
    } else this.hitScenery(x + ux * end, y + uy * end, gun, who);
    return end;
  }
  private hit(op: Extract<Action, { k: "impact" | "turret" }>) {
    const z = this.w.zombies.find((z) => z.id === op.z);
    if (
      z &&
      z.hp > 0 &&
      Math.max(Math.abs(op.x - z.x), Math.abs(op.y - z.y)) <= (z.kind === COLOSSUS ? 2 : 1)
    ) {
      if (op.k === "turret") super.turretHit(z, op.who);
      else {
        this.credit = op.who;
        this.impact(z, this.local(op.who), op.gun, op.ux, op.uy);
        this.credit = 0;
      }
      this.stats.remoteHits++;
    } else if (!z) {
      const f = this.m.departed[op.z];
      if (f && f[1] > this.w.tick) this.mail.post(f[0], op);
    }
  }
  move(p: Player, c: Command) {
    const x = p.x,
      y = p.y;
    super.move(p, c);
    if (this.d.player(p) === this.area) return;
    // Players can overlap. Reserve the return tile for every crossing,
    // before knockback or this step's horde can fill it. The ordered
    // mailbox makes each acceptance or rejection release exactly once.
    this.origins.set(p.id, x + y * W);
    const held = pixelTile(x, y);
    this.m.holds[held] = (this.m.holds[held] ?? 0) - 1;
  }
  protected giantStep(z: Zombie, step: number) {
    // Only the destination knows which neighbors still need to move.
    if (this.d.tiles[step] !== this.area) this.shift(z, step);
    else super.giantStep(z, step);
  }
  shift(z: Zombie, i: number) {
    // At most one outstanding crossing per actor. Keep the original
    // return cell until the destination accepts or rejects the transfer.
    if (this.m.holds[z.from] === z.id || this.m.holds[i] !== undefined) return;
    super.shift(z, i);
    if (this.d.tiles[i] !== this.area) {
      for (const offset of z.kind === COLOSSUS ? wideCells : [0]) {
        this.m.holds[z.from + offset] = z.id;
        this.crowd[z.from + offset] = -1;
      }
    }
  }
  private release(cell: number, actor: number) {
    const held = this.m.holds[cell];
    if (actor < 0 && held < -1) {
      this.m.holds[cell]++;
      return;
    }
    if (actor < 0 ? held === -1 : held === actor) {
      for (const offset of actor > 0 ? wideCells : [0]) {
        const i = cell + offset;
        if (this.m.holds[i] !== held) continue;
        delete this.m.holds[i];
        if (this.crowd[i] === -1) this.crowd[i] = 0;
      }
    }
  }
  private blocked(i: number) {
    return this.terrain[i] || this.crowd[i] || this.barriers[i] || this.m.holds[i] !== undefined;
  }
  private arrive(from: number, op: Extract<Action, { k: "arrive" }>) {
    const p = op.p,
      m = this.m;
    if (!this.d.seats.has(p.id)) {
      if (op.back !== undefined) this.mail.post(from, { k: "free", cell: op.held, actor: -p.id });
      else this.release(op.held, -p.id);
      return;
    }
    if (this.local(p.id)) throw Error("Player already owned");
    if (op.back !== undefined) {
      if (this.blocked(playerTile(p))) {
        const back = { ...p, x: op.back % W, y: Math.floor(op.back / W) };
        m.next[p.id] = from;
        this.mail.post(from, { ...op, p: back, back: undefined, generation: op.generation + 1 });
        return;
      }
      this.mail.post(from, { k: "free", cell: op.held, actor: -p.id });
    } else this.release(op.held, -p.id);
    // A transfer across the wave boundary still earns exactly one refill.
    if (!op.rest && op.wave <= cleared(this.w)) this.refill(p, op.wave);
    this.catchUpPacks(p);
    this.w.players.push(p);
    this.w.players.sort((a, b) => a.id - b.id);
    m.next[p.id] = this.area;
    m.generations[p.id] = op.generation;
    if (op.sample !== undefined) m.samples[p.id] = op.sample;
    this.sentReport = true;
    this.stats.arrivals++;
  }
  private acceptZombie(from: number, op: Extract<Action, { k: "zombie" }>) {
    const z = op.z,
      i = tile(z.x, z.y);
    if (this.w.zombies.some((other) => other.id === z.id)) throw Error("Zombie already owned");
    if (op.back !== undefined) {
      const giant = z.kind === COLOSSUS;
      // The stride's hit travels before the giant on this same channel.
      // A player still being thrown must not bounce it back across the seam.
      const rushing =
        giant &&
        (z.charge?.phase === "rush" ||
          z.charge?.phase === "dazed" ||
          (z.charge?.phase === "cooldown" && z.charge.turns === charge.cooldown));
      const free = (cell: number) =>
        this.d.tiles[cell] === this.area &&
        !this.terrain[cell] &&
        !this.barriers[cell] &&
        this.m.holds[cell] === undefined &&
        (rushing || !this.w.players.some((p) => playerTile(p) === cell));
      const small = giant && canFitGiant(i, free) ? this.displaced(i) : undefined;
      if (giant ? !small : !free(i) || this.crowd[i]) {
        const back = { ...z, x: op.back % COLS, y: Math.floor(op.back / COLS), from: op.back };
        this.mail.post(from, { ...op, z: back, back: undefined });
        this.m.departed[z.id] = [from, this.w.tick + HZ];
        return;
      }
      if (small?.length) {
        // Deliver displaced actors to the four reserved cells BEFORE
        // releasing the giant's hold on the same ordered channel.
        if (op.back !== z.from || !canFitGiant(op.back, (cell) => this.d.tiles[cell] === from))
          throw Error("Invalid giant return cells");
        for (const other of small) {
          this.w.zombies.splice(this.w.zombies.indexOf(other), 1);
          this.shove(other, op.back - i);
          this.mail.post(from, { k: "zombie", z: other, age: 0, stamps: this.m.blasts[other.id] });
          this.m.departed[other.id] = [from, this.w.tick + HZ];
          delete this.m.blasts[other.id];
        }
      }
      this.mail.post(from, { k: "free", cell: op.back, actor: z.id });
    } else this.release(i, z.id);
    z.moved = this.w.tick - op.age;
    occupy(this.crowd, z);
    this.w.zombies.push(z);
    delete this.m.departed[z.id];
    if (op.stamps) this.m.blasts[z.id] = op.stamps;
  }
  private depart() {
    const { w, m } = this;
    for (let i = w.players.length - 1; i >= 0; i--) {
      const p = w.players[i],
        to = this.d.player(p);
      if (to === this.area) continue;
      const back = this.origins.get(p.id)!;
      const held = pixelTile(back % W, Math.floor(back / W));
      const generation = (m.generations[p.id] ?? 0) + 1;
      m.next[p.id] = to;
      this.mail.post(to, {
        k: "arrive",
        p: { ...p },
        back,
        held,
        sample: m.samples[p.id],
        generation,
        wave: w.wave,
        rest: !!w.intermission,
      });
      delete m.samples[p.id];
      delete m.generations[p.id];
      w.players.splice(i, 1);
      this.sentReport = true;
      this.stats.departures++;
    }
    for (let i = w.zombies.length - 1; i >= 0; i--) {
      const z = w.zombies[i],
        to = this.d.at(z.x, z.y);
      if (to === this.area) continue;
      const back = z.from;
      m.holds[back] = z.id;
      this.mail.post(to, { k: "zombie", z: { ...z }, back, age: w.tick - z.moved, stamps: m.blasts[z.id] });
      m.departed[z.id] = [to, w.tick + HZ];
      delete m.blasts[z.id];
      w.zombies.splice(i, 1);
    }
    for (let i = w.rockets.length - 1; i >= 0; i--) {
      const r = w.rockets[i],
        to = this.d.player(rocketPoint(r, w.tick));
      if (to === this.area) continue;
      this.mail.post(to, { k: "rocket", r: { ...r }, tick: w.tick });
      w.rockets.splice(i, 1);
    }
  }
  private apply = (from: number, op: Action) => {
    const { w, m, mail, works, waves } = this;
    switch (op.k) {
      case "spawn":
        return this.enter(op.who, op.left);
      case "arrive":
        return this.arrive(from, op);
      case "zombie":
        return this.acceptZombie(from, op);
      case "free":
        return this.release(op.cell, op.actor);
      case "rocket": {
        const dt = w.tick - op.tick;
        w.rockets.push({ ...op.r, start: op.r.start + dt, end: op.r.end + dt });
        return;
      }
      case "award":
        return this.give(op.who, op.gift);
      case "ray":
        this.cast(op.ray);
        return;
      case "propHit":
        if (this.d.tiles[op.id] !== this.area) throw Error("Wrong prop owner");
        return super.shootProp(propAt[op.id]!, op.gun, op.who);
      case "opened":
        if (this.d.tiles[op.id] !== from) throw Error("Invalid prop opening");
        if (this.terrain[op.id]) {
          (m.opened ??= []).push(op.id);
          this.openProp(propAt[op.id]!);
        }
        return;
      case "turret":
      case "impact":
        return this.hit(op);
      case "flame":
        return super.spray(op.flame, this.local(op.flame.who));
      case "blast":
        return this.detonate(op, true);
      case "offer":
        return this.offer(from, op.cell, op.lucky, op.tier);
      case "drop": {
        if (from !== 0 || this.d.tiles[op.cell] !== this.area) throw Error("Invalid crate grant");
        if (this.structureAt(op.cell)) {
          mail.post(0, { k: "spent", cell: op.cell });
          return;
        }
        w.crates.push({ ...tileCenter(op.cell), end: w.tick + CRATE_TICKS });
        if (this.area !== 0) recordDrop(w, op.tier);
        return;
      }
      case "spent": {
        const supplies = m.ledger!.supplies;
        if (this.d.tiles[op.cell] !== from) throw Error("Invalid crate release");
        const i = supplies.indexOf(op.cell);
        if (i >= 0) supplies.splice(i, 1);
        return;
      }
      case "claim":
        return this.claim(op);
      case "construct":
        return works.start(op.who, op.x, op.y, op.reserved, op.c);
      case "pack":
        if (this.area === 0) {
          for (let i = 1; i < this.d.layout.regions.length; i++) mail.post(i, { k: "pack" });
        } else if (from !== 0) throw Error("Invalid team ammo grant");
        return super.sharePack();
      case "edge": {
        const before = m.edges[op.tile];
        if (before) this.indexWall(before, false);
        if (op.wall) {
          this.indexWall(op.wall);
          m.edges[op.tile] = op.wall;
        } else delete m.edges[op.tile];
        return;
      }
      case "crash":
        return super.groundHit(op.at, op.by, op.stride);
      case "strike": {
        const b = this.barriers[op.tile];
        if (b && tile(b.x, b.y) === op.tile && this.d.at(b.x, b.y) === this.area) this.pressure(b, op.force);
        return;
      }
      case "count":
        return waves.counted(from, op.report);
      case "budget":
        waves.budget(op);
        if (op.fresh) {
          if (op.wave > 1) for (const p of w.players) this.refill(p, op.wave - 1);
          this.events.push({ type: "wave", x: 0, y: 0 });
        }
        return;
      case "rehome":
        // Free capacity expires at the wave boundary. A delayed donation
        // has no spawn IDs and cannot add to the following wave's cap.
        if (!op.count && op.wave < w.wave) return;
        if (op.wave !== w.wave) throw Error("Expired spawn tickets");
        if (op.count > 0) m.ids.unshift([op.next, op.ordinal, op.count, op.hops]);
        m.cap += op.slots;
        w.spawning += op.count;
        if (w.spawning === op.count) w.countdown = 0;
        return;
      case "drain":
        m.drain = op.revision;
        return;
      case "ready":
        return waves.ready(from, op.revision);
      case "check":
        return waves.check(op.check, op.count);
      case "checked":
        return waves.checked(from, op.check, op.down);
      case "end":
        w.over = true;
        return;
    }
  };
  private prepare(fringe: Fringe) {
    this.fringe = fringe;
    const { w, m } = this;
    this.crowd.fill(0);
    for (const z of w.zombies) occupy(this.crowd, z);
    for (const i in m.holds) if (!this.crowd[+i]) this.crowd[+i] = -1;
    this.boundaryZombies = [];
    for (const z of fringe.zombies) {
      if (contains(this.bounds, z.x, z.y) || distance(this.bounds, z.x, z.y) > 3) continue;
      occupy(this.crowd, z);
      this.boundaryZombies.push(z);
    }
    for (const i in m.departed) if (m.departed[i][1] <= w.tick) delete m.departed[i];
  }
  private targets() {
    const list = living(this.w);
    const seen = new Set(list.map((p) => p.id));
    for (const p of this.fringe.players) if (p.health && !seen.has(p.id)) list.push(p);
    const empty = !list.length;
    if (empty || this.turrets.size) {
      // When a turret competes with a distant player, use the occupied
      // tiles already shared for spawning. Nearby players have exact poses.
      const hint = (i: number) => {
        if (i < 0 || this.d.tiles[i] === this.area) return;
        if (!empty && distance(this.bounds, i % COLS, Math.floor(i / COLS)) <= PLAYER_FRINGE) return;
        list.push({ ...tileCenter(i), health: 1, id: 0, inv: 1 } as Player);
      };
      for (const [area, focus] of this.fringe.focus.entries()) {
        const tiles = this.turrets.size && this.fringe.spawnTiles?.get(area);
        if (tiles) for (const i of tiles) hint(i);
        else hint(focus);
      }
    }
    return list;
  }
  // Applying pending mail is also used during recovery. It consumes no
  // extra movement steps and never grants another shot or another spawn.
  receive(incoming: Letter[], fringe = emptyFringe()) {
    this.prepare(fringe);
    this.mail.receive(incoming, this.apply);
    this.mail.flush(this.apply);
    this.resolveBursts();
    this.w.zombies = this.w.zombies.filter((z) => z.hp > 0);
  }
  settle() {
    this.mail.flush(this.apply);
    this.depart();
  }
  run(inputs: Frame | (() => Frame), incoming: Letter[] = [], fringe = emptyFringe()) {
    this.events = [];
    this.receive(incoming, fringe);
    if (this.w.over) return;
    // A transfer received this step can already have controls waiting.
    // Only the area which accepted the player may apply them.
    const frame = typeof inputs === "function" ? inputs() : inputs;
    const { w, m } = this;
    this.origins.clear();
    for (const p of w.players) {
      const c = frame[p.id] as Sample | undefined;
      if (c?.sample !== undefined) m.samples[p.id] = c.sample;
      if (m.drain && c) frame[p.id] = { ...c, fire: 0, action: c.action === 3 ? 0 : c.action };
    }
    this.advancePlayers(frame, w.players.concat(fringe.players));
    this.mail.flush(this.apply);
    if (w.wave && !w.intermission) {
      const targets = this.targets();
      if (fringe.spawnTiles !== null && --w.countdown <= 0) {
        const tiles = occupiedPlayerTiles(fringe.spawnTiles ? w.players : targets, m);
        if (fringe.spawnTiles) for (const nearby of fringe.spawnTiles.values()) tiles.push(...nearby);
        spawn(
          w,
          this.mail,
          this.d,
          tiles,
          this.crowd,
          this.barriers,
          this.terrain,
          fringe.space ?? [],
          (n) => this.random(n),
          (i, id, ordinal, kind) => this.spawnAt(i, id, ordinal, kind),
        );
      }
      // Finish a committed lane even if its target leaves the area.
      if (
        w.zombies.length &&
        (targets.length || this.turrets.size || this.snares.size || w.zombies.some((z) => z.charge))
      ) {
        this.horde(undefined, targets);
        w.zombies = w.zombies.filter((z) => z.hp > 0);
      }
    }
    this.settle();
    this.waves.report(this.sentReport);
    this.sentReport = false;
    this.mail.flush(this.apply);
    this.waves.tick();
    this.mail.flush(this.apply);
  }
  join(id: number, area: number, defer = false) {
    this.m.next[id] = area;
    if (!defer && this.area === area) this.enter(id);
    this.waves.admit();
    this.mail.flush(this.apply);
    return true;
  }
  // The host's camp may sit in a very small region. The next owner can
  // accept an arrival without the room inspecting a single map tile.
  enter(id: number, left = this.d.layout.regions.length) {
    if (!this.d.seats.has(id) || this.local(id) || this.w.over) return;
    const { w, m } = this;
    const { peak, spawning, countdown } = w;
    const ok = this.addPlayer(id, (x, y) => {
      if (!contains(this.bounds, x, y) || m.holds[tile(x, y)] !== undefined) return false;
      return !this.fringe.players.some((p) => Math.abs(p.x - coord(x)) < S && Math.abs(p.y - coord(y)) < S);
    });
    w.peak = peak;
    w.spawning = spawning;
    w.countdown = countdown;
    if (ok) {
      m.next[id] = this.area;
      this.sentReport = true;
      return;
    }
    if (left <= 1) throw Error("No spawn cell");
    const next = (this.area + 1) % this.d.layout.regions.length;
    m.next[id] = next;
    this.mail.post(next, { k: "spawn", who: id, left: left - 1 });
  }
  drop(id: number) {
    this.waves.cancelCheck();
    this.w.players = this.w.players.filter((p) => p.id !== id);
    delete this.m.samples[id];
    delete this.m.next[id];
    delete this.m.generations[id];
    this.sentReport = true;
  }
}
