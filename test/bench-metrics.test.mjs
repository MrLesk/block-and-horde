import { test } from "node:test";
import assert from "node:assert/strict";
import {
  areaDiagnostics,
  checkReference,
  comparisons,
  compare,
  failedGame,
  median,
  relayDiagnostics,
  summarize,
} from "./bench-metrics.mjs";
import { trackInputs } from "./workload.ts";
import { checkLimits } from "./bench-limits.mjs";

test("area diagnostics count distinct active owners, excluding warmup and empty areas", () => {
  const decision = (tick, costMs, ids) => ({
    tick,
    costMs,
    owners: [1, 2, 3],
    fights: ids.map((suggested) => ({ suggested })),
  });
  const history = [
    decision(120, 10, [2, 3]),
    decision(150, 0.1, [1, 1, null]),
    decision(180, 0.2, [1, 2]),
    decision(210, 0.3, []),
  ];
  assert.deepEqual(areaDiagnostics(history, 4), {
    decisions: 3,
    multiple: 1,
    planningP95: 0.3,
  });
  assert.equal(areaDiagnostics([], 4), undefined);
  assert.throws(() => areaDiagnostics([decision(210, NaN, [1])], 4));
});

test("input timing counts combined samples, sequence wrap and outstanding replies exactly once", () => {
  const m = trackInputs();
  m.acknowledge(10, 90); // The sample was sent before measurement started.
  m.submit(65534, 100);
  m.submit(65535, 101);
  m.acknowledge(65535, 108);
  m.acknowledge(65534, 110);
  m.acknowledge(65535, 116);
  m.submit(0, 120);
  m.submit(1, 125);
  m.acknowledge(0, 165);
  assert.deepEqual(m.read(), {
    samples: 4,
    acks: 2,
    combined: 1,
    pending: 1,
    ackP50: 7,
    ackP95: 45,
    ackP99: 45,
  });
  m.acknowledge(1, 166);
  assert.equal(m.read().pending, 0);
  assert.equal(m.read().ackP50, 41);
});

const trials = (numbers, mode = "baseline") =>
  numbers.map((delay, pair) => ({
    players: 10,
    render: 10,
    layout: "split",
    pair,
    seed: 9523 + pair,
    initialHash: 113 + pair,
    mode,
    browser: "test",
    steps: 660,
    delay,
    frame: 9.2,
    cpu: 80,
    up: 3.2,
    traffic: 5.5,
    handoff: 1030,
  }));
const before = trials([60, 60, 60]);

test("an interrupted game explains missing links and progress without publishing a speed score", () => {
  const normal = { tick: 660, hash: 7, samples: 540, links: 1, ackP95: 17 };
  const lost = { ...normal, tick: 416, hash: 5, samples: 842, links: 0, name: "private" };
  const result = failedGame({
    players: 100,
    seconds: 18,
    relay: true,
    url: "private",
    topology: { links: 99 },
    results: Array(10).fill(normal),
    botResults: [...Array(89).fill(normal), lost],
    connections: [...Array(98).fill({ local: "relay" }), {}],
  });
  assert.deepEqual(result, {
    players: 100,
    matchingCopies: 99,
    coordinatorStep: 660,
    earliestStep: 416,
    guestsBehind: 1,
    guestsOutsideInputTarget: 1,
    simulatedGuestsWithoutLinks: 1,
    coordinatorLinksAtStart: 99,
    confirmedRelayLinksAtEnd: 98,
  });
});

test("TURN diagnostics require every link, keep missing times separate and never score network changes", () => {
  const data = {
    players: 10,
    results: [{ paths: { relayed: 9 } }],
    topology: { links: 3, forwarded: 6 },
    connections: [
      { local: "relay", rtt: 0 },
      { remote: "relay", rtt: 35 },
      { local: "relay", rtt: 31 },
    ],
  };
  const a = relayDiagnostics(data);
  assert.deepEqual(a, { links: 3, measured: 2, medianMs: 33 });
  const b = relayDiagnostics({
    ...data,
    connections: data.connections.map((c) => ({ ...c, rtt: undefined })),
  });
  assert.deepEqual(b, { links: 3, measured: 0, medianMs: null });
  const withNetwork = (paths) => before.map((t) => ({ ...t, relayPaths: paths }));
  const result = compare(withNetwork(a), withNetwork(b));
  assert.deepEqual(result.relayPaths, [
    [a, b],
    [a, b],
    [a, b],
  ]);
  assert.equal(result.verdict, "close");
  assert.throws(
    () => relayDiagnostics({ ...data, connections: data.connections.slice(1) }),
    /Missing coordinator link/,
  );
  assert.throws(
    () => relayDiagnostics({ ...data, results: [{ paths: { relayed: 3 } }] }),
    /Missing TURN guests/,
  );
  data.connections[1].remote = "host";
  assert.throws(() => relayDiagnostics(data), /Unconfirmed TURN/);
});

