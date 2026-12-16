import { areaSummary, validSummary, type AreaSummary } from "./area-summary.ts";
import { checkpointHash } from "./game.ts";
import type { Room, Signal } from "./room.ts";
import { DIRECT_LINKS, CHILDREN, LEASE_MS, MAX_PLAYERS } from "./session.ts";

export const DELEGATE_AT = 8,
  RETURN_BELOW = 6;
export type Admin = "pause" | "resume" | "skip" | "friendly-on" | "friendly-off";
export type Transition = Admin | "switch" | "restore";
type Message = {
  op:
    | "prepare"
    | "admit"
    | "offer"
    | "answer"
    | "joined"
    | "start"
    | "ready"
    | "go"
    | "leave"
    | "fault"
    | "lost"
    | "stop"
    | "inspect"
    | "summary"
    | Admin;
  summary?: AreaSummary;
  id?: number;
  count?: number;
  late?: boolean;
  sdp?: string;
  tick?: number;
  hash?: number;
  remaining?: number;
};
type Envelope = Message & { epoch: number; term: number };
export type BattleTransport = {
  owner: number;
  signal: (s: Signal) => void;
  failed: () => void;
  lost: (id: number) => void;
  allowed: () => boolean;
};
export function gameLinks(players: number) {
  // Enough direct links for all eligible coordinators plus headroom. The
  // room owner is never a forwarder. Keep space for the existing seat cap.
  return Math.min(
    DIRECT_LINKS,
    Math.max(8, Math.ceil(players / 5) + 2, 1 + Math.ceil((players - 2) / (CHILDREN + 1))),
  );
}

