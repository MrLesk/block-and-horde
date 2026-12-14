// One local WebRTC comparison window. The same browser driver, bots,
// seed, viewport, connection cap and packet timers run in every model.
import assert from "node:assert/strict";
import { targetRegions } from "../src/regions/layout.ts";

function openMeters({ model }) {
  if (window.metrics) metrics.frames = [];
  bytes.late.fill(0);
  // Count each physical RTC data channel at the sender and receiver.
  // Synthetic forwarding links are already counted on the physical hop.
  const counted = new Set();
  const begin = performance.now();
  const local = window.peers ?? [lab];
  const rows = local.map((p) => {
    const room = p.room,
      g = room.regions.runtime;
    const inputs = p.inputs ?? metrics.timer;
    inputs.reset();
    const area = model === "areas" || model === "first";
    if (
      p.failure ||
      !p.game ||
      p.waiting ||
      p.paused ||
      (!room.registered && !room.host) ||
      area !== room.regions.running ||
      (model === "planner") !== room.authority.active ||
      (model === "planner" && (room.host || room.play.host) && !room.authority.running) ||
      area !== !!p.game.viewOnly
    )
      throw Error(
        "unexpected initial status " + room.id + " " + room.regions.phase + " " + room.authority.running,
      );
    const meters = {
      id: room.id,
      visible: !window.peers,
      owner: room.host,
      leader: !area && room.play.host,
      work: area ? (g.primary ? g.worker : -1) : room.play.host ? 0 : -1,
      backupOnly: !!(g && g.worker >= 0 && !g.primary),
      background: !!g?.thread,
      links: 0,
      sent: 0,
      received: 0,
      packets: 0,
    };
    const channels = new Set([room.peers, room.play.peers, room.regions.links?.peers].filter(Boolean));
    const utf8 = new TextEncoder();
    const size = (data) => (typeof data === "string" ? utf8.encode(data).length : data.byteLength);
    for (const links of channels)
      for (const { channel } of links.values()) {
        if (!(channel instanceof RTCDataChannel) || channel.readyState !== "open") continue;
        if (counted.has(channel)) throw Error("duplicate channel");
        counted.add(channel);
        meters.links++;
        const send = channel.send;
        channel.send = function (data) {
          meters.sent += size(data);
          meters.packets++;
          return send.call(this, data);
        };
        channel.addEventListener("message", (e) => (meters.received += size(e.data)));
      }
    const epoch = area ? room.regions.epoch : room.authority.epoch;
    const tick = p.game.w.tick;
    const actors = p.game.w.players.length;
    const steps = () => (g ? g.stats.steps : p.game.w.tick);
    const active = () => (meters.work >= 0 ? (g ? g.stats.zombies : p.game.w.zombies.length) : 0);
    const kills = () => (meters.work >= 0 ? (g ? g.stats.kills : p.game.w.kills) : 0);
    const updates = () => (g ? g.stats.frames : p.game.w.tick);
    const moves = () => room.play.placement.shards.stats.applied;
    const start = { steps: steps(), active: active(), kills: kills(), updates: updates(), moves: moves() };
    return () => {
      if (
        p.failure ||
        !p.game ||
        p.waiting ||
        p.paused ||
        room.closed ||
        room !== p.room ||
        area !== room.regions.running ||
        (model === "planner") !== room.authority.active ||
        epoch !== (area ? room.regions.epoch : room.authority.epoch) ||
        g !== room.regions.runtime
      )
        throw Error("role or state changed on " + room.id);
      return {
        ...meters,
        tick,
        actors,
        current: p.game.w.players.length,
        active: [start.active, active()],
        kills: kills() - start.kills,
        elapsed: performance.now() - begin,
        ticks: steps() - start.steps,
        updates: updates() - start.updates,
        planned: moves() - start.moves,
        ...inputs.read(),
      };
    };
  });
  const start = bytes.direct;
  window.closeMeters = () => {
    const result = rows.map((end) => end());
    const measured = result.reduce((a, b) => a + b.sent, 0);
    if (bytes.direct - start !== measured)
      throw Error("unaccounted RTC traffic " + (bytes.direct - start - measured));
    return { rows: result, frames: window.metrics?.frames, late: bytes.late };
  };
}

