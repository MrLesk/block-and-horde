import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("a dry run lists local and relay workloads without creating output or joining rooms", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "block-horde-plan-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const plan = (...args) =>
    spawnSync(
      process.execPath,
      ["test/bench-multiplayer.mjs", "--dry-run", "--out=" + join(folder, "untouched"), ...args],
      { encoding: "utf8", timeout: 5000 },
    );
  const local = plan("--players=10,100");
  assert.equal(local.status, 0, local.stderr);
  assert.match(local.stdout, /12 games · 648 initial peer links · 264 seconds/);
  assert.match(local.stdout, /Local only/);
  const remote = plan("--players=100", "--site=https://example.invalid/", "--relay");
  assert.equal(remote.status, 0, remote.stderr);
  assert.match(remote.stdout, /6 games · 594 initial peer links/);
  assert.match(remote.stdout, /Forced TURN/);
  assert.match(remote.stdout, /No rooms opened/);
  assert.equal(plan("--relay").status, 1);
  assert.deepEqual(await readdir(folder), []);
});

test("offline comparison rebuilds the saved results and preserves existing reports", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "block-horde-compare-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const compare = (earlier) =>
    spawnSync(
      process.execPath,
      [
        "test/bench-compare.mjs",
        "docs/benchmarks/" + earlier + ".json",
        "docs/benchmarks/areas.json",
        "--out=" + folder,
        "--gate",
      ],
      { encoding: "utf8" },
    );
  const wrong = compare("crowd-before");
  assert.equal(wrong.status, 1);
  assert.match(wrong.stderr, /Previous run differs/);
  const saved = JSON.parse(await readFile("docs/benchmarks/areas.json", "utf8"));
  const result = compare("areas-before");
  assert.equal(result.status, saved.regression ? 2 : 0, result.stderr);
  const path = join(folder, "report.json");
  const initial = await readFile(path, "utf8");
  assert.deepEqual(JSON.parse(initial), saved);
  assert.match(await readFile(join(folder, "report.html"), "utf8"), /Each guest sent/);
  assert.equal(compare("areas-before").status, 1);
  assert.equal(await readFile(path, "utf8"), initial);
});
