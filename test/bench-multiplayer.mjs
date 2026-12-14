// Alternate the order of baseline and preview. Run exactly one fresh room at
// a time. Preserve raw results and failures, including failed thresholds.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { cpus } from "node:os";
import { join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { checkPair, checkReference, failedGame, summarize } from "./bench-metrics.mjs";
import { CHILDREN } from "../src/fanout.ts";

const flags = ["no-handoff", "live-exit", "quiet", "gate", "relay", "help", "preview", "dry-run"];
const values = [
  "layouts",
  "players",
  "render",
  "pairs",
  "seconds",
  "warmup",
  "seed",
  "rtt",
  "jitter",
  "stall",
  "direct",
  "out",
  "against",
  "alternate",
  "site",
];
const { values: opt } = parseArgs({
  options: Object.fromEntries(
    [...flags, ...values].map((k) => [k, { type: flags.includes(k) ? "boolean" : "string" }]),
  ),
});
if (opt.help) {
  console.log(`npm run bench:multiplayer -- [options]
--players=10,100    Room sizes, default 10
--layouts=split,crowd,bridge    Default split
--render=10         Maximum full pages, other players still simulate
--pairs=3           Paired trials per layout and size
--seconds=18        Measured gameplay per trial
--warmup=4          Extra steps before measuring frame and input delays, in seconds
--rtt=0 --jitter=0 --stall=0    Added per-link timing in milliseconds
--direct=100        Maximum first-tier WebRTC connections
--seed=24819        First game seed, incremented for each pair
--no-handoff        Skip closing the first browser
--live-exit         Also close the replacement in combat
--quiet             Mute audio
--out=directory     Use an empty results directory
--against=report.json   Compare to an earlier matching run too
--alternate=directory   Alternate ordinary rooms in an earlier checkout and this one
--preview           Use preview rooms in both checkouts with --alternate
--gate              Exit with code 2 on repeated regressions
--dry-run           Check settings and show workload without opening rooms
--site=https://... --relay   Optional real signaling and TURN, can incur charges`);
  process.exit(0);
}
const list = (v) => [...new Set(v.split(","))];
function integer(name, value, min, max) {
  const num = Number(value);
  assert.ok(Number.isInteger(num) && num >= min && num <= max, "Invalid " + name);
  return num;
}
const layouts = list(opt.layouts || "split");
assert.ok(
  layouts.every((v) => ["crowd", "split", "bridge"].includes(v)),
  "Unknown layout",
);
const counts = [...new Set(list(opt.players || "10").map((n) => integer("players", n, 2, 1100)))];
const pairs = integer("pairs", opt.pairs ?? 3, 1, 50);
assert.ok(!opt.preview || opt.alternate, "--preview needs --alternate");
assert.ok(!opt.alternate || !opt.against, "Choose either --alternate or --against");
const alternate = opt.alternate && resolve(opt.alternate);
const config = {
  ...(alternate && { alternateMode: opt.preview ? "preview" : "baseline" }),
  seconds: integer("seconds", opt.seconds ?? 18, 12, 600),
  warmup: integer("warmup", opt.warmup ?? 4, 0, 60),
  seed: integer("seed", opt.seed ?? 24819, 0, 0xffffffff - pairs),
  rtt: integer("rtt", opt.rtt ?? 0, 0, 1500),
  jitter: integer("jitter", opt.jitter ?? 0, 0, 1500),
  stall: integer("stall", opt.stall ?? 0, 0, 3000),
  direct: integer("direct", opt.direct ?? 100, 1, 100),
  audio: !opt.quiet,
  handoff: !opt["no-handoff"],
  liveExit: !!opt["live-exit"],
  relay: !!opt.relay,
  site: opt.site ? new URL(opt.site).origin : "local",
};
assert.ok(!config.relay || opt.site, "TURN needs --site");
assert.ok(!config.liveExit || config.handoff, "--live-exit requires handoff");
const render = integer("render", opt.render ?? 10, 2, 1100);
const scenarios = counts.flatMap((players) =>
  layouts.map((layout) => ({
    players,
    layout,
    render: Math.min(players, render),
  })),
);
assert.ok(
  !config.liveExit || scenarios.every((s) => s.render >= 3),
  "Live exits require three rendered pages",
);
assert.ok(
  counts.every((n) => n <= 1 + config.direct * (1 + CHILDREN)),
  "Increase --direct to fit the room",
);
if (opt.gate && pairs < 3)
  console.warn("A sample can detect failed checks. Timing decisions require three or more pairs.");
const started = new Date().toISOString();
async function fingerprint(paths, cwd = ".") {
  const hash = createHash("sha256");
  for (const p of paths.sort()) hash.update(p).update(await readFile(join(cwd, p)));
  return hash.digest("hex").slice(0, 16);
}
async function gameId(cwd = ".") {
  return fingerprint(
    (await readdir(join(cwd, "src"), { recursive: true, withFileTypes: true }))
      .filter((s) => s.isFile())
      .map((s) => relative(cwd, join(s.parentPath, s.name))),
    cwd,
  );
}
const driver = [
  "test/load.mjs",
  "test/load-peer.ts",
  "test/workload.ts",
  "test/rtc.mjs",
  "scripts/build.mjs",
];
const run = {
  format: 2,
  started,
  config,
  pairs,
  scenarios,
  trials: [],
  machine: {
    cpu: cpus()[0].model,
    cores: cpus().length,
    arch: process.arch,
    os: process.platform,
    node: process.version,
  },
  source: await gameId(),
  previous: alternate ? await gameId(alternate) : undefined,
  driver: await fingerprint(driver),
};
if (alternate)
  assert.equal(
    await fingerprint(driver, alternate),
    run.driver,
    "The earlier checkout needs the same test driver",
  );
async function checkBuild(cwd, source) {
  assert.equal(await gameId(cwd), source, "Game changed during benchmark");
  assert.equal(await fingerprint(driver, cwd), run.driver, "Driver changed during benchmark");
}
const reference = opt.against && JSON.parse(await readFile(opt.against, "utf8"));
if (reference) checkReference(run, reference);
const games = scenarios.length * pairs * 2;
const links = scenarios.reduce((n, s) => n + s.players - 1, 0) * pairs * 2;
console.log(
  games,
  "games ·",
  links,
  "initial peer links ·",
  games * (config.warmup + config.seconds),
  "seconds of play including warmup, plus setup and any exits",
);
if (opt.site) {
  console.log(
    config.site,
    config.relay ? "· Forced TURN on all links" : "· TURN possible",
    "· Uses real service traffic",
  );
} else console.log("Local only · No Cloudflare traffic");
if (opt["dry-run"]) {
  console.table(scenarios.map((s) => ({ ...s, pairs, games: pairs * 2 })));
  console.log("Game", run.source, "· Test driver", run.driver);
  console.log("Dry run complete. No rooms opened.");
  process.exit(0);
}
const out = resolve(opt.out || join("tmp", "bench-" + started.replaceAll(":", "-")));
await mkdir(out, { recursive: true });
assert.equal((await readdir(out)).length, 0, "Provide an empty directory to preserve previous runs");
console.log("Results", out);
async function save() {
  await writeFile(join(out, "run.json"), JSON.stringify(run, null, 2) + "\n");
}
await save();
let trial = 0;
for (const players of counts)
  for (const layout of layouts) {
    const pages = Math.min(players, render);
    for (let pair = 0; pair < pairs; pair++) {
      const order = alternate ? ["earlier", "current"] : ["baseline", "preview"];
      if (pair % 2) order.reverse();
      let first;
      for (const side of order) {
        const mode = config.alternateMode ?? side;
        const cwd = side === "earlier" ? alternate : ".";
        const source = side === "earlier" ? run.previous : run.source;
        // Keep consecutive remote trials clear of the per-IP admission window.
        if (opt.site && trial) await delay(65000);
        await checkBuild(cwd, source);
        const name = [players, layout, pair + 1, side].join("-");
        const record = {
          players,
          render: pages,
          layout,
          pair,
          mode,
          name,
          seed: config.seed + pair,
          ...(alternate && { side }),
        };
        const args = [
          "test/load.mjs",
          "--fixed",
          "--players=" + players,
          "--render=" + pages,
          "--seed=" + record.seed,
          "--out=" + join(out, name + ".json"),
          ...["seconds", "warmup", "direct", "rtt", "jitter", "stall"].map((k) => "--" + k + "=" + config[k]),
        ];
        if (mode === "baseline") args.push("--baseline");
        if (layout !== "crowd") args.push("--" + layout);
        if (config.audio) args.push("--audio");
        if (config.handoff) args.push("--handoff");
        if (config.liveExit) args.push("--live-exit");
        if (opt.site) args.push("--site=" + config.site + "/");
        if (config.relay) args.push("--relay");
        console.log(++trial + "/" + games, name);
        let log = "";
        const exit = await new Promise((ok, fail) => {
          const child = spawn(process.execPath, args, {
            cwd,
            // Only --site may select a public service. A development override
            // would also send rendered pages and simulated guests to different rooms.
            env: { ...process.env, SIGNAL_URL: "", STUN_URL: "" },
            stdio: ["ignore", "pipe", "pipe"],
          });
          for (const stream of [child.stdout, child.stderr])
            stream.on("data", (chunk) => {
              log += chunk;
            });
          child.once("error", fail);
          child.once("close", (code) => ok(code ?? 1));
        });
        await writeFile(join(out, name + ".log"), log);
        run.trials.push({ ...record, exit });
        await save();
        // Check the workload now, before spending more time or TURN traffic.
        const path = join(out, name + ".json");
        let data, result;
        try {
          data = JSON.parse(await readFile(path, "utf8"));
          if (exit) throw Error("The load test failed");
          result = summarize({ ...record, exit }, data, config);
          if (reference)
            checkPair(
              reference.trials.find(
                (t) => t.players === players && t.layout === layout && t.pair === pair && t.mode === mode,
              ),
              result,
            );
          if (first) checkPair(first, result);
          else first = result;
        } catch (cause) {
          if (exit) console.error(log.slice(-1200));
          if (data?.results?.length && data.botResults && data.topology) {
            const failure = { name, ...failedGame(data) };
            console.error("Failed game", failure);
            await writeFile(join(out, "failure.json"), JSON.stringify(failure, null, 2) + "\n");
          }
          throw Error("Failed " + name + ". No score is published for an incomplete comparison. See " + out, {
            cause,
          });
        }
        console.log(
          "Guest inputs per run",
          result.minSamples,
          "to",
          result.maxSamples,
          "· worst confirmation p95",
          result.delay,
          "ms · lowest share with separate replies",
          (100 - result.noSeparateReply).toFixed(2) + "%",
        );
        await checkBuild(cwd, source);
      }
    }
  }
const { makeReport } = await import("./bench-report.mjs");
const report = await makeReport(out, opt.against);
if (opt.gate && report.regression) process.exitCode = 2;
