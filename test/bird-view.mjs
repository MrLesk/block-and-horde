import assert from "node:assert/strict";
import { startingWorld } from "./workload.ts";
import { pin } from "./minimap.mjs";

// Exercise the real room links and worker cameras with the two camps well
// outside each other's combat view. One player is on a phone.
export async function checkBirdRoom(browser, url, errors) {
  let invite;
  const join = async (name, touch = false) => {
    const page = await browser.newPage({
      viewport: touch ? { width: 390, height: 844 } : { width: 1280, height: 720 },
      hasTouch: touch,
      isMobile: touch,
    });
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(10000);
    await page.addInitScript((name) => localStorage.setItem("bh-name", name), name);
    await page.goto(invite ?? url);
    if (!invite) {
      await page.click("[data-act=coop]");
      await page.click("[data-act=host]");
      await page.waitForFunction(() => lab.room?.ready);
      invite = await page.locator("#invite").inputValue();
    } else {
      await page.click("[data-act=ready]");
      await page.waitForFunction(() => lab.room?.registered && !lab.room.socket);
    }
    return page;
  };
  const host = await join("Oak"),
    phone = await join("Ash", true),
    other = await join("Elm");
  const pages = [host, phone, other];
  try {
    const w = startingWorld(3, 42, "split");
    Object.assign(w, { wave: 8, intermission: 0, spawning: 1, countdown: 1800 });
    await host.evaluate((w) => lab.launch(w), w);
    await Promise.all(
      pages.map((page) =>
        page.waitForFunction(
          () => lab.game?.viewOnly && lab.room.regions.running && lab.view === "game" && lab.game.w.tick > 24,
        ),
      ),
    );
    await pin(host, "ally", w.players[1]);
    await host.keyboard.press("v");
    const ash = host.locator('.bird-row[data-id="2"]');
    await ash.waitFor();
    assert.match(await ash.innerText(), /Ash/);
    await phone.mouse.move(160, 280);
    await phone.mouse.down();
    await host.waitForFunction(
      () => document.querySelector('.bird-row[data-id="2"] span')?.textContent === "Firing",
    );
    await phone.mouse.up();
    assert.equal(await host.evaluate(() => lab.game.w.players.some((p) => p.id === 2)), false);
    await host.locator("#bird-map").click({ position: { x: 400, y: 310 } });
    const expect = (p, order) =>
      p.waitForFunction(
        (text) => [...document.querySelectorAll(".team-order")].some((n) => n.textContent === text),
        order,
      );
    await expect(phone, "Attack D3 · Oak");
    await expect(other, "Attack D3 · Oak");
    await phone.locator("#minimap-frame").tap();
    await phone.locator("#bird-defend").tap();
    await phone.locator("#bird-map").tap({ position: { x: 240, y: 60 } });
    await expect(phone, "Defend E2 · You");
    await expect(host, "Defend E2 · Ash");
    await expect(other, "Defend E2 · Ash");
    for (const page of pages) assert.equal(await page.locator(".team-order").count(), 2);
    await phone.setViewportSize({ width: 667, height: 375 });
    await phone.locator("#bird-close").tap();
    await pin(phone, "ally", w.players[0]);
    await host.keyboard.press("Escape");
    await host.waitForFunction(() => lab.room.regions.runtime.view.raw.minimap?.team.size === 0);
    await pin(host, "ally", w.players[1]);
    await other.waitForFunction(() => !document.querySelector(".team-order"), null, { timeout: 13000 });
    console.log(
      "PASS distant actions, team orders in both directions, guest relay, expiry and compact cameras",
    );
  } finally {
    await Promise.all(pages.map((p) => p.close()));
  }
}
