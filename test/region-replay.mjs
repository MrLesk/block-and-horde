// Isolate the load on one real browser from the cost of running an
// entire room on the same laptop. Record the actual binary messages, run
// one endpoint at a time in Chromium, compare every reply byte for byte.
import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import { actorSheet } from "../scripts/build.mjs";
import { build } from "esbuild";
import { canvasSize } from "../src/camera.ts";
import { HZ } from "../src/game.ts";
import { GAME_VERSION } from "../src/version.ts";
import { MAX_PLAYERS } from "../src/session.ts";
import { OWNER_LIMIT } from "../src/regions/policy.ts";
import { Lab } from "./region-lab.mjs";

const { values } = parseArgs({
  options: {
    players: { type: "string", default: "100" },
    ticks: { type: "string", default: "120" },
    layout: { type: "string", default: "crowd" },
    capture: { type: "string" },
    replay: { type: "string" },
    pictures: { type: "string" },
    out: { type: "string" },
    gate: { type: "boolean" },
  },
});
const viewport = { width: 1440, height: 900 };
const config = {
  protocol: GAME_VERSION,
  players: Number(values.players),
  ticks: Number(values.ticks),
  layout: values.layout,
  viewport,
};
assert.ok(Number.isInteger(config.players) && config.players >= 8 && config.players <= MAX_PLAYERS);
assert.ok(Number.isInteger(config.ticks) && config.ticks >= 60 && config.ticks <= 300);
assert.ok(["split", "crowd", "bridge"].includes(config.layout));
assert.ok(!values.replay || !values.capture);

function capture() {
  const { players, layout, ticks } = config;
  const lab = new Lab(players, layout, {
    screen: canvasSize(viewport.width, viewport.height),
    regions: players <= OWNER_LIMIT ? 1 : undefined,
  });
  const opening = lab.owners.map((o) => structuredClone(o.sector.copy));
  // All simulated links have one step of delay in each direction. A
  // record sent on step t reaches its destination at the start of t+1.
  const sent = [lab.queues.get(1)];
  for (let t = 1; t <= ticks; t++) {
    lab.play();
    lab.audit();
    sent.push(lab.queues.get(t + 1));
  }
  lab.verifyBackups();
  assert.equal(lab.recover().players.length, players);
  const bytes = (p) => p.stats.receivedBytes + p.stats.sentBytes;
  const busiest = (peers) => peers.sort((a, b) => bytes(b) - bytes(a) || a.id - b.id)[0];
  const guest = busiest([...lab.clients.values()].filter((p) => p.worker < 0));
  const owner = busiest(lab.owners.slice(1));
  const standby = !owner && busiest([...lab.clients.values()].filter((p) => p.worker >= 0 && !p.sector));
  function trace(role, peer) {
    const { id, worker } = peer;
    const encode = (messages, from, to) =>
      messages.filter((p) => p[from] === id).map((p) => [p[to], Buffer.from(p.data).toString("base64")]);
    return {
      role,
      id,
      worker,
      opening: opening[worker],
      expected: {
        steps: peer.stats.steps,
        commits: peer.stats.commits,
        frames: peer.stats.frames,
        receivedBytes: peer.stats.receivedBytes,
        sentBytes: peer.stats.sentBytes,
      },
      inputs: sent.slice(0, ticks).map((packets) => encode(packets, "to", "from")),
      outputs: sent.map((packets) => encode(packets, "from", "to")),
    };
  }
  return {
    config,
    layout: lab.layout,
    traces: [
      trace("viewer", guest),
      owner ? trace("area", owner) : trace("backup", standby),
      trace("wave", lab.owners[0]),
    ],
  };
}

const sample = values.replay ? JSON.parse(await readFile(values.replay, "utf8")) : capture();
assert.deepEqual(sample.config, config, "Specify the same layout, size and duration as the recording");
if (values.capture) await writeFile(values.capture, JSON.stringify(sample));
if (values.pictures) await mkdir(values.pictures, { recursive: true });
const result = {
  kind: "local-endpoint-replay",
  config,
  areas: sample.layout.regions.length,
  browser: "chromium",
  concurrentRenderedGames: 1,
  method:
    "Three separate replays. An in-memory simulation records one step of delay per direction. Each replay uses real local WebRTC links for one browser. Remote endpoints send recorded messages. No public traffic, room management, HUD or audio.",
  selection:
    sample.layout.regions.length === 1
      ? "Busiest viewer, busiest backup and first area owner. Busy roles are chosen by total game bytes."
      : "Viewer and non-wave owner with the highest total game bytes, plus the owner responsible for the team counters.",
  units: {
    interval: "animation frame interval in ms",
    game: "JS ms per step including receiving, simulating, saving and encoding",
    draw: "JS ms per canvas draw",
    late: "ms behind the 30 Hz schedule at step end",
    delivery: "ms from starting a loopback batch until the last incoming message arrived",
    bytes: "binary game messages before transport framing",
    peakPlayers: "fighters present in one local view including the margins",
  },
  endpoints: [],
};
const bundle = await build({
  entryPoints: ["test/region-endpoint.ts"],
  define: await actorSheet(),
  bundle: true,
  write: false,
  platform: "browser",
  target: "es2022",
});
const browser = await chromium.launch({ args: ["--allow-loopback-in-peer-connection"] });
try {
  result.chromium = browser.version();
  for (const trace of sample.traces) {
    console.log("Replaying", trace.role, "player", trace.id, "in a", config.players, "player recording");
    const page = await browser.newPage({ viewport });
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.setContent(
      "<style>body{margin:0}canvas{width:100%;height:100%;image-rendering:pixelated}</style><canvas></canvas>",
    );
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    const row = await page.evaluate((data) => window.runEndpoint(data), {
      trace,
      layout: sample.layout,
      mode: config.layout,
    });
    assert.deepEqual(errors, []);
    assert.deepEqual(row.actual, trace.expected);
    assert.ok(row.checked > 0 && row.renders > 0 && row.peakPlayers > 0);
    assert.equal(
      row.actual.steps,
      trace.worker >= 0 && trace.worker < sample.layout.regions.length ? config.ticks : 0,
    );
    if (values.pictures) {
      // Keep native game pixels. The article can scale these at display time.
      const data = await page.locator("canvas").evaluate((c) => c.toDataURL("image/png").split(",")[1]);
      await writeFile(join(values.pictures, trace.role + ".png"), Buffer.from(data, "base64"));
    }
    result.endpoints.push(row);
    console.log(JSON.stringify(row));
    await page.close();
  }
} finally {
  await browser.close();
}
if (values.out) await writeFile(values.out, JSON.stringify(result, null, 2) + "\n");
if (values.gate)
  for (const row of result.endpoints) {
    assert.ok(row.interval.p95 <= 34, "Slow canvas on " + row.role);
    assert.ok(
      row.game.p95 <= 1000 / HZ && row.late.p95 <= 1000 / HZ,
      "Fell behind 30 steps/s on " + row.role,
    );
  }
console.log("PASS all outgoing data matched recorded peers over individual local WebRTC links");
