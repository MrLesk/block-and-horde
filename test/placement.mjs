import assert from "node:assert/strict";
import { readFile, mkdir } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import { serve } from "../scripts/serve.mjs";
import { instrument } from "./rtc.mjs";

const opt = (k) => process.argv.find((arg) => arg.startsWith("--" + k + "="))?.split("=")[1];
const remote = opt("site"),
  shots = opt("shots");
const relay = process.argv.includes("--relay");
const server = remote ? null : await serve({ port: 0, test: "previous" });
const url = new URL(remote || "http://127.0.0.1:" + server.address().port);
url.searchParams.set("placement", "1");
const browser = await chromium.launch();
const errors = [];
const clients = [];
const relayed = new Set();

async function tab() {
  const page = await browser.newPage({ viewport: { width: 1160, height: 800 } });
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("websocket", (socket) => {
    socket.on("framesent", ({ payload }) => {
      if (
        !["offer", "answer", "turn", "standby", "claim", "restart", "pulse", "suspect", "release"].includes(
          JSON.parse(payload).type,
        )
      )
        errors.push("Unexpected data on signaling");
    });
    socket.on("framereceived", ({ payload }) => {
      if (JSON.parse(payload).type === "turn") relayed.add(page);
    });
  });
  await page.addInitScript(instrument, { relay, rtt: 0, jitter: 0, audio: false });
  clients.push(page);
  return page;
}

