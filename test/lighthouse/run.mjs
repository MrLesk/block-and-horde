// Run from the repository root with npm run test:lighthouse. Use the same
// assets, invite redirects, room service and rankings as the hosted tests.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import lighthouse, { desktopConfig, snapshot, startTimespan } from "lighthouse";
import { launch } from "puppeteer-core";
import { localSignalWorker } from "../signal-worker.mjs";

const fullBoard = '#scores tbody tr[data-place="100"]';
const pages = [
  ["Home", "/", "#survivor"],
  ["Wave challenge", "/beat/12", "#home [data-act=solo][aria-label]"],
  ["Expired invite", "/join/ABC234", "#panel [data-act=retry]"],
  ["Field guide", "/#guide", "#field [data-entry]"],
  ["Leviathan", "/#guide/zombies/leviathan", "#field .leviathan"],
  ["Weapons", "/#guide/weapons/grenade-launcher", '[data-entry="grenade-launcher"][aria-pressed=true]'],
  ["Buildings", "/#guide/defenses/turret", '[data-entry="turret"][aria-pressed=true]'],
  ["Leaderboard", "/#leaderboard", fullBoard],
  ["Debug room", "/#debug", "#panel [data-act=debug-quick]"],
  ["Article", "/architecture", "h1"],
  ["Article section", "/architecture#replay", "#replay"],
  ["Article conclusion", "/architecture#how-fast-does-it-feel", "#how-fast-does-it-feel"],
  ["Map", "/map", "iframe"],
  ["Walkthrough", "/map?flow=claim-a-crate&step=3", "#detail h2"],
  ["Map index", "/map?tab=index", "#directory details[open] .index-item"],
  ["Map detail", "/map?part=game-site", "#detail h2"],
];
const output = "tmp/lighthouse";
const flags = { logLevel: "error", output: "html" };
const results = [];
const errors = [];
const categories = new Map();

async function record(device, name, { lhr, report }) {
  const mode = lhr.gatherMode;
  const file = [device, mode, name.toLowerCase().replaceAll(" ", "-")].join("-") + ".html";
  await writeFile(output + "/" + file, report);
  const scores = {};
  if (lhr.runtimeError) errors.push(file + ": " + lhr.runtimeError.message);
  for (const { id, title, score, auditRefs } of Object.values(lhr.categories)) {
    categories.set(id, title);
    // A snapshot has no page load. Some Lighthouse versions return 0 for
    // Performance here, even though no performance metrics are scored.
    const weighted = auditRefs.filter((ref) => ref.weight > 0);
    if (!weighted.length) continue;
    scores[id] = score === null ? null : Math.round(100 * score);
    if (scores[id] !== 100) {
      const reasons = weighted.filter((ref) => lhr.audits[ref.id].score !== 1).map((ref) => ref.id);
      errors.push(file + " " + title + " " + scores[id] + " " + reasons.join(", "));
    }
  }
  assert.ok(Object.keys(scores).length);
  if (mode === "navigation") assert.ok("performance" in scores);
  results.push({ device, mode, name, file, scores });
  console.log(device, mode, name, Object.values(scores).join(" / "));
}

async function summary(version) {
  await writeFile(output + "/scores.json", JSON.stringify(results, null, 2));
  await writeFile(
    output + "/index.html",
    `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Block &amp; Horde · Lighthouse</title>
<style>
  body{font:16px/1.5 system-ui;color:#261c35;background:#fffcf5;margin:2em auto;max-width:70em;padding:0 1em}
  h1{line-height:1.1}h2{text-transform:capitalize}section{overflow:auto}table{width:100%;border-collapse:collapse}
  th,td{padding:7px 10px;border-bottom:1px solid #d6cec4;text-align:left}td{font-variant-numeric:tabular-nums}
  a{color:#493791}strong{color:#067550}b{color:#9e2318}
</style>
<h1>Block &amp; Horde · Lighthouse</h1>
<p>Local production build · ${version} · ${new Date().toISOString().slice(0, 10)}</p>
<p>Navigation measures a fresh page load. Snapshot checks an open screen. Timespan measures a series of actions.
A dash means Lighthouse gives no score for that category. Open a screen name for the full report.</p>
${["mobile", "desktop"]
  .map(
    (device) => `<h2>${device}</h2><section><table><thead><tr><th>Screen</th><th>Test</th>
${Array.from(categories.values(), (title) => "<th>" + title + "</th>").join("")}</tr></thead><tbody>
${results
  .filter((r) => r.device === device)
  .map(
    (r) => `<tr><th><a href="${r.file}">${r.name}</a></th><td>${r.mode}</td>
${Array.from(categories.keys(), (id) => `<td>${r.scores[id] === 100 ? "<strong>100</strong>" : id in r.scores ? "<b>" + r.scores[id] + "</b>" : "–"}</td>`).join("")}</tr>`,
  )
  .join("")}
</tbody></table></section>`,
  )
  .join("")}</html>`,
  );
  console.log("Reports in " + output + "/index.html");
}

