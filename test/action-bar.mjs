import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { serve } from "../scripts/serve.mjs";
import { equipment, toolbar, BARRICADE, SNARE, SPIKES, FORTIFIED, SNIPER, FLAMETHROWER, TURRET, LAUNCHER, CX, CY, COLS, coord } from "../src/game.ts";
import { checkBirdRoom } from "./bird-view.mjs";
import { tileAt } from "./build-rows.mjs";
import { checkMinimap, checkBirdView } from "./minimap.mjs";

const engine = process.env.BROWSER === "webkit" ? webkit : chromium;
const server = await serve({ port: 0, test: true });
const url = "http://127.0.0.1:" + server.address().port + "/";
const browser = await engine.launch();
const errors = [];
const frames = (page, n = 3) =>
  page.evaluate(async (count) => {
    for (let i = 0; i < count; i++) await new Promise((r) => requestAnimationFrame(r));
  }, n);
const player = (p) => p.evaluate(() => lab.game.w.players[0]);
const selected = async (p, name) => {
  await p.waitForFunction((expected) => document.querySelector("#item").textContent === expected, name);
  assert.equal(await p.locator(".tool[aria-pressed=true]").getAttribute("aria-label"), name);
};
const placed = async (p, kind, left) => {
  await p.waitForFunction(([stock, n]) => lab.game.w.players[0][stock] === n, [equipment[kind].stock, left]);
  assert.equal(await p.evaluate(() => lab.game.w.walls.at(-1)?.kind), kind);
  // The simulation can place a wall between two paints of the supply count.
  await frames(p, 1);
  assert.equal(await p.textContent("#amount"), left + " left");
};
const center = async (p, selector, id = 1) => {
  const box = await p.locator(selector).boundingBox();
  assert.ok(box, selector + " must be visible");
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2), id };
};
// Chromium can find a word for macOS Look Up even with user-select disabled.
// Check the text hit beneath the pointer without simulating a force click.
async function checkLookupTarget(p, selector) {
  if (engine !== chromium) return;
  const hit = await p.locator(selector).evaluate((label) => {
    const box = label.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    return {
      inside: label.closest("button, .hub, #selected").contains(document.elementFromPoint(x, y)),
      text: document.caretPositionFromPoint(x, y)?.offsetNode.nodeType === Node.TEXT_NODE,
    };
  });
  assert.deepEqual(hit, { inside: true, text: false }, selector);
}
async function open({ touch = false, controller, classic = false } = {}) {
  const page = await browser.newPage({
    viewport: touch ? { width: 844, height: 390 } : { width: 1280, height: 720 },
    hasTouch: touch,
    isMobile: touch,
  });
  page.setDefaultTimeout(4000);
  page.on("pageerror", (e) => errors.push(e.message));
  if (controller) {
    await page.route("**/main.js", async (route) => {
      await controller;
      await route.continue();
    });
    await page.addInitScript(() => {
      window.pad = {
        connected: true,
        index: 0,
        mapping: "standard",
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
      };
      Object.defineProperty(navigator, "getGamepads", { value: () => (window.pad ? [window.pad] : []) });
    });
  }
  await page.goto(url + (classic ? "?controls=classic" : ""), {
    waitUntil: controller ? "domcontentloaded" : "load",
  });
  await page.evaluate(() => document.fonts.ready);
  if (!controller) {
    await page.locator("[data-act=solo]").first()[touch ? "tap" : "click"]();
    await page.locator("#arena").waitFor();
    assert.equal((await player(page)).health, 100);
  }
  return page;
}
// Test the real opening first. Set up a later wave to exercise every unlock
// with normal input and no enemies between the player and the target tile.
async function lateWave(p) {
  await p.evaluate(() => {
    lab.launch();
    Object.assign(lab.game.w, { wave: 16, intermission: 0, spawning: 1, countdown: 99999 });
  });
  await p.waitForFunction(() => lab.controls.cleared === 15);
  assert.equal((await player(p)).barricades, equipment[BARRICADE].capacity);
  assert.equal(await p.locator(".tool.locked").count(), 0);
}
async function collectCrate(p) {
  await p.evaluate(() => {
    const g = lab.game;
    const [player] = g.w.players;
    g.w.crates.push({ x: player.x, y: player.y, end: g.w.tick + 300 });
    g.collect(player);
  });
  await frames(p);
  assert.equal((await player(p)).turrets, 1);
}
async function desktop() {
  const classic = await open({ classic: true });
  await classic.keyboard.press("7");
  assert.equal(await classic.locator("#item").textContent(), "Barricade");
  assert.equal(await classic.locator("#resource").textContent(), "Defensive");
  assert.equal(await classic.getAttribute('#defenses [data-slot="' + SPIKES + '"]', "aria-description"), "Traps");
  assert.equal(await classic.locator("#amount").textContent(), equipment[BARRICADE].capacity + " left");
  assert.equal(await classic.locator("#action-head").count(), 0);
  await checkLookupTarget(classic, '#slots button[aria-pressed="true"] span');
  const item = await center(classic, "#item");
  assert.equal(await classic.evaluate(({ x, y }) => document.elementFromPoint(x, y).id, item), "arena");
  await classic.setViewportSize({ width: 640, height: 480 });
  await checkLookupTarget(classic, "#item");
  await lateWave(classic);
  await classic.keyboard.press("t");
  assert.equal(await classic.textContent("#item"), "Turret");
  await classic.keyboard.press("l");
  assert.equal(await classic.locator("#item").textContent(), "Grenade Launcher");
  await classic.keyboard.press("9");
  assert.equal(await classic.locator("#item").textContent(), "Spike wall");
  await classic.close();

  const p = await open();
  const press = (k) => p.keyboard.press(k);
  const lookUp = (selector) =>
    p
      .locator(selector)
      .first()
      .evaluate((element) =>
        element.dispatchEvent(new Event("webkitmouseforcewillbegin", { bubbles: true, cancelable: true })),
      );
  assert.equal(await lookUp("#arena"), false, "firm clicks stay in the game");
  assert.equal(await lookUp("#item"), false);
  assert.ok(await p.locator("#skip").isHidden());
  await checkLookupTarget(p, "#item");
  await checkLookupTarget(p, "button[data-group=Build]");
  await press("7");
  await selected(p, "Pistol");
  assert.match(await p.locator("#hint").textContent(), /after wave 6/);
  await press("8");
  await selected(p, "Pistol");
  await press("9");
  await selected(p, "Pistol");
  assert.match(await p.locator("#hint").textContent(), /after wave 15/);
  await press("BracketLeft");
  await selected(p, "Grenade");
  await p.getByRole("button", { name: "Build", exact: true }).click();
  await selected(p, "Barricade");
  const tab = (name) => p.getByRole("button", { name, exact: true });
  const visible = () => p.locator("#action-row .tool:visible .tool-label").allTextContents();
  assert.deepEqual(await p.locator("#build-tabs button").allTextContents(), ["Defensive", "Traps", "Offensive"]);
  assert.deepEqual(await visible(), ["Barricade", "Fortified wall", "Salvage"]);
  await tab("Traps").click();
  await selected(p, "Snare");
  assert.deepEqual(await visible(), ["Spike wall", "Blast wall", "Snare", "Salvage"]);
  assert.equal(await tab("Traps").getAttribute("aria-pressed"), "true");
  assert.equal(await p.locator("#action-row .tool[aria-pressed=true] small").textContent(), "1 zombie · 30s");
  await tab("Offensive").click();
  await selected(p, "Snare");
  assert.match(await p.textContent("#hint"), /Turret unlocks after wave 8/);
  await tab("Defensive").click();
  await selected(p, "Barricade");
  for (const [name, key] of Object.entries({ Fight: "F", Build: "B", Mark: "M" })) {
    const tab = p.getByRole("button", { name, exact: true });
    assert.equal(await tab.locator("kbd").textContent(), key);
    assert.equal(await tab.getAttribute("aria-keyshortcuts"), key);
  }
  await checkLookupTarget(p, "#amount");
  await press("3");
  await selected(p, "Barricade");
  assert.match(await p.locator("#hint").textContent(), /after wave 2/);
  await press("5");
  await selected(p, "Barricade");
  assert.match(await p.locator("#hint").textContent(), /after wave 8/);
  await press("f");
  assert.equal(await p.getAttribute("#hud", "data-group"), "Fight", "F works before wave 6");
  await selected(p, "Pistol");
  await lateWave(p);
  for (const [i, id] of toolbar.slice(0, 9).entries()) {
    await press(String(i + 1));
    await selected(p, equipment[id].name);
  }
  await press("q");
  await selected(p, "Sniper");
  await press("q");
  await selected(p, "Grenade Launcher");
  await press("BracketRight");
  await selected(p, "Pistol");
  await p.mouse.wheel(0, -110);
  await selected(p, "Grenade Launcher");
  await press("Control+7");
  await selected(p, "Grenade Launcher");
  await press("8");
  await selected(p, "Sniper");
  await press("b");
  await press("Numpad3");
  await selected(p, "Spike wall");
  assert.equal(await p.getAttribute("#picker", "data-category"), "Traps");
  await tab("Offensive").click();
  await selected(p, "Turret");
  assert.deepEqual(await visible(), ["Turret", "Salvage"]);
  await press("n");
  await selected(p, "Snare");
  await press("3");
  await selected(p, "Spike wall");
  await p.keyboard.down("q");
  await p.locator("#tool-wheel").waitFor();
  const fortified = await center(p, '#tool-wheel .tool[data-tool="' + FORTIFIED + '"]');
  await p.mouse.move(fortified.x, fortified.y);
  assert.equal(await p.textContent("#tool-wheel .hub small"), "Defensive");
  await p.keyboard.up("q");
  await selected(p, "Fortified wall");
  for (const [width, height] of [[320, 568], [381, 700], [480, 385], [720, 480], [1280, 720]]) {
    await p.setViewportSize({ width, height });
    const fits = await p.evaluate(() => {
      const labels = document.querySelectorAll("#picker #item, #build-tabs button, #action-row .tool-label");
      return [...labels].every((label) => label.scrollWidth <= label.clientWidth + 1) &&
        [...document.querySelectorAll("#action-row .tool:not([hidden]), #build-tabs button")].every((button) => {
          const r = button.getBoundingClientRect();
          return button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        });
    });
    assert.ok(fits, "Build labels and buttons at " + width);
  }
  await tab("Traps").click();
  await selected(p, "Spike wall");
  await tab("Snare").click();
  await selected(p, "Snare");
  await tab("Spike wall").click();
  await selected(p, "Spike wall");
  await press("m");
  await selected(p, "Rally");
  await press("f");
  await selected(p, "Sniper");
  await press("f");
  await selected(p, "Sniper");
  await press("b");
  await selected(p, "Spike wall");
  const spot = await tileAt(p, 3, 2);
  await p.mouse.click(spot.x, spot.y);
  const spikes = equipment[SPIKES].capacity - 1;
  await placed(p, SPIKES, spikes);
  assert.equal(
    await p.textContent('.tool[data-tool="2"] .tool-count'),
    String(equipment[BARRICADE].capacity),
  );
  assert.equal(await p.textContent('.tool[data-tool="6"] .tool-count'), String(spikes));
  assert.equal((await player(p)).spikes, spikes);
  await press("m");
  await press("2");
  await selected(p, "Danger");
  await checkLookupTarget(p, '.tool[aria-pressed="true"] .tool-label');
  await p.mouse.click(spot.x + 30, spot.y);
  await selected(p, "Spike wall");
  assert.equal(await p.locator(".marker").count(), 1);
  assert.equal((await player(p)).spikes, spikes);
  await press("7");
  await press("m");
  await press("Escape");
  await selected(p, "Salvage");
  await p.mouse.click(spot.x, spot.y);
  await p.waitForFunction((n) => lab.game.w.players[0].spikes === n, equipment[SPIKES].capacity);
  await press("b");
  await selected(p, "Sniper");
  await p.mouse.click(spot.x, spot.y, { button: "right" });
  await p.waitForFunction((kind) => lab.game.w.walls.at(-1).kind === kind, SPIKES);
  await selected(p, "Sniper");
  await p.keyboard.down("q");
  await p.locator("#tool-wheel").waitFor();
  await checkLookupTarget(p, "#tool-wheel .hub");
  const point = await center(p, '.tool[data-tool="' + FLAMETHROWER + '"]');
  await p.mouse.move(point.x, point.y);
  await p.keyboard.up("q");
  await selected(p, "Flamethrower");
  await p.mouse.down();
  await p.waitForFunction(() => lab.arena.flameVolume > 0);
  const started = await p.evaluate(() => lab.arena.aim.get(1).started);
  await p.mouse.move(1100, 360);
  await p.waitForFunction(() => lab.game.w.players[0].fuel < 87);
  const flame = await p.evaluate(() => lab.arena.aim.get(1));
  assert.equal(flame.started, started, "damage ticks must not restart the flame");
  assert.ok(flame.x > 0.99, "aim follows a turn while firing");
  await press("b");
  await p.mouse.up();
  const after = await player(p);
  await frames(p, 9);
  assert.equal((await player(p)).fuel, after.fuel);
  assert.equal(await p.evaluate(() => lab.arena.flameVolume), 0);
  await press("Escape");
  await press("Escape");
  assert.equal(await lookUp("[data-act=resume]"), true, "menus retain native behavior");
  await p.locator("[data-act=resume]").first().click();
  await selected(p, "Flamethrower");
  await p.evaluate(() => (lab.game.w.players[0].fuel = 0));
  await selected(p, "Minigun");
  await press("r");
  await selected(p, "Sniper");
  await p.close();
  console.log(
    "Classic keys, F/B shortcuts, all nine Fight slots, locks, cycling, swap, placement, salvage, Map, cancel, wheel and fallback passed",
  );
}

