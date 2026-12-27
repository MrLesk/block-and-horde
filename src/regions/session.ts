import {
  areaResults,
  copyResults,
  MatchResults,
  resultRow,
  validFinish,
  validRow,
  validResults,
  type ResultRow,
  type Finished,
} from "../match.ts";
import type { Packet, Room } from "../room.ts";
import type { Admin } from "../authority.ts";
import { isPath, type Path } from "../connection.ts";
import { AreaPolicy, OWNER_LIMIT } from "./policy.ts";
import { Game, checkpointHash, type World } from "../game.ts";
import { mix, roomSalt } from "../areas.ts";
import { LEASE_MS } from "../session.ts";
import type { Sample } from "../wire.ts";
import type { LocalView } from "./interest.ts";
import { Directory, assign, firstArea, requiredReports, validLayout, type Layout } from "./layout.ts";
import { type Copy, splitWorld } from "./state.ts";
import { fold } from "./recovery.ts";
import { capacitySample } from "./lobby.ts";
import { Candidates, Workload, type Capacity } from "./capacity.ts";
import { Links, type Description } from "./links.ts";
import { Runtime, type RuntimePort } from "./runtime.ts";
import { Coordinator, prepareThread } from "./thread.ts";
import { AreaClock } from "./clock.ts";
import {
  editLayout,
  settled,
  validSeal,
  sealed,
  reshape,
  type Change,
  type Seal,
  type Preview,
} from "./resize.ts";
import { TRANSFER, replaceWorkers, transferable, transferBytes, unpackTransfer } from "./replacement.ts";
import { packPaths, restorePaths, sendControl, Messages, type Intent, type Msg } from "./control.ts";
import { reading, Survey, type RegionReport } from "./report.ts";

export type RegionCallbacks = {
  screen: () => [number, number, boolean?];
  view: (frame: LocalView, initial: boolean, roster: number[], paused: boolean) => void;
  restore: (w: World, roster: number[], paused: boolean) => void;
  member: (id: number, join: boolean) => void;
  pause: (paused: boolean) => void;
  scores?: (rows: ResultRow[], final?: Finished) => void;
};
type Phase = "idle" | "connect" | "lock" | "run" | "freeze";
type Pending = { via: number; area: number; at: number; waiting?: Set<number>; returning?: boolean };
type Offer = { worker: number; index: number };
type Recovery = {
  round: number;
  workers: Set<number>;
  claimed: Map<number, Offer[]>;
  chosen: Map<number, number>;
  copies: Map<number, Copy>;
  probing?: "asking" | "done";
  retried?: boolean;
};

const finite = (n: unknown): n is number =>
  typeof n === "number" && Number.isSafeInteger(n) && n >= 0 && n <= 0xffffffff;
type Endpoint = Runtime | Coordinator;
const pair = (a: number, b: number) => Math.min(a, b) + "/" + Math.max(a, b);

