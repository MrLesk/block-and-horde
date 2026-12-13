import { driveCommand, trackInputs, type Layout } from "./workload.ts";
import { Prediction } from "../src/prediction.ts";
import { areaOf } from "../src/area-address.ts";
import { Room, type Packet } from "../src/room.ts";
import { Game, checksum } from "../src/game.ts";

// Default peers negotiate real channels, simulate the full world and validate
// hashes. The explicit transport-only option exercises the same data channels
// and codecs, but skips redundant worlds on the load generator.
const peers: Peer[] = [];
class Peer {
  room: Room;
  game?: Game;
  transport = false;
  layout: Layout;
  tick?: number;
  serial = 0;
  frames = 0;
  ready = false;
  paused = false;
  waiting = false;
  repairs = 0;
  checkpoints = 0;
  gap = 0;
  next = 0;
  warm = 0;
  inputs = trackInputs();
  prediction = new Prediction();
  sample(now: number) {
    if (this.paused || this.waiting || this.failure || now < this.next) return;
    if (this.transport && this.tick !== undefined) {
      this.next = Math.max(this.next + 1000 / 30, now);
      this.room.send(1, {
        type: "input",
        command: { ...driveCommand(this.tick, this.room.id, this.layout), sample: ++this.serial & 65535 },
      });
      return;
    }
    if (!this.game || this.game.w.over) return;
    this.next = Math.max(this.next + 1000 / 30, now);
    const id = this.room.id,
      me = this.game.w.players.find((p) => p.id === id);
    if (!me) return;
    const c = this.prediction.sample(
      this.game,
      me,
      driveCommand(this.game.w.tick, id, this.layout),
      () => {},
    );
    if (this.game.w.tick >= this.warm) this.inputs.submit(c.sample, performance.now());
    this.room.submit(areaOf(me), c);
  }
  failure = "";
  constructor(code: string, transport: boolean, layout: Layout, warm: number) {
    this.transport = transport;
    this.layout = layout;
    this.warm = warm;
    this.room = new Room(false, code, {
      ready() {},
      world: () => this.game?.w,
      connection() {},
      join() {},
      packet: (_, msg) => this.receive(msg),
      leave: () => {
        this.failure = "disconnected";
      },
      fail: (reason) => {
        this.failure = reason;
      },
    });
  }
  receive(msg: Packet) {
    if (msg.type === "lobby") {
      this.ready = true;
      return;
    }
    if (msg.type === "state") {
      this.prediction.reset();
      this.ready = true;
      this.waiting = false;
      this.paused = msg.paused;
      if (msg.checkpoint) {
        this.checkpoints++;
        this.gap = msg.checkpoint.tick - (this.tick ?? this.game?.w.tick ?? 0);
        if (this.transport) {
          if (this.tick !== msg.checkpoint.tick) this.failure = "missing checkpoint step";
          return;
        }
        const verified = this.room.recover(this.game?.w, msg.roster, msg.checkpoint);
        if (!verified) {
          this.waiting = true;
          this.repairs++;
          this.room.send(1, { type: "sync" });
          return;
        }
        msg.world = verified;
      }
      if (this.transport) {
        this.tick = msg.startSeed !== undefined ? 0 : msg.world?.tick;
        return;
      }
      this.game =
        msg.startSeed !== undefined
          ? new Game(msg.roster, msg.startSeed)
          : msg.world
            ? new Game([], 0, msg.world)
            : undefined;
    } else if (msg.type === "member" && this.game && !this.game.w.over) {
      if (msg.joined) this.game.addPlayer(msg.id);
      else this.game.leave(msg.id);
    } else if (msg.type === "pause") this.paused = msg.value;
    else if (msg.type === "step" && this.transport) {
      if (this.tick === undefined || this.tick + 1 !== msg.seq) this.failure = "missing step";
      this.tick = msg.seq;
      this.frames++;
    } else if (msg.type === "step" && this.game && !this.waiting) {
      this.inputs.acknowledge(msg.ack, performance.now());
      const w = this.game.w;
      if (w.tick + 1 === msg.seq) {
        if (this.room.observeAreas) this.room.placement.routes.frame(this.room, w, msg.inputs);
        const start = this.room.observeAreas ? performance.now() : 0;
        this.game.step(msg.inputs, msg.skip);
        if (this.room.observeAreas) {
          const now = performance.now();
          this.room.placement.step(this.room, this.game, now, now - start, msg.ack);
        }
      }
      if (w.tick !== msg.seq || (msg.hash !== undefined && msg.hash !== checksum(w))) {
        this.waiting = true;
        this.repairs++;
        this.room.send(1, { type: "sync" });
      } else {
        const me = w.players.find((p) => p.id === this.room.id);
        if (me) this.prediction.reconcile(this.game, me, msg.ack, performance.now());
      }
    }
  }
}
setInterval(() => {
  const now = performance.now();
  for (const p of peers) p.sample(now);
}, 8);
Object.assign(window, {
  addPeers(code: string, n: number, transport: boolean, layout: Layout = "crowd", warm = 0) {
    for (let i = 0; i < n; i++) peers.push(new Peer(code, transport, layout, warm));
  },
  peers,
  peerResults: () =>
    peers.map((p) => ({
      id: p.room.id,
      ready: p.ready,
      failure: p.failure,
      tick: p.tick ?? p.game?.w.tick,
      frames: p.frames,
      links: p.room.peers.size,
      hash: p.game && checksum(p.game.w),
      ...(!p.transport && p.inputs.read()),
      repairs: p.repairs,
      checkpoints: p.checkpoints,
      gap: p.gap,
    })),
});
