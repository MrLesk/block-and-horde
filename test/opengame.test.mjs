import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import { WebSocket } from "ws";
import { GAME_VERSION } from "../src/version.ts";
import { localSignalWorker, scoreDatabase } from "./signal-worker.mjs";

const gameOrigin = "https://our-game.opengamesandbox.com";

test("only this game's exact OpenGame origin can use the room and score services across sites", async (t) => {
  const { worker } = await localSignalWorker(false, undefined, { gameOrigin });
  t.after(() => worker.dispose());
  await scoreDatabase(worker);
  const { origin } = await worker.ready;
  const signal = (from) =>
    new WebSocket(origin.replace("http:", "ws:") + "/signal?room=TST234&role=host&v=" + GAME_VERSION, {
      origin: from,
    });
  const start = (from) => fetch(origin + "/api/run", { method: "POST", headers: { Origin: from } });
  const preflight = (from) =>
    fetch(origin + "/api/leaderboard", {
      method: "OPTIONS",
      headers: {
        Origin: from,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type",
      },
    });
  for (const from of [
    "null",
    "https://another-game.opengamesandbox.com",
    gameOrigin + ".example.org",
    gameOrigin + ":8443",
    gameOrigin.replace("https:", "http:"),
  ]) {
    const [, res] = await once(signal(from), "unexpected-response");
    res.resume();
    assert.equal(res.statusCode, 403);
    assert.equal((await start(from)).status, 403);
    assert.equal((await preflight(from)).headers.get("Access-Control-Allow-Origin"), null);
  }
  const allowed = (response) => {
    assert.equal(response.headers.get("Access-Control-Allow-Origin"), gameOrigin);
    assert.equal(response.headers.get("Access-Control-Allow-Credentials"), null);
    assert.match(response.headers.get("Vary"), /origin/i);
  };
  const options = await preflight(gameOrigin);
  assert.equal(options.status, 204);
  allowed(options);
  assert.match(options.headers.get("Access-Control-Allow-Methods"), /POST/);
  assert.equal(options.headers.get("Access-Control-Allow-Headers").toLowerCase(), "content-type");
  const run = await start(gameOrigin);
  assert.equal(run.status, 200);
  allowed(run);
  const { ticket } = await run.json();
  const post = (path, data) =>
    fetch(origin + "/api/" + path, {
      method: "POST",
      headers: { Origin: gameOrigin, "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
  const bad = await post("leaderboard", { ticket: "wrong" });
  assert.equal(bad.status, 403);
  allowed(bad);
  const cancel = await post("exit", { ticket, attempt: 1 });
  assert.equal(cancel.status, 204);
  allowed(cancel);
  const score = { wave: 1, kills: 2, ticks: 30, roster: [[1, "Scout"]] };
  const saved = await post("leaderboard", { ticket, score });
  allowed(saved);
  assert.deepEqual(await saved.json(), { place: 1 });
  const board = await fetch(origin + "/api/leaderboard", { headers: { Origin: gameOrigin } });
  allowed(board);
  assert.equal((await board.json())[0].host, "Scout");
  const socket = signal(gameOrigin);
  const [message] = await once(socket, "message");
  socket.close();
  assert.equal(JSON.parse(message).type, "ready");
});
