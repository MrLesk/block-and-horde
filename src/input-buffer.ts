import { BAZOOKA, HZ } from "./game.ts";
import type { Sample } from "./wire.ts";

function sameHold(a: Sample, b: Sample) {
  return (
    !a.action &&
    !b.action &&
    a.dx === b.dx &&
    a.dy === b.dy &&
    a.slot === b.slot &&
    a.vertical === b.vertical &&
    a.fire === b.fire
  );
}

// At most two ticks of extra playout. A burst after a stall cannot leave a
// player walking through an old sequence for the next several seconds.
export class InputBuffer {
  private queue: Sample[] = [];
  private held?: Sample;
  private received = -Infinity;
  private lastSample?: number;
  private backlog = 0;
  private lastTrim = -Infinity;
  private reserveUntil = -Infinity;
  private lastOverflow = -Infinity;
  push(c: Sample, tick: number) {
    if (c.sample !== undefined && this.lastSample !== undefined && tick - this.received <= HZ / 2) {
      const advance = (c.sample - this.lastSample) & 65535;
      if (!advance || advance >= 32768) return;
    }
    this.lastSample = c.sample;
    this.received = tick;
    this.queue.push(c);
    while (this.queue.length > 3) {
      this.lastOverflow = tick;
      // Preserve a one-shot action or short click when coalescing old input.
      const first = this.queue.shift()!,
        next = this.queue[0];
      if (!next.action && (first.action || (first.fire && !next.fire))) {
        next.action = first.action;
        next.fire = first.fire;
        next.slot = first.slot;
        next.ax = first.ax;
        next.ay = first.ay;
        next.vertical = first.vertical;
      }
    }
  }
  take(tick: number, latestHold = false): Sample | undefined {
    if (tick - this.received > HZ / 2) return;
    // A transfer can replay recent movement from a different clock. Take
    // the newest aim for a continuous hold, preserving each release, tap,
    // direction change and one-shot action at the front of the queue.
    if (latestHold) {
      while (this.queue.length > 1 && sameHold(this.queue[0], this.queue[1])) this.queue.shift();
    }
    // A burst can leave every following command one or two steps late
    // because both clocks run at 30 Hz. Remove a spare step only after
    // half a second of continuous backlog and two seconds without overflow.
    // If the queue runs dry soon after trimming, one spare step was useful.
    // Keep that reserve for two seconds to avoid repeated changes to the
    // acknowledgements sent to every browser. A second spare can still drain.
    if (!this.queue.length && tick - this.lastTrim <= 2 * HZ) this.reserveUntil = tick + 2 * HZ;
    const reserve = tick < this.reserveUntil ? 1 : 0;
    this.backlog =
      this.queue.length > 1 + reserve && tick - this.lastOverflow >= 2 * HZ ? this.backlog + 1 : 0;
    // Never trim a tap, turn, release, item change or one-shot action.
    if (
      this.backlog >= HZ / 2 &&
      this.held &&
      sameHold(this.held, this.queue[0]) &&
      sameHold(this.queue[0], this.queue[1])
    ) {
      this.queue.shift();
      this.lastTrim = tick;
      this.backlog = 0;
    }
    const c = this.queue.shift() ?? this.held;
    if (!c) return;
    // Never invent a second release during a packet gap. Rapid fire can
    // recharge the bazooka before the held movement expires.
    const rocket = c.slot === BAZOOKA && c.fire === 1;
    this.held = c.action || rocket ? { ...c, action: 0, fire: rocket ? 0 : c.fire } : c;
    return c;
  }
}
