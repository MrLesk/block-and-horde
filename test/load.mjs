// Each visible player runs the actual page. All rooms and peers are created by this run.
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { build } from "esbuild";
import { nativeWorker } from "./native/client.mjs";
import { chromium } from "playwright";
import { serve } from "../scripts/serve.mjs";
import { driveCommand, startingWorld, trackInputs } from "./workload.ts";
import { instrument } from "./rtc.mjs";
import { bundle } from "../scripts/build.mjs";

const option = (name, value) =>
  process.argv.find((s) => s.startsWith("--" + name + "="))?.split("=")[1] ?? value;
const players = Number(option("players", 10)),
  seconds = Number(option("seconds", 15));
const rtt = Number(option("rtt", 0)),
  jitter = Number(option("jitter", 0)),
  stall = Number(option("stall", 0));
const render = Number(option("render", Math.min(10, players))),
  group = Number(option("group", 14));
assert.ok(render > 0 && render <= players && group > 0);
const handoff = process.argv.includes("--handoff");
const split = process.argv.includes("--split");
const layout = split ? "split" : process.argv.includes("--bridge") ? "bridge" : "crowd";
const baseline = process.argv.includes("--baseline");
const sharding = process.argv.includes("--shards");
assert.ok(!(sharding && baseline), "Choose either --shards or --baseline");
const seed = Number(option("seed", 24819));
const fixed = process.argv.includes("--fixed") || split;
const warmup = Number(option("warmup", 0));
const steps = Math.round((seconds + warmup) * 30);
assert.ok(Number.isInteger(warmup) && warmup >= 0 && warmup <= 60);
assert.ok(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff);
assert.ok(!handoff || render >= 2, "Need at least one browser survivor");
const transportOnly = process.argv.includes("--transport-only");
const liveExit = process.argv.includes("--live-exit");
assert.ok(
  !liveExit || (handoff && render >= 3 && !transportOnly),
  "Live exits require a handoff and three rendered players with full simulations",
);
const native = Number(option("native", 0));
const direct = Number(option("direct", 100));
const remote = option("site"),
  relay = process.argv.includes("--relay");
const out = option("out"),
  audio = process.argv.includes("--audio");
assert.ok(Number.isInteger(players) && players > 1 && players <= 1100 && seconds >= 3 && seconds <= 600);
assert.ok(!relay || remote, "Use --site with a Cloudflare Worker for TURN fallback");
assert.ok(Number.isInteger(native) && native >= 0 && native <= 16);
assert.ok(
  !native || (!remote && !rtt && !jitter && !stall),
  "Native load peers are for local unshaped tests",
);
const server = remote ? null : await serve({ port: 0, test: "previous" });
const url = remote ?? "http://127.0.0.1:" + server.address().port + "/";
const network = remote && new URL(remote).protocol === "https:";
const html = remote && (await bundle({ test: "previous", hosted: true }));
const engines = Number(option("engines", 1));
assert.ok(Number.isInteger(engines) && engines >= 1 && engines <= 24);
const browsers = await Promise.all(
  Array.from({ length: engines }, () =>
    chromium.launch({
      args: [
        "--disable-background-timer-throttling",
        "--disable-renderer-backgrounding",
        "--disable-backgrounding-occluded-windows",
      ],
    }),
  ),
);
let engine = 0;
const nextBrowser = () => browsers[engine++ % browsers.length];
const errors = [];
const start = performance.now();

