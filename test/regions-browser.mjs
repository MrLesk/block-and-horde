import { COLOSSUS } from "../src/infected.ts";
import { chromium, webkit } from "playwright";
import { nativeWorker } from "./native/client.mjs";
import { inspectGroup } from "./region-group.mjs";
import { coordinatorSource } from "../scripts/build.mjs";
import { serve } from "../scripts/serve.mjs";
import { instrument } from "./rtc.mjs";
import { build } from "esbuild";
import assert from "node:assert/strict";
import { driveCommand, startingWorld, trackInputs } from "./workload.ts";
import { Game } from "../src/game.ts";
import { GAME_VERSION } from "../src/version.ts";
import { fold } from "../src/regions/recovery.ts";
import { Directory, targetRegions } from "../src/regions/layout.ts";
import { DIRECT_LINKS, MAX_PLAYERS } from "../src/session.ts";
import { traffic } from "../src/regions/runtime.ts";
import { OWNER_LIMIT } from "../src/regions/policy.ts";
import { appendFile, writeFile, readFile } from "node:fs/promises";
import { timingRecord } from "./region-measurements.mjs";

// This benchmark is explicitly local. Never run its scripted guest burst
// against a network service selected by the user's production build.
assert.ok(!process.env.SIGNAL_URL && !process.env.STUN_URL, "Unset SIGNAL_URL and STUN_URL for local tests");
const opt = (name, fallback) =>
  process.argv.find((v) => v.startsWith("--" + name + "="))?.split("=")[1] ?? fallback;
const count = +opt("players", 10),
  delay = +opt("rtt", 0),
  slowViewer = process.argv.includes("--slow-viewer"),
  mode = opt("layout", "split");
const visible = Math.min(count, +opt("render", 10));
const initial = +opt("start-with", count);
// With no arguments smoke-test the live small-room policy. Fault fixtures
// can force an early split with 8–20 peers to keep the workload small.
const defaults = process.argv.length === 2;
const auto = defaults || process.argv.includes("--auto");
const pressure = process.argv.includes("--owner-busy");
const collapse = process.argv.includes("--collapse");
if (pressure)
  assert.ok(auto && initial === count && count <= OWNER_LIMIT && !process.argv.includes("--instant"));
if (collapse)
  assert.ok(
    auto &&
      initial === OWNER_LIMIT &&
      count === OWNER_LIMIT + 1 &&
      +opt("native", 0) === 0 &&
      visible >= 10 &&
      process.argv.includes("--combat"),
  );
if (initial !== count)
  assert.ok(
    Number.isInteger(initial) &&
      initial >= 1 &&
      (auto ? initial <= OWNER_LIMIT && count > OWNER_LIMIT : initial < 8 && initial <= visible) &&
      !process.argv.includes("--instant"),
  );
// Chromium runs a network service per browser process. All test peers on
// one process can saturate that service long before JS or WebRTC on a
// single player would. Use several processes on large runs.
const native = +opt("native", 0);
const processes = +opt("browsers", native ? 1 : count >= 160 ? 6 : count >= 50 ? 4 : 1);
const direct = +opt("links", Math.min(DIRECT_LINKS, Math.max(8, Math.ceil(count / 5) + 2)));
const seconds = +opt("seconds", 4),
  jitter = +opt("jitter", delay ? 6 : 0),
  stall = +opt("stall", 0);
const cohost = +opt("cohost", 2),
  group = +opt("group", 12);
for (const [value, min, max] of [
  [count, 8, MAX_PLAYERS],
  [visible, 1, count],
  [direct, 2, DIRECT_LINKS],
  [processes, 1, 24],
  [native, 0, 16],
  [cohost, 1, 100],
  [group, 1, 100],
  [delay, 0, 500],
  [jitter, 0, 300],
  [stall, 0, 1000],
  [seconds, 2, 600],
])
  assert.ok(Number.isInteger(value) && value >= min && value <= max, "Invalid argument " + value);
assert.ok(["split", "crowd", "bridge"].includes(mode));
assert.ok(!native || count > visible, "Native tests need non-rendered participants");
const experiment = {
  kind: native ? "mixed-local-webrtc" : "local-webrtc",
  native,
  protocol: GAME_VERSION,
  local: true,
  rendered: visible,
  directLimit: direct,
  units: {
    tps: "simulated steps per second",
    view: "game ticks seen per second",
    updates: "camera updates per second",
    controls: "local controls submitted per second, minimum, median and maximum across the group",
    replies: "distinct input confirmations per second, minimum, median and maximum across the group",
    frameP95: "95th percentile animation frame interval in ms per rendered page, median and worst page",
    ackP95: "95th percentile input confirmation in ms per peer, min/median/p95/max across peers",
    KB: "decimal KB per second on game channels including app framing, before WebRTC overhead",
    metrics: "timed sample only, separate from setup, admission and recovery",
    timerLag:
      "extra ms waiting for the local link simulator to run after its deadline, p50/p95/p99, capped at 250",
  },
  browser: process.env.BROWSER === "webkit" ? "webkit" : "chromium",
  flags: process.argv.slice(2).filter((s) => !s.startsWith("--out=") && !s.startsWith("--attempts=")),
  owners: [],
  snapshots: [],
};
// Make only the second player's outgoing path 460 ms slower. This
// isolates long-running prediction from a pause or a slow area owner.
const viewerDelay = 460;
if (slowViewer) assert.ok(visible >= 2 && seconds >= 4 && process.argv.includes("--instant") && delay <= 60);
const trial = opt("trial");
const singleArea = trial === "first" || (!trial && auto && count <= OWNER_LIMIT && !pressure);
if (singleArea && !trial)
  assert.ok(
    defaults || process.argv.includes("--steady"),
    "Use test:first for small-room membership changes",
  );
const legacy = trial === "owner" || trial === "planner";
const trialPeers = [];
if (trial)
  assert.ok(
    ["owner", "planner", "areas", "first"].includes(trial) &&
      !native &&
      count === initial &&
      visible >= 2 &&
      process.argv.includes("--combat") &&
      !process.argv.includes("--loopback-turn"),
  );
const useRelay = process.argv.includes("--loopback-turn");
if (useRelay)
  assert.ok(
    initial === count && count === visible && count <= 16 && !native && experiment.browser === "chromium",
  );
// The Rust experiment only attaches to the local, browser-based area test.
const wasmMode = opt("wasm");
// The Rust probe attaches directly to simulation instances. Keep the
// unmodified control group on that same execution path.
const inline = process.argv.includes("--inline") || !!wasmMode;

if (wasmMode) assert.ok(!native && !trial, "Use browser-based area owners for --wasm");
const wasm = wasmMode ? await (await import("./wasm/rtc.mjs")).makeInstaller(wasmMode) : null;
const browsers = [];
let server,
  relay,
  url,
  nextTab = 0;
const errors = [],
  pages = new Map(),
  groups = [],
  generators = [];
