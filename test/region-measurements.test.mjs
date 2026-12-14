import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { timingRecord, timingFailures } from "./region-measurements.mjs";

const edge = {
  tps: [29, 30, 30],
  controls: [27, 30, 30],
  replies: [8, 12, 16],
  updates: [10, 16, 19],
  frameP95: [25, 50],
  stalls: 0,
  ackP95: [200, 380, 500, 700],
};
test("performance gates use worst rates and p95 of player reply p95s", () => {
  assert.deepEqual(timingFailures(edge), []);
  for (const [metric, value] of Object.entries({
    tps: [28, 30, 30],
    controls: [26, 30, 30],
    replies: [7, 12, 16],
    updates: [9, 16, 19],
    frameP95: [25, 51],
    stalls: 1,
    ackP95: [200, 380, 501, 700],
  }))
    assert.equal(timingFailures({ ...edge, [metric]: value }).length, 1, metric);
  assert.deepEqual(timingFailures(edge, 490), ["slow acknowledgements"]);
});

test("record a slow run even if it missed several timing targets", () => {
  const record = timingRecord({
    kind: "local-webrtc",
    protocol: 9,
    flags: ["--gate"],
    summary: { ...edge, tps: [26, 30, 30], stalls: 1, ackP95: [211, 400, 542, 715] },
  });
  assert.deepEqual(record.failures, ["slow area", "backup window saturated", "slow acknowledgements"]);
  assert.equal(record.maxAckMs, 500);
  assert.equal(record.summary.tps[0], 26);
});

test("the published comparison alternates execution order and measures only assigned workers", async () => {
  const docs = (path) => readFile(new URL("../docs/" + path, import.meta.url), "utf8");
  const guide = await docs("regions.md");
  for (const n of [10, 20, 100]) {
    const file = "benchmarks/coordinator-" + n + ".json";
    const { settings, summary, trials } = JSON.parse(await docs(file));
    assert.equal(settings.players, n);
    assert.equal(settings.render, 10);
    assert.equal(trials.length, 8);
    for (const [i, { summary: run, rows }] of trials.entries()) {
      const threaded = i % 4 === 1 || i % 4 === 2;
      assert.equal(run.model, threaded ? "worker" : "inline");
      assert.equal(rows.length, n);
      assert.ok(rows.every((r) => r.background === (threaded && (r.work >= 0 || r.backupOnly))));
    }
    const pair = (key, scale) => summary.map((s) => Math.round(s[key] * scale) / scale).join(" → ");
    const row = [
      "[" + n + "](" + file + ")",
      trials[0].summary.authorities,
      pair("coordinatorTaskMs", 1),
      pair("allAckP95", 10),
      pair("frameP95", 100),
      pair("cpuPerStepMs", 10),
    ];
    assert.ok(guide.includes("| " + row.join(" | ") + " |"), row.join(" | "));
  }
});
