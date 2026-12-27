import { HZ, grid, W, H, type Frame, type Effect } from "../game.ts";
import { combatEffects } from "../effects.ts";
import { InputBuffer } from "../input-buffer.ts";
import { MAX_PLAYERS } from "../session.ts";
import { encodeInput, decodeInput, type Sample } from "../wire.ts";
import { intersects, requiredSaves, type Directory } from "./layout.ts";
import { SPAWN_MAX } from "../spawn.ts";
import { Reader, Writer } from "./codec.ts";
import { writeLetters, readLetters } from "./events.ts";
import { packStage, readStage, PAGES, type Patch } from "./scene.ts";
import { Viewer, Publisher, Access, camera, type LocalView, type Stream } from "./interest.ts";
import { Journal, Standby, WINDOW, type Commit, type Location } from "./journal.ts";
import { score, MAX_HINT, type Score, type Copy, type Letter } from "./state.ts";
import { Sector } from "./sector.ts";
import { MAP_INTERVAL, mapTiles, readMap, writeMap, trackActions, type Activity } from "./minimap.ts";
import type { Screen } from "./thread-protocol.ts";
import { sealed, type Preview } from "./resize.ts";

const INPUT = 1,
  WATCH = 2,
  VIEW = 3,
  TOTAL = 4;
const REPLICA = 5,
  SAVED = 6,
  MAIL = 7,
  COMMAND = 8,
  HERE = 9,
  FOLLOW = 10,
  PUBLISH = 11,
  TALLY = 12,
  ROUTE = 13,
  FAN = 14,
  APPROACH = 15,
  EARLY = 16,
  REUSE = 17,
  CYCLE = 18,
  OBSERVE = 19,
  LIVING = 20,
  RESCUE = 21,
  SPAWN_TILES = 22,
  MINIMAP = 23;
export const traffic = [
  "",
  "input",
  "camera",
  "view",
  "score",
  "replica",
  "saved",
  "events",
  "command",
  "handoff",
  "interest",
  "neighbor",
  "totals",
  "forward",
  "multicast",
  "approach",
  "early",
  "saved pages",
  "spectate",
  "spectator interest",
  "living players",
  "rescue markers",
  "spawn tiles",
  "minimap",
];
type Bytes = Uint8Array<ArrayBuffer>;
export type RuntimePort = {
  // A background coordinator serves its own player through the same
  // binary camera feed as a remote player. Never clone the simulation.
  local?: (data: Bytes) => void;
  // With no other browser in the room, the page is the only place
  // that can keep a synchronous checkpoint while the worker unloads.
  localReplica?: (data: Bytes) => void;
  busyViewer?: (id: number) => boolean;
  send: (id: number, bytes: Bytes, urgent: boolean) => void;
  view: (v: LocalView) => void;
  screen: () => Screen;
};
const write = (k: number) => new Writer().byte(k);
const samePage = new Uint8Array(0);
function streamData(k: number, s: Stream, index?: number) {
  const b = write(k);
  if (index !== undefined) b.uint(index);
  b.byte(s.area).uint(s.wave).uint(s.rest);
  packStage(b, s);
  return b.done();
}
function readStream(r: Reader): Stream {
  const area = r.byte(),
    wave = r.uint(),
    rest = r.uint();
  const data = readStage(r);
  r.end();
  return { area, wave, rest, ...data };
}
function writeScore(k: number, s: Score) {
  return write(k)
    .uint(s.wave)
    .uint(s.peak)
    .uint(s.count)
    .uint(s.kills)
    .uint(s.left)
    .uint(s.endedAt ?? 0);
}
function readScore(r: Reader): Score {
  const score = {
    wave: r.uint(),
    peak: r.uint(),
    count: r.uint(),
    kills: r.uint(),
    left: r.uint(),
  };
  const endedAt = r.uint();
  return endedAt ? { ...score, over: true, endedAt } : { ...score, over: false };
}
function after(sample: number | undefined, ack: number | undefined) {
  return (
    sample !== undefined &&
    (ack === undefined || (((sample - ack) & 65535) > 0 && ((sample - ack) & 65535) < 32768))
  );
}

// A viewer consumes the exact same stream from a data channel or
// from this browser's own coordinator. Only a TOTAL updates the score.
export function receiveView(view: Viewer, data: Uint8Array) {
  const r = new Reader(data);
  switch (r.byte()) {
    case VIEW:
      view.receive(r);
      return;
    case TOTAL: {
      const team = readScore(r);
      r.end();
      view.summary(team);
      return team;
    }
    default:
      throw Error("Invalid client packet");
  }
}

