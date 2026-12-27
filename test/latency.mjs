import { chromium } from "playwright";
import { serve } from "../scripts/serve.mjs";
import { bundle } from "../scripts/build.mjs";
import { instrument } from "./rtc.mjs";
import assert from "node:assert/strict";
const remote = process.argv.find((s) => s.startsWith("--site="))?.slice(7);
const relay = process.argv.includes("--relay");
assert.ok(!relay || remote, "TURN requires --site");
const server = remote ? null : await serve({ port: 0, test: "previous" });
const html = remote && (await bundle({ test: "previous", hosted: true }));
const browser = await chromium.launch();
const url = remote ? new URL("/", remote).href : "http://127.0.0.1:" + server.address().port + "/";
const errors = [];
const roundTrip = 240;
try {
  const [host, guest] = await Promise.all([browser.newPage(), browser.newPage()]);
  for (const p of [host, guest]) {
    p.on("pageerror", (err) => errors.push(err.message));
    p.setDefaultTimeout(remote ? 32000 : 13000);
    if (remote) await p.route(url, (route) => route.fulfill({ contentType: "text/html", body: html }));
    await p.addInitScript(instrument, { relay, rtt: roundTrip, jitter: 0, audio: false });
  }
  await host.goto(url);
  await host.click("[data-act=coop]");
  await host.click("[data-act=host]");
  // Lose the first answer to exercise setup recovery with the same ID.
  await guest.addInitScript(() => {
    const send = WebSocket.prototype.send;
    let first = true;
    WebSocket.prototype.send = function (data) {
      if (first && JSON.parse(data).type === "answer") {
        first = false;
        return;
      }
      return send.call(this, data);
    };
  });
  await guest.goto(
    remote
      ? url + "#room=" + (await host.locator("#code").textContent())
      : await host.locator("#invite").inputValue(),
  );
  await guest.waitForFunction(() => lab.view === "lobby" && lab.room.registered);
  await guest.click("[data-act=ready]");
  assert.equal(await host.evaluate(() => lab.room.retries.get(2)), 1);
  async function checkRelay() {
    if (!relay) return;
    for (const p of [host, guest]) {
      const path = await p.evaluate(() => {
        const [link] = lab.room.peers.values();
        return link.pc.sctp.transport.iceTransport.getSelectedCandidatePair()?.local.type;
      });
      assert.equal(path, "relay");
    }
  }
  await checkRelay();
  await host.click("[data-act=start]");
  await host.click("#skip");
  await guest.waitForFunction(() => lab.game?.w.wave === 1);
  await guest.keyboard.press("2");
  await guest.mouse.move(890, 300);
  await guest.waitForFunction(() => lab.game.w.players[1].slot === 1);
  await guest.evaluate(() => {
    const { arena, room, game } = lab;
    const player = game.w.players[1];
    // Invalid text messages cannot enter the command stream.
    room.peers.get(1).channel.send('{"type":"input","command":null}');
    room.peers.get(1).channel.send('{"type":"member","id":43,"joined":true}');
    room.peers.get(1).channel.send('{"type":"pause","value":true}');
    const m = (window.observed = { shots: 0, started: performance.now() });
    const initial = player.x;
    const impact = arena.impact.bind(arena);
    arena.impact = (event, who) => {
      if (event.type === "fire" && event.who === room.id && !event.pellet) {
        m.shots++;
        m.firstFlash ??= performance.now() - m.started;
        m.ammoAtFlash ??= player.ammo;
      }
      impact(event, who);
    };
    const draw = arena.draw.bind(arena);
    arena.draw = (...args) => {
      const predicted = args.at(-2),
        now = performance.now() - m.started;
      if (predicted?.x > initial) m.firstVisible ??= now;
      if (player.x > initial) m.confirmedMovement ??= now;
      if (player.ammo < 60) m.confirmedShot ??= now;
      draw(...args);
    };
  });
  await guest.keyboard.down("KeyD");
  await guest.mouse.down();
  await guest.waitForFunction(() => observed.firstFlash && observed.firstVisible);
  await guest.mouse.up();
  await guest.keyboard.up("KeyD");
  await guest.waitForFunction(() => observed.confirmedMovement && observed.confirmedShot);
  await guest.waitForFunction(() => {
    const p = lab.game.w.players[1];
    return (
      p.walk === 0 && lab.prediction.player.x === p.x && lab.prediction.visual(performance.now()).x === p.x
    );
  });
  const result = await guest.evaluate(() => ({ ...observed, spent: 60 - lab.game.w.players[1].ammo }));
  assert.ok(result.firstVisible < roundTrip / 2 && result.firstFlash < roundTrip / 2);
  assert.ok(result.confirmedShot >= roundTrip - 5 && result.confirmedMovement >= roundTrip - 5);
  assert.equal(result.ammoAtFlash, 60);
  assert.equal(result.shots, result.spent);
  assert.equal(result.spent, 1);
  assert.ok(await host.evaluate(() => lab.game.w.players.length === 2 && lab.view === "game"));
  // A mid-match channel loss goes through the same bounded re-offer path.
  const began = performance.now();
  await host.evaluate(() => lab.room.peers.get(2).channel.close());
  await host.waitForFunction(() => lab.room.retries.get(2) === 2 && lab.room.peers.get(2)?.online);
  await guest.waitForFunction(() => lab.room.peers.get(1)?.online && lab.game.w.players[1]?.ammo === 59);
  result.reconnectMs = Math.round(performance.now() - began);
  await checkRelay();
  await host.keyboard.press("Escape");
  await guest.waitForFunction(() => lab.view === "waiting");
  assert.equal(await host.evaluate(() => lab.checksum), await guest.evaluate(() => lab.checksum));
  // Legitimate breaks spread across a run must not consume a lifetime limit.
  // Exercise this locally without repeatedly issuing public TURN credentials.
  if (!remote) {
    const snapshot = await host.evaluate(() => lab.game.w);
    for (let count = 3; count <= 6; count++) {
      await guest.evaluate(() => (window.oldLink = lab.room.peers.get(1)));
      await host.evaluate(() => lab.room.peers.get(2).channel.close());
      await host.waitForFunction(
        (n) => lab.room.retries.get(2) === n && lab.room.peers.get(2)?.online,
        count,
      );
      await guest.waitForFunction(() => {
        const link = lab.room?.peers.get(1);
        return link !== oldLink && link?.standbySent && lab.view === "waiting";
      });
      assert.deepEqual(await guest.evaluate(() => lab.game.w), snapshot);
      assert.equal(await host.evaluate(() => lab.room.attempts.size), 0);
    }
    console.log("PASS five mid-game reconnects kept the same player and supplies");
  }
  assert.deepEqual(errors, []);
  console.log(
    "PASS missing answer, immediate guest feedback, one confirmed shot, reconnect and exact world match",
    result,
  );
} finally {
  await browser.close();
  server?.close();
}
