// Compare the production simulator with two opt-in Rust paths, in fresh
// headless pages. All traffic stays on loopback. No production service.
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { writeFile } from "node:fs/promises";
import { cpus } from "node:os";
import { parseArgs } from "node:util";
import { build } from "esbuild";
import { chromium, webkit, firefox } from "playwright";
import { GAME_VERSION } from "../../src/version.ts";
import { buildCore } from "./build.mjs";
import { fixtures } from "./record.mjs";
import { modes, median, order, simulationSummary } from "./stats.mjs";

const { values } = parseArgs({
  options: {
    engines: { type: "string", default: "chromium" },
    large: { type: "boolean", default: false },
    rounds: { type: "string", default: "6" },
    warmups: { type: "string", default: "3" },
    samples: { type: "string", default: "5" },
    out: { type: "string" },
  },
});
const engines = { chromium, webkit, firefox };
const requested = values.engines.split(",");
assert.equal(new Set(requested).size, requested.length, "Duplicate browser engine");
for (const name of requested) assert.ok(Object.hasOwn(engines, name), "Unknown browser " + name);
const rounds = Number(values.rounds),
  warmups = Number(values.warmups),
  samples = Number(values.samples);
for (const n of [rounds, warmups, samples]) assert.ok(Number.isInteger(n) && n > 0 && n <= 60);
const { wasm, info } = await buildCore();
const { outputFiles } = await build({
  entryPoints: ["test/wasm/workloads.mjs"],
  platform: "browser",
  format: "iife",
  globalName: "bench",
  bundle: true,
  minify: true,
  write: false,
  target: "es2022",
});
const content = new Map([
  [
    "/",
    [
      "text/html",
      '<meta charset=utf-8><title>Local simulation test</title><script src="/bench.js"></script>',
    ],
  ],
  ["/bench.js", ["text/javascript", outputFiles[0].contents]],
  ["/core.wasm", ["application/wasm", wasm]],
]);
const { names, captures, tapes } = fixtures(values.large);
for (const [k, data] of Object.entries(tapes)) content.set("/" + k + ".json", ["application/json", data]);
const server = createServer((req, res) => {
  const reply = content.get(req.url);
  if (!reply) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { "content-type": reply[0], "cache-control": "no-store" }).end(reply[1]);
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const url = "http://127.0.0.1:" + server.address().port + "/";
const report = {
  protocol: GAME_VERSION,
  platform: process.platform,
  arch: process.arch,
  cpu: cpus()[0].model,
  node: process.version,
  info,
  captures,
  rounds,
  warmups,
  samples,
  units:
    "Wall milliseconds per step averaged over a batch. For routes, one uncached path update. Positive savings mean faster.",
  engines: {},
};
const write = async () => {
  if (values.out) await writeFile(values.out, JSON.stringify(report, null, 2) + "\n");
};
try {
  for (const name of requested) {
    const browser = await engines[name].launch({
      timeout: 20000,
      executablePath: process.env[name.toUpperCase() + "_PATH"],
    });
    try {
      const data = { version: browser.version(), trials: [], summary: {} };
      report.engines[name] = data;
      const verified = {};
      for (let r = 0; r < rounds; r++) {
        const run = {};
        data.trials.push(run);
        for (const m of order[r % order.length]) {
          const mode = modes[m];
          const page = await browser.newPage();
          try {
            await page.goto(url);
            const row = await page.evaluate((opts) => window.bench.run(opts), {
              mode,
              warmups,
              samples,
              names: names.slice(r % names.length).concat(names.slice(0, r % names.length)),
            });
            const trial = {};
            for (const task of names) {
              const { result, audit, msPerStep } = row.results[task];
              assert.equal(result, (verified[task] ??= result), "Result mismatch " + task);
              assert.ok(msPerStep.every((x) => x > 0));
              if (captures[task] && mode === "horde") {
                assert.equal(audit.actors, captures[task].decisions, "Different number of decisions");
              }
              trial[task] = { msPerStep, median: median(msPerStep) };
              if (r === 0 && audit) (report.copies ??= {})[mode + "." + task] = audit;
            }
            run[mode] = { ...trial, compilationMs: row.compilationMs };
            console.log(
              name,
              r + 1,
              mode,
              "µs",
              names.map((k) => Math.round(trial[k].median * 10000) / 10).join(" "),
            );
            await write();
          } finally {
            await page.close();
          }
        }
      }
      data.summary = simulationSummary(data.trials, names);
      console.log(name, JSON.stringify(data.summary));
      await write();
    } finally {
      await browser.close();
    }
  }
} finally {
  server.close();
}