export const runtimeStats = () => ({
  steps: 0,
  commits: 0,
  stalls: 0,
  forwarded: 0,
  frames: 0,
  late: 0,
  discarded: 0,
  clientInputs: 0,
  redirected: 0,
  traffic: new Array<number>(traffic.length).fill(0),
  deltas: 0,
  replicated: 0,
  remoteActions: 0,
  transferBytes: 0,
  peakWindow: 0,
  receivedBytes: 0,
  sentBytes: 0,
  peakPlayers: 0,
  peakZombies: 0,
  zombies: 0,
  kills: 0,
});

type Path = { area: number; generation: number; next?: number };
type Input = { generation: number; buffer: InputBuffer; expires?: number; replay?: boolean };

// A runtime is one real browser. The room code is deliberately absent.
// Only its control plane can set up routes, change the directory or grant
// time on the clock. All packets below travel over gameplay data channels.
export class Runtime {
  readonly id: number;
  readonly d: Directory;
  readonly worker: number;
  readonly service: number;
  readonly view: Viewer;
  readonly copies = new Map<number, Standby>();
  private readonly saved = new Map<number, number>();
  readonly journal = new Journal();
  readonly sector?: Sector;
  private readonly port: RuntimePort;
  private readonly access?: Access;
  private readonly publisher?: Publisher;
  private references?: { index: number; saved: Set<Patch>; backups: number[] };
  private readonly route = new Map<number, Path>();
  private readonly history = new Map<number, Sample[]>();
  private readonly controls = new Map<number, Input>();
  private readonly guests = new Set<number>();
  private inbox: Letter[] = [];
  private focus: number[];
  private readonly spawnPeers: number[] = [];
  private readonly spawnTiles = new Map<number, number[]>();
  private sentTiles?: number[];
  private nextMap = 0;
  private mapWave = -1;
  private recent = new Map<number, Activity>();
  private space: number[];
  private lastTally?: Commit["summary"];
  private team?: Score;
  private lastSummary = "";
  private reported = -Infinity;
  private effects: Effect[] = [];
  private staged = 0;
  private published = 0;
  private started = false;
  private dirty = false;
  private stopped = false;
  private lastSeal = 0;
  private width = 0;
  private height = 0;
  private wider = false;
  private bird = false;
  readonly stats = runtimeStats();
  constructor(d: Directory, id: number, port: RuntimePort, copy?: Copy) {
    this.d = d;
    this.id = id;
    this.port = port;
    this.focus = d.layout.regions.map(() => -1);
    this.space = d.layout.regions.map(() => 0);
    this.worker = d.layout.workers.indexOf(id);
    this.service = d.seats.get(id)!;
    this.view = new Viewer(id);
    if (this.worker < 0) return;
    const self = this.worker;
    for (const [to, via] of d.seats) if (via === self) this.guests.add(to);
    this.access = new Access(d, self, {
      busyViewer: (to) => to !== id && !!this.port.busyViewer?.(to),
      request: (area, mask) => this.send(area, write(FOLLOW).raw(mask).done()),
      observe: (peer, targets) => {
        const out = write(OBSERVE).byte(targets ? 1 : 0);
        if (targets) for (const id of targets) out.uint(id);
        this.send(peer, out.done());
      },
      rescue: (changes) => {
        if (d.layout.workers.length === 1) return;
        const out = write(RESCUE);
        for (const [id, p] of changes) out.uint(id).uint(p ? 1 + p.x + p.y * W : 0);
        this.multicast(
          d.layout.workers.map((_, i) => i),
          out.done(),
        );
      },
      report: (peer, changes) => {
        const out = write(LIVING);
        for (const [id, page] of changes) out.uint(id).uint(page);
        this.send(peer, out.done());
      },
      deliver: (to, encode) => this.client(to, encode(VIEW), true),
    });
    for (let i = 0; i < d.layout.regions.length; i++)
      if (d.backups(i).includes(self)) this.copies.set(i, new Standby());
    if (self >= d.layout.regions.length) return;
    if (!copy) throw Error("Missing authoritative copy");
    this.sector = new Sector(self, d, copy);
    const regions = d.layout.regions;
    for (let i = 0; i < regions.length; i++)
      if (i !== self && intersects(regions[self], regions[i], SPAWN_MAX)) this.spawnPeers.push(i);
    this.publisher = new Publisher(d, self, (to, s) => this.distribute(to, s));
  }
  begin() {
    if (this.started) return;
    this.started = true;
    this.screen();
    if (this.sector) this.save(true);
  }
  private packet(to: number, data: Bytes, urgent = false) {
    this.stats.traffic[data[0]] += data.length;
    this.stats.sentBytes += data.length;
    const tag = data[0] === ROUTE ? data[3] : data[0];
    // Send direct player input, confirmed views and backup receipts now.
    // On the larger routed graph, give concurrent updates to the same
    // neighbor up to 8 ms to share a packet. Keep the priority across hops.
    const immediate =
      tag === INPUT || tag === APPROACH || tag === EARLY || tag === REPLICA || tag === SAVED || tag === HERE;
    const shared = tag === COMMAND || tag === REUSE || tag === PUBLISH || tag === MAIL || tag === FAN;
    this.port.send(to, data, urgent || immediate || (this.d.mesh && shared));
  }
  // Addresses on the gameplay graph are worker numbers, not player IDs.
  // Routing is deterministic. A client cannot address a worker directly.
  private send(to: number, bytes: Bytes) {
    if (this.worker < 0 || to < 0 || to >= this.d.layout.workers.length) throw Error("Bad route");
    if (to === this.worker) return this.handle(to, bytes);
    const via = this.d.via(this.worker, to);
    if (via !== to)
      this.packet(this.d.layout.workers[via], write(ROUTE).byte(this.worker).byte(to).raw(bytes).done());
    else this.packet(this.d.layout.workers[to], bytes);
  }
  // Many cameras watch the same pages. Group matching updates by the
  // next physical hop. Send a shared first leg once and split it only
  // where the routes diverge, preserving per-source ordered delivery.
  private distribute(targets: number[], s: Stream) {
    if (targets.includes(this.worker)) {
      this.access!.receive(s);
      if (targets.length === 1) return;
    }
    const ref = this.references;
    // A standby already has every unmodified page delta. Use a short
    // reference only for identical changes. Keep projected player rows,
    // new subscriptions and cosmetic events in the ordinary view format.
    if (ref && s.patches.length && targets.some((to) => ref.backups.includes(to))) {
      let size = 0;
      const patches = s.patches.map((p) => {
        if (!ref.saved.has(p) || p.full) return p;
        size += p.data.length;
        return { ...p, data: samePage };
      });
      if (size > 5) {
        // A standby forwarding the same update already shares the first
        // hop with other viewers. Keep that multicast together.
        const direct = ref.backups.filter(
          (to) =>
            targets.includes(to) &&
            !targets.some((other) => other !== to && this.d.via(this.worker, other) === to),
        );
        if (direct.length) {
          const bytes = streamData(REUSE, { ...s, patches }, ref.index);
          for (const to of direct) this.send(to, bytes);
          targets = targets.filter((to) => to !== this.worker && !direct.includes(to));
          if (!targets.length) return;
        }
      }
    }
    this.multicast(targets, streamData(PUBLISH, s));
  }
  private multicast(targets: number[], bytes: Bytes) {
    const peers = new Map<number, number[]>();
    for (const to of targets) {
      if (to === this.worker) continue;
      const via = this.d.via(this.worker, to),
        prior = peers.get(via);
      if (prior) prior.push(to);
      else peers.set(via, [to]);
    }
    for (const [via, tos] of peers) {
      if (tos.length === 1) {
        this.send(tos[0], bytes);
        continue;
      }
      const b = write(FAN).byte(tos.length);
      for (const to of tos) b.byte(to);
      this.packet(this.d.layout.workers[via], b.raw(bytes).done());
    }
  }
  private fan(from: number, data: Uint8Array) {
    const n = data[1],
      workers = this.d.layout.workers;
    const tag = data[2 + n];
    const valid =
      tag === TALLY
        ? from === 0
        : tag === RESCUE ||
          ((tag === SPAWN_TILES || tag === MINIMAP) && from < this.d.layout.regions.length) ||
          (tag === PUBLISH && data[3 + n] === from && from < this.d.layout.regions.length);
    if (n < 2 || n >= workers.length || !valid) throw Error("Invalid multicast");
    const targets = new Set(data.subarray(2, 2 + n));
    if (targets.size !== n) throw Error("Duplicate subscription");
    for (const to of targets)
      if (to >= workers.length || to === from || this.d.via(from, to) !== this.worker)
        throw Error("Incorrect page route");
    const payload = data.subarray(2 + n);
    for (const to of targets) {
      if (to === this.worker) {
        this.handle(from, payload);
        continue;
      }
      this.stats.forwarded++;
      this.packet(workers[to], write(ROUTE).byte(from).byte(to).raw(payload).done());
    }
  }
  private client(id: number, data: Bytes, urgent = false) {
    if (id === this.id) return this.port.local ? this.port.local(data) : this.consumer(data);
    this.packet(id, data, urgent);
  }
  private upstream(data: Bytes) {
    if (this.worker >= 0) return this.request(this.id, data);
    this.packet(this.d.layout.workers[this.service], data);
  }
  private screen() {
    const [width, height, wider = false, bird = false] = this.port.screen();
    if (width === this.width && height === this.height && wider === this.wider && bird === this.bird) return;
    this.width = width;
    this.height = height;
    this.wider = wider;
    this.bird = bird;
    // The top two bits request a prediction margin and bird view. Neither
    // can move the camera or subscribe it to another camp's simulation.
    this.upstream(
      new Uint8Array([WATCH, width & 255, (width >> 8) | (wider ? 128 : 0) | (bird ? 64 : 0), height & 255, height >> 8]),
    );
  }
  mute(id: number) {
    if (!this.access || !this.guests.has(id)) return;
    this.access.mute(id);
  }
  requestView() {
    if (this.worker >= 0) return;
    this.view.reset(this.id);
    this.width = this.height = 0;
    this.screen();
  }
  private consumer(data: Uint8Array) {
    this.team = receiveView(this.view, data) ?? this.team;
  }
  submit(c: Sample) {
    if (this.started) this.upstream(write(INPUT).raw(encodeInput(c)).done());
  }
  spectate(direction: -1 | 1) {
    if (this.started) this.upstream(new Uint8Array([CYCLE, direction === 1 ? 1 : 0]));
  }
  private request(id: number, data: Uint8Array) {
    if (!this.access || !this.guests.has(id)) return;
    if (data[0] === CYCLE && data.length === 2 && data[1] <= 1)
      return this.access.cycle(id, data[1] ? 1 : -1);
    if (data[0] === WATCH && data.length === 5) {
      if (
        !this.access.resize(id, data[1] | ((data[2] & 63) << 8), data[3] | (data[4] << 8), !!(data[2] & 128), !!(data[2] & 64))
      )
        return;
      if (this.access.unmute(id) && this.team) this.client(id, writeScore(TOTAL, this.team).done());
      return;
    }
    if (data[0] !== INPUT || data.length !== 9) return;
    const c = decodeInput(data.subarray(1));
    if (!c) return;
    let history = this.history.get(id);
    if (!history) this.history.set(id, (history = []));
    if (history.length && !after(c.sample, history[history.length - 1].sample)) return;
    history.push(c);
    if (history.length > HZ) history.shift();
    this.stats.clientInputs++;
    const path = this.route.get(id);
    if (path?.next !== undefined)
      this.send(
        path.next,
        write(EARLY)
          .uint(id)
          .uint(path.generation + 1)
          .raw(data.subarray(1))
          .done(),
      );
    else if (path)
      this.send(path.area, write(COMMAND).uint(id).uint(path.generation).raw(data.subarray(1)).done());
  }
  private found(area: number, location: Location) {
    const { id, generation, x, y, sample } = location;
    if (!this.guests.has(id) || (this.route.get(id)?.generation ?? -1) >= generation) return;
    this.route.set(id, { area, generation });
    this.access?.locate(id, area, generation, x, y);
    this.replay(id, area, generation, sample, COMMAND);
  }
  // An owner can tell the view peer where to queue controls before its
  // backup has answered. This hint never changes a camera, grants an
  // area ownership or confirms that a move happened.
  private approach(from: number, r: Reader) {
    const id = r.uint(0xffffffff),
      next = r.byte(),
      generation = r.uint(),
      sample = r.int();
    r.end();
    const path = this.route.get(id);
    if (
      !path ||
      path.area !== from ||
      path.generation + 1 !== generation ||
      path.next !== undefined ||
      next === from ||
      next >= this.d.layout.regions.length ||
      sample < -1 ||
      sample > 65535
    )
      return;
    path.next = next;
    this.replay(id, next, generation, sample < 0 ? undefined : sample, EARLY);
  }
  private replay(id: number, area: number, generation: number, sample: number | undefined, tag: number) {
    // Replaying on confirmation also covers a missed hint or a rejected
    // transfer. The input sequence prevents a second tap on the new owner.
    const queued = this.history.get(id)?.filter((c) => after(c.sample, sample)) ?? [];
    if (!queued.length) return;
    const b = write(tag).uint(id).uint(generation);
    for (const c of queued) b.raw(encodeInput(c));
    this.send(area, b.done());
    this.stats.redirected += queued.length;
  }
  private push(from: number, r: Reader, early = false) {
    const id = r.uint(0xffffffff),
      generation = r.uint();
    const m = this.sector?.m;
    if (!m || this.d.seats.get(id) !== from || !r.remaining || r.remaining > 8 * HZ || r.remaining % 8)
      return;
    const owned = m.next[id] === this.worker;
    if (owned ? generation !== (m.generations[id] ?? 0) : !early || !generation) return;
    let input = this.controls.get(id);
    if (input && input.generation > generation) return;
    if (!input || input.generation !== generation) {
      input = { generation, buffer: new InputBuffer() };
      this.controls.set(id, input);
    }
    // The usual three-command buffer is also a hard limit on an early
    // stream. An abandoned arrival must not retain controls indefinitely.
    if (!owned) input.expires = this.sector!.w.tick + HZ;
    // Only a handoff replays history. Two ordinary updates can arrive
    // together when the network jitters, then the next tick has no packet.
    if (early || r.remaining > 8) input.replay = true;
    while (r.remaining) {
      const c = decodeInput(r.raw(8));
      if (c && after(c.sample, m.samples[id])) input.buffer.push(c, this.sector!.w.tick);
    }
  }
  private ledger(c: NonNullable<Commit["summary"]>) {
    const b = writeScore(TALLY, c.score);
    // Only the changed hints travel. They stay between area workers.
    const old = this.lastTally;
    for (let i = 0; i < c.focus.length; i++)
      if (!old || c.focus[i] !== old.focus[i] || c.space[i] !== old.space[i])
        b.byte(i).int(c.focus[i]).uint(c.space[i]);
    this.lastTally = c;
    const bytes = b.done();
    this.handle(0, bytes);
    this.multicast(
      this.d.layout.workers.map((_, i) => i),
      bytes,
    );
  }
  private tally(r: Reader) {
    const s = readScore(r);
    for (let prior = -1; r.remaining;) {
      const i = r.uint(this.space.length - 1),
        focus = r.int();
      if (i <= prior || focus < -1 || focus >= this.d.tiles.length) throw Error("Invalid area hint");
      this.focus[i] = focus;
      this.space[i] = r.uint(MAX_HINT);
      prior = i;
    }
    const previous = this.team;
    this.team = s;
    if (previous && Object.keys(s).every((k) => s[k as keyof Score] === previous[k as keyof Score])) return;
    const bytes = writeScore(TOTAL, s).done();
    for (const id of this.guests) this.client(id, bytes);
  }
  private save(force = false) {
    const s = this.sector!;
    const b = s.m.ledger;
    let summary;
    if (
      b &&
      (force ||
        s.w.tick - this.reported >= 6 ||
        s.w.over ||
        s.w.intermission === 1 ||
        s.events.some((e) => e.type === "wave"))
    ) {
      this.reported = s.w.tick;
      const value = {
        score: score(s.w, s.m, this.d.seats.size),
        focus: b.counts.map((c) => c.focus),
        space: b.counts.map((c) => c.space),
      };
      const key = JSON.stringify(value);
      if (key !== this.lastSummary || force) {
        this.lastSummary = key;
        summary = value;
      }
    }
    const backups = this.d.backups(this.worker);
    const local = !backups.length && this.port.localReplica;
    const bytes = this.journal.record(
      s.copy,
      s.mail.batch(),
      this.effects,
      summary,
      !!backups.length || !!local,
    );
    if (local) local(bytes);
    this.effects = [];
    this.staged = 0;
    this.stats.deltas += bytes.length;
    this.stats.peakWindow = Math.max(this.stats.peakWindow, this.journal.backlog);
    if (!backups.length) {
      // Only a player alone in their room can run without a witness.
      for (const commit of this.journal.confirm(this.journal.latest)) this.publish(commit);
    } else {
      const data = write(REPLICA).raw(bytes).done();
      for (const target of backups) this.send(target, data);
    }
    this.dirty = false;
  }
  // Only neighboring area owners need these anonymous tiles. Keep the
  // camera subscriptions small and publish only committed changes.
  private shareSpawnTiles(tiles: number[]) {
    if (!this.spawnPeers.length) return;
    const prev = this.sentTiles;
    if (prev && prev.length === tiles.length && prev.every((i, j) => i === tiles[j])) return;
    this.sentTiles = tiles;
    const out = write(SPAWN_TILES);
    for (const i of tiles) out.uint(i);
    this.multicast(this.spawnPeers, out.done());
  }
  private shareMap(c: Commit) {
    trackActions(this.recent, c.stage.events);
    if (c.stage.tick < this.nextMap && this.mapWave === c.wave) return;
    this.nextMap = c.stage.tick + MAP_INTERVAL;
    this.mapWave = c.wave;
    const access = this.access!;
    const prior = access.minimap.part(this.worker);
    const tiles = mapTiles(c.pages, this.recent, prior);
    this.recent.clear();
    const out = write(MINIMAP);
    if (!writeMap(out, tiles, prior, true)) return;
    access.updateMap(this.worker, tiles);
    if (this.d.layout.workers.length > 1)
      this.multicast(
        this.d.layout.workers.map((_, i) => i),
        out.done(),
      );
  }
  private publish(c: Commit) {
    this.stats.commits++;
    if (c.summary) this.ledger(c.summary);
    this.shareSpawnTiles(c.spawnTiles);
    this.shareMap(c);
    for (const p of c.locations) {
      const worker = this.d.seats.get(p.id);
      if (worker === undefined) continue;
      this.send(
        worker,
        write(HERE)
          .uint(p.id)
          .uint(p.x)
          .uint(p.y)
          .uint(p.generation)
          .int(p.sample ?? -1)
          .done(),
      );
    }
    const destinations = new Set<number>([...c.mail.out.map((e) => e.to), ...c.mail.ack.map((a) => a[0])]);
    for (const to of destinations) {
      const ack = c.mail.ack.find((a) => a[0] === to)?.[1] ?? 0;
      const letters = c.mail.out.filter((e) => e.to === to);
      const b = write(MAIL).uint(ack);
      if (letters.length) {
        writeLetters(b, letters, true);
        this.stats.remoteActions += letters.length;
        if (letters.some((e) => e.op.k === "arrive")) this.stats.transferBytes += b.length;
      }
      this.send(to, b.done());
    }
    this.references = {
      index: c.index,
      saved: new Set(c.stage.patches),
      backups: this.d.backups(this.worker),
    };
    this.publisher!.commit(c.stage, c.pages, c.wave, c.rest);
    this.references = undefined;
    this.published = c.stage.tick;
  }
  private accept(from: number, r: Reader) {
    if (!this.sector || from === this.worker || from >= this.d.layout.regions.length)
      throw Error("Invalid mail route");
    const ack = r.uint();
    if (ack) {
      this.sector.mail.acknowledge(from, ack);
    }
    if (!r.remaining) return;
    const letters = readLetters(r, from, this.worker);
    if (letters.length + this.inbox.length > 30000) throw Error("Invalid event batch");
    this.inbox.push(...letters);
    r.end();
  }
  private handle(from: number, data: Uint8Array) {
    const r = new Reader(data);
    switch (r.byte()) {
      case REPLICA: {
        const copy = this.copies.get(from);
        if (!copy) throw Error("Unassigned replica");
        const index = copy.append(r.raw(r.remaining));
        this.stats.replicated++;
        this.send(from, write(SAVED).uint(index).done());
        return;
      }
      case SAVED: {
        const assigned = this.d.backups(this.worker);
        if (!this.sector || !assigned.includes(from)) throw Error("Unexpected standby");
        const index = r.uint(this.journal.latest);
        r.end();
        if (!index) throw Error("Invalid replica acknowledgement");
        if (index <= (this.saved.get(from) ?? 0)) return;
        this.saved.set(from, index);
        // An acknowledgement covers a contiguous prefix. Two replies
        // from the same browser still count as just one backup.
        const through = assigned.map((i) => this.saved.get(i) ?? 0).sort((a, b) => b - a)[
          requiredSaves(assigned.length) - 1
        ];
        if (through > this.journal.committed)
          for (const commit of this.journal.confirm(through)) this.publish(commit);
        return;
      }
      case MAIL:
        this.accept(from, r);
        return;
      case COMMAND:
        this.push(from, r);
        return;
      case EARLY:
        this.push(from, r, true);
        return;
      case APPROACH:
        this.approach(from, r);
        return;
      case HERE: {
        const id = r.uint(0xffffffff),
          x = r.uint(4096),
          y = r.uint(4096),
          generation = r.uint(),
          sample = r.int();
        r.end();
        if (from >= this.d.layout.regions.length || this.d.at(grid(x), grid(y)) !== from) return;
        this.found(from, { id, x, y, generation, sample: sample < 0 ? undefined : sample });
        return;
      }
      case FOLLOW: {
        if (!this.publisher || r.remaining !== PAGES / 8) throw Error("Invalid subscription");
        this.publisher.subscribe(from, r.raw(r.remaining).slice());
        return;
      }
      case OBSERVE: {
        const enabled = r.uint(1);
        const targets: number[] = [];
        while (r.remaining && targets.length < MAX_PLAYERS) targets.push(r.uint(0xffffffff));
        r.end();
        return this.access!.living.observe(from, enabled ? targets : undefined);
      }
      case RESCUE: {
        for (let n = 0; r.remaining && n < MAX_PLAYERS; n++) {
          const id = r.uint(0xffffffff),
            pos = r.uint(W * H) - 1;
          this.access!.rescue(from, id, pos < 0 ? undefined : { id, x: pos % W, y: Math.floor(pos / W) });
        }
        r.end();
        return;
      }
      case SPAWN_TILES: {
        if (!this.spawnPeers.includes(from)) throw Error("Unexpected spawn neighbor");
        const tiles: number[] = [];
        while (r.remaining && tiles.length < this.d.sizes[from]) {
          const i = r.uint(this.d.tiles.length - 1);
          if (this.d.tiles[i] !== from) throw Error("Invalid spawn tile");
          tiles.push(i);
        }
        r.end();
        this.spawnTiles.set(from, tiles);
        return;
      }
      case MINIMAP: {
        const area = this.d.layout.regions[from];
        if (!area) throw Error("Unknown minimap area");
        const access = this.access!;
        const tiles = readMap(r, access.minimap.part(from), area, true);
        r.end();
        access.updateMap(from, tiles);
        return;
      }
      case LIVING: {
        for (let n = 0; r.remaining && n < MAX_PLAYERS; n++)
          this.access!.location(from, r.uint(0xffffffff), r.uint(PAGES));
        r.end();
        return;
      }
      case REUSE:
      case PUBLISH: {
        const index = data[0] === REUSE ? r.uint() : undefined;
        const stream = readStream(r);
        if (stream.area !== from) throw Error("Incorrect stream owner");
        if (index !== undefined) {
          const copy = this.copies.get(from);
          if (!copy) throw Error("Unassigned replica reference");
          copy.hydrate(index, stream);
        }
        this.access!.receive(stream);
        return;
      }
      case TALLY:
        if (from === 0) this.tally(r);
        return;
      default:
        throw Error("Invalid worker packet");
    }
  }
  receive(id: number, data: Uint8Array) {
    this.stats.receivedBytes += data.length;
    const from = this.d.layout.workers.indexOf(id);
    if (this.worker < 0) {
      if (from === this.service) this.consumer(data);
      return;
    }
    if (from < 0) {
      if (data.length <= 24) this.request(id, data);
      return;
    }
    if (!this.d.linked(this.worker, from)) throw Error("Unexpected link");
    if (data[0] === FAN) return this.fan(from, data);
    if (data[0] !== ROUTE) return this.handle(from, data);
    const source = data[1],
      target = data[2];
    if (source >= this.d.layout.workers.length || target >= this.d.layout.workers.length || source === target)
      throw Error("Bad destination");
    const via = this.d.via(source, target);
    if (via === this.worker && from === source && target !== this.worker) {
      this.stats.forwarded++;
      return this.packet(this.d.layout.workers[target], data.slice());
    }
    if (target === this.worker && from === via && via !== target)
      return this.handle(source, data.subarray(3));
    throw Error("Bad forwarding path");
  }
  private takeInputs = (): Frame => {
    const s = this.sector!,
      frame: Frame = {};
    for (const [id, p] of this.controls) {
      if (s.m.next[id] !== this.worker || p.generation !== (s.m.generations[id] ?? 0)) {
        if (p.expires === undefined || p.expires <= s.w.tick) this.controls.delete(id);
        continue;
      }
      p.expires = undefined;
      const c = p.buffer.take(s.w.tick, p.replay);
      p.replay = false;
      if (c) frame[id] = c;
    }
    return frame;
  };
  // 30 independent local steps per second. Publish only after enough
  // backups store the contiguous prefix. A blocked region cannot stall a
  // distant area's clock. Cap speculative work to keep memory bounded.
  tick() {
    const s = this.sector;
    if (!s || !this.started || s.w.over) return;
    if (this.journal.backlog >= WINDOW) {
      this.stats.stalls++;
      return;
    }
    const wave = s.w.wave,
      departures = s.stats.departures,
      arrivals = s.stats.arrivals;
    const first = s.m.out.length;
    const fringe = this.access!.neighbors(this.focus, this.space);
    if (this.spawnPeers.length)
      fringe.spawnTiles = this.spawnTiles.size === this.spawnPeers.length ? this.spawnTiles : null;
    s.run(this.takeInputs, this.inbox, fringe);
    if (s.stats.departures !== departures)
      for (let i = first; i < s.m.out.length; i++) {
        const { to, op } = s.m.out[i];
        if (op.k !== "arrive" || op.back === undefined) continue;
        const via = this.d.seats.get(op.p.id);
        if (via !== undefined)
          this.send(
            via,
            write(APPROACH)
              .uint(op.p.id)
              .byte(to)
              .uint(op.generation)
              .int(op.sample ?? -1)
              .done(),
          );
      }
    this.effects.push(...combatEffects(s.events));
    this.inbox.length = 0;
    this.stats.steps++;
    this.stats.peakPlayers = Math.max(this.stats.peakPlayers, s.w.players.length);
    this.stats.peakZombies = Math.max(this.stats.peakZombies, s.w.zombies.length);
    this.stats.zombies = s.w.zombies.length;
    this.stats.kills = s.w.kills;
    // Pair ordinary frames in large rooms. Promptly publish handoffs and
    // transitions, which a second region or a waiting user may depend on.
    if (
      ++this.staged >= 2 ||
      this.d.layout.regions.length === 1 ||
      this.d.seats.size < 20 ||
      s.w.over ||
      wave !== s.w.wave ||
      s.stats.departures !== departures ||
      s.stats.arrivals !== arrivals
    )
      this.save();
  }
  get pendingView() {
    return !!this.access?.ready;
  }
  draw(force = false) {
    this.screen();
    this.access?.flush(force || !!this.team?.over);
    if (this.port.local) return;
    const frame = this.view.draw();
    if (!frame) return;
    this.stats.frames++;
    this.port.view(frame);
    this.view.follow(camera(frame.watching ?? this.view.position!, this.width, this.height, this.wider));
  }
  // A slower copy can fall behind without stopping the region. Track
  // every backup separately, including one that never responds.
  get primary() {
    return !!this.sector;
  }
  get backupLag(): [number, number][] {
    if (!this.sector) return [];
    return this.d.backups(this.worker).map((a) => [a, this.journal.latest - (this.saved.get(a) ?? 0)]);
  }
  get settled() {
    const s = this.sector;
    return (
      !s ||
      (!this.staged &&
        !this.dirty &&
        !this.inbox.length &&
        !s.m.out.length &&
        !s.mail.delayed &&
        !s.mail.changed.size &&
        this.backupLag.every(([, lag]) => lag === 0))
    );
  }
  get committedTick() {
    return this.published;
  }
  get totals() {
    return this.team;
  }
  get statuses() {
    const out: [number, number][] = [];
    if (this.sector && this.journal.latest) out.push([this.worker, this.journal.latest]);
    for (const [i, replica] of this.copies) if (replica.available) out.push([i, replica.index]);
    return out;
  }
  copy(area: number) {
    return area === this.worker ? this.journal.snapshot() : this.copies.get(area)?.snapshot();
  }
  join(id: number, via: number, area: number) {
    if (this.d.seats.has(id)) return;
    this.d.seats.set(id, via);
    if (this.worker === via) {
      this.guests.add(id);
      // A score reflecting the admission can beat the roster message.
      if (this.team) this.client(id, writeScore(TOTAL, this.team).done());
    }
    if (this.sector) {
      this.sector.join(id, area, true);
      this.dirty = true;
    }
  }
  enter(id: number) {
    if (!this.sector || this.sector.m.next[id] !== this.worker) return;
    this.sector.enter(id);
    this.dirty = true;
  }
  leave(id: number) {
    this.d.seats.delete(id);
    this.history.delete(id);
    this.route.delete(id);
    this.controls.delete(id);
    this.guests.delete(id);
    this.access?.leave(id);
    this.sector?.drop(id);
    this.dirty = true;
  }
  resume() {
    this.stopped = false;
    this.lastSeal = 0;
  }
  // Keep the journal and mail links running while movement is stopped.
  // An incoming transfer can invalidate an earlier status. Advertise a
  // new one after each newly received operation has been saved. The
  // room compares actual sender and receiver prefixes before the edit.
  seal(grow: boolean, preview?: Preview) {
    const s = this.sector;
    if (!s || s.w.over || this.journal.backlog >= WINDOW) return;
    if (!this.stopped || this.inbox.length) {
      this.stopped = true;
      s.events = [];
      s.receive(this.inbox, this.access!.neighbors(this.focus, this.space));
      this.inbox.length = 0;
      s.settle();
      s.waves.report(true, true);
      s.settle();
      this.effects.push(...combatEffects(s.events));
      this.dirty = true;
    }
    this.checkpoint();
    if (
      this.lastSeal === this.journal.latest ||
      this.journal.backlog ||
      s.mail.delayed ||
      Object.keys(s.m.holds).length
    )
      return;
    this.lastSeal = this.journal.latest;
    return sealed(this.worker, this.lastSeal, s.copy, s.bounds, grow, preview);
  }
  checkpoint() {
    // Pausing stops movement. It must still be possible to finish a
    // pending transfer or place a late arrival in another area.
    if (this.inbox.length && this.sector && this.journal.backlog < WINDOW) {
      const s = this.sector;
      s.events = [];
      s.receive(this.inbox, this.access!.neighbors(this.focus, this.space));
      this.inbox.length = 0;
      s.settle();
      this.effects.push(...combatEffects(s.events));
      this.dirty = true;
    }
    if (!(this.dirty || this.staged) || !this.sector || this.journal.backlog >= WINDOW) return;
    this.sector.events = [];
    this.save(true);
  }
}
