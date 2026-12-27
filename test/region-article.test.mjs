import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import {
  Game,
  waveBudget,
  variants,
  equipment,
  HZ,
  CRATE_TICKS,
  CRATE_HEALTH,
  REVIVE_TICKS,
} from "../src/game.ts";
import { mix, roomSalt } from "../src/areas.ts";
import { Directory } from "../src/regions/layout.ts";
import { GAME_VERSION } from "../src/version.ts";
import { areaCrate, crateReplay } from "../docs/examples/area-crate.mjs";
import { timingFailures } from "./region-measurements.mjs";

test("the article's crate race changes winner only before the pickup has been saved and shown", () => {
  const results = areaCrate();
  const frames = results.map(({ step, writer, displayed, restored9, restored10, crates }) => [
    step,
    writer,
    displayed,
    restored9,
    restored10,
    crates,
  ]);
  assert.deepEqual(frames, [
    [12, "east", 52, 52, 52, 1],
    [13, "east", 52, 52, 52, 1],
    [14, "east", 52, 77, 52, 0],
    [15, "east", 52, 52, 77, 0],
    [16, "east", 52, 52, 77, 0],
    [17, "east", 77, 52, 77, 0],
    [26, "in transit", 77, 52, 77, 0],
    [28, "west", 77, 52, 77, 0],
    [35, "west", 77, 52, 77, 0],
  ]);
  for (const { step, hostLost9, hostLost10, hostLostCrates } of results) {
    assert.deepEqual([hostLost9, hostLost10, hostLostCrates], step <= 13 ? [52, 52, 1] : [52, 77, 0]);
  }
});

test("the public replay agrees with the game engine for every displayed step", async () => {
  const [html, md] = await Promise.all(
    ["html", "md"].map((ext) =>
      readFile(new URL("../docs/architecture-article." + ext, import.meta.url), "utf8"),
    ),
  );
  const frames = crateReplay();
  assert.equal((html.match(/data-east=/g) ?? []).length, frames.length);
  for (const s of frames) {
    const { step, writer, displayed, restored9, restored10, crates, hostLost9, hostLost10, hostLostCrates } =
      s;
    const attrs =
      'id="result-' +
      step +
      '" data-place="' +
      writer +
      '" data-shown="' +
      displayed +
      '" data-east="' +
      [restored9, restored10, crates].join(",") +
      '" data-room="' +
      [hostLost9, hostLost10, hostLostCrates].join(",") +
      '"';
    assert.ok(html.includes(attrs), "Stale replay at step " + step);
    const outcome = (n, p9) => (n ? "Crate available" : "Player " + (p9 === 77 ? 9 : 10) + " gets 77");
    assert.ok(
      md.includes(
        "| " +
          [step, writer, displayed, outcome(hostLostCrates, hostLost9), outcome(crates, restored9)].join(
            " | ",
          ) +
          " |",
      ),
    );
  }
  for (const content of [html, md]) assert.ok(content.includes("version " + GAME_VERSION + " of the Block"));
});

const read = (path) => readFile(new URL("../docs/" + path, import.meta.url), "utf8");
// Keep historical measurements tied to the protocol the browsers actually ran.
const measuredVersion = 10;
const measured = async (key) =>
  JSON.parse(await read("benchmarks/regions-v" + measuredVersion + "-" + key + ".json"));

test("the published diagrams and reading copy reproduce exactly from the manuscript and reports", () => {
  execFileSync(process.execPath, ["scripts/article/build.mjs", "--check"]);
});

test("in the four-area race the decision, record, receipts and visible award are different steps", () => {
  const traces = areaCrate().filter((r) => r.step >= 13 && r.step <= 17);
  assert.deepEqual(
    traces.map((r) => [r.step, r.eastHealth, r.latest, r.backups, r.confirmed, r.displayed]),
    [
      [13, 77, 7, [7, 7, 7], 6, 52],
      [14, 77, 8, [7, 7, 7], 7, 52],
      [15, 77, 8, [8, 8, 8], 7, 52],
      [16, 77, 9, [8, 8, 8], 8, 52],
      [17, 77, 9, [9, 9, 9], 8, 77],
    ],
  );
});

