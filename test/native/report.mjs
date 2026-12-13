// Summarize saved local connection tests without repeating a load run.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { basename } from "node:path";
import { parseArgs } from "node:util";
import { median } from "../bench-metrics.mjs";
import { transportIssues } from "./coverage.mjs";

export function connectionSummary(data) {
  const { players, render, results, botResults, topology, placement, handoff } = data;
  assert.ok(
    data.transportOnly && data.native && render >= 2 && players > render,
    "Use a native --transport-only trial with --handoff",
  );
  assert.equal(results.length, render);
  assert.equal(botResults.length, players - render);
  const [host, ...views] = results;
  const guests = views.concat(botResults);
  assert.equal(new Set([host, ...guests].map((p) => p.id)).size, players, "Missing participant");
  assert.ok(
    botResults.every((p) => Number.isInteger(p.activeSteps)),
    "Missing control checks",
  );
  const high = (rows, key) => Math.max(...rows.map((p) => p[key]));
  const low = (rows, key) => Math.min(...rows.map((p) => p[key]));
  // A client can fail several checks. Keep the total count distinct.
  const issues = { rate: 0, active: 0, replies: 0, invalid: 0, other: 0 };
  let failedClients = 0;
  for (const p of botResults) {
    const failed = Object.keys(transportIssues(p));
    if (p.frames !== host.tick || p.tick !== host.tick || (p.failure && !failed.length)) failed.push("other");
    if (failed.length) failedClients++;
    for (const key of failed) issues[key]++;
  }
  const matchingWorlds =
    Number.isInteger(host.hash) && results.every((p) => p.hash === host.hash && p.tick === host.tick);
  const { mismatches, missed } = placement.routing;
  const complete = Boolean(
    handoff?.handoffMs > 0 &&
    !handoff.errors.length &&
    handoff.final.players === players - 1 &&
    handoff.final.tick >= host.tick + 93 &&
    (!handoff.ownership.compact || handoff.reused === players - 2),
  );
  const valid =
    complete &&
    !failedClients &&
    matchingWorlds &&
    !data.errors.length &&
    guests.every((p) => Number.isFinite(p.ackP95) && p.ackP95 > 0) &&
    !host.syncs &&
    !mismatches &&
    !missed &&
    host.players === players &&
    host.fired === players &&
    host.moved === players &&
    topology.links + topology.forwarded === players - 1 &&
    results.every((p) => p.tps >= 28 && p.fps >= 55 && p.frameP95 > 0 && p.frameP95 < 25);
  return {
    players,
    render,
    extraClients: botResults.length,
    hostLinks: topology.links,
    forwarded: topology.forwarded,
    nativeWorkers: data.native,
    seconds: data.seconds,
    layout: data.layout,
    preview: !data.baseline,
    steps: host.tick,
    moved: host.moved,
    fired: host.fired,
    minShots: host.minShots,
    activeStepsMin: low(botResults, "activeSteps"),
    minimumSent: low(botResults, "samples"),
    maximumSent: high(botResults, "samples"),
    minimumRepliesPercent: +Math.min(
      ...botResults.map((p) => (p.samples ? (100 * p.acks) / p.samples : 0)),
    ).toFixed(2),
    failedClients,
    issues,
    matchingWorlds,
    mismatches,
    missed,
    minHz: low(results, "tps"),
    minFps: low(results, "fps"),
    maxFrameP95: high(results, "frameP95"),
    stalls: results.reduce((sum, p) => sum + p.stalls, 0),
    coordinatorKBs: host.kBps,
    medianGuestP95: +median(guests.map((p) => p.ackP95)).toFixed(2),
    worstGuestP95: high(guests, "ackP95"),
    handoffMs: handoff?.handoffMs,
    survivors: handoff?.final.players,
    extraSteps: handoff && handoff.final.tick - host.tick,
    reused: handoff?.reused,
    valid,
  };
}

if (import.meta.main) {
  const { values, positionals: paths } = parseArgs({
    options: { out: { type: "string" } },
    allowPositionals: true,
  });
  assert.ok(paths.length, "npm run bench:connections -- file.json [more.json ...] [--out=summary.json]");
  const rows = [],
    trials = [],
    problems = [];
  for (const path of paths) {
    const r = connectionSummary(JSON.parse(await readFile(path, "utf8")));
    trials.push(r);
    rows.push({
      file: basename(path),
      status: r.valid ? "Pass" : "Check run",
      players: r.players,
      worlds: r.render,
      steps: r.steps,
      "min sent": r.minimumSent,
      "min active": r.activeStepsMin,
      "min reply %": r.minimumRepliesPercent,
      failed: r.failedClients,
      "worst p95 ms": r.worstGuestP95,
      "max frame p95 ms": r.maxFrameP95,
      "host KB/s": r.coordinatorKBs,
      "exit ms": r.handoffMs ?? "Incomplete",
    });
    if (r.failedClients) problems.push({ file: basename(path), clients: r.failedClients, ...r.issues });
    if (!r.valid) process.exitCode = 2;
  }
  console.table(rows);
  if (problems.length) {
    console.log("Clients below target by check. A client may miss more than one target.");
    console.table(problems);
  }
  if (values.out) {
    // Keep room links, connection details, filenames and per-player data local.
    await writeFile(values.out, JSON.stringify({ trials }, null, 2) + "\n", { flag: "wx" });
    console.log("Saved", values.out);
  }
  console.log(
    "Use timing results only for passing runs. Each extra client sends controls and decodes steps.",
  );
}
