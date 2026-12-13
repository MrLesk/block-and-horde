// Compare two archived summaries offline. No game sessions or raw logs needed.
import assert from "node:assert/strict";
import { mkdir, readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { checkReference } from "./bench-metrics.mjs";
import { writeReport } from "./bench-report.mjs";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { out: { type: "string" }, gate: { type: "boolean" }, help: { type: "boolean" } },
});
const usage = "npm run bench:compare -- earlier.json current.json [--out=directory] [--gate]";
if (values.help) {
  console.log(usage);
  process.exit(0);
}
assert.equal(positionals.length, 2, usage);
const [earlier, current] = await Promise.all(
  positionals.map(async (path) => JSON.parse(await readFile(path, "utf8"))),
);
assert.ok(current.format === 2 && current.scenarios?.length && current.pairs > 0, "Invalid report");
assert.ok(!current.config.alternateMode, "Use individual build reports for this comparison");
checkReference(current, earlier);
const folder = resolve(values.out || join("tmp", "compare-" + new Date().toISOString().replaceAll(":", "-")));
await mkdir(folder, { recursive: true });
assert.equal((await readdir(folder)).length, 0, "Use an empty folder to preserve previous reports");
const result = await writeReport(folder, current, earlier);
if (values.gate && result.regression) process.exitCode = 2;
