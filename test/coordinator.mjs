import assert from "node:assert/strict";
import { chromium, webkit, firefox } from "playwright";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { serve } from "../scripts/serve.mjs";
import { Game, TURRET, CX, CY, COLS, coord } from "../src/game.ts";
import { tileAt } from "./build-rows.mjs";
import { WINDOW } from "../src/regions/journal.ts";

assert.ok(!process.env.SIGNAL_URL && !process.env.STUN_URL, "Use only local signaling");
const engine = process.env.BROWSER ?? "chromium";
const server = await serve({ test: true, port: 0 });
const url = "http://127.0.0.1:" + server.address().port + "/";
const browser = await { chromium, webkit, firefox }[engine].launch({
  executablePath: process.env[engine.toUpperCase() + "_PATH"],
  timeout: 20000,
});
const errors = [];
const click = (p, action) => p.click('[data-act="' + action + '"]:visible');
async function page(address = url, mode = "normal") {
  const p = await browser.newPage({ viewport: { width: 900, height: 640 } });
  p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript((mode) => {
    try {
      localStorage.setItem("bh-mute", "yes");
    } catch {}
    if (mode === "absent") Object.defineProperty(window, "Worker", { value: undefined });
    if (mode === "denied")
      window.Worker = class {
        constructor() {
          throw new DOMException("Worker disabled", "SecurityError");
        }
      };
    if (mode === "no-url")
      URL.createObjectURL = () => {
        throw new DOMException("URL disabled", "SecurityError");
      };
    if (mode === "no-start")
      window.Worker = class {
        terminate() {
          window.stopped = (window.stopped || 0) + 1;
        }
      };
  }, mode);
  if (mode === "policy")
    await p.route(url, (route) =>
      route.fetch().then((response) =>
        route.fulfill({
          response,
          headers: { ...response.headers(), "content-security-policy": "worker-src 'none'" },
        }),
      ),
    );
  await p.goto(address);
  return p;
}
async function host(mode = "normal") {
  const p = await page(url, mode);
  await click(p, "coop");
  await click(p, "host");
  const invite = await p.locator("#invite").inputValue();
  await click(p, "start");
  await p.waitForFunction(() => lab.view === "game" && lab.game?.w.tick >= 3);
  assert.equal(await p.evaluate(() => !!lab.room.regions.runtime.thread), mode === "normal");
  return { p, invite };
}
async function leave(p) {
  await click(p, "pause");
  await click(p, "home");
  await p.locator("#home").waitFor();
  await p.waitForFunction(() => !window.lab?.room);
  if (engine === "chromium") {
    const until = Date.now() + 2000;
    while (p.workers().length && Date.now() < until) await p.waitForTimeout(20);
    assert.equal(p.workers().length, 0, "orphan worker after leaving the room");
  }
  await p.close();
}