test("the camp arithmetic, join example and placement scores follow the game rules", async () => {
  const game = new Game([1, 2, 3]);
  const w = game.w;
  w.wave = 1;
  game.startWave();
  assert.equal(w.spawning + w.zombies.length, 114);
  assert.equal(waveBudget(1, 1), 38);
  w.zombies.length = 57;
  w.spawning = 0;
  game.addPlayer(4);
  assert.equal(w.spawning, 19);
  game.leave(4);
  assert.equal(w.zombies.length + w.spawning, 76);
  assert.equal(w.peak, 4);
  assert.equal(w.intermission, 0);
  assert.deepEqual(
    [CRATE_TICKS, REVIVE_TICKS].map((n) => n / HZ),
    [12, 2],
  );
  assert.equal(CRATE_HEALTH, 25);
  const gear = Object.fromEntries(equipment.map((e) => [e.name, e]));
  assert.deepEqual([gear.Barricade.capacity, gear.Uzi.capacity, gear.Grenade.capacity], [16, 60, 6]);
  assert.deepEqual(
    ["Shotgun", "Spike wall", "Bazooka", "Blast wall", "Turret", "Grenade Launcher"].map((key) => gear[key].after),
    [1, 2, 3, 4, 8, 15],
  );
  assert.deepEqual(
    variants.map((z) => z.wave),
    [1, 3, 5, 8, 12, 4, 7, 10],
  );
  assert.deepEqual([variants[0].drop, variants[4].drop, variants[7].drop], [2, 18, 100]);
  const md = await read("architecture-article.md");
  assert.ok(md.includes("adds 19") && md.includes("76 Walkers"));
  const key = mix(roomSalt("ABC234"));
  for (const [id, distance] of [
    [2, 0],
    [3, 7],
  ]) {
    const hash = mix(key ^ id) / 2 ** 32;
    assert.ok(
      md.includes(
        "| " + ["P" + id, hash.toFixed(3), distance, (hash - distance / 12).toFixed(3)].join(" | ") + " |",
      ),
    );
  }
});

test("the area map and the article describe the same 100-player pause", async () => {
  const { map, snapshots, protocol, local, flags, lobbyStarts } = await measured(100);
  assert.ok(flags.includes("--instant"));
  assert.equal(lobbyStarts, 1);
  const md = await read("architecture-article.md");
  const svg = await read("article/zones.svg");
  assert.equal(protocol, measuredVersion);
  assert.equal(local, true);
  assert.deepEqual(
    [map.owner, map.seats, map.visiblePlayers, map.ownerSteps, map.regions.length],
    [1, 100, 50, 0, 13],
  );
  for (const [metric, total] of [
    ["players", 100],
    ["zombies", 1378],
    ["copies", 39],
    ["lag", 0],
  ]) {
    assert.equal(
      map.regions.reduce((sum, r) => sum + r[metric], 0),
      total,
    );
  }
  assert.equal(snapshots[0].zombies, 1378);
  assert.ok(md.includes("1,378 zombies") && md.toLowerCase().includes("zero steps"));
  assert.ok(map.regions.every((r) => r.id !== map.owner));
  assert.equal(map.regions.find((r) => r.id === 7).zombies, 212);
  assert.equal(map.regions.find((r) => r.id === 7).players, 0);
  assert.equal(map.regions.find((r) => r.id === 16).players, 23);
  assert.equal(map.regions.find((r) => r.id === 16).zombies, 83);
  for (const r of map.regions) {
    const parts = svg
      .split('<g data-owner="' + r.id + '">')
      .slice(1)
      .map((s) => s.split("</text>", 1)[0].split(">").at(-1));
    assert.deepEqual(parts, ["P" + r.id, String(r.players), String(r.zombies)]);
  }
});

