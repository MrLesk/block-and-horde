// Real page reloads. Test both signaling implementations, including a
// detached guest and a host whose guest must take over the running game.
import assert from "node:assert/strict";
import { pickTool } from "./pick-tool.mjs";
import { chromium, webkit } from "playwright";
import { serve } from "../scripts/serve.mjs";
import { bundle } from "../scripts/build.mjs";
import { localSignalWorker } from "./signal-worker.mjs";
import { FENCE_MS } from "../src/session.ts";

assert.ok(!process.env.SIGNAL_URL && !process.env.STUN_URL, "Use only local signaling");
const local = process.argv.includes("--local");
const server = local ? await serve({ port: 0, test: true }) : undefined;
const worker = local
  ? undefined
  : (await localSignalWorker(false, await bundle({ hosted: true, test: true }))).worker;
const origin = server ? "http://127.0.0.1:" + server.address().port : (await worker.ready).origin;
const engine = process.env.BROWSER === "webkit" ? webkit : chromium;
const browser = await engine.launch(engine === webkit ? { executablePath: process.env.WEBKIT_PATH } : {});
const errors = [],
  pages = [],
  starts = [],
  finishes = [];
const home = origin + "/";
async function page(address = home, mobile = false) {
  const p = await browser.newPage(
    mobile ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : {},
  );
  pages.push(p);
  p.setDefaultTimeout(14000);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (req) => {
    if (req.method() !== "POST") return;
    if (req.url().endsWith("/api/run")) starts.push(p);
    if (req.url().endsWith("/api/leaderboard")) finishes.push(p);
  });
  p.on("websocket", (ws) => {
    if (/token|secret|bh5\.|[0-9a-f]{8}-/.test(ws.url())) errors.push("seat key leaked to signaling URL");
    ws.on("framesent", ({ payload }) => {
      const type = JSON.parse(payload).type;
      if (type === "begin") starts.push(p);
      if (type === "finish") finishes.push(p);
    });
  });
  await p.goto(address);
  return p;
}
const click = (p, key) =>
  p
    .locator('[data-act="' + key + '"]:visible')
    .first()
    .click();
const view = (p, name) => p.waitForFunction((name) => window.lab?.view === name, name);
const live = (p) => p.waitForFunction(() => window.lab?.view === "game" && lab.game.w.tick > 2);
const settled = (p) =>
  p.waitForFunction(() => lab.room?.registered && !lab.room.socket && lab.room.regions.stable);
const state = (p) =>
  p.evaluate(() => {
    const w = lab.game.w,
      id = lab.room?.id ?? 1;
    const { x, y, health, barricades, fortified, spikes, blastWalls, ammo, grenades, kills, built } =
      w.players.find((p) => p.id === id);
    return {
      id,
      x,
      y,
      health,
      barricades,
      fortified,
      spikes,
      blastWalls,
      ammo,
      grenades,
      kills,
      built,
      wave: w.wave,
      fire: w.friendlyFire,
      slot: lab.controls.slot,
    };
  });
