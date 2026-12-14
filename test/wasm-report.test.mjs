// Offline checks for the recorded benchmark. No browser or Rust toolchain required.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { renderReport, summarize } from "./wasm/report.mjs";
import { summarizeRooms } from "./wasm/stats.mjs";

const read = (file) => readFile(new URL("../docs/benchmarks/" + file, import.meta.url), "utf8");
const core = JSON.parse(await read("wasm-core.json"));
const rooms = JSON.parse(await read("wasm-rooms.json"));
const scale = JSON.parse(await read("wasm-scale.json"));
const bun = JSON.parse(await read("wasm-bun.json"));
const kernel = JSON.parse(await read("wasm-kernel.json"));

test("the offline WASM report matches every saved sample and the local template", async () => {
  const report = await renderReport(core, rooms, scale, bun, kernel);
  assert.ok(report === (await read("wasm.html")), "Regenerate the saved WASM report");
  const raw = JSON.parse(report.match(/id="raw">([^<]+)<\/script>/)[1]);
  assert.deepEqual(raw, summarize(core, rooms, scale, bun, kernel));
  assert.equal(raw.native.search.wins, kernel.comparisons.kernel.wins);
  assert.equal(raw.native.version, bun.bun);
  assert.equal(raw.native.metrics.largeSplit[2].wins, bun.comparisons.largeSplit.horde.wins);
  assert.equal(raw.replay.webkit.rows.largeTraffic[2].length, scale.rounds);
  assert.equal(raw.replay.chromium.rows.horde[0].length, core.rounds);
  assert.equal(raw.rtc[100].flat().length, 3 * rooms.rounds);
});

test("the WASM report refuses incomplete trials, mixed binaries and changed results", () => {
  const partial = structuredClone(core);
  partial.engines.chromium.trials[0].ts.split.msPerStep.pop();
  assert.throws(() => summarize(partial, rooms));
  const changed = structuredClone(core);
  changed.engines.webkit.summary.horde.horde.savedPct++;
  assert.throws(() => summarize(changed, rooms));
  const mixed = structuredClone(rooms);
  mixed.info.sha256 = "unrelated";
  assert.throws(() => summarize(core, mixed));
  const differentBrowser = structuredClone(scale);
  differentBrowser.engines.webkit.version += ".1";
  assert.throws(() => summarize(core, rooms, differentBrowser));
  const wrongFlags = structuredClone(bun);
  wrongFlags.engines.aot.flags = bun.engines.jit.flags;
  assert.throws(() => summarize(core, rooms, scale, wrongFlags));
  const differentTape = structuredClone(bun);
  differentTape.captures.largeSplit.hash++;
  assert.throws(() => summarize(core, rooms, scale, differentTape));
  const missing = structuredClone(rooms);
  missing.measurements.pop();
  assert.throws(() => summarize(core, missing));
  const wrong = structuredClone(rooms);
  wrong.summary[20].ts.medianPlayerMs++;
  assert.throws(() => summarize(core, wrong));
});

test("failed timing checks remain visible in a complete WASM comparison", () => {
  const sample = structuredClone(rooms);
  const first = sample.measurements[0];
  first.stats.tps[0] = 15;
  first.failures = [];
  assert.throws(() => summarize(core, sample));
  first.failures = ["slow area"];
  sample.summary = summarizeRooms(sample);
  const data = summarize(core, sample);
  assert.deepEqual(data.rtc[20][0][0].failures, first.failures);
  assert.equal(data.rtc[20][0][0].minRate, 15);
});

test("Rust was active during local TURN, WebKit and double departure checks", async () => {
  const seat = async (name) => {
    const data = JSON.parse(await read("wasm-" + name + ".json"));
    assert.deepEqual(data.wasm.info, core.info);
    assert.equal(data.wasm.mode, "horde");
    assert.equal(data.wasm.owners.length, data.summary.areas);
    assert.equal(data.protocol, core.protocol);
    assert.equal(data.kind, "local-webrtc");
    return data;
  };
  const relay = await seat("turn-10");
  assert.equal(relay.relay.room, "relay");
  assert.equal(relay.relay.credentialRequests, 1);
  assert.equal((await seat("webkit-10")).browser, "webkit");
  const loss = await seat("recovery-100");
  assert.deepEqual(
    loss.snapshots.map((s) => s.players),
    [100, 101, 98],
  );
  assert.equal(loss.recovery.failures, 0);
  assert.equal(loss.wasm.recoveredOwners.length, loss.wasm.owners.length);
  assert.equal(loss.wasm.recoveredOwners.filter((id) => !loss.wasm.owners.includes(id)).length, 2);
});
