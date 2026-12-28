// Play the real first wave on a fast connection with brief packet delays.
// A 60 Hz render loop can redraw the same frozen scene 60 times a second.
// Track the camera and the animation clock independently of frame callbacks.
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { serve } from "../scripts/serve.mjs";
import { instrument } from "./rtc.mjs";

const server = await serve({ port: 0, test: true });
const url = "http://127.0.0.1:" + server.address().port + "/";
const browsers = [],
  pages = [],
  errors = [];
const mixed = process.env.BROWSER === "webkit";
const delay = 110;
try {
  for (const role of ["host", "guest"]) {
    const browser =
      role === "guest" && mixed
        ? await webkit.launch({ executablePath: process.env.WEBKIT_PATH })
        : await chromium.launch();
    browsers.push(browser);
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    pages.push(page);
    page.setDefaultTimeout(15000);
    page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript(instrument, { rtt: 8, jitter: 3, stall: delay, audio: true });
    if (role === "host") {
      await page.goto(url);
      await page.click("[data-act=coop]");
      await page.click("[data-act=host]");
      await page.waitForFunction(() => lab.room?.ready);
    } else {
      // Joining by link is the path with no prior button press. A cold
      // output device must open before the guest's first movement.
      await page.addInitScript(() => {
        window.audioContexts = [];
        window.AudioContext = class extends window.AudioContext {
          constructor(...args) {
            super(...args);
            window.audioContexts.push(this);
          }
        };
      });
      await page.goto(await pages[0].locator("#invite").inputValue());
      await page.waitForSelector("[data-act=ready]");
      assert.equal(
        await page.evaluate(() => window.audioContexts.length),
        1,
        "audio ready before the first tap",
      );
      await page.click("[data-act=ready]");
      await page.waitForFunction(() => lab.room?.registered && !lab.room.socket);
      assert.equal(await page.evaluate(() => window.audioContexts.length), 1);
    }
  }
  const host = pages[0];
  // The guest's ready message passes through the same simulated delays.
  await host.waitForFunction(() => document.querySelector("#players")?.textContent === "2 players ready");
  await host.click("[data-act=start]");
  // The horde can overrun idle players before the old 29-second mark.
  // Start firing from spawn and measure motion once the first shot lands.
  await Promise.all(
    pages.map(async (page) => {
      await page.waitForFunction(
        () => lab.room.regions.running && lab.game?.w.tick > 10 && lab.game.w.wave === 1,
      );
      await page.keyboard.down("Space");
    }),
  );
  await host.waitForFunction(() => lab.game.w.kills > 0, null, { timeout: 55_000 });
  for (const page of pages) {
    await page.evaluate(() => {
      const { arena } = lab;
      const startKills = lab.game.w.kills;
      const draw = arena.draw.bind(arena),
        advance = arena.motion.advance.bind(arena.motion);
      const samples = [];
      let clock;
      arena.motion.advance = (...args) => (clock = advance(...args));
      arena.draw = (...args) => {
        draw(...args);
        const w = lab.game.w;
        if (w.wave === 1) samples.push([performance.now(), w.tick, arena.x, clock]);
      };
      window.reportPacing = () => {
        const first = samples[0][0];
        const rows = samples.filter(([t]) => t >= first + 500);
        const seconds = (rows.at(-1)[0] - rows[0][0]) / 1000;
        function changes(index) {
          let count = 0,
            last = rows[0][0],
            longest = 0;
          for (let i = 1; i < rows.length; i++) {
            if (rows[i][index] === rows[i - 1][index]) continue;
            const elapsed = rows[i][0] - last;
            longest = Math.max(longest, elapsed);
            count++;
            last = rows[i][0];
          }
          return {
            perSecond: Math.round(count / seconds),
            gap: Math.round(Math.max(longest, rows.at(-1)[0] - last)),
          };
        }
        return {
          fps: changes(0).perSecond,
          cameraMoves: changes(2).perSecond,
          longestUpdateMs: changes(1).gap,
          longestAnimationMs: changes(3).gap,
          delayed: window.bytes.delayed,
          ticks: rows.at(-1)[1] - rows[0][1],
          kills: lab.game.w.kills - startKills,
        };
      };
    });
  }
  await Promise.all(
    pages.map(async (page) => {
      // Run back and forth inside the initial walls.
      for (let i = 0; i < 20; i++) {
        const key = i % 2 ? "KeyA" : "KeyD";
        await page.keyboard.down(key);
        await page.waitForTimeout(i === 0 ? 205 : 410);
        await page.keyboard.up(key);
      }
      await page.keyboard.up("Space");
    }),
  );
  const rows = await Promise.all(pages.map((page) => page.evaluate(() => window.reportPacing())));
  console.table(rows);
  assert.deepEqual(errors, []);
  assert.deepEqual(await pages[1].evaluate(() => window.audioContexts.map((c) => c.state)), ["running"]);
  for (const r of rows) {
    assert.ok(r.ticks > 180 && r.kills > 0, "both clients must see live combat");
    assert.ok(r.delayed >= 2 && r.longestUpdateMs >= 90, "the fight needs real gaps between delivered views");
    assert.ok(r.cameraMoves > Math.min(42, r.fps * 0.72), "local camera should move between network updates");
    assert.ok(
      r.longestAnimationMs < r.longestUpdateMs * 0.65,
      "animation stopped while waiting for an update",
    );
  }
} finally {
  await Promise.all(browsers.map((b) => b.close()));
  server.close();
}
