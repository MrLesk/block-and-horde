import { Writer, Reader, MAX_FRAME } from "./codec.ts";
import { closeAfterLeave } from "../connection.ts";
import type { Directory } from "./layout.ts";
import type { Room } from "../room.ts";

// The hosted room supplies STUN at join time. Forward only discovery
// URLs to new connections on this same device, never another player's
// username or a TURN credential from an unrelated room link.
export function discoveryServers(servers: RTCIceServer[]) {
  const urls = servers
    .flatMap((s) => (typeof s.urls === "string" ? [s.urls] : s.urls))
    .filter((url) => typeof url === "string" && /^stuns?:/i.test(url));
  return urls.length ? [{ urls }] : [];
}
const PIECE = 14_000,
  QUEUE = 1_000_000;
const PART = 251,
  LAST = 252;
const single = (tag: number) => tag > 0 && tag < PART;
type Bytes = Uint8Array<ArrayBuffer>;
export type Description = { to: number; answer: boolean; sdp: string };

// Small packets share a data-channel message. Large initial page images
// and checkpoints have a separate, bounded framing rule. The channel is
// reliable and ordered, so only one large record can be open at a time.
export class Packets {
  private staged: Bytes[] = [];
  private size = 0;
  private partial?: Writer;
  push(data: Bytes) {
    if (!data.length || data.length > MAX_FRAME || this.size > QUEUE) throw Error("Oversized area queue");
    this.staged.push(data);
    this.size += data.length;
  }
  get bytes() {
    return this.size;
  }
  flush(write: (data: Bytes) => void) {
    if (!this.staged.length) return;
    const queued = this.staged;
    this.staged = [];
    this.size = 0;
    // Most sends carry one complete game record. Its type is already
    // disjoint from the framing and link-control bytes. Pass the original
    // buffer to WebRTC without allocating two more copies.
    const only = queued[0];
    if (queued.length === 1 && only.length >= 2 && only.length <= PIECE && single(only[0])) {
      write(only);
      return;
    }
    let group: Writer | undefined;
    const finish = () => {
      if (group) {
        write(group.done());
        group = undefined;
      }
    };
    for (const bytes of queued) {
      if ((group?.length ?? 0) + bytes.length + 4 > PIECE) finish();
      if (bytes.length > PIECE - 4) {
        for (let i = 0; i < bytes.length; i += PIECE - 4) {
          const part = bytes.subarray(i, i + PIECE - 4);
          write(
            new Writer(PIECE)
              .byte(i + part.length < bytes.length ? PART : LAST)
              .raw(part)
              .done(),
          );
        }
      } else {
        group ??= new Writer(bytes.length + 12).byte(0);
        group.bytes(bytes);
      }
    }
    finish();
  }
  unpack(data: Uint8Array, use: (packet: Uint8Array) => void) {
    if (data.length < 2 || data.length > PIECE) throw Error("Invalid area frame");
    if (single(data[0])) {
      if (this.partial) throw Error("Incomplete fragment");
      use(data);
      return;
    }
    const r = new Reader(data);
    switch (r.byte()) {
      case 0:
        if (this.partial) throw Error("Incomplete fragment");
        while (r.remaining) {
          const bytes = r.bytes(PIECE);
          if (!bytes.length) throw Error("Empty fragment");
          use(bytes);
        }
        return;
      case PART:
        (this.partial ??= new Writer(PIECE)).raw(r.raw(r.remaining));
        return;
      case LAST: {
        if (!this.partial) throw Error("Missing fragment header");
        const bytes = this.partial.raw(r.raw(r.remaining)).done();
        this.partial = undefined;
        use(bytes);
        return;
      }
      default:
        throw Error("Invalid fragment header");
    }
  }
}

type Link = {
  deadline: number;
  remote: number;
  pc: RTCPeerConnection;
  channel?: RTCDataChannel;
  packets: Packets;
  signaled: boolean;
  up: boolean;
  last: number;
  pending: number;
  congested?: boolean;
};
type Hooks = {
  signal: (d: Description) => void;
  opened: (id: number) => void;
  lost: (id: number) => void;
  input: (id: number, packet: Uint8Array) => void;
};

export async function collectCandidates(pc: RTCPeerConnection, relay = false, short = false) {
  if (pc.iceGatheringState === "complete") return;
  await new Promise<void>((resolve) => {
    let grace = 0;
    const finish = () => {
      clearTimeout(timer);
      clearTimeout(grace);
      pc.onicecandidate = pc.onicegatheringstatechange = null;
      resolve();
    };
    const timer = window.setTimeout(finish, relay ? 4200 : short ? 800 : 1400);
    const inspect = () => {
      if (pc.iceGatheringState === "complete" || pc.signalingState === "closed") return finish();
      if (grace) return;
      const sdp = pc.localDescription?.sdp ?? "";
      if (sdp.includes(relay ? " typ relay" : " typ srflx")) grace = window.setTimeout(finish, 150);
    };
    pc.onicegatheringstatechange = pc.onicecandidate = inspect;
    inspect();
  });
}