async function snare() {
  const p = await open();
  await p.evaluate(() => {
    lab.launch();
    Object.assign(lab.game.w, { wave: 1, spawning: 1, countdown: 99999 });
  });
  await p.keyboard.press("b");
  await p.locator('#build-tabs [data-category="Traps"]').click();
  await selected(p, "Snare");
  const aim = await tileAt(p, 3, 0);
  await p.mouse.click(aim.x, aim.y);
  await placed(p, SNARE, equipment[SNARE].capacity - 1);
  await p.evaluate(([x, y, cols]) => {
    const { game: g } = lab;
    g.w.spawning++;
    g.spawnAt(x + 4 + y * cols, g.w.nextId++, g.w.spawned++, 0);
    g.w.zombies.at(-1).delay = 1;
  }, [CX, CY, COLS]);
  await p.waitForFunction((hp) => lab.game.w.walls.at(-1).hp < hp - 10, equipment[SNARE].hp);
  await p.keyboard.press("f");
  await p.mouse.click(aim.x, aim.y);
  await p.waitForFunction(() => lab.game.w.kills === 1);
  assert.equal(await p.evaluate((kind) => lab.game.w.walls.some((w) => w.kind === kind), SNARE), false);
  assert.equal((await player(p)).snares, equipment[SNARE].capacity - 1);
  await p.close();
  console.log("Traps tab, placement, capture and shooting the captive passed");
}

