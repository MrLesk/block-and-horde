import type { ResultRow } from "../match.ts";
import { Standby } from "./journal.ts";
import { camera, Viewer } from "./interest.ts";
import { MAX_FRAME } from "./codec.ts";
import { receiveView, runtimeStats, type RuntimePort } from "./runtime.ts";
import type { Directory } from "./layout.ts";
import type { Copy, Score } from "./state.ts";
import type { Drain } from "./clock.ts";
import type { Reading } from "./report.ts";
import type { Seal } from "./resize.ts";
import type { Sample } from "../wire.ts";
import {
  TRANSFER_AT,
  type Archive,
  type Command,
  type Response,
  type Settings,
  type TestChange,
} from "./thread-protocol.ts";

declare const __COORDINATOR__: string;
declare const __TEST__: boolean;

// Compile the entry point with the page. A blob works in the standalone
// file as well as over HTTP and keeps the two halves on the same version.
export function prepareThread() {
  if (typeof __COORDINATOR__ === "undefined" || !__COORDINATOR__ || typeof Worker === "undefined") return;
  let thread: Worker;
  let url: string | undefined;
  try {
    url = URL.createObjectURL(new Blob([__COORDINATOR__], { type: "text/javascript" }));
    thread = new Worker(url, { name: "Block & Horde area" });
  } catch {
    if (url) URL.revokeObjectURL(url);
    return;
  }
  let opened = false,
    closed = false;
  let finish: (ok: boolean) => void;
  const ready = new Promise<void>((resolve) => {
    const timeout = setTimeout(() => finish(false), 1800);
    finish = (ok) => {
      if (opened || closed) return;
      clearTimeout(timeout);
      URL.revokeObjectURL(url!);
      thread.onerror = thread.onmessage = thread.onmessageerror = null;
      if (ok) opened = true;
      else {
        thread.terminate();
        closed = true;
      }
      resolve();
    };
    thread.onerror = (e) => {
      e.preventDefault();
      finish(false);
    };
    thread.onmessageerror = () => finish(false);
    thread.onmessage = (e) => finish(e.data?.op === "ready");
  });
  return {
    ready,
    claim: () => {
      if (!opened || closed) return;
      closed = true;
      return thread;
    },
    close: () => {
      if (!opened) finish(false);
      else if (!closed) {
        closed = true;
        thread.terminate();
      }
    },
  };
}

type Hooks = {
  fault: (reason: string) => void;
  sealed: (id: number, value: Seal) => void;
};

// The page owns WebRTC and one ordinary camera. This endpoint keeps only
// routing, load and progress information, never a second running sector.
export class Coordinator {
  readonly worker: number;
  readonly service: number;
  readonly primary: boolean;
  readonly id: number;
  readonly d: Directory;
  readonly view: Viewer;
  readonly copies = new Set<number>();
  readonly journal = { latest: 0, committed: 0 };
  readonly stats = runtimeStats();
  totals?: Score;
  committedTick = 0;
  stepMs = 0;
  drawMs = 0;
  backupLag: [number, number][] = [];
  settled = false;
  private thread: Worker;
  private port: RuntimePort;
  private hooks: Hooks;
  private current?: Settings;
  private viewers = new Set<number>();
  private scan = 0;
  private lastReply = performance.now();
  private received = 0;
  private bytes = 0;
  private sent = 0;
  private sentBytes = 0;
  private closed = false;
  private stopping = false;
  private timer = 0;
  private watchdog = 0;
  private archive?: Archive;
  private solo?: Standby;
  private finish?: () => void;
  frozen?: Promise<void>;
  private scores: ((rows: ResultRow[]) => void)[] = [];
  private reports: ((v?: Reading) => void)[] = [];
  private tests: ((a: Archive) => void)[] = [];

