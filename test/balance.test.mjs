import test from "node:test";
import assert from "node:assert/strict";
import { play } from "./balance.mjs";

test("the opening is forgiving, then building or switching gear improves survival", () => {
  const solo = (profile) => play(profile, 1, 42);
  const pistol = solo("pistol");
  assert.deepEqual(pistol, solo("pistol"), "the same inputs must give identical results");
  assert.equal(pistol[0].end, "cleared");
  assert.equal(pistol[0].hits, 0);
  assert.ok(pistol.at(-1).wave <= 5, "a stationary pistol should struggle by the first Brutes");

  const fort = solo("fort");
  const uzi = solo("uzi");
  assert.deepEqual(new Set(uzi.flatMap((w) => Object.keys(w.shots))), new Set(["Pistol", "Uzi"]));
  const kit = solo("kit");
  const camp = solo("camp");
  for (const run of [pistol, fort, uzi, kit, camp]) assert.equal(run.at(-1).end, "lost");
  assert.ok(fort.length > pistol.length);
  assert.ok(uzi.length > pistol.length);
  assert.ok(kit.length > uzi.length && kit.length > fort.length);
  // The same wave can end very differently. Check progress in a tied wave
  // as well as total clears across the three standard benchmark seeds.
  const unprotected = kit.at(-1);
  const protectedRun = camp.at(-1);
  assert.ok(
    protectedRun.wave > unprotected.wave ||
      (protectedRun.wave === unprotected.wave && protectedRun.kills > unprotected.kills),
    "a camp should let the same player get further through the horde",
  );
  let extraClears = camp.length - kit.length;
  for (const seed of [1, 12345]) {
    const clears = (profile) => play(profile, 1, seed).filter((wave) => wave.end === "cleared").length;
    extraClears += clears("camp") - clears("kit");
  }
  assert.ok(extraClears > 0, "building should improve mean waves cleared across seeds");
  const used = new Set(kit.flatMap((w) => Object.keys(w.shots)));
  assert.deepEqual(used, new Set(["Pistol", "Uzi", "Shotgun", "Bazooka", "Grenade", "Minigun"]));
});

test("a surrounded group cannot hold Space and revive indefinitely", () => {
  const waves = play("pistol", 4, 12345, 10);
  assert.equal(waves[0].end, "cleared");
  assert.equal(waves.at(-1).end, "lost");
  assert.ok(waves.every((w) => w.revives < 8));
});

test("a supply run pays off with both aim modes and staying put never earns a crate", () => {
  for (const [hold, run] of [
    ["kit", "loot"],
    ["manual", "manual-loot"],
  ]) {
    let extraClears = 0;
    for (const seed of [1, 42, 12345]) {
      const stationary = play(hold, 1, seed);
      const moving = play(run, 1, seed, 32);
      assert.ok(stationary[0].drops > 0 && moving[0].drops > 0);
      assert.ok(stationary.every((wave) => !wave.pickups));
      assert.ok(moving.some((wave) => wave.pickups));
      assert.equal(moving.at(-1).end, "lost", "a pickup must not guarantee a win");
      extraClears += moving.length - stationary.length;
    }
    assert.ok(extraClears > 0, "collecting crates should improve mean waves cleared with " + run);
  }
});

test("a time limit is distinct from a clear or a loss", () => {
  const run = play("move", 1, 42, 4, 1);
  assert.equal(run.length, 1);
  assert.equal(run[0].end, "timeout");
  assert.ok(run[0].kills < run[0].total);
  assert.throws(() => play("unknown", 1, 42), /Unknown profile/);
});
