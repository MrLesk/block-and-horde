import { chromium, webkit } from "playwright";
import { instrument } from "./rtc.mjs";
import { build } from "esbuild";
import assert from "node:assert/strict";
import { serve } from "../scripts/serve.mjs";
import { driveCommand } from "./workload.ts";
const useWebkit = process.env.BROWSER === "webkit";
const browser = useWebkit
  ? await webkit.launch({ executablePath: process.env.WEBKIT_PATH })
  : await chromium.launch();
const server = await serve({ port: 0, test: true });
// Exercise the shared-world fallback independently of spatial ownership.
const url = "http://127.0.0.1:" + server.address().port + "/?regions=0";
const errors = [],
  pages = new Map(),
  bots = [];
const total = Number(process.argv.find((arg) => arg.startsWith("--players="))?.slice(10) ?? 10);
const rtt = Number(process.argv.find((arg) => arg.startsWith("--rtt="))?.slice(6) ?? 0);
let invite;
async function tab() {
  const p = await browser.newPage({ viewport: { width: 980, height: 670 } });
  p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript(instrument, { relay: false, rtt, jitter: rtt ? 6 : 0, audio: false });
  p.setDefaultTimeout(22000);
  return p;
}
async function join() {
  const p = await tab();
  await p.goto(invite ?? url);
  if (!invite) {
    await p.click("[data-act=coop]");
    await p.click("[data-act=host]");
    await p.waitForFunction(() => lab.room?.ready);
    await p.evaluate(() => (lab.room.directLimit = 12));
    invite = await p.locator("#invite").inputValue();
  } else {
    await p.click("[data-act=ready]");
    await p.waitForFunction(() => lab.room?.registered && !lab.room.socket);
  }
  await p.addScriptTag({ content: "window.driveCommand=" + driveCommand.toString() });
  const id = await p.evaluate(() => {
    lab.controls.read = () => driveCommand(lab.game.w.tick, lab.room.id, "split");
    return lab.room.id;
  });
  pages.set(id, p);
  return p;
}
async function addBots(host, n) {
  if (!n) return;
  const code = await host.evaluate(() => lab.room.code);
  const script = (
    await build({
      entryPoints: ["test/load-peer.ts"],
      bundle: true,
      format: "iife",
      write: false,
      define: { __SIGNAL__: '""', __STUN__: '""' },
    })
  ).outputFiles[0].text;
  while (n) {
    const count = Math.min(n, 15);
    const p = await tab();
    await p.goto(url + "load-peer");
    await p.addScriptTag({ content: script });
    await p.evaluate(([c, k]) => addPeers(c, k, false, "split"), [code, count]);
    await p.waitForFunction(() => peers.every((p) => p.room.registered && p.ready));
    bots.push(p);
    n -= count;
  }
}
async function status(p) {
  return p.evaluate(() => {
    const r = lab.room,
      a = r?.authority,
      b = a?.layer;
    return {
      id: r?.id,
      view: lab.view,
      tick: lab.game?.w.tick,
      players: lab.game?.w.players.length,
      leader: a?.captain,
      active: a?.active,
      running: a?.running,
      peers: b?.peers.size,
      children: b?.branches.parent.size,
      linked: b?.paths.size,
      epoch: a?.epoch,
      failures: a?.stats.failed,
      pending: [...(a?.pending ?? [])].slice(0, 5),
      game: r?.play.host,
      gameLinks: r?.play.peers.size,
      stats: r?.play.placement.shards.report().applied,
      hash: lab.checksum,
    };
  });
}
async function agree(host, n) {
  await host.keyboard.press("Escape");
  await host.waitForFunction(() => lab.view === "pause");
  const { hash, tick } = await status(host);
  await Promise.all(
    [...pages.values()].map((p) =>
      p.waitForFunction(([h, n]) => lab.game?.w.players.length === n && lab.checksum === h, [hash, n]),
    ),
  );
  for (const p of bots)
    await p.waitForFunction(
      ([h, t]) => peerResults().every((a) => a.hash === h && a.tick === t && !a.failure),
      [hash, tick],
    );
  console.log("PASS identical confirmed world", n, tick);
}
async function resume(host) {
  await host.click("[data-act=resume]");
  await host.waitForFunction(() => lab.view === "game");
}
try {
  const host = await join();
  for (let i = 1; i < Math.min(10, total); i++) await join();
  await addBots(host, total - pages.size);
  await host.click("[data-act=start]");
  await host.click("#skip");
  await host.waitForFunction(() => lab.game.w.wave === 1);
  await host.evaluate(() => {
    lab.game.w.spawning = 5000;
    lab.snapshot();
  });
  await host.waitForFunction(() => lab.room.authority.running || lab.room.authority.stats.failed);
  const s = await status(host);
  console.log("Authority transfer", s);
  assert.ok(s.active && !s.game && s.gameLinks === 1);
  const lead = pages.get(s.leader);
  assert.ok(lead);
  await lead.waitForFunction(() => lab.room.play.placement.shards.stats.applied > 30);
  if (total === 10) {
    // A game leader opening a guest menu must not stop other players.
    const beforeMenu = await lead.evaluate(() => lab.game.w.tick);
    await lead.keyboard.press("Escape");
    await lead.waitForFunction((t) => lab.view === "pause" && lab.game.w.tick > t + 15, beforeMenu);
    await lead.click("[data-act=resume]");
  }
  const read = () => [
    lab.room.gameBytesSent,
    lab.room.play.gameBytesSent,
    lab.game.w.tick,
    performance.now(),
    bytes.direct + bytes.socket,
  ];
  const [before, leadBefore] = await Promise.all([host.evaluate(read), lead.evaluate(read)]);
  await host.waitForFunction((t) => lab.game.w.tick > t + 120, before[2]);
  const [after, leadAfter] = await Promise.all([host.evaluate(read), lead.evaluate(read)]);
  const rate = (a, b) => Math.round(((b[4] - a[4]) / (b[3] - a[3])) * 100) / 100;
  console.log("Steady state", {
    players: total,
    rtt,
    ownerKBps: rate(before, after),
    leaderKBps: rate(leadBefore, leadAfter),
    stepsPerSecond: Math.round(((after[2] - before[2]) * 10000) / (after[3] - before[3])) / 10,
    ownerSetupBytes: await host.evaluate(() => lab.room.authority.stats.bytes),
  });
  assert.equal(after[0], before[0]);
  assert.ok(after[1] > before[1]);
  const report = await lead.evaluate(() => lab.room.play.placement.report());
  assert.ok(!report.shards.byOwner.some(([id]) => id === 1));
  assert.equal(report.routing.verifiedInputs, 0);
  console.log(
    "PASS no gameplay on the room tree, room owner sends only its controls",
    report.shards,
    report.borders,
  );
  assert.ok(report.shards.partitions > 30);
  if (total >= 100) assert.ok(report.shards.byOwner.length > 6);
  await host.keyboard.press("Shift+F8");
  await agree(host, total);
  await host.click("[data-act=placement]");
  await host.waitForFunction(() => lab.view === "placement");
  assert.equal(await host.locator("#area-map .tiles span").count(), 30);
  assert.ok((await host.locator("#area-map .tiles i").count()) > 30);
  if (process.argv.includes("--screenshot"))
    await host.locator("#panel").screenshot({ path: "tmp/shards/map-" + total + ".png" });
  await host.keyboard.press("Escape");
  await resume(host);
  const late = await join();
  await host.waitForFunction((n) => lab.game.w.players.length === n, total + 1);
  assert.equal((await status(host)).leader, s.leader);
  await agree(host, total + 1);
  await resume(host);
  pages.delete(await late.evaluate(() => lab.room.id));
  await late.evaluate(() => lab.room.close());
  await late.close();
  await host.waitForFunction((n) => lab.game.w.players.length === n, total);
  assert.equal((await status(host)).leader, s.leader);
  console.log("PASS admission and exit preserved the game leader");
  if (process.argv.includes("--fail-link")) {
    const guest = [...pages.values()].find((p) => p !== host && p !== lead);
    await guest.evaluate(() => lab.room.play.peers.get(1).channel.close());
    await host.waitForFunction(() => lab.room.play.host && lab.room.authority.stats.failed > 0);
    await host.waitForFunction((t) => lab.game.w.tick > t + 30, (await status(host)).tick);
    await agree(host, total);
    console.log(
      "PASS a broken battle-only link recovered over the original connections without losing a player",
    );
  } else if (process.argv.includes("--owner-exit")) {
    pages.delete(1);
    await host.close();
    await Promise.all(
      [...pages.values()].map((p) =>
        p.waitForFunction(
          (n) => lab.room?.term === 1 && lab.view === "game" && lab.game.w.players.length === n,
          total - 1,
        ),
      ),
    );
    const winners = [];
    for (const p of pages.values()) if (await p.evaluate(() => lab.room.host)) winners.push(p);
    assert.equal(winners.length, 1);
    const winner = winners[0];
    await winner.waitForFunction((t) => lab.game.w.tick > t + 30, (await status(winner)).tick);
    await agree(winner, total - 1);
    console.log("PASS one replacement after the room owner vanished during delegation");
  } else if (process.argv.includes("--shrink")) {
    for (const [id, p] of [...pages]) {
      if (id === 1 || id === s.leader || pages.size <= 5) continue;
      pages.delete(id);
      await p.evaluate(() => lab.room.close());
      await p.close();
      await host.waitForFunction((n) => lab.game.w.players.length === n, pages.size);
    }
    await host.waitForFunction(() => lab.room.play.host);
    await agree(host, 5);
    console.log("PASS authority returned to the room owner below six players");
  } else {
    pages.delete(s.leader);
    await lead.evaluate(() => lab.room.close());
    await lead.close();
    await host.waitForFunction((n) => lab.room.play.host && lab.game.w.players.length === n, total - 1);
    await host.waitForFunction((t) => lab.game.w.tick >= t + 30, (await status(host)).tick);
    await agree(host, total - 1);
    console.log("PASS the room recovered after the game leader left");
  }
  assert.deepEqual(errors, []);
} catch (e) {
  console.log("errors", errors.slice(0, 3));
  console.log(await Promise.all([...pages.values()].map(status)));
  throw e;
} finally {
  await browser.close();
  server.close();
}
