import { areaResults } from "../match.ts";
import { LEASE_MS } from "../session.ts";
import { AreaClock, type Drain } from "./clock.ts";
import { Directory } from "./layout.ts";
import { reading } from "./report.ts";
import { sealed } from "./resize.ts";
import { Runtime } from "./runtime.ts";
import {
  TRANSFER_AT,
  type Archive,
  type Command,
  type Delivery,
  type Progress,
  type Response,
  type Settings,
} from "./thread-protocol.ts";

declare const __TEST__: boolean;
const scope = self as unknown as {
  postMessage(message: Response, buffers?: ArrayBuffer[]): void;
  onmessage: (event: MessageEvent<Command>) => void;
};
const clock = new AreaClock();
let running = false,
  stopped = false,
  timer = 0;
let wakeAt = Infinity;
let rt: Runtime;
let current: Settings;
let stop: Drain | undefined;
const packets: Delivery[] = [];
const replica: Uint8Array<ArrayBuffer>[] = [];
let received = 0,
  bytes = 0,
  lastReport = 0,
  reported = 0;
let stepMs = 0,
  drawMs = 0;
let changed = false;

function progress(): Progress {
  return {
    stats: rt.stats,
    tick: rt.committedTick,
    latest: rt.journal.latest,
    committed: rt.journal.committed,
    lag: rt.backupLag,
    settled: rt.settled,
    stepMs,
    drawMs,
  };
}

function flush(report = false) {
  if (!packets.length && !replica.length && !report && received - reported < 32) return;
  reported = received;
  if (report) {
    lastReport = performance.now();
    changed = false;
  }
  // Multicast can reference one buffer many times. Transfer each unique
  // buffer just once, after all recipients have been added to the batch.
  let buffers: Set<ArrayBuffer> | undefined;
  for (const [, data] of packets)
    if (data.buffer.byteLength >= TRANSFER_AT) (buffers ??= new Set()).add(data.buffer);
  for (const data of replica)
    if (data.buffer.byteLength >= TRANSFER_AT) (buffers ??= new Set()).add(data.buffer);
  scope.postMessage(
    {
      op: "delivery",
      replica: replica.length ? replica : undefined,
      packets,
      progress: report ? progress() : undefined,
      received,
      bytes,
    },
    buffers && [...buffers],
  );
  packets.length = replica.length = 0;
}

// Sleep until the next fixed step or heartbeat. An incoming confirmation
// can bring that forward to flush ready cameras without polling each one.
function schedule(at: number) {
  if (wakeAt <= at) return;
  if (timer) clearTimeout(timer);
  wakeAt = at;
  timer = setTimeout(
    () => {
      wakeAt = Infinity;
      timer = 0;
      try {
        pulse(performance.now());
      } catch (e) {
        fail(e);
      }
    },
    Math.max(0, Math.ceil(at - performance.now())),
  );
}

function pulse(now: number) {
  const wall = Date.now();
  // The expiry was fixed by the page before postMessage. Queue delay
  // never buys extra authority, even after the tab resumes from sleep.
  const granted = wall < current.until && wall >= current.until - LEASE_MS;
  const seal = clock.run(rt, now, granted, current.paused, stop);
  if (clock.steps) stepMs = 0.9 * stepMs + 0.1 * clock.stepMs;
  if (packets.length) drawMs = 0.9 * drawMs + 0.1 * clock.drawMs;
  const report =
    !!clock.steps || now - lastReport >= 500 || (changed && (current.paused || now - lastReport >= 32));
  flush(report);
  if (seal && stop) scope.postMessage({ op: "sealed", id: stop.id, value: seal });
  let next = lastReport + 500;
  if (granted && rt.primary && !current.paused && !stop) next = Math.min(next, clock.due);
  if (changed) next = Math.min(next, lastReport + 32);
  if (rt.pendingView) next = Math.min(next, now + 4);
  schedule(next);
}

