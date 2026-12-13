import { decodeInput, type Sample } from "./wire.ts";
import { CHILDREN } from "./session.ts";

// Keep ordinary parties one hop away. At larger sizes an established peer can
// copy the host's ordered stream to a few more players. No secondary host,
// second simulation or peer mesh is needed.
export { CHILDREN, DIRECT_LINKS } from "./session.ts";
export const GROUP_INPUT = 0xb3;
type Candidate = {
  online: boolean;
  viaTurn: boolean;
  ms?: number;
  channel?: { bufferedAmount: number };
};

export class Branches {
  readonly parent = new Map<number, number>();
  private children = new Map<number, Set<number>>();
  choose(peers: Map<number, Candidate>, exclude?: number) {
    let choice = 0,
      best = Infinity;
    for (const [id, p] of peers) {
      if (!p.online || id === exclude || (p.channel?.bufferedAmount ?? 0) > 64000) continue;
      const count = this.children.get(id)?.size ?? 0;
      if (count >= CHILDREN) continue;
      const score = count * 40 + Math.min(p.ms ?? 30, 250) + (p.viaTurn ? 90 : 0);
      if (score >= best) continue;
      best = score;
      choice = id;
    }
    return choice;
  }
  assign(id: number, via: number) {
    if (this.parent.has(id) || id === via || this.parent.has(via)) return false;
    const set = this.children.get(via) ?? new Set();
    if (set.size >= CHILDREN) return false;
    this.parent.set(id, via);
    set.add(id);
    this.children.set(via, set);
    return true;
  }
  release(id: number) {
    const via = this.parent.get(id);
    if (via === undefined) return;
    const set = this.children.get(via)!;
    set.delete(id);
    if (!set.size) this.children.delete(via);
    this.parent.delete(id);
  }
  hasChildren(via: number) {
    return this.children.has(via);
  }
  takeChildren(via: number) {
    const ids = this.children.get(via);
    if (!ids) return [];
    this.children.delete(via);
    for (const id of ids) this.parent.delete(id);
    return [...ids];
  }
  inputs(via: number, bytes: Uint8Array, deliver: (id: number, c: Sample) => void) {
    if (bytes[0] !== GROUP_INPUT || (bytes.length - 1) % 12 || bytes.length > 1 + CHILDREN * 24) return;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let i = 1; i < bytes.length; i += 12) {
      const id = view.getUint32(i, true);
      // A forwarder can only submit samples for its assigned links.
      if (this.parent.get(id) !== via) continue;
      const c = decodeInput(bytes.subarray(i + 4, i + 12));
      if (c) deliver(id, c);
    }
  }
}

// Batch the small upstream samples that arrive together. Keep arrival order
// (including one-shot actions) and bound both the delay and packet size.
export class InputBatch {
  private data = new Uint8Array(1 + CHILDREN * 24);
  private view = new DataView(this.data.buffer);
  private length = 1;
  private timer = 0;
  private send: (data: Uint8Array<ArrayBuffer>) => void;
  constructor(send: (data: Uint8Array<ArrayBuffer>) => void) {
    this.data[0] = GROUP_INPUT;
    this.send = send;
  }
  add(id: number, input: Uint8Array) {
    if (input.length !== 8) return;
    if (this.length + 12 > this.data.length) this.flush();
    this.view.setUint32(this.length, id, true);
    this.data.set(input, this.length + 4);
    this.length += 12;
    if (!this.timer) this.timer = window.setTimeout(() => this.flush(), 8);
  }
  flush() {
    if (this.length > 1) this.send(this.data.slice(0, this.length));
    this.reset();
  }
  reset() {
    clearTimeout(this.timer);
    this.timer = 0;
    this.length = 1;
  }
}
