import assert from "node:assert/strict";

// All metrics in the gate are lower-is-better. Tolerances are engineering
// budgets for repeated tests on one machine, not statistical significance.
export const metrics = [
  ["delay", "Input delay · worst p95", "ms", 5, 0.08],
  ["typical", "Input delay · median p95", "ms", 5, 0.08],
  ["localDraw", "Local draw (p95)", "ms", 1, 0.1],
  ["directDelay", "One hop (p95)", "ms", 5, 0.08],
  ["forwardedDelay", "Two hops (p95)", "ms", 5, 0.08],
  ["unmatched", "Combined samples", "%", 1, 0.15],
  ["frame", "Frame gap (p95)", "ms", 1, 0.1],
  ["stalls", "Gaps over 50 ms", "frames", 1, 0.1],
  ["cpu", "Browser CPU per step", "ms", 1, 0.05],
  ["up", "Coordinator upload", "KB/s", 0.25, 0.05],
  ["traffic", "Whole room upload", "KB/s", 0.5, 0.05],
  ["previewTraffic", "Area preview upload", "KB/s", 0.05, 0.05],
  ["handoff", "Paused handoff", "ms", 200, 0.1],
  ["liveExit", "Mid-wave handoff", "ms", 250, 0.1],
  ["rollback", "Progress lost", "steps", 0, 0],
  ["repairs", "Full repairs after exit", "requests", 0, 0],
];

export function median(values) {
  assert.ok(values.length && values.every(Number.isFinite), "Missing benchmark measurements");
  const v = values.toSorted((a, b) => a - b);
  return (v[Math.floor(v.length / 2)] + v[Math.floor((v.length - 1) / 2)]) / 2;
}

// A snapshot from the selected WebRTC paths. Keep it separate from
// gameplay delay. Two builds can experience different network conditions.
export function relayDiagnostics(data) {
  const { connections, topology, results, players } = data;
  assert.ok(connections?.length && connections.length === topology.links, "Missing coordinator link checks");
  assert.ok(
    connections.every((c) => c.local === "relay" || c.remote === "relay"),
    "Unconfirmed TURN link",
  );
  assert.equal(results[0].paths?.relayed, players - 1, "Missing TURN guests");
  // The driver uses zero when getStats did not return a round-trip time.
  const measured = connections.map((c) => c.rtt).filter((t) => Number.isFinite(t) && t > 0);
  return {
    links: connections.length,
    measured: measured.length,
    medianMs: measured.length ? median(measured) : null,
  };
}

// Explain an incomplete game without treating its timing as a benchmark.
// The raw data can include a private room link. Keep only aggregate counts.
export function failedGame(data) {
  const [host, ...views] = data.results;
  const guests = views.concat(data.botResults);
  const expected = data.seconds * 30;
  const paths = data.connections ?? [];
  const matching = [host, ...guests].filter(
    (p) => Number.isInteger(host.hash) && p.tick === host.tick && p.hash === host.hash,
  );
  return {
    players: data.players,
    matchingCopies: matching.length,
    coordinatorStep: host.tick,
    earliestStep: Math.min(host.tick, ...guests.map((p) => p.tick).filter(Number.isInteger)),
    guestsBehind: guests.filter((p) => p.tick < host.tick).length,
    guestsOutsideInputTarget: guests.filter(
      (p) => !Number.isInteger(p.samples) || Math.abs(p.samples - expected) > expected * 0.05,
    ).length,
    simulatedGuestsWithoutLinks: data.botResults.filter((p) => p.links === 0).length,
    coordinatorLinksAtStart: data.topology.links,
    ...(data.relay && {
      confirmedRelayLinksAtEnd: paths.filter((c) => c.local === "relay" || c.remote === "relay").length,
    }),
  };
}

// Describe what the area experiment actually exercised. Planning cost is
// measured once per decision, never extrapolated to a saving per game step.
export function areaDiagnostics(history, warmup) {
  const active = history.filter((s) => s.tick > warmup * 30);
  if (!active.length) return;
  const costs = active.map((s) => s.costMs).sort((a, b) => a - b);
  assert.ok(costs.every((t) => Number.isFinite(t) && t >= 0));
  const owners = active.map((s) => new Set(s.fights.map((f) => f.suggested).filter((id) => id > 0)).size);
  return {
    decisions: active.length,
    multiple: owners.filter((count) => count >= 2).length,
    planningP95: costs[Math.ceil(costs.length * 0.95) - 1],
  };
}