try {
  if (shots) await mkdir(shots, { recursive: true });
  const host = await tab();
  await host.goto(url.href);
  if (remote) assert.equal(await host.evaluate(() => typeof window.lab), "undefined");
  await host.click("[data-act=coop]");
  await host.fill("#player-name", "PrivateHost");
  await host.click("[data-act=host]");
  const invite = await host.locator("#invite").inputValue();
  const code = await host.locator("#code").textContent();
  assert.ok(!invite.includes("placement"), "Do not pass diagnostics to invitees");
  if (!remote) await host.evaluate(() => (lab.room.directLimit = 3));
  for (let i = 1; i < 6; i++) {
    const guest = await tab();
    await guest.goto(invite);
    await guest.click("[data-act=ready]");
    await guest.locator("#players").waitFor();
    await guest.fill("#player-name", "Secret" + i);
    await guest.press("#player-name", "Enter");
  }
  await host.waitForFunction(() => document.getElementById("players").textContent === "6 players ready");
  // A background browser still plays and sends real inputs. No grant,
  // including a reserve copy for a quiet area, should name it.
  await clients[5].evaluate(() =>
    Object.defineProperty(document, "hidden", { configurable: true, value: true }),
  );
  await host.click("[data-act=start]");
  await Promise.all(clients.map((p) => p.locator("#arena").waitFor({ state: "visible" })));
  await Promise.all(
    clients.map(async (page, index) => {
      const east = index >= 3;
      await page.keyboard.press("2");
      await page.mouse.move(east ? 1050 : 80, 391);
      await page.mouse.down();
      if (east) await page.keyboard.down("KeyD");
    }),
  );
  // Keep moving until the eastern players have crossed into a separate area.
  await host.waitForFunction(() => {
    const picks = [...document.querySelectorAll("#area-preview span")].map((e) => e.textContent);
    return new Set(picks.filter((t) => t.startsWith("P"))).size >= 2;
  });
  await Promise.all(clients.map((page) => page.keyboard.up("KeyD")));
  await delay(5000);
  await Promise.all(clients.map((page) => page.mouse.up()));
  assert.equal(await clients[1].locator("#area-preview").count(), 0);
  if (shots) await host.screenshot({ path: join(shots, "battle.png") });
  await host.keyboard.press("Shift+F8");
  assert.equal(await host.locator("#area-preview").count(), 0);
  await host.keyboard.press("Shift+F8");
  await host.locator("#area-preview").waitFor();
  // A revive prompt can appear just before the coordinator opens the map.
  await host.evaluate(() => {
    const notice = document.getElementById("toast");
    notice.textContent = "Stand near your teammate to revive";
    notice.hidden = false;
  });
  assert.ok(await host.locator("#toast").isVisible());
  await host.keyboard.press("Escape");
  assert.ok(await host.locator("#toast").isHidden());
  await host.click("[data-act=placement]");
  await host.locator("#area-map").waitFor();
  assert.equal(await host.locator("#area-map .tiles span").count(), 30);
  if (shots) await host.screenshot({ path: join(shots, "map.png") });
  const save = async (coordinator = host) => {
    const pending = coordinator.waitForEvent("download");
    await coordinator.click("[data-act=report]");
    const download = await pending;
    const data = await readFile(await download.path(), "utf8");
    assert.ok(!data.includes(code) && !data.includes("Secret") && !data.includes("PrivateHost"));
    assert.doesNotMatch(data, /candidate:|credential|https?:|turn:|\\.local\\b/);
    return JSON.parse(data);
  };
  const report = await save();
  const { latest: s, routing } = report;
  assert.equal(report.mode, "observe");
  assert.equal(s.leader, 1);
  assert.equal(s.peers.length, 6);
  assert.ok(s.peers.find((p) => p.id === 6).load.hidden);
  assert.equal(s.eligible, 5);
  for (const a of s.areas) {
    const ids = [a.owner, ...a.backups];
    assert.equal(new Set(ids).size, 3);
    assert.ok(ids.every((id) => id && id !== 6));
  }
  assert.ok(new Set(s.fights.map((g) => g.suggested?.id)).size >= 2);
  assert.ok(routing.verifiedRemoteInputs > 0);
  assert.equal(routing.mismatches, 0);
  assert.equal(routing.legacy, 0);
  if (relay) assert.equal(relayed.size, 6);
  if (!remote) {
    assert.equal(await host.evaluate(() => lab.room.term), 0);
    assert.equal(await host.evaluate(() => lab.room.branches.parent.size), 2);
    const hash = await host.evaluate(() => lab.checksum);
    for (const page of clients.slice(1)) await page.waitForFunction((h) => lab.checksum === h, hash);
    assert.ok((await clients[5].evaluate(() => lab.game.w.players.find((p) => p.id === 6).ammo)) < 60);
  }
  for (const [width, height] of [
    [390, 844],
    [320, 560],
    [810, 390],
  ]) {
    await host.setViewportSize({ width, height });
    await host.evaluate(() => {
      document.getElementById("overlay").scrollTop = 0;
    });
    const overflow = await host.evaluate(() => {
      const panel = document.getElementById("panel");
      return (
        panel.scrollWidth > panel.clientWidth ||
        [...document.querySelectorAll("#area-map .tiles span")].some((e) => e.scrollWidth > e.clientWidth)
      );
    });
    assert.equal(overflow, false, "Horizontal overflow on " + width + " x " + height);
    if (shots && width === 390) await host.screenshot({ path: join(shots, "mobile.png") });
  }
  await host.setViewportSize({ width: 1160, height: 800 });
  await host.keyboard.press("Escape");
  await host.click("[data-act=resume]");
  // A capable browser becomes available. The next match should start
  // with no route table or history left over from this one.
  await clients[5].evaluate(() => delete document.hidden);
  if (!remote) await host.waitForFunction(() => lab.room.placement.latest.eligible === 6);
  else await delay(6000);
  await host.keyboard.press("Escape");
  await host.click("[data-act=placement]");
  assert.equal((await save()).latest.eligible, 6);
  await host.click("#panel [data-act=pause]");
  await host.click("[data-act=restart]");
  await host.locator("#hud.opening").waitFor();
  if (!remote) {
    const h = await host.evaluate(() => lab.room.placement.report().history.length);
    assert.equal(h, 0);
    await host.waitForFunction(() => lab.room.placement.latest?.eligible === 6);
  }
  // The host crown identifies the elected owner even on the published site.
  const crown = '#your-role [data-role="host"], #your-role [data-role="both"]';
  const survivors = clients.slice(1);
  await Promise.all(survivors.map((p) => p.locator("#hud.opening").waitFor()));
  await host.close();
  await Promise.any(survivors.map((p) => p.locator(crown).waitFor({ state: "visible" })));
  const votes = await Promise.all(survivors.map((p) => p.locator(crown).isVisible()));
  assert.equal(votes.filter(Boolean).length, 1);
  const next = survivors[votes.indexOf(true)];
  if (!remote) {
    await Promise.all(
      survivors.map((p) =>
        p.waitForFunction(
          () => lab.room?.term === 1 && lab.view === "game" && lab.game.w.players.length === 5,
        ),
      ),
    );
    await next.waitForFunction(
      () => lab.room.placement.latest?.eligible === 5 && lab.room.placement.routes.totals.verifiedInputs > 0,
    );
    const fresh = await next.evaluate(() => lab.room.placement.report());
    assert.ok(fresh.latest.leader > 1);
    for (const grant of fresh.latest.areas) assert.ok(![grant.owner, ...grant.backups].includes(1));
    assert.equal(fresh.routing.mismatches, 0);
    assert.equal(fresh.routing.legacy, 0);
  }
  // The replacement did not open the preview URL. Its display stays off
  // until requested, even though the match keeps checking assignments.
  assert.equal(await next.locator("#area-preview").count(), 0);
  await next.keyboard.press("Shift+F8");
  await next.locator("#area-preview").waitFor();
  const late = await tab();
  await late.goto(invite);
  await late.click("[data-act=ready]");
  await late.locator("#hud").waitFor({ state: "visible" });
  if (!remote) {
    await late.waitForFunction(() => lab.room?.observeAreas && lab.view === "game");
    await next.waitForFunction(() => lab.room.placement.latest?.eligible === 6);
    await next.keyboard.press("Escape");
    const settled = await next.evaluate(() => ({ hash: lab.checksum, report: lab.room.placement.report() }));
    await Promise.all(
      [...survivors, late].map((p) => p.waitForFunction((hash) => lab.checksum === hash, settled.hash)),
    );
    assert.equal(settled.report.routing.mismatches, 0);
    assert.equal(settled.report.routing.legacy, 0);
  } else {
    if (relay) assert.ok(relayed.has(late));
    await delay(6500);
    await next.keyboard.press("Escape");
  }
  await next.click("[data-act=placement]");
  const after = await save(next);
  assert.ok(after.latest.leader > 1);
  assert.equal(after.latest.eligible, 6);
  assert.equal(after.latest.peers.length, 6);
  assert.ok(!after.latest.peers.some((p) => p.id === 1));
  assert.ok(after.routing.verifiedInputs > 0);
  assert.equal(after.routing.mismatches, 0);
  assert.equal(after.routing.legacy, 0);
  for (const grant of after.latest.areas) assert.ok(![grant.owner, ...grant.backups].includes(1));
  console.log("PASS fresh map after coordinator exit, original invite and late join");
  assert.deepEqual(errors, []);
  console.log("PASS private preview, 30 areas, two active groups, resource gating, report, restart", {
    players: s.peers.length,
    verified: routing.verifiedInputs,
    remote: routing.verifiedRemoteInputs,
    missed: routing.missed,
    mismatches: routing.mismatches,
  });
} finally {
  await browser.close();
  server?.close();
}
