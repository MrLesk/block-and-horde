import { test } from "node:test";
import assert from "node:assert/strict";
import { checksum } from "../src/game.ts";
import { startingWorld } from "./workload.ts";
import { schedules, replay, replayRegressions } from "./queue-replay.mjs";

test("offline budgets catch individual delays or extra traffic even when mean queue time improves", () => {
  const earlier = {
    name: "local",
    inputs: 65000,
    initialHash: 812,
    meanWaitMs: 20,
    p95Steps: 1,
    combinedPercent: 1,
    coordinatorKBs: 200,
  };
  assert.deepEqual(
    replayRegressions(earlier, { ...earlier, meanWaitMs: 25, coordinatorKBs: 210, combinedPercent: 2 }),
    [],
  );
  const issues = replayRegressions(earlier, {
    ...earlier,
    meanWaitMs: 5,
    p95Steps: 2,
    combinedPercent: 2.001,
    coordinatorKBs: 210.001,
  });
  assert.deepEqual(
    issues.map((v) => v.metric),
    ["p95 steps", "combined %", "host step KB/s"],
  );
  const slow = { ...earlier, meanWaitMs: 100 };
  assert.equal(replayRegressions(slow, { ...slow, meanWaitMs: 108.001 })[0].ceiling, 108);
  assert.throws(() => replayRegressions(earlier, { ...earlier, inputs: 64999 }), /input count/);
  assert.throws(() => replayRegressions(earlier, { ...earlier, name: "relay" }), /prior result/);
  assert.throws(() => replayRegressions(earlier, { ...earlier, initialHash: 0 }), /starting world/);
  assert.throws(() => replayRegressions(earlier, { ...earlier, p95Steps: NaN }), /Invalid p95Steps/);
});

test("the fast benchmark counts time inside the queue and skips repeated acknowledgements", () => {
  const intervals = Array.from({ length: 60 }, (_, i) => (i ? [1, 1] : [0, 0])).flat();
  const trace = {
    name: "example",
    players: 2,
    layout: "split",
    seed: 19,
    warmup: 0,
    seconds: 2,
    tracks: [{ first: 3, intervals }],
    links: 1,
    inputs: 60,
    initialHash: checksum(startingWorld(2, 19, "split")),
  };
  const regular = replay(trace);
  assert.equal(regular.confirmed, 60);
  assert.equal(regular.combined, 0);
  assert.equal(regular.meanWaitMs, 0);
  assert.equal(regular.p95Steps, 0);
  assert.ok(regular.bytesPerLink > 0);

  // Two packets at step zero leave one command queued until the hold is shortened.
  intervals.unshift(0, 0);
  trace.inputs++;
  const burst = replay(trace);
  assert.equal(burst.confirmed, 60);
  assert.equal(burst.combined, 1);
  assert.equal(burst.p95Steps, 1);
  // Step 0 confirms immediately. Steps 1–13 wait one step each.
  // Step 14 skips the old hold, then every new command is applied on arrival.
  assert.equal(burst.meanWaitMs, 7.222);
  // A gap at the end repeats the last acknowledgement.
  intervals.splice(-2);
  trace.inputs--;
  assert.equal(replay(trace).confirmed, 59);
  assert.throws(() => replay({ ...trace, initialHash: -1 }), /Starting world/);
});

test("the archived delivery schedules contain only scripted timing for complete 100-player games", async () => {
  const { games } = await schedules();
  assert.equal(games.length, 4);
  assert.equal(games.filter((g) => g.relay).length, 1);
  for (const g of games) {
    assert.equal(g.players, 100);
    assert.equal(g.tracks.length, 99);
    assert.equal(
      g.tracks.reduce((n, t) => n + t.intervals.length / 2, 0),
      g.inputs,
    );
    for (const record of g.tracks) {
      assert.deepEqual(Object.keys(record), ["first", "intervals"]);
      assert.ok(record.intervals.every((n) => Number.isSafeInteger(n) && n >= 0));
    }
  }
});