// A numbered assignment belongs to one room election term. The room
// authorizes links and changes assignments. It runs the first area and
// becomes a regular viewer when the fight splits across other browsers.
export class Regions {
  private root: Room;
  enabled = false;
  readonly policy = new AreaPolicy();
  epoch = 0;
  phase: Phase = "idle";
  links?: Links;
  threaded = true;
  private boot?: ReturnType<typeof prepareThread>;
  private starting = false;
  runtime?: Endpoint;
  directory?: Directory;
  private locked?: Endpoint;
  private retained?: Endpoint;
  private replacement?: { sources: number[]; incoming?: Copy; change?: Change };
  private draining?: {
    growing: boolean;
    id: number;
    at: number;
    rows: Map<number, Seal>;
    step: "scout" | "warm" | "ready" | "stop";
    draft?: Preview;
    table?: Directory;
    waiting?: Set<number>;
  };
  private readonly candidates: Candidates;
  private readonly workload = new Workload();
  private get lobby() {
    return this.candidates.lobby;
  }
  private lastTrial = 0;
  private messages = new Messages();
  private pending = new Set<number>();
  private late = new Map<number, Pending>();
  // A new room member can arrive between the freeze and the new map.
  // Keep the handshake open without editing the frozen checkpoints.
  private holding = new Set<number>();
  private returning = new Map<number, { at: number; request: number }>();
  private rejoining = new Map<number, { at: number; request: number }>();
  private waitingView?: { request: number; sent: boolean };
  private introductions = new Set<string>();
  private detours = new Map<string, number>();
  // A pair can open a channel but lose it again as soon as the first
  // large page arrives. Count failures across assignments, once per pair.
  private broken = new Map<string, { a: number; b: number; epoch: number; until: number; repeat: boolean }>();
  private redirected = new Set<number>();
  private ready = false;
  private restart = false;
  private paused = false;
  private friendlyFire = false;
  private seeded?: World;
  private first = true;
  private readonly areaClock = new AreaClock();
  private timer = 0;
  private interval = 0;
  private nextView?: Runtime;
  private expiry = 0;
  private asked = 0;
  private sample = 0;
  private check = 0;
  private retry = 0;
  private resize = 0;
  private authorityTimeout = 0;
  private transient = new Map<number, number>();
  private quiet = new Map<number, number>();
  private round = 0;
  private recovery?: Recovery;
  private survey?: { data: Survey; done: (s?: RegionReport) => void; request: number; timer: number };
  private request = 0;
  private collecting?: { data: MatchResults; request: number; timer: number; final?: Finished };
  private pausedScores?: ResultRow[];
  report?: RegionReport;
  private lastFrame = 0;
  private firstProgress = new Map<number, { at: number; index: number }>();
  private delayedBackup = new Map<number, number>();
  private retries = 0;
  private previous: [number, Uint8Array][] = [];
  readonly stats = {
    lobbyStarts: 0,
    splits: 0,
    joins: 0,
    leaves: 0,
    detours: 0,
    redirected: 0,
    resizes: 0,
    backupRepairs: 0,
    deferred: 0,
    resizeMs: 0,
    refreshed: 0,
    reattached: 0,
    heldJoins: 0,
    relinked: 0,
    repairs: 0,
    indexRetries: 0,
    failures: 0,
    folds: 0,
    replacements: 0,
    transfers: 0,
    deliveredBytes: 0,
    setupBytes: 0,
    controlBytes: 0,
    reason: "",
  };
  constructor(root: Room) {
    this.root = root;
    this.candidates = new Candidates(root);
  }
  get active() {
    return this.phase === "run" || this.phase === "lock" || this.phase === "freeze" || this.restart;
  }
  get running() {
    return this.phase === "run";
  }
  get stable() {
    return (
      this.running &&
      !this.first &&
      !this.draining &&
      !this.late.size &&
      !this.returning.size &&
      !this.rejoining.size &&
      !this.runtime?.totals?.over
    );
  }
  get working() {
    return this.phase !== "idle";
  }
  get digest() {
    if (!this.active) return undefined;
    let key = mix(roomSalt(this.root.code) ^ this.epoch);
    for (const id of this.directory?.layout.workers ?? []) key = mix(key ^ id);
    return key;
  }
  private post(id: number | undefined, value: Intent) {
    const r = this.root;
    if (r.closed) return;
    const bytes = sendControl(value, this.epoch, r.term, id === undefined, (data) => {
      if (id === undefined) return r.setupBroadcast(data);
      r.setupMessage(id, data);
      return 1;
    });
    if (value.op === "ice" || value.op === "plan") this.stats.setupBytes += bytes;
    this.stats.controlBytes += bytes;
  }
  private all(value: Intent) {
    this.post(undefined, value);
  }
  private deadline(ms: number, action = () => this.fault("timeout")) {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(action, ms);
  }
  private get roster() {
    return this.root.participants;
  }
  private get allowed() {
    const r = this.root;
    return !!(
      this.enabled &&
      r.cb.regions &&
      r.host &&
      r.sharding &&
      r.splitAuthority &&
      !r.transport &&
      !r.authority.layer &&
      r.canOrder &&
      !this.working
    );
  }
  pollLobby(now: number) {
    const r = this.root;
    if (!this.allowed || r.paths.size + 1 < this.policy.startAt || r.cb.world?.()) return;
    this.lobby.poll(r, now, (id, token) => this.post(id, { op: "probe", token }));
  }
  get readyPlayers() {
    const now = Date.now();
    return this.candidates.eligible(this.lobby.candidates(this.root, now), now);
  }
  // A camera omits everything outside the viewport. Only restore from
  // a complete copy, and only while this tab is the sole player.
  soloWorld() {
    const rt = this.runtime;
    if (!this.root.host || this.root.hasTeammates) return;
    if (this.seeded?.players.length === 1) return this.seeded;
    if (!rt || rt.d.seats.size !== 1 || rt.d.layout.regions.length !== 1) return;
    const copy = rt instanceof Coordinator ? rt.soloCopy() : rt.copy(0);
    if (!copy) return;
    const w = fold(rt.d, [copy], [this.root.id]);
    w.friendlyFire = this.friendlyFire;
    return w;
  }
  private opening(roster: number[]): Packet {
    return {
      type: "state",
      world: null,
      preparing: true,
      paused: this.paused,
      areaVersion: 2,
      roster,
      paths: [...this.root.paths],
      names: this.root.names.snapshot(),
    };
  }
  start(w: World, paused = false) {
    const r = this.root,
      n = w.players.length;
    this.policy.reset();
    if (!this.allowed || w.over) return false;
    this.friendlyFire = w.friendlyFire;
    this.paused = paused;
    const pool = this.readyPlayers;
    const count = Math.min(this.policy.target(n), pool.length);
    const split = n >= this.policy.startAt && count >= 2;
    const layout = split ? assign(w, roomSalt(r.code), pool, count) : this.whole(w, pool);
    const now = Date.now();
    this.candidates.seed(pool, 0, now);
    this.seeded = w;
    this.policy.early = this.policy.force;
    if (split) this.stats.lobbyStarts++;
    // Send only the roster to viewers. Each primary receives its own
    // opening checkpoint after the game channels are ready.
    r.broadcast(this.opening(w.players.map((p) => p.id)));
    this.newPlan(layout, true);
    return true;
  }
  // Backups only store records. A player on a relayed link can be
  // a witness in a small team without being asked to simulate an area.
  private whole(w: World, preferred: number[] = []) {
    const r = this.root;
    const roster = w.players.map((p) => p.id);
    const possible = roster.filter((id) => id !== r.id && !r.reconnecting(id) && r.paths.has(id));
    const rank = (id: number) =>
      Number(!r.peers.has(id)) * 20000 +
      Number(r.pathFor(id) === "relayed") * 10000 +
      (r.peers.get(id)?.ms ?? 1000);
    const now = Date.now();
    // If more than one candidate recently fell behind, retry the one
    // that has had the longest to recover before the one that just failed.
    const delayed = (id: number) => Math.max(0, (this.delayedBackup.get(id) ?? 0) - now);
    const spares = [
      ...preferred.filter((id) => possible.includes(id)),
      ...possible.sort((a, b) => rank(a) - rank(b)),
    ];
    spares.sort((a, b) => delayed(a) - delayed(b));
    return firstArea(r.id, roster, spares);
  }
  // With only one writer the complete checkpoint is already here. A cut
  // can use the live step including its pending effects, even when the
  // latest acknowledgement has not made it back to this browser yet.
  private afterFreeze(rt: Endpoint, fn: () => void) {
    if (rt instanceof Coordinator && rt.frozen)
      void rt.frozen.then(() => {
        if (this.retained === rt && this.phase === "freeze") fn();
      });
    else fn();
  }
  private redraw(pool: number[] = []) {
    const rt = this.runtime,
      r = this.root;
    if (!rt?.primary || !r.host || !r.canOrder || rt.d.layout.regions.length !== 1) return;
    this.pauseLinks(true);
    this.afterFreeze(rt, () => {
      if (this.recovery || r.closed) return;
      const copy = rt instanceof Coordinator ? rt.live : structuredClone(rt.sector!.copy);
      if (!copy || !r.canOrder) return this.recover("fault");
      try {
        this.departureScores(copyResults(copy));
        this.repartition(fold(rt.d, [copy], this.roster), pool);
      } catch {
        this.recover("fault");
      }
    });
  }
  private repartition(w: World, pool: number[]) {
    const r = this.root;
    if (w.over) return this.fallback(w);
    const n = Math.min(this.policy.target(w.players.length), pool.length);
    this.seeded = w;
    this.policy.reset();
    this.policy.early = n >= 2 && (this.policy.force || w.players.length <= OWNER_LIMIT);
    const layout = n >= 2 ? assign(w, roomSalt(r.code), pool, n) : this.whole(w, this.qualified());
    if (n >= 2) this.stats.resizes++;
    this.newPlan(layout, true);
  }
  // Keep the same receipt threshold. One unanswered copy can block a
  // two-player room even when chat and membership still work. Distinguish
  // a complete stop from a slow connection whose index keeps advancing.
  private stalledBackup(rt: Endpoint, now: number) {
    for (const [worker, lag] of rt.backupLag) {
      const id = rt.d.layout.workers[worker];
      if (!lag) {
        this.firstProgress.delete(id);
        continue;
      }
      const index = rt.journal.latest - lag;
      const last = this.firstProgress.get(id);
      if (!last || index !== last.index) {
        this.firstProgress.set(id, { at: now, index });
        continue;
      }
      if (now - last.at < 3000) continue;
      this.root.checkWorker(id);
      if (now - last.at < 4500) continue;
      return id;
    }
  }
  private maintainFirst(rt: Endpoint, now: number) {
    const r = this.root;
    if (this.late.size || this.rejoining.size || this.returning.size) return;
    const workers = rt.d.layout.workers;
    if (workers.slice(1).some((id) => !r.paths.has(id) || r.reconnecting(id))) return this.redraw();
    if (workers.length < 4 && this.roster.some((id) => !workers.includes(id) && !r.reconnecting(id)))
      return this.redraw();
    const stuck = this.stalledBackup(rt, now);
    if (stuck !== undefined) {
      this.stats.backupRepairs++;
      // Prefer a different standby. If there is no spare, the fresh
      // checkpoint also repairs one lost stream. Only reconnect the seat
      // if a second assignment cannot make progress either.
      const repeat = (this.delayedBackup.get(stuck) ?? 0) > now;
      this.delayedBackup.set(stuck, now + 30000);
      if (repeat) r.restartSeat(stuck);
      if (this.runtime === rt) this.redraw();
      return;
    }
    if (now < this.retry || now - this.sample < 950 || this.paused) return;
    this.sample = now;
    const cost = this.capacity(rt);
    const slow = [...r.peers.values()].filter((l) => (l.channel?.bufferedAmount ?? 0) >= 65536).length;
    const n = rt.d.seats.size;
    if (
      !this.policy.wantsAreas(
        n,
        { tick: rt.stats.steps, stepMs: cost.step / 100, hidden: document.hidden },
        now,
        slow,
      )
    ) {
      this.authorityTimeout = 0;
      return;
    }
    const pool = this.qualified();
    if (pool.length < 2) return;
    if (!this.policy.debug && pool.length < Math.max(4, this.policy.target(n))) {
      if (!this.authorityTimeout) this.authorityTimeout = now + 6200;
      if (now < this.authorityTimeout) return;
    }
    this.redraw(pool);
  }
  private newPlan(layout: Layout, restart: boolean, sources?: number[], change?: Change) {
    const r = this.root;
    this.epoch++;
    const roster = layout.seats.map(([id]) => id);
    for (const id of roster) this.holding.delete(id);
    const away = roster.filter((id) => r.reconnecting(id) && !layout.workers.includes(id));
    if (away.length) layout.away = away;
    this.detours.clear();
    this.redirected.clear();
    this.pending = new Set(roster.filter((id) => !away.includes(id)));
    this.introductions.clear();
    this.late.clear();
    const proposal = {
      op: "plan",
      early: this.policy.early,
      layout,
      names: layout.regions.length === 1 ? r.names.snapshot() : undefined,
      paths: packPaths(layout.seats, r.paths),
      paused: restart ? this.paused : false,
      friendlyFire: this.friendlyFire,
      restart,
      sources,
      change,
    } as const;
    this.all(proposal);
    this.connect(layout, restart, false, sources, change);
    this.deadline(15_000);
    // Keep using a proven detour during short-lived reassignments.
    // Retry a direct path after the network has had time to change.
    const now = Date.now();
    for (const [key, edge] of this.broken) {
      if (edge.until <= now || !layout.workers.includes(edge.a) || !layout.workers.includes(edge.b)) {
        this.broken.delete(key);
        continue;
      }
      if (edge.repeat && this.phase === "connect") this.blockedLink(edge.a, edge.b);
    }
  }
  private connect(layout: Layout, restart: boolean, late: boolean, sources?: number[], change?: Change) {
    const r = this.root;
    if (change) {
      if (!this.draining || !this.running) throw Error("Unsealed map change");
      if (r.host) this.stats.resizeMs = this.draining.at;
      this.pauseLinks();
    } else if (this.running) this.pauseLinks();
    this.cancelBoot();
    clearTimeout(this.timer);
    if (layout.regions.length === 1 || this.links?.shared || !restart || !this.links?.suspended) {
      this.links?.close();
      this.links = undefined;
    }
    this.phase = "connect";
    this.ready = false;
    this.restart = restart || late;
    this.locked = undefined;
    this.previous = [];
    this.first = true;
    const d = (this.directory = new Directory(layout));
    // Warm up the worker while WebRTC negotiates. Every assignment gets
    // a fresh port. Wait for old journals before offering a replacement.
    const frozen = this.retained instanceof Coordinator && this.retained.frozen;
    if (!late && (frozen || (this.threaded && layout.workers.includes(r.id)))) {
      this.starting = true;
      void this.prepare(d, frozen || undefined);
    }
    if (sources && (!restart || late || !transferable(d, sources))) throw Error("Invalid area sources");
    this.replacement = sources ? { sources, change } : undefined;
    const links: Links = (this.links ??= new Links(r.id, {
      signal: (offer) => {
        if (this.links !== links) return;
        if (r.host) this.introduce(r.id, offer);
        else this.post(r.leaderId, { op: "ice", offer });
      },
      opened: () => {
        if (this.links === links) this.channelsReady();
      },
      lost: (id) => {
        if (this.links !== links || this.phase === "freeze" || r.closed) return;
        if (
          this.phase === "connect" ||
          (this.phase === "lock" && !this.ready) ||
          (this.running && !this.runtime?.d.seats.has(id))
        ) {
          if (r.host) this.blockedLink(r.id, id);
          else this.post(r.leaderId, { op: "blocked", id });
          return;
        }
        if (!this.running) return this.fault("setup link");
        this.reportLoss(links, id);
      },
      input: (from, data) => {
        if (this.links !== links) return;
        if (!this.running) {
          if (data[0] === TRANSFER && this.replacement) {
            try {
              this.incomingCopy(from, data);
            } catch {
              this.fault("invalid replacement");
            }
            return;
          }
          if (this.phase === "lock" && this.previous.length < 1024) this.previous.push([from, data.slice()]);
          return;
        }
        try {
          this.runtime?.receive(from, data);
        } catch (e) {
          const rt = this.runtime;
          if (rt && rt.worker < 0 && from === rt.d.layout.workers[rt.service]) {
            // A viewer holds no authority. A broken camera delta needs
            // a new baseline only on this link. Keep the fight running.
            rt.view.reset(r.id);
            links.remove(from);
            this.reportLoss(links, from);
          } else this.fault("packet " + String(e));
          return;
        }
        const rt = this.runtime;
        if (rt instanceof Runtime && rt.worker < 0) {
          // A player with no area only needs a new frame when a view
          // arrives. Apply all records in this WebRTC message together.
          if (this.nextView === rt) return;
          this.nextView = rt;
          queueMicrotask(() => {
            if (this.nextView !== rt) return;
            this.nextView = undefined;
            if (this.runtime === rt) this.clock();
          });
        } else if (document.hidden && performance.now() >= this.areaClock.due) this.clock();
      },
    }));
    if (late) {
      this.locked = this.create(d, undefined, true);
      this.phase = "lock";
    }
    if (layout.regions.length === 1) return links.openRoom(r, this.epoch);
    // A guest that needed TURN to enter the room may use its own active
    // grant on its one access link. Never copy credentials to other
    // browsers or multiply relay allocations over the coordinator graph.
    const personal = r.peers.get(1);
    const relay =
      !r.host && personal?.viaTurn && !layout.workers.includes(r.id)
        ? personal.pc.getConfiguration().iceServers
        : undefined;
    links.open(d, this.epoch, r.discovery, relay);
  }
  private cancelBoot() {
    this.boot?.close();
    this.boot = undefined;
    this.starting = false;
    if (this.locked instanceof Coordinator) this.locked.close();
  }
  private async prepare(d: Directory, frozen?: Promise<void>) {
    if (frozen) await frozen;
    if (this.directory !== d || this.phase !== "connect") return;
    if (this.threaded && d.layout.workers.includes(this.root.id)) {
      this.boot = prepareThread();
      if (this.boot) await this.boot.ready;
    }
    if (this.directory !== d || this.phase !== "connect") return;
    this.starting = false;
    this.channelsReady();
  }
  private channelsReady() {
    const r = this.root;
    if (!this.links?.ready || this.starting) return;
    if (this.waitingView && !this.waitingView.sent && this.runtime instanceof Runtime) {
      this.waitingView.sent = true;
      this.runtime.requestView();
      return;
    }
    if (this.draining?.step === "warm") return this.readyToResize();
    if (this.ready) return;
    this.ready = true;
    if (r.host) this.online(r.id);
    else this.post(r.leaderId, { op: "online" });
  }
  private rememberLoss(a: number, b: number, blocked = false) {
    const key = pair(a, b),
      old = this.broken.get(key),
      now = Date.now();
    if (old?.epoch === this.epoch) return;
    this.broken.set(key, {
      a,
      b,
      epoch: this.epoch,
      until: now + 30_000,
      repeat: blocked || (!!old && old.until > now),
    });
  }
  private blockedLink(from: number, other: number) {
    const d = this.directory;
    if (!d || !d.neighbors(from).includes(other)) return;
    const { workers, regions } = d.layout;
    const i = workers.indexOf(from),
      j = workers.indexOf(other);
    if (i < 0 || j < 0) {
      const guest = i < 0 ? from : other,
        old = Math.max(i, j);
      const late = this.late.get(guest);
      if (this.phase !== "connect" && !late) return;
      if (late?.returning) return this.recover("returning seat");
      if (this.redirected.has(guest)) return this.fault("access unavailable");
      this.redirected.add(guest);
      const loads = regions.map(() => 0);
      for (const a of d.seats.values()) if (a < loads.length) loads[a]++;
      loads[old] = Infinity;
      const via = loads.indexOf(Math.min(...loads));
      if (late) late.via = via;
      this.stats.redirected++;
      this.all({ op: "access", id: guest, via });
      this.access(guest, via);
    } else if (this.phase === "connect") {
      const key = pair(from, other);
      if (this.detours.has(key)) return;
      // Use a common neighbor only if both physical edges are direct.
      // Bound the extra forwarding work per volunteer.
      const via = workers.find(
        (id, k) =>
          id !== from &&
          id !== other &&
          d.linked(i, k) &&
          d.linked(k, j) &&
          !this.detours.has(pair(from, id)) &&
          !this.detours.has(pair(other, id)) &&
          [...this.detours.values()].filter((n) => n === id).length < 2,
      );
      if (!via || [...this.detours].some(([edge, hop]) => edge.split("/").some((v) => pair(+v, hop) === key)))
        return this.fault("unreachable workers");
      // Recording a new failed negotiation must not renew an old ban
      // simply because we chose to use the detour again.
      if (!this.broken.get(key)?.repeat) this.rememberLoss(from, other, true);
      this.detours.set(key, via);
      this.stats.detours++;
      for (const id of [from, other, via]) this.post(id, { op: "bridge", a: from, b: other, via });
    }
  }
  private access(id: number, via: number) {
    const d = this.directory,
      l = this.links;
    if (!d || !l || via >= d.layout.regions.length) return;
    const prev = d.seats.get(id);
    if (prev === undefined || prev === via) return;
    const workers = d.layout.workers,
      me = this.root.id;
    d.seats.set(id, via);
    const pair = d.layout.seats.find((pair) => pair[0] === id);
    if (pair) pair[1] = via;
    if (me === id) {
      l.remove(workers[prev]);
      if (this.phase === "lock" && !this.ready) this.locked = this.create(d, undefined, true);
      l.add(workers[via]);
    } else if (workers[prev] === me) {
      l.remove(id);
      if (!this.ready && l.ready) this.channelsReady();
    } else if (workers[via] === me) l.add(id);
  }
  private introduce(from: number, offer: Description) {
    const d = this.directory;
    if (
      !d ||
      !offer ||
      !finite(offer.to) ||
      typeof offer.answer !== "boolean" ||
      typeof offer.sdp !== "string" ||
      offer.sdp.length > 10000 ||
      offer.answer !== from > offer.to ||
      (!d.neighbors(from).includes(offer.to) && !this.draining?.table?.neighbors(from).includes(offer.to))
    )
      return;
    const key = from + "/" + offer.to;
    if (this.introductions.has(key)) return;
    this.introductions.add(key);
    if (offer.to === this.root.id) void this.links?.signal(from, offer.answer, offer.sdp);
    else this.post(offer.to, { op: "ice", from, offer });
  }
  private create(d: Directory, copy?: Copy, late = false) {
    const r = this.root;
    const port: RuntimePort = {
      send: (to, data, urgent) => {
        if (this.runtime === runtime) this.links?.send(to, data, urgent);
      },
      busyViewer: (id) => this.links?.busyViewer(id) ?? true,
      screen: () => r.cb.regions!.screen(),
      view: (v) => {
        if (this.runtime !== runtime) return;
        this.lastFrame = Date.now();
        v.w.friendlyFire = this.friendlyFire;
        r.cb.regions!.view(v, this.first, this.first ? [...runtime.d.seats.keys()] : [], this.paused);
        if (this.waitingView?.sent) {
          const { request } = this.waitingView;
          this.waitingView = undefined;
          if (r.host) this.viewing(r.id, request);
          else this.post(r.leaderId, { op: "viewing", request });
        }
        if (this.first) {
          r.register();
          if (late) this.post(r.leaderId, { op: "landed" });
        }
        this.first = false;
      },
    };
    const plan = new Directory(d.layout);
    const thread = this.boot?.claim();
    this.boot = undefined;
    const runtime: Endpoint = thread
      ? new Coordinator(
          thread,
          plan,
          r.id,
          port,
          {
            fault: (reason) => {
              if (this.runtime !== runtime && this.locked !== runtime) return;
              this.threaded = false;
              this.fault("coordinator " + reason, true);
            },
            sealed: (id, value) => {
              if (this.runtime === runtime && this.draining?.id === id)
                this.post(r.leaderId, { op: "sealed", id, value });
            },
          },
          copy,
          !!this.replacement,
        )
      : new Runtime(plan, r.id, port, copy);
    return runtime;
  }
  private incomingCopy(from: number, bytes: Uint8Array) {
    const next = this.replacement!,
      area = bytes[1];
    if (
      next.incoming ||
      this.locked ||
      next.sources[area] !== from ||
      this.directory?.layout.workers[area] !== this.root.id
    )
      return;
    next.incoming = unpackTransfer(bytes, next.change?.growing === false);
    this.stats.deliveredBytes += bytes.length;
    if (this.phase === "lock") this.installCopy();
  }
  private offerCopies() {
    const next = this.replacement!,
      d = this.directory!,
      r = this.root;
    for (const [area, source] of next.sources.entries()) {
      const target = d.layout.workers[area];
      if (source !== r.id || target === r.id) continue;
      let copy = this.retained?.copy(next.change ? this.retained.worker : area);
      if (!copy) throw Error("Missing replacement checkpoint");
      if (next.change?.growing) copy = reshape(copy, area, d, next.change);
      this.links!.send(target, transferBytes(area, copy), true);
    }
    this.installCopy();
  }
  private installCopy() {
    const next = this.replacement!,
      d = this.directory!,
      r = this.root;
    const area = d.layout.workers.indexOf(r.id);
    let copy: Copy | undefined;
    if (area >= 0 && area < next.sources.length) {
      const local = next.sources[area] === r.id;
      const change = next.change;
      copy = local ? this.retained?.copy(change ? this.retained.worker : area) : next.incoming;
      if (!copy) return; // The direct copy can arrive before or after lock.
      if (change) {
        if (local) copy = reshape(copy, area, d, change);
        else if (!change.growing)
          copy = reshape(this.retained!.copy(this.retained!.worker)!, area, d, change, copy);
      }
      this.departureScores(copyResults(copy));
    }
    this.locked = this.create(d, copy);
    const sector = this.locked instanceof Runtime && this.locked.sector;
    if (sector) for (const id in sector.m.next) if (!d.seats.has(+id)) sector.drop(+id);
    if (!r.host) {
      this.asked = Date.now();
      this.post(r.leaderId, { op: "locked" });
    }
  }
  private online(id: number) {
    const r = this.root,
      d = this.directory!;
    if (this.running) {
      const join = this.late.get(id);
      if (!join || join.waiting) return;
      if (join.returning) {
        // Keep the existing fighter and its score. No admission, new
        // supply allowance or second spawn on the game clock.
        join.waiting = new Set();
        this.post(id, { op: "go", remaining: r.remainingLease });
        return;
      }
      join.waiting = new Set(d.layout.workers);
      const event = { op: "admit", id, via: join.via, area: join.area } as const;
      this.all(event);
      this.admit(id, join.via, join.area);
      return;
    }
    if (this.phase !== "connect" || !this.pending.delete(id) || this.pending.size) return;
    if (!r.canOrder || (!this.restart && r.cb.paused?.())) return this.fault("room paused");
    if (this.replacement) {
      this.phase = "lock";
      this.pending = new Set([...d.seats.keys()].filter((id) => id !== r.id && !d.layout.away?.includes(id)));
      this.all({ op: "lock", tick: 0, hash: 0 });
      this.offerCopies();
      this.deadline(6500);
      return;
    }
    const w = this.seeded ?? r.cb.world?.();
    if (!w || w.over) return this.fault("world unavailable");
    r.flush();
    const lock = { op: "lock", tick: w.tick, hash: checkpointHash(w) } as const;
    const shard = this.restart ? splitWorld(w, d) : undefined;
    this.phase = "lock";
    this.pending = new Set([...d.seats.keys()].filter((id) => id !== r.id && !d.layout.away?.includes(id)));
    if (!shard) this.all(lock);
    else
      for (const to of this.pending) {
        const area = d.layout.workers.indexOf(to);
        this.post(to, shard[area] ? { ...lock, copy: shard[area] } : lock);
      }
    this.locked = this.create(d, shard?.[d.layout.workers.indexOf(r.id)]);
    if (!this.pending.size) return this.unlock();
    this.deadline(6500);
  }
  private lock(msg: Extract<Intent, { op: "lock" }>) {
    if (this.phase !== "connect" || !this.directory || !this.ready) return;
    const r = this.root,
      w = r.cb.world?.(),
      d = this.directory;
    const area = d.layout.workers.indexOf(r.id);
    let copy = msg.copy;
    if (this.replacement) {
      this.phase = "lock";
      this.offerCopies();
      return;
    }
    if (!this.restart) {
      if (!w || w.tick !== msg.tick || checkpointHash(w) !== msg.hash) return this.fault("checkpoint");
      if (area >= 0 && area < d.layout.regions.length) copy = splitWorld(w, d)[area];
    }
    this.locked = this.create(d, copy);
    this.phase = "lock";
    this.asked = Date.now();
    this.post(r.leaderId, { op: "locked" });
  }
  private unlock() {
    const r = this.root;
    if (!r.canOrder) return this.fault("lease");
    const remaining = r.remainingLease;
    this.all({ op: "go", remaining });
    this.go(remaining);
  }
  private go(ms: number) {
    if (this.phase !== "lock" || !this.locked) return;
    const r = this.root;
    clearTimeout(this.timer);
    r.beginRegions();
    this.runtime = this.locked;
    this.applyFriendlyFire();
    this.locked = undefined;
    this.seeded = undefined;
    this.retained = undefined;
    if (this.replacement) {
      if (this.replacement.change) {
        this.stats.resizes++;
        if (r.host) this.stats.resizeMs = Date.now() - this.stats.resizeMs;
      } else this.stats.replacements++;
      this.stats.transfers += this.replacement.sources.filter(
        (id, i) => id !== this.directory!.layout.workers[i],
      ).length;
      this.replacement = undefined;
    }
    this.phase = "run";
    this.retries = 0;
    this.firstProgress.clear();
    this.restart = false;
    this.first = true;
    this.lastFrame = this.sample = Date.now();
    this.candidates.start(this.runtime.d, this.lastFrame);
    this.check = this.resize = 0;
    this.workload.reset();
    this.grant(ms);
    this.areaClock.reset();
    this.stats.splits++;
    if (this.runtime instanceof Coordinator) this.runtime.begin(this.until(), this.paused);
    else this.runtime.begin();
    for (const [from, packet] of this.previous) this.runtime.receive(from, packet);
    this.previous = [];
    clearInterval(this.interval);
    // Only the inline fallback needs frequent clock checks. A background
    // clock or a viewer needs periodic screen and link updates from here.
    const inline = this.runtime instanceof Runtime && this.runtime.worker >= 0;
    this.interval = window.setInterval(() => this.clock(), inline ? 9 : 30);
    if (r.host && this.paused) this.collectScores();
    if (r.host)
      for (const id of this.holding) {
        this.holding.delete(id);
        if (r.paths.has(id) && !r.reconnecting(id)) this.joined(id);
      }
  }
  private grant(ms: number) {
    if (!this.asked || !finite(ms) || ms > LEASE_MS) return;
    this.expiry = this.asked + ms;
    this.asked = 0;
  }
  private until(now = Date.now()) {
    const r = this.root;
    return r.host ? (r.canOrder ? now + r.remainingLease : 0) : this.expiry;
  }
  private clock() {
    if (!this.running || !this.runtime) return;
    try {
      const rt = this.runtime,
        now = performance.now(),
        wall = Date.now();
      this.workload.wake(now);
      if (wall - this.check > 600) {
        this.check = wall;
        this.monitor(wall);
      }
      if (!this.running || this.runtime !== rt) return;
      const until = this.until(wall);
      if (rt instanceof Coordinator) {
        this.areaClock.due = now + 30;
        rt.sync(until, this.paused);
      } else {
        const frames = rt.stats.frames;
        const stop = this.draining?.step === "stop" ? this.draining : undefined;
        const granted = wall < until && wall >= until - LEASE_MS;
        const value = this.areaClock.run(rt, now, granted, this.paused, stop);
        if (value && stop) this.post(this.root.leaderId, { op: "sealed", id: stop.id, value });
        if (this.areaClock.steps) this.workload.step(this.areaClock.stepMs);
        if (rt.stats.frames !== frames) this.workload.draw(this.areaClock.drawMs);
      }
      // A completed match needs only the result and the player list.
      // Return to the ordinary lobby protocol for invitations and rematches.
      if (this.root.host && rt.totals?.over && !this.first && this.root.canOrder) {
        const w = this.root.cb.world?.(),
          me = rt.view.position;
        if (!w?.over || !me) return;
        if (!this.collecting?.final) this.collectScores({ wave: w.wave, kills: w.kills, tick: w.tick });
      }
    } catch (error) {
      this.fault("clock " + String(error));
    }
  }
  private capacity(rt: Endpoint): Capacity {
    const writable = this.links?.writable(rt.d) ?? false;
    const load = this.workload.measure(
      rt.primary,
      !document.hidden,
      writable,
      performance.now(),
      rt instanceof Coordinator ? rt : undefined,
    );
    // Look for a lagging backup even while enough others are saving.
    const slow = rt.backupLag.find(([, n]) => n >= 10)?.[0];
    return { ...load, tick: rt.committedTick, slow };
  }
  // A standby normally hears from its primary on every step. Report
  // a silent channel once, then let the room check the other link.
  // This costs nothing during healthy play and cannot evict a peer.
  private checkPrimaries(rt: Endpoint, now: number) {
    for (const area of rt.copies.keys()) {
      const id = rt.d.layout.workers[area],
        link = this.links?.peers.get(id);
      if (!link?.up || now - link.last < 1000) {
        this.quiet.delete(id);
        continue;
      }
      if (now - (this.quiet.get(id) ?? -Infinity) < 2800) continue;
      this.quiet.set(id, now);
      this.post(this.root.leaderId, { op: "quiet", id });
    }
  }
  private monitor(now: number) {
    const r = this.root,
      rt = this.runtime!;
    this.links?.check(now);
    if (!this.running) return;
    if (!r.host) {
      if (!this.paused && !this.draining) this.checkPrimaries(rt, now);
      if (
        now - this.sample > 1750 &&
        r.peers.get(1)?.online &&
        r.peers.get(1)?.channel?.protocol !== "branch"
      ) {
        this.sample = now;
        if (rt.worker >= 0 && !this.asked) this.asked = now;
        this.post(r.leaderId, { op: "renew", ...this.capacity(rt) });
      }
      return;
    }
    if (!r.canOrder || rt.totals?.over) return;
    this.lobby.poll(r, now, (id, token) => this.post(id, { op: "probe", token }), true);
    for (const join of this.late.values()) if (now - join.at > 12000) return this.recover("admission");
    for (const guest of this.returning.values())
      if (now - guest.at > 1800) return this.recover("returning seat");
    for (const [id, p] of this.rejoining)
      if (!r.reconnecting(id) && now - p.at > 6800) return this.recover("missing viewer");
    for (const [id, at] of this.transient) {
      if (id !== r.id && !r.paths.has(id)) {
        this.transient.delete(id);
        continue;
      }
      if (r.reconnecting(id) || this.rejoining.has(id) || this.returning.has(id) || this.late.has(id))
        continue;
      if (!rt.d.layout.workers.includes(id)) {
        if (now - at > 350) this.relink(id, now);
      } else {
        if (now - at > 800) r.checkWorker(id);
        if (now - at > 1400 && r.peers.get(id)?.ping === undefined) return this.recover("link closed");
      }
    }
    // An election can finish while a returning tab is already connected.
    // Send it the plan even when the new host keeps the game paused.
    const plan = this.directory!.layout;
    for (const id of plan.away ?? []) if (r.paths.has(id) && !r.reconnecting(id)) this.reattach(id);
    if (rt.d.layout.regions.length === 1) return this.maintainFirst(rt, now);
    if (this.paused) return;
    if (this.draining) {
      if (now - this.draining.at > (this.draining.step === "stop" ? 2500 : 8000)) this.deferResize();
      return;
    }
    // Keep an absent fighter's inventory during the reconnect grace.
    // Replace lost authority immediately, without awaiting the fighter.
    const lost = plan.workers.filter((id) => r.reconnecting(id));
    if (lost.length && this.qualified().length >= plan.regions.length) {
      // Give a player the full reconnect grace without holding the
      // area's clock. If a surviving set cannot cover every published
      // update, allow more copies to return before deciding.
      const ready = plan.regions.every((_, i) => {
        if (!lost.includes(plan.workers[i])) return true;
        const copies = rt.d.backups(i);
        return copies.filter((j) => !lost.includes(plan.workers[j])).length >= requiredReports(copies.length);
      });
      if (ready) return this.recover("coordinator unreachable");
    }
    if ([...r.paths.keys()].some((id) => r.reconnecting(id) && !plan.away?.includes(id))) return;
    if (now - this.lastFrame > 7000) return this.recover("missing view");
    const roster = this.roster;
    const n = this.directory!.layout.regions.length;
    const target = this.policy.target(roster.length);
    const trouble = this.candidates.trouble(this.directory!, now);
    if (trouble) return this.recover(trouble);
    if (
      !this.late.size &&
      !this.returning.size &&
      !this.rejoining.size &&
      ((target > n && this.qualified().length > n) ||
        (n > 2 && (this.policy.debug ? target < n : roster.length < (n - 1) * 8 - 2)))
    ) {
      if (!this.resize) this.resize = now;
      else if (now - this.resize > (target > n + 1 ? 1500 : 5000) && !this.directory!.layout.away?.length) {
        const growing = target > n;
        const id = ++this.request;
        this.draining = { id, growing, at: now, rows: new Map(), step: "scout" };
        this.all({ op: "scout", growing, id });
      }
    } else this.resize = 0;
  }
  private preconnect(draft: Preview) {
    const q = this.draining;
    if (!q || !this.links) return;
    q.step = "warm";
    q.draft = draft;
    q.table = new Directory(draft.layout);
    this.links.prepare(q.table);
    if (this.links.ready) this.readyToResize();
  }
  private readyToResize() {
    const q = this.draining;
    if (!q || q.step !== "warm") return;
    q.step = "ready";
    if (this.root.host) this.readyFrom(this.root.id, q.id);
    else this.post(this.root.leaderId, { op: "warmReady", id: q.id });
  }
  private readyFrom(from: number, id: number) {
    const q = this.draining;
    if (!q || id !== q.id || !q.waiting?.delete(from) || q.waiting.size) return;
    q.step = "stop";
    q.at = Date.now();
    this.all({ op: "drain", id });
  }
  private deferResize() {
    if (!this.draining) return;
    if (this.root.host) {
      this.stats.deferred++;
      this.all({ op: "continue", id: this.draining.id });
    }
    if (this.directory) this.links?.discard(this.directory);
    this.draining = undefined;
    this.runtime?.resume();
    this.resize = 0;
    this.areaClock.reset();
    this.lastFrame = Date.now();
  }
  private newBoundary(from: number, id: number, value: Seal) {
    const d = this.directory,
      q = this.draining;
    if (!q || !this.running || !d || q.id !== id || !validSeal(value, d, from)) return;
    if ((q.rows.get(value.area)?.index ?? -1) >= value.index) return;
    q.rows.set(value.area, value);
    if (q.rows.size !== d.layout.regions.length) return;
    const rows = d.layout.regions.map((_, i) => q.rows.get(i)!);
    if (q.step === "scout") {
      const pick = editLayout(d, rows, this.qualified(), this.root.id, q.growing, "propose");
      if (!pick) return this.deferResize();
      const map = {
        layout: pick.layout,
        keep: pick.change.keep,
        other: pick.change.other,
        splits: pick.change.splits,
      };
      q.waiting = new Set(this.roster);
      q.at = Date.now();
      q.rows.clear();
      this.introductions.clear();
      this.all({ op: "warm", id, map });
      this.preconnect(map);
      return;
    }
    if (q.step !== "stop" || !settled(rows, d)) return;
    const plan = editLayout(d, rows, this.qualified(), this.root.id, q.growing, q.draft);
    if (!plan) return this.deferResize();
    this.stats.reason = "resize";
    this.newPlan(plan.layout, true, plan.sources, plan.change);
  }
  private qualified() {
    return this.candidates.qualified(Date.now());
  }
  submit(c: Sample) {
    if (this.running && !this.paused) this.runtime?.submit(c);
  }
  spectate(direction: -1 | 1) {
    if (this.running && !this.paused) this.runtime?.spectate(direction);
  }
  // One short report per active area, only at pause or game over. The
  // room owner can be a viewer with no local simulation of its own.
  private collectScores(final?: Finished) {
    const d = this.directory,
      rt = this.runtime;
    if (!this.root.host || !this.running || !d || !rt) return;
    this.cancelScores();
    const owners = d.layout.workers.slice(0, d.layout.regions.length);
    const request = ++this.request;
    this.collecting = {
      request,
      final,
      data: new MatchResults(owners),
      timer: window.setTimeout(() => this.finishScores(request), 1600),
    };
    for (const id of owners) {
      if (id === this.root.id) this.readScores(rt, (rows) => this.areaScores(id, request, rows));
      else this.post(id, { op: "scores", request });
    }
  }
  private readScores(rt: Endpoint, send: (rows: ResultRow[]) => void, only?: number) {
    const take = (rows: ResultRow[]) => {
      if (this.runtime === rt && this.running) send(rows);
    };
    if (rt instanceof Coordinator) rt.results(take, only);
    else take(areaResults(rt, only));
  }
  // A change of owners can bypass the leave message. Check the saved
  // players before the new simulation drops seats outside its roster.
  private departureScores(rows: ResultRow[]) {
    const r = this.root;
    for (const row of rows) {
      if (r.host) r.departureScore(row);
      else if (!this.directory!.seats.has(row[0])) this.post(r.leaderId, { op: "departure-score", row });
    }
  }
  private areaScores(from: number, request: number, rows: ResultRow[]) {
    const c = this.collecting;
    if (c?.request === request && c.data.accept(from, rows)) this.finishScores(request);
  }
  private cancelScores() {
    if (this.collecting) clearTimeout(this.collecting.timer);
    this.collecting = undefined;
    this.pausedScores = undefined;
  }
  private finishScores(request: number) {
    const c = this.collecting,
      d = this.directory;
    if (c?.request !== request) return;
    this.cancelScores();
    if (!this.root.host || !this.running || !d || !this.root.canOrder) return;
    const final = c.final,
      rows = c.data.list(d.seats.keys());
    if (!final) {
      if (!this.paused) return;
      // A new admission may already be awaiting its spawn on the next tick.
      const ids = new Set(rows.map((row) => row[0]));
      for (const [id, join] of this.late)
        if (!join.returning && !ids.has(id) && d.seats.has(id)) rows.push([id, 0, 0, 0]);
      this.pausedScores = rows;
    }
    // Send the complete result before closing the area links. The guest
    // can keep reading it even if the owner leaves on the result screen.
    this.all({ op: "scores-team", rows, final });
    this.root.cb.regions!.scores?.(rows, final);
    if (final) {
      const w = this.root.cb.world?.(),
        me = this.runtime?.view.position;
      if (!w?.over || !me) return;
      const roster = this.roster;
      this.cancel();
      this.root.cb.regions!.restore(
        { ...w, players: [me], walls: [], zombies: [], crates: [], rockets: [], grenades: [] },
        roster,
        false,
      );
    }
  }
  inspect(done: (report?: RegionReport) => void) {
    const d = this.directory;
    if (!this.root.host || !this.paused || !this.running || !d || this.survey) return;
    const request = ++this.request;
    this.report = undefined;
    this.survey = {
      data: new Survey(d),
      request,
      done,
      timer: window.setTimeout(() => this.finishReport(), 3000),
    };
    const rt = this.runtime;
    if (rt?.primary) {
      this.read(rt, (value) => {
        if (this.survey?.request !== request) return;
        this.survey.data.add(this.root.id, value);
        this.finishReport(
          this.survey.data.report(
            this.epoch,
            this.root.id,
            rt.stats.steps,
            this.root.cb.world?.()?.players.length ?? 0,
          ),
        );
      });
    } else
      for (const id of d.layout.workers.slice(0, d.layout.regions.length))
        this.post(id, { op: "inspect", request });
  }
  private read(rt: Endpoint, done: (value: NonNullable<ReturnType<typeof reading>>) => void) {
    const take = (value: ReturnType<typeof reading>) => {
      if (value && this.runtime === rt && this.paused) done(value);
    };
    if (rt instanceof Coordinator) rt.inspect(take);
    else take(reading(rt));
  }
  private finishReport(data?: RegionReport) {
    if (!this.survey) return;
    const { timer, done } = this.survey;
    this.survey = undefined;
    this.report = data;
    clearTimeout(timer);
    done(data);
  }
  admin(command: Admin) {
    if (!this.root.host || !this.running) return false;
    this.deferResize();
    this.all({ op: "admin", command });
    this.control(command);
    return true;
  }
  // Rules travel once on the same ordered channel as pause/resume.
  // Reapply them after taking over a copy made before the pause.
  private applyFriendlyFire() {
    const rt = this.runtime;
    if (rt instanceof Coordinator) rt.friendlyFire(this.friendlyFire);
    else if (rt?.sector) rt.sector.w.friendlyFire = this.friendlyFire;
  }
  private control(command: Admin) {
    if (command === "friendly-on" || command === "friendly-off") {
      this.friendlyFire = command === "friendly-on";
      this.applyFriendlyFire();
      this.root.cb.action?.(command);
      return;
    }
    if (command === "skip") {
      if (this.runtime instanceof Coordinator) this.runtime.skip();
      else this.runtime?.sector?.waves.early();
      return;
    }
    if (command !== "pause" && command !== "resume") return;
    this.paused = command === "pause";
    if (this.runtime instanceof Coordinator) this.runtime.sync(this.until(), this.paused);
    if (!this.paused) {
      this.finishReport();
      this.report = undefined;
    }
    this.areaClock.reset();
    if (!this.paused) {
      this.lastFrame = Date.now();
      this.candidates.resume(this.lastFrame);
    }
    this.root.cb.regions!.pause(this.paused);
    if (this.paused && this.root.host) this.collectScores();
    else if (!this.paused) this.cancelScores();
  }