const sameMatch = (p, link) => {
  assert.equal(p.url(), link);
  assert.match(new URL(link).hash, /^#match=[A-Z2-9]{12}$/);
};
const reload = async (p, layer) => {
  const old = p.url();
  await p.reload();
  await view(p, layer);
  sameMatch(p, old);
  assert.equal(await p.evaluate(() => sessionStorage.getItem("bh-return")), null);
};
try {
  const a = await page();
  await click(a, "solo");
  await live(a);
  const solo = a.url();
  sameMatch(a, solo);
  assert.equal(new URL(solo).pathname, "/");
  await a.keyboard.press("2");
  await a.mouse.move(890, 330);
  await a.mouse.down();
  await a.waitForFunction(() => lab.game.w.players[0].ammo < 57);
  await a.mouse.up();
  await click(a, "pause");
  await click(a, "friendly");
  const alive = await state(a);
  const checksum = await a.evaluate(() => lab.checksum);
  await reload(a, "pause");
  assert.deepEqual(await state(a), alive);
  assert.equal(await a.evaluate(() => lab.checksum), checksum);
  if (worker) assert.equal(starts.length, 1);
  // A copied solo URL has no save and cannot replay a ranked match.
  const stranger = await page(solo);
  await view(stranger, "home");
  assert.equal(stranger.url(), home);
  await stranger.close();
  await click(a, "restart");
  await live(a);
  assert.notEqual(a.url(), solo);
  await reload(a, "game");
  await click(a, "pause");
  await click(a, "home");
  assert.equal(a.url(), home);
  console.log("PASS solo checkpoint, equipment, private tab, restart and menu");
  await click(a, "coop");
  await a.fill("#player-name", "Alex");
  await click(a, "survivor");
  await a.click('[data-preset="Scout"]');
  await a.click("#survivors form button");
  await click(a, "host");
  const invite = await a.locator("#invite").inputValue();
  assert.equal(a.url(), home);
  await click(a, "start");
  await live(a);
  const url = a.url();
  assert.equal(url.split("#")[0], invite);
  await click(a, "pause");
  await click(a, "friendly");
  const lone = await state(a);
  await reload(a, "pause");
  assert.deepEqual(await state(a), lone);
  await click(a, "resume");
  const b = await page(url, true);
  await b.click("[data-act=ready]");
  await live(b);
  await settled(b);
  assert.equal(
    await b.evaluate(() => lab.room.regions.runtime.worker),
    1,
    "first teammate needs a backup before playing",
  );
  sameMatch(b, url);
  assert.equal((await state(b)).id, 2);
  await click(b, "pause");
  await b.fill("#player-name", "Bee");
  await b.press("#player-name", "Enter");
  await click(b, "survivor");
  await b.tap('[data-preset="Bolt"]');
  await b.tap("#survivors form button");
  await click(b, "resume");
  await b.waitForFunction(() => lab.game?.w.wave === 1);
  await pickTool(b, 1);
  const pad = await b.locator("#attack").boundingBox();
  await b.mouse.move(pad.x + pad.width / 2, pad.y + pad.height / 2);
  await b.mouse.down();
  await b.mouse.move(pad.x + pad.width / 2, pad.y - 12);
  await b.waitForFunction(() => lab.game.w.players.find((p) => p.id === 2).ammo < 58);
  await b.mouse.up();
  await click(a, "pause");
  await view(b, "waiting");
  // Pause travels separately from the last camera updates. The worker's
  // final tick is the one the reloaded player must see.
  await a.waitForFunction(() => lab.room.regions.runtime?.settled);
  const tick = await a.evaluate(async () => (await lab.room.regions.runtime.audit()).live.w.tick);
  const first = await state(a),
    second = await state(b);
  assert.equal(first.fire, true);
  assert.ok(second.ammo < 60);
  await reload(b, "waiting");
  await settled(b);
  assert.equal(
    await b.evaluate(() => lab.room.regions.runtime.worker),
    1,
    "returning teammate needs a backup",
  );
  assert.deepEqual(await state(b), second);
  assert.equal(await b.evaluate(() => lab.game.w.tick), tick);
  await reload(a, "waiting");
  await settled(a);
  await view(b, "pause");
  assert.equal(await b.evaluate(() => lab.room.host), true);
  assert.deepEqual(await state(a), first);
  assert.deepEqual(await state(b), second);
  assert.equal(await a.evaluate(() => lab.game.w.tick), tick);
  assert.equal(await b.locator("#teammates bdi").textContent(), "Alex");
  assert.equal(await a.locator("#teammates bdi").textContent(), "Bee");
  for (const p of [a, b]) {
    assert.deepEqual(await p.evaluate(() => [lab.room.names.preset(1), lab.room.names.preset(2)]), ["Scout", "Bolt"]);
    assert.match(await p.getAttribute("#survivor", "title"), p === a ? /Scout/ : /Bolt/);
  }

  // The new host was originally P2. Let its authority expire with the
  // game paused so that every item and stat can be compared exactly.
  await b.evaluate(() => lab.room.heartbeat.stop());
  await view(b, "fail");
  await view(a, "pause");
  assert.equal(await b.locator("#heading").textContent(), "You’re no longer the host");
  await b.getByRole("button", { name: /^Rejoin as guest$/i }).click();
  await view(b, "waiting");
  await settled(b);
  sameMatch(b, url);
  assert.equal(await b.evaluate(() => lab.room.host), false);
  assert.deepEqual(await state(b), second);
  assert.deepEqual(await state(a), first);
  assert.deepEqual(await a.evaluate(() => lab.room.departures.snapshot()), []);
  assert.equal(await a.locator("#teammates bdi").textContent(), "Bee");
  console.log("PASS timed-out host rejoined as the same guest with their supplies and selected weapon");

  await reload(a, "waiting");
  await settled(a);
  await view(b, "pause");
  await click(b, "resume");
  await a.keyboard.down("KeyD");
  await a.waitForFunction((x) => lab.game.w.players.find((p) => p.id === 1).x > x + 6, first.x);
  await a.keyboard.up("KeyD");
  console.log("PASS lone host, live invite, guest and owner reload, host migration, names and inputs");
  const before = await b.evaluate(() => lab.game.w.tick);
  await reload(a, "game");
  await settled(a);
  assert.equal((await state(a)).id, 1);
  assert.ok(await a.evaluate((t) => lab.game.w.tick >= t, before));
  await click(b, "pause");
  await view(a, "waiting");
  await click(b, "restart");
  await live(a);
  await live(b);
  const next = b.url();
  assert.notEqual(next, url);
  sameMatch(a, next);
  assert.equal(next.split("#")[0], invite);
  if (worker) assert.equal(starts.length, 4, "reload must not issue a new score ticket");
  // A stale link in a new tab follows the live room, never the old seat.
  const friend = await page(url);
  await friend.click("[data-act=ready]");
  await live(friend);
  await settled(friend);
  sameMatch(friend, next);
  assert.equal((await state(friend)).id, 3);
  await click(friend, "pause");
  await click(friend, "home");
  assert.equal(friend.url(), home);
  await friend.close();
  await b.waitForFunction(
    () => lab.room.paths.size === 1 && lab.room.regions.stable && lab.room.regions.directory.seats.size === 2,
  );
  await click(b, "pause");
  await view(a, "waiting");
  await click(a, "home");
  assert.equal(a.url(), home);
  await b.waitForFunction(
    () => lab.room.paths.size === 0 && lab.room.regions.stable && lab.room.regions.soloWorld(),
  );
  const left = () => b.locator("#match-board tbody tr:has(small:text-is('Left')) bdi").allTextContents();
  assert.deepEqual(await left(), ["Alex", "P3"]);
  await reload(b, "pause");
  assert.deepEqual(await left(), ["Alex", "P3"]);
  if (process.argv.includes("--slow")) {
    // Let the reservation actually expire between pagehide and re-opening
    // the same address. This owner was originally the second player.
    await b.waitForFunction(
      () => lab.room.regions.stable && lab.room.regions.soloWorld()?.players[0]?.id === 2,
    );
    const last = await state(b);
    await b.goto(home + "?hold");
    await b.waitForTimeout(FENCE_MS + 450);
    await b.goto(next);
    await view(b, "pause");
    assert.equal(b.url(), home + new URL(next).hash);
    assert.deepEqual(await state(b), { ...last, id: 1 });
    await reload(b, "pause");
    assert.deepEqual(await state(b), { ...last, id: 1 });
    console.log("PASS lone player continued solo after the room expired");
  }
  await click(b, "home");
  await b.reload();
  await view(b, "home");
  assert.equal(b.url(), home);
  // Returning to the menu after the solo restart now ends a live wave.
  // Reloads and restarts themselves must never submit a result.
  assert.equal(finishes.length, worker ? 1 : 0);
  if (worker) assert.equal(finishes[0], a);

  // A guest taking over in the lobby must be able to start the game.
  await click(b, "coop");
  await click(b, "host");
  await a.goto(await b.locator("#invite").inputValue());
  await a.waitForFunction(() => window.lab?.room?.registered);
  await click(b, "home");
  await a.waitForFunction(() => lab.view === "lobby" && lab.room?.host);
  const code = await a.locator("#code").textContent();
  await click(a, "start");
  await live(a);
  // The results screen has no private seat to restore. Reloading it
  // closes the last host, while the same URL in a new tab is an invite.
  const finished = a.url();
  await a.waitForFunction(() => lab.game.w.wave === 1);
  await click(a, "pause");
  await a.evaluate(() => lab.room.regions.runtime.audit({ health: 0 }));
  await click(a, "resume");
  await view(a, "over");
  await a.reload();
  await view(a, "fail");
  assert.equal(await a.locator("#heading").textContent(), "Game ended");
  await click(a, "coop");
  await view(a, "coop");
  await a.fill("#join-code", code);
  await click(a, "join");
  await view(a, "fail");
  assert.equal(await a.locator("#heading").textContent(), "Game not found");
  await b.goto(finished);
  await view(b, "fail");
  assert.equal(await b.locator("#heading").textContent(), "Game not found");
  assert.match(await b.locator("#panel p").textContent(), /invite link or game code/);
  await click(b, "host");
  const replacement = await b.locator("#invite").inputValue();
  assert.notEqual(new URL(replacement).pathname, new URL(finished).pathname);
  assert.equal(new URL(replacement).hash, "");
  await click(b, "home");
  console.log("PASS a finished match reload is distinct from a new invite or a typed code");

  const challenge = await page(origin + "/beat/1", true);
  await challenge.setViewportSize({ width: 320, height: 568 });
  await view(challenge, "home");
  await click(challenge, "solo");
  await live(challenge);
  await reload(challenge, "game");
  await challenge.waitForFunction(() => lab.game.w.wave === 1);
  await challenge.evaluate(() => (lab.game.w.players[0].health = 0));
  await view(challenge, "over");
  assert.match(await challenge.locator("#panel").innerText(), /Reach wave 2 to win/);
  const share = challenge.locator("[data-act=challenge]");
  assert.ok(await share.evaluate((button) => button.getBoundingClientRect().bottom <= innerHeight));
  await click(challenge, "restart");
  await live(challenge);
  await challenge.evaluate(() => {
    lab.game.w.wave = 2;
    lab.game.w.players[0].health = 0;
  });
  await view(challenge, "over");
  assert.match(await challenge.locator("#panel").innerText(), /You beat wave 1!/);
  await challenge.evaluate(() => {
    Object.defineProperty(navigator, "share", { value: undefined });
    Object.defineProperty(navigator, "clipboard", { value: undefined });
  });
  await click(challenge, "challenge");
  assert.match(await challenge.getByLabel("Challenge link").inputValue(), /\/beat\/2$/);
  await click(challenge, "score");
  assert.match(await challenge.getByLabel("Game result").inputValue(), /Wave 2/);
  await click(challenge, "challenge");
  assert.equal(await challenge.locator(".result input").count(), 1);
  assert.match(await challenge.getByLabel("Challenge link").inputValue(), /\/beat\/2$/);
  assert.ok(
    await challenge.getByLabel("Challenge link").evaluate(
      (field) =>
        field.clientWidth > 200 && field.selectionStart === 0 && field.selectionEnd === field.value.length,
    ),
  );
  await click(challenge, "home");
  assert.equal(await challenge.locator("#solo-label").textContent(), "Play solo");
  console.log("PASS challenge target through reload, rematch, win and exit");
  assert.deepEqual(errors, []);
  console.log(
    "PASS active gameplay, shared rematch URL, explicit leave, clean reload",
    engine.name(),
    local ? "Node" : "Cloudflare",
  );
} catch (error) {
  for (const p of pages)
    if (!p.isClosed())
      console.error(
        p.url(),
        await p
          .evaluate(() => {
            const r = window.lab?.room;
            return [
              window.lab?.view,
              document.querySelector("#heading")?.textContent,
              r?.id,
              r?.term,
              r?.regions.phase,
              r?.regions.stats.reason,
              window.lab?.game?.w.tick,
            ];
          })
          .catch(() => null),
      );
  console.error(errors);
  throw error;
} finally {
  await browser.close();
  if (worker) await worker.dispose();
  if (server) {
    server.closeAllConnections();
    server.close();
  }
}