async function blockedPage(mode) {
  const { p } = await host(mode);
  const ticks = await p.evaluate(async () => {
    const rt = lab.room.regions.runtime;
    const tick = async () => (rt.audit ? (await rt.audit()).live.w.tick : rt.sector.w.tick);
    const before = await tick();
    const until = performance.now() + 400;
    // Simulate a long layout or paint on the UI thread, not network delay.
    while (performance.now() < until) {}
    return (await tick()) - before;
  });
  assert.ok(mode === "normal" ? ticks >= 8 : ticks === 0, "clock progress during a blocked page: " + ticks);
  await click(p, "pause");
  await click(p, "restart");
  await p.waitForFunction(() => lab.view === "game" && lab.game.w.tick > 2);
  assert.equal(await p.evaluate(() => !!lab.room.regions.runtime.thread), mode === "normal");
  if (engine === "chromium") assert.equal(p.workers().length, Number(mode === "normal"));
  await leave(p);
  console.log("PASS", mode, "during a 400 ms page stall", ticks, "steps, restart and cleanup");
}
async function startup(mode) {
  const { p } = await host(mode);
  if (mode === "no-start") assert.equal(await p.evaluate(() => window.stopped), 1);
  await leave(p);
  console.log("PASS", mode, "startup falls back to the same runtime");
}
async function cancelBoot() {
  const p = await page(url, "no-start");
  await click(p, "coop");
  await click(p, "host");
  await click(p, "start");
  await p.waitForFunction(() => lab.room?.regions.starting);
  const cancelled = await p.evaluate(async () => {
    const r = lab.room.regions;
    const pending = r.boot.ready;
    r.reset();
    await pending;
    return [window.stopped, r.phase, r.starting, !!r.runtime, !!r.locked];
  });
  assert.deepEqual(cancelled, [1, "idle", false, false, false]);
  await p.close();
  console.log("PASS cancelling an assignment during startup terminated the pending worker");
}
async function wake() {
  const { p } = await host();
  const before = await p.evaluate(() => {
    const r = lab.room.regions;
    // Both sides went to sleep. The first page timer sees a stale report
    // but the worker is healthy and can respond to a probe.
    r.runtime.lastReply = performance.now() - 6000;
    r.clock();
    return { epoch: r.epoch, tick: lab.game.w.tick, probe: !!r.runtime?.watchdog };
  });
  assert.ok(before.probe);
  await p.waitForFunction((tick) => lab.game.w.tick >= tick + 34, before.tick);
  assert.ok(
    await p.evaluate((epoch) => {
      const r = lab.room.regions;
      return r.epoch === epoch && !!r.runtime.thread && !r.runtime.watchdog;
    }, before.epoch),
  );
  await leave(p);
  console.log("PASS a slow heartbeat did not displace a healthy coordinator");
}

