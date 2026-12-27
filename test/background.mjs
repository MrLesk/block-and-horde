import { chromium } from "playwright";
import { serve } from "../scripts/serve.mjs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";

// Playwright normally disables background throttling and emulates focus on
// every page. Talk to an isolated test Chromium through its private pipe so
// the two tabs really do take turns in the foreground.
const areas = process.argv.includes("--coordinator");
const server = await serve({ port: 0, test: areas ? true : "previous" });
const url = "http://127.0.0.1:" + server.address().port + "/";
const profile = await mkdtemp(join(tmpdir(), "bh-test-"));
const browser = spawn(
  chromium.executablePath(),
  [
    "--headless=new",
    "--remote-debugging-pipe",
    "--no-first-run",
    "--no-default-browser-check",
    "--use-mock-keychain",
    "--password-store=basic",
    "--mute-audio",
    "--user-data-dir=" + profile,
    "about:blank",
  ],
  { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] },
);
const pending = new Map();
let serial = 0,
  input = "";
browser.stdio[4].setEncoding("utf8").on("data", (chunk) => {
  const parts = (input + chunk).split("\0");
  input = parts.pop();
  for (const part of parts) {
    const reply = JSON.parse(part);
    pending.get(reply.id)?.(reply);
  }
});
function command(method, params = {}, sessionId) {
  return new Promise((resolve, reject) => {
    const id = ++serial;
    const timeout = setTimeout(() => reject(Error("Timed out calling " + method)), 12000);
    pending.set(id, (reply) => {
      clearTimeout(timeout);
      pending.delete(id);
      if (reply.error) reject(Error(reply.error.message));
      else resolve(reply.result);
    });
    browser.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
  });
}
async function tab(url) {
  const { targetId } = await command("Target.createTarget", { url, newWindow: false });
  console.log("Test window", (await command("Browser.getWindowForTarget", { targetId })).windowId);
  const { sessionId } = await command("Target.attachToTarget", { targetId, flatten: true });
  async function run(expression) {
    const { result, exceptionDetails } = await command(
      "Runtime.evaluate",
      { expression, returnByValue: true, awaitPromise: true },
      sessionId,
    );
    if (exceptionDetails) throw Error(result.description ?? exceptionDetails.text);
    return result.value;
  }
  async function until(expression) {
    const end = Date.now() + 20000;
    while (Date.now() < end) {
      if (await run(expression)) return;
      await delay(50);
    }
    throw Error("Did not reach " + expression);
  }
  await until("!!window.lab");
  return {
    run,
    until,
    front: () => command("Target.activateTarget", { targetId }),
    lifecycle: (state) => command("Page.setWebLifecycleState", { state }, sessionId),
    // A hidden player standing still during build time may get no new
    // camera delta until the next input. Read the primary's confirmed
    // clock directly, and the visible guest's actual camera clock.
    sample: () =>
      run(`({
        hidden: document.hidden,
        tick: lab.room?.regions.runtime?.primary ? lab.room.regions.runtime.committedTick : lab.game?.w.tick,
        term: lab.room?.term,
        t: performance.now()
      })`),
  };
}
try {
  await delay(800);
  const host = await tab(url);
  await host.run(
    "document.querySelector('[data-act=coop]').click();document.querySelector('[data-act=host]').click()",
  );
  await host.until("lab.room?.ready && lab.view==='lobby'");
  const guest = await tab(url + "#room=" + (await host.run("lab.room.code")));
  await guest.until("lab.room?.registered");
  await guest.run("document.querySelector('[data-act=ready]').click()");
  await host.front();
  await host.run("document.querySelector('[data-act=start]').click()");
  await host.until("lab.game?.w.tick>12");
  await guest.front();
  await delay(2000);
  const a = await Promise.all([host.sample(), guest.sample()]);
  assert.deepEqual(
    a.map((x) => x.hidden),
    [true, false],
  );
  await delay(6200);
  const b = await Promise.all([host.sample(), guest.sample()]);
  const rates = b.map((x, i) => +(((x.tick - a[i].tick) * 1000) / (x.t - a[i].t)).toFixed(2));
  console.log("Steps per second with the host in the background", rates);
  assert.ok(rates.every((rate) => rate >= 27 && rate < 33));
  assert.ok(b.every((x) => x.term === 0));
  await host.front();
  if (areas) await host.until("lab.game.w.tick >= " + b[0].tick);
  await host.run("document.querySelector('#pause').click()");
  await host.until("lab.view==='pause'");
  if (areas) {
    const records = await Promise.all(
      [host, guest].map(async (page) => {
        await page.until("lab.room?.regions.paused && lab.room.regions.runtime?.settled");
        assert.ok(await page.run("!!lab.room.regions.runtime.thread"));
        return page.run("lab.room.regions.runtime.audit().then(result => result.copies[0])");
      }),
    );
    assert.ok(records[0]?.index > 0);
    assert.deepEqual(records[0], records[1]);
  } else await guest.until("lab.view==='waiting' && lab.checksum===" + (await host.run("lab.checksum")));
  console.log("PASS hidden coordinator kept pace and both copies agreed after switching tabs");
  // Freeze the coordinator's entire browser page in active play. Unlike
  // hiding the page, this prevents even the normal data callbacks running.
  await host.run("document.querySelector('[data-act=resume]').click()");
  await guest.until("lab.view==='game'");
  await guest.front();
  const before = await guest.sample();
  await host.lifecycle("frozen");
  try {
    await guest.until(
      "lab.room?.term===1 && lab.room.host && lab.room.canOrder && lab.view==='game' && lab.game?.w.players.length===1 && lab.game.w.tick>" +
        (before.tick + 10),
    );
  } finally {
    await host.lifecycle("active");
  }
  await host.until("lab.view==='fail' && !lab.room");
  await guest.until("lab.game.w.tick>" + (before.tick + 45));
  console.log(
    "PASS the active guest took over after a browser freeze and the previous owner stopped on wake",
  );
} finally {
  const done = once(browser, "exit");
  if (browser.kill()) await done;
  server.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 4 });
}
