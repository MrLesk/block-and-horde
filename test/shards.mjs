// A real browser room. Interrupt just the work link without stopping input
// or the game clock. Then lose the hub and confirm the next star does work.
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { serve } from "../scripts/serve.mjs";
const webkitMode = process.env.BROWSER === "webkit";
const browser = webkitMode
  ? await webkit.launch({ executablePath: process.env.WEBKIT_PATH })
  : await chromium.launch();
const server = await serve({ port: 0, test: "previous" });
const url = "http://127.0.0.1:" + server.address().port + "/";
const errors = [],
  players = new Map();
let invite;
async function join() {
  const p = await browser.newPage({ viewport: { width: 980, height: 680 } });
  p.setDefaultTimeout(18000);
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(invite ?? url);
  if (!invite) {
    await p.click("[data-act=coop]");
    await p.click("[data-act=host]");
    await p.waitForFunction(() => lab.room?.ready);
    await p.evaluate(() => (lab.room.directLimit = 4));
    invite = await p.locator("#invite").inputValue();
  } else {
    await p.click("[data-act=ready]");
    await p.waitForFunction(() => lab.room?.registered && !lab.room.socket);
  }
  players.set(await p.evaluate(() => lab.room.id), p);
  return p;
}
async function inspect(p) {
  return p.evaluate(() => ({
    id: lab.room?.id,
    host: lab.room?.host,
    term: lab.room?.term,
    tick: lab.game?.w.tick,
    view: lab.view,
    sharding: lab.room?.sharding,
    shards: lab.room?.placement.shards.report(),
    repairs: lab.room?.repairing,
    hash: lab.checksum,
    players: lab.game?.w.players.length,
  }));
}
async function agree(hub) {
  await hub.keyboard.press("Escape");
  await hub.waitForFunction(() => lab.view === "pause");
  const state = await inspect(hub);
  for (const p of players.values()) {
    await p.waitForFunction((hash) => lab.checksum === hash, state.hash);
    const copy = await inspect(p);
    assert.equal(copy.players, players.size);
    assert.equal(copy.sharding, true);
    assert.ok(!copy.repairs);
    if (p !== hub) assert.equal(await p.evaluate(() => !!lab.room.socket), false);
  }
  return state;
}
try {
  const host = await join();
  for (let i = 0; i < 5; i++) await join();
  // One direct neighbor is a player only. P6 has to use a helper.
  await players
    .get(5)
    .evaluate(() => Object.defineProperty(document, "hidden", { value: true, configurable: true }));
  await host.click("[data-act=start]");
  await host.click("#skip");
  await host.waitForFunction(
    () => lab.room.placement.shards.report().byOwner.filter(([, n]) => n > 20).length >= 2,
  );
  const a = await inspect(host);
  const roles = a.shards.byOwner.map(([id]) => id);
  assert.ok(roles.every((id) => id >= 2 && id <= 4));
  assert.equal(await host.evaluate(() => lab.room.branches.parent.has(6)), true);
  console.log("PASS direct, eligible spokes returned applied moves", a.shards.byOwner);
  const lost = a.shards.coordinators[0];
  const slow = players.get(lost);
  await slow.evaluate(() => (lab.room.sendShard = () => false));
  await host.waitForFunction(
    ([id, n]) => {
      const report = lab.room.placement.shards.report();
      return report.expired > n && !report.coordinators.includes(id);
    },
    [lost, a.shards.expired],
  );
  await slow.evaluate(() => Object.defineProperty(document, "hidden", { value: true, configurable: true }));
  await host.waitForFunction((n) => lab.game.w.tick > n + 45, a.tick);
  assert.ok((await inspect(host)).shards.applied > a.shards.applied);
  const afterLoss = await host.evaluate(() => lab.room.placement.report().liveAreas);
  assert.ok(![...afterLoss.owners, ...(afterLoss.east ?? [])].includes(lost));
  console.log("PASS stalled spoke lost its work while its player stayed in the game");
  await join();
  await host.keyboard.press("Shift+F8");
  await agree(host);
  await host.waitForFunction(() => !!document.querySelector("[data-act=placement]"));
  await host.click("[data-act=placement]");
  assert.equal(await host.locator("#area-map .tiles span").count(), 30);
  assert.match(await host.locator("#area-map").textContent(), /Moves applied/);
  await host.keyboard.press("Escape");
  await host.click("[data-act=resume]");
  await host.waitForFunction(() => lab.view === "game");
  await host.evaluate(() => lab.room.close());
  players.delete(1);
  await host.close();
  await Promise.all(
    [...players.values()].map((p) =>
      p.waitForFunction(() => lab.room?.term === 1 && lab.view === "game" && !lab.room.migrating),
    ),
  );
  const hubs = [];
  for (const p of players.values()) if ((await inspect(p)).host) hubs.push(p);
  assert.equal(hubs.length, 1);
  const next = hubs[0];
  await next.waitForFunction(() => lab.room.placement.shards.stats.applied >= 20);
  const b = await agree(next);
  assert.ok(b.shards.byOwner.every(([id]) => id !== 1 && id !== b.id));
  assert.equal(b.term, 1);
  assert.deepEqual(errors, []);
  console.log("PASS new hub assigned fresh work and all copies agreed", b.shards.byOwner);
  for (const p of players.values()) {
    if (p !== next)
      await p.evaluate(() => Object.defineProperty(document, "hidden", { value: true, configurable: true }));
  }
  await next.click("[data-act=resume]");
  await next.waitForFunction(() => lab.room.placement.latest.eligible === 0);
  const alone = await inspect(next);
  await next.waitForFunction((tick) => lab.game.w.tick > tick + 30, alone.tick);
  const local = await agree(next);
  assert.equal(local.shards.applied, alone.shards.applied);
  const fallback = await next.evaluate(() => lab.room.placement.report().liveAreas);
  assert.ok([...fallback.owners, ...(fallback.east ?? [])].every((id) => id === b.id));
  assert.deepEqual(errors, []);
  console.log("PASS the hub kept play in sync when no guests qualified");
} catch (error) {
  console.log(errors, await Promise.all([...players.values()].map(inspect)));
  throw error;
} finally {
  await browser.close();
  server.close();
}
