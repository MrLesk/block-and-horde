import {
  ACTIVE_LIMIT,
  H,
  W,
  cooldownStep,
  idle,
  isSlot,
  type Command,
  type Frame,
  type World,
} from "./game.ts";
import { AREA_COUNT } from "./area-address.ts";
import { CHILDREN } from "./session.ts";

// Reliable ordered steps are deltas. Only changes to buttons, aim and the
// input acknowledgement travel. Absolute aim is lossless at the game's scale.
export const INPUT = 0xb1,
  STEP = 0xb2,
  MAX_STEP_BYTES = 65536;
export type Sample = Command & { sample?: number; facingOnly?: boolean; area?: number };
export type Step = {
  type: "step";
  seq: number;
  inputs: Frame;
  skip: boolean;
  hash?: number;
  ack?: number;
  moves?: Uint8Array;
};

// Context supplies the ordered roster. No entity IDs need to travel.
export function packMoves(data: Uint8Array, offset: number, moves: Uint8Array) {
  for (let i = 0; i < moves.length; i += 2) data[offset++] = moves[i] | ((moves[i + 1] ?? 0) << 4);
  return offset;
}
export function unpackMoves(data: Uint8Array, offset: number, count: number) {
  if (!count || count > ACTIVE_LIMIT || offset + Math.ceil(count / 2) > data.length) return;
  const moves = new Uint8Array(count);
  for (let i = 0; i < count; i += 2) {
    const b = data[offset++];
    if ((b & 15) > 13 || b >> 4 > (i + 1 < count ? 13 : 0)) return;
    moves[i] = b & 15;
    if (i + 1 < count) moves[i + 1] = b >> 4;
  }
  return moves;
}
const buttons = (c: Command) =>
  (c.dx + 1) |
  ((c.dy + 1) << 2) |
  (c.fire << 4) |
  (c.action << 6) |
  (+c.vertical << 8) |
  ((c.slot === undefined ? 15 : c.slot) << 9);
const aim = (c: Command) => ((c.ax + 1024) << 11) | (c.ay + 1024);

function unpackButtons(value: number, c: Command) {
  const slot = value >> 9;
  if (
    (value & 3) === 3 ||
    ((value >> 2) & 3) === 3 ||
    ((value >> 4) & 3) === 3 ||
    (slot !== 15 && !isSlot(slot))
  )
    return false;
  c.dx = (value & 3) - 1;
  c.dy = ((value >> 2) & 3) - 1;
  c.fire = ((value >> 4) & 3) as Command["fire"];
  c.action = ((value >> 6) & 3) as Command["action"];
  c.vertical = !!(value & 256);
  if (isSlot(slot)) c.slot = slot;
  else delete c.slot;
  return true;
}
function unpackAim(value: number, c: Command) {
  c.ax = (value >> 11) - 1024;
  c.ay = (value & 2047) - 1024;
  return Math.abs(c.ax) <= W && Math.abs(c.ay) <= H;
}

export function encodeInput(c: Sample) {
  // Only upstream inputs carry the area. Keep the 8-byte packet, including
  // the full aim and sequence. A zero address is the original format.
  const area = c.area ?? 0;
  const a = aim(c) | ((area & 24) << 19),
    b = buttons(c) | ((area & 7) << 13),
    n = c.sample ?? 0;
  return new Uint8Array([INPUT, n, n >> 8, b, b >> 8, a, a >> 8, a >> 16]);
}
export function decodeInput(bytes: Uint8Array): Sample | undefined {
  if (bytes.length !== 8 || bytes[0] !== INPUT) return;
  const area = (bytes[4] >> 5) | ((bytes[7] >> 6) << 3);
  if (area > AREA_COUNT) return;
  const c: Sample = idle();
  if (
    !unpackButtons(bytes[3] | ((bytes[4] & 31) << 8), c) ||
    !unpackAim(bytes[5] | (bytes[6] << 8) | ((bytes[7] & 63) << 16), c)
  )
    return;
  c.sample = bytes[1] | (bytes[2] << 8);
  if (area) c.area = area;
  return c;
}

// In between shots the simulation only observes the horizontal sign for
// facing. A click, build, throw or actual manual shot always gets full aim.
export function markFacingOnly(world: World, inputs: Frame) {
  for (const p of world.players) {
    const c: Sample = inputs[p.id];
    if (c) c.facingOnly = !c.action && (c.fire !== 1 || p.cool > cooldownStep(p));
  }
}