let nextGenerator = 0;
let invite;
async function tab() {
  const p = await browsers[nextTab++ % processes].newPage({ viewport: { width: 980, height: 670 } });
  if (process.env.REGION_DEBUG)
    p.on("console", (m) => {
      if (m.type() === "warning") console.warn("page", m.text());
    });
  p.on("pageerror", (e) => errors.push(e.message + " " + e.stack?.slice(0, 320)));
  await p.addInitScript(instrument, {
    relay: false,
    rtt: delay + (slowViewer && nextTab === 2 ? 2 * viewerDelay : 0),
    jitter,
    stall,
    audio: false,
  });
  if (relay) await relay.install(p, nextTab === 2);
  p.setDefaultTimeout(25000);
  return p;
}
async function join() {
  const p = await tab();
  const home = new URL(url);
  if (trial === "owner") home.searchParams.set("authority", "0");
  else if (trial === "planner") home.searchParams.set("regions", "0");
  else if (!auto && !singleArea) home.searchParams.set("regions", "1");
  await p.goto(invite ?? home.href);
  if (!invite) {
    await p.click("[data-act=coop]");
    await p.click("[data-act=host]");
    await p.waitForFunction(() => lab.room?.ready);
    await p.evaluate((n) => (lab.room.directLimit = n), direct);
    invite = await p.locator("#invite").inputValue();
  } else {
    await p.click("[data-act=ready]");
    await p.waitForFunction(() => lab.room?.registered && !lab.room.socket);
  }
  if (inline)
    await p.evaluate(() => {
      lab.room.regions.threaded = false;
    });
  if (wasm) await wasm.install(p);
  await p.addScriptTag({
    content: "window.driver=" + driveCommand.toString() + ";window.measure=" + trackInputs.toString(),
  });
  const id = await p.evaluate(
    ([mode, legacy]) => {
      const room = lab.room;
      const recv = room.cb.regions.view,
        submit = room.regions.submit.bind(room.regions);
      const metrics = (window.metrics = { timer: measure(), frames: [], active: 0, regular: 0 });
      const q = (window.stages = []),
        health = (window.health = []);
      const pool = room.regions.candidates,
        observe = pool.observe.bind(pool);
      pool.observe = (d, id, sample, now, ...rest) => {
        observe(d, id, sample, now, ...rest);
        const load = pool.loads.get(id);
        if (!load?.bad || !d.layout.workers.includes(id)) return;
        if (health.length === 64) health.shift();
        health.push({
          id,
          tick: sample.tick,
          ok: sample.ok,
          step: sample.step,
          bad: load.bad,
          ms: room.peers.get(id)?.ms,
          probe: pool.lobby.cost(id, now),
          available: pool.lobby.available(room, id),
        });
      };
      for (const name of [
        "newPlan",
        "recover",
        "select",
        "go",
        "fault",
        "cancel",
        "left",
        "reconnect",
        "unrecoverable",
      ]) {
        const fun = room.regions[name].bind(room.regions);
        room.regions[name] = (...args) => {
          const rs = room.regions;
          q.push([
            Math.round(performance.now()),
            name,
            typeof args[0] === "object" ? null : args[0],
            rs.phase,
            [...rs.pending],
            room.paths.size,
            [...room.recovering.keys()],
          ]);
          return fun(...args);
        };
      }
      lab.controls.read = () => driver(lab.game.w.tick, lab.room.id, mode);
      if (legacy) {
        const prediction = lab.prediction;
        const sample = prediction.sample.bind(prediction),
          confirm = prediction.reconcile.bind(prediction);
        prediction.sample = (...args) => {
          const command = sample(...args);
          metrics.timer.submit(command.sample, performance.now());
          return command;
        };
        prediction.reconcile = (...args) => {
          metrics.timer.acknowledge(args[2], performance.now());
          return confirm(...args);
        };
      }
      room.regions.submit = (c) => {
        metrics.timer.submit(c.sample, performance.now());
        submit(c);
      };
      room.cb.regions.view = (frame, ...args) => {
        metrics.timer.acknowledge(frame.ack, performance.now());
        metrics.active++;
        recv(frame, ...args);
      };
      let last = 0;
      requestAnimationFrame(function loop(t) {
        if (last && (legacy || room.regions.running)) metrics.frames.push(t - last);
        last = t;
        requestAnimationFrame(loop);
      });
      return room.id;
    },
    [mode, !!legacy],
  );
  if (slowViewer && id === 2)
    await p.evaluate(() => {
      const pred = lab.prediction,
        sample = pred.sample.bind(pred);
      pred.sample = (...args) => {
        const x = pred.player?.x,
          y = pred.player?.y;
        const backlogged = pred.queue.length >= 15;
        const c = sample(...args);
        const tracking = metrics.local;
        if (backlogged && tracking) {
          tracking.backlogged++;
          tracking.maxLead = Math.max(tracking.maxLead, pred.horizon);
          if (pred.widerView && (x !== pred.player?.x || y !== pred.player?.y)) tracking.immediate++;
        }
        return c;
      };
    });
  pages.set(id, p);
  return p;
}
async function log(p) {
  return p
    .evaluate(() => {
      const r = lab.room,
        s = r?.regions,
        g = s?.runtime;
      return {
        id: r?.id,
        host: r?.host,
        term: r?.term,
        view: lab.view,
        stage: s?.phase,
        version: s?.epoch,
        players: g?.d.seats.size,
        area: g?.worker,
        tick: lab.game?.w.tick,
        visible: lab.game?.w.players.length,
        z: lab.game?.w.zombies.length,
        score: g?.totals,
        stats: s?.stats,
        stages: window.stages?.slice(-30),
        health: window.health,
        step: g?.stats.steps,
        published: g?.committedTick,
        eligible: r?.placement?.latest?.eligible,
        mesh: s?.links?.peers.size,
        held: s?.paused,
        timeout: s?.expiry ? Math.round(s.expiry - Date.now()) : 0,
        pending: s?.pending.size,
        late: s?.late.size,
        committed: g?.journal.committed,
        seal: s?.draining?.rows.size,
        out: g?.sector?.m.out.length,
        inbox: g?.inbox?.length,
        holds: Object.keys(g?.sector?.m.holds ?? {}).length,
        links: [...(s?.links?.peers ?? [])].filter(([, l]) => !l.up).map(([id]) => id),
        workerIds: s?.directory?.layout?.workers,
        errors: document.querySelector("#panel h2")?.textContent,
      };
    })
    .catch(() => ({ closed: true }));
}
const all = (fn) => Promise.all([...pages.values()].map(fn));
async function startRoom() {
  const host = await join();
  for (let i = 1; i < Math.min(visible, initial); i++) await join();
  if (initial > visible) await bots(host, initial - visible, visible);
  if (pressure)
    await host.evaluate(() => {
      const r = lab.room.regions.policy,
        choose = r.wantsAreas.bind(r);
      window.high = 0;
      r.wantsAreas = (n, load, now, congested) => {
        high++;
        return choose(n, { ...load, stepMs: 24 }, now, congested);
      };
    });
  if (process.argv.includes("--blocked"))
    await host.evaluate(() => {
      const r = lab.room.regions;
      const start = r.introduce.bind(r);
      let access;
      r.introduce = (from, offer) => {
        const d = r.directory;
        const [a, b] = d.layout.workers;
        access ??= d.layout.workers[d.seats.get(lab.room.id)];
        if (from === Math.min(a, b) && offer.to === Math.max(a, b)) return;
        if (from === lab.room.id && offer.to === access) return;
        start(from, offer);
      };
    });
  if (process.argv.includes("--instant") && !legacy && !singleArea) {
    await host.waitForFunction(
      (n) => lab.room.regions.readyPlayers.length >= n,
      Math.min(direct, Math.max(4, targetRegions(count))),
    );
  }
  if (process.argv.includes("--cold"))
    await host.evaluate(() => {
      const r = lab.room.regions;
      Object.defineProperty(r, "readyPlayers", {
        configurable: true,
        get() {
          delete r.readyPlayers;
          return [];
        },
      });
    });
  const w = startingWorld(initial, 4321, mode);
  for (const p of w.players) p.inv = 5000;
  const g = new Game([], 0, w);
  if (process.argv.includes("--combat")) {
    const wave = Number(opt("wave", 1));
    assert.ok(Number.isInteger(wave) && wave >= 1 && wave <= 100, "Invalid --wave");
    g.w.wave = wave;
    g.startWave();
    w.spawning = 5000;
  }
  if (process.argv.includes("--natural")) await host.click("[data-act=start]");
  else await host.evaluate((w) => lab.launch(w), w);
  if (legacy) {
    if (trial === "planner")
      await host.waitForFunction(() => lab.room.authority.running || lab.room.authority.stats.failed);
    return host;
  }
  if (initial < count) {
    await host.waitForFunction(
      (n) =>
        lab.view === "game" &&
        lab.room.regions.runtime?.totals?.count === n &&
        lab.room.regions.runtime.worker === 0 &&
        lab.game.w.tick > 15,
      initial,
    );
    if (auto) {
      await host.waitForFunction(() => lab.game.w.tick > 190);
      assert.ok(
        await host.evaluate(
          () =>
            lab.room.play.host &&
            !lab.room.authority.layer &&
            lab.room.regions.links.shared &&
            lab.room.regions.runtime?.stats.steps > 180 &&
            lab.game.viewOnly,
        ),
      );
      console.log("PASS owner ran first 190 steps with", initial, "players");
    }
    for (let i = initial; i < visible; i++) await join();
    await bots(host, count - Math.max(initial, visible));
  }
  await host.waitForFunction(
    (single) =>
      (lab.room.regions.running && (lab.room.regions.directory.layout.regions.length === 1) === single) ||
      lab.room.regions.stats.failures > 0,
    singleArea,
    { timeout: 45000 },
  );
  if (initial < count) console.log("PASS running small group upgraded to local areas", initial, "to", count);
  if (pressure) {
    assert.ok(await host.evaluate(() => high >= 3 && lab.room.regions.policy.early));
    console.log("PASS persistent high owner step cost triggered early split");
  }
  console.log("New topology", await log(host));
  const data = await log(host);
  assert.equal(data.stage, "run");
  experiment.lobbyStarts = data.stats.lobbyStarts;
  if (singleArea) {
    assert.equal(data.stats.lobbyStarts, 0);
    assert.ok(
      await host.evaluate(() => lab.room.regions.links.shared && lab.room.regions.runtime.worker === 0),
    );
    console.log("PASS owner runs the first area over the existing room links");
  } else if (process.argv.includes("--instant")) {
    assert.equal(data.stats.lobbyStarts, 1);
    assert.ok((await all((p) => p.evaluate(() => lab.room.gameBytesSent === 0))).every(Boolean));
    console.log("PASS direct start with no initial full-world game steps");
  }
  if (process.argv.includes("--cold")) assert.equal(data.stats.lobbyStarts, 0);
  if (process.argv.includes("--blocked")) {
    assert.equal(data.stats.redirected, 1);
    assert.equal(data.stats.detours, 1);
    console.log("PASS redirected one viewer and bridged a blocked pair of coordinators");
  }
  await all((p) =>
    p.waitForFunction(() => {
      if (!lab.room) throw Error("Room closed during area startup");
      return lab.room.regions.runtime?.stats.frames > 12 && lab.view === "game";
    }),
  );
  if (!process.argv.includes("--combat")) {
    await host.click("#skip");
    await all((p) =>
      p.waitForFunction(() => lab.game.w.wave === 1 && lab.room.regions.runtime?.stats.frames > 30),
    );
  }
  return host;
}