// The root Room owns the invitation, membership, elections and WebSocket.
// A second tree of ordinary WebRTC links carries battle data directly.
// Only setup and explicitly requested room actions use the root tree.
export class Authority {
  layer?: Room;
  captain = 0;
  epoch = 0;
  active = false;
  private running = false;
  private pending = new Set<number>();
  private timer = 0;
  private retry = 0;
  private expires = 0;
  private request = 0;
  private suspended = false;
  private progress = 0;
  private tick = -1;
  private watch = 0;
  private losses = new Map<number, number>();
  private admitted = new Set<number>();
  private offered = new Set<number>();
  private answered = new Set<number>();
  private candidates = new Set<number>();
  readonly stats = { handoffs: 0, returns: 0, failed: 0, bytes: 0 };
  private inspection?: (s: AreaSummary | undefined) => void;
  private inspectTimer = 0;
  report?: AreaSummary;
  inspect(cb: (s: AreaSummary | undefined) => void) {
    if (!this.root.host || !this.active || !this.root.cb.paused?.()) return;
    clearTimeout(this.inspectTimer);
    this.inspection = cb;
    this.inspectTimer = window.setTimeout(() => {
      this.inspection = undefined;
      cb(undefined);
    }, 2000);
    this.post(this.captain, { op: "inspect" });
  }
  private readonly root: Room;
  constructor(root: Room) {
    this.root = root;
  }
  capable(id: number) {
    if (this.root.paths.has(id)) this.candidates.add(id);
  }
  private post(id: number, msg: Message) {
    const text = "#" + JSON.stringify({ ...msg, epoch: this.epoch, term: this.root.term });
    if (text.length > 11998) return this.fault();
    this.stats.bytes += text.length;
    this.root.setupMessage(id, text);
  }
  choose(choices: number[]) {
    const r = this.root,
      w = r.cb.world?.();
    if (
      !r.host ||
      r.transport ||
      !r.splitAuthority ||
      r.local ||
      !r.sharding ||
      !r.cb.action ||
      this.layer ||
      !r.canOrder ||
      !w ||
      w.over ||
      w.players.length < DELEGATE_AT ||
      w.players.length > MAX_PLAYERS - CHILDREN ||
      w.players.length !== r.paths.size + 1 ||
      Date.now() < this.retry
    )
      return;
    const candidate = choices.find((id) => this.candidates.has(id) && r.peers.get(id)?.online);
    if (!candidate) return;
    this.epoch++;
    const prepare: Message = { op: "prepare", id: candidate, count: w.players.length };
    this.open(candidate, w.players.length);
    for (const id of r.paths.keys()) this.post(id, prepare);
    this.pending = new Set([r.id, ...r.paths.keys()]);
    this.pending.delete(candidate);
    // Keep the owner on a direct link as an ordinary player, even when its
    // permanent ID is 1. Helpers never carry room ownership.
    for (const id of this.pending) this.admit(id);
    this.deadline(12000);
  }
  private admit(id: number) {
    this.admitted.add(id);
    this.post(this.captain, { op: "admit", id });
  }
  private deadline(ms: number) {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.fault(), ms);
  }
  private open(captain: number, count: number) {
    this.captain = captain;
    const root = this.root;
    const layer: Room = root.createBattle(
      captain,
      {
        owner: root.leaderId,
        allowed: () => this.running && Date.now() < this.expires && Date.now() >= this.expires - LEASE_MS,
        signal: (s) => {
          if (this.layer !== layer) return;
          if (s.type === "offer" || s.type === "answer")
            this.post(root.leaderId, { op: s.type, id: s.id, sdp: s.sdp });
          else if (s.type === "full" || s.type === "restart") this.fault();
        },
        lost: (id) => {
          if (this.layer === layer) this.lost(id);
        },
        failed: () => {
          if (this.layer === layer) this.fault();
        },
      },
      (id) => {
        if (this.layer !== layer || !layer.host) return;
        if (this.running) root.cb.join(id);
        else layer.send(id, { type: "holding" });
        this.post(root.leaderId, { op: "joined", id });
      },
      (id, name) => {
        if (this.layer !== layer) return;
        if (!layer.host) return this.fault();
        if (this.admitted.delete(id)) {
          if (this.running) root.cb.leave(id, name);
          else this.fault();
        }
      },
    );
    this.layer = layer;
    layer.directLimit = gameLinks(count);
  }
  // The game leader asks for the remaining lease in its regular idle
  // acknowledgement. Count from the request on its own clock. A delayed
  // message can never extend the room owner's original grant.
  requestLease() {
    if (!this.running || !this.layer?.host || this.request) return false;
    this.request = Date.now();
    return true;
  }
  grant(ms: number) {
    if (!this.request || !Number.isSafeInteger(ms) || ms < 0 || ms > LEASE_MS) return;
    this.expires = this.request + ms;
    this.request = 0;
  }
  // Regular game steps never transit the room owner. Only a client that
  // passed the ordered handoff may start the replacement clock.
  private activate() {
    this.root.beginBattle(this.layer!);
    this.active = true;
    this.progress = Date.now();
    this.root.cb.action?.("switch");
    this.stats.handoffs++;
    if (this.root.host) {
      this.watch = window.setInterval(() => {
        const world = this.root.cb.world?.();
        if (!this.active || !world || world.over || this.suspended || this.tick !== world.tick) {
          this.progress = Date.now();
          this.tick = world?.tick ?? -1;
        } else if (Date.now() - this.progress > 3000) this.fault();
      }, 500);
    }
  }
  admin(op: Admin) {
    if (!this.root.host || !this.active) return false;
    if (op === "pause" || op === "resume") {
      this.suspended = op === "pause";
      this.progress = Date.now();
    }
    this.post(this.captain, { op });
    return true;
  }
  joined(id: number) {
    if (!this.layer) return false;
    if (!this.running || this.root.paths.size + 1 > MAX_PLAYERS - CHILDREN) {
      const included = this.active;
      this.restore();
      return included;
    }
    this.root.send(id, { type: "holding" });
    this.pending.add(id);
    this.post(id, { op: "prepare", id: this.captain, count: this.root.paths.size + 1, late: true });
    this.admit(id);
    this.deadline(10000);
    return true;
  }
  left(id: number) {
    this.candidates.delete(id);
    if (!this.layer) return false;
    if (!this.running || id === this.captain || this.root.paths.size + 1 < RETURN_BELOW) {
      const included = this.active;
      this.restore();
      return included;
    }
    this.pending.delete(id);
    if (!this.pending.size) clearTimeout(this.timer);
    this.admitted.delete(id);
    this.post(this.captain, { op: "leave", id });
    return true;
  }
  // An intentional exit can arrive just after the browser closed its
  // battle link. Give the ordered membership event time to arrive.
  lost(id: number) {
    if (this.losses.has(id)) return;
    this.losses.set(
      id,
      window.setTimeout(() => {
        if (this.losses.delete(id) && this.layer) this.post(this.root.leaderId, { op: "lost", id });
      }, 650),
    );
  }
  fault() {
    if (!this.layer) return;
    if (this.root.host) {
      this.stats.failed++;
      this.restore(true);
    } else {
      this.running = false;
      this.post(this.root.leaderId, { op: "fault" });
    }
  }
  restore(failed = false) {
    if (!this.layer || !this.root.host) return;
    const resume = this.active;
    for (const id of this.root.paths.keys()) this.post(id, { op: "stop" });
    this.clear();
    this.retry = Date.now() + (failed ? 30000 : 5000);
    if (resume) {
      this.stats.returns++;
      this.root.cb.action?.("restore");
    }
  }
  clear() {
    const layer = this.layer;
    this.layer = undefined;
    this.captain = 0;
    this.expires = this.request = 0;
    clearTimeout(this.inspectTimer);
    this.inspection = this.report = undefined;
    this.running = this.active = this.suspended = false;
    this.pending.clear();
    this.admitted.clear();
    this.offered.clear();
    this.answered.clear();
    for (const t of this.losses.values()) clearTimeout(t);
    this.losses.clear();
    clearTimeout(this.timer);
    clearInterval(this.watch);
    if (layer) this.root.endBattle(layer);
  }
  reset() {
    this.clear();
    this.candidates.clear();
    this.epoch = this.retry = 0;
  }
  receive(from: number, text: string) {
    if (this.root.transport || text.length > 11998 || this.root.closed) return;
    let msg: Envelope;
    try {
      msg = JSON.parse(text.slice(1));
    } catch {
      return;
    }
    const r = this.root;
    if (!msg || msg.term !== r.term || !Number.isSafeInteger(msg.epoch) || msg.epoch <= 0) return;
    const { op, id = 0 } = msg;
    if (!Number.isSafeInteger(id) || id < 0) return;
    if (r.host) {
      if (!this.layer || this.epoch !== msg.epoch || (from !== r.id && !r.paths.has(from))) return;
      if (op === "fault") return this.fault();
      if (
        op === "answer" &&
        from === id &&
        this.offered.has(id) &&
        !this.answered.has(id) &&
        typeof msg.sdp === "string"
      ) {
        this.answered.add(id);
        this.post(this.captain, { op, id, sdp: msg.sdp });
      }
      if (op === "ready" && this.active && !this.running && this.pending.delete(from) && !this.pending.size) {
        clearTimeout(this.timer);
        if (!r.canOrder) return this.restore();
        this.running = true;
        this.post(this.captain, { op: "go", remaining: r.remainingLease });
      }
      if (from !== this.captain) return;
      // When both connections vanished the room service is already
      // expiring this seat. Keep the other players on their game links.
      if (op === "lost" && this.admitted.has(id) && !r.reconnecting(id)) return this.fault();
      if (op === "summary" && this.inspection) {
        clearTimeout(this.inspectTimer);
        const cb = this.inspection;
        this.inspection = undefined;
        this.report = validSummary(msg.summary) && msg.summary.leader === from ? msg.summary : undefined;
        cb(this.report);
      }
      if (op === "offer" && this.admitted.has(id) && !this.offered.has(id) && typeof msg.sdp === "string") {
        this.offered.add(id);
        if (id === r.id) void this.layer.signal({ type: "offer", id, sdp: msg.sdp, term: r.term });
        else this.post(id, { op, id, sdp: msg.sdp });
      }
      if (
        op === "joined" &&
        !this.active &&
        this.answered.has(id) &&
        this.pending.delete(id) &&
        !this.pending.size
      ) {
        const w = r.cb.world?.();
        if (!w || w.over || !r.canOrder || r.cb.paused?.()) return this.restore();
        r.flush();
        this.pending = new Set(r.paths.keys());
        this.activate();
        const handoff = { op: "start", tick: w.tick, hash: checkpointHash(w) } as const;
        for (const who of r.paths.keys()) this.post(who, handoff);
        this.deadline(3500);
      } else if (op === "joined" && this.running && this.pending.delete(id) && !this.pending.size)
        clearTimeout(this.timer);
      return;
    }
    if (from !== 1) return;
    if (
      op === "prepare" &&
      msg.epoch > this.epoch &&
      id > 1 &&
      msg.count !== undefined &&
      Number.isSafeInteger(msg.count) &&
      msg.count >= RETURN_BELOW &&
      msg.count <= MAX_PLAYERS
    ) {
      this.clear();
      this.epoch = msg.epoch;
      this.open(id, msg.count);
      if (msg.late) this.activate();
      return;
    }
    if (!this.layer || msg.epoch !== this.epoch) return;
    const layer = this.layer;
    if (op === "stop") {
      this.clear();
      return;
    }
    if (op === "offer" && !layer.host && id === r.id && typeof msg.sdp === "string")
      void layer.signal({ type: op, id, sdp: msg.sdp, term: r.term });
    if (op === "start" && !this.active) {
      const w = r.cb.world?.();
      if (!w || w.tick !== msg.tick || checkpointHash(w) !== msg.hash) return this.fault();
      this.activate();
      if (layer.host) this.request = Date.now();
      this.post(r.leaderId, { op: "ready" });
    }
    if (!layer.host) return;
    if (op === "admit" && id && id !== r.id && !this.admitted.has(id)) {
      this.admitted.add(id);
      layer.directLimit = Math.max(layer.directLimit, gameLinks(this.admitted.size + 1));
      void layer.signal({ type: "hello", id, term: r.term });
    }
    if (op === "answer" && this.admitted.has(id) && typeof msg.sdp === "string")
      void layer.signal({ type: op, id, sdp: msg.sdp, term: r.term });
    if (op === "inspect" && this.running && r.cb.paused?.()) {
      this.post(r.leaderId, { op: "summary", summary: areaSummary(layer.placement) });
    }
    if (op === "go" && this.active && !this.running) {
      this.running = true;
      this.grant(msg.remaining ?? 0);
      r.cb.action?.("switch");
    }
    if (op === "leave" && this.admitted.has(id)) {
      clearTimeout(this.losses.get(id));
      this.losses.delete(id);
      layer.drop(id);
    }
    if (
      this.running &&
      (op === "pause" || op === "resume" || op === "skip" || op === "friendly-on" || op === "friendly-off")
    )
      r.cb.action?.(op);
  }
}
