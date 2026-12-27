// Recreate the rare case where the only eligible replacement trails many
// survivors. Drop just the tail of its stream, then close the first browser.
// Run as a separate experiment so this failure does not alter timed trials.
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { build } from "esbuild";
import { chromium } from "playwright";
import { serve } from "../scripts/serve.mjs";

const out = process.argv.find((arg) => arg.startsWith("--out="))?.slice(6);
const count = 44;
const peers = (
  await build({
    entryPoints: ["test/load-peer.ts"],
    bundle: true,
    format: "iife",
    write: false,
    define: { __SIGNAL__: '""', __STUN__: '""' },
  })
).outputFiles[0].text;
const server = await serve({ port: 0, test: "previous" });
const url = "http://127.0.0.1:" + server.address().port + "/";
const browser = await chromium.launch();
const errors = [];
async function tab() {
  const page = await browser.newPage({ viewport: { width: 1000, height: 640 } });
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(20000);
  await page.addInitScript(() => localStorage.setItem("bh-mute", "yes"));
  return page;
}

async function disconnect(lead, rewind) {
  const host = await tab();
  // This scenario deliberately drops an ordered step from the shared
  // clock. Independent area games use their own replica recovery tests.
  await host.goto(url + "?shards=0");
  await host.click("[data-act=coop]");
  await host.click("[data-act=host]");
  const code = await host.locator("#code").textContent();
  const next = await tab();
  await next.goto(url + "?shards=0#room=" + code);
  await next.click("[data-act=ready]");
  await next.waitForFunction(() => lab.room?.registered);
  const elected = await next.evaluate(() => {
    window.results = { fullCopies: 0, fullBytes: 0 };
    const encode = lab.room.encode;
    lab.room.encode = function (msg) {
      const data = encode.call(this, msg);
      if (msg.type === "state" && msg.world) {
        results.fullCopies++;
        results.fullBytes += new TextEncoder().encode(data).length;
      }
      return data;
    };
    return lab.room.id;
  });
  const groups = [];
  for (let i = 0; i < 2; i++) {
    const group = await tab();
    await group.goto(url + "load-peer");
    await group.addScriptTag({ content: peers });
    await group.evaluate(([code, n]) => addPeers(code, n, false), [code, count / 2]);
    await group.waitForFunction(() => peers.every((p) => p.room.registered && p.ready));
    // Same build and handoff protocol. In the control run, leave the
    // optional world reader disconnected so there are no local saves.
    if (!rewind)
      await group.evaluate(() => {
        for (const p of peers) p.room.cb.world = undefined;
      });
    groups.push(group);
  }
  await host.waitForFunction((n) => lab.room.paths.size === n, count + 1);
  const target = 90;
  await host.evaluate(
    ([elected, target, lead]) => {
      document.querySelector("[data-act=start]").click();
      lab.game.w.seed = 24819;
      lab.snapshot();
      document.getElementById("skip").click();
      const broadcast = lab.room.broadcast;
      lab.room.broadcast = function (msg, except) {
        if (msg.type === "step") {
          if (msg.seq > target + lead) return;
          if (msg.seq > target) except = elected;
        }
        broadcast.call(this, msg, except);
      };
    },
    [elected, target, lead],
  );
  await next.waitForFunction((n) => lab.game?.w.tick === n, target);
  await Promise.all(
    groups.map((g) => g.waitForFunction((n) => peers.every((p) => p.game?.w.tick === n), target + lead)),
  );
  const expected = await next.evaluate(() => lab.game.w);
  expected.players = expected.players.filter((p) => p.id !== 1);
  await next.evaluate(() => {
    const transfer = lab.room.cb.transfer;
    lab.room.cb.transfer = function (members) {
      transfer(members);
      if (members) results.takeover = structuredClone(lab.game.w);
    };
  });
  await host.close();
  await next.waitForFunction(
    (n) => lab.room.host && lab.view === "game" && lab.game.w.tick >= n + 40,
    target,
  );
  await next.keyboard.press("Escape");
  const { hash, tick, takeover, fullBytes, fullCopies } = await next.evaluate(() => ({
    ...results,
    hash: lab.checksum,
    tick: lab.game.w.tick,
  }));
  assert.deepEqual(takeover, expected);
  await Promise.all(
    groups.map((g) => g.waitForFunction((h) => peerResults().every((p) => p.failure || p.hash === h), hash)),
  );
  const copies = (await Promise.all(groups.map((g) => g.evaluate(() => peerResults())))).flat();
  assert.equal(copies.length, count);
  assert.ok(
    copies.every(
      (p) => p.hash === hash && p.tick === tick && p.checkpoints === 1 && p.gap === -lead && !p.failure,
    ),
  );
  const requests = copies.reduce((n, p) => n + p.repairs, 0);
  const result = {
    rewind,
    lead,
    survivors: count + 1,
    stepsAfter: tick - target,
    requests,
    fullCopies,
    fullBytes,
  };
  console.log(result);
  assert.equal(requests, !rewind || lead > 12 ? count : 0);
  assert.equal(requests, fullCopies);
  assert.equal(Boolean(fullBytes), Boolean(fullCopies));
  assert.deepEqual(errors, []);
  await Promise.all([next, ...groups].map((p) => p.close()));
  return result;
}
try {
  const report = {
    started: new Date().toISOString(),
    browser: browser.version(),
    players: count + 2,
    rendered: 2,
    cases: [await disconnect(2, false), await disconnect(2, true), await disconnect(13, true)],
  };
  if (out) await writeFile(out, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
  console.log("PASS handoff with and without local saves, full repair outside the history window");
} finally {
  await browser.close();
  server.close();
}