test("alternating code versions compare the same mode and check limits against the current game", () => {
  for (const mode of ["baseline", "preview"]) {
    const report = {
      format: 2,
      config: { alternateMode: mode, seed: 9523 },
      pairs: 3,
      previous: "one",
      source: "two",
      scenarios: [{ players: 10, render: 10, layout: "split" }],
      trials: [
        ...trials([140, 150, 146], mode).map((t) => ({
          ...t,
          side: "earlier",
        })),
        ...trials([50, 51, 43], mode).map((t) => ({ ...t, side: "current" })),
      ].reverse(),
    };
    const results = comparisons(report);
    assert.equal(results.length, 1);
    assert.equal(results[0].scope, mode + "-change");
    assert.equal(results[0].verdict, "gain");
    assert.deepEqual(results[0].rows[0].a, [140, 150, 146]);
    assert.deepEqual(results[0].rows[0].b, [50, 51, 43]);
    assert.equal(checkLimits(report, { mode, delay: 55 })[0].failed, 0);
    assert.throws(() => comparisons(report, report));
    assert.throws(() => comparisons({ ...report, previous: undefined }));
    assert.throws(() =>
      comparisons({
        ...report,
        trials: report.trials.map((t) => ({ ...t, side: "current" })),
      }),
    );
    assert.throws(() =>
      comparisons({
        ...report,
        trials: report.trials.map((t) => ({ ...t, mode: "mixed" })),
      }),
    );
  }
});

test("absolute budgets catch one bad trial and reject missing measurements", () => {
  const report = {
    format: 2,
    config: { seed: 9523 },
    pairs: 3,
    scenarios: [{ players: 10, render: 10, layout: "split" }],
    trials: [...before, ...trials([45, 160, 50], "preview")],
  };
  assert.equal(checkLimits(report, { delay: "60" })[0].failed, 0);
  const [result] = checkLimits(report, {
    mode: "both",
    players: "10",
    delay: "120",
  });
  assert.equal(result.maximum, 160);
  assert.equal(result.failed, 1);
  assert.equal(result.trials, 6);
  assert.match(result.worst, /preview · pair 2/);
  const replies = {
    ...report,
    trials: report.trials.map((t, i) => ({ ...t, noSeparateReply: i === 1 ? 10.1 : 8, maxPending: 4 })),
  };
  assert.equal(checkLimits(replies, { noSeparateReply: 10 })[0].failed, 1);
  assert.equal(checkLimits(replies, { maxPending: 4 })[0].failed, 0);
  assert.throws(() => checkLimits(report, { noSeparateReply: 10 }), /Missing noSeparateReply/);
  for (const args of [
    {},
    { delay: -1 },
    { delay: "" },
    { delay: "NaN" },
    { repairs: 0 },
    { mode: "solo", delay: 30 },
    { players: 100, delay: 1 },
  ])
    assert.throws(() => checkLimits(report, args));
  assert.throws(() => checkLimits({ ...report, trials: report.trials.slice(1) }, { delay: 120 }));
});

test("one expensive handoff stays visible even when the median is healthy", () => {
  const normal = before.map((t) => ({
    ...t,
    repairs: 0,
    rollback: 1,
    stalls: 0,
  }));
  const later = normal.map((t, i) => (i === 1 ? { ...t, repairs: 44, rollback: 2, stalls: 1 } : t));
  const c = compare(normal, later);
  assert.equal(c.verdict, "close");
  assert.equal(c.regression, false);
  assert.deepEqual(
    c.peaks.map((e) => [e.side, e.text]),
    [
      ["b", "44 full repair requests in pair 2"],
      ["b", "2 lost steps in pair 2"],
      ["b", "1 frame gap over 50 ms in pair 2"],
    ],
  );
  assert.ok(compare(later, normal).peaks.every((e) => e.side === "a"));
  const repeated = compare(
    normal,
    normal.map((t) => ({ ...t, repairs: 1 })),
  );
  assert.equal(repeated.regression, true);
  assert.equal(repeated.peaks[0].text, "1 full repair request in pairs 1, 2, 3");
});