async function turret() {
  const p = await open();
  await p.setViewportSize({ width: 960, height: 600 });
  // End wave 8 through the normal simulation and use the actual reward button.
  await p.evaluate(() => {
    lab.launch();
    Object.assign(lab.game.w, { wave: 8, intermission: 0, spawning: 0 });
  });
  await p.locator("#unlock").waitFor();
  assert.match(await p.textContent("#unlock"), /In gold crates.*Turret.*barricades.*B then 5/);
  assert.ok(await p.locator("#unlock kbd").isVisible());
  assert.ok(await p.locator("#unlock em").isVisible());
  await p.locator("#unlock").click();
  await selected(p, "Turret");
  assert.equal((await player(p)).turrets, 0);
  const empty = await tileAt(p, 3, -4);
  await p.mouse.click(empty.x, empty.y);
  await p.waitForFunction(() => document.getElementById("hint").textContent.includes("gold crate"));
  assert.equal((await player(p)).built, 0);
  await p.evaluate(() => {
    const w = lab.game.w;
    const [player] = w.players;
    w.crates.push({ x: player.x, y: player.y, end: w.tick + 300 });
  });
  await p.keyboard.down("d");
  await p.waitForFunction(() => lab.game.w.players[0].turrets === 1);
  await p.keyboard.up("d");
  await p.waitForFunction(() => lab.arena.labels.some((a) => a.msg.includes("+Turret")));
  const spot = await tileAt(p, 3, -4, { x: coord(CX), y: coord(CY) });
  await p.mouse.click(spot.x, spot.y);
  await placed(p, TURRET, 0);
  await p.keyboard.press("f");
  await selected(p, "Pistol");
  await p.evaluate((tile) => {
    const g = lab.game;
    g.spawnAt(tile, g.w.nextId++, g.w.spawned++, 0);
    g.w.zombies.at(-1).delay = 100;
  }, CX + 3 + (CY - 7) * COLS);
  await p.waitForFunction(() => lab.game.w.players[0].kills === 1);
  assert.equal(await p.evaluate(() => lab.arena.turretAim.size), 1);
  assert.equal(await p.evaluate(() => lab.arena.aim.has(1)), false, "turret fire never turns the player");
  await p.keyboard.press("t");
  await selected(p, "Turret");
  await p.close();
  console.log("Crate-only turret, placement behind a barricade, automatic fire and shortcut passed");
}

