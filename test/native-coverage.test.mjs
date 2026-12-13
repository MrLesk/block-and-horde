import { test } from "node:test";
import assert from "node:assert/strict";
import { checkTransport, watchTransport } from "./native/coverage.mjs";
import { trackInputs } from "./workload.ts";
import { browserTimers } from "./native/timers.mjs";
import { connectionSummary } from "./native/report.mjs";
import { setTimeout as delay } from "node:timers/promises";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

function exampleRun() {
  const view = { hash: 123, tick: 100, tps: 30, fps: 90, frameP95: 12, stalls: 0 };
  return {
    players: 3,
    render: 2,
    native: 1,
    transportOnly: true,
    errors: [],
    topology: { links: 1, forwarded: 1 },
    results: [
      { ...view, id: 1, players: 3, moved: 3, fired: 3 },
      { ...view, id: 2, ackP95: 47 },
    ],
    botResults: [{ id: 3, tick: 100, frames: 100, activeSteps: 99, samples: 100, acks: 95, ackP95: 73 }],
    placement: { routing: { mismatches: 0, missed: 0 } },
    handoff: {
      handoffMs: 1200,
      errors: [],
      final: { players: 2, tick: 205 },
      reused: 1,
      ownership: { compact: true },
    },
  };
}

test("connection summaries separate input load, world agreement and takeover", () => {
  const data = exampleRun();
  const result = connectionSummary(data);
  assert.equal(result.valid, true);
  assert.equal(result.minimumRepliesPercent, 95);
  assert.equal(result.medianGuestP95, 60);
  assert.equal(result.worstGuestP95, 73);
  assert.equal(connectionSummary({ ...data, handoff: undefined }).valid, false);
  data.results[1].hash++;
  assert.equal(connectionSummary(data).valid, false);
  data.results[1].hash--;
  data.botResults[0].acks = 9;
  assert.equal(connectionSummary(data).failedClients, 1);
  assert.equal(connectionSummary(data).valid, false);
  Object.assign(data.botResults[0], { samples: 85, activeSteps: 82 });
  const failed = connectionSummary(data);
  assert.equal(failed.failedClients, 1);
  assert.deepEqual(failed.issues, { rate: 1, active: 1, replies: 1, invalid: 0, other: 0 });
  delete data.botResults[0].activeSteps;
  assert.throws(() => connectionSummary(data), /Missing control checks/);
});

test("saved connection summaries keep failed trials, omit private data and never replace files", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "block-horde-connections-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const pass = join(folder, "private-file.json");
  const fail = join(folder, "failed.json");
  const out = join(folder, "summary.json");
  const data = { ...exampleRun(), url: "private-url", connections: ["private-route"] };
  await writeFile(pass, JSON.stringify(data));
  Object.assign(data.botResults[0], { acks: 77, failure: "private-message" });
  await writeFile(fail, JSON.stringify(data));
  const run = () =>
    spawnSync(process.execPath, ["test/native/report.mjs", pass, fail, "--out=" + out], { encoding: "utf8" });
  const result = run();
  assert.equal(result.status, 2, result.stderr);
  const text = await readFile(out, "utf8");
  const { trials } = JSON.parse(text);
  assert.deepEqual(
    trials.map((t) => t.valid),
    [true, false],
  );
  assert.equal(trials[1].issues.replies, 1);
  assert.doesNotMatch(text, /private-/);
  assert.equal(run().status, 1);
  assert.equal(await readFile(out, "utf8"), text);
});

test("native deadlines never fire early, after cancellation or twice", async () => {
  const calls = [];
  let now = 100;
  const timers = browserTimers(() => now);
  const record = (value) => calls.push(value);
  const discarded = timers.setTimeout(record, 4, "cancelled");
  timers.clearTimeout(discarded);
  timers.setTimeout(() => {
    record("busy");
    timers.setTimeout(record, 5, "nested");
  }, 8);
  timers.check((now = 107));
  assert.deepEqual(calls, []);
  timers.check((now = 108));
  assert.deepEqual(calls, ["busy"]);
  timers.check((now = 113));
  timers.setTimeout(record, 1, "idle");
  await delay(20);
  timers.check((now = 200));
  assert.deepEqual(calls, ["busy", "nested", "idle"]);
});

test("the native load check rejects idle, bursty and unmeasured senders", () => {
  const normal = { id: 8, frames: 1000, samples: 1000, acks: 955, activeSteps: 995 };
  assert.equal(checkTransport(normal), undefined);
  assert.match(checkTransport({ ...normal, samples: 50, acks: 50 }), /sent 50 controls/);
  assert.match(checkTransport({ ...normal, samples: 1051 }), /sent 1051 controls/);
  assert.match(checkTransport({ ...normal, activeSteps: 750, acks: 500 }), /only 750/);
  assert.match(checkTransport({ ...normal, acks: 899 }), /899 distinct replies/);
  assert.match(checkTransport({ ...normal, activeSteps: undefined }), /Invalid/);
  assert.equal(checkTransport({ ...normal, activeSteps: 950, acks: 900 }), undefined);
});

test("native monitoring keeps held controls separate from new replies and ignores other packets", () => {
  const sent = [],
    received = [];
  const room = {
    send(id, data) {
      assert.equal(this, room);
      sent.push(data);
    },
    cb: { packet: (id, data) => received.push(data) },
  };
  let deadlines = 0;
  const read = watchTransport({ room, inputs: trackInputs() }, () => deadlines++);
  room.send(1, { type: "sync" });
  for (const sample of [65535, 0, 1]) room.send(1, { type: "input", command: { sample } });
  room.cb.packet(1, { type: "pause", value: false });
  for (const ack of [undefined, 65535, 65535, 0]) room.cb.packet(1, { type: "step", ack });
  const stats = read();
  assert.equal(sent.length, 4);
  assert.equal(received.length, 5);
  assert.equal(deadlines, 4);
  assert.equal(stats.samples, 3);
  assert.equal(stats.acks, 2);
  assert.equal(stats.activeSteps, 3);
  assert.equal(stats.pending, 1);
});