test("the benchmark uses medians and requires repeated differences beyond a practical limit", () => {
  assert.equal(median([3, 5, 1, 4]), 3.5);
  assert.throws(() => median([1, NaN]));
  assert.equal(compare(before, trials([60, 60, 999])).verdict, "close");
  assert.equal(compare(before, trials([61, 58, 60])).verdict, "close");
  assert.equal(compare(before, trials([68, 61, 70])).verdict, "regression");
  assert.equal(compare(before, trials([52, 48, 67])).verdict, "gain");
  assert.equal(compare(trials([61]), trials([30])).verdict, "sample");
  const missed = compare(
    before,
    before.map((t, i) => ({ ...t, missed: i === 1 ? 1 : 0 })),
  );
  assert.equal(missed.verdict, "incomplete");
  assert.ok(missed.regression);
  assert.equal(compare(trials([20, 90, 50]), trials([90, 99, 50])).verdict, "regression");
  assert.equal(compare(trials([20, 90, 50]), trials([90, 90, 50])).verdict, "variable");
  const mixed = trials([50, 50, 49]).map((t) => ({ ...t, traffic: 8 }));
  const r = compare(before, mixed);
  assert.equal(r.verdict, "mixed");
  assert.equal(r.regression, true);
});

test("incompatible runs, missing samples and failed sessions do not get a score", () => {
  for (const [key, value] of Object.entries({
    players: 100,
    render: 4,
    layout: "crowd",
    seed: 3,
    initialHash: 9,
    steps: 5,
    pair: 2,
    browser: "old",
    links: 9,
    forwarded: 4,
    handoff: undefined,
  })) {
    const after = structuredClone(before);
    after[0][key] = value;
    assert.throws(() => compare(before, after));
  }
  assert.throws(() => compare(before, before.slice(1)));
  assert.throws(() => summarize({ exit: 1 }, { results: [] }, {}));
});

test("a saved reference compares both the game and the preview, matching the test machine and driver", () => {
  const prior = {
    format: 1,
    driver: "driver1",
    machine: { cpu: "device" },
    config: { seed: 9523 },
    pairs: 3,
    trials: [...before, ...trials([85, 88, 83], "preview")],
  };
  const report = {
    ...prior,
    trials: [...before, ...trials([60, 60, 60], "preview")],
  };
  assert.deepEqual(
    comparisons(report, prior).map((r) => r.verdict),
    ["close", "close", "gain"],
  );
  assert.throws(() => comparisons({ ...report, driver: "changed" }, prior));
  assert.throws(() => comparisons({ ...report, machine: { cpu: "other" } }, prior));
  assert.throws(() => comparisons({ ...report, config: { seed: 15 } }, prior));
});

test("the preview cost is compared across versions separately from the whole room", () => {
  const withCost = (observationBytes) => before.map((t) => ({ ...t, observationBytes, mode: "preview" }));
  const beforePreview = withCost(22000);
  const afterPreview = withCost(11000);
  assert.equal(compare(before, afterPreview).verdict, "close");
  const result = compare(beforePreview, afterPreview, "preview-change");
  const cost = result.rows.find((r) => r.key === "previewTraffic");
  assert.equal(cost.base, 1);
  assert.equal(cost.next, 0.5);
  assert.equal(cost.status, "better");
  assert.equal(result.verdict, "gain");
});

test("a missing scenario, duplicated run or changed roster fails even if the remaining pairs passed", () => {
  const report = {
    format: 1,
    config: { seed: 9523 },
    pairs: 3,
    scenarios: [{ players: 10, render: 10, layout: "split" }],
    trials: [...before, ...trials([60, 60, 60], "preview")],
  };
  assert.equal(comparisons(report)[0].verdict, "close");
  assert.doesNotThrow(() => checkReference({ ...report, trials: [] }, report));
  const longer = {
    ...report,
    scenarios: [...report.scenarios, { players: 100, render: 10, layout: "split" }],
  };
  assert.throws(() => comparisons(longer), /Incomplete benchmark/);
  assert.throws(() => checkReference(longer, report), /Missing trials/);
  const duplicate = {
    ...report,
    trials: [...report.trials.slice(0, 5), report.trials[4]],
  };
  assert.throws(() => comparisons(duplicate));
  assert.throws(() =>
    checkReference(report, {
      ...report,
      trials: report.trials.map((t) => ({ ...t, render: 5 })),
    }),
  );
});

