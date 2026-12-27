import assert from "node:assert/strict";
import { pickTool } from "./pick-tool.mjs";
import {
  CX,
  CY,
  BARRICADE,
  FORTIFIED,
  equipment,
  BAZOOKA,
  FLAMETHROWER,
  SNIPER,
  LAUNCHER,
  WALL_HP,
  toolbar,
} from "../src/game.ts";
import { tileAt } from "./build-rows.mjs";
import { serve } from "../scripts/serve.mjs";

// Exercise later unlocks in the test build without waiting through every wave.
export async function checkTouchActions(browser) {
  const server = await serve({ port: 0, test: true });
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(4000);
  const cdp = browser.browserType().name() === "chromium" ? await page.context().newCDPSession(page) : null;
  const touch = (type, ...touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  const tap = (selector) => page.locator(selector).first().tap();
  const pick = (slot) => pickTool(page, slot);
  const center = async (selector, id = 1) => {
    const { x, y, width, height } = await page.locator(selector).boundingBox();
    return { id, x: x + width / 2, y: y + height / 2 };
  };
  const hint = (text) =>
    page.waitForFunction((s) => document.querySelector("#hint").textContent.includes(s), text);
  const preview = () => page.evaluate(() => lab.controls.read(lab.game.w.players[0]));
  const stock = () =>
    page.evaluate(() => {
      const { grenades, rockets } = lab.game.w.players[0];
      return [grenades, rockets];
    });
  const settle = async () => {
    const tick = await page.evaluate(() => lab.game.w.tick);
    await page.waitForFunction((n) => lab.game.w.tick >= n + 3, tick);
  };
  const neutral = async () => {
    const { dx, dy, fire, action } = await preview();
    assert.deepEqual([dx, dy, fire, action], [0, 0, 0, 0]);
    assert.equal(await page.evaluate(() => lab.controls.aiming), null);
    assert.deepEqual(
      await page.locator(".joystick b").evaluateAll((knobs) => knobs.map((k) => k.style.transform)),
      ["", ""],
    );
  };
  try {
    await page.addInitScript(() => {
      for (const event of ["pointerup", "lostpointercapture", "touchend", "pointercancel", "touchcancel"])
        window.addEventListener(
          event,
          (e) => {
            if (window.dropRelease) e.stopImmediatePropagation();
          },
          true,
        );
    });
    await page.goto("http://127.0.0.1:" + server.address().port);
    await tap("[data-act=solo]");
    // Check targeting against the real camera crop on a short portrait screen.
    await page.setViewportSize({ width: 320, height: 568 });
    await pick(2);
    await settle();
    const target = await tileAt(page, 3, 2);
    await page.touchscreen.tap(target.x, target.y);
    await page.waitForFunction(
      (n) => document.getElementById("amount").textContent === n + " left",
      equipment[BARRICADE].capacity - 1,
    );
    assert.deepEqual(
      await page.evaluate(() => {
        const b = lab.game.w.walls.at(-1);
        return [b.x, b.y, lab.game.w.players[0].barricades];
      }),
      [CX + 3, CY + 2, equipment[BARRICADE].capacity - 1],
    );
    await pick("Salvage");
    await page.touchscreen.tap(target.x, target.y);
    await page.waitForFunction((n) => lab.game.w.players[0].barricades === n, equipment[BARRICADE].capacity);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => lab.launch());
    await settle();
    const layout = () =>
      page.locator("#action-head button").evaluateAll((buttons) =>
        buttons.map((b) => {
          const { x, y, width, height } = b.getBoundingClientRect();
          return [b.dataset.group || b.id, x, y, width, height];
        }),
      );
    const opening = await layout();
    const order = () =>
      page.locator("#action-row .tool").evaluateAll((list) => list.map((b) => b.dataset.tool));
    assert.deepEqual(await order(), toolbar.slice(0, 9).map(String));
    assert.equal(await page.locator("#action-row .locked").count(), 6);
    await tap('button[data-group="Build"]');
    assert.deepEqual(await order(), [...toolbar.slice(9).map(String), "Salvage"]);
    assert.equal(await page.locator("#action-row .locked").count(), 3);
    await tap('button[data-group="Fight"]');
    await pick(5);
    await hint("Shotgun unlocks after wave 1");
    assert.equal((await preview()).slot, 0);
    // Let the real step finish wave one while both thumbs are still down.
    // Unlocks must change only the contents of the slots.
    await page.evaluate(() => {
      lab.game.w.zombies = [];
      lab.game.crowd.fill(0);
      Object.assign(lab.game.w, { wave: 1, intermission: 0, spawning: 1, countdown: 99999 });
    });
    await pick(1);
    const stick = await center("#stick");
    const attack = await center("#attack", 2);
    const right = { ...stick, x: stick.x + 36 };
    const shooting = { ...attack, y: attack.y - 36 };
    if (cdp) {
      await touch("touchStart", stick, attack);
      await touch("touchMove", right, shooting);
      assert.equal((await preview()).fire, 1);
    } else {
      await page.mouse.move(right.x, right.y);
      await page.mouse.down();
    }
    assert.equal((await preview()).dx, 1);
    await page.evaluate(() => (lab.game.w.spawning = 0));
    await page.locator("#hud #unlock").waitFor();
    await page.locator('.tool[data-tool="5"]:not(.locked)').waitFor({ state: "attached" });
    assert.equal(await page.locator("#number").textContent(), "Wave 02");
    assert.equal(await page.locator("#skip").isHidden(), true);
    assert.ok(await page.locator("#notice small").isVisible());
    assert.match(await page.locator("#left").textContent(), /\d+ left/);
    assert.deepEqual(await layout(), opening);
    assert.equal(await page.locator("#action-row .locked").count(), 5);
    assert.deepEqual(await center("#stick"), stick);
    assert.deepEqual(await center("#attack", 2), attack);
    const moving = await preview();
    assert.equal(moving.dx, 1, "the original movement finger stays in control");
    assert.equal(moving.fire, 0, "clear the combat trigger");
    assert.notEqual(await page.locator("#stick b").evaluate((knob) => knob.style.transform), "");
    const position = () => page.evaluate(() => lab.game.w.players.map(({ x, y }) => [x, y]));
    const before = await position();
    await settle();
    assert.ok((await position())[0][0] > before[0][0], "still moving without a new touch");
    if (cdp) await touch("touchEnd");
    else await page.mouse.up();
    await neutral();
    const stopped = await position();
    await settle();
    await neutral();
    assert.deepEqual(await position(), stopped);
    assert.equal((await preview()).slot, 1);
    // Also cover WebKit's pointer path with every release callback suppressed.
    await page.evaluate(() => (window.dropRelease = true));
    await page.mouse.move(right.x, right.y);
    await page.mouse.down();
    assert.equal((await preview()).dx, 1);
    await page.mouse.up();
    await neutral();
    await page.evaluate(() => (window.dropRelease = false));
    if (cdp) {
      // Simulate the browser reporting a touch ending without its pointerup.
      // Only that stick should reset. A new gesture must work immediately.
      await touch("touchStart", right, shooting);
      assert.equal((await preview()).dx, 1);
      await page.locator("#stick").evaluate((pad) => pad.dispatchEvent(new TouchEvent("touchend")));
      assert.equal((await preview()).dx, 0);
      assert.equal((await preview()).fire, 1);
      await touch("touchEnd");
      await neutral();
      // Even if all release notifications are lost, the browser drops
      // pointer capture. Check each stick independently on the next read.
      await page.evaluate(() => {
        window.dropRelease = true;
        const pad = document.getElementById("stick");
        pad.addEventListener("pointerdown", (e) => (window.moveFinger = e.pointerId), { once: true });
      });
      await touch("touchStart", right, shooting);
      assert.equal((await preview()).dx, 1);
      await page.evaluate(() => document.getElementById("stick").releasePointerCapture(window.moveFinger));
      assert.equal((await preview()).dx, 0);
      assert.equal((await preview()).fire, 1);
      await touch("touchEnd");
      await neutral();
      await page.evaluate(() => (window.dropRelease = false));
      await touch("touchStart", right);
      assert.equal((await preview()).dx, 1);
      await page.setViewportSize({ width: 844, height: 390 });
      await settle();
      await neutral();
      await touch("touchEnd");
      await page.setViewportSize({ width: 390, height: 844 });
    }
    // The unlock must leave the small-screen controls free.
    await pick(2);
    for (const [width, height] of [
      [320, 568],
      [568, 320],
    ]) {
      await page.setViewportSize({ width, height });
      await settle();
      for (const [first, second] of [
        ["#unlock", "#picker"],
        ["#unlock", "#wave"],
        ["#unlock", "#equipment"],
        ["#unlock", "#attack"],
        ["#unlock", "#touch-tools"],
        ["#attack", "#touch-tools"],
        ["#stick", "#touch-tools"],
        ["#unlock", "#stick"],
      ]) {
        const a = await page.locator(first).boundingBox();
        const b = await page.locator(second).boundingBox();
        assert.ok(a && b, first + " and " + second + " should be visible");
        assert.ok(
          a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y,
          first + " overlaps " + second + " at " + width + "x" + height,
        );
      }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    console.log("Wave clear, stable stick positions and fresh input after an interrupted drag passed");
    await page.evaluate(() => {
      lab.launch();
      Object.assign(lab.game.w, { wave: 4, intermission: 0, spawning: 1, countdown: 99999 });
    });
    await pick(2);
    await hint("Tap to place\nHold and drag for a row");
    assert.equal(await page.locator("#turn").count(), 0);
    assert.equal(await page.locator("#amount").textContent(), equipment[BARRICADE].capacity + " left");
    if (cdp) {
      // A wall follows the captured finger and commits only at the final position.
      const here = { id: 1, x: 195, y: 430 };
      const there = { ...here, x: 260, y: 422 };
      await touch("touchStart", here);
      await hint("Space blocked");
      await touch("touchMove", there);
      await hint("Release to place");
      const lens = page.locator("#build-lens");
      await lens.waitFor({ state: "visible" });
      const r = await lens.boundingBox();
      assert.ok(r.y + r.height < there.y - 32, "the preview stays above the thumb");
      assert.ok((await preview()).ax > 30);
      assert.equal(
        await page.evaluate(() => lab.game.w.players[0].barricades),
        equipment[BARRICADE].capacity,
      );
      await touch("touchCancel");
      await lens.waitFor({ state: "hidden" });
      await settle();
      assert.equal(
        await page.evaluate(() => lab.game.w.players[0].barricades),
        equipment[BARRICADE].capacity,
      );
      // A wall in preview at wave clear must not be built by the old finger.
      await touch("touchStart", there);
      await hint("Release to place");
      await page.evaluate(() => (lab.game.w.spawning = 0));
      await page.locator("#unlock").waitFor();
      await neutral();
      const barricades = await page.evaluate(() => lab.game.w.players[0].barricades);
      await touch("touchEnd");
      await settle();
      assert.equal(await page.evaluate(() => lab.game.w.players[0].barricades), barricades);
      assert.equal((await preview()).slot, 2);
      await touch("touchStart", here);
      await touch("touchMove", there);
      await touch("touchEnd");
      await page.waitForFunction((n) => lab.game.w.players[0].barricades === n - 1, barricades);
      assert.deepEqual(
        await page.evaluate(() => {
          const { game } = lab;
          const wall = game.w.walls.at(-1);
          return [wall.x, wall.y, game.barriers.filter((b) => b === wall).length];
        }),
        [CX + 4, CY, 1],
      );
      // Hold to arm a row. A stationary thumb is still just a preview.
      const from = { ...(await tileAt(page, -3, -2)), id: 1 };
      const to = { ...(await tileAt(page, 3, -2)), id: 1 };
      await touch("touchStart", from);
      await hint("Drag for a row");
      assert.equal(await page.evaluate(() => lab.game.w.players[0].barricades), barricades - 1);
      await touch("touchMove", to);
      await hint("Lift to stop");
      await page.waitForFunction((n) => lab.game.w.players[0].barricades === n - 8, barricades);
      assert.equal(await lens.evaluate((el) => el.style.borderColor), "rgb(114, 255, 185)");
      await touch("touchMove", from);
      await touch("touchEnd");
      await settle();
      assert.equal(await page.evaluate(() => lab.game.w.players[0].barricades), barricades - 8);
      assert.deepEqual(
        await page.evaluate(() => lab.game.w.walls.slice(-7).map((w) => [w.x, w.y])),
        Array.from({ length: 7 }, (_, i) => [CX - 3 + i, CY - 2]),
      );
      await lens.waitFor({ state: "hidden" });
      await neutral();
      // A long press released on a button cancels without spending anything.
      await touch("touchStart", { ...(await tileAt(page, -2, 2)), id: 1 });
      await hint("Drag for a row");
      await touch("touchMove", await center("#stick"));
      await touch("touchEnd");
      await settle();
      assert.equal(await page.evaluate(() => lab.game.w.players[0].barricades), barricades - 8);
      await neutral();
      await page.evaluate(() => (lab.game.w.walls.at(-1).hp = 1));
      await pick(3);
      await touch("touchStart", to);
      await hint("Release to repair\nUses 1 barricade");
      assert.equal(await page.locator("#picker").getAttribute("data-tool"), "2");
      assert.equal(await page.textContent("#amount"), barricades - 8 + " left");
      assert.equal(await page.evaluate(() => lab.game.w.players[0].barricades), barricades - 8);
      await touch("touchEnd");
      await page.waitForFunction((n) => lab.game.w.players[0].barricades === n - 9, barricades);
      assert.equal(await page.evaluate(() => lab.game.w.walls.at(-1).hp), WALL_HP);
      assert.equal(await page.locator("#picker").getAttribute("data-tool"), "3");
      assert.equal(await page.evaluate(() => lab.game.w.players[0].fortified), equipment[FORTIFIED].capacity);
      await pick("Salvage");
      const walls = await page.evaluate(() => {
        lab.game.w.walls.at(-1).hp--;
        return lab.game.w.walls.length;
      });
      await touch("touchStart", to);
      await hint("Damaged wall");
      assert.equal(await page.textContent("#amount"), "No return");
      await touch("touchEnd");
      await page.waitForFunction((n) => lab.game.w.walls.length === n - 1, walls);
      assert.equal(await page.evaluate(() => lab.game.w.players[0].barricades), barricades - 9);
      // An intact wall can also be removed without a return when the supply is full.
      const max = equipment[BARRICADE].capacity;
      await page.evaluate((n) => (lab.game.w.players[0].barricades = n), max);
      await touch("touchStart", from);
      await hint("Supply full");
      assert.equal(await page.textContent("#amount"), "No return");
      await touch("touchEnd");
      await page.waitForFunction((n) => lab.game.w.walls.length === n - 2, walls);
      assert.equal(await page.evaluate(() => lab.game.w.players[0].barricades), max);
      assert.equal(await page.evaluate(() => lab.arena.labels.at(-1)?.msg), "Removed");
      console.log("Touch placement, hold and drag, backtracking, cancellation, repair and salvage passed");
    }

    await page.evaluate(() => {
      // Leftover wave 5 zombies can reach the grenade targets on a slow
      // phone. A first-kill crate hint would mask the aiming hints here.
      lab.game.w.zombies = [];
      lab.game.crowd.fill(0);
      Object.assign(lab.game.w, { wave: 16, intermission: 0, spawning: 1, countdown: 99999 });
    });
    await tap('button[data-group="Fight"]');
    await page.locator('.tool[data-tool="' + SNIPER + '"]:not(.locked)').waitFor({ state: "attached" });
    assert.deepEqual(await layout(), opening);
    assert.equal(await page.locator("#action-row .locked").count(), 0);
    await pick(FLAMETHROWER);
    assert.equal(await page.locator("#item").textContent(), "Flamethrower");
    assert.equal(await page.locator("#amount").textContent(), "90 / 90");
    await pick(SNIPER);
    assert.equal(await page.locator("#item").textContent(), "Sniper");
    assert.equal(await page.locator("#amount").textContent(), "12 / 12");
    await pick(3);
    for (const [width, height] of [
      [320, 568],
      [360, 780],
      [512, 320],
      [568, 320],
      [667, 375],
      [740, 360],
      [844, 390],
      [932, 430],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      await settle();
      for (const selector of ["#action-head button", "#build-tabs button", "#tool-wheel .tool"]) {
        if (selector.startsWith("#tool-wheel")) await tap("#picker");
        const misses = await page.evaluate((selector) => {
          const failed = [];
          const buttons = [...document.querySelectorAll(selector)];
          if (buttons.length !== (selector.startsWith("#tool-wheel") ? 7 : selector.startsWith("#build-tabs") ? 3 : 4)) failed.push("missing targets");
          for (const slot of buttons) {
            const r = slot.getBoundingClientRect();
            if (r.width < 44 || r.height < 44) failed.push(slot.title + " too small");
            // Pixel-art buttons have clipped corners. Check just inside each edge.
            for (const x of [r.left + 6, r.right - 6])
              for (const y of [r.top + 6, r.bottom - 6])
                if (document.elementFromPoint(x, y)?.closest("button") !== slot)
                  failed.push(slot.title || slot.id);
          }
          for (const label of document.querySelectorAll("#picker #item, #picker #amount"))
            if (label.scrollWidth > label.clientWidth + 1) failed.push("clipped name or supply");
          return failed;
        }, selector);
        assert.deepEqual(misses, [], "equipment at " + width + "x" + height + ": " + misses.join(", "));
      }
      await tap("#tool-wheel .hub");
    }

    if (cdp) {
      // Touch near the edge while steering, then slide out before lifting.
      const left = await center("#stick");
      left.x += 25;
      await tap('button[data-group="Fight"]');
      await tap("#picker");
      const slot = await page.locator('#tool-wheel .tool[data-tool="1"]').boundingBox();
      const finger = { x: slot.x + 6, y: slot.y + 6, id: 2 };
      await touch("touchStart", left);
      await touch("touchStart", left, finger);
      await touch("touchMove", left, { ...finger, x: finger.x - 15 });
      assert.equal(await page.locator("#item").textContent(), "Uzi");
      assert.equal((await preview()).dx, 1);
      await touch("touchEnd");
      await settle();
    }

    const pad = await center("#attack");
    const start = async (offset = 0) => {
      if (cdp) return touch("touchStart", { ...pad, x: pad.x + offset });
      await page.mouse.move(pad.x + offset, pad.y);
      await page.mouse.down();
    };
    const drag = (x, y) =>
      cdp
        ? touch("touchMove", { ...pad, x: pad.x + x, y: pad.y + y })
        : page.mouse.move(pad.x + x, pad.y + y);
    const lift = () => (cdp ? touch("touchEnd") : page.mouse.up());

    await pick(LAUNCHER);
    const drum = () => page.evaluate(() => lab.game.w.players[0].drum);
    assert.equal(await drum(), 6);
    await start();
    await drag(36, 0);
    await hint("Release to fire");
    await drag(0, 0);
    await lift();
    await settle();
    assert.equal(await drum(), 6, "centering cancels a launcher round");
    await start();
    await drag(-42, -20);
    const aim = await preview();
    assert.equal(aim.fire, 0);
    await lift();
    await page.waitForFunction(() => lab.game.w.grenades.length > 0);
    const round = await page.evaluate(() => lab.game.w.grenades[0]);
    assert.deepEqual([round.kind, round.tx - round.x, round.ty - round.y], [LAUNCHER, aim.ax, aim.ay]);
    assert.equal(await drum(), 5);
    await start();
    await drag(36, 0);
    await lift();
    await page.waitForFunction(() => !lab.game.w.grenades.length && lab.game.w.players[0].drum === 4);
    await page.touchscreen.tap(188, 420);
    await page.waitForFunction(() => !lab.game.w.grenades.length && lab.game.w.players[0].drum === 3);
    assert.deepEqual(await stock(), [6, 5]);
    await pick(4);
    await hint("Tap ground");
    await start();
    await drag(0, -22);
    await hint("Release to throw");
    const near = await preview();
    await drag(0, -54);
    await page.waitForFunction((y) => lab.controls.read(lab.game.w.players[0]).ay < y, near.ay);
    const far = await preview();
    assert.ok(far.ay < near.ay && near.ay < 0);
    assert.deepEqual(await stock(), [6, 5]);
    await lift();
    await page.waitForFunction(() => lab.game.w.grenades.length === 1);
    assert.equal(
      await page.evaluate(() => {
        const g = lab.game.w.grenades[0];
        return g.ty - g.y;
      }),
      far.ay,
    );
    await settle();
    assert.deepEqual(await stock(), [5, 5]);
    if (cdp) {
      await touch("touchStart", { id: 1, x: 240, y: 395 });
      await touch("touchMove", { id: 1, x: 210, y: 310 });
      await hint("Release to throw");
      assert.deepEqual(await stock(), [5, 5]);
      await touch("touchCancel");
      await settle();
      assert.deepEqual(await stock(), [5, 5]);
      await touch("touchStart", { id: 1, x: 240, y: 395 });
      await touch("touchMove", { id: 1, x: 210, y: 310 });
      await page.waitForFunction(() => lab.controls.read(lab.game.w.players[0]).ay < -60);
      const target = await preview();
      await touch("touchEnd");
      await page.waitForFunction(() => lab.game.w.players[0].grenades === 4);
      assert.deepEqual(
        await page.evaluate(() => {
          const g = lab.game.w.grenades.at(-1);
          return [g.tx - g.x, g.ty - g.y];
        }),
        [target.ax, target.ay],
      );
    }
    await page.touchscreen.tap(188, 420);
    await settle();
    const remaining = cdp ? 3 : 4;
    assert.deepEqual(await stock(), [remaining, 5]);

    // The bazooka unlocks after wave 3. Both idle and aiming hints retire
    // after two waves, without disabling the aiming guide or the shot.
    await page.evaluate(() => (lab.game.w.wave = 4));
    await settle();
    await pick(BAZOOKA);
    await hint("Drag right stick");
    await page.evaluate(() => (lab.game.w.wave = 5));
    await settle();
    await start();
    await drag(36, 0);
    await hint("Center to cancel");
    await drag(0, 0);
    await lift();
    await page.evaluate(() => (lab.game.w.wave = 6));
    await settle();
    assert.equal(await page.textContent("#hint"), "");
    await start(-24);
    await settle();
    await lift();
    await settle();
    assert.deepEqual(await stock(), [remaining, 5]);
    await start();
    await drag(48, 0);
    await drag(0, 0);
    await lift();
    await settle();
    assert.deepEqual(await stock(), [remaining, 5]);
    await start(-24);
    await drag(-44, 0);
    await drag(0, -60);
    await settle();
    assert.equal(await page.textContent("#hint"), "");
    assert.equal(await page.evaluate(() => lab.controls.aiming), "stick");
    assert.equal((await preview()).fire, 0);
    assert.deepEqual(await stock(), [remaining, 5]);
    await lift();
    await page.waitForFunction(() => lab.game.w.players[0].rockets === 4);
    assert.equal(await page.evaluate(() => lab.arena.aim.get(1)?.y), -1);
    await page.waitForFunction(() => !lab.game.w.players[0].cool);
    await start();
    await drag(50, 0);
    if (cdp) await touch("touchCancel");
    else {
      await page.keyboard.press("Escape");
      await lift();
      await tap("[data-act=resume]");
    }
    await settle();
    assert.deepEqual(await stock(), [remaining, 4]);
    if (cdp) {
      // Changing slots during a pull must not fire either item on release.
      await start();
      await drag(-36, 0);
      await touch("touchStart", { ...pad, x: pad.x - 36 }, await center("#picker", 2));
      await lift();
      await tap('#tool-wheel .tool[data-tool="1"]');
      await settle();
      assert.equal(await page.locator("#item").textContent(), "Uzi");
      assert.equal(await page.evaluate(() => lab.game.w.players[0].ammo), 60);
      assert.deepEqual(await stock(), [remaining, 4]);
    }
    await page.evaluate(() => (lab.game.w.wave = 8));
    await pick(BAZOOKA);
    await settle();
    assert.equal(await page.textContent("#hint"), "");
    // Keep an aim held across the wave boundary. Lifting in the next wave
    // must not spend any of the newly refilled ammunition.
    await start();
    await drag(36, 0);
    await page.evaluate(() => {
      lab.game.w.zombies = [];
      lab.game.crowd.fill(0);
      lab.game.w.spawning = 0;
    });
    await page.waitForFunction(() => lab.game.w.wave === 9);
    await neutral();
    const refilled = await stock();
    assert.equal(await page.evaluate(() => lab.game.w.intermission), 0);
    await lift();
    await settle();
    await neutral();
    assert.deepEqual(await stock(), refilled);
    assert.deepEqual(errors, []);
    console.log("Touch targets, building previews, grenade distance and bazooka release passed");
  } finally {
    await page.close();
    server.close();
  }
}