async function bots(host, n, original = count - n) {
  if (!n) return;
  const code = await host.evaluate(() => lab.room.code);
  if (native) {
    if (!generators.length)
      for (let i = 0; i < native; i++) {
        const g = nativeWorker(url, "regions", { rtt: delay, jitter, stall });
        generators.push(g);
        groups.push((action, target) => g.query({ op: "regions", action, target }));
      }
    while (n) {
      const size = Math.min(n, original < direct ? cohost : group);
      const gen = generators[nextGenerator++ % native];
      await gen.query({ op: "add", n: size, code, layout: mode, transportOnly: false });
      n -= size;
      original += size;
    }
    await Promise.all(groups.map((run) => run("ready")));
    return;
  }
  const script = (
    await build({
      entryPoints: ["test/load-peer.ts"],
      bundle: true,
      format: "iife",
      write: false,
      define: {
        __SIGNAL__: '""',
        __STUN__: '""',
        __TEST__: "true",
        __COORDINATOR__: JSON.stringify(inline ? "" : await coordinatorSource(true)),
      },
    })
  ).outputFiles[0].text;
  while (n) {
    // Avoid placing every candidate on the same JavaScript event loop.
    const p = await tab(),
      k = Math.min(n, original < direct ? cohost : group);
    await p.goto(url + "load-peer");
    await p.addScriptTag({ content: script });
    await p.evaluate(([c, k, mode]) => addPeers(c, k, false, mode), [code, k, mode]);
    if (wasm) await wasm.install(p);
    if (trial || collapse) trialPeers.push(p);
    const run = (action, target) => p.evaluate(inspectGroup, { action, target });
    await run("ready");
    groups.push(run);
    n -= k;
    original += k;
  }
}
async function measure(host, seconds = 4) {
  // Timed speed comparisons must never straddle an ownership change.
  // Wait for the configured allocation first. The resize scenario has
  // separate checks for the time spent moving to the next layout.
  const target = +opt("areas", singleArea ? 1 : Math.min(targetRegions(count), direct));
  await host.waitForFunction(
    (target) => {
      const a = lab.room.regions;
      return (
        a.running && !a.draining && a.directory.layout.regions.length >= target && a.runtime.stats.frames > 12
      );
    },
    target,
    { timeout: 60000 },
  );
  const read = (begin) => {
    if (begin) {
      metrics.frames = [];
      window.bytes.late.fill(0);
      metrics.timer.reset();
      metrics.local = { backlogged: 0, maxLead: 0, immediate: 0 };
    }
    const s = lab.room.regions,
      g = s.runtime;
    const samples = metrics.frames;
    return {
      id: lab.room.id,
      epoch: s.epoch,
      worker: g?.worker,
      thread: !!g?.thread,
      steps: g?.stats.steps,
      tick: lab.game?.w.tick,
      streams: g?.stats.frames,
      room: lab.room.gameBytesSent,
      tx: s.links?.stats.bytes,
      rx: s.links?.stats.incoming,
      time: performance.now(),
      packets: s.links?.stats.packets,
      peak: s.links?.stats.peak,
      p95: samples.slice().sort((a, b) => a - b)[Math.floor(samples.length * 0.95)],
      frames: samples.length,
      aim: metrics.timer.read(),
      prediction: metrics.local,
      sim: g?.stats,
      links: s.links?.stats,
      areas: s.directory?.layout.regions.length,
      backups: g?.copies.size,
      control: s.stats.controlBytes,
      delayedByDriver: window.bytes.injected,
      heldByDriver: window.bytes.delayed,
      late: begin ? undefined : window.bytes.late,
    };
  };
  const [before, first] = await Promise.all([all((p) => p.evaluate(read, true)), guestSummaries("begin")]);
  // Longer samples can exceed the normal 25-second setup timeout.
  await host.waitForFunction(([t, n]) => performance.now() - t >= n, [before[0].time, seconds * 1000], {
    timeout: seconds * 1000 + 25000,
  });
  const [after, extra] = await Promise.all([all((p) => p.evaluate(read, false)), guestSummaries()]);
  assert.ok(
    after.every(
      (p, i) => p.epoch === before[i].epoch && p.epoch === before[0].epoch && p.worker !== undefined,
    ) &&
      extra.every(
        (p, i) =>
          p.epoch === first[i].epoch && p.epoch === before[0].epoch && p.stage === "run" && !p.failure,
      ),
    "Layout changed during steady measurement. Use a longer warmup or the resize test.",
  );
  if (delay || jitter || stall) {
    // All clients sharing a tab or native process use the same test
    // transport. Make sure the delay was active in every single group.
    assert.ok(
      after.every((s, i) => s.delayedByDriver > before[i].delayedByDriver) &&
        extra.every((s, i) => s.delayedByDriver > first[i].delayedByDriver),
      "Missing test delay in a participant group",
    );
    if (stall && seconds >= 3)
      assert.ok(
        after.every((s, i) => s.heldByDriver > before[i].heldByDriver) &&
          extra.every((s, i) => s.heldByDriver > first[i].heldByDriver),
        "The stall test did not delay real game data",
      );
  }
  if (!native) {
    const active = [...after, ...extra];
    experiment.background = active.filter((p) => p.thread).map((p) => p.id);
    assert.ok(
      active.every((p) => p.thread === (!inline && p.worker >= 0)),
      "Every coordinator and backup must use the requested execution mode",
    );
  }
  const results = after.map((b, i) => {
    const a = before[i],
      rate = (k) => Math.round(((b[k] - a[k]) * 10) / (b.time - a.time)) / 10;
    return {
      id: b.id,
      worker: b.worker,
      tps: Math.round(((b.steps - a.steps) * 1000) / (b.time - a.time)),
      view: Math.round(((b.tick - a.tick) * 1000) / (b.time - a.time)),
      updates: Math.round(((b.streams - a.streams) * 1000) / (b.time - a.time)),
      acks: b.aim.acks,
      controls: Math.round((b.aim.samples * 1000) / (b.time - a.time)),
      replies: Math.round((b.aim.acks * 1000) / (b.time - a.time)),
      tx: rate("tx"),
      rx: rate("rx"),
      pps: Math.round(((b.packets - a.packets) * 1000) / (b.time - a.time)),
      buffer: b.peak,
      p95: Math.round(b.p95),
      ack: b.aim.ackP95,
      stalls: b.sim.stalls - a.sim.stalls,
      room: b.room - a.room,
    };
  });
  console.table(results);
  const simulated = extra.map((p, i) => {
    const a = first[i],
      dt = (p.time - a.time) / 1000;
    return {
      id: p.id,
      worker: p.worker,
      tps: Math.round((p.steps - a.steps) / dt),
      view: Math.round((p.tick - a.tick) / dt),
      updates: Math.round((p.frames - a.frames) / dt),
      acks: p.ack.acks,
      controls: Math.round(p.ack.samples / dt),
      replies: Math.round(p.ack.acks / dt),
      tx: Math.round((p.bytes - a.bytes) / dt / 1000),
      rx: Math.round((p.received - a.received) / dt / 1000),
      pps: Math.round((p.packets - a.packets) / dt),
      buffer: p.buffer,
      p95: undefined,
      ack: p.ack.ackP95,
      stalls: p.stalls - a.stalls,
      room: p.room - a.room,
    };
  });
  const stats = results.concat(simulated);
  experiment.health = await host.evaluate(() => window.health);
  if (experiment.health.length) console.log("Capacity warnings", JSON.stringify(experiment.health));
  if (extra.length) console.table(simulated.filter((p) => p.worker >= 0));
  const pct = (rows, key, p) =>
    rows.map((r) => r[key]).sort((a, b) => a - b)[Math.max(0, Math.ceil(rows.length * p) - 1)];
  const workers = stats.filter((p) => p.worker >= 0 && p.worker < after[0].areas),
    regular = stats.filter((p) => p.worker < 0);
  assert.equal(workers.length, after[0].areas);
  assert.equal(new Set(stats.map((p) => p.id)).size, count);
  // A group shares one clock. Count its injected messages just once.
  const bins = Array(251).fill(0);
  for (const p of [...after, ...extra]) p.late?.forEach((value, i) => (bins[i] += value));
  const injections = bins.reduce((a, b) => a + b, 0);
  const timerLag = [0.5, 0.95, 0.99].map((prob) => {
    let n = 0;
    return bins.findIndex((x) => (n += x) >= prob * injections);
  });
  const summary = {
    ...(injections ? { timerLag } : {}),
    players: count,
    visible,
    processes,
    rtt: delay,
    jitter,
    stall,
    mode,
    seconds,
    areas: workers.length,
    guestCount: regular.length,
    tps: [pct(workers, "tps", 0), pct(workers, "tps", 0.5), pct(workers, "tps", 1)],
    view: [pct(stats, "view", 0), pct(stats, "view", 0.5), pct(stats, "view", 1)],
    updates: [pct(stats, "updates", 0), pct(stats, "updates", 0.5), pct(stats, "updates", 1)],
    controls: [pct(stats, "controls", 0), pct(stats, "controls", 0.5), pct(stats, "controls", 1)],
    replies: [pct(stats, "replies", 0), pct(stats, "replies", 0.5), pct(stats, "replies", 1)],
    owner: {
      ...results[0],
      controlKB:
        Math.round(((after[0].control - before[0].control) * 100) / (after[0].time - before[0].time)) / 100,
    },
    ackP95: [pct(stats, "ack", 0), pct(stats, "ack", 0.5), pct(stats, "ack", 0.95), pct(stats, "ack", 1)],
    frameP95: [pct(results, "p95", 0.5), pct(results, "p95", 1)],
    stalls: stats.reduce((n, x) => n + x.stalls, 0),
    workerKB: [pct(workers, "tx", 0.5), pct(workers, "tx", 1)],
    guestKB: [pct(regular, "rx", 0.5), pct(regular, "rx", 1)],
    messages: stats.reduce((n, x) => n + x.pps, 0),
  };
  console.log("Run", JSON.stringify(summary));
  experiment.summary = summary;
  experiment.owners = workers;
  if (wasm) experiment.wasm = await wasm.verify(workers);
  // A timing failure ends the test before the pause and recovery checks.
  // Keep the measured sample if requested, without overwriting a full report.
  const record = timingRecord(experiment, +opt("max-ack-ms", 500));
  if (opt("attempts")) await appendFile(opt("attempts"), JSON.stringify(record) + "\n");
  if (process.argv.includes("--gate")) assert.equal(record.failures.length, 0, record.failures.join(", "));
  assert.ok(
    stats.every(
      (row) =>
        (singleArea ? row.room > 0 : row.room === 0) &&
        row.ack > 0 &&
        row.acks > 0 &&
        row.updates > 0 &&
        row.view > 0,
    ),
    "all players must advance and receive their own input confirmations",
  );
  for (let i = 0; i < results.length; i++) {
    const a = before[i],
      b = after[i];
    assert.equal(b.epoch, a.epoch);
    if (singleArea) assert.ok(b.room > a.room);
    else assert.equal(b.room, a.room);
    assert.ok(b.tick > a.tick + 30);
    assert.ok(b.aim.acks > 0);
  }
  if (slowViewer) {
    const b = after.find((p) => p.id === 2);
    assert.ok(b.worker < 0 && b.aim.ackP95 >= viewerDelay, "late peer must be a real viewer");
    const { backlogged, maxLead, immediate } = b.prediction;
    assert.ok(backlogged >= seconds * 8 && maxLead > 15 && maxLead <= 24);
    assert.ok(immediate >= seconds * 5, "expected visible movement from new commands before the next reply");
    experiment.highDelay = { outgoingExtraMs: viewerDelay, ackP95: b.aim.ackP95, ...b.prediction };
    console.log("PASS slow viewer still moves immediately on local controls", experiment.highDelay);
  }
  if (singleArea) {
    assert.equal(workers.length, 1);
    assert.equal(after[0].worker, 0);
    assert.ok(after[0].steps > before[0].steps);
    assert.ok(stats.slice(1).every((p) => !p.tps));
    console.log("PASS only the room owner ran the first area");
    return;
  }
  assert.ok(after[0].worker < 0);
  assert.equal(after[0].steps, 0);
  assert.equal(after[0].backups, 0);
  assert.equal(after[0].sim.remoteActions, 0);
  console.log("PASS room owner no world steps or old game broadcasts");
}
async function guestSummaries(action = "read") {
  return (await Promise.all(groups.map((run) => run(action)))).flat();
}
async function inspect(host, expected) {
  const plan = await host.evaluate(() => {
    const d = lab.room.regions.runtime.d;
    return { ...d.layout, seats: [...d.seats] };
  });
  assert.equal(plan.seats.length, expected);
  const d = new Directory(plan);
  async function collect() {
    const items = await Promise.all([
      ...[...pages.values()].map((p) =>
        p.evaluate(async () => {
          const r = lab.room?.regions.runtime;
          if (r?.audit)
            return (await r.audit()).copies.map((c) => ({ ...c, worker: r.worker, settled: r.settled }));
          return (
            r?.statuses.map(([area, index]) => ({
              area,
              index,
              worker: r.worker,
              settled: r.settled,
              data: r.copy(area),
            })) ?? []
          );
        }),
      ),
      ...groups.map((run) => run("copies")),
    ]);
    return plan.regions.map((_, i) =>
      items
        .flat()
        .filter((c) => c.area === i)
        .sort((a, b) => a.worker - b.worker),
    );
  }
  // An owner can finish its last outgoing transfer after another browser
  // has already reported an empty queue. Verify both ends of each stream
  // and every backup version in the *same* read before comparing state.
  function consistent(slots) {
    const main = slots.map((list, i) => list.find((c) => c.worker === i));
    return slots.every((list, i) => {
      const copy = main[i];
      if (
        !copy?.settled ||
        list.length !== 1 + d.backups(i).length ||
        list.some((c) => !c.settled || c.index !== copy.index)
      )
        return false;
      return main.every((other, j) => other && (copy.data.m.sent[j] ?? 0) === (other.data.m.seen[i] ?? 0));
    });
  }
  const until = Date.now() + 6000;
  let slots = await collect();
  while (!consistent(slots) && Date.now() < until) {
    await host.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
    slots = await collect();
  }
  assert.ok(consistent(slots), "all clients must finish their pending transfers and replicas while paused");
  const parts = slots.map((list, i) => {
    const main = list.find((c) => c.worker === i);
    assert.ok(main);
    const copies = list.filter((c) => c.worker !== i);
    assert.equal(copies.length, d.backups(i).length);
    for (const c of copies) {
      assert.equal(c.index, main.index, "standby failed to catch up in area " + i);
      assert.deepEqual(c.data, main.data, "checkpoint contents for area " + i + " at " + c.worker);
    }
    return main.data;
  });
  const a = fold(d, parts, [...d.seats.keys()]);
  const b = fold(
    d,
    slots.map((l, i) => l.find((c) => c.worker !== i).data),
    [...d.seats.keys()],
  );
  assert.deepEqual(b, a);
  assert.equal(a.players.length, expected);
  const restored = new Game([], 0, a);
  const slotsUsed = a.zombies.reduce((n, z) => n + (z.kind === COLOSSUS ? 4 : 1), 0);
  assert.equal(restored.crowd.filter(Boolean).length, slotsUsed, "restored zombie cells overlap");
  const snapshot = {
    players: a.players.length,
    kills: a.kills,
    barricades: a.players[0].barricades,
    wave: a.wave,
    zombies: a.zombies.length,
    regions: plan.regions.length,
  };
  experiment.snapshots.push(snapshot);
  console.log("PASS live owners and standbys recovered identical game", snapshot);
  return a;
}
let captured = false;
async function pause(host, n) {
  const show = !captured;
  if (show) await host.keyboard.press("Shift+F8");
  await host.keyboard.press("Escape");
  await host.waitForFunction(() => lab.view === "pause" && lab.room.regions.paused);
  await all((p) => p.waitForFunction(() => lab.room?.regions.paused && lab.room.regions.runtime?.settled));
  await Promise.all(groups.map((run) => run("settled")));
  const w = await inspect(host, n);
  if (show) {
    captured = true;
    await host.click("[data-act=placement]");
    await host.locator("#area-map .regions").waitFor();
    const snapshot = await host.evaluate(() => lab.room.regions.report);
    assert.equal(snapshot.seats, n);
    if (snapshot.regions.length > 1) assert.equal(snapshot.ownerSteps, 0);
    else assert.ok(snapshot.ownerSteps > 0);
    assert.ok(snapshot.regions.every((a) => a.copies === a.backups.length && a.steps > 0));
    assert.equal(snapshot.regions.length, await host.locator("#area-map .regions button").count());
    assert.ok(snapshot.regions.reduce((a, r) => a + r.shots, 0) > 0);
    if (opt("image", "")) await host.locator("#panel").screenshot({ path: opt("image", "") });
    const selected = host.locator("#area-map .regions button").first();
    await selected.click();
    assert.equal(await selected.getAttribute("aria-pressed"), "true");
    assert.ok(
      (await host.locator("#area-details").innerText()).includes("Area run by P" + snapshot.regions[0].id),
    );
    if (snapshot.regions.length === 1) assert.equal(await host.locator('[data-act="area-next"]').count(), 0);
    else {
      await host.click('[data-act="area-next"]');
      assert.equal(await selected.getAttribute("aria-pressed"), "false");
    }
    await host.click('[data-act="area-all"]');
    assert.equal(await host.locator("#area-map [aria-pressed=true]").count(), 0);
    const [download] = await Promise.all([host.waitForEvent("download"), host.click("[data-act=report]")]);
    experiment.map = snapshot;
    const json = JSON.parse(await readFile(await download.path(), "utf8"));
    assert.deepEqual(json, snapshot);
    for (const [width, height] of [
      [390, 844],
      [320, 560],
      [810, 390],
      [980, 670],
    ]) {
      await host.setViewportSize({ width, height });
      await selected.click();
      assert.equal(await selected.getAttribute("aria-pressed"), "true");
      assert.ok(await host.locator("#area-details").evaluate((el) => el.scrollWidth <= el.clientWidth));
      await host.click('[data-act="area-all"]');
      assert.ok(
        await host.evaluate(
          () => document.getElementById("panel").scrollWidth <= document.getElementById("panel").clientWidth,
        ),
      );
    }
    await host.click("#panel [data-act=pause]");
    console.log("PASS paused area map and local report", snapshot.regions.length, "regions");
  }
  return w;
}
async function resume(host) {
  await host.click("[data-act=resume]");
  await host.waitForFunction(() => lab.view === "game" && !lab.room.regions.paused);
}
async function remove(id, abrupt = false) {
  const p = pages.get(id);
  assert.ok(p, "No rendered participant " + id);
  pages.delete(id);
  if (!abrupt) {
    await p.evaluate(() => lab.room.close());
    // Simulate returning to the menu after Leave. An abrupt close
    // below destroys the entire tab without giving it any grace.
    await p.waitForTimeout(Math.min(400, delay / 2 + jitter + 80));
  }
  await p.close();
}
async function rematch(host) {
  assert.equal(visible, count);
  const old = await pause(host, count);
  const epoch = await host.evaluate(() => lab.room.regions.epoch);
  const newcomer = await join();
  await newcomer.waitForFunction(
    () =>
      lab.view === "waiting" &&
      lab.room.regions.paused &&
      lab.game?.w.players.some((p) => p.id === lab.room.id),
  );
  await host.waitForFunction(
    (n) => lab.room.regions.runtime?.totals?.count === n && lab.room.regions.late.size === 0,
    count + 1,
  );
  await all((p) => p.waitForFunction(() => lab.room.regions.runtime?.settled));
  const ready = await inspect(host, count + 1);
  assert.equal(ready.tick, old.tick);
  assert.ok(ready.peak === count + 1 && ready.spawning > old.spawning);
  console.log("PASS paused join changed the wave budget while the clock stayed stopped");
  // Finish the longer synthetic wave early by downing everyone together.
  // Normal reports, replication, game-over UI and replay still have to run.
  await all((p) =>
    p.evaluate(() => {
      const rt = lab.room.regions.runtime;
      if (rt?.audit) return rt.audit({ health: 0 });
      const s = rt?.sector;
      if (s) for (const p of s.w.players) p.health = 0;
    }),
  );
  await resume(host);
  await all((p) => p.waitForFunction(() => lab.view === "over" && !lab.room.regions.working));
  const scores = await all((p) => p.evaluate(() => [lab.game.w.tick, lab.game.w.kills, lab.game.w.wave]));
  assert.ok(scores.every((s) => s.every((x, i) => x === scores[0][i])));
  const last = await join();
  await last.waitForFunction(() => lab.view === "over");
  await host.click("[data-act=restart]");
  await all((p) =>
    p.waitForFunction(
      ([n, epoch]) => {
        const r = lab.room.regions;
        return (
          lab.view === "game" &&
          r.epoch > epoch &&
          r.running &&
          r.runtime?.stats.frames > 8 &&
          r.runtime.totals?.count === n &&
          lab.game.w.wave === 0 &&
          !lab.game.w.over &&
          lab.game.w.kills === 0
        );
      },
      [count + 2, epoch],
    ),
  );
  await host.click("#skip");
  await all((p) =>
    p.waitForFunction(() => lab.game.w.wave === 1 && lab.room.regions.runtime?.stats.steps >= 0),
  );
  const restarted = await pause(host, count + 2);
  assert.equal(restarted.peak, count + 2);
  assert.equal((await log(host)).stats.folds, 0);
  console.log("PASS one final result, a guest after defeat and a clean rematch");
}
async function runChanges(host) {
  const snap = await pause(host, count);
  await resume(host);
  const epoch = await host.evaluate(() => lab.room.regions.epoch);
  const late = await join();
  await late.waitForFunction(
    () =>
      lab.room.regions.running &&
      lab.game?.w.players.find((p) => p.id === lab.room.id) &&
      lab.view === "game",
  );
  await host.waitForFunction((n) => lab.room.regions.runtime?.totals?.count === n, count + 1);
  assert.equal(await host.evaluate(() => lab.room.regions.epoch), epoch);
  const now = (await log(host)).score;
  assert.ok(now.wave > snap.wave || now.left + now.kills > snap.kills + snap.spawning + snap.zombies.length);
  console.log("PASS mid-wave admission increased the quota without changing ownership");
  const beforeExit = await pause(host, count + 1);
  await resume(host);
  await remove(await late.evaluate(() => lab.room.id));
  await host.waitForFunction((n) => lab.room.regions.runtime?.totals?.count === n, count);
  assert.equal((await log(host)).score.peak, count + 1);
  console.log("PASS mid-wave departure kept peak player count");
  const two = process.argv.includes("--two-exits");
  const during = process.argv.includes("--join-during");
  if (during) assert.ok(process.argv.includes("--late-index") && !process.argv.includes("--owner-exit"));
  const survivors = count - (two ? 2 : 1) + Number(during);
  let failedAt;
  if (process.argv.includes("--owner-exit")) {
    assert.ok(!two, "--two-exits removes two area workers");
    let favorite;
    if (process.argv.includes("--promote")) {
      const owners = await host.evaluate(() =>
        lab.room.regions.directory.layout.workers.slice(0, lab.room.regions.directory.layout.regions.length),
      );
      favorite = owners.find((id) => pages.has(id));
      assert.ok(favorite, "Include a rendered area owner for the room election");
      await all((p) =>
        p.evaluate((id) => (lab.room.cb.rank = () => (lab.room.id === id ? 12 : 1)), favorite),
      );
      console.log("Prioritized area owner", favorite);
    }
    const term = await host.evaluate(() => lab.room.term);
    failedAt = performance.now();
    await remove(await host.evaluate(() => lab.room.id), process.argv.includes("--abrupt"));
    await all((p) =>
      p.waitForFunction(
        (t) => lab.room?.term === t + 1 && lab.room?.regions.running && lab.view === "game",
        term,
        { timeout: 42000 },
      ),
    );
    for (const p of pages.values()) if (await p.evaluate(() => lab.room.host)) host = p;
    if (favorite) assert.equal(await host.evaluate(() => lab.room.id), favorite);
    if (relay) await relay.inspect(pages.get(2), 2);
    console.log("PASS recovered after room owner exit");
  } else {
    const area = process.argv.includes("--worker-exit") ? 1 : 0;
    const [primary, ...backups] = await host.evaluate((a) => {
      const d = lab.room.regions.directory;
      return [a, ...d.backups(a)].map((i) => d.layout.workers[i]);
    }, area);
    // Losing the writer and its first backup at the same time is more
    // demanding than two unrelated exits. No pause between departures.
    const leaving = two ? [primary, backups.shift()] : [primary];
    if (process.argv.includes("--late-index")) {
      // Withhold enough reports to leave just one possible witness.
      for (const id of backups.slice(0, Math.max(1, backups.length - 1))) {
        const backup = pages.get(id);
        assert.ok(backup, "Include the delayed standbys as rendered browsers");
        await backup.evaluate(() => {
          const s = lab.room.regions,
            send = s.post.bind(s);
          let held = false;
          s.post = (to, msg) => {
            if (msg.op === "index" && !held) {
              held = true;
              return;
            }
            send(to, msg);
          };
        });
      }
    }
    const returning = process.argv.includes("--returning");
    if (returning) {
      // Keep one viewer's room connection down over the whole handoff.
      // Its independent, old game channel will stop at the frozen epoch.
      await host.evaluate(() => {
        const r = lab.room;
        const id = [...r.peers.keys()].find(
          (id) =>
            r.peers.get(id).online &&
            !r.regions.directory.layout.workers.includes(id) &&
            !r.branches.hasChildren(id),
        );
        if (!id) throw Error("Need one direct viewer without children");
        // Keep ordinary room pings live so the signaling service
        // cannot repair this controlled outage before the handoff.
        const broadcast = r.setupBroadcast.bind(r),
          reconnecting = r.reconnecting.bind(r);
        r.reconnecting = (who) => who === id || reconnecting(who);
        r.setupBroadcast = (data) => {
          const link = r.peers.get(id);
          link.online = false;
          try {
            return broadcast(data);
          } finally {
            link.online = true;
          }
        };
        window.backSeat = id;
        window.allowBack = () => {
          r.setupBroadcast = broadcast;
          r.reconnecting = reconnecting;
        };
      });
    }
    failedAt = performance.now();
    await Promise.all(
      leaving.map(async (id) => {
        if (pages.has(id)) return remove(id, process.argv.includes("--abrupt"));
        const results = await Promise.all(
          groups.map((run) => run(process.argv.includes("--abrupt") ? "abrupt" : "exit", id)),
        );
        assert.ok(results.some(Boolean));
      }),
    );
    let newcomer;
    if (during) {
      await host.waitForFunction(() => lab.room.regions.phase === "freeze");
      newcomer = join();
    }
    // A disconnected fighter keeps their inventory for a while.
    // Time progress on the new clock separately from releasing the seat.
    await host.waitForFunction(
      ([epoch, ids]) =>
        lab.view === "fail" ||
        (lab.room?.regions.running &&
          lab.room.regions.epoch > epoch &&
          ids.every((id) => !lab.room.regions.directory.layout.workers.includes(id)) &&
          lab.room.regions.runtime.stats.frames >= 2),
      [epoch, leaving],
    );
    experiment.resumedMs = Math.round(performance.now() - failedAt);
    console.log("New area clocks and views after", experiment.resumedMs, "ms");
    if (newcomer) {
      const p = await newcomer;
      await p.waitForFunction(
        () =>
          lab.view === "game" &&
          lab.room.regions.running &&
          lab.room.regions.runtime.view.position?.id === lab.room.id,
      );
      const event = await log(host);
      assert.equal(event.stats.heldJoins, 1);
      assert.equal(event.version, epoch + 1, "a fresh join should not cancel a recovery");
      console.log("PASS a new arrival during recovery joined the replacement map once");
    }
    if (returning) {
      const epoch = await host.evaluate(() => {
        const r = lab.room,
          id = window.backSeat;
        if (!r.regions.directory.layout.away?.includes(id)) throw Error("Missing away player");
        window.allowBack();
        r.regions.reconnect(id);
        return r.regions.epoch;
      });
      await host.waitForFunction(
        () => lab.room.regions.stats.reattached > 0 && !lab.room.regions.late.has(window.backSeat),
      );
      assert.equal(
        await host.evaluate(() => lab.room.regions.epoch),
        epoch,
        "the returning viewer restarted the map",
      );
      console.log("PASS a viewer who missed the replacement plan returned on the same clocks");
    }
    await host.waitForFunction(
      (n) =>
        lab.view === "fail" ||
        (lab.room?.regions.runtime?.totals?.count === n && lab.room.regions.runtime.stats.frames > 15),
      survivors,
    );
    assert.notEqual(
      await host.evaluate(() => lab.view),
      "fail",
      "insufficient copies after losing " + leaving,
    );
    console.log("PASS recovered after losing", leaving, "from area", area, await log(host));
  }
  experiment.recoveryMs = Math.round(performance.now() - failedAt);
  const stats = (await log(host)).stats;
  console.log("Recovery", experiment.recoveryMs, "ms until replacement and roster ready", stats);
  assert.equal(stats.folds, 0, "replacing available workers should not assemble the arena on the room owner");
  assert.ok(stats.replacements > 0);
  if (process.argv.includes("--late-index")) {
    assert.equal(stats.indexRetries, 1);
    console.log("PASS a missing journal report was requested again before choosing copies");
  }
  experiment.recovery = stats;
  const reused =
    (await all((p) => p.evaluate(() => lab.room.regions.links.stats.reused))).reduce((a, b) => a + b, 0) +
    (await guestSummaries()).reduce((n, s) => n + s.reused, 0);
  console.log("Reused", reused, "connection endpoints across all reassignments");
  assert.ok(reused > 0);
  const after = await pause(host, survivors);
  const left = beforeExit.players.filter((p) => !after.players.some((current) => current.id === p.id));
  const scores = await all((p) => p.evaluate(() => lab.room.departures.snapshot().map(({ row }) => row)));
  for (const rows of scores) {
    assert.equal(rows.length, left.length);
    for (const p of left) {
      const row = rows.find(([id]) => id === p.id);
      assert.ok(row && row[1] >= p.kills && row[2] >= p.built && row[3] >= p.looted);
    }
  }
  if (wasm) {
    const replacements = await host.evaluate(() => {
      const plan = lab.room.regions.runtime.d.layout;
      return plan.workers.slice(0, plan.regions.length).map((id) => ({ id }));
    });
    experiment.wasm.recoveredOwners = (await wasm.verify(replacements)).owners;
  }
  assert.ok(after.kills >= snap.kills);
  assert.equal(after.peak, count + 1);
  await resume(host);
}
try {
  if (useRelay) relay = await (await import("./turn/index.mjs")).loopbackRelay();
  else server = await serve({ port: 0, test: true, host: "127.0.0.1" });
  url = relay?.url ?? "http://127.0.0.1:" + server.address().port + "/";
  for (let i = 0; i < processes; i++)
    browsers.push(
      process.env.BROWSER === "webkit"
        ? await webkit.launch({ executablePath: process.env.WEBKIT_PATH })
        : await chromium.launch(useRelay ? { args: ["--allow-loopback-in-peer-connection"] } : {}),
    );
  experiment.version = browsers[0].version();
  const host = await startRoom();
  if (trial) {
    const { measureModel } = await import("./model-run.mjs");
    experiment.trial = await measureModel({
      model: trial,
      seconds,
      warm: +opt("warm", 240),
      count,
      host,
      browsers,
      pages: [...pages.values()],
      peers: trialPeers,
    });
    if (!legacy) await pause(host, count);
  } else await scenario(host);
  assert.deepEqual(errors, []);
  if (opt("out")) await writeFile(opt("out"), JSON.stringify(experiment, null, 2) + "\n");
} catch (e) {
  console.error("page errors", errors.slice(0, 4));
  const others = await guestSummaries().catch(() => []);
  console.error(
    "Group errors",
    JSON.stringify(
      others
        .filter((p) => p.faults || p.failure)
        .map((p) => [p.id, p.stage, p.failure, p.lastFault, p.faults]),
    ),
  );
  const states = await all(log);
  console.error("BROWSER", JSON.stringify(states));
  throw e;
} finally {
  for (const g of generators) g.close();
  await Promise.all(browsers.map((b) => b.close()));
  server?.close();
  await relay?.close();
}
async function scenario(host) {
  await measure(host, seconds);
  if (relay) experiment.relay = await relay.inspect(pages.get(2), 1, singleArea);
  const guest = await guestSummaries();
  if (guest.length) {
    console.log(
      "Grouped peers",
      guest.length,
      "unexpected",
      guest.filter((p) => !p.registered || p.failure || p.stage !== "run" || !p.frames).slice(0, 5),
    );
    assert.ok(guest.every((p) => p.registered && !p.failure && p.stage === "run" && p.frames > 0));
  }
  if (collapse) {
    const before = await pause(host, count);
    assert.equal(before.peak, count);
    const workers = await host.evaluate(() => lab.room.regions.directory.layout.workers);
    const leaves = [...pages.keys()].filter((id) => id !== 1 && !workers.includes(id)).slice(0, 5);
    assert.equal(leaves.length, 5);
    for (const id of leaves.slice(0, 4)) await remove(id);
    await host.waitForFunction(() => lab.room.regions.runtime?.totals.count === 17);
    assert.ok(await host.evaluate(() => lab.room.regions.running && lab.room.regions.stats.folds === 0));
    await remove(leaves[4]);
    await host.waitForFunction(
      () =>
        lab.room.regions.running &&
        lab.room.regions.runtime?.worker === 0 &&
        lab.view === "pause" &&
        lab.room.regions.runtime.totals?.count === 16 &&
        lab.game.viewOnly,
    );
    await all((p) => p.waitForFunction(() => lab.room.regions.runtime?.settled));
    await Promise.all(groups.map((run) => run("settled")));
    const restored = await inspect(host, 16);
    for (const key of ["kills", "peak", "wave"]) assert.equal(restored[key], before[key]);
    const hostSupply = (world) => {
      const { barricades, fortified, spikes, blastWalls } = world.players.find((p) => p.id === 1);
      return [barricades, fortified, spikes, blastWalls];
    };
    assert.deepEqual(hostSupply(restored), hostSupply(before));
    assert.equal(await host.evaluate(() => lab.room.regions.stats.folds), 1);
    await resume(host);
    await host.waitForFunction(() => lab.room.regions.runtime?.stats.steps > 95);
    await pause(host, 16);
    console.log(
      "PASS 21 to 17 retained areas, 16 returned to the owner with wave, kills, defenses and peak intact",
    );
    return;
  }
  if (opt("surge")) {
    let goal = Number(opt("surge"));
    assert.ok(goal > count && goal <= MAX_PLAYERS);
    const before = await pause(host, count);
    await resume(host);
    if (process.argv.includes("--interrupt"))
      await host.evaluate(() => {
        // Hold the final warm acknowledgement once, so a player leaves
        // between the live proposal and the pause on every test run.
        const r = lab.room.regions,
          ready = r.readyFrom.bind(r);
        r.readyFrom = (...args) => {
          const waiting = r.draining?.waiting;
          if (!r.stats.deferred && waiting?.size === 1 && waiting.has(args[0])) {
            window.holdSplit = r.draining.id;
            return;
          }
          ready(...args);
        };
      });
    await bots(host, goal - count, count);
    if (process.argv.includes("--interrupt")) {
      await host.waitForFunction(
        () => !!window.holdSplit && window.holdSplit === lab.room.regions.draining?.id,
      );
      const [workers, helpers] = await host.evaluate(() => {
        const room = lab.room,
          s = room.regions;
        return [
          [...s.directory.layout.workers, ...s.draining.draft.layout.workers],
          [...room.branches.parent.values()],
        ];
      });
      const spare = [...pages.keys()].filter((id) => id !== 1 && !workers.includes(id));
      const leaving = spare.find((id) => helpers.includes(id)) ?? spare[0];
      console.log(
        "Interrupting a viewer",
        leaving,
        "carrying",
        helpers.filter((h) => h === leaving).length,
        "room links",
      );
      await remove(leaving);
      await host.waitForFunction(() => lab.room.regions.stats.deferred === 1);
      console.log("PASS a departure canceled the proposed split while the old map stayed active");
      goal--;
    }
    await host.waitForFunction(
      ([n, k]) => {
        const s = lab.room?.regions;
        return (
          s?.running &&
          s.runtime?.totals?.count === n &&
          s.directory.layout.regions.length === k &&
          s.runtime.stats.frames > 20
        );
      },
      [goal, targetRegions(goal)],
      { timeout: 50000 },
    );
    const result = await pause(host, goal),
      stats = (await log(host)).stats;
    assert.ok(result.kills >= before.kills);
    assert.equal(result.peak, Number(opt("surge")));
    assert.equal(stats.folds, 0);
    assert.equal(stats.repairs, 0);
    assert.equal(stats.transfers, targetRegions(goal) - targetRegions(count));
    assert.ok(stats.resizes <= Math.ceil(Math.log2(targetRegions(goal) / targetRegions(count))));
    experiment.growth = stats;
    console.log("PASS concurrent joins, parallel area growth", stats);
  } else if (process.argv.includes("--rematch")) await rematch(host);
  else if (process.argv.includes("--resize")) {
    assert.equal(count, 16);
    const before = await pause(host, count);
    await resume(host);
    const epoch = await host.evaluate(() => lab.room.regions.epoch);
    const extra = await join();
    await extra.waitForFunction(() => lab.room.regions.running && lab.view === "game");
    await host.waitForFunction(
      (epoch) =>
        lab.room.regions.epoch > epoch &&
        lab.room.regions.running &&
        lab.room.regions.directory.layout.regions.length === 3 &&
        lab.room.regions.runtime.stats.frames > 20,
      epoch,
    );
    const next = await pause(host, 17);
    assert.ok(next.kills >= before.kills);
    assert.ok(next.peak >= 17);
    const scaleUp = (await log(host)).stats;
    assert.equal(scaleUp.resizes, 1);
    assert.equal(scaleUp.folds, 0);
    console.log("PASS grew from two to three areas with 17 players", scaleUp);
    await resume(host);
    const workers = await host.evaluate(() => lab.room.regions.directory.layout.workers);
    for (const id of [...pages.keys()]
      .reverse()
      .filter((id) => id !== 1 && !workers.includes(id))
      .slice(0, 4))
      await remove(id);
    await host.waitForFunction(
      () =>
        lab.room.regions.running &&
        lab.room.regions.runtime?.totals?.count === 13 &&
        lab.room.regions.directory.layout.regions.length === 2 &&
        lab.room.regions.runtime.stats.frames > 15,
      undefined,
      { timeout: 40000 },
    );
    const back = await pause(host, 13);
    assert.ok(back.kills >= next.kills);
    if (back.wave === next.wave) assert.equal(back.peak, 17);
    const scaleDown = (await log(host)).stats;
    assert.equal(scaleDown.resizes, 2);
    assert.equal(scaleDown.transfers, 2);
    assert.equal(scaleDown.folds, 0);
    console.log("PASS shrank to two areas with 13 players", scaleDown);
  } else if (process.argv.includes("--backpressure")) {
    // Emulate an outgoing WebRTC queue that cannot drain. Other real
    // links keep moving and both tests of owner health must stay green.
    const { workers, seats, epoch } = await host.evaluate(() => ({
      ...lab.room.regions.directory.layout,
      epoch: lab.room.regions.epoch,
    }));
    const [guest, via] = seats.find(
      ([id, via]) => id !== 1 && !workers.includes(id) && pages.has(id) && pages.has(workers[via]),
    );
    const p = pages.get(guest),
      service = pages.get(workers[via]);
    const read = () => p.evaluate(() => [lab.game.w.tick, lab.room.regions.runtime.stats.frames]);
    const before = await service.evaluate((id) => {
      const s = lab.room.regions,
        link = s.links.peers.get(id);
      Object.defineProperty(link.channel, "bufferedAmount", { configurable: true, get: () => 75000 });
      return s.runtime.stats.steps;
    }, guest);
    await p.waitForTimeout(300);
    const stopped = await read();
    await p.waitForTimeout(5700);
    assert.deepEqual(await read(), stopped, "the congested link must not build up camera deltas");
    const advanced = await service.evaluate(
      ([id, start]) => {
        const s = lab.room.regions,
          link = s.links.peers.get(id);
        delete link.channel.bufferedAmount;
        return s.runtime.stats.steps - start;
      },
      [guest, before],
    );
    assert.ok(advanced > 140);
    await p.waitForFunction(
      ([tick, frames]) => lab.game.w.tick > tick + 145 && lab.room.regions.runtime.stats.frames > frames + 6,
      stopped,
      { timeout: 2400 },
    );
    const event = await log(host);
    assert.equal(event.version, epoch);
    assert.equal(event.stats.repairs, 0);
    assert.equal(event.stats.relinked, 0);
    console.log("PASS a full outgoing camera queue recovered without stalling peers or changing the layout", {
      guest,
      advanced,
    });
    await pause(host, count);
  } else if (process.argv.includes("--view-loss")) {
    const { workers, epoch } = await host.evaluate(() => ({
      workers: lab.room.regions.directory.layout.workers,
      epoch: lab.room.regions.epoch,
    }));
    const guest = [...pages.keys()].find((id) => id !== 1 && !workers.includes(id));
    const helper = pages.get(workers[0]);
    assert.ok(guest && helper);
    for (const [index, id] of [guest, 1, guest, guest, 1].entries()) {
      if (index === 2) await pause(host, count);
      const p = pages.get(id);
      const before = await helper.evaluate(() => lab.room.regions.runtime.stats.steps);
      const t = Date.now();
      if (index >= 3) {
        // A truncated picture on an otherwise healthy channel must
        // discard only that player's camera baseline.
        await p.evaluate(() => {
          const l = lab.room.regions.links;
          l.hooks.input([...l.peers.keys()][0], new Uint8Array([3, 5]));
        });
      } else await p.evaluate(() => [...lab.room.regions.links.peers.values()][0].channel.close());
      await host.waitForFunction((n) => lab.room.regions.stats.relinked === n, index + 1, { timeout: 10000 });
      const duration = Date.now() - t;
      const after = await helper.evaluate(() => lab.room.regions.runtime.stats.steps);
      if (index === 2) {
        assert.equal(before, after);
        await resume(host);
      } else assert.ok(after > before + 5);
      await p.waitForFunction(() => lab.room.regions.runtime?.view.position?.id === lab.room.id);
      const event = await log(host);
      if (relay && id === 2) await relay.inspect(p);
      assert.equal(event.version, epoch);
      assert.equal(event.stats.repairs, 0);
      console.log("PASS independent viewer reconnection", {
        id,
        duration,
        steps: after - before,
        lost: index >= 3 ? "picture" : "link",
      });
    }
    await pause(host, count);
  } else if (process.argv.includes("--flaky")) {
    // A data channel can work for setup and then fail when real traffic
    // starts. Report both ends of each break, retry once, then route only
    // that pair through another already connected neighbor.
    const [a, b] = await host.evaluate(() => lab.room.regions.directory.layout.workers);
    const worker = pages.get(a);
    assert.ok(worker && pages.has(b));
    for (let i = 0; i < 2; i++) {
      const before = await log(host);
      await worker.evaluate((id) => lab.room.regions.links.peers.get(id).channel.close(), b);
      await host.waitForFunction((prev) => {
        const s = lab.room?.regions;
        return s?.epoch > prev && s.running && s.runtime.stats.frames > 12 && lab.view === "game";
      }, before.version);
      const after = await log(host);
      assert.equal(after.stats.repairs, i + 1);
      assert.equal(after.stats.detours, i);
      assert.equal(after.stats.folds, 0);
      assert.deepEqual(after.workerIds, before.workerIds);
    }
    const relay = await worker.evaluate((id) => lab.room.regions.links.through.get(id), b);
    assert.ok(relay && relay !== a && relay !== b);
    assert.ok(await pages.get(relay).evaluate(() => lab.room.regions.links.stats.bridged > 0));
    await measure(host, 3);
    await pause(host, count);
    console.log("PASS consecutive failures of one owner link recovered via a third player");
    await host.evaluate(() => lab.room.failure("network"));
    assert.deepEqual(await host.evaluate(() => [lab.view, !!lab.game]), ["fail", false]);
    console.log("PASS a disconnected room owner cannot continue a partial view as a solo game");
  } else if (process.argv.includes("--worker-crash")) {
    assert.ok(!inline && !singleArea && !native);
    const before = await pause(host, count);
    const { epoch, layout, stats } = await host.evaluate(() => {
      const r = lab.room.regions;
      return {
        epoch: r.epoch,
        layout: r.directory.layout,
        stats: r.stats,
      };
    });
    const id = layout.workers.slice(0, layout.regions.length).find((id) => pages.has(id));
    const tab = pages.get(id);
    assert.ok(tab && tab !== host, "This test needs a rendered area owner");
    await resume(host);
    await tab.waitForFunction(() => !lab.room.regions.paused);
    // Keep every player and connection. Only this area's clock is lost.
    const started = performance.now();
    await tab.evaluate(() => {
      const thread = lab.room.regions.runtime.thread;
      thread.terminate();
      thread.dispatchEvent(new ErrorEvent("error", { cancelable: true }));
    });
    await all((p) =>
      p.waitForFunction(
        ({ epoch, count }) => {
          const r = lab.room?.regions;
          return (
            r?.epoch > epoch &&
            r.running &&
            r.runtime?.totals?.count === count &&
            r.runtime.stats.frames > 0 &&
            lab.view === "game"
          );
        },
        { epoch, count },
      ),
    );
    const resumedMs = Math.round(performance.now() - started);
    await all((p) => p.waitForFunction(() => lab.room.regions.runtime?.stats.frames >= 15));
    assert.ok(await tab.evaluate(() => !lab.room.regions.runtime.thread));
    const after = await pause(host, count);
    const repaired = await host.evaluate(() => {
      const r = lab.room.regions;
      return { layout: r.directory.layout, stats: r.stats };
    });
    assert.deepEqual(repaired.layout.regions, layout.regions);
    assert.ok(!repaired.layout.workers.includes(id));
    assert.equal(repaired.stats.folds, stats.folds);
    assert.equal(repaired.stats.transfers, stats.transfers + 1);
    assert.equal(repaired.stats.replacements, stats.replacements + 1);
    const area = layout.workers.indexOf(id);
    experiment.workerRecovery = {
      area,
      from: id,
      to: repaired.layout.workers[area],
      resumedMs,
      transfers: repaired.stats.transfers - stats.transfers,
      folds: repaired.stats.folds - stats.folds,
      changedOwners: layout.workers
        .slice(0, layout.regions.length)
        .filter((id, i) => repaired.layout.workers[i] !== id).length,
    };
    assert.equal(experiment.workerRecovery.changedOwners, 1);
    assert.equal(after.peak, before.peak);
    assert.ok(after.kills >= before.kills && after.tick > before.tick);
    assert.equal(after.players.length, count);
    console.log("PASS one direct replacement, all players and backups agree", experiment.workerRecovery);
  } else if (process.argv.includes("--slow")) {
    const id = await host.evaluate(() => lab.room.regions.directory.layout.workers[2]);
    assert.ok(pages.has(id));
    const epoch = await host.evaluate(() => lab.room.regions.epoch);
    await pages.get(id).evaluate((tag) => {
      const r = lab.room.regions.runtime;
      const send = r.port.send;
      r.port.send = (peer, data, fast) => {
        if (data[0] !== tag) send(peer, data, fast);
      };
    }, traffic.indexOf("saved"));
    await host.waitForFunction(
      ([epoch, id]) => {
        const s = lab.room?.regions;
        return (
          s?.running &&
          s.epoch > epoch &&
          !s.directory.layout.workers.includes(id) &&
          s.runtime.stats.frames > 15
        );
      },
      [epoch, id],
    );
    assert.equal((await log(host)).stats.reason, "slow backup");
    await pause(host, count);
    assert.equal((await log(host)).stats.folds, 0);
    console.log("PASS slow backup replaced, still playing as a regular guest");
  } else if (!defaults && !process.argv.includes("--steady")) await runChanges(host);
  else await pause(host, count);
}