test("faster replies do not hide a large increase in unmatched inputs", () => {
  const old = before.map((t) => ({ ...t, unmatched: 0.2 }));
  const now = trials([35, 40, 35]).map((t) => ({ ...t, unmatched: 2.5 }));
  assert.equal(compare(old, now).verdict, "mixed");
  assert.ok(compare(old, now).regression);
});

test("latency includes unrendered guests on both paths and excludes samples still in flight", () => {
  const config = {
    seconds: 17,
    warmup: 5,
    audio: true,
    rtt: 0,
    jitter: 0,
    stall: 0,
    relay: false,
    direct: 100,
    handoff: false,
    liveExit: false,
  };
  const trial = {
    players: 3,
    render: 2,
    layout: "crowd",
    pair: 0,
    seed: 23,
    mode: "baseline",
    exit: 0,
  };
  const shared = {
    hash: 34,
    tick: 660,
    fps: 110,
    tps: 30,
    frameP95: 10,
    frameP99: 13,
    stalls: 0,
    ackP99: 88,
  };
  const data = {
    ...config,
    ...trial,
    handoff: undefined,
    liveExit: undefined,
    fixed: true,
    initialHash: 83,
    browser: "one",
    baseline: true,
    topology: { links: 1, forwarded: 1, forwardedIds: [3] },
    placement: { routing: {}, history: [] },
    cpuMsPerTick: 33,
    traffic: { observationBytes: 0, allBytes: 220000 },
    errors: [],
    botResults: [
      {
        id: 3,
        hash: 34,
        tick: 660,
        samples: 504,
        pending: 4,
        combined: 2,
        acks: 498,
        ackP95: 81,
        ackP99: 92,
      },
    ],
    results: [
      {
        ...shared,
        id: 1,
        moved: 3,
        fired: 3,
        players: 3,
        gameBytes: 34000,
        frameP95: 14,
      },
      {
        ...shared,
        id: 2,
        samples: 501,
        pending: 1,
        combined: 1,
        acks: 499,
        ackP95: 38,
      },
    ],
  };
  const summary = summarize(trial, data, config);
  assert.equal(summary.up, 2);
  assert.equal(summary.traffic, 10);
  assert.equal(summary.frame, 14);
  assert.equal(summary.delay, 81);
  assert.equal(summary.directDelay, 38);
  assert.equal(summary.forwardedDelay, 81);
  assert.equal(summary.typical, 59.5);
  assert.equal(summary.pending, 5);
  assert.equal(summary.maxPending, 4);
  assert.equal(summary.noSeparateReply, (100 * 6) / 504);
  assert.equal(summary.unmatched, 0.3);
  assert.equal(summary.minSamples, 501);
  assert.equal(summary.maxSamples, 504);
  const extra = data.botResults[0];
  // An overloaded sender can still be fully up to date and have good ack times.
  data.botResults[0] = { ...extra, samples: 52, acks: 46 };
  assert.throws(() => summarize(trial, data, config), /Guest 3 sent 52 inputs/);
  data.botResults[0] = { ...extra, samples: 575, acks: 569 };
  assert.throws(() => summarize(trial, data, config), /Guest 3 sent 575 inputs/);
  // A stopped stream can still have low latency on the replies it received.
  data.botResults[0] = { ...extra, acks: 50, pending: 452 };
  const stopped = summarize(trial, data, config);
  assert.ok(stopped.unmatched < 1 && stopped.noSeparateReply > 90);
  assert.equal(stopped.maxPending, 452);
  data.botResults[0] = extra;
  data.results[1].localDraws = 0;
  assert.throws(() => summarize(trial, data, config), /No predicted player draws/);
  data.results[1].localDraws = 400;
  data.results[1].inactive = 100;
  data.results[1].localDrawP95 = 9;
  const active = summarize(trial, data, config);
  assert.equal(active.localDraw, 9);
  assert.equal(active.localDraws, 400);
  assert.equal(active.activeSamples, 401);
  assert.equal(active.inactive, 100);
  assert.equal(active.samples, 1005);
  data.results[1].inactive = 102;
  assert.throws(() => summarize(trial, data, config));
  data.results[1].inactive = 100;
  data.botResults[0].hash = 0;
  assert.throws(() => summarize(trial, data, config));
});