// Medians deliberately resist single spikes. Keep rare, expensive recovery
// events and frame stalls visible even if the regression check passes.
export function peakEvents(rows) {
  const events = [];
  for (const [key, noun] of [
    ["repairs", "full repair request"],
    ["rollback", "lost step"],
    ["stalls", "frame gap over 50 ms"],
  ]) {
    const row = rows.find((r) => r.key === key);
    if (!row) continue;
    for (const side of ["a", "b"]) {
      const values = row[side];
      const peak = Math.max(...values);
      if (peak <= 0 || (key !== "repairs" && peak <= median(values))) continue;
      const label = peak === 1 ? noun : key === "stalls" ? "frame gaps over 50 ms" : noun + "s";
      const pairs = values.flatMap((v, i) => (v === peak ? [i + 1] : []));
      events.push({
        side,
        key,
        peak,
        pairs,
        text: peak + " " + label + " in " + (pairs.length === 1 ? "pair " : "pairs ") + pairs.join(", "),
      });
    }
  }
  return events;
}

export function summarize(trial, d, config) {
  const { players, render, layout, mode, seed, pair } = trial;
  const [host, ...guests] = [...d.results, ...d.botResults];
  assert.ok(trial.exit === 0 && d.fixed && !d.transportOnly && !d.native);
  assert.deepEqual(
    [d.players, d.render, d.layout, d.baseline, d.seed],
    [players, render, layout, mode === "baseline", seed],
  );
  for (const k of ["seconds", "warmup", "audio", "rtt", "jitter", "stall", "relay", "direct"])
    assert.equal(d[k], config[k], "Different test setting " + k);
  assert.equal(host.tick, (d.seconds + d.warmup) * 30);
  assert.equal(d.results.length, render);
  assert.equal(d.botResults.length + render, players);
  assert.equal(host.moved, players);
  assert.equal(host.fired, players);
  assert.ok(!host.syncs && !d.errors.length);
  assert.ok(Number.isInteger(host.hash) && d.browser && host.players === players);
  const peers = [host, ...guests];
  assert.equal(new Set(peers.map((p) => p.id)).size, players, "Missing participant");
  assert.ok(peers.every((p) => p.hash === host.hash && p.tick === host.tick && !p.failure && !p.repairs));
  assert.ok(d.results.every((p) => p.fps >= 55 && p.tps >= 28 && p.frameP95 > 0 && p.frameP95 < 25));
  const views = d.results.slice(1);
  const trackedDraws = views.some((p) => p.localDraws !== undefined);
  if (trackedDraws)
    assert.ok(
      views.every(
        (p) => p.localDraws > 0 && p.localDrawP95 > 0 && p.localDraws + (p.inactive ?? 0) <= p.samples,
      ),
      "No predicted player draws",
    );
  assert.ok(
    guests.every(
      (p) =>
        p.samples > 0 &&
        p.acks > 0 &&
        p.ackP95 > 0 &&
        p.combined >= 0 &&
        p.pending >= 0 &&
        p.acks + p.pending + p.combined === p.samples,
    ),
    "No input acknowledgements",
  );
  // A busy generator can keep receiving the entire match while its timers
  // stop producing controls. A smaller workload must never count as a win.
  const expected = config.seconds * 30;
  for (const p of guests)
    assert.ok(
      Number.isInteger(p.samples) && Math.abs(p.samples - expected) <= expected * 0.05,
      "Guest " + p.id + " sent " + p.samples + " inputs, expected " + expected + " within 5%",
    );
  assert.ok(Number.isInteger(d.initialHash) && d.cpuMsPerTick > 0 && d.traffic.allBytes > 0);
  if (config.stall) assert.ok(d.traffic.delayedPackets >= players - 1, "Missing simulated network stalls");
  assert.equal(!!d.handoff, config.handoff);
  assert.equal(!!d.liveExit, config.liveExit);
  if (d.handoff) assert.deepEqual(d.handoff.errors, []);
  if (d.liveExit) {
    assert.equal(d.liveExit.settled.players, players - 2);
    assert.ok(d.liveExit.elapsedMs > 0 && d.liveExit.rollbackSteps >= 0);
    assert.ok(d.liveExit.settled.tick >= d.liveExit.takeover.tick + 100);
  }
  const r = d.placement;
  const coverage = r.routing;
  const peakOwners = Math.max(
    0,
    ...r.history.map(
      (s) => new Set(s.fights.flatMap((f) => (f.suggested === null ? [] : [f.suggested]))).size,
    ),
  );
  if (mode === "baseline") {
    assert.equal(d.traffic.observationBytes, 0);
    assert.equal(r.latest, undefined);
  } else {
    assert.ok(
      r.latest && r.received && coverage.verifiedInputs > 0 && d.traffic.observationBytes > 0,
      "No area checks",
    );
    assert.ok(
      coverage.verifiedRemoteInputs <= coverage.verifiedInputs &&
        coverage.verifiedInputs <= coverage.assigned,
    );
    assert.equal(coverage.mismatches, 0);
    assert.equal(coverage.legacy, 0);
    if (layout === "split") {
      assert.ok(
        peakOwners >= 2 && coverage.verifiedRemoteInputs > 0,
        "Two camps did not exercise separate coordinators",
      );
    }
  }
  const checks = guests.reduce((n, p) => n + p.acks, 0);
  const samples = guests.reduce((n, p) => n + p.samples, 0);
  const pending = guests.reduce((n, p) => n + p.pending, 0);
  const branch = new Set(d.topology.forwardedIds);
  const direct = guests.filter((p) => !branch.has(p.id));
  const forwarded = guests.filter((p) => branch.has(p.id));
  assert.equal(direct.length, d.topology.links);
  assert.equal(forwarded.length, d.topology.forwarded);
  assert.equal(forwarded.length, branch.size);
  const slowest = (group) => Math.max(...group.map((p) => p.ackP95));
  return {
    players,
    render,
    layout,
    pair,
    mode,
    ...(trial.side && { side: trial.side }),
    seed,
    initialHash: d.initialHash,
    browser: d.browser,
    links: d.topology.links,
    forwarded: d.topology.forwarded,
    ...(config.relay && { relayPaths: relayDiagnostics(d) }),
    steps: host.tick,
    kills: host.kills,
    checks,
    samples,
    minSamples: Math.min(...guests.map((p) => p.samples)),
    maxSamples: Math.max(...guests.map((p) => p.samples)),
    pending,
    // A room average can hide one guest who stopped getting replies. Include
    // the tail in this per-guest check and report its size separately.
    noSeparateReply: Math.max(...guests.map((p) => (100 * (p.samples - p.acks)) / p.samples)),
    maxPending: Math.max(...guests.map((p) => p.pending)),
    // Exclude the tail still in flight, especially over a two-hop route.
    unmatched: (100 * (samples - pending - checks)) / (samples - pending),
    fps: Math.min(...d.results.map((p) => p.fps)),
    tps: Math.min(...d.results.map((p) => p.tps)),
    stalls: d.results.reduce((n, p) => n + p.stalls, 0),
    rollback: d.liveExit?.rollbackSteps,
    repairs: d.liveExit?.settled.repairs,
    peakOwners,
    ...areaDiagnostics(r.history, config.warmup),
    addressed: coverage.addressed,
    assigned: coverage.assigned,
    unassigned: coverage.unassigned,
    corrected: coverage.corrected,
    verified: coverage.verifiedInputs,
    remote: coverage.verifiedRemoteInputs,
    missed: coverage.missed,
    mismatches: coverage.mismatches,
    observationBytes: d.traffic.observationBytes,
    allBytes: d.traffic.allBytes,
    delayedPackets: d.traffic.delayedPackets,
    delay: slowest(guests),
    typical: median(guests.map((p) => p.ackP95)),
    directDelay: branch.size ? slowest(direct) : undefined,
    forwardedDelay: branch.size ? slowest(forwarded) : undefined,
    renderedDelay: slowest(d.results.slice(1)),
    localDraw: trackedDraws ? Math.max(...views.map((p) => p.localDrawP95)) : undefined,
    localDraws: trackedDraws ? views.reduce((n, p) => n + p.localDraws, 0) : undefined,
    inactive: trackedDraws ? views.reduce((n, p) => n + (p.inactive ?? 0), 0) : undefined,
    activeSamples: trackedDraws ? views.reduce((n, p) => n + p.samples - (p.inactive ?? 0), 0) : undefined,
    delayP99: Math.max(...guests.map((p) => p.ackP99)),
    frame: Math.max(...d.results.map((p) => p.frameP95)),
    frameP99: Math.max(...d.results.map((p) => p.frameP99)),
    cpu: d.cpuMsPerTick,
    up: host.gameBytes / d.seconds / 1000,
    traffic: d.traffic.allBytes / (d.seconds + d.warmup) / 1000,
    handoff: d.handoff?.handoffMs,
    liveExit: d.liveExit?.elapsedMs,
  };
}

