// Only keep the player's ID while waiting. A deferred repair must be made
// from the current world and input baseline, never from an old queued copy.
type Result = "sent" | "busy" | "gone";
export class Repairs {
  private due = new Map<number, number>();
  private sent = new Map<number, { at: number; wait: number }>();
  private again = Infinity;
  private timer = 0;
  private reset = 0;
  private served = 0;
  private deliver: (id: number) => Result;
  constructor(deliver: (id: number) => Result) {
    this.deliver = deliver;
  }

  request(id: number, busy = false) {
    if (this.due.has(id)) return;
    const now = performance.now(),
      last = this.sent.get(id);
    const when = Math.max(last ? last.at + last.wait : 0, now + (busy ? 100 : 0));
    this.due.set(id, when);
    if (when <= now) this.drain();
    else this.wake(when);
  }
  private wake(at: number) {
    if (at >= this.again) return;
    clearTimeout(this.timer);
    this.again = at;
    this.timer = window.setTimeout(() => this.drain(), Math.max(1, Math.ceil(at - performance.now())));
  }
  drain() {
    clearTimeout(this.timer);
    this.again = Infinity;
    if (!this.due.size) return;
    const now = performance.now();
    // Bound a burst of simultaneous repairs across the entire room.
    if (now < this.reset && this.served >= 4) return this.wake(this.reset);
    if (now >= this.reset) {
      this.served = 0;
      this.reset = now + 16;
    }
    for (const [id, due] of this.due) {
      if (due > now) {
        this.wake(due);
        continue;
      }
      if (this.served >= 4) {
        this.wake(this.reset);
        break;
      }
      const result = this.deliver(id);
      if (result === "busy") {
        this.due.set(id, now + 100);
        this.wake(now + 100);
      } else {
        this.due.delete(id);
        if (result !== "sent") continue;
        this.served++;
        const last = this.sent.get(id);
        const wait = last && now - last.at < 12000 ? Math.min(last.wait * 2, 6000) : 1000;
        this.sent.set(id, { at: now, wait });
      }
    }
  }
  forget(id: number) {
    this.due.delete(id);
    this.sent.delete(id);
    if (!this.due.size) {
      clearTimeout(this.timer);
      this.again = Infinity;
    }
  }
  clear() {
    clearTimeout(this.timer);
    this.again = Infinity;
    this.due.clear();
    this.sent.clear();
  }
}
