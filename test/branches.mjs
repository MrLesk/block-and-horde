import assert from "node:assert/strict";
import { chromium } from "playwright";
import { serve } from "../scripts/serve.mjs";

const server = await serve({ port: 0, test: "previous" });
const browser = await chromium.launch();
const url = "http://127.0.0.1:" + server.address().port + "/";
const errors = [];
async function tab(name) {
  const page = await browser.newPage({ viewport: { width: 920, height: 610 } });
  page.setDefaultTimeout(16000);
  page.on("pageerror", (err) => errors.push(err.message));
  await page.addInitScript((name) => {
    localStorage.setItem("bh-mute", "yes");
    localStorage.setItem("bh-name", name);
  }, name);
  return page;
}
try {
  const host = await tab("One");
  await host.goto(url);
  await host.click("[data-act=coop]");
  await host.click("[data-act=host]");
  const invite = await host.locator("#invite").inputValue();
  await host.evaluate(() => (lab.room.directLimit = 2));
  const clients = new Map([[1, host]]);
  async function guest(name) {
    const page = await tab(name);
    await page.goto(invite);
    await page.click("[data-act=ready]");
    await page.waitForFunction(() => ["lobby", "game", "waiting"].includes(lab.view));
    const id = await page.evaluate(() => lab.room.id);
    clients.set(id, page);
    return page;
  }
  await guest("Two");
  await guest("Three");
  const child = await guest("Four");
  await guest("Five");
  await host.waitForFunction(() => document.querySelector("#players")?.textContent === "5 players ready");
  assert.equal(await host.locator("#lobby-route, .mate").count(), 0);
  assert.equal(await host.evaluate(() => lab.room.peers.size), 2);
  const flow = await host.evaluate(() => [...lab.room.branches.parent]);
  assert.equal(flow.length, 2);
  const via = flow.find(([id]) => id === 4)[1];
  await child.fill("#player-name", "River");
  await child.press("#player-name", "Enter");
  await host.waitForFunction(() => lab.room.names.label(4) === "River");
  await host.click("[data-act=start]");
  await child.waitForFunction(() => lab.view === "game");
  await child.keyboard.down("KeyD");
  await host.waitForFunction(() => lab.game.w.players.find((p) => p.id === 4).walk > 0);
  await child.keyboard.up("KeyD");
  await host.click("#skip");
  await child.waitForFunction(() => lab.game.w.wave === 1);
  await child.keyboard.press("2");
  await child.mouse.move(890, 300);
  await child.mouse.down();
  await host.waitForFunction(() => lab.game.w.players.find((p) => p.id === 4).ammo < 57);
  await child.mouse.up();
  const late = await guest("Late");
  await host.waitForFunction(() => lab.game.w.peak === 6);
  assert.equal(await late.evaluate(() => lab.room.names.label(4)), "River");
  // A single broken copy must be repaired without resetting its neighbours.
  await child.evaluate(() => {
    lab.game.w.players[0].barricades += 2000;
  });
  await child.waitForFunction(() => lab.game.w.players[0].barricades < 2000);
  await host.keyboard.press("Escape");
  await child.waitForFunction(() => lab.view === "waiting");
  const before = await host.evaluate(() => ({ ...lab.game.w.players.find((p) => p.id === 4) }));
  await clients.get(via).close();
  clients.delete(via);
  await host.waitForFunction(() => lab.game.w.players.length === 5 && !lab.room.recovering.size);
  await child.waitForFunction(() => lab.game.w.players.length === 5 && lab.room.peers.get(1)?.online);
  const after = await child.evaluate(() => ({
    player: lab.game.w.players.find((p) => p.id === 4),
    id: lab.room.id,
    name: lab.room.names.label(4),
    peak: lab.game.w.peak,
  }));
  assert.deepEqual(after, { player: before, id: 4, name: "River", peak: 6 });
  await host.click('[data-act="resume"]');
  await child.waitForFunction(() => lab.view === "game");
  await child.keyboard.down("KeyS");
  await host.waitForFunction((y) => lab.game.w.players.find((p) => p.id === 4).y !== y, before.y);
  await child.keyboard.up("KeyS");
  await host.keyboard.press("Escape");
  const hash = await host.evaluate(() => lab.checksum);
  for (const p of clients.values()) {
    await p.waitForFunction(() => ["waiting", "pause"].includes(lab.view));
    assert.equal(await p.evaluate(() => lab.checksum), hash);
  }
  await child.close();
  await host.waitForFunction(() => lab.game.w.players.length === 4);
  await host.click("[data-act=restart]");
  await late.waitForFunction(() => lab.game?.w.wave === 0 && lab.game.w.players.length === 4);
  assert.equal(await late.evaluate(() => lab.room.names.label(4)), "");
  assert.deepEqual(errors, []);
  console.log(
    "PASS browser forwarding, join during combat, targeted resync, helper departure, player identity, pause, restart",
  );
} finally {
  await browser.close();
  server.close();
}
