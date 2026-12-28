import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { serve } from "../scripts/serve.mjs";

const server = await serve({ port: 0, test: true });
const url = "http://127.0.0.1:" + server.address().port + "/";
const engine = process.env.BROWSER === "webkit" ? webkit : chromium;
const browser = await engine.launch();
const errors = [];
const pages = [];
async function open(address = url, width = 980) {
  const page = await browser.newPage({ viewport: { width, height: width < 400 ? 640 : 740 } });
  page.on("pageerror", (e) => errors.push(e.message));
  pages.push(page);
  page.setDefaultTimeout(9000);
  await page.goto(address);
  return page;
}
const click = (p, key) =>
  p
    .locator('[data-act="' + key + '"]:visible')
    .first()
    .click();
const live = (p) => p.waitForFunction(() => window.lab?.view === "game" && lab.game.w.tick > 0);
const ready = (p, count) =>
  p.waitForFunction((text) => document.querySelector("#players")?.textContent === text, count);
const fighters = (p) => p.evaluate(() => lab.game.w.players.map((p) => p.id).sort((a, b) => a - b));
try {
  const host = await open();
  await click(host, "coop");
  await click(host, "host");
  const invite = await host.locator("#invite").inputValue();
  const first = await open(invite, 360);
  await first.locator('[data-act="ready"]').waitFor();
  assert.equal(await first.locator('[data-act="ready"]').textContent(), "Mark as ready");
  await first.fill("#player-name", "Fern");
  const second = await open(url, 320);
  await click(second, "coop");
  await second.getByRole("button", { name: "Back to main menu" }).click();
  await click(second, "coop");
  await second.fill("#player-name", "Alex");
  await second.fill("#join-code", await host.locator("#code").innerText());
  await click(second, "join");
  await ready(host, "1 of 3 ready");
  await ready(first, "1 of 3 ready");
  assert.equal(await first.locator("#player-name").evaluate((el) => document.activeElement === el), true);
  await click(first, "ready");
  await ready(host, "2 of 3 ready");
  await ready(second, "2 of 3 ready");
  assert.deepEqual(await host.locator("#lobby-guests li").allTextContents(), ["FernReady", "AlexNot ready"]);
  assert.match(await first.locator("#ready-status").innerText(), /You’re ready/);
  const ids = await Promise.all([host, first, second].map((p) => p.evaluate(() => lab.room.id)));
  await click(host, "start");
  await Promise.all([live(host), live(first)]);
  await second.getByText("The game has started.").waitFor();
  assert.equal(await second.evaluate(() => !!lab.game), false);
  assert.deepEqual(await fighters(host), ids.slice(0, 2));
  assert.equal(await second.locator('[data-act="ready"]').textContent(), "Join");
  await second.getByRole("button", { name: /^Join$/i }).click();
  await live(second);
  await host.waitForFunction(() => lab.game.w.players.length === 3);
  assert.deepEqual(await fighters(host), ids);
  await first.waitForFunction((id) => lab.room.names.get(id) === "Alex", ids[2]);
  console.log("PASS guest readiness, host list, start without everyone and immediate Join");

  const late = await open(invite);
  await late.getByText("The game has started.").waitFor();
  await late.getByRole("button", { name: "Back to main menu" }).click();
  await late.waitForFunction(() => lab.view === "home" && !lab.room);
  assert.equal(late.url(), url);
  await host.waitForFunction(() => lab.room.paths.size === 2);
  assert.deepEqual(await fighters(host), ids);
  assert.equal(await host.evaluate(() => lab.room.unready.size), 0);
  assert.equal(await host.evaluate(() => lab.room.departures.snapshot().length), 0);
  console.log("PASS leaving the joining screen keeps the match unchanged");

  const spectator = await open(invite);
  await spectator.getByText("The game has started.").waitFor();
  await spectator.waitForFunction(() => lab.room.registered);
  await click(host, "pause");
  await click(host, "home");
  await spectator.waitForFunction(() => lab.room.term > 0 && lab.view === "lobby");
  await spectator.getByText("The game has started.").waitFor();
  assert.equal(await spectator.evaluate(() => !!lab.game), false);
  await first.waitForFunction(() => lab.room.term && lab.room.regions.stable);
  assert.deepEqual(await fighters(first), ids.slice(1));
  await click(spectator, "ready");
  await spectator.waitForFunction(() => lab.view === "waiting");
  assert.deepEqual(await fighters(spectator), [2, 3, 5]);
  console.log("PASS a host change keeps waiting guests outside the match until Join");

  await click(late, "coop");
  await click(late, "host");
  const alone = await open(await late.locator("#invite").inputValue());
  await ready(late, "1 of 2 ready");
  await click(late, "start");
  await live(late);
  await alone.getByText("The game has started.").waitFor();
  await late.waitForFunction(() => lab.room.regions.stable);
  const match = late.url();
  await late.reload();
  await live(late);
  assert.equal(late.url(), match);
  await late.waitForFunction(() => lab.room?.unready.size === 1);
  assert.deepEqual(await fighters(late), [1]);
  await click(alone, "ready");
  await live(alone);
  assert.deepEqual(await fighters(alone), [1, 2]);
  console.log("PASS host reload with only waiting guests preserves the match and the Join button");

  await click(late, "pause");
  await click(late, "home");
  await click(late, "coop");
  await click(late, "host");
  const racing = await open(await late.locator("#invite").inputValue());
  await ready(late, "1 of 2 ready");
  await racing.getByRole("button", { name: "Back to main menu" }).click();
  await ready(late, "1 player ready");
  await racing.goto(await late.locator("#invite").inputValue());
  await ready(racing, "1 of 2 ready");
  const racingId = await racing.evaluate(() => lab.room.id);
  // Hold a real ready message until just after the host starts the game.
  await racing.evaluate(() => {
    const r = lab.room;
    const send = r.send.bind(r);
    r.send = (id, msg) => {
      if (msg.type === "readyUp") window.releaseReady = () => send(id, msg);
      else send(id, msg);
    };
  });
  await click(racing, "ready");
  await click(late, "start");
  await racing.getByText("Joining game…").waitFor();
  await racing.evaluate(() => {
    releaseReady();
    releaseReady();
  });
  await live(racing);
  await live(late);
  assert.deepEqual(await fighters(late), [1, racingId]);
  console.log("PASS a ready message crossing Start joins once without a second click");
  assert.deepEqual(errors, []);
} catch (error) {
  for (const p of pages) {
    console.error(
      await p.evaluate(() => [
        window.lab?.view,
        document.querySelector("#panel").innerText,
        window.lab?.room && [
          lab.room.id,
          lab.room.guestReady,
          lab.room.waitingToJoin,
          [...lab.room.unready],
          lab.room.regions.phase,
        ],
      ]),
    );
  }
  console.error(errors);
  throw error;
} finally {
  await browser.close();
  server.close();
}