type Fields = { buttons: number; aim: number; offset: number };
type Bytes = Uint8Array<ArrayBuffer>;

// Each decoder reads just its own acknowledgement. The movement, actions,
// aim, removals and game checksum must be identical on every link.
// Shared packets omit changes to existing acknowledgement offsets. A link
// gets the complete packet if it, or a child behind it, needs a correction.
// When many links need different corrections, add only that link's list.
const ROUTED_OFFSETS = 8,
  HORDE_MOVES = 16,
  MAX_OFFSETS = 1 + CHILDREN;
export class RoutedStep {
  readonly common: Bytes;
  private readonly complete: Bytes;
  private readonly updated?: ReadonlySet<number>;
  private readonly corrections?: ReadonlyMap<number, number[]>;
  constructor(
    common: Bytes,
    complete: Bytes = common,
    updated?: ReadonlySet<number>,
    corrections?: ReadonlyMap<number, number[]>,
  ) {
    this.common = common;
    this.complete = complete;
    this.updated = updated;
    // Short corrections fit in the existing shared packet. Avoid copying
    // individual packets to save a handful of bytes.
    if (complete.length - common.length >= 32) this.corrections = corrections;
  }
  forLink(id: number) {
    if (!this.updated?.has(id)) return this.common;
    const list = this.corrections?.get(id);
    if (
      !list ||
      list.length > 2 * MAX_OFFSETS ||
      this.common.length + list.length * 3 + 1 >= this.complete.length
    )
      return this.complete;
    // Keep the shared input changes intact. Each trailing correction is
    // a 32-bit player ID and a 16-bit offset. The final byte is the count.
    const frame = new Uint8Array(this.common.length + 3 * list.length + 1);
    frame.set(this.common);
    frame[1] |= ROUTED_OFFSETS;
    const view = new DataView(frame.buffer);
    for (let i = 0, pos = this.common.length; i < list.length; i += 2, pos += 6) {
      view.setUint32(pos, list[i], true);
      view.setUint16(pos + 4, list[i + 1], true);
    }
    frame[frame.length - 1] = list.length / 2;
    return frame;
  }
}

// Compute the shared body and the complete copy. Start the short body only when a
// correction occurs. Until that point both byte streams are identical.
class StepWriter {
  private data = new Uint8Array(1024);
  private pos = 0;
  private last = 0;
  begin(capacity: number, step: Step, full: boolean) {
    const moves = step.moves;
    if (moves?.length) capacity += 2 + Math.ceil(moves.length / 2);
    if (this.data.length < capacity) this.data = new Uint8Array(capacity * 2);
    this.pos = this.last = 0;
    this.data[this.pos++] = STEP;
    this.data[this.pos++] =
      +step.skip | (+full << 1) | (+(step.hash !== undefined) << 2) | (moves?.length ? HORDE_MOVES : 0);
    this.uint32(step.seq);
    if (step.hash !== undefined) this.uint32(step.hash);
    if (moves?.length) {
      this.data[this.pos++] = moves.length;
      this.data[this.pos++] = moves.length >> 8;
      this.pos = packMoves(this.data, this.pos, moves);
    }
  }
  copyPrefix(other: StepWriter) {
    if (this.data.length < other.data.length) this.data = new Uint8Array(other.data.length);
    this.pos = other.pos;
    this.last = other.last;
    this.data.set(other.data.subarray(0, this.pos));
  }
  private uint32(n: number) {
    this.data[this.pos++] = n;
    this.data[this.pos++] = n >> 8;
    this.data[this.pos++] = n >> 16;
    this.data[this.pos++] = n >> 24;
  }
  private tag(id: number, flags: number) {
    let n = (id - this.last) * 8 + flags;
    this.last = id;
    while (n >= 128) {
      this.data[this.pos++] = (n & 127) | 128;
      n = Math.floor(n / 128);
    }
    this.data[this.pos++] = n;
  }
  change(id: number, flags: number, b: number, a: number, offset: number) {
    if (!flags) return;
    this.tag(id, flags);
    if (flags & 1) {
      this.data[this.pos++] = b;
      this.data[this.pos++] = b >> 8;
    }
    if (flags & 2) {
      this.data[this.pos++] = a;
      this.data[this.pos++] = a >> 8;
      this.data[this.pos++] = a >> 16;
    }
    if (flags & 4) {
      this.data[this.pos++] = offset;
      this.data[this.pos++] = offset >> 8;
    }
  }
  remove(id: number, first: boolean) {
    if (first) this.data[this.pos++] = 0;
    this.last = 0;
    this.tag(id, 0);
  }
  finish() {
    return this.data.slice(0, this.pos);
  }
}