const decimal = (x) => Math.round(x * 100) / 100;
function range(a) {
  assert.ok(a.length && a.every(Number.isFinite));
  a.sort((x, y) => x - y);
  const at = (p) => decimal(a[Math.max(0, Math.ceil(p * a.length) - 1)]);
  return { min: at(0), median: at(0.5), p95: at(0.95), max: at(1) };
}
export async function measureModel({ model, seconds, warm, count, host, browsers, pages, peers }) {
  const area = model === "areas" || model === "first";
  const expected = model === "areas" ? targetRegions(count) : 1;
  const all = pages.concat(peers);
  const clients = await Promise.all(browsers.map((b) => b.newBrowserCDPSession()));
  const cpu = async () => {
    const readings = await Promise.all(clients.map((c) => c.send("SystemInfo.getProcessInfo")));
    return readings.reduce((a, b) => a + b.processInfo.reduce((c, p) => c + p.cpuTime, 0), 0);
  };
  const rendered = await Promise.all(pages.map((page) => page.context().newCDPSession(page)));
  for (const client of rendered) await client.send("Performance.enable");
  const work = () =>
    Promise.all(
      rendered.map(async (c) => {
        const { metrics } = await c.send("Performance.getMetrics");
        return metrics.find((m) => m.name === "TaskDuration").value;
      }),
    );
  await host.waitForFunction(
    ({ t, areas }) => {
      if (!lab.room) throw Error("Room closed");
      if (lab.room.authority.stats.failed) throw Error("Failed to start previous model");
      return lab.game?.w.tick >= t && (!areas || lab.room.regions.directory?.layout.regions.length === areas);
    },
    { t: warm, areas: area ? expected : 0 },
    { timeout: 60000 },
  );
  const capture = async (fn) => Promise.all([cpu(), work(), ...all.map((p) => p.evaluate(fn, { model }))]);
  const start = performance.now(),
    [before, first] = await capture(openMeters);
  await host.waitForTimeout(seconds * 1000);
  const [after, last, ...samples] = await capture(() => closeMeters()),
    elapsed = performance.now() - start;
  const rows = samples.flatMap((s) => s.rows);
  const bins = samples.reduce((bins, s) => bins.map((v, i) => v + s.late[i]), Array(251).fill(0));
  const until = bins.reduce((a, b) => a + b, 0) * 0.95;
  let accumulated = 0;
  const timerP95 = bins.findIndex((n) => (accumulated += n) >= until);
  for (const [i, page] of pages.entries()) {
    const s = samples[i],
      row = s.rows[0];
    assert.ok(s.frames?.length > seconds * 8, "Missing rendered frames on " + row.id);
    row.frameP95 = range(s.frames).p95;
    row.pageTaskMs = decimal(((last[i] - first[i]) * 1e6) / row.elapsed);
  }
  assert.equal(new Set(rows.map((r) => r.id)).size, count);
  for (const r of rows) {
    for (const key of ["sent", "received", "packets", "ticks", "updates", "samples", "acks"]) {
      const scale = key === "sent" || key === "received" ? 1 : 1000;
      r[key] = decimal((r[key] * scale) / r.elapsed);
    }
    r.elapsed = Math.round(r.elapsed);
    assert.ok(r.received > 0 && r.sent > 0 && r.updates > 0 && r.links > 0, "inactive " + r.id);
    assert.ok(r.leader || (r.acks > 0 && r.ackP95 > 0 && r.samples > 0), "no player replies on " + r.id);
    if (area && r.work < 0) assert.equal(r.ticks, 0);
    if (!area) assert.equal(r.actors, count);
  }
  const workers = rows.filter((r) => r.work >= 0),
    regular = rows.filter((r) => !r.leader),
    drawn = rows.filter((r) => r.visible);
  assert.equal(workers.length, expected);
  if (area) assert.equal(rows.find((r) => r.owner).work, model === "first" ? 0 : -1);
  assert.equal(rows.filter((r) => r.owner).length, 1);
  assert.equal(rows.find((r) => r.owner).leader, model === "owner");
  const sum = (f) => decimal(rows.reduce((n, r) => n + f(r), 0)),
    metric = (a, key) => range(a.map((r) => r[key]));
  const tps = metric(workers, "ticks");
  const summary = {
    model,
    players: count,
    rendered: drawn.length,
    authorities: workers.length,
    elapsedMs: Math.round(elapsed),
    leader: rows.find((r) => r.leader)?.id ?? null,
    tps,
    updates: metric(rows, "updates"),
    controls: metric(regular, "samples"),
    replies: metric(regular, "acks"),
    ackP95: metric(regular, "ackP95"),
    frameP95: metric(drawn, "frameP95"),
    views: metric(rows, "actors"),
    networkKB: sum((r) => r.sent),
    peakKB: metric(rows, "sent").max,
    ownerKB: rows.find((r) => r.owner).sent,
    packetRate: sum((r) => r.packets),
    downloadKB: metric(regular, "received"),
    pageTaskMs: metric(drawn, "pageTaskMs"),
    cpuPerStepMs: decimal(((after - before) * 1e6) / elapsed / tps.median),
    zombieStart: sum((r) => r.active[0]),
    zombieEnd: sum((r) => r.active[1]),
    kills: sum((r) => r.kills),
    planned: sum((r) => r.planned),
    timerP95,
  };
  assert.ok(tps.min > 0 && summary.zombieStart > 0 && summary.kills > 0);
  if (model === "planner")
    assert.ok(summary.planned > 0, "Previous planner must actually distribute decisions");
  assert.ok(
    rows.every((r) => r.tick >= warm - 22 && r.tick <= warm + 40),
    "Mismatched warm-up " + JSON.stringify(metric(rows, "tick")),
  );
  console.log("Trial", JSON.stringify(summary));
  if (!area) await verifyShared(host, pages, peers);
  return { summary, rows };
}
export async function verifyShared(host, pages, peers) {
  await host.keyboard.press("Escape");
  await host.waitForFunction(() => lab.view === "pause");
  const state = await host.evaluate(() => [lab.checksum, lab.game.w.tick]);
  await Promise.all(
    pages.map((p) => p.waitForFunction(([h, t]) => lab.game?.w.tick === t && lab.checksum === h, state)),
  );
  await Promise.all(
    peers.map((p) =>
      p.waitForFunction(
        ([h, t]) => peerResults().every((r) => !r.failure && r.hash === h && r.tick === t),
        state,
      ),
    ),
  );
  console.log("PASS every full simulation matched at the pause");
}
