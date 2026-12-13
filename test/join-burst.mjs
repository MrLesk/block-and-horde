import { chromium } from "playwright";
import { build } from "esbuild";
import assert from "node:assert/strict";
import { serve } from "../scripts/serve.mjs";

// Exercise real WebRTC joins after the game has started. The controls and
// full simulation run on every peer. Only the two human seats draw frames.
const server = await serve({ port: 0, test: true });
const url = "http://127.0.0.1:" + server.address().port + "/";
const codeJS = (
  await build({
    entryPoints: ["test/load-peer.ts"],
    bundle: true,
    format: "iife",
    write: false,
    define: { __SIGNAL__: '""', __STUN__: '""' },
  })
).outputFiles[0].text;
const browser = await chromium.launch();
const errors = [];
const exit = process.argv.includes("--handoff");
const groups = [];
async function tab(path = "") {
  const page = await browser.newPage({ viewport: { width: 950, height: 620 } });
  page.setDefaultTimeout(30000);
  page.on("pageerror", (err) => errors.push(err.message));
  await page.addInitScript(() => localStorage.setItem("bh-mute", "yes"));
  await page.goto(url + path);
  return page;
}
try {
  const owner = await tab();
  await owner.click("[data-act=coop]");
  await owner.click("[data-act=host]");
  const code = await owner.locator("#code").textContent();
  const friend = await tab("#room=" + code);
  await friend.waitForFunction(() => lab.room?.registered);
  for (const p of [owner, friend])
    await p.evaluate(() => {
      lab.room.directLimit = 10;
    });
  // 7 groups, 14 players each. Prepare them before starting the game so
  // all 98 offers can arrive together in the middle of the first wave.
  await Promise.all(
    Array.from({ length: 7 }, async () => {
      const page = await tab("load-peer");
      groups.push(page);
      await page.addScriptTag({ content: codeJS });
    }),
  );
  await owner.click("[data-act=start]");
  await owner.click("#skip");
  await friend.waitForFunction(() => lab.game?.w.wave === 1 && lab.game.w.tick > 15);
  await owner.evaluate((makeExit) => {
    const room = lab.room,
      join = room.cb.join;
    room.cb.join = (id) => {
      join(id);
      if (makeExit && lab.game.w.players.length === 35) {
        window.interrupted = { accepted: lab.game.w.players.length, tick: lab.game.w.tick };
        // Exit inside the admission burst, before all accepted links have
        // returned a standby acknowledgement to the directory.
        queueMicrotask(() => room.close());
      }
    };
  }, exit);
  const started = performance.now();
  await Promise.all(groups.map((p) => p.evaluate((code) => addPeers(code, 14, false), code)));
  if (exit) {
    await owner.waitForFunction(() => !!window.interrupted);
    console.log("Host exited during the burst", await owner.evaluate(() => interrupted));
    await owner.close();
  }
  const host = exit ? friend : owner;
  const count = exit ? 99 : 100;
  await host.waitForFunction(
    (n) => lab.room?.host && lab.game.w.players.length === n && lab.view === "game",
    count,
  );
  await Promise.all(
    groups.map((p) => p.waitForFunction(() => peers.every((p) => p.room.registered && p.game && !p.waiting))),
  );
  const joined = Math.round(performance.now() - started);
  const ready = await host.evaluate(() => ({
    at: lab.game.w.tick,
    term: lab.room.term,
    direct: lab.room.peers.size,
    children: lab.room.branches.parent.size,
    queue: lab.room.admissions.size,
    recovering: lab.room.recovering.size,
  }));
  assert.equal(ready.term, Number(exit));
  assert.equal(ready.direct, 10);
  assert.equal(ready.children, count - 11);
  assert.equal(ready.queue + ready.recovering, 0);
  await host.waitForFunction((t) => lab.game.w.tick >= t + 90, ready.at);
  await host.keyboard.press("Escape");
  const expected = await host.evaluate(() => lab.checksum);
  if (!exit) await friend.waitForFunction((h) => lab.checksum === h, expected);
  await Promise.all(
    groups.map((p) =>
      p.waitForFunction((h) => peerResults().every((row) => row.failure || row.hash === h), expected),
    ),
  );
  const rows = (await Promise.all(groups.map((p) => p.evaluate(() => peerResults())))).flat();
  assert.equal(new Set(rows.map((r) => r.id)).size, 98);
  assert.ok(rows.every((r) => !r.failure && r.hash === expected && r.samples >= 30));
  const repairs = rows.reduce((sum, r) => sum + r.repairs, 0);
  if (!exit) assert.equal(repairs, 0);
  assert.deepEqual(errors, []);
  console.log("PASS 98 simultaneous mid-wave joins and all game copies match", {
    joinedMs: joined,
    repairs,
    ...ready,
  });
} catch (error) {
  console.error(errors.slice(0, 4));
  console.error(
    await Promise.all(
      groups.map((p) =>
        p.evaluate(() => ({
          ready: peers.filter((p) => p.ready).length,
          active: peers.filter((p) => p.game && !p.waiting).length,
          failures: peers.filter((p) => p.failure).map((p) => [p.room.id, p.failure]),
          hashes: [...new Set(peerResults().map((r) => r.hash))].slice(0, 3),
        })),
      ),
    ),
  );
  throw error;
} finally {
  await browser.close();
  server.close();
}
