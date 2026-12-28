// Exercise the hosted bundle exactly as it ships, with no lab API, test
// flags or public signaling. Read the actual browser UI and saved report.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { chromium } from "playwright";
import { GAME_VERSION } from "../src/version.ts";
import { OWNER_LIMIT } from "../src/regions/policy.ts";
import { targetRegions } from "../src/regions/layout.ts";
import { localSignalWorker } from "./signal-worker.mjs";

assert.ok(!process.env.SIGNAL_URL && !process.env.STUN_URL, "Use the local room service");
const { worker, calls } = await localSignalWorker(false, undefined, { assets: "dist" });
try {
  const origin = (await worker.ready).origin;
  assert.equal(new URL(origin).hostname, "127.0.0.1");
  if (process.argv.includes("--split")) await divided(origin);
  else {
    await slowStart(origin);
    const { stdout } = await promisify(execFile)(
      process.execPath,
      ["test/cloud.mjs", origin, ...(process.argv.includes("--touch") ? ["--touch"] : [])],
      { timeout: 120_000 },
    );
    process.stdout.write(stdout);
  }
  assert.equal(calls.length, 0, "unexpected external Worker request");
} finally {
  await worker.dispose();
}

// Keep the game module in flight while using the actual phone controls.
// Shared menus work independently, and the first press must survive loading.
async function slowStart(origin) {
  const browser = await chromium.launch();
  try {
    for (const [hash, action, result] of [
      ["", "help", "#panel .button[data-act=back]"],
      ["", "solo", "#hud"],
      ["", "coop", "#join-code"],
      ["#guide", "field-close", "#home"],
      ["#leaderboard", "scores-close", "#home"],
      ["#debug", "coop", "#join-code"],
    ]) {
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      });
      page.setDefaultTimeout(7500);
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      const gate = Promise.withResolvers();
      const guide = Promise.withResolvers();
      if (hash === "#guide")
        await page.route("**/menu.js", async (route) => {
          await guide.promise;
          await route.continue();
        });
      let downloads = 0;
      await page.route("**/main.js", async (route) => {
        downloads++;
        await gate.promise;
        await route.continue();
      });
      try {
        await page.goto(origin + "/" + hash, { waitUntil: "commit" });
        if (hash === "#guide") {
          await page.locator("#tab-zombies[aria-selected=true]").waitFor();
          await page.locator("#tab-zombies").press("ArrowRight");
          await page.locator("#tab-weapons[aria-selected=true]").waitFor();
          await page.tap("#tab-defenses");
          guide.resolve();
          await page.locator("#field [data-entry=turret]").waitFor();
          await page.tap("#tab-weapons");
          await page.locator("#field [data-entry=pistol]").waitFor();
          assert.equal(downloads, 0);
        } else if (hash === "#leaderboard") {
          await page.locator("#scores .first-score, #scores table").waitFor();
          assert.equal(downloads, 0);
        }
        const target = page.locator((hash ? "#panel " : "#home ") + '[data-act="' + action + '"]');
        await target.tap();
        assert.equal(await target.getAttribute("aria-busy"), "true");
        gate.resolve();
        await page.locator(result).waitFor();
        assert.equal(downloads, 1);
        assert.deepEqual(errors, []);
      } finally {
        guide.resolve();
        gate.resolve();
        await page.close();
      }
    }
    const challenge = await browser.newPage({
      viewport: { width: 320, height: 568 },
      isMobile: true,
      hasTouch: true,
    });
    await challenge.route("**/main.js", (route) => route.abort(), { times: 1 });
    await challenge.goto(origin + "/beat/12");
    await challenge.getByRole("button", { name: "Try again" }).tap();
    await challenge.waitForURL(origin + "/beat/12");
    await challenge.getByRole("button", { name: "Beat wave 12 in solo play" }).waitFor();
    await challenge.close();
    console.log("PASS direct menu links, early phone taps and retry after a broken game download");
  } finally {
    await browser.close();
  }
}

