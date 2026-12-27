import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanName, PlayerNames } from "../src/names.ts";

test("names are optional, single-line and capped even for incoming network values", () => {
  for (const empty of [null, 1, [], {}, "  ", "\u202E\u200B", "\u0301"]) assert.equal(cleanName(empty), "");
  assert.equal(cleanName("  Zoe\u0308  \n Fox   "), "Zoë Fox");
  assert.equal(cleanName("Pat\u202Easy"), "Patasy");
  assert.equal(cleanName("123456789012345678901"), "12345678901234567890");
  assert.equal(cleanName("Team-Mate_1234567890"), "Team-Mate_1234567890");
  assert.equal(cleanName("小林 🐙"), "小林 🐙");
  assert.equal(cleanName("<b>"), "b");
});

test("duplicates and default tags stay distinct and a cleared name is removed from snapshots", () => {
  const team = new PlayerNames();
  assert.ok(team.set(1, "Alex"));
  assert.equal(team.set(1, " Alex "), false);
  assert.equal(team.label(1), "Alex");
  team.set(3, "alex");
  assert.equal(team.label(1), "Alex #1");
  assert.equal(team.label(3), "alex #3");
  team.set(3, "   ");
  assert.equal(team.label(1), "Alex");
  assert.equal(team.label(3), "");
  assert.deepEqual(team.snapshot(), [[1, "Alex"]]);
  team.set(2, "P1");
  assert.equal(team.label(2), "P1 #2");
});

test("new arrivals and rejoining players see only the current roster's names", () => {
  const team = new PlayerNames();
  team.set(2, "Pat");
  team.restore([[1, "Ash"], [2, "Old"], [3, "  New  "], null, [4, {}]], [1, 3, 4]);
  assert.deepEqual(team.snapshot(), [
    [1, "Ash"],
    [3, "New"],
  ]);
  team.restore(undefined, [1]);
  assert.equal(team.label(1), "");
});

test("survivors work without names and follow the same roster through joins and departures", () => {
  const team = new PlayerNames();
  assert.ok(team.set(1, "", "Nova"));
  assert.equal(team.label(1), "");
  assert.equal(team.set(1, "", "Nova"), false);
  team.set(2, "Alex", "Blaze");
  team.set(3, "alex", "Bolt");
  team.set(3, "alex", "Scout");
  assert.equal(team.label(2), "Alex #2");
  const original = team.snapshot();
  assert.deepEqual(original, [[1, "", "Nova"], [2, "Alex", "Blaze"], [3, "alex", "Scout"]]);
  team.restore(original, [1, 2]);
  assert.equal(team.preset(1), "Nova");
  assert.equal(team.label(2), "Alex");
  assert.equal(team.preset(3), undefined);
  team.set(2, "", "Blaze");
  team.set(1, "");
  assert.deepEqual(team.snapshot(), [[2, "", "Blaze"]]);
  team.set(2, "");
  assert.deepEqual(team.snapshot(), []);
});

test("unknown survivor values cannot select a sprite or affect names", () => {
  const team = new PlayerNames();
  for (const bad of [null, 1, -3, 500, true, [], ["Bolt"], {}, "__proto__", "toString", "constructor", "Other"]) {
    team.restore([[1, "Gale", bad], [2, "", bad]], [1, 2]);
    assert.deepEqual(team.snapshot(), [[1, "Gale"]]);
    assert.equal(team.preset(1), undefined);
  }
});