function drive({ layout, stop, warm }) {
  const { game, room, arena, controls } = lab;
  const { id } = room;
  const s = (window.stats = {
    id,
    deltas: [],
    inputs: window.trackInputs(),
    localDraws: [],
    inactive: 0,
    frameTimes: [],
    steps: [],
    gaps: [],
    syncs: 0,
    snapshots: 0,
    checkpoints: 0,
    gap: 0,
    distance: {},
    shots: {},
    started: performance.now(),
    initial: game.w.tick,
    initialBytes: { ...bytes },
    maxZombies: 0,
  });
  let lastFrame, lastStep;
  const submit = room.submit;
  const pendingDraws = [];
  room.submit = function (area, cmd) {
    if (lab.game.w.tick >= warm) {
      const now = performance.now();
      s.inputs.submit(cmd.sample, now);
      // Reconciliation clears prediction for a downed player. Do not
      // report the wait until revival as the latency of a movement.
      if (lab.prediction.player?.health) pendingDraws.push(now);
      else s.inactive++;
    }
    return submit.call(this, area, cmd);
  };
  if (room.host && stop) {
    const broadcast = room.broadcast;
    room.broadcast = function (msg, except) {
      broadcast.call(this, msg, except);
      if (msg.type === "step" && msg.seq === stop) {
        this.broadcast = broadcast;
        document.getElementById("pause").click();
      }
    };
  }
  const packet = room.cb.packet;
  room.cb.packet = (who, msg) => {
    if (msg.type === "step") s.inputs.acknowledge(msg.ack, performance.now());
    if (msg.type === "sync") s.syncs++;
    if (msg.type === "state") {
      if (msg.checkpoint) {
        s.checkpoints++;
        s.gap = msg.checkpoint.tick - lab.game.w.tick;
      } else s.snapshots++;
    }
    packet(who, msg);
  };
  const proto = Object.getPrototypeOf(game),
    step = proto.step;
  proto.step = function (...args) {
    const now = performance.now();
    if (stop && this.w.tick === warm) {
      s.started = now;
      s.atFirstStep = true;
      s.initial = warm;
      s.initialBytes = { ...bytes };
      s.steps.length = s.deltas.length = s.gaps.length = s.frameTimes.length = 0;
      lastFrame = lastStep = undefined;
    }
    const before = room.host && this.w.players.map((p) => [p.x, p.y]);
    const t = performance.now();
    step.apply(this, args);
    if (s.history) s.history.push([this.w.tick, lab.checksum]);
    s.steps.push(performance.now() - t);
    if (lastStep) s.gaps.push(now - lastStep);
    lastStep = now;
    s.lastStep = now;
    s.maxZombies = Math.max(s.maxZombies, this.w.zombies.length);
    if (room.host) {
      for (const [i, p] of this.w.players.entries()) {
        const [x, y] = before[i];
        s.distance[p.id] = (s.distance[p.id] || 0) + Math.abs(p.x - x) + Math.abs(p.y - y);
      }
      for (const e of this.events)
        if (e.type === "fire" && !e.pellet) s.shots[e.who] = (s.shots[e.who] || 0) + 1;
    }
  };
  const draw = arena.draw;
  arena.draw = function (...args) {
    const now = performance.now();
    if (lab.view !== "game") return draw.apply(this, args);
    if (lastFrame) s.deltas.push(now - lastFrame);
    lastFrame = now;
    draw.apply(this, args);
    const end = performance.now();
    s.frameTimes.push(end - now);
    // Measure the first completed draw with the local predicted player.
    // This is distinct from receiving the authoritative step and does
    // not measure the delay between rendering and a physical display.
    if (pendingDraws.length) {
      if (args.at(-2)?.health) for (const then of pendingDraws) s.localDraws.push(end - then);
      pendingDraws.length = 0;
    }
  };
  controls.read = () => window.driveCommand(lab.game.w.tick, id, layout);
}

async function routes() {
  const links = [...lab.room.peers.values()];
  return Promise.all(
    links.map(async ({ pc }) => {
      const report = await pc.getStats();
      const rows = [...report.values()];
      const transport = rows.find((s) => s.type === "transport" && s.selectedCandidatePairId);
      const pair =
        report.get(transport?.selectedCandidatePairId) ??
        rows.find((s) => s.type === "candidate-pair" && s.nominated && s.state === "succeeded");
      const selected = pc.sctp?.transport?.iceTransport?.getSelectedCandidatePair?.();
      const local = report.get(pair?.localCandidateId),
        remote = report.get(pair?.remoteCandidateId);
      return {
        local: selected?.local?.type ?? local?.candidateType,
        remote: selected?.remote?.type ?? remote?.candidateType,
        transport: local?.relayProtocol,
        rtt: Math.round((pair?.currentRoundTripTime ?? 0) * 1000),
        sent: pair?.bytesSent,
        received: pair?.bytesReceived,
      };
    }),
  );
}

