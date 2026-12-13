import { Branches, CHILDREN, DIRECT_LINKS, GROUP_INPUT, InputBatch } from "./fanout.ts";
import { checkpointHash, type World } from "./game.ts";
import { GAME_VERSION } from "./version.ts";
import { Repairs } from "./repairs.ts";
import { packWorld, unpackWorld } from "./snapshot.ts";
import { Heartbeat } from "./heartbeat.ts";
import { ECHO, MAX_PLAYERS, MAX_RESTARTS, SETUP_TIMEOUT } from "./session.ts";
import { catchUp, RecentSteps, Rewind, type Checkpoint } from "./recovery.ts";
import {
  PAIR,
  PAIR_THRESHOLD,
  MAX_STEP_BYTES,
  pairForLinks,
  type RoutedStep,
  StepDecoder,
  StepEncoder,
  decodeInput,
  encodeInput,
  type Sample,
  type Step,
} from "./wire.ts";
import { directWait, isPath, selectedPath, type Path } from "./connection.ts";
import { cleanName, PlayerNames } from "./names.ts";
import { decodePulse } from "./area-routing.ts";
import { PlacementObserver } from "./placement-observer.ts";
declare const __SIGNAL__: string, __STUN__: string;
export type Packet =
  | { type: "input"; command: Sample }
  | { type: "sync" }
  | { type: "lobby"; count: number }
  | { type: "holding" }
  | { type: "pause"; value: boolean }
  | Step
  | { type: "member"; id: number; joined: boolean; path?: Path }
  | {
      type: "state";
      world: World | null;
      startSeed?: number;
      checkpoint?: Checkpoint;
      revision?: number;
      baseline?: string;
      areaVersion?: 1;
      paused: boolean;
      roster: number[];
      paths?: [number, Path][];
      names?: [number, string][];
    }
  | { type: "name"; id: number; name: string }
  | { type: "path"; id: number; path: Path }
  | { type: "leave" };
type Link = {
  pc: RTCPeerConnection;
  channel?: RTCDataChannel;
  canTurn: boolean;
  viaTurn: boolean;
  advertisedRoute?: boolean;
  retrying?: boolean;
  retryTimer?: number;
  ms?: number;
  measuredAt?: number;
  measuring?: boolean;
  observed?: Path;
  reported?: Path;
  online: boolean;
  timeout: number;
  partial: string;
  standbySent?: boolean;
  syncPending?: boolean;
  forwarding?: boolean;
  probe?: number;
  closing?: boolean;
};
type Signal = {
  type:
    | "ready"
    | "hello"
    | "bye"
    | "offer"
    | "answer"
    | "turn"
    | "restart"
    | "vacant"
    | "leader"
    | "standby"
    | "full"
    | "return"
    | "resumed"
    | "check";
  token?: string;
  standby?: boolean;
  term?: number;
  leader?: number;
  members?: number[];
  compact?: boolean;
  id: number;
  sdp?: string;
  iceServers?: RTCIceServer[];
  turn?: boolean;
};
type Control = Signal | { type: "attached" | "detached" | "lost" | "quality"; id: number; path?: Path };
type Callbacks = {
  ready: () => void;
  join: (id: number) => void;
  leave: (id: number, name: string) => void;
  packet: (id: number, data: Packet) => void;
  connection: () => void;
  fail: (reason: string) => void;
  // Only a browser with a usable copy can coordinate.
  rank?: () => number;
  world?: () => World | undefined;
  transfer?: (members?: number[]) => void;
  resume?: (compact: boolean) => void;
};
export function roomCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return [...crypto.getRandomValues(new Uint8Array(6))].map((i) => alphabet[i % alphabet.length]).join("");
}

