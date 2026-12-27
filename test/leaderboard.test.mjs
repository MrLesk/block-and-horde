import test from "node:test";
import assert from "node:assert/strict";
import { localSignalWorker, scoreDatabase } from "./signal-worker.mjs";
import { recordGame, newRun, validScore } from "../worker/leaderboard.ts";
import { Game } from "../src/game.ts";
import { PlayerNames } from "../src/names.ts";
import { finish } from "../src/results.ts";

async function setup(t) {
  const { worker } = await localSignalWorker();
  t.after(() => worker.dispose());
  const db = await scoreDatabase(worker);
  const origin = (await worker.ready).origin;
  const url = origin + "/api/leaderboard";
  const post = (body, from = origin, target = body ? url : origin + "/api/run") =>
    fetch(target, {
      method: "POST",
      headers: { origin: from, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
  const read = async () => {
    const r = await fetch(url);
    assert.equal(r.status, 200);
    return r.json();
  };
  const exit = (body, from) => post(body, from, origin + "/api/exit");
  return { db, post, read, origin, exit };
}
const sample = { wave: 1, kills: 5, ticks: 60, roster: [[1, "Nova"]] };
test("tab exits require a signed solo game, a valid score and a specific reload attempt", async (t) => {
  const { post, read, exit, origin } = await setup(t);
  const { ticket } = await (await post(null)).json();
  const data = { ticket, attempt: 1, score: sample };
  assert.equal((await fetch(origin + "/api/exit")).status, 405);
  assert.equal((await exit(data, "https://other.invalid")).status, 403);
  assert.equal((await exit({ ...data, ticket: "wrong" })).status, 403);
  for (const attempt of [undefined, -1, 0, 0.5, "1", Number.MAX_SAFE_INTEGER + 1])
    assert.equal((await exit({ ...data, attempt })).status, 400);
  for (const score of [null, { wave: 0 }, { ticks: 0 }, { kills: 39 }, { roster: [[2, "Guest"]] }])
    assert.equal((await exit({ ...data, score: score && { ...sample, ...score } })).status, 400);
  assert.equal((await exit(data)).status, 204);
  assert.deepEqual(await read(), []);
  assert.equal((await exit({ ticket, attempt: 1 })).status, 204);
  assert.deepEqual(await (await post({ ticket, score: { ...sample, kills: 10 } })).json(), { place: 1 });
  assert.equal((await read())[0].kills, 10);
});
test("solo start receipts, score limits and idempotent finish", async (t) => {
  const { db, post, read } = await setup(t);
  assert.deepEqual(await read(), []);
  assert.equal((await post(null, "https://other.invalid")).status, 403);
  const r = await post(null);
  assert.equal(r.status, 200);
  const { ticket } = await r.json();
  assert.ok(ticket);
  assert.equal((await post({ ticket: "x" + ticket, score: sample })).status, 403);
  for (const score of [
    { ...sample, kills: 39 },
    { ...sample, wave: 2 },
    { ...sample, ticks: 30000 },
    { ...sample, roster: [[2, "X"]] },
    {
      ...sample,
      roster: [
        [1, "X"],
        [2, "Y"],
      ],
    },
  ])
    assert.equal((await post({ ticket, score })).status, 400);
  const signed = { ticket, score: sample };
  assert.equal((await post({ ...signed, other: "=".repeat(1300) })).status, 413);
  assert.equal((await post(signed, "https://other.invalid")).status, 403);
  for (const score of [sample, { ...sample, kills: 20 }])
    assert.deepEqual(await (await post({ ticket, score })).json(), { place: 1 });
  assert.deepEqual(await read(), [{ host: "Nova", players: 1, wave: 1, kills: 5, seconds: 2 }]);
  assert.equal(await db.prepare("SELECT count(*) FROM games").first("count(*)"), 1);
});

test("store the final team once, including unseen players, and return no private names or IDs", async (t) => {
  const { db, read } = await setup(t);
  const names = new PlayerNames();
  names.set(1, "Left");
  names.set(2, "Guest", "Frost");
  names.set(3, "Current", "Nova");
  names.set(4, "", "Bolt");
  const g = new Game([3]); // A camera may contain only one player.
  const result = finish({ ...g.w, ...sample, tick: 60 }, [2, 3, 4], names, "");
  assert.deepEqual(result.roster, [
    [2, "Guest"],
    [3, "Current"],
    [4, ""],
  ]);
  const members = new Set([2, 3, 4]);
  const run = newRun();
  const write = (roster) => recordGame(db, run, { ...result, roster }, 3, members, 4);
  for (const roster of [
    [],
    [[2, "Guest"]],
    [
      [3, "X"],
      [1, "Left"],
    ],
    [
      [3, "X"],
      [3, "Y"],
    ],
  ])
    assert.equal(await write(roster), undefined);
  assert.equal(await write(result.roster), 1);
  assert.deepEqual(JSON.parse(await db.prepare("SELECT roster FROM games").first("roster")), result.roster);
  assert.deepEqual(await read(), [{ host: "Current", players: 3, wave: 1, kills: 5, seconds: 2 }]);
  assert.equal(validScore({ ...sample, wave: 2, kills: 64 }, 4000, 1), false, "too early to clear wave one");
  assert.equal(validScore({ ...sample, wave: 2, kills: 64, ticks: 300 }, 10000, 1), true);
  assert.equal(validScore({ ...sample, wave: 2, kills: 100, ticks: 300 }, 10000, 1), false);
  assert.equal(validScore({ ...sample, wave: 2, kills: 100 }, 4000, 2), true);
});

test("keep the best 1,000 in one database and publish only 100, even during concurrent finishes", async (t) => {
  const { db, read } = await setup(t);
  await db
    .prepare(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<1000)
    INSERT INTO games(run,wave,kills,seconds,host,players,roster,finished)
    SELECT 'old'||i,1,5,45,'Game'||i,1,'[[1,"guest"]]',0 FROM n`,
    )
    .run();
  const record = (name, kills, wave = 1) =>
    recordGame(
      db,
      { ...newRun(), started: Date.now() - 10000 },
      { ...sample, wave, kills, ticks: 300, roster: [[1, name]] },
      1,
      new Set([1]),
      1,
    );
  assert.equal(await record("Late tie", 5), 0);
  assert.equal(await record("Low", 1), 0);
  await Promise.all([record("First", 38, 2), record("Second", 38), record("Third", 21)]);
  const rows = await read();
  assert.equal(rows.length, 100);
  assert.deepEqual(
    rows.slice(0, 4).map((r) => r.host),
    ["First", "Second", "Third", "Game1"],
  );
  assert.equal(rows[99].host, "Game97");
  assert.equal(await db.prepare("SELECT count(*) AS n FROM games").first("n"), 1000);
  assert.equal(await db.prepare("SELECT count(*) AS n FROM games WHERE id>=998 AND id<=1000").first("n"), 0);
  assert.equal(
    await db.prepare("SELECT count(*) AS n FROM games WHERE host IN ('Low','Late tie')").first("n"),
    0,
  );
});