// Derive the preview rate from raw counts so historical reports work too.
export function reading(trial, key) {
  if (key !== "previewTraffic") return trial[key];
  if (trial.mode === "preview" && trial.observationBytes !== undefined)
    return (trial.observationBytes * 30) / trial.steps / 1000;
}

export function checkPair(first, second) {
  assert.ok(first && second, "A paired run is missing");
  const equal = [
    "players",
    "render",
    "layout",
    "pair",
    "seed",
    "browser",
    "initialHash",
    "steps",
    "links",
    "forwarded",
  ];
  for (const key of equal) assert.equal(first[key], second[key], "Unmatched workloads, check " + key);
}

export function compare(before, after, scope = "preview") {
  assert.ok(before.length > 0 && before.length === after.length, "A paired run is missing");
  for (let i = 0; i < before.length; i++) checkPair(before[i], after[i]);
  const pairs = before.length;
  const rows = [];
  for (const [key, label, unit, floor, tolerance] of metrics) {
    // Both sides need to be running the feature to compare its cost.
    if (key === "previewTraffic" && scope !== "preview-change") continue;
    const read = (t) => reading(t, key);
    const a = before.map(read),
      b = after.map(read);
    if (a.every((v) => v === undefined) && b.every((v) => v === undefined)) continue;
    const base = median(a),
      next = median(b);
    const diff = b.map((v, i) => v - a[i]);
    const limit = Math.max(floor, tolerance * base);
    const needed = Math.ceil((pairs * 2) / 3);
    const repeat = (sign) =>
      diff.filter((v, i) => v * sign > Math.max(floor, tolerance * a[i])).length >= needed;
    const delta = next - base;
    let status = "within";
    if (pairs < 3) status = "sample";
    else if (Math.abs(delta) > limit)
      status = repeat(Math.sign(delta)) ? (delta < 0 ? "better" : "worse") : "varies";
    rows.push({ key, label, unit, a, b, base, next, delta, limit, status });
  }
  const better = rows.some((r) => r.status === "better");
  const worse = rows.some((r) => r.status === "worse");
  const varied = rows.some((r) => r.status === "varies");
  const missing = after.some((r) => r.missed > 0);
  const verdict = missing
    ? "incomplete"
    : pairs < 3
      ? "sample"
      : worse
        ? better
          ? "mixed"
          : "regression"
        : better
          ? "gain"
          : varied
            ? "variable"
            : "close";
  return {
    scope,
    players: before[0].players,
    render: before[0].render,
    layout: before[0].layout,
    pairs,
    ...(before.every((r, i) => r.relayPaths && after[i].relayPaths) && {
      relayPaths: before.map((r, i) => [r.relayPaths, after[i].relayPaths]),
    }),
    rows,
    peaks: peakEvents(rows),
    verdict,
    regression: worse || missing,
  };
}