async function stalledOwner() {
  const { p, invite } = await host();
  const guest = await page(invite);
  await guest.click("[data-act=ready]");
  await guest.waitForFunction(() => lab.room?.regions.runtime?.stats.replicated > 5);
  const { delta, epoch, tick, stalls } = await p.evaluate(async () => {
    const region = lab.room.regions,
      rt = region.runtime;
    const before = (await rt.audit()).live.w.tick;
    const until = performance.now() + 700;
    // The guest is healthy. During this stall the page cannot forward
    // records to the guest or deliver new receipts to the area clock.
    while (performance.now() < until) {}
    const tick = (await rt.audit()).live.w.tick;
    return { delta: tick - before, epoch: region.epoch, tick, stalls: rt.stats.stalls };
  });
  assert.ok(delta >= WINDOW / 2 && delta <= WINDOW && stalls > 0, "bounded progress: " + delta);
  for (const tab of [p, guest]) {
    await tab.waitForFunction((tick) => lab.game?.w.tick > tick + 10, tick);
    assert.equal(await tab.evaluate(() => lab.room.regions.epoch), epoch);
  }
  await click(p, "pause");
  const saved = await Promise.all(
    [p, guest].map(async (tab) => {
      await tab.waitForFunction(() => lab.room.regions.paused && lab.room.regions.runtime.settled);
      return tab.evaluate(async () => (await lab.room.regions.runtime.audit()).copies[0]);
    }),
  );
  assert.ok(saved[0]?.index > 0);
  assert.deepEqual(saved[0], saved[1]);
  await guest.close();
  await p.close();
  console.log("PASS the owner stopped after", delta, "steps without receipts, then both copies agreed");
}
async function loss(silent) {
  const { p, invite } = await host();
  const guest = await page(invite, "absent");
  await guest.click("[data-act=ready]");
  await guest.waitForFunction(() => lab.game?.viewOnly && lab.room.regions.runtime?.stats.replicated > 5);
  await guest.waitForFunction(() => lab.game?.w.wave === 1 && lab.room.regions.runtime?.totals.count === 2);
  const before = await p.evaluate((silent) => {
    const a = lab.room.regions;
    const result = { tick: lab.game.w.tick, epoch: a.epoch };
    // Crash the active simulation, keeping both browsers and links open.
    const worker = a.runtime.thread;
    worker.terminate();
    if (!silent) worker.dispatchEvent(new ErrorEvent("error", { cancelable: true }));
    return result;
  }, silent);
  await p.waitForFunction(({ tick, epoch }) => {
    const a = lab.room?.regions;
    return a?.running && a.epoch > epoch && lab.game?.w.tick > tick + 10;
  }, before);
  for (const tab of [p, guest]) {
    assert.ok(
      await tab.evaluate(
        () =>
          !lab.room.regions.runtime.thread &&
          lab.game.w.wave === 1 &&
          lab.room.regions.runtime.totals.count === 2,
      ),
    );
  }
  await guest.close();
  await p.close();
  console.log("PASS mixed room recovered from the other browser after", silent ? "a silent stop" : "a crash");
}
async function turret() {
  const p = await page();
  await click(p, "coop");
  await click(p, "host");
  const guest = await page(await p.locator("#invite").inputValue());
  await click(guest, "ready");
  await p.waitForFunction(() => lab.room.participants.length === 2 && !lab.room.unready.size);
  const ids = await p.evaluate(() => lab.room.participants);
  const builder = await guest.evaluate(() => lab.room.id);
  const g = new Game(ids, 518);
  const w = g.w;
  Object.assign(w, { wave: 9, spawning: 2, countdown: 9999 });
  const collector = w.players.find((a) => a.id === builder);
  w.crates.push({ x: collector.x, y: collector.y, end: w.tick + 300 });
  g.spawnAt(CX + 3 + (CY - 7) * COLS, w.nextId++, w.spawned++, 0);
  w.zombies[0].delay = 999;
  await p.evaluate((w) => lab.launch(w), w);
  for (const tab of [p, guest])
    await tab.waitForFunction(() => lab.game?.viewOnly && lab.controls.cleared === 8 && lab.game.w.tick > 10);
  await guest.keyboard.down("d");
  await guest.waitForFunction(() => lab.game.w.players.find((a) => a.id === lab.room.id).turrets === 1);
  await guest.keyboard.up("d");
  await guest.keyboard.press("b");
  await guest.keyboard.press("5");
  await guest.waitForFunction(() => document.getElementById("item").textContent === "Turret");
  const { x, y } = await tileAt(guest, 3, -4, { x: coord(CX), y: coord(CY) });
  await guest.mouse.click(x, y);
  for (const tab of [p, guest]) {
    await tab.waitForFunction(() => lab.arena.turretAim.size && lab.game.w.kills === 1);
    const tower = await tab.evaluate((slot) => lab.game.w.walls.find((a) => a.kind === slot), TURRET);
    assert.deepEqual([tower.x, tower.y, tower.who, tower.hp], [CX + 3, CY - 4, builder, 24]);
  }
  for (const [tab, count] of [[p, 0], [guest, 1]]) {
    const me = await tab.evaluate(() => lab.game.w.players.find((a) => a.id === lab.room.id));
    assert.deepEqual([me.turrets, me.looted, me.kills], [0, count, count]);
  }
  await guest.close();
  await p.close();
  console.log("PASS both co-op cameras saw the guest’s turret fire over the starting barricade");
}
async function offline() {
  const p = await page(pathToFileURL(resolve("dist/index.html")).href);
  assert.equal(await p.evaluate(() => "lab" in window), false);
  await click(p, "solo");
  await p.locator("#hud.opening").waitFor();
  assert.equal(p.workers().length, 0, "solo play should not create a coordinator");
  await click(p, "pause");
  await click(p, "home");
  await p.locator("#home").waitFor();
  await click(p, "coop");
  await click(p, "host");
  await click(p, "start");
  await p.locator("#hud.opening").waitFor();
  if (engine === "chromium") assert.equal(p.workers().length, 1);
  await p.waitForFunction(() => document.getElementById("left").textContent === "38 left");
  assert.ok(await p.locator("#skip").isHidden());
  await leave(p);
  console.log("PASS standalone release ran a co-op game from a file URL");
}
try {
  for (const mode of ["normal", "absent"]) await blockedPage(mode);
  for (const mode of ["denied", "policy", "no-url", "no-start"]) await startup(mode);
  await cancelBoot();
  await wake();
  await stalledOwner();
  await loss(false);
  await loss(true);
  await turret();
  await offline();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  server.close();
}
