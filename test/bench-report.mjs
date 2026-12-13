import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { comparisons, summarize } from "./bench-metrics.mjs";
import { html } from "./bench-html.mjs";

const read = async (path) => JSON.parse(await readFile(path, "utf8"));

export async function makeReport(folder, reference) {
  const run = await read(join(folder, "run.json"));
  const prior = reference && (await read(reference));
  const trials = [];
  for (const trial of run.trials) {
    const data = await read(join(folder, trial.name + ".json"));
    trials.push(summarize(trial, data, run.config));
  }
  return writeReport(folder, { ...run, trials }, prior);
}

export async function writeReport(folder, current, prior) {
  const report = { ...current, previous: prior?.source ?? current.previous };
  const { trials } = report;
  report.comparisons = comparisons(report, prior);
  report.regression = report.comparisons.some((c) => c.regression);
  await writeFile(join(folder, "report.json"), JSON.stringify(report, null, 2) + "\n");
  await writeFile(join(folder, "report.html"), await html(report));
  for (const c of report.comparisons) {
    console.log(c.players + " players · " + c.layout + " · " + c.scope + " · " + c.verdict);
    for (const event of c.peaks)
      console.warn("Peak in " + (event.side === "a" ? "left column" : "right column") + " · " + event.text);
    console.table(
      c.rows.map((r) => ({
        metric: r.label + " (" + r.unit + ")",
        before: +r.base.toFixed(2),
        after: +r.next.toFixed(2),
        difference: +r.delta.toFixed(2),
        result: r.status,
      })),
    );
  }
  const missed = trials.reduce((sum, t) => sum + t.missed, 0);
  if (missed) console.warn("Missing area receipts", missed);
  console.log(
    "Trials",
    trials.length,
    "·",
    report.regression
      ? "Check flagged results"
      : report.pairs < 3
        ? "Sample only"
        : "No repeated regressions",
  );
  console.log("Open " + resolve(folder, "report.html"));
  return report;
}

if (import.meta.main) await makeReport(process.argv[2], process.argv[3]);