// Check the reference before spending time or relay bandwidth on any trials.
export function checkReference(report, prior) {
  for (const key of ["format", "config", "driver", "machine", "pairs"])
    assert.deepEqual(report[key], prior[key], "Previous run differs in " + key);
  checkScenarios(report, prior);
}

function checkScenarios(report, input) {
  const alternate = report.config?.alternateMode;
  if (alternate)
    assert.ok(["baseline", "preview"].includes(alternate) && report.previous, "Missing earlier build");
  for (const { players, render, layout } of report.scenarios ?? []) {
    const matches = input.trials.filter(
      (t) => t.players === players && t.render === render && t.layout === layout,
    );
    assert.equal(matches.length, report.pairs * 2, "Missing trials for " + players + " players in " + layout);
    for (let pair = 0; pair < report.pairs; pair++)
      for (const side of alternate ? ["earlier", "current"] : ["baseline", "preview"]) {
        const row = matches.find(
          (t) => t.pair === pair && t.mode === (alternate ?? side) && (alternate ? t.side === side : !t.side),
        );
        assert.ok(row && row.seed === report.config.seed + pair && row.browser, "Incomplete comparison data");
      }
  }
}

export function comparisons(report, prior) {
  const alternate = report.config?.alternateMode;
  assert.ok(!(prior && alternate), "This report already compares two builds");
  if (prior) checkReference(report, prior);
  if (report.scenarios) {
    assert.equal(report.trials.length, report.scenarios.length * report.pairs * 2, "Incomplete benchmark");
    checkScenarios(report, report);
  }
  const results = [];
  const rooms = [...new Set(report.trials.map((t) => t.players + "-" + t.layout))];
  assert.ok(rooms.length);
  for (const name of rooms) {
    const rows = (data, mode, side) =>
      data.trials
        .filter((t) => t.players + "-" + t.layout === name && t.mode === mode && t.side === side)
        .sort((a, b) => a.pair - b.pair);
    if (alternate) {
      results.push(
        compare(
          rows(report, alternate, "earlier"),
          rows(report, alternate, "current"),
          alternate + "-change",
        ),
      );
      continue;
    }
    const base = rows(report, "baseline"),
      preview = rows(report, "preview");
    assert.equal(base.length, report.pairs);
    assert.equal(new Set(base.map((t) => t.pair)).size, report.pairs);
    results.push(compare(base, preview));
    if (prior) {
      results.push(compare(rows(prior, "baseline"), base, "baseline-change"));
      results.push(compare(rows(prior, "preview"), preview, "preview-change"));
    }
  }
  return results;
}