export class StepEncoder {
  private previous = new Map<number, Fields>();
  private all = new StepWriter();
  private common = new StepWriter();
  reset() {
    this.previous.clear();
  }
  // A private snapshot needs exactly the fields that the next delta can
  // omit, including held aim and each player's acknowledgement offset.
  // Map insertion order changes as inputs expire and return.
  baseline(seq: number) {
    if (!this.previous.size) return;
    this.all.begin(10 + 12 * this.previous.size, { type: "step", seq, skip: false, inputs: {} }, true);
    for (const id of [...this.previous.keys()].sort((a, b) => a - b)) {
      const { buttons, aim, offset } = this.previous.get(id)!;
      this.all.change(id, 7, buttons, aim, offset);
    }
    return btoa(String.fromCharCode(...this.all.finish()));
  }
  encode(step: Step) {
    // All recipients share this packet, including the offline simulations.
    return this.packets(step).common;
  }
  packets(step: Step, parents?: ReadonlyMap<number, number>) {
    const { inputs, seq } = step;
    const ids = Object.keys(inputs);
    this.all.begin(10 + 12 * (ids.length + this.previous.size), step, !this.previous.size);
    let updated: Set<number> | undefined;
    let corrections: Map<number, number[]> | undefined;
    for (const key of ids) {
      const id = +key,
        c: Sample = inputs[id];
      const prev = this.previous.get(id);
      const b = buttons(c);
      const reuse = c.facingOnly && prev && Math.sign((prev.aim >> 11) - 1024) === Math.sign(c.ax);
      const a = reuse ? prev.aim : aim(c);
      // A steady input stream advances one sample per host tick. Encode its
      // offset, which usually stays fixed even across the 16-bit wrap.
      const offset = c.sample === undefined ? 0 : (c.sample - seq) & 65535;
      const flags = +(prev?.buttons !== b) | (+(prev?.aim !== a) << 1) | (+(prev?.offset !== offset) << 2);
      if (!flags) continue;
      if (parents && prev && flags & 4) {
        if (!updated) {
          this.common.copyPrefix(this.all);
          updated = new Set();
        }
        const via = parents.get(id) ?? id;
        updated.add(via);
        if (ids.length >= PAIR_THRESHOLD) {
          corrections ??= new Map();
          let list = corrections.get(via);
          if (!list) {
            list = [];
            corrections.set(via, list);
          }
          list.push(id, offset);
        }
      }
      this.all.change(id, flags, b, a, offset);
      // A new or returning input always needs the full three fields.
      if (updated) this.common.change(id, prev ? flags & 3 : flags, b, a, offset);
      if (prev) {
        prev.buttons = b;
        prev.aim = a;
        prev.offset = offset;
      } else this.previous.set(id, { buttons: b, aim: a, offset });
    }
    // A zero tag separates ascending changes from absolute removals. A peer
    // whose input expires must stop moving and firing on all replicas.
    if (this.previous.size !== ids.length) {
      let first = true;
      for (const id of this.previous.keys())
        if (!inputs[id]) {
          this.all.remove(id, first);
          if (updated) this.common.remove(id, first);
          first = false;
          this.previous.delete(id);
        }
    }
    const all = this.all.finish();
    return updated ? new RoutedStep(this.common.finish(), all, updated, corrections) : new RoutedStep(all);
  }
}