  constructor(
    thread: Worker,
    d: Directory,
    id: number,
    port: RuntimePort,
    hooks: Hooks,
    copy?: Copy,
    replacing = false,
  ) {
    this.thread = thread;
    this.port = port;
    this.hooks = hooks;
    this.d = d;
    this.id = id;
    this.view = new Viewer(id);
    this.worker = d.layout.workers.indexOf(id);
    this.primary = this.worker >= 0 && this.worker < d.layout.regions.length;
    this.service = d.seats.get(id)!;
    for (const [guest, via] of d.seats) if (guest !== id && via === this.worker) this.viewers.add(guest);
    for (let i = 0; i < d.layout.regions.length; i++)
      if (d.backups(i).includes(this.worker)) this.copies.add(i);
    thread.onerror = (e) => {
      e.preventDefault();
      this.failed("worker stopped");
    };
    thread.onmessageerror = () => this.failed("worker message");
    thread.onmessage = ({ data }: MessageEvent<Response>) => {
      try {
        this.accept(data);
      } catch (error) {
        this.failed(String(error));
      }
    };
    this.post({ op: "open", layout: d.layout, id, copy, replacing });
  }
  private post(command: Command) {
    if (this.closed || this.stopping) return;
    if (command.op === "receive" && command.data.length >= TRANSFER_AT)
      this.thread.postMessage(command, [command.data.buffer]);
    else this.thread.postMessage(command);
  }
  private accept(res: Response) {
    if (this.closed) return;
    this.lastReply = performance.now();
    if (this.watchdog) {
      clearTimeout(this.watchdog);
      this.watchdog = 0;
    }
    if (res.op === "error") {
      this.archive = res.archive;
      return this.failed(res.reason);
    }
    if (res.op === "frozen") {
      this.archive = res.value;
      this.close();
      return;
    }
    if (this.stopping) return;
    switch (res.op) {
      case "delivery": {
        if (res.replica) {
          this.solo ??= new Standby();
          for (const data of res.replica) this.solo.append(data);
        }
        this.received = res.received;
        this.bytes = res.bytes;
        const p = res.progress;
        if (p) {
          const frames = this.stats.frames;
          Object.assign(this.stats, p.stats, { frames });
          this.journal.latest = p.latest;
          this.journal.committed = p.committed;
          this.committedTick = p.tick;
          this.backupLag = p.lag;
          this.settled = p.settled;
          this.stepMs = p.stepMs;
          this.drawMs = p.drawMs;
        }
        let local = false;
        for (const [to, data, urgent] of res.packets) {
          if (to !== this.id) this.port.send(to, data, urgent);
          else {
            this.totals = receiveView(this.view, data) ?? this.totals;
            local = true;
          }
        }
        if (local) {
          const frame = this.view.draw();
          if (frame) {
            this.stats.frames++;
            this.port.view(frame);
            const [width, height, wider] = this.port.screen();
            this.view.follow(camera(frame.watching ?? this.view.position!, width, height, wider));
          }
        }
        return;
      }
      case "sealed":
        return this.hooks.sealed(res.id, res.value);
      case "scores":
        this.scores.shift()?.(res.rows);
        return;
      case "inspection":
        this.reports.shift()?.(res.value);
        return;
      case "test":
        this.tests.shift()?.(res.value);
        return;
    }
  }
  begin(until: number, paused: boolean) {
    this.lastReply = performance.now();
    this.sync(until, paused);
  }
  sync(until: number, paused: boolean) {
    if (this.closed || this.stopping) return;
    const now = performance.now();
    // Both threads may have been asleep. Give queued messages and a fresh
    // probe a chance to arrive before asking peers to recover the area.
    if (now - this.lastReply > 3000 && !this.watchdog) {
      this.post({ op: "ping" });
      this.watchdog = setTimeout(() => this.failed("worker unresponsive"), 1000);
    }
    const old = this.current;
    const screen = this.port.screen();
    let busy = old?.busy ?? [];
    if (now >= this.scan) {
      this.scan = now + 24;
      busy = [];
      for (const id of this.viewers) if (this.port.busyViewer?.(id)) busy.push(id);
    }
    if (
      old &&
      old.paused === paused &&
      until >= old.until &&
      until - old.until < 300 &&
      screen.every((n, i) => n === old.screen[i]) &&
      screen.length === old.screen.length &&
      busy.length === old.busy.length &&
      busy.every((id, i) => id === old.busy[i])
    )
      return;
    if (paused !== old?.paused) this.settled = false;
    this.current = { until, paused, screen, busy };
    this.post({ op: old ? "settings" : "begin", value: this.current });
  }
  receive(from: number, data: Uint8Array) {
    if (this.closed || this.stopping) return;
    // A group of packets may share a WebRTC frame. Only transfer a whole,
    // private buffer. Detaching a sibling would corrupt the next record.
    this.sent++;
    this.sentBytes += data.length;
    if (this.sent - this.received > 2048 || this.sentBytes - this.bytes > 4 * MAX_FRAME)
      return this.failed("worker queue full");
    const bytes =
      data.buffer instanceof ArrayBuffer && data.length === data.buffer.byteLength
        ? new Uint8Array(data.buffer)
        : data.slice();
    this.post({ op: "receive", from, data: bytes });
  }
  submit(input: Sample) {
    this.post({ op: "submit", input });
  }
  spectate(direction: -1 | 1) {
    this.post({ op: "spectate", direction });
  }
  friendlyFire(enabled: boolean) {
    this.post({ op: "friendly", enabled });
  }
  skip() {
    this.post({ op: "skip" });
  }
  join(id: number, via: number, area: number) {
    if (this.d.seats.has(id)) return;
    this.d.seats.set(id, via);
    if (this.worker === via) this.viewers.add(id);
    this.settled = false;
    this.post({ op: "join", id, via, area });
  }
  enter(id: number) {
    this.post({ op: "enter", id });
  }
  mute(id: number) {
    this.post({ op: "mute", id });
  }
  leave(id: number) {
    this.d.seats.delete(id);
    this.viewers.delete(id);
    this.settled = false;
    this.post({ op: "leave", id });
  }
  resume() {
    this.post({ op: "resume" });
  }
  scout(id: number, growing: boolean) {
    this.post({ op: "scout", id, growing });
  }
  drain(drain: Drain) {
    this.post({ op: "seal", drain });
  }
  results(done: (rows: ResultRow[]) => void, only?: number) {
    if (this.closed || this.stopping) return;
    this.scores.push(done);
    this.post({ op: "scores", only });
  }
  inspect(done: (value?: Reading) => void) {
    if (this.closed || this.stopping) return;
    this.reports.push(done);
    this.post({ op: "inspect" });
  }
  // Old and new leases never share a worker or a port. Finish queued work,
  // export the small set of assigned checkpoints and terminate the writer.
  freeze(live = false) {
    if (this.closed || this.stopping) return;
    clearTimeout(this.watchdog);
    this.frozen = new Promise<void>((resolve) => {
      this.finish = resolve;
    });
    this.post({ op: "freeze", live });
    this.stopping = true;
    this.timer = setTimeout(() => this.close(), 1800);
  }
  soloCopy() {
    if (this.solo?.available) return this.solo.snapshot();
  }
  get live() {
    return this.archive?.live;
  }
  get statuses(): [number, number][] {
    return this.archive?.copies.map((c) => [c.area, c.index]) ?? [];
  }
  copy(area: number) {
    const data = this.archive?.copies.find((c) => c.area === area)?.data;
    if (data) return structuredClone(data);
  }
  private failed(reason: string) {
    if (this.closed) return;
    this.close();
    if (!this.stopping) this.hooks.fault(reason);
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    this.thread.onmessage = this.thread.onmessageerror = this.thread.onerror = null;
    this.thread.terminate();
    clearTimeout(this.timer);
    clearTimeout(this.watchdog);
    this.finish?.();
    this.finish = undefined;
    this.scores.length = 0;
    this.reports.length = 0;
    for (const resolve of this.tests.splice(0)) resolve({ copies: [] });
  }
  // The local browser harness checks the full journal and injects deterministic
  // outcomes. The production worker has no command to alter a player.
  audit(change?: TestChange) {
    if (!__TEST__ || this.stopping || this.closed) throw Error("Coordinator not available");
    return new Promise<Archive>((resolve) => {
      this.tests.push(resolve);
      this.post({ op: "test", change });
    });
  }
}
