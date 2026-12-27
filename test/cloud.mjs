import assert from "node:assert/strict";
import { pickTool } from "./pick-tool.mjs";
import { chromium, webkit } from "playwright";
import { BARRICADE, equipment } from "../src/game.ts";
import { GAME_VERSION } from "../src/version.ts";

const url = new URL(process.argv.slice(2).find((a) => !a.startsWith("--")) || "http://127.0.0.1:8789/");
const relay = process.argv.includes("--relay");
const touch = process.argv.includes("--touch");
const engine = process.env.BROWSER === "webkit" ? webkit : chromium;
const hostBrowser = await chromium.launch();
const guestBrowser =
  engine === chromium ? hostBrowser : await webkit.launch({ executablePath: process.env.WEBKIT_PATH });
try {
  const host = await hostBrowser.newPage(),
    guest = await guestBrowser.newPage(
      touch ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : {},
    );
  const errors = [],
    setup = [],
    relayed = new Set(),
    signals = new Map();
  for (const p of [host, guest]) {
    p.setDefaultTimeout(28000);
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("websocket", (ws) => {
      const endpoint = new URL(ws.url());
      if (endpoint.pathname !== "/signal") return;
      if (endpoint.searchParams.get("v") !== String(GAME_VERSION)) errors.push("Unexpected game version");
      signals.set(ws, p);
      ws.on("close", () => signals.delete(ws));
      ws.on("framereceived", ({ payload }) => {
        const { type, iceServers } = JSON.parse(payload);
        if (type === "turn") {
          if (
            !iceServers?.some(
              (s) => s.username && s.credential && s.urls.every((url) => url.startsWith("turn")),
            )
          )
            errors.push("No TURN credentials");
          relayed.add(p);
        } else if (iceServers) setup.push(iceServers);
        if (type === "packet") errors.push("Game data over signaling");
      });
      ws.on("framesent", ({ payload }) => {
        if (
          ![
            "offer",
            "answer",
            "turn",
            "standby",
            "claim",
            "restart",
            "pulse",
            "suspect",
            "release",
            "begin",
            "finish",
            "departure",
          ].includes(JSON.parse(payload).type)
        )
          errors.push("Unexpected WebSocket traffic");
      });
    });
    // Suppress direct candidates. The retry must provide real TURN servers.
    if (relay)
      await p.addInitScript(() => {
        const Peer = window.RTCPeerConnection;
        window.RTCPeerConnection = class extends Peer {
          constructor(options) {
            super({ ...options, iceTransportPolicy: "relay" });
          }
        };
      });
  }
  await host.goto(url.href);
  assert.equal(await host.title(), "Block & Horde");
  await host.click("[data-act=coop]");
  await host.fill("#player-name", "Sunny");
  await host.click("[data-act=host]");
  const invite = await host.locator("#invite").inputValue();
  assert.equal(new URL(invite).origin, url.origin);
  assert.equal(invite, new URL("/join/" + (await host.locator("#code").textContent()), url).href);
  await guest.goto(invite);
  await guest.locator("#players, [data-act=retry]").first().waitFor();
  assert.equal(await guest.locator("#heading").textContent(), "Co-op lobby");
  assert.equal(guest.url(), invite);
  await guest.click("[data-act=ready]");
  await host.waitForFunction(() => document.querySelector("#players")?.textContent === "2 players ready");
  for (const p of [host, guest]) assert.equal(await p.locator("#lobby-route, .mate").count(), 0);
  await guest.fill("#player-name", "Ash");
  await guest.press("#player-name", "Enter");
  await host.click("[data-act=start]");
  await guest.locator("#arena").waitFor({ state: "visible" });
  assert.equal(await guest.locator("#teammates bdi").textContent(), "Sunny");
  await host.waitForFunction(() => document.querySelector("#teammates bdi")?.textContent === "Ash");
  for (const p of [host, guest]) {
    await p.locator("#hud.opening").waitFor({ state: "visible" });
    assert.equal(await p.locator("#number").textContent(), "Wave 01");
    assert.equal(await p.locator("#left").textContent(), "76 left");
    assert.equal(await p.locator("#skip").isHidden(), true);
    await p.locator("#notice").getByText("Build barricades!").waitFor();
  }
  if (touch) {
    await guest.tap("button[data-group=Build]");
  } else {
    await guest.keyboard.press("b");
  }
  assert.equal(await guest.locator("#item").textContent(), "Barricade");
  if (touch) await guest.touchscreen.tap(195, 485);
  else await guest.mouse.click(640, 500);
  await guest.waitForFunction(
    (n) => document.querySelector("#amount").textContent === n,
    equipment[BARRICADE].capacity - 1 + " left",
  );
  await host.keyboard.press("b");
  assert.equal(
    await host.locator("#amount").textContent(),
    equipment[BARRICADE].capacity + " left",
    "a guest builds from their own supplies",
  );
  await host.keyboard.press("b");
  await guest.waitForFunction(() => document.querySelector("#number").textContent === "Wave 01");
  // The host targets a nearby zombie. Both cameras cover that drop.
  // A phone's first manual shot can land beyond the host's visible pages.
  await host.keyboard.down("Space");
  await guest.waitForFunction(() => Number(document.querySelector("#kills").textContent) > 0, null, {
    timeout: 65_000,
  });
  await host.keyboard.up("Space");
  for (const p of [host, guest])
    await p.waitForFunction(() => document.querySelector("#hint").textContent.includes("gold crates"));
  if (touch) {
    await pickTool(guest, 1);
    const pad = await guest.locator("#attack").boundingBox();
    await guest.mouse.move(pad.x + pad.width / 2, pad.y + pad.height / 2);
    await guest.mouse.down();
    await guest.mouse.move(pad.x + pad.width / 2, pad.y - 12);
    // The guest only spends ammo when the host returns the shot in a step.
    await guest.waitForFunction(() => parseInt(document.querySelector("#amount").textContent) < 60);
    await guest.mouse.up();
  }
  await host.keyboard.press("Escape");
  await guest.waitForFunction(
    () => document.querySelector("#heading")?.textContent?.toLowerCase() === "paused",
  );
  // Pause is a control message. The last confirmed score arrives on a
  // separate stream and the HUD paints it on the next animation frame.
  // Require both screens to settle on the same positive score before
  // disconnecting the owner. Never accept two stale zeroes.
  const scores = () => Promise.all([host, guest].map((p) => p.locator("#kills").textContent()));
  const started = Date.now();
  let [mine, theirs] = await scores();
  const firstScores = [mine, theirs];
  while ((mine !== theirs || Number(mine) <= 0) && Date.now() - started < 2500) {
    await Promise.all([host, guest].map((p) => p.evaluate(() => new Promise(requestAnimationFrame))));
    [mine, theirs] = await scores();
  }
  console.log("Paused scores", firstScores, "→", [mine, theirs], "in", Date.now() - started, "ms");
  assert.ok(Number(mine) > 0);
  assert.equal(mine, theirs);
  assert.equal(await host.locator('#panel [data-act="home"]').textContent(), "Leave game");
  assert.equal(await guest.locator('#panel [data-act="home"]').textContent(), "Leave game");
  for (const p of [host, guest]) {
    const status = await p.locator("#route").textContent();
    console.log("Match", p === host ? "host" : "guest", status);
    assert.match(status, relay ? /^Relayed/ : /^LAN/);
    if (p === host) assert.match(status, /\d+ ms/);
  }
  assert.equal(setup.length, 2);
  assert.equal(signals.size, 1, "only the room owner should still have a signaling socket");
  assert.ok([...signals.values()][0] === host);
  console.log("Verified protocol", GAME_VERSION, "and a detached guest");
  for (const servers of setup) assert.deepEqual(servers, [{ urls: ["stun:stun.cloudflare.com:3478"] }]);
  assert.equal(relayed.size, relay ? 2 : 0);
  await host.close();
  await guest.waitForFunction(
    () => !!document.querySelector('[data-act="resume"]') && !!document.querySelector('[data-act="restart"]'),
  );
  await guest.click('[data-act="resume"]');
  await guest.waitForFunction(
    () =>
      document.querySelector("#number")?.textContent === "Wave 01" &&
      document.querySelector("#overlay").hidden,
  );
  await guest.waitForFunction(
    (minimum) => Number(document.querySelector("#kills").textContent) >= minimum,
    Number(mine),
    { timeout: 2500 },
  );
  // This smoke test can target the public site. Discard its run before
  // the last browser closes so the test cannot enter the leaderboard.
  await guest.click("#pause");
  await guest.click('[data-act="restart"]');
  await guest.locator("#hud.opening").waitFor();
  assert.equal(await guest.locator("#skip").isHidden(), true);
  assert.deepEqual(errors, []);
  console.log(
    "PASS",
    url.origin,
    engine.name(),
    relay ? "TURN fallback" : "direct",
    touch ? "mobile build and right-stick fire" : "desktop build",
    "invite, shared construction, combat, pause, disconnect",
  );
} finally {
  if (guestBrowser !== hostBrowser) await guestBrowser.close();
  await hostBrowser.close();
}