async function mobile() {
  const p = await open({ touch: true });
  const tap = async (sel) => {
    await p.locator(sel).tap();
    await frames(p);
  };
  const pick = async (id) => {
    await tap("#picker");
    await tap('.tool[data-tool="' + id + '"]');
  };
  const checkArrows = async (group) => {
    const arrows = await p.locator("#touch-tools").boundingBox();
    const item = await p.locator("#picker").boundingBox();
    assert.ok(arrows && item && arrows.y + arrows.height <= item.y, "arrows above the item");
    assert.ok(item.y - arrows.y - arrows.height <= 14, "arrows next to the item");
    assert.ok(Math.abs(arrows.x - item.x) <= 1 && Math.abs(arrows.width - item.width) <= 1, "aligned edges");
    const color = await p
      .locator("button[data-group=" + group + "]")
      .evaluate((b) => getComputedStyle(b).backgroundColor);
    const colors = await p
      .locator("#touch-tools button")
      .evaluateAll((buttons) => buttons.map((b) => getComputedStyle(b).backgroundColor));
    assert.deepEqual(colors, [color, color], group + " arrow colors");
    assert.equal(await p.locator("#mobile #touch-tools").count(), 0);
    const hint = await p.locator("#hint").boundingBox();
    if (hint) assert.ok(hint.x + hint.width <= arrows.x, "hint leaves the arrows clear");
  };
  // A single touch must only move one step, even with mobile's click forwarding.
  await tap("#tool-next");
  await selected(p, "Uzi");
  await tap("#tool-prev");
  await selected(p, "Pistol");
  await tap("#tool-prev");
  await selected(p, "Grenade");
  await tap("#tool-next");
  await selected(p, "Pistol");
  await tap("#picker");
  await tap('.tool[data-tool="' + SNIPER + '"]');
  await selected(p, "Pistol");
  assert.match(await p.locator("#hint").textContent(), /after wave 7/);
  await lateWave(p);
  const layouts = [
    [320, 568],
    [390, 844],
    [480, 320],
    [568, 320],
    [844, 390],
    [1024, 768],
  ];
  for (const [width, height] of layouts) {
    await p.setViewportSize({ width, height });
    await frames(p);
    assert.equal(await p.getAttribute("#tool-prev", "aria-label"), "Previous weapon");
    assert.equal(await p.locator('button[aria-controls="tool-wheel"]').count(), 1);
    const usable = (selector) =>
      p.locator(selector).evaluateAll(
        (buttons) =>
          buttons.filter((b) => {
            const r = b.getBoundingClientRect();
            return (
              r.width >= 44 &&
              r.height >= 44 &&
              r.top >= 0 &&
              r.bottom <= innerHeight &&
              r.left >= 0 &&
              r.right <= innerWidth &&
              b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
            );
          }).length,
      );
    await tap("#minimap-frame");
    await p.locator("#bird-team .is-you").waitFor();
    assert.equal(await usable("#bird-view button"), 3, "bird controls at " + width + " × " + height);
    for(const selector of ["#bird-map",".bird-warning","#bird-key .map-key","#bird-hp"]) {
      const r=await p.locator(selector).boundingBox();
      assert.ok(r && r.x>=0 && r.y>=0 && r.x+r.width<=width && r.y+r.height<=height,selector+" at "+width+" × "+height);
    }
    await tap("#bird-close");
    assert.equal(await usable("#touch-tools button"), 2, "arrows at " + width + " × " + height);
    await checkArrows("Fight");
    await tap("#picker");
    assert.equal(await p.locator("#touch-tools").isVisible(), false);
    assert.equal(await usable("#tool-wheel .tool"), 9, "wheel targets at " + width + " × " + height);
    await tap('.tool[data-tool="' + LAUNCHER + '"]');
    await selected(p, "Grenade Launcher");
    assert.ok(await p.locator("#item").evaluate(n => n.scrollWidth <= n.clientWidth + 1), "launcher fits at " + width);
    await pick(FLAMETHROWER);
    await selected(p, "Flamethrower");
    assert.equal(
      await p.locator("#item").evaluate((n) => n.scrollWidth <= n.clientWidth + 1),
      true,
      "item name fits at " + width,
    );
    await pick(SNIPER);
    await selected(p, "Sniper");
    await tap("button[data-group=Fight]");
    await selected(p, "Flamethrower");
  }
  await tap("button[data-group=Build]");
  await checkArrows("Build");
  await tap('#build-tabs [data-category="Traps"]');
  await selected(p, "Spike wall");
  await tap('#build-tabs [data-category="Defensive"]');
  await selected(p, "Barricade");
  assert.equal(await p.innerText("#picker .build-category"), "Defensive");
  assert.equal(await p.textContent("#amount"), equipment[BARRICADE].capacity + " left");
  assert.equal(await p.getAttribute("#tool-next", "aria-label"), "Next build tool");
  await tap("#tool-next");
  await selected(p, "Fortified wall");
  assert.equal(await p.textContent("#amount"), equipment[FORTIFIED].capacity + " left");
  assert.ok(await p.locator("#picker").evaluate((picker) => {
    const bounds = (selector) => picker.querySelector(selector).getBoundingClientRect();
    return bounds(".build-category").bottom <= bounds("#item").top &&
      bounds("#item").bottom <= bounds("#amount").top;
  }), "category, building and supply each have their own line");
  await tap("#tool-prev");
  await selected(p, "Barricade");
  await tap("#attack");
  await selected(p, "Barricade");
  const stick = await center(p, "#attack");
  const barricades = (await player(p)).barricades;
  await p.mouse.move(stick.x, stick.y);
  await p.mouse.down();
  await p.mouse.move(stick.x + 40, stick.y);
  await frames(p);
  assert.equal(await p.locator("#build-lens").isVisible(), false);
  assert.match(await p.textContent("#hint"), /Release to place/);
  assert.equal((await player(p)).barricades, barricades);
  assert.equal((await player(p)).fuel, 90);
  await p.mouse.move(stick.x, stick.y);
  await p.mouse.up();
  await frames(p);
  assert.equal((await player(p)).barricades, barricades);
  await p.mouse.down();
  await p.mouse.move(stick.x + 40, stick.y);
  await p.mouse.up();
  await placed(p, BARRICADE, barricades - 1);
  await selected(p, "Barricade");
  await tap("#picker");
  assert.equal(await p.textContent("#tool-wheel .hub small"), "Defensive");
  assert.equal(await p.textContent('#tool-wheel .tool[data-tool="2"] .tool-count'), String(barricades - 1));
  assert.equal(
    await p.textContent('#tool-wheel .tool[data-tool="3"] .tool-count'),
    String(equipment[FORTIFIED].capacity),
  );
  await tap('.tool[data-tool="' + SPIKES + '"]');
  await selected(p, "Spike wall");
  assert.equal(await p.innerText("#picker .build-category"), "Traps");
  const { x, y } = await tileAt(p, 2, 2);
  await p.touchscreen.tap(x, y);
  await placed(p, SPIKES, equipment[SPIKES].capacity - 1);
  const before = await player(p);
  await tap("button[data-group=Map]");
  await checkArrows("Map");
  assert.equal(await p.getAttribute("#tool-next", "aria-label"), "Next marker");
  await tap("#tool-next");
  await selected(p, "Danger");
  await pick("Defend");
  await p.touchscreen.tap(x + 40, y + 20);
  await selected(p, "Spike wall");
  assert.equal(await p.locator(".marker").count(), 1);
  await tap("button[data-group=Map]");
  await p.mouse.move(stick.x, stick.y);
  await p.mouse.down();
  await p.mouse.move(stick.x - 35, stick.y - 30);
  await p.locator("#tool-cursor").waitFor();
  await p.mouse.up();
  await selected(p, "Spike wall");
  assert.equal(await p.locator(".marker").count(), 2);
  assert.equal((await player(p)).spikes, before.spikes);
  if (engine === chromium) {
    const session = await p.context().newCDPSession(p);
    const touch = async (type, ...touchPoints) => {
      await session.send("Input.dispatchTouchEvent", { type: "touch" + type, touchPoints });
      await frames(p);
    };
    await touch("Start", { x: x + 52, y, id: 1 });
    await touch("Cancel");
    assert.equal((await player(p)).spikes, before.spikes);
    const move = await center(p, "#stick"),
      aim = await center(p, "#attack", 2);
    const left = { ...move, x: move.x - 32 };
    await touch("Start", move);
    await touch("Move", left);
    await touch("Start", left, await center(p, "#minimap-frame", 2));
    await p.locator("#bird-map").waitFor();
    await touch("End");
    assert.equal(await p.evaluate(() => lab.controls.pad[0]), 0);
    assert.equal(await p.locator(".team-order").count(), 0);
    await tap("#bird-close");
    await touch("Start", aim);
    await touch("Move", { ...aim, x: aim.x + 36 });
    await touch("Cancel");
    await selected(p, "Spike wall");
    assert.equal((await player(p)).spikes, before.spikes);
    assert.equal((await player(p)).fuel, 90);
    await tap("button[data-group=Fight]");
    await touch("Start", move);
    await touch("Move", left);
    const next = await center(p, "#tool-next", 2);
    const prev = await center(p, "#tool-prev", 2);
    await touch("Start", left, next);
    await touch("End", next);
    await selected(p, "Sniper");
    await touch("Start", left, prev);
    await touch("End", prev);
    assert.equal(await p.evaluate(() => lab.controls.pad[0]), -1);
    await selected(p, "Flamethrower");
    await touch("Start", left, aim);
    await touch("Move", left, { ...aim, x: aim.x + 34 });
    await p.waitForFunction(() => lab.game.w.players[0].fuel < 90);
    await touch("End");
    await selected(p, "Flamethrower");
    const both = await player(p);
    assert.ok(both.x < before.x);
    assert.equal(both.spikes, before.spikes);
    await lateWave(p);
    const button = await center(p, "#picker", 2);
    const start = await player(p);
    await touch("Start", move);
    await touch("Move", left);
    await touch("Start", left, button);
    await touch("Move", left, { ...button, x: button.x - 38, y: button.y - 7 });
    await touch("End", button);
    await touch("End");
    await selected(p, "Sniper");
    assert.ok((await player(p)).x < start.x);
    await touch("Start", button);
    await touch("Move", { ...button, x: button.x + 33 });
    await touch("Cancel");
    await selected(p, "Sniper");
    assert.equal(await p.locator("#tool-wheel").isVisible(), false);
  }
  await lateWave(p);
  await tap("button[data-group=Build]");
  await p.evaluate(() => (lab.game.w.players[0].barricades = 1));
  const last = await tileAt(p, 3, 2);
  await p.touchscreen.tap(last.x, last.y);
  await p.waitForFunction(() => document.getElementById("amount").textContent === "0 left");
  await selected(p, "Barricade");
  assert.ok(await p.locator("#amount.low").count());
  assert.match(await p.textContent("#hint"), /Switch defenses/);
  const count = await p.evaluate(() => lab.game.w.walls.length);
  const blocked = await tileAt(p, 4, 2);
  await p.touchscreen.tap(blocked.x, blocked.y);
  await p.waitForFunction(() => document.getElementById("hint").textContent === "No barricades left");
  assert.equal(await p.evaluate(() => lab.game.w.walls.length), count);
  await tap("#picker");
  const empty = p.locator('#tool-wheel .tool[data-tool="2"]');
  assert.equal(await empty.locator(".tool-count.low").textContent(), "0");
  assert.equal(await empty.getAttribute("aria-description"), "0 left");
  await tap('#tool-wheel .tool[data-tool="Salvage"]');
  assert.ok(await p.locator("#picker .build-category").isHidden());
  await p.touchscreen.tap(last.x, last.y);
  await p.waitForFunction(() => lab.game.w.players[0].barricades === 1);
  await tap("#tool-next");
  await selected(p, "Barricade");
  assert.equal(await p.textContent("#amount"), "1 left");
  assert.equal(await p.locator("#amount.low").count(), 0);
  await tap("#tool-next");
  await selected(p, "Fortified wall");
  assert.equal(await p.textContent("#amount"), equipment[FORTIFIED].capacity + " left");
  await collectCrate(p);
  await pick(TURRET);
  await selected(p, "Turret");
  const mount = await tileAt(p, 2, -2);
  await p.touchscreen.tap(mount.x, mount.y);
  await placed(p, TURRET, 0);
  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(() => {
    lab.launch();
    Object.assign(lab.game.w, { wave: 8, intermission: 0, spawning: 0 });
  });
  await p.locator("#unlock").waitFor();
  assert.equal(await p.textContent("#unlock small"), "In gold crates");
  await tap("#unlock");
  await selected(p, "Turret");
  assert.equal(await p.textContent("#amount"), "0 left");
  await p.waitForFunction(() => document.getElementById("hint").textContent.includes("gold crate"));
  await p.close();
  console.log("Touch arrows, wheels, six layouts, empty supplies, salvage, placement and markers passed");
}