export class StepDecoder {
  private frame: Frame = {};
  private offset = 0;
  private tick = -1;
  // Delta frames mutate their inputs. A saved world needs an independent
  // copy of the input baseline that produced it to replay a later suffix.
  copy() {
    const saved = new StepDecoder();
    for (const id in this.frame) saved.frame[id] = { ...this.frame[id] };
    saved.offset = this.offset;
    saved.tick = this.tick;
    return saved;
  }
  reset() {
    this.frame = {};
    this.offset = 0;
    this.tick = -1;
  }
  restore(baseline: string, tick: number, own: number) {
    if (typeof baseline !== "string" || baseline.length > 4 * Math.ceil(MAX_STEP_BYTES / 3)) return false;
    try {
      const bytes = Uint8Array.from(atob(baseline), (c) => c.charCodeAt(0));
      return bytes[1] === 2 && this.decode(bytes, own)?.seq === tick;
    } catch {
      return false;
    }
  }
  // The frame is borrowed until the next decode. Apply it synchronously.
  decode(data: Uint8Array, own: number): Step | undefined {
    if (data.length < 6 || data.length > MAX_STEP_BYTES || data[0] !== STEP || data[1] > 31) return;
    let pos = 2;
    const uint32 = () => (data[pos++] | (data[pos++] << 8) | (data[pos++] << 16) | (data[pos++] << 24)) >>> 0;
    const seq = uint32(),
      flags = data[1];
    let end = data.length;
    if (flags & ROUTED_OFFSETS) {
      const count = data[end - 1];
      end -= 1 + count * 6;
      if (!count || count > MAX_OFFSETS || flags & 2 || end < pos) return;
    }
    if (flags & 2) this.reset();
    else if (this.tick + 1 !== seq) return;
    this.tick = -1;
    const hash = flags & 4 ? uint32() : undefined;
    let moves;
    if (flags & HORDE_MOVES) {
      const count = data[pos++] | (data[pos++] << 8);
      moves = unpackMoves(data, pos, count);
      if (!moves) return;
      pos += Math.ceil(count / 2);
    }
    let id = 0,
      removal = false;
    while (pos < end) {
      let n = 0,
        factor = 1;
      for (;;) {
        if (pos >= end || factor > 2 ** 28) return;
        const b = data[pos++];
        n += (b & 127) * factor;
        if (b < 128) break;
        factor *= 128;
      }
      if (!n && !removal) {
        removal = true;
        continue;
      }
      const delta = Math.floor(n / 8),
        bits = n & 7;
      id = removal ? delta : id + delta;
      if (!delta || id > 0xffffffff) return;
      if (removal) {
        if (bits) return;
        delete this.frame[id];
        continue;
      }
      if (!bits || (!this.frame[id] && bits !== 7)) return;
      const c = (this.frame[id] ??= idle());
      if (bits & 1 && !unpackButtons(data[pos++] | (data[pos++] << 8), c)) return;
      if (bits & 2 && !unpackAim(data[pos++] | (data[pos++] << 8) | (data[pos++] << 16), c)) return;
      if (bits & 4) {
        const offset = data[pos++] | (data[pos++] << 8);
        if (id === own) this.offset = offset;
      }
    }
    if (pos !== end) return;
    if (flags & ROUTED_OFFSETS) {
      let prior = 0;
      while (pos < data.length - 1) {
        const recipient = uint32();
        if (recipient <= prior || !this.frame[recipient]) return;
        prior = recipient;
        const offset = data[pos++] | (data[pos++] << 8);
        if (recipient === own) this.offset = offset;
      }
    }
    this.tick = seq;
    return {
      type: "step",
      seq,
      skip: !!(flags & 1),
      inputs: this.frame,
      ...(moves && { moves }),
      hash,
      ack: this.frame[own] ? (seq + this.offset) & 65535 : undefined,
    };
  }
}

// Pair two consecutive, reliable simulation frames in very large games. This
// amortizes SCTP/DTLS headers without ever changing the 30 Hz game clock.
export const PAIR = 0xb4,
  PAIR_THRESHOLD = 256;
export function pairSteps(first: Uint8Array, second: Uint8Array) {
  if (3 + first.length + second.length > MAX_STEP_BYTES) throw new RangeError("Step pair too large");
  const payload = new Uint8Array(3 + first.length + second.length);
  payload[0] = PAIR;
  payload[1] = first.length;
  payload[2] = first.length >> 8;
  payload.set(first, 3);
  payload.set(second, first.length + 3);
  return payload;
}

// Each half may need an acknowledgement for a different group of links.
// Share the common versions. Custom correction lists are specific to one link.
export function pairForLinks(first: RoutedStep, second: RoutedStep) {
  const versions: Bytes[] = [];
  return (id: number) => {
    const a = first.forLink(id),
      b = second.forLink(id);
    if ((a[1] | b[1]) & ROUTED_OFFSETS) return pairSteps(a, b);
    const key = +(a !== first.common) | (+(b !== second.common) << 1);
    return (versions[key] ??= pairSteps(a, b));
  };
}