function halt() {
  stopped = true;
  clearTimeout(timer);
}
function archive(live: boolean): Archive {
  const copies = rt.statuses.map(([area, index]) => ({ area, index, data: rt.copy(area)! }));
  return { copies, live: live ? rt.sector?.copy : undefined };
}
function fail(error: unknown) {
  halt();
  // A handled packet error need not destroy unrelated, valid backups.
  // Only restore from journals. A partially read replica cannot appear
  // in statuses, and the live sector may have an unfinished step.
  let retained: Archive | undefined;
  if (running) {
    try {
      retained = archive(false);
    } catch {
      /* Peers can still supply their own records. */
    }
  }
  scope.postMessage({ op: "error", reason: String(error).slice(0, 180), archive: retained });
}

function handle(c: Command) {
  switch (c.op) {
    case "open": {
      const d = new Directory(c.layout);
      rt = new Runtime(
        d,
        c.id,
        {
          screen: () => current.screen,
          busyViewer: (id) => current.busy.includes(id),
          send: (to, data, urgent) => packets.push([to, data, urgent]),
          local: (data) => packets.push([c.id, data, false]),
          localReplica: d.seats.size === 1 ? (data) => replica.push(data) : undefined,
          view() {
            throw Error("Unexpected decoded camera in worker");
          },
        },
        c.copy,
      );
      const s = rt.sector;
      if (s && c.replacing) for (const key in s.m.next) if (!d.seats.has(+key)) s.drop(+key);
      return;
    }
    case "begin":
      current = c.value;
      running = true;
      clock.reset();
      rt.begin();
      break;
    case "settings":
      if (current.paused !== c.value.paused) clock.reset();
      current = c.value;
      break;
    case "submit":
      rt.submit(c.input);
      break;
    case "spectate":
      rt.spectate(c.direction);
      break;
    case "receive":
      received++;
      bytes += c.data.length;
      rt.receive(c.from, c.data);
      break;
    case "join":
      rt.join(c.id, c.via, c.area);
      break;
    case "enter":
      rt.enter(c.id);
      break;
    case "mute":
      rt.mute(c.id);
      break;
    case "leave":
      rt.leave(c.id);
      break;
    case "friendly":
      if (rt.sector) rt.sector.w.friendlyFire = c.enabled;
      break;
    case "skip":
      rt.sector?.waves.early();
      break;
    case "resume":
      stop = undefined;
      rt.resume();
      clock.reset();
      break;
    case "scout": {
      const s = rt.sector;
      if (s)
        scope.postMessage({
          op: "sealed",
          id: c.id,
          value: sealed(rt.worker, rt.journal.latest, s.copy, s.bounds, c.growing),
        });
      return;
    }
    case "seal":
      stop = c.drain;
      break;
    case "scores":
      scope.postMessage({ op: "scores", rows: areaResults(rt, c.only) });
      return;
    case "inspect":
      scope.postMessage({ op: "inspection", value: reading(rt) });
      return;
    case "ping":
      flush(true);
      return;
    case "test":
    case "freeze": {
      if (c.op === "test") {
        if (!__TEST__) return;
        if (c.change && rt.sector) {
          const { id, seed, ...values } = c.change;
          if (seed !== undefined) rt.sector.w.seed = seed;
          for (const p of rt.sector.w.players) if (id === undefined || p.id === id) Object.assign(p, values);
        }
      } else halt();
      // This is an ordered barrier. Read all retained prefixes only once,
      // after the last accepted input and before a replacement takes over.
      scope.postMessage({
        op: c.op === "freeze" ? "frozen" : "test",
        value: archive(c.op === "test" || c.live),
      });
      return;
    }
  }
  changed = true;
  // Incoming game traffic can wake a throttled clock. Never let a peer
  // select the pace, or delay a receipt behind a screen refresh.
  const now = performance.now();
  if (
    running &&
    (c.op === "begin" ||
      c.op === "settings" ||
      c.op === "resume" ||
      c.op === "seal" ||
      (rt.primary && !current.paused && !stop && now >= clock.due && Date.now() < current.until))
  ) {
    pulse(now);
  } else {
    flush();
    if (running && (rt.pendingView || stop || current.paused)) schedule(now);
  }
}
scope.onmessage = ({ data }) => {
  if (stopped) return;
  try {
    handle(data);
  } catch (e) {
    fail(e);
  }
};
scope.postMessage({ op: "ready" });
