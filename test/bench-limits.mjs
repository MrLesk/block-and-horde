// Recheck a saved, shareable report without running a browser or sending
// any traffic. Absolute limits apply to every selected trial, even once.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { checkReference, metrics, reading } from "./bench-metrics.mjs";

// These per-guest checks include the commands still in flight at the end.
// Use absolute limits to keep them distinct from the room's combined rate.
const limitsAvailable = [
  ...metrics,
  ["noSeparateReply", "Worst guest without a separate reply", "%"],
  ["maxPending", "Most in flight per guest at the end", "inputs"],
];

export function checkLimits(report, args) {
  const { mode = "baseline", players, ...limits } = args;
  assert.ok(["baseline", "preview", "both"].includes(mode), "Choose baseline, preview or both");
  assert.ok(Object.keys(limits).length, "Specify at least one limit. Use --help for the metric names");
  assert.ok(report.scenarios?.length && report.pairs > 0, "Missing test scenarios");
  checkReference(report, report);
  const trials = report.trials.filter(
    (t) =>
      t.side !== "earlier" &&
      (mode === "both" || t.mode === mode) &&
      (!players || t.players === Number(players)),
  );
  assert.ok(trials.length, "No matching trials");
  return Object.entries(limits).map(([key, raw]) => {
    const [, label, unit] = limitsAvailable.find(([name]) => name === key);
    const limit = Number(raw);
    assert.ok(String(raw).trim() && Number.isFinite(limit) && limit >= 0, "Invalid limit for " + key);
    const values = trials.map((t) => {
      const value = reading(t, key);
      assert.ok(
        Number.isFinite(value),
        "Missing " + key + " for " + t.players + " players in " + t.layout + " · " + t.mode,
      );
      return value;
    });
    const maximum = Math.max(...values);
    const t = trials[values.indexOf(maximum)];
    return {
      metric: label + " (" + unit + ")",
      limit,
      maximum: +maximum.toFixed(3),
      worst: [t.players + " players", t.layout, t.mode, "pair " + (t.pair + 1)].join(" · "),
      failed: values.filter((v) => v > limit).length,
      trials: trials.length,
    };
  });
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({
    options: {
      help: { type: "boolean" },
      mode: { type: "string" },
      players: { type: "string" },
      ...Object.fromEntries(limitsAvailable.map(([key]) => [key, { type: "string" }])),
    },
    allowPositionals: true,
  });
  if (values.help) {
    console.log("npm run bench:limits -- path/report.json --delay=120 --frame=16 --stalls=0");
    console.log(
      "Check every run. Use --mode=baseline (default), preview or both and optionally --players=100.",
    );
    console.table(limitsAvailable.map(([key, metric, unit]) => ({ option: "--" + key, metric, unit })));
  } else {
    assert.equal(positionals.length, 1, "Provide one report.json path");
    const result = checkLimits(JSON.parse(await readFile(positionals[0], "utf8")), values);
    console.table(result);
    if (result.some((row) => row.failed)) process.exitCode = 2;
  }
}
