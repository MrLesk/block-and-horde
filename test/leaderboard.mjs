import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { localSignalWorker } from "./signal-worker.mjs";
import { bundle } from "../scripts/build.mjs";
import { BARRICADE, equipment } from "../src/game.ts";

// Exercise the shipped app against an isolated, temporary Worker and D1.
const { worker } = await localSignalWorker(false, await bundle({ hosted: true }));
const origin = (await worker.ready).origin;
const browser =
  process.env.BROWSER === "webkit"
    ? await webkit.launch({ executablePath: process.env.WEBKIT_PATH })
    : await chromium.launch();
const errors = [],
  finishes = [];
const click = (p, act) =>
  p
    .locator('[data-act="' + act + '"]:visible')
    .first()
    .click();
async function open(url = origin, phone = false) {
  const p = await browser.newPage(
    phone ? { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true } : {},
  );
  p.on("pageerror", (err) => errors.push(err.message));
  p.on("websocket", (ws) =>
    ws.on("framesent", ({ payload }) => {
      if (JSON.parse(payload).type === "finish") finishes.push(p);
    }),
  );
  await p.goto(url);
  return p;
}
try {
  const solo = await open(origin, true);
  await click(solo, "leaderboard");
  await solo.locator(".first-score").waitFor();
  await click(solo, "scores-close");
  await click(solo, "solo");
  await click(solo, "pause");
  await solo.fill("#player-name", "Runner");
  await solo.press("#player-name", "Enter");
  const soloMatch = solo.url();
  await solo.reload();
  await solo.locator('[data-act="resume"]').waitFor();
  assert.equal(solo.url(), soloMatch);
  await click(solo, "resume");
  const host = await open();
  await click(host, "coop");
  await host.fill("#player-name", "Leader");
  await click(host, "host");
  const invite = await host.locator("#invite").inputValue();
  const guest = await open(invite, true);
  await guest.fill("#player-name", "Crew mate");
  await guest.press("#player-name", "Enter");
  await guest.click("[data-act=ready]");
  const visitor = await open(invite);
  await visitor.fill("#player-name", "Builder");
  await visitor.press("#player-name", "Enter");
  await visitor.click("[data-act=ready]");
  await host.waitForFunction(() => document.querySelector("#players")?.textContent === "3 players ready");
  await click(host, "start");
  await host.waitForFunction(() => document.querySelector("#teammates bdi")?.textContent === "Crew mate");
  await host.locator('#your-role [data-role="both"]').waitFor({ timeout: 5000 });
  await guest.locator('#teammates [data-role="both"]').waitFor({ timeout: 5000 });
  // A guest builds and leaves before anyone has opened the table.
  await visitor.locator("#hud.opening").waitFor();
  await host.waitForFunction(() => document.querySelector("#teammates")?.textContent.includes("Builder"));
  await visitor.keyboard.press("b");
  await visitor.locator("#item").filter({ hasText: "Barricade" }).waitFor();
  await visitor.mouse.click(760, 420);
  await visitor.waitForFunction(
    (n) => document.querySelector("#amount").textContent === n,
    equipment[BARRICADE].capacity - 1 + " left",
  );
  await click(visitor, "pause");
  await click(visitor, "home");
  await visitor.close();
  await host.waitForFunction(() => !document.querySelector("#teammates")?.textContent.includes("Builder"));
  await click(host, "pause");
  const rows = (p) =>
    p
      .locator("#match-board tbody tr")
      .evaluateAll((trs) =>
        trs.map((tr) => [
          tr.querySelector("bdi").textContent,
          ...[...tr.cells].slice(2).map((c) => c.textContent),
        ]),
      );
  const order = (p, k) => p.locator("#match-board [data-sort='" + k + "']");
  for (const p of [host, guest]) {
    await p.waitForFunction(
      () =>
        document.querySelectorAll("#match-board tbody tr").length === 3 &&
        !document.querySelector("#match-board tbody").innerText.includes("–"),
      null,
      { timeout: 5000 },
    );
    assert.equal(await p.locator("#match-board tbody .crown").count(), 1);
    assert.deepEqual(await rows(p), [
      ["Leader", "0", "0", "0"],
      ["Crew mate", "0", "0", "0"],
      ["Builder", "0", "1", "0"],
    ]);
    assert.equal(await p.locator("#match-board tr:last-child small").textContent(), "Left");
  }
  await order(guest, 0).tap();
  assert.equal((await rows(guest))[0][0], "Builder");
  assert.equal((await rows(host))[0][0], "Leader", "sorting is local to each player");
  const match = host.url();
  await guest.reload();
  await guest.waitForFunction(() => document.querySelectorAll("#match-board tbody tr").length === 3);
  assert.equal(guest.url(), match);
  await click(host, "resume");
  await Promise.all([solo, host, guest].map((p) => p.locator("#rank-result").waitFor({ timeout: 90_000 })));
  for (const p of [solo, host])
    await p.waitForFunction(
      () => document.querySelector("#rank-result").textContent.includes("Global rank #"),
      null,
      { timeout: 10000 },
    );
  for (const p of [host, guest]) {
    assert.equal((await rows(p)).length, 3);
    assert.deepEqual(
      (await rows(p)).find(([name]) => name === "Builder"),
      ["Builder", "0", "1", "0"],
    );
    assert.equal(await p.locator('#match-board tbody [data-role="both"]').count(), 1);
  }
  assert.equal(finishes.length, 1);
  assert.ok(finishes[0] === host);
  const db = await worker.getD1Database("SCORES");
  const scores = (await db.prepare("SELECT host,players,roster FROM games ORDER BY players").all()).results;
  assert.deepEqual(
    scores.map((r) => [r.host, r.players, JSON.parse(r.roster)]),
    [
      ["Runner", 1, [[1, "Runner"]]],
      [
        "Leader",
        2,
        [
          [1, "Leader"],
          [2, "Crew mate"],
        ],
      ],
    ],
  );
  console.log("Finished solo and two-player runs submitted exactly once with the final names");
  // Capture an explicit share locally. A challenge must never send the
  // current address, which can include a private room and a match ID.
  for (const p of [solo, guest]) {
    await p.evaluate(() => {
      Object.defineProperty(navigator, "share", {
        configurable: true,
        value: async (data) => {
          window.sent = data;
        },
      });
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async (text) => {
            window.copied = text;
          },
        },
      });
    });
    await click(p, "challenge");
    const data = await p.evaluate(() => window.sent);
    const wave = (await p.locator("#panel .stat").textContent()).split(" ")[1];
    assert.equal(data.url, origin + "/beat/" + wave);
    assert.match(data.title, new RegExp("beat wave " + wave));
    assert.match(data.text, p === solo ? /^I reached/ : /^We reached/);
    assert.doesNotMatch(JSON.stringify(data), /Runner|Leader|Crew mate|Builder|#match|\/join\//);
    await p.evaluate(() =>
      Object.defineProperty(navigator, "share", {
        configurable: true,
        value: async () => {
          throw new DOMException("Cancelled", "AbortError");
        },
      }),
    );
    await click(p, "challenge");
    assert.equal(await p.evaluate(() => window.copied), undefined);
    await p.evaluate(() => Object.defineProperty(navigator, "share", { value: undefined }));
    await click(p, "challenge");
    assert.equal(await p.evaluate(() => window.copied), data.text + " " + data.url);
  }
  console.log("Solo and co-op challenges shared only the wave. Cancellation and copy fallback passed.");
  await click(solo, "home");
  await click(solo, "leaderboard");
  await solo.locator("#scores tbody tr:nth-child(2)").waitFor();
  assert.ok(!(await solo.locator("#scores").textContent()).includes("Crew mate"));
  assert.equal(new URL(solo.url()).hash, "#leaderboard");
  const boardRows = () =>
    solo
      .locator("#scores tbody tr")
      .evaluateAll((rows) => rows.map((r) => [r.dataset.place, r.cells[1].textContent]));
  const official = await boardRows();
  const bySize = solo.getByRole("button", { name: "Sort by players" });
  await bySize.tap();
  assert.equal((await boardRows())[0][1], "Leader");
  await bySize.tap();
  assert.equal((await boardRows())[0][1], "Runner");
  await solo.getByRole("button", { name: "Sort by global rank" }).tap();
  assert.deepEqual(await boardRows(), official);
  await solo.goBack();
  await solo.locator("#home").waitFor();
  await solo.goForward();
  await solo.locator("#scores table").waitFor();
  await solo.keyboard.press("Escape");
  await solo.locator("#home").waitFor();
  const data = await (await fetch(origin + "/api/leaderboard")).text();
  assert.doesNotMatch(data, /Crew mate|Builder|roster|run"|token|session/);
  assert.equal(JSON.parse(data).length, 2);
  console.log("Public ranking, private roster, browser navigation and phone menu passed");

  // A rematch has its own score. The room owner leaves early in wave one
  // after a late arrival. Only the two remaining players count.
  await click(host, "restart");
  await host.locator("#hud.opening").waitFor();
  await click(host, "pause");
  const later = await open(invite);
  await later.fill("#player-name", "Newcomer");
  await later.press("#player-name", "Enter");
  await later.click("[data-act=ready]");
  await later.locator('[data-act="friendly"]:disabled').waitFor();
  await guest.waitForFunction(() => document.querySelector("#teammates")?.textContent.includes("Newcomer"));
  await host.close();
  const next = await Promise.race(
    [guest, later].map(async (p) => {
      await p.locator('[data-act="friendly"]:enabled').waitFor({ timeout: 20000 });
      return p;
    }),
  );
  await click(next, "resume");
  await next.waitForFunction(
    () => document.querySelector("#rank-result")?.textContent.includes("Global rank #"),
    null,
    { timeout: 90_000 },
  );
  assert.equal(finishes.length, 2);
  assert.ok(finishes[1] === next);
  const last = await db.prepare("SELECT host,players,roster FROM games ORDER BY id DESC LIMIT 1").first();
  assert.equal(last.host, next === guest ? "Crew mate" : "Newcomer");
  assert.equal(last.players, 2);
  assert.deepEqual(
    JSON.parse(last.roster).sort((a, b) => a[0] - b[0]),
    [
      [2, "Crew mate"],
      [4, "Newcomer"],
    ],
  );
  assert.equal(await db.prepare("SELECT count(*) AS n FROM games").first("n"), 3);
  const remaining = next === guest ? later : guest;
  await remaining.locator("#rank-result").waitFor();
  const finalRows = await rows(remaining);
  assert.deepEqual(finalRows.map((row) => row[0]).sort(), ["Crew mate", "Leader", "Newcomer"]);
  assert.equal(
    await remaining.locator("#match-board tr").filter({ hasText: "Leader" }).locator("small").textContent(),
    "Left",
  );
  await next.close();
  // Keep the result through the room election, even with no other peers.
  await remaining.waitForFunction(
    () => !document.querySelector("#rematch-wait")?.textContent.includes("Waiting"),
    null,
    { timeout: 16000 },
  );
  assert.equal(await remaining.locator("#heading").textContent(), "Overrun");
  console.log("The guest can keep reading and sorting after the host closes the tab");
  assert.deepEqual(await rows(remaining), finalRows);
  await order(remaining, 2).click();
  assert.equal(await remaining.locator("#match-board [aria-sort]").getAttribute("aria-sort"), "descending");
  await order(remaining, 2).click();
  assert.equal(await remaining.locator("#match-board [aria-sort]").getAttribute("aria-sort"), "ascending");
  await click(remaining, "home");
  await remaining.locator("#home").waitFor();
  assert.equal(await db.prepare("SELECT count(*) AS n FROM games").first("n"), 3);
  assert.deepEqual(errors, []);
  console.log("Host change, rematch and a late join saved only the two remaining players");
} finally {
  await browser.close();
  await worker.dispose();
}