export class Links {
  readonly peers = new Map<number, Link>();
  private id: number;
  private hooks: Hooks;
  private dirty = new Set<number>();
  private urgent = new Set<number>();
  private timer = 0;
  private wait = 16;
  private closed = false;
  private room?: Room;
  private streams = new Map<number, Packets>();
  private slow = new Set<number>();
  private epoch = 0;
  private blocked = new Set<number>();
  private through = new Map<number, number>();
  private forwards = new Set<string>();
  private discovery: RTCIceServer[] = [];
  private relay?: RTCIceServer[];
  suspended = false;
  readonly stats = { packets: 0, bytes: 0, peak: 0, incoming: 0, reused: 0, bridged: 0 };
  constructor(id: number, hooks: Hooks) {
    this.id = id;
    this.hooks = hooks;
  }
  // A reliable, ordered channel needs just one fence record per change
  // of ownership. Old datagrams and unfinished fragments cannot become
  // commands on the new clock. Keep unaffected WebRTC connections open.
  suspend() {
    this.suspended = true;
    clearTimeout(this.timer);
    this.timer = 0;
    this.dirty.clear();
    this.urgent.clear();
    this.streams.clear();
    this.slow.clear();
    for (const l of this.peers.values()) l.packets = new Packets();
  }
  prepare(d: Directory) {
    // Retain every current link while the new ones are negotiated.
    // Relay grants are only for a viewer's individual service connection.
    if (d.layout.workers.includes(this.id)) this.relay = undefined;
    for (const id of d.neighbors(this.id)) if (!this.through.has(id)) this.add(id);
  }
  discard(d: Directory) {
    const keep = new Set(d.neighbors(this.id));
    for (const id of [...this.peers.keys(), ...this.blocked]) if (!keep.has(id)) this.remove(id);
  }
  // A single area has the same star as the room itself. Reuse its
  // reliable channels, including any existing TURN route. The next
  // assignment can replace this transport without changing the game.
  get shared() {
    return !!this.room;
  }
  openRoom(room: Room, epoch: number) {
    this.room = room;
    this.epoch = epoch;
    this.suspended = false;
    this.wait = 4;
    queueMicrotask(() => {
      if (!this.closed && this.ready) this.hooks.opened(this.id);
    });
  }
  private stream(id: number) {
    let v = this.streams.get(id);
    if (!v) this.streams.set(id, (v = new Packets()));
    return v;
  }
  roomPacket(from: number, epoch: number, data: Uint8Array) {
    if (!this.room || this.closed || this.suspended || epoch !== this.epoch) return;
    try {
      this.stats.incoming += data.length;
      this.stream(from).unpack(data, (packet) => this.hooks.input(from, packet));
    } catch {
      this.streams.delete(from);
      this.hooks.lost(from);
    }
  }
  open(d: Directory, epoch: number, discovery: RTCIceServer[], relay?: RTCIceServer[]) {
    this.discovery = discovery;
    this.wait = d.mesh ? 16 : 8;
    this.relay = d.layout.workers.includes(this.id) ? undefined : relay;
    this.through.clear();
    this.forwards.clear();
    this.blocked.clear();
    const peers = new Set(d.neighbors(this.id));
    this.epoch = epoch;
    this.suspended = false;
    for (const [id, l] of this.peers) {
      if (!peers.has(id) || !l.up || l.channel?.readyState !== "open") this.remove(id);
      else {
        this.stats.reused++;
        l.last = Date.now();
        this.fence(id, l);
        this.arm(id, l);
      }
    }
    for (const id of peers) this.add(id);
    if (this.ready) queueMicrotask(() => this.hooks.opened(this.id));
  }
  private fence(id: number, l: Link) {
    const marker = new Uint8Array(5);
    marker[0] = 254;
    new DataView(marker.buffer).setUint32(1, this.epoch, true);
    try {
      l.channel!.send(marker);
    } catch {
      this.fail(id, l);
    }
  }
  private arm(id: number, l: Link) {
    clearTimeout(l.deadline);
    if (l.remote === this.epoch) return;
    l.deadline = window.setTimeout(() => {
      if (!this.suspended && l.remote !== this.epoch) this.fail(id, l);
    }, 5800);
  }
  // An explicitly assigned third browser can carry one failed worker
  // edge. It cannot deliver these packets to any other endpoint or chain
  // multiple detours. The original source is checked at both ends.
  bridge(a: number, b: number, via: number) {
    if (this.id === via) {
      this.forwards.add(a + "/" + b);
      this.forwards.add(b + "/" + a);
    } else if (this.id === a || this.id === b) {
      const other = this.id === a ? b : a;
      this.remove(other);
      this.through.set(other, via);
      if (this.ready) queueMicrotask(() => this.hooks.opened(other));
    }
  }
  private packet(from: number, data: Uint8Array) {
    if (data[0] !== 253) return this.hooks.input(from, data);
    const r = new Reader(data);
    r.byte();
    const source = r.uint(0xffffffff),
      target = r.uint(0xffffffff),
      body = r.raw(r.remaining);
    if (!body.length || body[0] === 253 || source === target) return;
    if (target === this.id && this.through.get(source) === from) this.hooks.input(source, body);
    else if (source === from && this.forwards.has(from + "/" + target) && !this.through.has(target)) {
      this.stats.bridged += data.length;
      this.send(target, data.slice(), true);
    }
  }
  add(id: number) {
    if (this.room) return;
    if (this.closed || id === this.id || this.peers.has(id)) return;
    this.blocked.delete(id);
    const iceServers = this.relay ? [...this.discovery, ...this.relay] : this.discovery;
    const pc = new RTCPeerConnection({ iceServers });
    const link: Link = {
      deadline: 0,
      remote: 0,
      pc,
      packets: new Packets(),
      signaled: false,
      up: false,
      last: Date.now(),
      pending: 0,
    };
    this.peers.set(id, link);
    this.arm(id, link);
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed" || pc.connectionState === "closed") this.fail(id, link);
    };
    if (this.id < id) {
      this.attach(id, link, pc.createDataChannel("region", { ordered: true }));
      void this.describe(id, link, false);
    } else
      pc.ondatachannel = (e) => {
        if (link.channel || e.channel.label !== "region" || !e.channel.ordered) return e.channel.close();
        this.attach(id, link, e.channel);
      };
  }
  private attach(id: number, link: Link, channel: RTCDataChannel) {
    channel.binaryType = "arraybuffer";
    link.channel = channel;
    const ready = () => {
      if (link.up || this.peers.get(id) !== link) return;
      link.up = true;
      link.last = Date.now();
      this.fence(id, link);
    };
    channel.onopen = ready;
    channel.onclose = channel.onerror = () => this.fail(id, link);
    channel.onmessage = ({ data }) => {
      if (this.peers.get(id) !== link) return;
      ready();
      try {
        if (!(data instanceof ArrayBuffer)) throw Error("Non-binary message");
        link.last = Date.now();
        this.stats.incoming += data.byteLength;
        if (data.byteLength === 1) {
          if (new Uint8Array(data)[0] === 3) channel.send(new Uint8Array([4]));
          return;
        }
        const bytes = new Uint8Array(data);
        if (data.byteLength === 5 && bytes[0] === 254) {
          const epoch = new DataView(data).getUint32(1, true);
          if (epoch >= this.epoch) link.remote = epoch;
          if (!this.suspended && epoch === this.epoch) {
            clearTimeout(link.deadline);
            this.hooks.opened(id);
          }
          return;
        }
        if (!this.suspended && link.remote === this.epoch)
          link.packets.unpack(bytes, (packet) => this.packet(id, packet));
      } catch {
        this.fail(id, link);
      }
    };
    if (channel.readyState === "open") ready();
  }
  async signal(id: number, answer: boolean, sdp: string) {
    const link = this.peers.get(id);
    if (
      !link ||
      link.up ||
      link.signaled ||
      answer !== this.id < id ||
      typeof sdp !== "string" ||
      sdp.length > 10000
    )
      return;
    // Only accept one description per connection. Some WebRTC
    // implementations expose an empty remoteDescription before setup.
    link.signaled = true;
    try {
      await link.pc.setRemoteDescription({ type: answer ? "answer" : "offer", sdp });
      if (!answer && this.peers.get(id) === link) await this.describe(id, link, true);
    } catch {
      this.fail(id, link);
    }
  }
  private async describe(id: number, link: Link, answer: boolean) {
    const { pc } = link;
    try {
      await pc.setLocalDescription(answer ? await pc.createAnswer() : await pc.createOffer());
      await collectCandidates(pc, !!this.relay);
      if (this.peers.get(id) !== link) return;
      const sdp = pc.localDescription?.sdp;
      if (!sdp || sdp.length > 10000) return this.fail(id, link);
      this.hooks.signal({ to: id, answer, sdp });
    } catch {
      this.fail(id, link);
    }
  }
  get ready() {
    return (
      !this.suspended &&
      !this.blocked.size &&
      [...this.peers.values()].every((l) => l.up && l.remote === this.epoch)
    );
  }
  // A slow private camera can skip intermediate pictures. Never skip
  // messages between owners, even while one of their queues is full.
  busyViewer(id: number) {
    if (this.room) {
      const queued = this.room.areaBacklog(id) + (this.streams.get(id)?.bytes ?? 0);
      if (queued >= (this.slow.has(id) ? 2048 : 12288)) this.slow.add(id);
      else this.slow.delete(id);
      return this.slow.has(id);
    }
    const link = this.peers.get(id);
    if (!link?.up || link.remote !== this.epoch) return true;
    const queued = (link.channel?.bufferedAmount ?? 0) + link.packets.bytes;
    link.congested = queued >= (link.congested ? 2048 : 12288);
    return link.congested;
  }
  writable(d: Directory) {
    if (this.room)
      return !this.room.host
        ? this.room.areaBacklog(this.room.leaderId) < 65536
        : [...this.room.peers.values()].filter((p) => (p.channel?.bufferedAmount ?? 0) >= 65536).length < 2;
    let viewers = 0,
      slow = 0;
    for (const [id, link] of this.peers) {
      if (d.layout.workers.includes(id)) {
        if ((link.channel?.bufferedAmount ?? 0) >= 65536) return false;
      } else {
        viewers++;
        if (this.busyViewer(id)) slow++;
      }
    }
    // One slow guest is a property of that connection. Several
    // struggling at once can indicate trouble with this peer's upload.
    return slow < 2 || slow * 2 < viewers;
  }
  send(id: number, data: Bytes, urgent = false) {
    const via = this.through.get(id);
    if (via !== undefined) {
      data = new Writer().byte(253).uint(this.id).uint(id).raw(data).done();
      id = via;
    }
    const l = this.peers.get(id);
    if (this.closed || this.suspended || (!this.room && (!l?.up || l.remote !== this.epoch))) return;
    const packets = this.room ? this.stream(id) : l!.packets;
    try {
      packets.push(data);
      this.dirty.add(id);
      // Never hold a user's own input, confirmed position or a backup
      // receipt behind an unrelated camera update. Everything queued for
      // this same peer still travels in order and in a single message.
      if (urgent || packets.bytes >= PIECE) {
        if (!this.urgent.size) queueMicrotask(() => this.express());
        this.urgent.add(id);
      } else if (!this.timer) this.timer = window.setTimeout(() => this.flush(), this.wait);
    } catch {
      if (l) this.fail(id, l);
      else this.hooks.lost(id);
    }
  }
  private express() {
    for (const id of this.urgent) this.write(id);
    this.urgent.clear();
  }
  flush() {
    clearTimeout(this.timer);
    this.timer = 0;
    for (const id of this.dirty) this.write(id);
    this.dirty.clear();
  }
  private write(id: number) {
    this.dirty.delete(id);
    if (this.room) {
      const room = this.room;
      this.streams.get(id)?.flush((data) => {
        this.stats.peak = Math.max(this.stats.peak, room.areaBacklog(id));
        if (room.sendArea(id, this.epoch, data)) {
          this.stats.packets++;
          this.stats.bytes += data.length;
        }
      });
      return;
    }
    const l = this.peers.get(id);
    if (!l?.up) return;
    try {
      l.packets.flush((bytes) => {
        const channel = l.channel!;
        if (channel.bufferedAmount > QUEUE) throw Error("Slow game connection");
        this.stats.peak = Math.max(this.stats.peak, channel.bufferedAmount);
        channel.send(bytes);
        this.stats.packets++;
        this.stats.bytes += bytes.length;
      });
    } catch {
      this.fail(id, l);
    }
  }
  check(now: number) {
    for (const [id, l] of this.peers)
      if (l.up && now - l.last > 2500) {
        if (now - l.last > 6000) return this.fail(id, l);
        if (now - l.pending > 1200) {
          l.pending = now;
          try {
            l.channel!.send(new Uint8Array([3]));
          } catch {
            this.fail(id, l);
          }
        }
      }
  }
  private fail(id: number, l: Link) {
    if (this.peers.get(id) !== l) return;
    this.remove(id);
    this.blocked.add(id);
    this.hooks.lost(id);
  }
  remove(id: number, leaving = false) {
    this.blocked.delete(id);
    this.streams.delete(id);
    this.slow.delete(id);
    this.dirty.delete(id);
    this.urgent.delete(id);
    const link = this.peers.get(id);
    if (!link) return;
    this.peers.delete(id);
    clearTimeout(link.deadline);
    if (leaving) closeAfterLeave(link.pc, link.channel);
    else link.pc.close();
  }
  close(leaving = false) {
    this.closed = true;
    this.suspend();
    this.room = undefined;
    clearTimeout(this.timer);
    this.timer = 0;
    for (const id of this.peers.keys()) this.remove(id, leaving);
  }
}