test("the article routes a message through a real pair of links in the recorded layout", async () => {
  const { map } = await measured(100);
  const workers = map.regions.map((r) => r.id);
  const d = new Directory({ workers, regions: map.regions.map((r) => r.rect), seats: [] });
  assert.equal(d.width, 10);
  assert.deepEqual(
    [0, 1, 10].map((i) => workers[i]),
    [9, 19, 16],
  );
  assert.equal(d.linked(1, 10), false);
  assert.equal(d.via(1, 10), 0);
  assert.ok(d.linked(1, 0) && d.linked(0, 10));
  const links = workers.reduce((sum, id) => sum + d.neighbors(id).length, 0) / 2;
  const all = (workers.length * (workers.length - 1)) / 2;
  assert.deepEqual([links, all], [61, 78]);
  const md = await read("architecture-article.md");
  assert.ok(md.includes("needed " + links + " links") && md.includes("would take " + all));
  const guests = map.seats - workers.length;
  assert.ok(md.includes(links + guests + " gameplay links"));
  assert.ok(md.includes(((map.seats * (map.seats - 1)) / 2).toLocaleString("en-US") + " links"));
});

test("the two speed tables use the right percentile and retain the missed 200-player run", async () => {
  const [html, md] = await Promise.all([read("architecture-article.html"), read("architecture-article.md")]);
  const runs = (await read("benchmarks/regions-v" + measuredVersion + "-attempts.jsonl"))
    .trim()
    .split("\n")
    .map((row) => JSON.parse(row));
  assert.equal(runs.length, 5);
  const ms = (value) => Math.round(value).toLocaleString("en-US") + " ms";
  const row = (fields) => {
    assert.ok(md.includes("| " + fields.join(" | ") + " |"), "Stale Markdown row " + fields);
    assert.ok(
      html.includes(
        '<th scope="row">' +
          fields[0] +
          "</th>" +
          fields
            .slice(1)
            .map((x) => "<td>" + x + "</td>")
            .join(""),
      ),
      "Stale table " + fields,
    );
  };
  for (const { protocol, flags, summary: s, failures } of runs) {
    assert.equal(protocol, measuredVersion);
    assert.ok(flags.includes("--gate") && flags.includes("--auto") && flags.includes("--combat"));
    assert.deepEqual(failures, timingFailures(s));
    if (!failures.length) {
      const full = await measured(s.mode === "crowd" ? "100-crowd" : s.players);
      assert.equal(full.protocol, measuredVersion);
      assert.deepEqual(s, full.summary);
      assert.ok(full.background.length >= s.areas);
    }
    if (s.mode === "crowd") continue;
    if (s.players < 200) row([s.players, s.areas, s.tps[1], ms(s.ackP95[1])]);
    row([s.players, s.visible, ms(s.ackP95[2]), s.ackP95[2] <= 500 ? "Met" : "Missed"]);
  }
  const [two, ten] = runs
    .filter((r) => r.summary.players === 200)
    .sort((a, b) => a.summary.visible - b.summary.visible);
  assert.equal(two.summary.visible, 2);
  assert.equal(ten.summary.visible, 10);
  for (const run of [two, ten])
    assert.deepEqual([run.summary.areas, run.summary.seconds, run.summary.tps[0]], [25, 30, 30]);
  assert.deepEqual(two.failures, []);
  assert.ok(
    ten.failures.includes("slow acknowledgements") && ten.failures.includes("backup window saturated"),
  );
  const { summary: split } = await measured(100);
  const { summary: crowd } = await measured("100-crowd");
  const sim = await measured("sim-1000");
  const replay = await measured("endpoint-1000");
  assert.deepEqual(
    [sim.protocol, sim.config.players, sim.config.areas, sim.config.ticks / HZ, sim.recoveryChecks.length],
    [measuredVersion, 1000, 100, 6, 3],
  );
  assert.equal(replay.config.protocol, measuredVersion);
  assert.equal(replay.concurrentRenderedGames, 1);
  for (const edition of [html, md]) {
    for (const phrase of [
      "We ran version " + measuredVersion,
      "Web Worker",
      "within " + ms(two.summary.ackP95[3]),
      "needed " + ms(ten.summary.ackP95[1]),
      "within " + ms(split.ackP95[3]),
      "middle result was " + ms(crowd.ackP95[1]),
      "figure was " + ms(crowd.ackP95[3]),
      "between " + split.updates[0] + " and " + split.updates[2] + " camera updates",
      "about " + Math.round(sim.runner.elapsedMs / 1000) + " seconds to calculate",
    ])
      assert.ok(edition.includes(phrase), "Missing reported result " + phrase);
  }
});