// WebSockets handle membership and connection setup. All game traffic uses WebRTC,
// including TURN when a direct connection is impossible.
// Without a signal service, tabs on the same origin can still introduce each other.
export class Room {
  code: string;
  host: boolean;
  id = 1;
  leaderId = 1;
  term = 0;
  private vacant = 0;
  private voted = 0;
  private registered = false;
  private preference = 0;
  private priorRelay = false;
  private electionRetries = 0;
  // Counts the ordered updates accepted since the room opened. Unlike a
  // game tick this also orders restarts, pauses and membership changes.
  private revision = 0;
  private repairing = false;
  private compact = false;
  private migrating?: Set<number>;
  private migrationTimer = 0;
  private quickResume = 0;
  local = false;
  cb: Callbacks;
  peers = new Map<number, Link>();
  readonly placement = new PlacementObserver();
  gameBytesSent = 0;
  observeAreas = false;
  // A guest's upstream link is always keyed as 1, including a forwarded
  // connection. Its other physical links, if any, are downstream peers.
  readonly branches = new Branches();
  directLimit = DIRECT_LINKS;
  private admissions = new Map<number, Signal>();
  private admissionTimer = 0;
  private admitting = false;
  private recovering = new Map<number, number>();
  // The benchmark counts all restarts. Only consecutive failures exhaust
  // the handshake budget. A successful connection starts a fresh attempt.
  private retries = new Map<number, number>();
  private attempts = new Map<number, number>();
  private unsignaled = new Set<number>();
  private checked = new Map<number, number>();
  private repairs = new Repairs((id) => {
    if (this.closed || !this.host || !this.paths.has(id) || this.recovering.has(id)) return "gone";
    const link = this.peers.get(this.branches.parent.get(id) ?? id);
    if (!link?.online || link.closing) return "gone";
    if (this.migrating || (link.channel?.bufferedAmount ?? 0) > 96000) return "busy";
    this.cb.packet(id, { type: "sync" });
    return "sent";
  });
  private batch = new InputBatch((bytes) => {
    const upstream = this.peers.get(1);
    if (upstream) this.write(1, upstream, bytes);
  });
  private lobbyTimer = 0;
  private started = false;
  lobbyCount = 1;
  paths = new Map<number, Path>();
  names = new PlayerNames();
  socket?: WebSocket;
  tabs?: BroadcastChannel;
  closed = false;
  ready = false;
  timer = 0;
  private guestSetup?: Signal;
  private encoder = new StepEncoder();
  private heldStep?: RoutedStep;
  private heldInput?: Uint8Array<ArrayBuffer>;
  private lastButtons = -1;
  private decoder = new StepDecoder();
  private previousDecoder?: StepDecoder;
  private rewind = new Rewind();
  private recent = new RecentSteps();
  private statsTimer = 0;
  constructor(host: boolean, code: string, cb: Callbacks) {
    this.host = host;
    this.code = code;
    this.cb = cb;
    queueMicrotask(() => this.connect());
  }
  private resumeKey?: string;
  private retryTimer = 0;
  private signalRetries = 0;
  private signalDeadline = 0;
  private giveUp = 0;
  private requested = 0;
  private heartbeat = new Heartbeat();
  get canOrder() {
    return !this.closed && this.host && this.heartbeat.valid;
  }
  connect() {
    if (this.closed) return;
    this.timer = window.setTimeout(() => this.failure("timeout"), SETUP_TIMEOUT);
    if (!("RTCPeerConnection" in window)) {
      this.failure("network");
      return;
    }
    if (location.protocol === "file:" && !__SIGNAL__) {
      this.useTabs();
      return;
    }
    this.openSocket();
  }
  private retrySignal(election: boolean) {
    if (!this.signalDeadline) {
      this.signalDeadline = Date.now() + SETUP_TIMEOUT;
      // A replacement socket can itself remain stuck in CONNECTING.
      if (this.resumeKey) this.giveUp = window.setTimeout(() => this.failure("replaced"), SETUP_TIMEOUT);
    }
    if (Date.now() >= this.signalDeadline) return this.failure(this.resumeKey ? "replaced" : "timeout");
    const count = election ? this.electionRetries++ : this.signalRetries++;
    const delay = Math.min(1900, (election ? 400 : 180) * 2 ** count) + Math.random() * 200;
    clearTimeout(this.retryTimer);
    this.retryTimer = window.setTimeout(() => this.openSocket(), delay);
  }
  private openSocket() {
    if (this.closed) return;
    try {
      const url = new URL(__SIGNAL__ || "/signal", location.href);
      url.protocol = url.protocol === "https:" || url.protocol === "wss:" ? "wss:" : "ws:";
      url.searchParams.set("room", this.code);
      url.searchParams.set("v", String(GAME_VERSION));
      url.searchParams.set("role", this.host ? "host" : "join");
      this.requested = Date.now();
      const s = (this.socket = this.resumeKey
        ? new WebSocket(url, "bh5." + this.resumeKey)
        : new WebSocket(url));
      s.onmessage = (e) => {
        if (this.closed || this.socket !== s) return;
        if (e.data === ECHO) return this.heartbeat.acknowledge();
        void this.signal(JSON.parse(e.data));
      };
      s.onclose = (e) => {
        if (this.closed || this.socket !== s) return;
        this.heartbeat.stop();
        if (e.code === 4011) return this.failure("full");
        if (e.code === 4009) return this.failure("version");
        if (e.code === 4012) {
          // A replacement may reach the service before it has processed
          // the old socket's close. Give it two more tries. Revocation of
          // the live socket is final and never extends a host's authority.
          if (!this.ready && this.resumeKey && this.signalRetries <= 2) return this.retrySignal(false);
          return this.failure("replaced");
        }
        // A friend opening the invite during a handoff has no seat yet.
        // Retry that gap up to the original connection deadline.
        if (e.code === 4004 && e.reason === "Changing host") return this.retrySignal(true);
        if (e.code === 4004 || e.code === 4001) return this.failure(e.code === 4004 ? "missing" : "taken");
        if (this.resumeKey && e.code < 4000) {
          this.ready = false;
          return this.retrySignal(false);
        }
        if (!this.ready && !__SIGNAL__ && e.code === 1006) return this.useTabs();
        this.failure("closed");
      };
    } catch {
      this.failure("network");
    }
  }
  private watch() {
    if (!this.socket || !this.resumeKey) return;
    this.heartbeat.attach(this.socket, this.host, this.requested, () => {
      if (this.host) this.distribute("~");
      else if (this.registered && !this.vacant && this.socket?.readyState === WebSocket.OPEN)
        this.socket.send(JSON.stringify({ type: "suspect", term: this.term || undefined }));
    });
  }
  private restored(s: Signal) {
    if (
      s.id !== this.id ||
      (s.term ?? 0) !== this.term ||
      s.leader !== this.leaderId ||
      s.token !== this.resumeKey
    )
      return this.failure("replaced");
    this.ready = true;
    this.signalDeadline = this.signalRetries = 0;
    clearTimeout(this.giveUp);
    this.watch();
    if (!this.host) {
      this.registered = s.standby === true;
      const link = this.peers.get(1);
      if (link?.online) {
        link.standbySent = false;
        this.register();
      }
      return;
    }
    const live = new Set(s.members);
    for (const id of new Set([
      ...this.paths.keys(),
      ...this.peers.keys(),
      ...this.branches.parent.keys(),
      ...this.admissions.keys(),
    ])) {
      if (!live.has(id)) this.drop(id);
    }
    for (const id of live) this.checkReturn(id);
    this.drainAdmissions();
    this.cb.ready();
  }
  private checkReturn(id: number) {
    if (this.admissions.has(id)) return;
    const via = this.branches.parent.get(id);
    const link = this.peers.get(id);
    if (link?.online || (via && this.paths.has(id) && !this.recovering.has(id))) return;
    if (link) this.release(id, link);
    if (via) {
      this.branches.release(id);
      this.control(via, { type: "bye", id });
    }
    this.reassign(id);
  }
  useTabs() {
    if (!("BroadcastChannel" in window)) {
      this.failure("network");
      return;
    }
    this.local = true;
    const tabs = (this.tabs = new BroadcastChannel("bh-" + GAME_VERSION + "-" + this.code));
    this.id = this.host ? 1 : 2 + crypto.getRandomValues(new Uint16Array(1))[0];
    tabs.onmessage = (e) => {
      const s = e.data as Signal;
      if (this.host && (s.type === "hello" || s.type === "answer")) this.signal(s);
      if (!this.host && s.id === this.id && (s.type === "offer" || s.type === "full")) this.signal(s);
    };
    this.signal({ type: "ready", id: this.id });
    if (!this.host) tabs.postMessage({ type: "hello", id: this.id });
  }
  // Browser helpers receive their setup messages over the established
  // upstream data channel. The signaling service still sees one room owner.
  private relaySignal(s: Signal) {
    if (!this.host && s.type !== "answer") return this.control(1, s);
    if (this.tabs) this.tabs.postMessage(s);
    else if (this.socket?.readyState === WebSocket.OPEN)
      this.socket.send(JSON.stringify({ ...s, term: this.term || undefined }));
  }
  private control(id: number, msg: Control) {
    const link = this.peers.get(id);
    if (!link?.online || link.channel?.readyState !== "open") return;
    try {
      link.channel.send("!" + JSON.stringify(msg));
    } catch {
      this.evict(id, link);
    }
  }
  reject(id: number) {
    if (!this.host) return;
    this.admissions.delete(id);
    this.relaySignal({ type: "full", id });
    // The failed admission never entered the roster.
    this.paths.delete(id);
    this.drop(id);
  }
  // Start offers as space becomes available. A busy helper or an unfinished
  // handshake is temporary. Neither is permission to exceed the direct limit.
  private drainAdmissions() {
    if (this.closed || !this.host || this.admitting || !this.admissions.size) return;
    this.admitting = true;
    try {
      for (const [id, request] of this.admissions) {
        const returning = this.paths.has(id);
        if (this.migrating && !returning) continue;
        const assigned = this.peers.size + this.branches.parent.size;
        const capacity = this.directLimit * (this.local ? 1 : 1 + CHILDREN);
        if (assigned >= capacity || (!returning && this.paths.size >= capacity)) {
          this.reject(id);
          continue;
        }
        if (!this.local && this.peers.size >= this.directLimit) {
          const via = this.branches.choose(this.peers, this.peers.size > 1 ? this.avoid.get(id) : undefined);
          if (!via) {
            // Offers drain on connect/drop. Buffered data can clear without
            // either event, so retry a temporarily congested group too.
            if (
              !this.admissionTimer &&
              [...this.peers.values()].some((p) => p.online && (p.channel?.bufferedAmount ?? 0) > 64000)
            )
              this.admissionTimer = window.setTimeout(() => {
                this.admissionTimer = 0;
                this.drainAdmissions();
              }, 150);
            break;
          }
          this.admissions.delete(id);
          if (this.branches.assign(id, via)) this.control(via, request);
          continue;
        }
        this.admissions.delete(id);
        const pending = this.offer(id, request, false);
        const attempt = this.peers.get(id);
        pending.catch(() => {
          if (this.closed || this.peers.get(id) !== attempt) return;
          if (attempt) this.drop(id);
          else this.reject(id);
        });
      }
    } finally {
      this.admitting = false;
    }
  }
  private connected(id: number, path: Path) {
    const existing = this.paths.has(id);
    this.attempts.delete(id);
    this.checked.delete(id);
    this.avoid.delete(id);
    this.paths.set(id, path);
    this.cancelRecovery(id);
    if (this.migrating?.has(id)) {
      // Open the new link, including the forwarding path. All returning
      // replicas receive a single shared checkpoint once they are attached.
      this.send(id, { type: "holding" });
      this.migrating.delete(id);
      if (!this.migrating.size) this.resume();
      else if (!this.quickResume && this.migrating.size <= Math.max(1, this.paths.size * 0.05)) {
        // A single sleeping tab should not stall everyone else. Late seats
        // stay reserved and receive a private snapshot when they return.
        this.quickResume = window.setTimeout(() => this.resume(), 1500);
      }
    } else if (existing) {
      this.broadcast({ type: "path", id, path });
      this.cb.packet(id, { type: "sync" });
    } else {
      this.cb.join(id);
    }
    this.drainAdmissions();
  }
  private routeControl(from: number, msg: Control) {
    if (!Number.isSafeInteger(msg?.id) || msg.id <= 1) return;
    const { id, type } = msg;
    if (this.host) {
      if (this.branches.parent.get(id) !== from) return;
      if (type === "offer" && typeof msg.sdp === "string") this.relaySignal({ type, id, sdp: msg.sdp });
      if (type === "turn") this.relaySignal({ type, id });
      if (type === "attached" && (!this.paths.has(id) || this.recovering.has(id))) {
        this.connected(id, msg.path === "relayed" ? "relayed" : "direct");
      }
      if (type === "detached") this.drop(id);
      if (type === "lost") {
        this.branches.release(id);
        this.reassign(id);
      }
      if (type === "quality" && isPath(msg.path) && this.paths.has(id) && msg.path !== this.paths.get(id)) {
        this.paths.set(id, msg.path);
        this.broadcast({ type: "path", id, path: msg.path });
      }
    } else if (from === 1 && id !== this.id) {
      if (type === "hello" && this.peers.size > CHILDREN) return;
      if (type === "hello" || type === "answer" || type === "turn" || type === "bye")
        void this.signal(msg, true);
    }
  }
  private register() {
    const link = this.peers.get(1);
    if (
      this.host ||
      this.local ||
      !link?.online ||
      link.standbySent ||
      this.socket?.readyState !== WebSocket.OPEN
    )
      return;
    link.standbySent = true;
    this.socket.send(JSON.stringify({ type: "standby", term: this.term || undefined, compact: true }));
  }
  private vote() {
    if (
      !this.vacant ||
      this.voted === this.vacant ||
      !this.registered ||
      this.host ||
      this.peers.get(1)?.online ||
      this.socket?.readyState !== WebSocket.OPEN
    )
      return;
    this.voted = this.vacant;
    this.requested = Date.now();
    const weight = this.repairing ? 0 : (this.cb.rank?.() ?? 0);
    const rank = weight > 0 ? Math.min(15, weight + this.preference) : 0;
    const world = this.cb.world?.();
    this.socket.send(
      JSON.stringify({
        type: "claim",
        term: this.vacant,
        rank,
        revision: this.revision,
        playing: !!world,
        digest: world && rank ? checkpointHash(world) : undefined,
      }),
    );
  }
  private changeLeader(s: Signal) {
    if (!s.term || s.term <= this.term || this.host) return;
    this.placement.reset();
    this.term = s.term;
    this.leaderId = s.id;
    this.vacant = 0;
    this.host = this.leaderId === this.id;
    this.watch();
    // Fence every old channel and deferred send before accepting a new offer.
    for (const [id, link] of this.peers) this.release(id, link);
    clearTimeout(this.timer);
    clearInterval(this.statsTimer);
    this.statsTimer = 0;
    this.batch.reset();
    this.heldStep = this.heldInput = undefined;
    this.lastButtons = -1;
    this.encoder.reset();
    this.previousDecoder = this.host ? undefined : this.decoder;
    if (this.host) this.rewind.clear();
    this.decoder = new StepDecoder();
    if (!this.host) {
      this.guestSetup = s;
      this.cb.transfer?.();
      this.timer = window.setTimeout(() => this.failure("timeout"), SETUP_TIMEOUT);
      return;
    }
    const members = s.members ?? [];
    this.compact = s.compact === true;
    this.started = false;
    this.paths.clear();
    for (const member of members) {
      this.paths.set(member, "direct");
      this.recovering.set(
        member,
        window.setTimeout(() => this.drop(member), SETUP_TIMEOUT),
      );
    }
    this.migrating = new Set(members);
    this.cb.transfer?.(members);
    if (!members.length) this.resume();
    else this.migrationTimer = window.setTimeout(() => this.resume(), 6500);
  }
  private resume() {
    if (!this.migrating || this.closed) return;
    clearTimeout(this.migrationTimer);
    clearTimeout(this.quickResume);
    this.quickResume = 0;
    this.migrating = undefined;
    this.cb.resume?.(this.compact);
    this.recent.clear();
    this.drainAdmissions();
  }
  recover(world: World | undefined, roster: number[], checkpoint: Checkpoint) {
    if (world && world.tick > checkpoint.tick) return this.rewind.restore(world, roster, checkpoint, this.id);
    return catchUp(world, roster, checkpoint, this.previousDecoder, this.id);
  }
  async signal(s: Signal, downstream = false) {
    if (this.closed) return;
    if (!downstream && s.type === "full" && this.local && !this.host) return this.failure("full");
    if (!downstream && s.type === "vacant") {
      if (!this.host && s.term && s.term > this.term && s.id === this.leaderId) {
        this.vacant = s.term;
        const link = this.peers.get(1);
        // A v5 vacancy is announced only after the previous host explicitly
        // left or lost its authority. Ignore any buffered old-term traffic.
        if (link) this.lost(1, link);
        this.vote();
      }
      return;
    }
    if (!downstream && s.type === "resumed") return this.restored(s);
    if (!downstream && s.type === "leader") return this.changeLeader(s);
    if (!downstream && s.type !== "ready" && (s.term ?? 0) !== this.term) return;
    if (s.type === "standby" && !downstream && s.id === this.id) {
      this.registered = true;
      return;
    }
    const epoch = this.term;
    const offering = this.host || downstream;
    const id = offering ? s.id : 1;
    let current = this.peers.get(id);
    try {
      if (s.type === "ready") {
        this.id = s.id;
        this.leaderId = s.leader ?? 1;
        this.term = s.term ?? 0;
        if (!this.host) this.guestSetup = s;
        this.ready = true;
        this.resumeKey = s.token;
        this.signalDeadline = 0;
        this.watch();
        if (this.host) clearTimeout(this.timer);
        this.cb.ready();
        return;
      }
      const link = this.peers.get(id);
      if (!offering && s.type === "restart") {
        if (link) this.release(id, link);
        this.guestSetup = s;
        clearTimeout(this.timer);
        this.timer = window.setTimeout(() => this.failure("timeout"), SETUP_TIMEOUT);
        return;
      }
      if (this.host) {
        if (s.type === "return") return this.checkReturn(id);
        if (s.type === "check") {
          if (!this.paths.has(id) || this.recovering.has(id) || this.migrating) return;
          const previous = this.checked.get(id);
          this.checked.set(id, Date.now());
          if (!previous || Date.now() - previous > 9500) {
            // Confirm the route first. A sleeping helper can keep the channel
            // open even when it has stopped forwarding.
            const via = this.branches.parent.get(id) ?? id;
            const peer = this.peers.get(via);
            if (peer) this.write(via, peer, "~", via === id ? "" : "@" + id + ":");
          } else if (Date.now() - previous >= 2500) {
            const via = this.branches.parent.get(id);
            if (via) {
              this.branches.release(id);
              this.control(via, { type: "bye", id });
              this.reassign(id, via);
            } else if (link) this.lost(id, link);
          }
          return;
        }
        if (s.type === "bye") {
          this.admissions.delete(id);
          if (this.recovering.has(id)) return this.drop(id);
          if (this.paths.has(id)) this.unsignaled.add(id);
        }
        const via = this.branches.parent.get(id);
        if (via) {
          this.control(via, s);
          if (s.type === "bye" && !this.paths.has(id)) this.branches.release(id);
          return;
        }
        if (s.type === "hello" && !link) {
          this.admissions.set(id, s);
          this.drainAdmissions();
          return;
        }
      }
      if (s.type === "bye") {
        if (!link?.online) this.drop(id);
        else this.probe(id, link);
        return;
      }
      if (s.type === "turn" && link && !link.online && link.canTurn && s.iceServers?.length) {
        if (offering && !link.retrying) return;
        this.release(id, link);
        if (offering) {
          const offer = this.offer(id, s, true);
          current = this.peers.get(id);
          await offer;
        } else this.guestSetup = s;
      } else if (offering && s.type === "hello" && !link) {
        const offer = this.offer(id, s, false);
        current = this.peers.get(id);
        await offer;
      } else if (!offering && s.type === "offer" && !link) {
        current = this.makeLink(1, this.guestSetup, this.guestSetup?.type === "turn");
        const { pc } = current;
        this.guestSetup = undefined;
        pc.ondatachannel = (e) => {
          if (this.peers.get(1)?.pc === pc) this.attach(1, e.channel);
        };
        await pc.setRemoteDescription({ type: "offer", sdp: s.sdp });
        await this.describe(1, pc, await pc.createAnswer());
      } else if (link && offering && s.type === "answer" && !link.online) {
        clearTimeout(link.retryTimer);
        await link.pc.setRemoteDescription({ type: "answer", sdp: s.sdp });
        if (!link.online && !link.viaTurn && this.peers.get(id) === link) {
          link.retryTimer = window.setTimeout(
            () => {
              if (link.online || this.peers.get(id) !== link) return;
              if (!link.canTurn) {
                // Local signaling has no TURN. A fresh offer can still recover
                // a lost handshake without restarting the whole room.
                if (!this.local) this.lost(id, link);
                return;
              }
              link.retrying = true;
              this.relaySignal({ type: "turn", id });
            },
            link.canTurn ? directWait(link.advertisedRoute, s.sdp) : 4500,
          );
        }
      }
    } catch {
      if (epoch !== this.term || this.closed || this.peers.get(id) !== current) return;
      this.drop(id);
      if (!offering) this.failure("network");
    }
  }
  async offer(id: number, s: Signal, viaTurn: boolean) {
    const link = this.makeLink(id, s, viaTurn);
    this.attach(
      id,
      link.pc.createDataChannel("battle", { ordered: true, protocol: this.host ? "" : "branch" }),
    );
    await this.describe(id, link.pc, await link.pc.createOffer());
    if (
      !this.local &&
      !viaTurn &&
      this.peers.get(id) === link &&
      !link.online &&
      !link.pc.remoteDescription
    ) {
      // Retry the handshake itself if no answer came back. TURN is considered
      // only after a valid answer, never because an offer went unanswered.
      link.retryTimer = window.setTimeout(() => {
        if (this.peers.get(id) === link && !link.online && !link.pc.remoteDescription) this.lost(id, link);
      }, 5500);
    }
  }
  makeLink(id: number, setup?: Signal, viaTurn = false) {
    const iceServers = setup?.iceServers ?? (__STUN__ ? [{ urls: __STUN__ }] : []);
    const pc = new RTCPeerConnection({ iceServers, iceTransportPolicy: viaTurn ? "relay" : "all" });
    const link: Link = {
      pc,
      viaTurn,
      canTurn: !!setup?.turn && !viaTurn,
      online: false,
      partial: "",
      timeout: window.setTimeout(() => {
        if (this.peers.get(id)?.pc === pc) this.drop(id);
      }, 20000),
    };
    this.peers.set(id, link);
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed" || pc.connectionState === "closed") this.directClosed(id, link);
    };
    return link;
  }
  // A signaling socket can vanish while a peer is still healthy. Probe the
  // data channel before removing it instead of waiting for the ICE timeout.
  private probe(id: number, link: Link) {
    if (link.probe || this.closed) return;
    link.probe = window.setTimeout(() => {
      if (this.peers.get(id) === link) this.drop(id);
    }, 3000);
    this.write(id, link, "?");
  }
  // Explicit departures are handled by drop(). A broken link can instead
  // be re-negotiated while signaling is still available. Keep the same ID.
  private lost(id: number, link: Link) {
    if (this.closed || this.peers.get(id) !== link) return;
    if (!this.vacant && (this.local || link.probe || (!link.online && link.viaTurn))) return this.drop(id);
    if (!this.host && id !== 1) {
      this.release(id, link);
      this.control(1, { type: "lost", id });
      return;
    }
    if (!this.host && !this.resumeKey && this.socket?.readyState !== WebSocket.OPEN) return this.drop(id);
    this.release(id, link);
    if (!this.host) {
      // Only the coordinator can request a new offer. Stop forwarding while
      // the guest gets its new room snapshot and its children change helpers.
      for (const [to, child] of this.peers) this.release(to, child);
      this.vote();
      clearTimeout(this.timer);
      this.timer = window.setTimeout(() => this.failure("closed"), SETUP_TIMEOUT);
      return;
    }
    for (const child of this.branches.takeChildren(id)) this.reassign(child);
    this.reassign(id);
  }
  directClosed(id: number, link: Link) {
    if (this.peers.get(id) !== link || (!link.online && link.canTurn)) return;
    this.lost(id, link);
  }
  pathFor(id: number) {
    const path = this.paths.get(id === this.leaderId ? this.id : id);
    return isPath(path) ? path : "direct";
  }
  // Only hosts distribute labels. A guest can submit a change for its own link.
  setName(name: string) {
    const message = { type: "name", id: this.id, name } as const;
    if (!this.host) this.send(1, message);
    else if (this.names.set(this.id, name)) {
      this.broadcast(message);
      this.cb.connection();
    }
  }
  private publishPath(id: number, link: Link) {
    if (!link.observed) return;
    const path = link.observed === "direct" ? (link.reported ?? "direct") : link.observed;
    if (path === this.paths.get(id)) return;
    this.paths.set(id, path);
    this.broadcast({ type: "path", id, path });
    this.cb.connection();
  }
  async measure(id: number, link: Link) {
    if (this.closed || this.peers.get(id) !== link || !link.online || link.measuring) return;
    link.measuring = true;
    try {
      const report = await link.pc.getStats().catch(() => undefined);
      if (this.closed || this.peers.get(id) !== link) return;
      const { path: observed, ms } = selectedPath(link.pc, report);
      link.measuredAt = performance.now();
      const path = link.viaTurn ? "relayed" : observed;
      if (link.ms !== ms) {
        link.ms = ms;
        this.cb.connection();
      }
      if (link.observed !== path) {
        link.observed = path;
        if (this.host) this.publishPath(id, link);
        else if (id !== 1) this.control(1, { type: "quality", id, path });
        else this.send(1, { type: "path", id: this.id, path });
      }
    } catch {
      // Some browsers hide connection statistics. The channel can still be healthy.
    } finally {
      link.measuring = false;
    }
  }
  async describe(id: number, pc: RTCPeerConnection, desc: RTCSessionDescriptionInit) {
    await pc.setLocalDescription(desc);
    // Bundle candidates into two small signaling messages. Don't wait for
    // blocked transports after a public or TURN candidate is already usable.
    if (pc.iceGatheringState !== "complete") {
      const relay = this.peers.get(id)?.viaTurn;
      await new Promise<void>((resolve) => {
        let grace = 0;
        const finish = () => {
          clearTimeout(timer);
          clearTimeout(grace);
          pc.onicecandidate = pc.onicegatheringstatechange = null;
          resolve();
        };
        // An existing relay is evidence that the network blocks some routes.
        // On handoff give ordinary LAN/STUN candidates a fresh chance first.
        const retry = this.term > 0 && this.priorRelay && this.peers.get(id)?.canTurn;
        const timer = window.setTimeout(finish, relay ? 4200 : retry ? 800 : 1400);
        const inspect = () => {
          if (pc.iceGatheringState === "complete") return finish();
          if (grace) return;
          const sdp = pc.localDescription?.sdp ?? "";
          if (sdp.includes(relay ? " typ relay" : " typ srflx")) grace = window.setTimeout(finish, 150);
        };
        pc.onicegatheringstatechange = pc.onicecandidate = inspect;
        inspect();
      });
    }
    if (this.closed || this.peers.get(id)?.pc !== pc || !pc.localDescription) return;
    this.peers.get(id)!.advertisedRoute = pc.localDescription.sdp.includes("a=candidate:");
    this.relaySignal({
      type: desc.type === "offer" ? "offer" : "answer",
      id: id === 1 ? this.id : id,
      sdp: pc.localDescription.sdp,
    });
  }
  attach(id: number, channel: RTCDataChannel) {
    const link = this.peers.get(id);
    if (!link || link.channel) {
      channel.close();
      return;
    }
    link.channel = channel;
    channel.binaryType = "arraybuffer";
    channel.onmessage = ({ data }) => {
      if (link.retrying || this.peers.get(id) !== link) return;
      if (id === 1 && !link.online) this.join(id, link);
      this.route(id, link, data);
    };
    channel.onclose = channel.onerror = () => this.directClosed(id, link);
    if (id !== 1) {
      const open = () => {
        if (!link.retrying) this.join(id, link);
      };
      channel.onopen = open;
      if (channel.readyState === "open") open();
    }
  }
  join(id: number, link: Link) {
    if (link.online || this.closed || this.peers.get(id) !== link) return;
    link.online = true;
    clearTimeout(link.timeout);
    clearTimeout(link.retryTimer);
    clearTimeout(this.timer);
    const path = link.viaTurn ? "relayed" : "direct";
    if (this.host) this.connected(id, path);
    else if (id !== 1) this.control(1, { type: "attached", id, path });
    else {
      this.priorRelay = link.viaTurn;
      this.preference = (link.channel?.protocol === "branch" ? 0 : 2) + (link.viaTurn ? 0 : 1);
      this.cb.join(id);
    }
    link.pc.sctp?.transport?.iceTransport?.addEventListener("selectedcandidatepairchange", () => {
      void this.measure(id, link);
    });
    void this.measure(id, link);
    if (!this.statsTimer && !this.closed) {
      // Check every link on join, then rotate through them at a bounded rate.
      let next = 0;
      this.statsTimer = window.setInterval(() => {
        const online = [...this.peers].filter(([, peer]) => peer.online);
        if (!online.length) return;
        const selected = online[next++ % online.length];
        void this.measure(...selected);
        // A helper with many children still needs a recent upstream RTT.
        const upstream = !this.host && this.peers.get(1);
        if (this.observeAreas && upstream && selected[0] !== 1) void this.measure(1, upstream);
      }, 3000);
    }
  }
  // Ordinary downstream packets are identical across a branch. Addressed
  // chunks (snapshots/resyncs) and link setup stay on the intended link.
  private route(id: number, link: Link, data: string | ArrayBuffer) {
    if (!this.host && id === 1 && (data === "~" || data instanceof ArrayBuffer)) {
      this.heartbeat.seen();
      if (data === "~") {
        for (const [to, child] of this.peers) if (to !== 1 && child.forwarding) this.write(to, child, data);
        return;
      }
    }
    if (data === "?") return this.write(id, link, ".");
    if (data === ".") {
      clearTimeout(link.probe);
      link.probe = undefined;
      return;
    }
    if (!this.host && id !== 1) {
      if (!link.forwarding) return;
      if (data instanceof ArrayBuffer) {
        const body = new Uint8Array(data);
        if (body.length === 16) {
          this.batch.add(id, body.subarray(0, 8));
          this.batch.add(id, body.subarray(8));
        } else this.batch.add(id, body);
        if (typeof document !== "undefined" && document.hidden) this.batch.flush();
      } else if (typeof data === "string" && data.length <= 512 && data[0] === "{") {
        const upstream = this.peers.get(1);
        if (upstream) {
          const message = "@" + id + ":" + data;
          if (data.startsWith('{"type":"gossip"') || data.startsWith('{"type":"load"'))
            this.observeOn(upstream, message);
          else this.write(1, upstream, message);
        }
      }
      return;
    }
    if (typeof data === "string" && data[0] === "!") {
      if (data.length > 32768) return;
      let control;
      try {
        control = JSON.parse(data.slice(1));
      } catch {
        return;
      }
      this.routeControl(id, control);
      return;
    }
    if (typeof data === "string" && data[0] === "@") {
      const split = data.indexOf(":");
      if (split < 2 || split > 12) return;
      const to = Number(data.slice(1, split)),
        payload = data.slice(split + 1);
      if (this.host) {
        if (this.branches.parent.get(to) === id && this.paths.has(to)) this.incoming(to, link, payload);
      } else if (to === this.id) this.incoming(1, link, payload);
      else {
        const child = this.peers.get(to);
        if (to === 1 || !child || payload.length > 12001) return;
        if (payload.startsWith('{"type":"areas"') || payload.startsWith('{"type":"gossip"')) {
          if (child.forwarding) this.observeOn(child, payload);
          return;
        }
        this.write(to, child, payload);
        if (payload[0] !== "+") child.forwarding = true;
      }
      return;
    }
    if (!this.host && this.peers.size > 1) {
      // Copy the opaque bytes immediately, before the helper simulates a tick.
      for (const [to, child] of this.peers) if (to !== 1 && child.forwarding) this.write(to, child, data);
    }
    this.incoming(id, link, data);
  }
  incoming(id: number, link: Link, data: string | ArrayBuffer) {
    if (data instanceof ArrayBuffer) {
      const bytes = new Uint8Array(data);
      if (this.host) {
        if (bytes[0] === GROUP_INPUT) {
          this.branches.inputs(id, bytes, (from, command) => {
            if (this.paths.has(from)) this.cb.packet(from, { type: "input", command });
          });
          return;
        }
        if (bytes.length !== 8 && bytes.length !== 16) return;
        for (let i = 0; i < bytes.length; i += 8) {
          const command = decodeInput(bytes.subarray(i, i + 8));
          if (command) this.cb.packet(id, { type: "input", command });
        }
      } else if (!this.repairing) {
        const deliver = (payload: Uint8Array) => {
          const step = this.decoder.decode(payload, this.id);
          if (step) {
            this.revision++;
            this.recent.remember(step.seq, payload);
            this.cb.packet(id, step);
            const w = this.cb.world?.();
            if (w?.tick === step.seq && !this.repairing) this.rewind.remember(w, this.decoder, this.id);
          } else if (!link.syncPending) {
            link.syncPending = true;
            this.send(1, { type: "sync" });
          }
        };
        if (bytes.length > MAX_STEP_BYTES) return this.send(1, { type: "sync" });
        if (bytes[0] === PAIR) {
          const at = 3 + (bytes[1] | (bytes[2] << 8));
          if (at < 9 || at + 6 > bytes.length) return this.send(1, { type: "sync" });
          deliver(bytes.subarray(3, at));
          if (!this.repairing) deliver(bytes.subarray(at));
        } else deliver(bytes);
      }
      return;
    }
    if (typeof data !== "string" || data.length > (this.host ? 512 : 16384)) return;
    if (!this.host && data[0] === "+") {
      link.partial += data.slice(1);
      if (link.partial.length > 2_000_000) this.drop(id);
      return;
    }
    const text = link.partial + data;
    link.partial = "";
    let msg;
    try {
      msg = JSON.parse(text);
    } catch {
      return;
    }
    if (msg?.type === "leave") {
      if (!this.host && !this.local) return this.lost(1, link);
      this.drop(id);
      return;
    }
    if (msg?.type === "load") {
      if (this.observeAreas && this.host && this.paths.has(id))
        this.placement.receive(id, msg.v, performance.now());
      return;
    }
    if (msg?.type === "areas") {
      if (!this.host && id === 1 && this.observeAreas)
        this.placement.routes.subscription(this.id, this.term, msg.v);
      return;
    }
    if (msg?.type === "gossip") {
      if (this.observeAreas && (!this.host || this.paths.has(id))) {
        const pulse = decodePulse(msg.v);
        if (pulse) this.placement.routes.receive(this, id, pulse);
      }
      return;
    }
    if (!this.host && (msg?.type === "pause" || msg?.type === "state")) {
      this.heldInput = undefined;
      this.lastButtons = -1;
    }
    if (!this.host && msg?.type === "member" && msg.joined) {
      const world = this.cb.world?.();
      if (world) this.recent.joined(world.tick, msg.id);
    } else if (!this.host && (msg?.type === "pause" || msg?.type === "state" || msg?.type === "member"))
      this.recent.clear();
    if (!this.host && msg?.type === "state") {
      if (
        !Array.isArray(msg.roster) ||
        !msg.roster.length ||
        msg.roster.length > MAX_PLAYERS ||
        msg.roster.some(
          (id: unknown) => typeof id !== "number" || !Number.isInteger(id) || id < 1 || id > 0xffffffff,
        ) ||
        new Set(msg.roster).size !== msg.roster.length
      )
        return this.failure("network");
      if (msg.world) {
        const world = unpackWorld(msg.world);
        if (!world) return this.failure("network");
        msg.world = world;
      }
      this.observeAreas = msg.areaVersion === 1;
      link.syncPending = false;
      this.repairing = false;
      this.revision = Number.isSafeInteger(msg.revision) ? msg.revision : 0;
      this.decoder.reset();
      if (msg.baseline !== undefined && !this.decoder.restore(msg.baseline, msg.world?.tick, this.id))
        return this.send(1, { type: "sync" });
      this.names.restore(msg.names, msg.roster);
      this.paths.clear();
      if (Array.isArray(msg.paths)) {
        for (const entry of msg.paths)
          if (Array.isArray(entry) && isPath(entry[1])) this.paths.set(entry[0], entry[1]);
      }
    }
    if (!this.host && (msg?.type === "member" || msg?.type === "pause")) this.revision++;
    if (!this.host && msg?.type === "member") {
      if (msg.joined) this.paths.set(msg.id, isPath(msg.path) ? msg.path : "direct");
      else {
        this.paths.delete(msg.id);
        this.names.set(msg.id, "");
      }
    }
    if (msg?.type === "name") {
      if (typeof msg.name !== "string" || (this.host && msg.id !== id)) return;
      if (msg.id !== this.leaderId && !this.paths.has(msg.id)) return;
      if (this.names.set(msg.id, msg.name)) {
        if (this.host) this.broadcast({ type: "name", id, name: cleanName(msg.name) });
        this.cb.connection();
      }
      return;
    }
    if (msg?.type === "path") {
      if (!isPath(msg.path) || !this.paths.has(msg.id)) return;
      if (this.host) {
        // A guest may clarify only its own direct link, never another player's marker.
        if (id !== msg.id || msg.path === "relayed") return;
        if (this.branches.parent.has(id)) {
          if (this.paths.get(id) === "direct" && msg.path !== "direct") {
            this.paths.set(id, msg.path);
            this.broadcast({ type: "path", id, path: msg.path });
          }
          return;
        }
        if (link.viaTurn) return;
        link.reported = msg.path;
        this.publishPath(id, link);
      } else {
        this.paths.set(msg.id, msg.path);
        this.cb.connection();
      }
      return;
    }
    if (this.host) {
      // Inputs always use the validated binary codec. A guest may request
      // recovery, but cannot originate a frame, membership change or pause.
      if (msg?.type !== "sync" || !this.paths.has(id)) return;
      this.placement.forget(id);
      if (this.started) this.repairs.request(id);
      return;
    }
    if (msg && typeof msg.type === "string") this.cb.packet(id, msg);
    // On handoff the previous saves must survive until the packet callback
    // consumes the incoming checkpoint. Do not replay across a boundary.
    if (msg?.type === "lobby" || msg?.type === "state" || msg?.type === "member" || msg?.type === "pause")
      this.rewind.clear();
    if (msg?.type === "lobby" || msg?.type === "state") this.previousDecoder = undefined;
    if (msg?.type === "lobby" || msg?.type === "state") this.register();
  }
  // The lobby shows a count. Even during a rush, each new guest gets an
  // immediate welcome and only a few count updates go to all existing peers.
  lobby(count: number, newId?: number) {
    this.lobbyCount = count;
    if (newId !== undefined) this.send(newId, { type: "lobby", count });
    if (!this.lobbyTimer)
      this.lobbyTimer = window.setTimeout(() => {
        this.lobbyTimer = 0;
        if (!this.closed && !this.started) this.broadcast({ type: "lobby", count: this.lobbyCount });
      }, 100);
  }
  private encode(msg: Packet) {
    if (msg.type === "input") return encodeInput(msg.command);
    if (msg.type === "step") return this.encoder.encode(msg);
    if (msg.type === "state") {
      this.started = true;
      if (msg.checkpoint && !msg.paused) {
        msg.checkpoint.recent = this.recent.encode(msg.checkpoint.tick);
        msg.checkpoint.arrivals = this.recent.arrivals(msg.checkpoint.tick);
      }
      return JSON.stringify({ ...msg, world: msg.world && packWorld(msg.world), revision: this.revision });
    }
    return JSON.stringify(msg);
  }
  // Finish distributing a step before broadcasting the corresponding leave.
  private evict(id: number, link: Link) {
    if (link.closing) return;
    link.closing = true;
    // A closing DataChannel can still claim it is open. A failed send is a
    // link failure, never proof that the player chose to leave the room.
    queueMicrotask(() => this.lost(id, link));
  }
  private write(id: number, link: Link, data: string | ArrayBuffer | Uint8Array<ArrayBuffer>, prefix = "") {
    const c = link.channel;
    if (!link.online || link.closing || c?.readyState !== "open") return;
    if (c.bufferedAmount > 1_500_000) {
      this.evict(id, link);
      return;
    }
    try {
      if (typeof data !== "string") {
        if (data instanceof ArrayBuffer) c.send(data);
        else c.send(data);
        if (this.observeAreas) this.gameBytesSent += data.byteLength;
        return;
      }
      // A transport fragment is already sized by the coordinator. Splitting
      // its leading "+" again would turn it into a premature final fragment.
      if (data[0] === "+" && data.length <= 12001) return c.send(prefix + data);
      let offset = 0;
      while (offset + 12000 < data.length) {
        let end = offset + 12000;
        // Don't split a Unicode code point when WebRTC encodes the string.
        if ((data.charCodeAt(end - 1) & 0xfc00) === 0xd800) end--;
        c.send(prefix + "+" + data.slice(offset, end));
        offset = end;
      }
      c.send(prefix + data.slice(offset));
    } catch {
      this.evict(id, link);
    }
  }
  // Observations are best effort. Never flush a gameplay batch or cause a
  // disconnect. A busy channel can skip a report or wait for the next map.
  private observeOn(link: Link | undefined, data: string) {
    const channel = link?.channel;
    if (!link?.online || link.closing || channel?.readyState !== "open" || channel.bufferedAmount > 8192)
      return false;
    try {
      channel.send(data);
      return true;
    } catch {
      return false;
    }
  }
  postObservation(to: number, data: string) {
    if (this.closed || this.repairing || data.length > 512) return false;
    if (!this.host) return this.observeAreas && to === 1 && this.observeOn(this.peers.get(1), data);
    if (!this.paths.has(to)) return false;
    const via = this.branches.parent.get(to) ?? to;
    return this.observeOn(this.peers.get(via), "@" + to + ":" + data);
  }
  // Gameplay only knows its area. The existing upstream is the ingress
  // for every area while a single browser orders authoritative steps.
  submit(area: number, command: Sample) {
    this.send(1, { type: "input", command: this.observeAreas ? { ...command, area } : command });
  }
  send(id: number, msg: Packet) {
    if (msg.type === "sync" && !this.host) this.repairing = true;
    const via = this.branches.parent.get(id) ?? id;
    const link = this.peers.get(via);
    if (!link?.online) return;
    if (!this.host && msg.type === "input") {
      if (this.observeAreas && msg.command.sample !== undefined) this.placement.input(msg.command.sample);
      let bytes = encodeInput(msg.command);
      const buttons = bytes[3] | ((bytes[4] & 31) << 8);
      // Direction changes, taps and releases always leave immediately.
      if (this.heldInput) {
        const pair = new Uint8Array(16);
        pair.set(this.heldInput);
        pair.set(bytes, 8);
        bytes = pair;
        this.heldInput = undefined;
      } else if (this.paths.size >= PAIR_THRESHOLD && buttons === this.lastButtons && !msg.command.action) {
        this.heldInput = bytes;
        return;
      }
      this.lastButtons = buttons;
      this.write(via, link, bytes);
      return;
    }
    this.flush();
    if (this.host && msg.type === "state" && msg.world) {
      if ((link.channel?.bufferedAmount ?? 0) > 96000) return this.repairs.request(id, true);
      msg = { ...msg, baseline: this.encoder.baseline(msg.world.tick) };
    }
    const prefix = this.host && (via !== id || this.branches.hasChildren(id)) ? "@" + id + ":" : "";
    this.write(via, link, this.encode(msg), prefix);
  }
  private distribute(
    data: string | Uint8Array<ArrayBuffer> | ((id: number) => Uint8Array<ArrayBuffer>),
    except?: number,
  ) {
    for (const [id, link] of this.peers)
      if (link.online && id !== except) this.write(id, link, typeof data === "function" ? data(id) : data);
  }
  flush(except?: number) {
    const frame = this.heldStep;
    if (!frame) return;
    this.heldStep = undefined;
    this.distribute((id) => frame.forLink(id), except);
  }
  broadcast(msg: Packet, except?: number) {
    if (msg.type === "step" || msg.type === "member" || msg.type === "pause" || msg.type === "state")
      this.revision++;
    if (!this.peers.size) return;
    if (!this.started && (msg.type === "path" || msg.type === "name")) return;
    if (msg.type === "step") {
      this.heartbeat.seen();
      const step = this.encoder.packets(msg, this.branches.parent);
      if (this.paths.size < PAIR_THRESHOLD) {
        this.flush(except);
        this.distribute((id) => step.forLink(id), except);
      } else if (!this.heldStep) this.heldStep = step;
      else {
        const pair = pairForLinks(this.heldStep, step);
        this.heldStep = undefined;
        this.distribute(pair);
      }
      if (typeof document !== "undefined" && document.hidden) this.repairs.drain();
      return;
    }
    // Preserve the order of admissions, pauses and repairs relative to ticks.
    this.flush(except);
    if (msg.type === "state") this.encoder.reset();
    this.distribute(this.encode(msg), except);
  }
  private release(id: number, link: Link) {
    this.peers.delete(id);
    clearTimeout(link.timeout);
    clearTimeout(link.retryTimer);
    clearTimeout(link.probe);
    link.pc.close();
  }
  private cancelRecovery(id: number) {
    clearTimeout(this.recovering.get(id));
    this.recovering.delete(id);
  }
  private avoid = new Map<number, number>();
  private reassign(id: number, exclude?: number) {
    if (exclude) this.avoid.set(id, exclude);
    this.placement.forget(id);
    // Preserve the player's identity and inventory while signaling a new
    // connection. Their last movement input expires as usual while away.
    this.cancelRecovery(id);
    const retries = this.attempts.get(id) ?? 0;
    if (this.unsignaled.has(id) || retries >= MAX_RESTARTS) {
      this.drop(id);
      return;
    }
    // The old owner may lose its signaling socket a moment before its data
    // channels. Removing fighters now would broadcast a false departure to
    // the surviving copies, including every child of a departing helper.
    // Leave their seats intact through the election. If the owner remains
    // alive offline, eventually remove the disconnected fighters as usual.
    const online = this.ready && this.socket?.readyState === WebSocket.OPEN;
    this.recovering.set(
      id,
      window.setTimeout(() => this.drop(id), SETUP_TIMEOUT),
    );
    if (!online) {
      if (!this.paths.has(id)) this.drop(id);
      return;
    }
    this.attempts.set(id, retries + 1);
    this.retries.set(id, (this.retries.get(id) ?? 0) + 1);
    this.relaySignal({ type: "restart", id });
  }
  drop(id: number) {
    this.placement.forget(id);
    const link = this.peers.get(id);
    const via = this.branches.parent.get(id);
    const recovering = this.recovering.has(id);
    this.admissions.delete(id);
    if (!link && !via && !recovering && !(this.host && this.paths.has(id))) return;
    if (link) this.release(id, link);
    this.cancelRecovery(id);
    this.unsignaled.delete(id);
    this.checked.delete(id);
    this.avoid.delete(id);
    this.retries.delete(id);
    this.attempts.delete(id);
    this.repairs.forget(id);
    if (via) {
      this.branches.release(id);
      this.control(via, { type: "bye", id });
    }
    if (!this.peers.size) {
      clearInterval(this.statsTimer);
      this.statsTimer = 0;
    }
    if (this.closed) return;
    if (!this.host && id !== 1) {
      this.control(1, { type: "detached", id });
      return;
    }
    const online = this.host ? this.paths.delete(id) : link?.online;
    if (online) {
      const name = this.names.label(id);
      this.names.set(id, "");
      this.cb.leave(id, name);
    } else if (!this.host) this.failure("network");
    if (this.host) {
      for (const orphan of this.branches.takeChildren(id)) this.reassign(orphan);
      if (this.migrating?.delete(id) && !this.migrating.size) this.resume();
      this.drainAdmissions();
    }
  }
  failure(reason: string) {
    if (!this.closed) {
      this.close();
      this.cb.fail(reason);
    }
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    this.placement.reset();
    this.heartbeat.stop();
    clearTimeout(this.retryTimer);
    clearTimeout(this.giveUp);
    clearTimeout(this.lobbyTimer);
    clearTimeout(this.admissionTimer);
    this.admissions.clear();
    clearTimeout(this.migrationTimer);
    clearTimeout(this.quickResume);
    this.quickResume = 0;
    clearTimeout(this.timer);
    clearInterval(this.statsTimer);
    this.paths.clear();
    this.repairs.clear();
    this.batch.reset();
    for (const id of this.recovering.keys()) this.cancelRecovery(id);
    if (this.host) this.broadcast({ type: "leave" });
    else this.send(1, { type: "leave" });
    for (const id of this.peers.keys()) this.drop(id);
    this.tabs?.close();
    this.socket?.close(1000, "leave");
  }
}