async function divided(origin) {
  const size = OWNER_LIMIT + 1;
  const browser = await chromium.launch();
  const pages = [],
    errors = [];
  const live = new Set();
  let joined = 0;
  try {
    // Leave public STUN and TURN out of this local run. The Worker and
    // invite page still use the real, same-origin signaling protocol.
    async function player(url) {
      const page = await browser.newPage({ viewport: { width: 920, height: 640 } });
      pages.push(page);
      page.on("pageerror", (err) => errors.push(err.message));
      page.on("websocket", (ws) => {
        const url = new URL(ws.url());
        if (
          url.host !== new URL(origin).host ||
          url.pathname !== "/signal" ||
          url.searchParams.get("v") !== String(GAME_VERSION)
        )
          errors.push("unexpected signaling endpoint or version");
        joined++;
        live.add(ws);
        ws.on("close", () => live.delete(ws));
        for (const event of ["framesent", "framereceived"])
          ws.on(event, ({ payload }) => {
            if (typeof payload !== "string" || JSON.parse(payload).type === "packet")
              errors.push("game data sent through signaling");
          });
      });
      await page.addInitScript(() => {
        const Peer = window.RTCPeerConnection;
        window.RTCPeerConnection = class extends Peer {
          constructor(options) {
            super({ ...options, iceServers: [] });
          }
        };
      });
      await page.goto(url);
      assert.equal(await page.evaluate(() => "lab" in window), false);
      return page;
    }
    let host = await player(origin + "/?regions=0&shards=0&authority=0");
    await host.click("[data-act=coop]");
    if (process.argv.includes("--reload")) await host.fill("#player-name", "Leader");
    await host.click("[data-act=host]");
    const invite = await host.locator("#invite").inputValue();
    assert.equal(new URL(invite).origin, origin);
    for (let i = 1; i < size; i += 4)
      await Promise.all(
        Array.from({ length: Math.min(4, size - i) }, async () => {
          const p = await player(invite);
          await p.locator("#players").waitFor();
          await p.click("[data-act=ready]");
        }),
      );
    await host.waitForFunction(
      (n) => document.querySelector("#players")?.textContent === n + " players ready",
      size,
    );
    // Starting immediately can put everyone in the first area until the
    // browsers have reported two healthy samples. Watch the room owner's
    // actual WebRTC announcements and let the split finish as the horde approaches.
    await host.evaluate(() => {
      const send = RTCDataChannel.prototype.send;
      const plans = new Map();
      window.starts = [];
      RTCDataChannel.prototype.send = function (data) {
        const sent = send.call(this, data);
        if (typeof data === "string" && data.startsWith("#R=")) {
          const message = JSON.parse(data.slice(3));
          if (message.op === "plan") plans.set(message.epoch, message.layout.regions.length);
          if (message.op === "go" && plans.has(message.epoch)) {
            window.starts.push(plans.get(message.epoch));
            plans.delete(message.epoch);
          }
        }
        return sent;
      };
    });
    await host.click("[data-act=start]");
    await Promise.all(pages.map((p) => p.locator("#hud.opening").waitFor({ state: "visible" })));
    try {
      await host.waitForFunction((n) => window.starts.at(-1) === n, targetRegions(size), { timeout: 15_000 });
    } finally {
      console.log("Active areas since start", await host.evaluate(() => window.starts));
    }
    await host.keyboard.down("Space");
    await host.waitForFunction(() => Number(document.querySelector("#kills")?.textContent) > 0, null, {
      timeout: 65_000,
    });
    await host.keyboard.up("Space");
    await host.keyboard.press("Shift+F8");
    await host.keyboard.press("Escape");
    // The host is only a viewer. Each primary submits one small batch
    // to the match table while the game is paused.
    const allRows = async (p) => {
      await p.waitForFunction(
        () =>
          document.querySelector("#match-board tr.mine, #match-board tbody tr") &&
          !document.querySelector("#match-board tbody").innerText.includes("–"),
        null,
        { timeout: 8000 },
      );
      const read = () =>
        p.locator("#match-board tbody tr").evaluateAll((rows) =>
          rows.map((tr) => [
            tr.querySelector("bdi").textContent,
            tr.querySelector(".crown")?.dataset.role || "",
            ...Array.from(tr.cells)
              .slice(2)
              .map((cell) => cell.textContent),
          ]),
        );
      const rows = await read();
      const next = p.getByRole("button", { name: "Next players" });
      while (await next.isEnabled()) {
        await next.click();
        rows.push(...(await read()));
      }
      return rows;
    };
    const [standings, remote] = await Promise.all([allRows(host), allRows(pages.at(-1))]);
    assert.equal(standings.length, size);
    assert.ok(standings.every((row) => row.slice(2).every((s) => /^\d+$/.test(s))));
    assert.ok(Number(standings[0][2]) > 0);
    assert.deepEqual(
      standings.map((r) => r.slice(1)),
      remote.map((r) => r.slice(1)),
    );
    assert.equal(standings.filter((r) => r[1] === "host").length, 1);
    assert.equal(standings.filter((r) => r[1] === "area").length, targetRegions(size));
    const crowns = await Promise.all(
      pages.map((p) => p.locator("#your-role").evaluate((el) => el.firstElementChild?.dataset.role)),
    );
    assert.equal(crowns[0], "host");
    assert.equal(crowns.filter((r) => r === "area").length, targetRegions(size));
    await host.locator("#match-board .find-me").click();
    assert.equal(await host.locator("#match-board .mine").count(), 1);
    console.log("PASS full match table across both pages, all roles and a guest camera");
    await host.click("[data-act=placement]");
    await host.locator("#area-map .regions").waitFor();
    const [file] = await Promise.all([host.waitForEvent("download"), host.click("[data-act=report]")]);
    const report = JSON.parse(await readFile(await file.path(), "utf8"));
    assert.equal(report.seats, size);
    assert.equal(report.ownerSteps, 0);
    assert.equal(report.regions.length, targetRegions(size));
    assert.ok(
      report.regions.every((a) => a.steps > 0 && a.id !== report.owner && a.copies === a.backups.length),
    );
    assert.equal(
      report.regions.reduce((n, a) => n + a.players, 0),
      size,
    );
    assert.ok(report.regions.some((a) => a.shots > 0));
    const assigned = new Set(report.regions.flatMap((a) => [a.id, ...a.backups]));
    assert.equal(host.workers().length, 0, "room owner still has a worker after the split");
    assert.ok(
      pages.every((p) => p.workers().length <= 1),
      "multiple area workers in one tab",
    );
    assert.equal(pages.flatMap((p) => p.workers()).length, assigned.size, "missing or extra release worker");
    assert.equal(joined, size);
    assert.equal(live.size, 1);
    assert.deepEqual(errors, []);
    console.log(
      "PASS hosted game",
      size,
      "players,",
      report.regions.length,
      "active areas, one room socket and zero room-owner game steps",
    );
    if (process.argv.includes("--reload")) {
      // Keep the game paused throughout. A viewer only needs a new camera,
      // whereas a coordinator must be replaced from the surviving copies.
      const refresh = async (p) => {
        const address = p.url();
        assert.match(new URL(address).hash, /^#match=[A-Z2-9]{12}$/);
        assert.equal(new URL(address).hash, new URL(host.url()).hash);
        await p.reload();
        await p.locator('[data-act="friendly"]:disabled').waitFor({ timeout: 15000 });
        assert.equal(p.url(), address);
        const scores = await allRows(p).catch(async (err) => {
          console.error(
            "After refreshing",
            crowns[pages.indexOf(p)] || "viewer",
            await p.locator("#match-board tbody").innerText(),
          );
          throw err;
        });
        assert.ok(
          scores.some((r) => r[0] === "Leader"),
          "lost host name",
        );
        assert.equal(scores.length, size);
        assert.deepEqual(
          scores.map((r) => r.slice(2)),
          standings.map((r) => r.slice(2)),
        );
      };
      const assignments = await host.evaluate(() => window.starts.length);
      await refresh(pages[crowns.findIndex((r) => !r)]);
      assert.equal(
        await host.evaluate(() => window.starts.length),
        assignments,
        "viewer refresh remapped the arena",
      );
      await refresh(pages[crowns.indexOf("area")]);
      await refresh(host);
      const owners = await Promise.all(pages.map((p) => p.locator('[data-act="friendly"]:enabled').count()));
      assert.equal(owners.filter(Boolean).length, 1);
      host = pages[owners.indexOf(1)];
      assert.deepEqual(errors, []);
      console.log(
        "PASS paused viewer, coordinator and host refresh kept all",
        size,
        "fighters and their scores",
      );
    } else if (process.argv.includes("--finish")) await host.click('#panel [data-act="pause"]');
    if (process.argv.includes("--finish")) {
      await host.click('[data-act="resume"]');
      await Promise.all(pages.map((p) => p.locator("#rank-result").waitFor({ timeout: 62000 })));
      // Opening the last page while paused must not hide the leaders
      // when the final results arrive.
      const last = pages.filter((p) => p !== host).at(-1);
      const [a, b] = await Promise.all([allRows(host), allRows(last)]);
      assert.equal(a.length, size);
      assert.deepEqual(
        a.map((r) => r.slice(1)),
        b.map((r) => r.slice(1)),
      );
      await host.waitForFunction(() =>
        document.querySelector("#rank-result")?.innerText.includes("Global rank #"),
      );
      const db = await worker.getD1Database("SCORES");
      const result = await db.prepare("SELECT players,roster FROM games").first();
      assert.equal(result.players, size);
      assert.equal(JSON.parse(result.roster).length, size);
      console.log("PASS final stats and private roster for", size, "players across all areas");
      assert.deepEqual(errors, []);
    }
  } finally {
    await browser.close();
  }
}