function result() {
  const s = stats,
    elapsed = ((s.lastStep || performance.now()) - s.started) / 1000,
    game = lab.game;
  const pct = (samples, n = 0.95) =>
    Math.round((samples.sort((a, b) => a - b)[Math.ceil(samples.length * n) - 1] || 0) * 100) / 100;
  const round = (x) => Math.round(x * 10) / 10;
  return {
    id: s.id,
    tick: game?.w.tick,
    hash: lab.checksum,
    players: game?.w.players.length,
    kills: game?.w.kills,
    tps: round((game?.w.tick - s.initial - Number(!!s.atFirstStep)) / elapsed),
    fps: round(s.deltas.length / elapsed),
    frameP95: pct(s.deltas),
    frameP99: pct(s.deltas, 0.99),
    drawP95: pct(s.frameTimes),
    localDrawP95: pct(s.localDraws),
    localDraws: s.localDraws.length,
    inactive: s.inactive,
    stalls: s.deltas.filter((d) => d > 50).length,
    stepP95: pct(s.steps),
    ...s.inputs.read(),
    gameBytes: bytes.direct - s.initialBytes.direct,
    observationBytes: bytes.observation - s.initialBytes.observation,
    stepGapP95: pct(s.gaps),
    stepGapP99: pct(s.gaps, 0.99),
    maxZombies: s.maxZombies,
    syncs: s.syncs,
    snapshots: s.snapshots,
    checkpoints: s.checkpoints,
    kBps: round(
      (bytes.direct + bytes.socket - s.initialBytes.direct - s.initialBytes.socket) / elapsed / 1000,
    ),
    maxQueue: bytes.maxQueue,
    loadReportBytes: lab.room.placement.sentBytes,
    areaStats: lab.room.placement.routes.totals,
    bytes,
    paths: [...(lab.room?.paths.values() ?? [])].reduce((o, p) => ((o[p] = (o[p] || 0) + 1), o), {}),
    moved: Object.values(s.distance).filter((d) => d > 0).length,
    fired: Object.keys(s.shots).length,
    minShots: Math.min(...Object.values(s.shots)),
  };
}

async function newPlayer(code) {
  const page = await nextBrowser().newPage({ viewport: { width: 960, height: 600 } });
  page.setDefaultTimeout(45000);
  page.on("pageerror", (e) => {
    errors.push(e.message);
    if (errors.length < 4) console.error(e);
  });
  await page.addInitScript({
    content:
      "window.driveCommand = " + driveCommand.toString() + "; window.trackInputs = " + trackInputs.toString(),
  });
  await page.addInitScript(instrument, { relay, rtt, jitter, stall, audio });
  if (remote && new URL(remote).hostname === "127.0.0.1")
    await page.context().grantPermissions(["local-network-access"], { origin: new URL(url).origin });
  if (remote) await page.route(url, (route) => route.fulfill({ contentType: "text/html", body: html }));
  await page.goto(url + (code ? "#room=" + code : ""));
  if (!code) {
    await page.click("[data-act=coop]");
    await page.click("[data-act=host]");
  }
  await page.waitForFunction(() => window.lab?.view === "lobby" || window.lab?.view === "fail");
  assert.equal(await page.evaluate(() => lab.view), "lobby", "could not connect");
  if (code) await page.click("[data-act=ready]");
  return page;
}

const botCode = (
  await build({
    entryPoints: ["test/load-peer.ts"],
    bundle: true,
    format: "iife",
    write: false,
    define: { __SIGNAL__: JSON.stringify(""), __STUN__: JSON.stringify("") },
  })
).outputFiles[0].text;
async function cohort(code, n) {
  const p = await nextBrowser().newPage();
  p.setDefaultTimeout(45000);
  p.on("pageerror", (e) => {
    errors.push(e.message);
    if (errors.length < 4) console.error(e);
  });
  await p.addInitScript(instrument, { relay, rtt, jitter, stall, audio: false });
  if (remote && new URL(remote).hostname === "127.0.0.1")
    await p.context().grantPermissions(["local-network-access"], { origin: new URL(url).origin });
  if (remote)
    await p.route(url, (r) =>
      r.fulfill({ contentType: "text/html", body: "<!doctype html><title>Load peers</title>" }),
    );
  await p.goto(server ? url + "load-peer" : url);
  await p.addScriptTag({ content: botCode });
  await p.evaluate(
    ([c, n, t, l, w]) => addPeers(c, n, t, l, w),
    [code, n, transportOnly, layout, warmup * 30],
  );
  await p.waitForFunction(() => peers.every((p) => p.ready || p.failure));
  const failures = await p.evaluate(() => peers.filter((p) => p.failure).map((p) => p.failure));
  assert.deepEqual(failures, []);
  return p;
}

