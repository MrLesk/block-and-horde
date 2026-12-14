import { chromium } from "playwright";
import { serve } from "../scripts/serve.mjs";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";

// Isolate the cost of a single actual game view from the load generator.
// Commands are synthesized just before the real Game.step. Render, controls,
// HUD, audio, collisions, damage, spawning and camera still use the real loop.
const count = Number(process.argv[2] || 1100);
const duration = Number(process.argv[3] || 12);
const mobile = process.argv.includes("--mobile");
const server = await serve({ port: 0, test: "previous" });
const browser = await chromium.launch();
const errors = [];
try {
  const page = await browser.newPage(
    mobile
      ? { isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } }
      : { viewport: { width: 1440, height: 900 } },
  );
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://127.0.0.1:" + server.address().port + "/");
  await page.click("[data-act=solo]");
  await page.waitForFunction(() => lab.view === "game");
  await page.evaluate(
    ({ count, rapid }) => {
      const g = lab.game,
        arena = lab.arena;
      Object.assign(
        g,
        new g.constructor(
          Array.from({ length: count }, (_, i) => i + 1),
          8427,
        ),
      );
      g.w.wave = 19;
      g.startWave();
      const step = g.step.bind(g),
        draw = arena.draw.bind(arena);
      const frame = {};
      const m = (window.measure = {
        initial: performance.now(),
        first: g.w.tick,
        durations: [],
        gaps: [],
        step: [],
        shots: 0,
        peak: g.w.zombies.length,
        present: new Set(),
        moved: new Set(),
      });
      let last;
      arena.draw = (...args) => {
        const start = performance.now();
        if (last) m.gaps.push(start - last);
        last = start;
        draw(...args);
        m.durations.push(performance.now() - start);
      };
      g.step = () => {
        const t = g.w.tick;
        for (const player of g.w.players) {
          const { id } = player,
            angle = (t + id * 43) * 0.041,
            d = (Math.floor((t + id * 13) / 23) + id) % 4;
          const c = (frame[id] ??= { slot: rapid ? 9 : 1, fire: 1, action: 0, vertical: false });
          c.dx = [1, 0, -1, 0][d];
          c.dy = [0, 1, 0, -1][d];
          c.ax = Math.round(220 * Math.cos(angle));
          c.ay = Math.round(220 * Math.sin(angle));
          player.ammo = 60;
          player.belt = 180;
          player.inv = 90;
          if (t === 0) player.cool = id % 4;
        }
        const start = performance.now();
        step(frame, false);
        m.step.push(performance.now() - start);
        m.peak = Math.max(m.peak, g.w.zombies.length);
        for (const e of g.events)
          if (e.type === "fire") {
            m.shots++;
            m.present.add(e.who);
          }
      };
    },
    { count, rapid: process.argv.includes("--rapid") },
  );
  await delay(duration * 1000);
  const metrics = await page.evaluate(() => {
    const m = window.measure,
      secs = (performance.now() - m.initial) / 1000;
    const q = (a, p) => Math.round(a.sort((a, b) => a - b)[Math.floor(a.length * p)] * 10) / 10;
    return {
      players: lab.game.w.players.length,
      peakZombies: m.peak,
      fired: m.present.size,
      shots: m.shots,
      tps: Math.round(((lab.game.w.tick - m.first) * 10) / secs) / 10,
      fps: Math.round((m.durations.length * 10) / secs) / 10,
      frameP95: q(m.gaps, 0.95),
      frameP99: q(m.gaps, 0.99),
      drawP95: q(m.durations, 0.95),
      stepP95: q(m.step, 0.95),
      stalls: m.gaps.filter((n) => n > 50).length,
      labels: lab.arena.labels.length,
    };
  });
  console.log(metrics);
  if (process.env.SCREENSHOT) await page.screenshot({ path: process.env.SCREENSHOT });
  assert.deepEqual(errors, []);
  assert.equal(metrics.players, count);
  assert.equal(metrics.fired, count);
  assert.ok(metrics.tps >= 29 && metrics.fps >= 55 && metrics.frameP95 < 25);
} finally {
  await browser.close();
  server.close();
}