async function gamepad() {
  const download = Promise.withResolvers();
  const p = await open({ controller: download.promise });
  const input = async (buttons = [], axes = [0, 0, 0, 0]) => {
    await p.evaluate(
      ({ buttons, axes }) => {
        window.pad.buttons.forEach((b, i) => {
          b.pressed = buttons.includes(i);
          b.value = Number(b.pressed);
        });
        window.pad.axes = axes;
      },
      { buttons, axes },
    );
    await frames(p);
  };
  const tap = async (i) => {
    await input([i]);
    await input();
  };
  // Both press and release happen while the game code is still in flight.
  await tap(0);
  assert.ok(await p.locator("#arena").isHidden());
  download.resolve();
  await p.locator("#arena").waitFor();
  assert.equal(await p.locator("#hud").getAttribute("data-input"), "pad");
  await selected(p, "Pistol");
  await lateWave(p);
  await tap(4);
  await selected(p, "Grenade Launcher");
  await input([], [0, 0, 1, 0]);
  const aim = await p.evaluate(() => lab.controls.read(lab.game.w.players[0]));
  assert.ok(aim.ax > 54 && aim.ax < 300);
  await tap(7);
  await p.waitForFunction(() => lab.game.w.players[0].drum === 5);
  assert.equal((await player(p)).grenades, 6);
  await tap(5);
  await selected(p, "Pistol");
  await input([5], [0, 0, -1, -0.18]);
  await p.locator("#tool-wheel").waitFor();
  await input();
  await selected(p, "Sniper");
  await tap(2);
  await selected(p, "Pistol");
  await tap(2);
  await selected(p, "Sniper");
  await input([6]);
  await selected(p, "Barricade");
  await input([6, 5]);
  await input([6]);
  await selected(p, "Fortified wall");
  await input([6, 7]);
  await placed(p, FORTIFIED, equipment[FORTIFIED].capacity - 1);
  assert.equal((await player(p)).barricades, equipment[BARRICADE].capacity);
  await collectCrate(p);
  for (let i = 0; i < 3; i++) {
    await input([6, 5]);
    await input([6]);
  }
  await selected(p, "Turret");
  await input([6], [0, 0, 0, -1]);
  await p.waitForFunction(() => lab.controls.bar.pad.command(false).ay <= -12);
  await input([6, 7]);
  await placed(p, TURRET, 0);
  await input([7]);
  await selected(p, "Sniper");
  assert.equal((await player(p)).rounds, 12, "releasing Build must not fire");
  await input();
  await tap(3);
  await tap(5);
  await selected(p, "Danger");
  await input([7]);
  await selected(p, "Sniper");
  await frames(p, 6);
  assert.equal(await p.locator(".marker").count(), 1);
  assert.equal((await player(p)).rounds, 12, "placing a marker must not fire");
  await input();
  await input([7], [0, 0, 1, 0]);
  await input();
  assert.equal((await player(p)).rounds, 11);
  const x = (await player(p)).x;
  await input([5], [-1, 0, 0, 1]);
  await p.locator("#tool-wheel").waitFor();
  await input([5, 1]);
  await input();
  await selected(p, "Sniper");
  assert.equal(await p.locator("#tool-wheel").isVisible(), false);
  assert.ok((await player(p)).x < x);
  await tap(8);
  await p.locator("#bird-map").waitFor();
  const before = await player(p);
  await input([5, 7], [1, 0, 1, 0]);
  await input([0, 7]);
  await p.waitForFunction(() => document.querySelector("#bird-hint").textContent.includes("Defend"));
  await input([1, 7]);
  await input([7]);
  await input();
  assert.equal(await p.locator("#bird-map").isVisible(), false);
  assert.equal((await player(p)).rounds, before.rounds);
  assert.equal((await player(p)).x, before.x);
  await tap(9);
  await p.locator("[data-act=resume]").first().waitFor();
  await tap(9);
  await input([6]);
  await p.evaluate(() => (window.pad = null));
  await frames(p);
  assert.equal(await p.getAttribute("#hud", "data-input"), "keys");
  await selected(p, "Sniper");
  await p.close();
  console.log(
    "Simulated standard gamepad start, swap, cycle, wheel, trigger safety, movement, cancel, pause and disconnect passed",
  );
}
try {
  const map = await open();
  await checkMinimap(map);
  await checkBirdView(map);
  await map.close();
  await desktop();
  await snare();
  await turret();
  await mobile();
  await gamepad();
  await checkBirdRoom(browser, url, errors);
  assert.deepEqual(errors, []);
} finally {
  if (errors.length) console.error(errors);
  await browser.close();
  server.close();
}