const generators = [];

try {
  const host = await newPlayer();
  const code = await host.locator("#code").textContent();

  await host.evaluate(
    ({ direct, baseline, sharding }) => {
      lab.room.directLimit = direct;
      lab.room.observeAreas = !baseline;
      // Measure just the sharded decision path on the same physical topology.
      // test:authority exercises the automatic change of game leader separately.
      lab.room.splitAuthority = false;
      lab.room.sharding = sharding;
    },
    { direct, baseline, sharding },
  );
  const pages = [host];
  for (let i = 1; i < render; i += 10) {
    const next = await Promise.all(Array.from({ length: Math.min(10, render - i) }, () => newPlayer(code)));
    pages.push(...next);
  }
  await Promise.all(pages.map((page) => page.evaluate((n) => (lab.room.directLimit = n), direct)));
  const bots = [];
  let admitted = render,
    windowStart = start,
    attempts = render,
    index = 0;
  for (let i = 0; i < native; i++) generators.push(nativeWorker(url));
  while (admitted < players) {
    // Stay below the production per-IP signaling limit without changing it.
    if (network && attempts >= 38) {
      await delay(Math.max(0, 65000 - (performance.now() - windowStart)));
      attempts = 0;
      windowStart = performance.now();
    }
    const cohortSize =
      admitted <= direct && direct < players - 1
        ? Math.min(group, Math.ceil(direct / (native || engines)), direct + 1 - admitted)
        : group;
    const n = Math.min(cohortSize, players - admitted, network ? 38 - attempts : group);
    if (native) await generators[index++ % native].query({ op: "add", code, n, transportOnly, layout });
    else bots.push(await cohort(code, n));
    admitted += n;
    attempts += n;
    console.log("Joined", admitted);
  }
  await host.waitForFunction(
    (n) => document.querySelector("#players")?.textContent === n + " players ready",
    players,
  );
  assert.equal(await host.locator("#lobby-route, .mate").count(), 0);
  const topology = await host.evaluate(() => ({
    links: lab.room.peers.size,
    forwarded: lab.room.branches.parent.size,
    maxChildren: Math.max(0, ...Array.from(lab.room.branches.children.values(), (s) => s.size)),
    recovered: [...lab.room.retries.values()].reduce((sum, n) => sum + n, 0),
  }));
  const forwardedIds = await host.evaluate(() => Array.from(lab.room.branches.parent.keys()));
  const lobbyBytes = await host.evaluate(() => ({ ...bytes }));
  const readyMs = Math.round(performance.now() - start);
  console.log("Connected", players, "in", readyMs, "ms", topology);
  let initialHash;
  if (fixed) {
    const world = startingWorld(players, seed, layout);
    initialHash = await host.evaluate(
      ({ seed, players }) => {
        // There is no timer turn between start and pause, so no client can
        // run a step from a different starting layout.
        document.querySelector("[data-act=start]").click();
        document.getElementById("pause").click();
        const w = lab.game.w;
        if (w.tick) throw Error("The scenario must start at step zero");
        w.seed = seed;
        w.players = players;
        lab.snapshot();
        return lab.checksum;
      },
      { seed, players: world.players },
    );
    await Promise.all(
      pages.map((p) =>
        p.waitForFunction(
          (hash) => lab.checksum === hash && ["waiting", "pause"].includes(lab.view),
          initialHash,
        ),
      ),
    );
    await Promise.all(
      bots.map((p) =>
        p.waitForFunction((hash) => {
          const results = peerResults();
          return peers.every((p, i) => p.paused && (p.transport || results[i].hash === hash));
        }, initialHash),
      ),
    );
  } else await host.click("[data-act=start]");
  await Promise.all(
    pages.map(async (p) => {
      await p.waitForFunction((n) => window.lab?.game?.w.players.length === n, players);
      await p.evaluate(drive, { layout, stop: fixed ? steps : 0, warm: warmup * 30 });
    }),
  );
  const monitors = fixed ? await Promise.all(browsers.map((b) => b.newBrowserCDPSession())) : [];
  const processTimes = async () =>
    (
      await Promise.all(
        monitors.map(async (monitor) =>
          (await monitor.send("SystemInfo.getProcessInfo")).processInfo.reduce(
            (sum, p) => sum + p.cpuTime,
            0,
          ),
        ),
      )
    ).reduce((a, b) => a + b, 0);
  const bytesOf = async () =>
    (await Promise.all([...pages, ...bots].map((p) => p.evaluate(() => ({ ...bytes }))))).reduce(
      (a, b) => ({
        total: a.total + b.direct,
        observation: a.observation + b.observation,
        delayed: a.delayed + b.delayed,
      }),
      { total: 0, observation: 0, delayed: 0 },
    );
  const startBytes = await bytesOf();
  const cpu = await processTimes();
  if (fixed) {
    await host.evaluate(() => {
      document.querySelector("[data-act=resume]").click();
      document.getElementById("skip").click();
    });
    await host.waitForFunction(() => lab.view === "pause" || lab.view === "over", null, {
      timeout: (seconds + warmup) * 1500 + 10000,
    });
  } else {
    await host.click("#skip");
    await delay(seconds * 1000);
  }
  console.log(
    "During play",
    await Promise.all(
      pages.map((p) =>
        p.evaluate(() => [lab.view, lab.game?.w.tick, lab.game?.w.players.length, bytes.maxQueue]),
      ),
    ),
  );
  if (!fixed) await host.keyboard.press("Escape");
  const tick = await host.evaluate(() => lab.game.w.tick);
  await Promise.all(
    pages.map((p) =>
      p.waitForFunction((t) => lab.game?.w.tick === t, tick, { timeout: 5000 }).catch(() => {}),
    ),
  );
  await Promise.all(
    bots.map((p) =>
      p
        .waitForFunction((t) => peers.every((p) => p.failure || (p.tick ?? p.game?.w.tick) === t), tick, {
          timeout: 10000,
        })
        .catch(() => {}),
    ),
  );
  const cpuMsPerTick = fixed ? Math.round((((await processTimes()) - cpu) * 100000) / tick) / 100 : undefined;
  const endBytes = await bytesOf();
  const traffic = {
    allBytes: endBytes.total - startBytes.total,
    observationBytes: endBytes.observation - startBytes.observation,
    delayedPackets: endBytes.delayed - startBytes.delayed,
    includesNative: false,
  };
  const botResults = (await Promise.all(bots.map((p) => p.evaluate(() => peerResults())))).flat();
  if (native)
    botResults.push(...(await Promise.all(generators.map((g) => g.query({ op: "collect", tick })))).flat());
  const results = await Promise.all(pages.map((p) => p.evaluate(result)));
  const [first, ...guests] = results;
  const connections = await host.evaluate(routes);
  const placement = await host.evaluate(() => lab.room.placement.report());
  if (baseline) placement.mode = "off";
  console.log(
    "WebRTC connections",
    connections.length,
    "using TURN",
    connections.filter((c) => c.local === "relay" || c.remote === "relay").length,
  );
  const failedBots = botResults.filter(
    (r) =>
      r.failure || (transportOnly ? r.tick !== first.tick || r.frames !== first.tick : r.hash !== first.hash),
  );
  const report = {
    browser: browsers[0].version(),
    lobbyBytes,
    topology: { ...topology, forwardedIds },
    native,
    engines,
    transportOnly,
    layout,
    baseline,
    sharding,
    fixed,
    warmup,
    initialHash,
    seed: fixed ? seed : undefined,
    cpuMsPerTick,
    traffic,
    connections,
    placement,
    players,
    direct,
    render,
    botResults,
    seconds,
    url,
    audio,
    relay,
    rtt,
    jitter,
    stall,
    readyMs,
    results,
    errors,
  };
  if (out) await writeFile(out, JSON.stringify(report, null, 2) + "\n");
  // Keep the measurements and area history when a validation fails.
  if (baseline) assert.equal(placement.latest, undefined);
  else if (seconds >= 5) assert.ok(placement.latest);
  if (placement.latest) {
    const { peers, fights, leader } = placement.latest;
    console.log("Placement observations", {
      reports: placement.received,
      evaluations: placement.history.length,
      samples: peers.filter((p) => p.load).length,
      fights: fights.length,
      maxMs: Math.max(...placement.history.map((p) => p.costMs)),
      routing: placement.routing,
    });
    assert.equal(leader, first.id);
    assert.equal(placement.mode, sharding ? "sharded" : "observe");
    if (sharding) {
      const { byOwner, applied, assigned, received } = placement.shards;
      console.log("Sharded zombie decisions", placement.shards);
      assert.equal(placement.liveAreas.owners.length, 30);
      assert.equal(
        applied,
        byOwner.reduce((sum, [, count]) => sum + count, 0),
      );
      assert.ok(applied <= received && received <= assigned);
      const directGuests = new Set(peers.filter((p) => p.parent === leader).map((p) => p.id));
      for (const [id] of byOwner) assert.ok(directGuests.has(id), "Only hub neighbors may plan moves");
      if (seconds >= 12 && split && !transportOnly && players > 1 && !remote && rtt <= 40 && !stall)
        assert.ok(applied > 0, "No area coordinator contributed to this low-latency run");
    }
    assert.equal(placement.routing.mismatches, 0, "Area receipts disagree with the live simulation");
    assert.equal(new Set(fights.flatMap((f) => f.members)).size, players);
    const measured = new Set(peers.filter((p) => p.load).map((p) => p.id));
    assert.equal(placement.latest.areas.length, 30);
    for (const a of placement.latest.areas) {
      const ids = a.owner ? [a.owner, ...a.backups] : a.backups;
      assert.equal(new Set(ids).size, ids.length);
      assert.ok(ids.every((id) => measured.has(id)));
    }
    for (const f of fights) {
      const ids = f.suggested ? [f.suggested.id, ...f.backups] : f.backups;
      assert.equal(new Set(ids).size, ids.length);
      assert.ok(ids.every((id) => measured.has(id)));
    }
    if (transportOnly) assert.ok(measured.size <= render, "Transport-only peers cannot run a fight");
    if (seconds >= 12 && !transportOnly) {
      assert.equal(placement.routing.legacy, 0, "New clients must address every command");
      if (sharding) {
        assert.equal(placement.routing.verifiedInputs, 0, "Live rooms never send preview gossip");
        assert.ok(
          placement.borders.bytes <=
            (placement.borders.crossings * 2 + placement.borders.arrivals + placement.borders.departures) *
              15,
        );
      } else assert.ok(placement.routing.verifiedInputs > 0, "Expected completed routing checks");
      if (split && (!sharding || placement.shards.coordinators.length >= 2)) {
        assert.ok(
          placement.history.some((s) => new Set(s.fights.map((g) => g.suggested).filter(Boolean)).size >= 2),
          "At least two browsers should handle active fights",
        );
        if (!sharding)
          assert.ok(placement.routing.verifiedRemoteInputs > 0, "Another browser must verify real inputs");
      }
    }
  }
  console.log({
    host: first,
    guest: guests[0],
    worstFrameP95: Math.max(...guests.map((g) => g.frameP95)),
    minFps: Math.min(...guests.map((g) => g.fps)),
    hashes: new Set([...results, ...botResults].map((r) => r.hash).filter((h) => h !== undefined)).size,
    botFailures: failedBots.length,
    errors: errors.slice(0, 5),
  });
  if (fixed) assert.equal(tick, steps);
  assert.equal(topology.links + topology.forwarded, players - 1);
  assert.ok(topology.maxChildren <= 16);
  assert.equal(first.moved, players, "Every player must move");
  assert.equal(first.fired, players, "Every player must shoot");
  assert.equal(first.players, players);
  assert.equal(botResults.length, players - render);
  assert.equal(failedBots.length, 0, "Load peers diverged");
  assert.equal(new Set(results.map((r) => r.hash)).size, 1, "Simulation diverged");
  assert.equal(errors.length, 0);
  if (relay) {
    assert.equal(first.paths.relayed, players - 1);
    assert.ok(
      connections.length > 0 && connections.every((c) => c.local === "relay" || c.remote === "relay"),
    );
  }
  assert.equal(first.syncs, 0, "Unexpected world repairs");
  assert.ok(
    results.every((p) => p.tps >= 28),
    "Simulation fell behind",
  );
  assert.ok(
    results.every((p) => p.fps >= 55 && p.frameP95 < 25),
    "Rendering fell behind",
  );
  if (handoff) {
    // Drop the room creator on a known frame. The replacement's checkpoint
    // must keep every field except the departing fighter, even in big rooms.
    const expected = await host.evaluate(() => {
      const w = structuredClone(lab.game.w);
      w.players = w.players.filter((p) => p.id !== lab.room.id);
      if (!w.players.some((p) => p.health)) w.over = true;
      return w;
    });
    const survivors = pages.slice(1);
    await Promise.all(survivors.map((p) => p.evaluate(() => (stats.beforeHandoff = bytes.direct))));
    const from = performance.now();
    await host.close();
    await Promise.all(
      survivors.map((p) =>
        p.waitForFunction(
          (n) =>
            lab.room?.term === 1 &&
            !lab.room.migrating &&
            lab.game?.w.players.length === n &&
            ["pause", "waiting"].includes(lab.view),
          players - 1,
        ),
      ),
    );
    const controllers = await Promise.all(survivors.map((p) => p.evaluate(() => lab.room.host)));
    assert.equal(controllers.filter(Boolean).length, 1);
    const next = survivors[controllers.indexOf(true)];
    assert.deepEqual(await next.evaluate(() => lab.game.w), expected);
    const ownership = await next.evaluate(() => ({
      id: lab.room.id,
      links: lab.room.peers.size,
      forwarded: lab.room.branches.parent.size,
      compact: lab.room.compact,
      dataBytes: bytes.direct - stats.beforeHandoff,
      worldBytes: JSON.stringify(lab.game.w).length,
    }));
    const handoffMs = Math.round(performance.now() - from);
    console.log("New coordinator", ownership, "after", handoffMs, "ms");
    await next.click('[data-act="resume"]');
    await delay(3500);
    await next.keyboard.press("Escape");
    const final = await next.evaluate(() => ({
      tick: lab.game.w.tick,
      hash: lab.checksum,
      players: lab.game.w.players.length,
    }));
    assert.ok(final.tick >= tick + 93, "Replacement fell behind");
    assert.equal(final.players, players - 1);
    await Promise.all(survivors.map((p) => p.waitForFunction((h) => lab.checksum === h, final.hash)));
    await Promise.all(
      bots.map((p) =>
        p.waitForFunction(
          (t) => peers.every((p) => p.failure || (p.tick ?? p.game?.w.tick) === t),
          final.tick,
        ),
      ),
    );
    const after = (await Promise.all(bots.map((p) => p.evaluate(() => peerResults())))).flat();
    if (native)
      after.push(
        ...(await Promise.all(generators.map((g) => g.query({ op: "collect", tick: final.tick })))).flat(),
      );
    const errorsAfter = after.filter(
      (p) =>
        p.failure ||
        p.tick !== final.tick ||
        (transportOnly ? p.frames !== final.tick : p.hash !== final.hash) ||
        p.repairs,
    );
    const receipts = await Promise.all(survivors.map((p) => p.evaluate(() => stats.checkpoints)));
    const reused = receipts.reduce((n, count) => n + count, 0) + after.reduce((n, p) => n + p.checkpoints, 0);
    console.log("Compact copies", reused);
    if (ownership.compact) assert.equal(reused, players - 2, "All guests must check the compact checkpoint");
    report.handoff = { handoffMs, ownership, reused, final, errors: errorsAfter.slice(0, 5) };
    if (out) await writeFile(out, JSON.stringify(report, null, 2) + "\n");
    assert.equal(errorsAfter.length, 0, "Post-handoff peers diverged");
    assert.deepEqual(errors, []);
    console.log("PASS identical checkpoint and continued play for", final.players, "survivors");
    if (liveExit) {
      // Kill the replacement while everyone is firing. An older copy is
      // allowed, but it must match an actual step in the outgoing history.
      const remaining = survivors.filter((p) => p !== next);
      await Promise.all(
        remaining.map((p) =>
          p.evaluate(() => {
            const transfer = lab.room.cb.transfer;
            lab.room.cb.transfer = (members) => {
              if (members) stats.takeover = { tick: lab.game.w.tick, hash: lab.checksum };
              transfer(members);
            };
          }),
        ),
      );
      await next.evaluate(() => {
        stats.history = [];
      });
      await next.click('[data-act="resume"]');
      await next.waitForFunction(() => stats.history.length >= 40);
      const history = await next.evaluate(() => {
        // Make the last sampled tick the last one peers could have seen.
        // Closing the page below is abrupt, without a pause or leave packet.
        lab.room.broadcast = () => {};
        return stats.history;
      });
      const started = performance.now();
      await next.close();
      await Promise.all(
        remaining.map((p) =>
          p.waitForFunction(
            (n) => lab.room?.term === 2 && lab.view === "game" && lab.game.w.players.length === n,
            players - 2,
          ),
        ),
      );
      const votes = await Promise.all(remaining.map((p) => p.evaluate(() => lab.room.host)));
      assert.equal(votes.filter(Boolean).length, 1);
      const winner = remaining[votes.indexOf(true)];
      const takeover = await winner.evaluate(() => stats.takeover);
      const elapsedMs = Math.round(performance.now() - started);
      assert.equal(
        new Map(history).get(takeover.tick),
        takeover.hash,
        "The new leader must have a genuine copy",
      );
      await winner.waitForFunction((t) => lab.game.w.tick >= t + 100, takeover.tick);
      await winner.keyboard.press("Escape");
      const settled = await winner.evaluate(() => ({
        tick: lab.game.w.tick,
        hash: lab.checksum,
        players: lab.game.w.players.length,
        id: lab.room.id,
        repairs: stats.syncs,
      }));
      assert.equal(settled.players, players - 2);
      await Promise.all(remaining.map((p) => p.waitForFunction((h) => lab.checksum === h, settled.hash)));
      await Promise.all(
        bots.map((p) =>
          p.waitForFunction(
            (h) => peerResults().every((peer) => peer.failure || peer.hash === h),
            settled.hash,
          ),
        ),
      );
      const copies = (await Promise.all(bots.map((p) => p.evaluate(() => peerResults())))).flat();
      if (native)
        copies.push(
          ...(
            await Promise.all(generators.map((g) => g.query({ op: "collect", tick: settled.tick })))
          ).flat(),
        );
      assert.equal(copies.length, players - render);
      assert.ok(copies.every((p) => !p.failure && p.hash === settled.hash));
      assert.deepEqual(errors, []);
      const gaps = copies.map((p) => p.gap);
      gaps.push(
        ...(await Promise.all(remaining.filter((p) => p !== winner).map((p) => p.evaluate(() => stats.gap)))),
      );
      const before = {
        behind: gaps.filter((n) => n > 0).length,
        ahead: gaps.filter((n) => n < 0).length,
        maxBehind: Math.max(0, ...gaps),
      };
      report.liveExit = {
        elapsedMs,
        rollbackSteps: history.at(-1)[0] - takeover.tick,
        before,
        takeover,
        settled,
      };
      if (out) await writeFile(out, JSON.stringify(report, null, 2) + "\n");
      console.log("PASS mid-wave exit", report.liveExit);
    }
  }
} finally {
  for (const g of generators) g.close();
  await Promise.all(browsers.map((b) => b.close()));
  server?.close();
}