async function check(browser, origin, device) {
  const desktop = device === "desktop";
  const config = desktop ? desktopConfig : undefined;
  const viewport = desktop
    ? { width: 1350, height: 940 }
    : { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  const open = async () => {
    const page = await browser.newPage();
    page.setDefaultTimeout(15000);
    page.on("pageerror", (e) => errors.push(page.url() + " " + e.message));
    await page.setViewport(viewport);
    return page;
  };
  async function navigate(name, path, selector) {
    const page = await open();
    try {
      await record(device, name, await lighthouse(new URL(path, origin).href, flags, config, page));
      await page.waitForSelector(selector, { visible: true });
    } finally {
      await page.close();
    }
  }
  for (const args of pages) await navigate(...args);

  let page = await open();
  const wait = (selector) => page.waitForSelector(selector, { visible: true });
  async function click(selector) {
    const target = selector.startsWith("#") ? selector : '[data-act="' + selector + '"]';
    await wait(target);
    await page.click(target);
  }
  async function screen(name, selector) {
    await page.bringToFront();
    await wait(selector);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    await record(device, name, await snapshot(page, { config, flags }));
  }

  await page.goto(origin);
  await screen("Main menu", "#survivor");
  await click("survivor");
  await screen("Survivor picker", "#survivors");
  await click("#survivors form button");
  await click("volume");
  await screen("Volume", "#music-volume");
  await page.keyboard.press("Escape");
  await click("help");
  await screen("How to play", "#heading");
  await click("back");
  await click("field");
  await screen("Zombies", "#field");
  await click("#tab-weapons");
  await screen("Weapons", "#field [data-entry=pistol]");
  await click("#tab-defenses");
  await screen("Buildings", "#field [data-entry=turret]");
  await click("field-close");
  await click("leaderboard");
  await screen("Leaderboard", fullBoard);
  await click("scores-close");
  await click("coop");
  await screen("Play co-op", "#join-code");
  await click("host");
  await screen("Create game", "#invite");
  const host = page;
  const invite = await host.$eval("#invite", (input) => input.value);
  assert.equal(new URL(invite).origin, origin);
  await navigate("Room invite", invite, "[data-act=ready]");
  page = await open();
  await page.goto(invite);
  await screen("Join lobby", "[data-act=ready]");
  await click("ready");
  await page.waitForSelector("[data-act=ready]", { hidden: true });
  await screen("Ready", "#ready-status");
  const guest = page;
  page = host;
  await screen("Host lobby", "#lobby-guests li");
  await guest.close();
  await host.close();

  // The app hides the QR code on a numeric loopback URL. A local
  // hostname lets us audit the same layout that players see online.
  const named = new URL(origin);
  named.hostname = "lobby.localhost";
  page = await open();
  await page.goto(named.href);
  await click("coop");
  await click("host");
  await screen("Invite QR code", "#invite-qr");
  await page.close();

  page = await open();
  await page.goto(origin);
  await wait("#survivor");
  const { endTimespan } = await startTimespan(page, { config, flags });
  await click("help");
  await click("back");
  await click("field");
  await click("#tab-weapons");
  await click("#tab-defenses");
  await click("field-close");
  await click("leaderboard");
  await wait(fullBoard);
  await click("scores-close");
  await wait("#survivor");
  await record(device, "Menu navigation", await endTimespan());
  await click("solo");
  await screen("Playing", "#hud");
  await click("pause");
  await screen("Paused", "[data-act=resume]");
  await click("resume");
  await click("#minimap-frame");
  await screen("Bird view", "#bird-view");
  await click("#bird-close");
  // Let the player fall naturally in a real match on the local Worker.
  await page.waitForSelector("[data-act=challenge]", { visible: true, timeout: 95000 });
  await screen("Game over", "[data-act=challenge]");
  await page.close();
}

assert.ok(!process.env.SIGNAL_URL && !process.env.STUN_URL, "Use the local room service");
await mkdir(output, { recursive: true });
const { worker, calls } = await localSignalWorker(false, undefined, { assets: "dist" });
let browser;
try {
  const { origin } = await worker.ready;
  assert.equal(new URL(origin).hostname, "127.0.0.1");
  // Measure the full sortable table, including medals and mobile labels,
  // instead of the empty state of a new local database.
  const db = await worker.getD1Database("SCORES");
  const insert = db.prepare(
    "INSERT INTO games(run, wave, kills, seconds, host, players, roster, finished) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  );
  await db.batch(
    Array.from({ length: 100 }, (_, index) => {
      const n = index + 1;
      const name = "Survivor " + n;
      const roster =
        n % 3 === 0
          ? [
              [1, name],
              [2, "Scout"],
            ]
          : [[1, name]];
      return insert.bind(
        "test-" + n,
        Math.ceil(n / 5),
        n * 9,
        n * 20,
        name,
        roster.length,
        JSON.stringify(roster),
        n,
      );
    }),
  );
  browser = await launch({
    ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: "chrome" }),
    headless: true,
    args: ["--mute-audio", "--disable-extensions"],
  });
  assert.ok(browser.process().spawnargs.includes("--mute-audio"), "Chrome must be muted");
  for (const device of ["mobile", "desktop"]) await check(browser, origin, device);
  await summary(await browser.version());
  assert.equal(calls.length, 0, "unexpected external Worker request");
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await worker.dispose();
}