  private reserve(id: number, via: number, path?: Path) {
    const d = this.directory!;
    d.seats.set(id, via);
    // The guest can introduce itself before the area finishes admitting
    // it. Accept its name and link badge as soon as the owner reserves it.
    if (!this.root.host && !this.root.paths.has(id)) this.root.paths.set(id, isPath(path) ? path : "direct");
    if (this.runtime?.worker === via) this.links?.add(id);
  }
  joined(id: number) {
    if (!this.working) return false;
    this.deferResize();
    const r = this.root;
    if (!this.running) {
      if (this.phase === "freeze" || this.replacement || this.seeded) {
        this.holding.add(id);
        this.stats.heldJoins++;
        r.send(id, { type: "holding" });
        return true;
      }
      this.cancel();
      return false;
    }
    const d = this.directory!;
    if (d.layout.workers.length === 1 && r.canOrder && this.runtime?.primary) {
      // The first teammate is also the first backup. Install that copy
      // before showing the game, so the host can refresh immediately.
      r.send(id, { type: "holding" });
      this.stats.joins++;
      r.cb.regions!.member(id, true);
      this.redraw();
      return true;
    }
    const loads = d.layout.regions.map(() => 0);
    for (const via of d.seats.values()) if (via < loads.length) loads[via]++;
    const via = loads.indexOf(Math.min(...loads));
    const me = this.runtime?.view.position;
    const area = me ? d.player(me) : via;
    this.late.set(id, { via, area, at: Date.now() });
    const layout = { ...d.layout, seats: [...d.seats, [id, via] as [number, number]] };
    r.send(id, { type: "holding" });
    this.post(id, {
      op: "plan",
      layout,
      early: this.policy.early,
      late: true,
      paused: this.paused,
      friendlyFire: this.friendlyFire,
      names: r.names.snapshot(),
      paths: packPaths(layout.seats, r.paths),
    });
    this.all({ op: "reserve", id, via, path: r.paths.get(id) });
    this.reserve(id, via);
    return true;
  }
  private admit(id: number, via: number, area: number) {
    const r = this.root;
    if (id !== r.id && !r.paths.has(id)) r.paths.set(id, "direct");
    (this.runtime ?? this.locked)?.join(id, via, area);
    if (!this.running) return;
    if (r.host && this.runtime!.primary) this.admitted(r.id, id);
    else if (this.runtime!.worker >= 0) this.post(r.leaderId, { op: "admitted", id });
    this.stats.joins++;
    this.resize = 0;
    // A new seat can join a paused match. Its counters start at zero
    // without polling all the simulation workers a second time.
    if (this.paused && this.pausedScores && !this.pausedScores.some((row) => row[0] === id)) {
      this.pausedScores.push([id, 0, 0, 0]);
    }
    r.cb.regions!.member(id, true);
  }
  private admitted(from: number, id: number) {
    const join = this.late.get(id);
    if (!join?.waiting?.delete(from) || join.waiting.size) return;
    this.post(id, { op: "go", remaining: this.root.remainingLease });
    const owner = this.directory!.layout.workers[join.area];
    if (owner === this.root.id) this.runtime?.enter(id);
    else this.post(owner, { op: "spawn", id });
  }
  left(id: number) {
    this.deferResize();
    this.messages.forget(id);
    this.candidates.forget(id);
    this.delayedBackup.delete(id);
    if (this.holding.delete(id)) return true;
    if (!this.working) return false;
    if (!this.running) {
      if (this.phase === "freeze") {
        this.retireWitness(id);
        return true;
      }
      if (this.replacement) {
        // The departing browser may be a second owner. Re-check the old
        // journals and restart a direct replacement if possible.
        this.recover("departure");
        return true;
      }
      if (this.seeded) {
        this.fallback(this.seeded);
        return true;
      }
      this.cancel();
      return false;
    }
    const d = this.directory!;
    if (d.layout.regions.length === 1) {
      if (d.layout.workers.includes(id)) this.redraw();
      else {
        this.all({ op: "leave", id });
        this.depart(id);
      }
      return true;
    }
    if (d.layout.workers.includes(id) || !this.policy.keepAreas(this.root.paths.size + 1)) {
      this.recover("departure");
      return true;
    }
    this.all({ op: "leave", id });
    this.depart(id);
    return true;
  }
  private depart(id: number) {
    this.stats.leaves++;
    this.transient.delete(id);
    this.late.delete(id);
    this.returning.delete(id);
    this.rejoining.delete(id);
    this.redirected.delete(id);
    this.directory?.seats.delete(id);
    if (this.pausedScores) {
      const row = this.pausedScores.findIndex((item) => item[0] === id);
      if (row >= 0) {
        if (this.root.host) this.root.departureScore(this.pausedScores[row]);
        this.pausedScores.splice(row, 1);
      }
    }
    if (this.directory?.layout.away)
      this.directory.layout.away = this.directory.layout.away.filter((v) => v !== id);
    this.links?.remove(id);
    // The host's camera may never have seen this player. Ask the owner
    // before queuing the removal on the same worker.
    if (this.runtime?.primary) this.readScores(this.runtime, (rows) => this.departureScores(rows), id);
    this.runtime?.leave(id);
    if (!this.root.host) this.root.paths.delete(id);
    this.root.names.set(id, "");
    this.root.cb.regions!.member(id, false);
  }
  private reportLoss(links: Links, id: number) {
    const r = this.root;
    if (r.host) return this.lost(r.id, id);
    if (id !== r.leaderId) return this.post(r.leaderId, { op: "lost", id });
    // Both channels to a missing host can close together. WebKit may
    // deliver the area close first while the room channel still says
    // "open". Give it a turn to close before reporting back to that host.
    const upstream = r.peers.get(1);
    if (!upstream?.online) return;
    const epoch = this.epoch;
    setTimeout(() => {
      if (
        this.running &&
        this.epoch === epoch &&
        this.links === links &&
        r.peers.get(1) === upstream &&
        !links.peers.has(id)
      )
        this.post(id, { op: "lost", id });
    }, 50);
  }
  private lost(from: number, other: number) {
    const d = this.directory;
    if (
      !d ||
      !this.running ||
      !d.seats.has(other) ||
      !d.seats.has(from) ||
      !d.neighbors(from).includes(other)
    )
      return;
    if (d.layout.workers.includes(from) && d.layout.workers.includes(other)) this.rememberLoss(from, other);
    const id = d.layout.workers.includes(from) ? other : from;
    if (!this.transient.has(id)) this.transient.set(id, Date.now());
  }
  // A single lost camera is independent of every area's game state.
  // Reopen just that viewer's existing route. Keep its input sequence
  // and inventory. Only confirmed receipt of a new full view ends repair.
  private relink(id: number, now: number) {
    const d = this.runtime!.d,
      via = d.seats.get(id);
    if (!this.running || this.recovery || via === undefined || this.rejoining.has(id)) return;
    if (this.root.reconnecting(d.layout.workers[via])) return;
    this.deferResize();
    const worker = d.layout.workers[via],
      request = ++this.request;
    this.rejoining.set(id, { request, at: now });
    this.introductions.delete(id + "/" + worker);
    this.introductions.delete(worker + "/" + id);
    this.post(worker, { op: "reopen", id, request });
    if (id === this.root.id) this.reopen(id, request);
    else this.post(id, { op: "reopen", id, request });
  }
  private reopen(id: number, request: number) {
    const rt = this.runtime,
      l = this.links;
    if (!this.running || !rt || !l || !finite(request)) return;
    const via = rt.d.seats.get(id);
    if (via === undefined || rt.d.layout.workers.includes(id)) return;
    if (id === this.root.id) this.waitingView = { request, sent: false };
    else if (via === rt.worker) rt.mute(id);
    else return;
    const other = rt.worker < 0 ? rt.d.layout.workers[via] : id;
    l.remove(other);
    l.add(other);
  }
  private viewing(id: number, request: number) {
    if (this.rejoining.get(id)?.request !== request) return;
    this.rejoining.delete(id);
    this.transient.delete(id);
    this.stats.relinked++;
  }
  // A room helper can disappear together with a primary. Its guests
  // may miss the replacement plan. Reopen just their camera, using the
  // route already installed on every survivor during the handoff.
  private reattach(id: number) {
    const d = this.directory!,
      via = d.seats.get(id);
    if (via === undefined || d.layout.workers.includes(id) || this.late.has(id)) return;
    this.rejoining.delete(id);
    this.returning.delete(id);
    this.transient.delete(id);
    this.deferResize();
    this.late.set(id, { via, area: 0, at: Date.now(), returning: true });
    const layout = { ...d.layout, seats: [...d.seats], away: d.layout.away?.filter((v) => v !== id) };
    this.post(id, {
      op: "plan",
      layout,
      early: this.policy.early,
      late: true,
      paused: this.paused,
      friendlyFire: this.friendlyFire,
      names: this.root.names.snapshot(),
      paths: packPaths(layout.seats, this.root.paths),
    });
    if (d.layout.away?.includes(id)) {
      this.all({ op: "back", id });
      this.back(id);
    } else {
      // A new document has no camera or area link. Only this viewer
      // and the worker serving it need to exchange a new offer.
      const worker = d.layout.workers[via];
      this.introductions.delete(id + "/" + worker);
      this.introductions.delete(worker + "/" + id);
      if (worker === this.root.id) this.reopen(id, ++this.request);
      else this.post(worker, { op: "reopen", id, request: ++this.request });
    }
  }
  private back(id: number) {
    const d = this.directory;
    if (!d?.layout.away?.includes(id)) return;
    d.layout.away = d.layout.away.filter((v) => v !== id);
    if (this.runtime?.worker === d.seats.get(id)) {
      this.runtime?.mute(id);
      this.links?.add(id);
    }
  }
  reconnect(id: number, reload = false) {
    if (!this.working) return false;
    // A replacement plan assumes existing workers already have the names.
    // Send the roster just to the browser that lost it on reload.
    const worker = reload && this.directory?.layout.workers.includes(id);
    this.root.send(id, worker ? this.opening(this.roster) : { type: "holding" });
    if (this.running) {
      this.deferResize();
      const d = this.runtime!.d;
      if (!d.seats.has(id) && !this.late.has(id)) return this.joined(id);
      if (reload && d.layout.workers.length > 1 && !d.layout.workers.includes(id) && !this.late.has(id)) {
        this.reattach(id);
        return true;
      }
      if (d.layout.regions.length === 1) {
        this.redraw();
        return true;
      }
      if (d.layout.away?.includes(id)) {
        this.reattach(id);
        return true;
      }
      if (d.seats.has(id) && !d.layout.workers.includes(id) && !this.late.has(id)) {
        // A helper can disappear without breaking a viewer's independent
        // game channel. Refresh membership on the new room link and check
        // the original view is still up before considering any remap.
        const request = ++this.request;
        this.returning.set(id, { request, at: Date.now() });
        const seats = [...d.seats];
        this.post(id, {
          op: "refresh",
          request,
          seats,
          names: this.root.names.snapshot(),
          paths: packPaths(seats, this.root.paths),
          paused: this.paused,
          friendlyFire: this.friendlyFire,
        });
      } else {
        // A reloaded coordinator cannot report its previous journal.
        // Query surviving copies immediately, keeping the same quorum.
        if (reload) this.candidates.deferAssignment(id, Date.now());
        this.recover("returning seat", reload ? id : undefined);
      }
    } else if (!this.active) this.cancel();
    return true;
  }
  private refresh(msg: Extract<Intent, { op: "refresh" }>) {
    const r = this.root,
      rt = this.runtime,
      d = this.directory;
    if (!this.running || !rt || rt.worker >= 0 || !d || !finite(msg.request) || !Array.isArray(msg.seats))
      return;
    this.deferResize();
    if (!this.links?.ready || !rt.view.position) return;
    const peers = new Map(msg.seats);
    if (peers.get(r.id) !== rt.service || peers.size !== msg.seats.length) return;
    const ids = [...peers.keys()];
    r.names.restore(msg.names, ids);
    restorePaths(msg.seats, msg.paths, r.leaderId, r.paths);
    for (const id of [...rt.d.seats.keys()]) if (!peers.has(id)) this.depart(id);
    for (const [id, via] of peers)
      if (!rt.d.seats.has(id)) {
        d.seats.set(id, via);
        this.admit(id, via, 0);
      }
    if (this.friendlyFire !== msg.friendlyFire)
      this.control(msg.friendlyFire ? "friendly-on" : "friendly-off");
    if (this.paused !== msg.paused) this.control(msg.paused ? "pause" : "resume");
    r.cb.connection();
    r.register();
    this.post(r.leaderId, { op: "refreshed", request: msg.request });
  }
  private pauseLinks(live = false) {
    this.cancelScores();
    this.cancelBoot();
    if (this.runtime instanceof Coordinator) this.runtime.freeze(live);
    this.draining = undefined;
    this.phase = "freeze";
    this.finishReport();
    this.report = undefined;
    // A room election stops the links locally before the replacement
    // broadcasts its freeze. Suspending twice must preserve healthy peers.
    if (this.restart && !this.links?.suspended) {
      this.links?.close();
      this.links = undefined;
    } else this.links?.suspend();
    this.retained ??= this.runtime;
    this.replacement = undefined;
    this.locked = undefined;
    this.runtime = undefined;
    clearTimeout(this.timer);
    clearInterval(this.interval);
    this.transient.clear();
    this.quiet.clear();
    this.returning.clear();
    this.rejoining.clear();
    this.waitingView = undefined;
    this.late.clear();
    this.previous = [];
    this.introductions.clear();
    this.expiry = this.asked = 0;
  }
  // The term of the room owner also fences area assignments. Keep local
  // copies while the existing signaling election reconnects the survivors.
  election() {
    this.messages.clear();
    // Before go, a first assignment has no live journals. The elected
    // browser can safely resume the lobby or the previous small game.
    if (!this.active || (!this.runtime && !this.retained)) {
      this.reset();
      return;
    }
    this.pauseLinks();
    this.recovery = undefined;
  }
  elected() {
    if (this.phase !== "freeze" || !this.root.host) return false;
    this.recover("room election");
    return true;
  }
  private recover(reason: string, missing?: number) {
    const r = this.root;
    if (!r.host || r.closed || this.recovery) return;
    const d = this.retained?.d ?? this.runtime?.d ?? this.directory;
    if (!d) return this.unrecoverable();
    this.stats.reason = [...this.late.values()].some((p) => !p.returning) ? "admission" : reason;
    this.stats.repairs++;
    this.pauseLinks();
    this.directory = d;
    const round = ++this.round;
    const workers = new Set(
      d.layout.workers.filter(
        (id) => id === r.id || (id !== missing && r.paths.has(id) && !r.reconnecting(id)),
      ),
    );
    this.recovery = { round, workers, claimed: new Map(), chosen: new Map(), copies: new Map() };
    this.all({ op: "freeze", round });
    // If two browsers disappear together the room may have noticed
    // only one. Check missing reporters before assigning the next map.
    this.deadline(1000, () => {
      if (this.recovery !== undefined && this.recovery.round === round)
        for (const id of this.recovery.workers) r.checkWorker(id);
      this.deadline(1800, () => this.select());
    });
    const retained = this.retained;
    if (workers.has(r.id) && retained)
      this.afterFreeze(retained, () => {
        if (this.recovery?.round === round) this.index(r.id, retained.statuses);
      });
  }
  private retireWitness(id: number) {
    const rec = this.recovery,
      d = this.directory;
    if (!rec || !d) return;
    const worker = d.layout.workers.indexOf(id);
    if (worker < 0) return;
    // A second browser can close between the freeze order and the
    // reports. Do not select an unavailable source or wait for its reply.
    rec.workers.delete(id);
    for (const [area, rows] of rec.claimed)
      rec.claimed.set(
        area,
        rows.filter((row) => row.worker !== worker),
      );
    if (rec.chosen.size) {
      // A selected source may already be sending its copy. Fence all
      // replies to that request and ask the remaining browsers again.
      if ([...rec.chosen.values()].includes(id)) {
        this.recovery = undefined;
        this.recover("departure");
      }
    } else if (!rec.workers.size) this.select();
  }
  private index(from: number, rows: [number, number][]) {
    const rec = this.recovery,
      d = this.directory!;
    if (!rec?.workers.delete(from) || !Array.isArray(rows) || rows.length > 4) return;
    const worker = d.layout.workers.indexOf(from);
    for (const pair of rows) {
      if (!Array.isArray(pair)) return;
      const [a, index] = pair;
      if (
        !finite(a) ||
        a >= d.layout.regions.length ||
        !finite(index) ||
        !index ||
        (worker !== a && !d.backups(a).includes(worker))
      )
        continue;
      const claims = rec.claimed.get(a) ?? [];
      if (!claims.some((o) => o.worker === worker)) claims.push({ worker, index });
      rec.claimed.set(a, claims);
    }
    if (!rec.workers.size) this.select();
  }
  private select() {
    const rec = this.recovery,
      d = this.directory!;
    if (!rec || rec.chosen.size || rec.probing === "asking") return;
    // At the first deadline some peers can still be draining queued
    // packets from a busy fight. Ask just the missing witnesses once.
    // No clock runs during this wait. Never mix a partially chosen set
    // with newly arrived evidence or accept a shorter prefix on timeout.
    const incomplete = d.layout.regions.some((_, i) => {
      const claims = rec.claimed.get(i) ?? [];
      return !claims.some((c) => c.worker === i) && claims.length < requiredReports(d.backups(i).length);
    });
    if (incomplete) {
      if (rec.retried || !rec.workers.size) return this.unrecoverable();
      rec.retried = true;
      this.stats.indexRetries++;
      for (const id of rec.workers) this.post(id, { op: "freeze", round: rec.round });
      this.deadline(LEASE_MS - 2800, () => this.select());
      return;
    }
    if (
      d.layout.regions.length > 1 &&
      this.stats.reason === "room election" &&
      !rec.probing &&
      this.policy.keepAreas(this.roster.length) &&
      this.qualified().length < d.layout.regions.length &&
      this.root.peers.size >= d.layout.regions.length
    ) {
      // A new room owner has never measured spare guests. If it previously
      // owned an area, recruit a replacement before moving any checkpoints.
      // Keep the candidate check bounded even when no one replies.
      rec.probing = "asking";
      const ask = () =>
        this.lobby.poll(this.root, Date.now(), (id, token) => this.post(id, { op: "probe", token }));
      ask();
      this.deadline(900, () => {
        ask();
        this.deadline(160, () => {
          if (this.recovery !== rec) return;
          rec.probing = "done";
          this.candidates.seed(this.readyPlayers, 0, Date.now());
          this.select();
        });
      });
      return;
    }
    for (let i = 0; i < d.layout.regions.length; i++) {
      const claims = rec.claimed.get(i) ?? [];
      // A primary knows its own prefix. Without it, at least one of the
      // required witnesses has every published update. Choose the most
      // advanced surviving report, never a delayed or missing one.
      const best = claims.sort(
        (a, b) => b.index - a.index || Number(b.worker === i) - Number(a.worker === i),
      )[0];
      if (!best) return this.unrecoverable();
      rec.chosen.set(i, d.layout.workers[best.worker]);
    }
    // Most departures move just one checkpoint over a game channel.
    // A re-cut, a partial admission or loss of enough candidates needs
    // the slower path that joins the whole map once.
    const roster = this.roster.filter((id) => !this.holding.has(id));
    if (
      d.layout.regions.length > 1 &&
      !["resize", "fault", "transfer failed", "admission"].includes(this.stats.reason) &&
      this.policy.keepAreas(roster.length) &&
      this.root.canOrder
    ) {
      const sources = Array.from(rec.chosen.values());
      const pool = this.qualified().filter((id) => !rec.workers.has(id));
      const plan = replaceWorkers(d, roster, pool, this.root.id, sources);
      if (plan) {
        this.recovery = undefined;
        this.newPlan(plan, true, sources);
        return;
      }
    }
    this.deadline(8000, () => this.unrecoverable());
    for (const [area, source] of rec.chosen) {
      if (source === this.root.id) this.acceptCopy(source, area, this.retained?.copy(area));
      else this.post(source, { op: "pull", area, round: rec.round });
    }
  }
  private acceptCopy(id: number, area: number, data?: Copy) {
    const rec = this.recovery;
    if (!rec || !data || rec.chosen.get(area) !== id || rec.copies.has(area)) return;
    rec.copies.set(area, data);
    if (rec.copies.size !== rec.chosen.size) return;
    const d = this.directory!,
      r = this.root;
    clearTimeout(this.timer);
    try {
      const roster = this.roster;
      for (const id of d.seats.keys()) if (!roster.includes(id)) d.seats.delete(id);
      for (const copy of rec.copies.values()) this.departureScores(copyResults(copy));
      const restored = fold(
        d,
        d.layout.regions.map((_, i) => rec.copies.get(i)!),
        roster,
      );
      this.recovery = undefined;
      this.stats.folds++;
      const pool = this.qualified().filter((id) => !rec.workers.has(id));
      if (
        !restored.over &&
        d.layout.regions.length > 1 &&
        pool.length >= 2 &&
        this.policy.keepAreas(roster.length) &&
        r.canOrder &&
        this.stats.reason !== "fault"
      ) {
        this.seeded = restored;
        this.newPlan(
          assign(restored, roomSalt(r.code), pool, Math.min(this.policy.target(roster.length), pool.length)),
          true,
        );
      } else this.fallback(restored);
    } catch (error) {
      this.stats.reason = "recovery " + String(error);
      this.unrecoverable();
    }
  }
  private fallback(w: World) {
    const r = this.root,
      roster = this.roster,
      paused = this.paused;
    w.friendlyFire = this.friendlyFire;
    // Membership may change during negotiation of the replacement links.
    const game = new Game([], 0, w);
    const keep = new Set(roster);
    for (const p of w.players) if (!keep.has(p.id)) r.departureScore(resultRow(p));
    game.w.players = game.w.players.filter((p) => keep.has(p.id));
    if (!w.over) for (const id of roster) if (!game.w.players.some((p) => p.id === id)) game.addPlayer(id);
    if (!game.w.players.some((p) => p.health)) w.over = true;
    if (w.over) {
      this.cancel();
      return r.cb.regions!.restore(w, roster, paused);
    }
    if (!r.canOrder) return this.unrecoverable();
    this.pauseLinks();
    this.recovery = undefined;
    this.seeded = w;
    this.policy.reset();
    this.retry = Date.now() + 4500;
    this.newPlan(this.whole(w, this.qualified()), true);
  }
  private unrecoverable() {
    this.root.failure("recovery");
  }
  private fault(reason: string, workerStopped = false) {
    const r = this.root;
    if (r.closed || this.phase === "idle" || this.phase === "freeze") return;
    this.stats.failures++;
    this.stats.reason = reason;
    if (!r.host) {
      this.post(r.leaderId, {
        op: "trouble",
        workerStopped: workerStopped && this.running ? true : undefined,
      });
      if (this.running) this.pauseLinks();
      return;
    }
    if (this.running) return this.recover("fault");
    if (this.replacement) return this.recover("transfer failed");
    if (this.seeded) {
      // The first assignment has no older running map to recover. Avoid
      // an infinite loop if the same guest keeps missing setup messages.
      if (++this.retries > 2) return this.unrecoverable();
      const checkpoint = this.seeded;
      if (reason === "timeout" && this.directory?.layout.regions.length === 1)
        for (const id of this.pending) {
          if (this.seeded !== checkpoint) return;
          if (id !== r.id) r.restartSeat(id);
        }
      if (this.seeded === checkpoint) this.fallback(checkpoint);
      return;
    }
    this.cancel();
    this.retry = Date.now() + 30000;
  }
  cancel() {
    if (this.root.host && this.working) this.all({ op: "abort" });
    this.reset();
  }
  reset() {
    this.cancelScores();
    this.finishReport();
    this.report = undefined;
    this.links?.close(this.root.closed);
    this.phase = "idle";
    this.restart = false;
    this.paused = false;
    this.friendlyFire = false;
    this.cancelBoot();
    if (this.runtime instanceof Coordinator) this.runtime.close();
    if (this.retained instanceof Coordinator) this.retained.close();
    this.runtime = this.locked = this.retained = undefined;
    this.replacement = this.draining = undefined;
    this.directory = this.seeded = this.links = this.recovery = undefined;
    this.pending.clear();
    this.messages.clear();
    this.holding.clear();
    this.transient.clear();
    this.quiet.clear();
    this.returning.clear();
    this.rejoining.clear();
    this.waitingView = undefined;
    this.late.clear();
    this.introductions.clear();
    this.previous = [];
    clearTimeout(this.timer);
    clearInterval(this.interval);
    this.ready = false;
    this.expiry = this.asked = this.authorityTimeout = this.resize = 0;
    this.candidates.reset();
    this.retries = 0;
    this.firstProgress.clear();
    this.delayedBackup.clear();
    this.policy.reset();
    this.broken.clear();
  }
  receive(from: number, text: string) {
    const r = this.root;
    if (r.transport || r.closed || !r.cb.regions) return;
    const checkpoint = !r.host || (this.recovery && [...this.recovery.chosen.values()].includes(from));
    const seal = this.draining && this.directory?.layout.workers.includes(from);
    const msg = this.messages.receive(from, text, checkpoint ? "checkpoint" : seal ? "seal" : "single");
    if (!msg || msg.term !== r.term || !finite(msg.epoch)) return;
    try {
      if (
        (!this.working && !r.cb.world?.()) ||
        ((this.running || this.phase === "freeze") && msg.epoch === this.epoch)
      ) {
        if (
          !r.host &&
          from === 1 &&
          msg.op === "probe" &&
          finite(msg.token) &&
          Date.now() - this.lastTrial >= 700
        ) {
          this.lastTrial = Date.now();
          const ms100 = this.running ? (document.hidden ? -1 : 0) : capacitySample();
          this.post(r.leaderId, { op: "profile", token: msg.token, ms100 });
          return;
        }
        if (r.host && msg.op === "profile") {
          this.lobby.record(from, msg.token, msg.ms100, Date.now());
          return;
        }
      }
      if (r.host) {
        if (msg.epoch !== this.epoch || !r.paths.has(from) || !this.working) return;
        this.ownerMessage(from, msg);
      } else if (from === 1) this.roomMessage(msg);
    } catch (e) {
      this.fault("control " + String(e));
    }
  }
  private ownerMessage(from: number, msg: Msg) {
    const r = this.root;
    switch (msg.op) {
      case "viewing":
        return this.viewing(from, msg.request);
      case "refreshed":
        if (this.returning.get(from)?.request === msg.request) {
          this.returning.delete(from);
          this.stats.refreshed++;
        }
        return;
      case "warmReady":
        return this.readyFrom(from, msg.id);
      case "sealed":
        return this.newBoundary(from, msg.id, msg.value);
      case "scores-area":
        return this.areaScores(from, msg.request, msg.rows);
      case "departure-score": {
        const layout = this.directory?.layout;
        if (layout && layout.workers.slice(0, layout.regions.length).includes(from) && validRow(msg.row))
          r.departureScore(msg.row);
        return;
      }
      case "reading": {
        const survey = this.survey;
        if (!survey || msg.request !== survey.request || !this.runtime) return;
        survey.data.add(from, msg.value);
        const data = survey.data.report(
          this.epoch,
          r.id,
          this.runtime.stats.steps,
          r.cb.world?.()?.players.length ?? 0,
        );
        if (data) this.finishReport(data);
        return;
      }
      case "ice":
        return this.introduce(from, msg.offer);
      case "online":
        return this.online(from);
      case "admitted": {
        // A fighter may cross a border the moment the first input lands.
        // Confirm every route first. No active clock waits for this.
        return this.admitted(from, msg.id);
      }
      case "landed": {
        const seat = this.late.get(from);
        if (seat?.waiting?.size === 0) {
          if (seat.returning) this.stats.reattached++;
          this.late.delete(from);
          if (this.paused && this.pausedScores)
            this.post(from, { op: "scores-team", rows: this.pausedScores });
        }
        return;
      }
      case "locked":
        if (this.phase === "lock" && this.pending.delete(from) && !this.pending.size) this.unlock();
        return;
      case "trouble": {
        const layout = this.directory?.layout;
        // A stopped worker may relinquish its own assignment only. Keep
        // the player connected and use the usual witness checks before
        // requesting a direct transfer from a surviving backup.
        if (msg.workerStopped === true) {
          if (!this.running || !layout?.workers.includes(from)) return;
          this.stats.failures++;
          this.candidates.deferAssignment(from, Date.now());
          return this.recover("worker stopped");
        }
        return this.fault("peer fault");
      }
      case "quiet": {
        const d = this.directory;
        if (!d || !this.running || this.paused || this.draining) return;
        const area = d.layout.workers.indexOf(msg.id);
        if (
          area >= 0 &&
          area < d.layout.regions.length &&
          d.backups(area).includes(d.layout.workers.indexOf(from))
        )
          r.checkWorker(msg.id);
        return;
      }
      case "lost":
        return this.lost(from, msg.id);
      case "blocked":
        return this.blockedLink(from, msg.id);
      case "renew": {
        if (!this.running || !r.peers.get(from)?.online) return;
        this.candidates.observe(this.directory!, from, msg, Date.now(), this.paused);
        if (this.directory?.layout.workers.includes(from))
          this.post(from, { op: "grant", ms: r.remainingLease });
        return;
      }
      case "index":
        if (msg.round === this.recovery?.round && this.recovery?.workers.has(from)) {
          // Existing workers already passed the two-sample admission check.
          // Recheck their current health and link to a newly elected owner.
          if (this.stats.reason === "room election")
            this.candidates.observe(this.directory!, from, msg.status, Date.now(), this.paused, true);
          this.index(from, msg.rows);
        }
        return;
      case "copy":
        if (msg.round === this.recovery?.round) this.acceptCopy(from, msg.area, msg.data);
        return;
    }
  }
  private roomMessage(msg: Msg) {
    const r = this.root;
    if (msg.op === "plan") {
      if (
        msg.epoch < this.epoch ||
        (msg.epoch === this.epoch && !(msg.late && this.directory?.layout.away?.includes(r.id))) ||
        !validLayout(msg.layout, r.leaderId) ||
        !msg.layout.seats.some(([id]) => id === r.id)
      )
        return;
      this.epoch = msg.epoch;
      this.policy.early = msg.early === true;
      this.paused = msg.paused === true;
      this.friendlyFire = msg.friendlyFire === true;
      restorePaths(msg.layout.seats, msg.paths, r.leaderId, r.paths);
      if ((msg.late || msg.layout.regions.length === 1) && msg.names)
        r.names.restore(
          msg.names,
          msg.layout.seats.map((s) => s[0]),
        );
      this.connect(msg.layout, !!msg.restart, !!msg.late, msg.sources, msg.change);
      return;
    }
    if (this.epoch !== msg.epoch || !this.working) return;
    switch (msg.op) {
      case "abort":
        this.reset();
        return;
      case "refresh":
        this.refresh(msg);
        return;
      case "reopen":
        return this.reopen(msg.id, msg.request);
      case "back":
        if (this.running) this.back(msg.id);
        return;
      case "ice":
        if (msg.offer?.to === r.id && finite(msg.from))
          void this.links?.signal(msg.from, msg.offer.answer, msg.offer.sdp);
        return;
      case "scout": {
        if (!this.running || !finite(msg.id)) return;
        this.draining = { id: msg.id, growing: msg.growing, at: Date.now(), rows: new Map(), step: "scout" };
        const rt = this.runtime!;
        if (rt instanceof Coordinator) return rt.scout(msg.id, msg.growing);
        const s = rt.sector;
        if (s) {
          const value = sealed(rt.worker, rt.journal.latest, s.copy, s.bounds, msg.growing);
          this.post(r.leaderId, { op: "sealed", id: msg.id, value });
        }
        return;
      }
      case "warm":
        if (
          this.draining?.id === msg.id &&
          this.draining.step === "scout" &&
          validLayout(msg.map?.layout, r.leaderId)
        )
          this.preconnect(msg.map);
        return;
      case "drain":
        if (this.draining?.id === msg.id && this.draining.step === "ready") {
          this.draining.step = "stop";
          if (this.runtime instanceof Coordinator) {
            const { id, growing, draft } = this.draining;
            this.runtime.drain({ id, growing, draft });
          }
        }
        return;
      case "continue":
        if (this.draining?.id === msg.id) this.deferResize();
        return;
      case "scores":
        if (this.running && this.runtime?.primary && finite(msg.request)) {
          this.readScores(this.runtime, (rows) =>
            this.post(r.leaderId, { op: "scores-area", request: msg.request, rows }),
          );
        }
        return;
      case "scores-team":
        if (validResults(msg.rows) && (msg.final ? validFinish(msg.final) : this.paused)) {
          if (!msg.final) this.pausedScores = msg.rows;
          r.cb.regions!.scores?.(msg.rows, msg.final);
        }
        return;
      case "inspect": {
        if (this.paused && this.running && this.runtime && finite(msg.request)) {
          this.read(this.runtime, (value) =>
            this.post(r.leaderId, { op: "reading", value, request: msg.request }),
          );
        }
        return;
      }
      case "lock":
        this.lock(msg);
        return;
      case "go":
        this.go(msg.remaining);
        return;
      case "grant":
        this.grant(msg.ms);
        return;
      case "admin":
        if (this.running) this.control(msg.command);
        else if (msg.command === "friendly-on" || msg.command === "friendly-off")
          this.friendlyFire = msg.command === "friendly-on";
        else if (this.phase === "lock" && (msg.command === "pause" || msg.command === "resume"))
          this.paused = msg.command === "pause";
        return;
      case "access":
        if (finite(msg.id) && finite(msg.via)) this.access(msg.id, msg.via);
        return;
      case "bridge":
        if (this.phase === "connect") this.links?.bridge(msg.a, msg.b, msg.via);
        return;
      case "reserve":
        if (this.working) this.reserve(msg.id, msg.via, msg.path);
        return;
      case "admit":
        this.admit(msg.id, msg.via, msg.area);
        return;
      case "spawn":
        if (this.running) this.runtime?.enter(msg.id);
        return;
      case "leave":
        this.depart(msg.id);
        return;
      case "freeze":
        this.round = msg.round;
        this.pauseLinks();
        if (this.retained && this.retained.worker >= 0) {
          const rt = this.retained;
          this.afterFreeze(rt, () => {
            if (this.round === msg.round)
              this.post(r.leaderId, {
                op: "index",
                round: msg.round,
                rows: rt.statuses,
                status: this.capacity(rt),
              });
          });
        }
        return;
      case "pull": {
        const data = this.retained?.copy(msg.area);
        if (data && msg.round === this.round)
          this.post(r.leaderId, { op: "copy", round: msg.round, area: msg.area, data });
        return;
      }
    }
  }
}
