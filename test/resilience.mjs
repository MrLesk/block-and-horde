import { chromium, webkit } from "playwright";
import { serve } from "../scripts/serve.mjs";
import { bundle } from "../scripts/build.mjs";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";

const site = process.argv.find((arg) => arg.startsWith("--site="))?.slice(7);
const useWorker = process.argv.includes("--worker");
if (site && useWorker) throw Error("Choose a site or the local Worker");
let emulator;
const remote = useWorker || !!site;
const server = remote ? undefined : await serve({ port: 0, test: "previous" });
let url = server ? "http://127.0.0.1:" + server.address().port + "/" : site;
const html = remote && (await bundle({ test: "previous", hosted: true }));
const loopback = useWorker || new URL(url).hostname === "127.0.0.1";
const safari = process.env.BROWSER === "webkit";
const browser = safari
  ? await webkit.launch({ executablePath: process.env.WEBKIT_PATH })
  : await chromium.launch();
const errors = [];
const sockets = new Map();
const cutting = new Set();
const players = new Set();
let invite;
async function join(name, initial = false, holdFirstAnswer = false) {
  // Every simulated browser shares one IP. Isolate independent fault
  // scenarios so retries from another match don't consume this room's
  // allowance. Keep the actual Worker limit for each whole scenario.
  if (initial && useWorker) {
    emulator = await (await import("./signal-worker.mjs")).localSignalWorker();
    url = (await emulator.worker.ready).origin + "/";
  }
  const page = await browser.newPage({ viewport: { width: 950, height: 660 } });
  page.setDefaultTimeout(20000);
  page.on("pageerror", (e) => {
    // WebKit can report an in-flight SCTP write as a native diagnostic
    // before notifying JS that the remote peer just closed. Accept it only
    // for the two links we deliberately sever. Check JS errors separately.
    if (
      safari &&
      cutting.has(page) &&
      !e.name &&
      e.message === "Error sending binary data through RTCDataChannel."
    ) {
      console.log("WebKit reported a send during forced disconnect", name);
      return;
    }
    errors.push(name + " " + e.message);
    console.error(name, e.name, e.message, e.stack);
  });
  let beganRun = false;
  page.on("websocket", (s) => {
    sockets.set(page, [...(sockets.get(page) ?? []), s]);
    if (new URL(s.url()).searchParams.has("token")) errors.push("seat key in URL");
    s.on("framesent", ({ payload }) => {
      const { type } = JSON.parse(payload);
      // Hosted games start one ranked run. Rejoining or taking over
      // the same match must never start another one.
      if (remote && initial && type === "begin" && !beganRun) {
        beganRun = true;
        return;
      }
      if (
        ![
          "offer",
          "answer",
          "turn",
          "claim",
          "pulse",
          "standby",
          "suspect",
          "restart",
          "full",
          "release",
        ].includes(type)
      )
        errors.push(type);
    });
  });
  players.add(page);
  await page.addInitScript((name) => {
    localStorage.setItem("bh-mute", "yes");
    localStorage.setItem("bh-name", name);
  }, name);
  if (holdFirstAnswer)
    await page.addInitScript(() => {
      const send = WebSocket.prototype.send;
      WebSocket.prototype.send = function (data) {
        if (JSON.parse(data).type === "answer" && !window.skipped) {
          window.skipped = true;
          return;
        }
        return send.call(this, data);
      };
    });
  if (remote && loopback && !safari)
    await page.context().grantPermissions(["local-network-access"], { origin: new URL(url).origin });
  if (remote) await page.route(url, (r) => r.fulfill({ contentType: "text/html", body: html }));
  await page.goto(initial ? url : invite);
  if (initial) {
    await page.click("[data-act=coop]");
    await page.click("[data-act=host]");
    await page.waitForFunction(() => lab.room?.canOrder && lab.view === "lobby");
    invite = url + "#room=" + (await page.locator("#code").textContent());
  } else if (holdFirstAnswer) await page.waitForFunction(() => window.skipped);
  else {
    await page.click("[data-act=ready]");
    await page.waitForFunction(() => lab.room?.registered);
  }
  return page;
}
const each = (pages, fn) => Promise.all(pages.map(fn));
const detached = (p) =>
  p.waitForFunction(() => lab.room?.registered && !lab.room.socket && lab.room.peers.get(1)?.online);
// Hold the guest briefly in its recovery handshake to force socket races.
async function holdSignaling(p) {
  await detached(p);
  await p.evaluate(() => {
    const room = lab.room;
    window.registerAgain = room.register;
    room.register = () => {};
    room.wake();
  });
  await p.waitForFunction(() => lab.room?.ready && lab.room.socket?.readyState === WebSocket.OPEN);
  await p.evaluate(() => (lab.room.register = registerAgain));
}
async function status() {
  return each(
    [...players].filter((p) => !p.isClosed()),
    (p) =>
      p.evaluate(() => ({
        id: lab.room?.id,
        view: lab.view,
        host: lab.room?.host,
        leader: lab.room?.leaderId,
        term: lab.room?.term,
        attached: lab.room?.ready,
        recovering: [...(lab.room?.recovering.keys() ?? [])],
        waiting: [...(lab.room?.migrating ?? [])],
        players: lab.game?.w.players.map((p) => p.id),
        tick: lab.game?.w.tick,
        hash: lab.checksum,
      })),
  );
}
async function match(pages) {
  const hash = await pages[0].evaluate(() => lab.checksum);
  await each(pages, (p) => p.waitForFunction((h) => lab.checksum === h, hash));
}
async function finish(afterClose) {
  // Tear down the room from the outside in. A simultaneous goodbye on
  // every socket can race WebKit's native channel shutdown during cleanup.
  const live = [...players].filter((p) => !p.isClosed());
  const order = await each(live, async (p) => ({
    p,
    ...(await p.evaluate(() => ({ host: lab.room?.host, id: lab.room?.id }))),
  }));
  const owner = order.find((info) => info.host);
  for (const { p, id } of order.reverse()) {
    if (p === owner?.p) continue;
    await p.evaluate(() => lab.room?.close());
    if (owner && id) await owner.p.waitForFunction((id) => !lab.room?.paths.has(id), id);
  }
  if (owner) await owner.p.evaluate(() => lab.room?.close());
  await afterClose?.();
  await each(live, (p) => p.close());
  players.clear();
  if (emulator) {
    assert.deepEqual(emulator.calls, []);
    await emulator.worker.dispose();
    emulator = undefined;
  }
}

try {
  const host = await join("One", true),
    first = await join("Two"),
    second = await join("Three");
  await host.click("[data-act=start]");
  await first.waitForFunction(() => lab.game?.w.tick > 8);
  const started = performance.now();
  await each([first, second], detached);
  // Only the owner has signaling to lose. Existing game channels must survive.
  await each([host, first], (p) =>
    p.evaluate(() => {
      window.before = {
        socket: lab.room.socket,
        peer: [...lab.room.peers.values()][0],
        tick: lab.game.w.tick,
      };
      before.socket?.close();
    }),
  );
  await host.waitForFunction(
    () => lab.room?.ready && lab.room.socket !== before.socket && lab.game.w.tick > before.tick + 4,
  );
  await first.waitForFunction(
    () => lab.room?.registered && !lab.room.socket && lab.game.w.tick > before.tick + 4,
  );
  for (const p of [host, first])
    assert.equal(
      await p.evaluate(() => [...lab.room.peers.values()].includes(before.peer) && lab.room.term === 0),
      true,
    );
  const restored = Math.round(performance.now() - started);
  const late = await join("Late");
  await host.waitForFunction(() => lab.game?.w.players.length === 4);
  await host.keyboard.press("Escape");
  const all = [host, first, second, late];
  await each(all.slice(1), (p) => p.waitForFunction(() => lab.view === "waiting"));
  await match(all);
  console.log(
    "PASS host restored signaling without waking guests after",
    restored,
    "ms, original invite accepted a new player",
  );
  await each(all.slice(1), detached);
  await first.evaluate(() => {
    window.idlePings = 0;
    lab.room.peers.get(1).channel.addEventListener("message", (e) => {
      if (e.data === "~") idlePings++;
    });
  });
  await delay(10000);
  assert.ok(await first.evaluate(() => idlePings >= 2));
  for (const p of all.slice(1)) {
    assert.equal(sockets.get(p).length, 1, "a healthy guest opened extra signaling");
    assert.ok(sockets.get(p)[0].isClosed(), "the guest setup socket stayed open");
    await detached(p);
  }
  assert.equal(sockets.get(host).filter((s) => !s.isClosed()).length, 1);
  console.log("PASS paused guests stayed on WebRTC beyond the signaling grace period");
  // Combine two independent losses. Both original identities must survive.
  await holdSignaling(first);
  await host.evaluate(() => lab.room.socket.close());
  await first.evaluate(() => {
    const room = lab.room;
    window.former = room.peers.get(1);
    room.socket.close();
    former.pc.close();
    room.directClosed(1, former);
  });
  await first.waitForFunction(
    () =>
      lab.room?.registered &&
      !lab.room.socket &&
      lab.room.peers.get(1)?.standbySent &&
      lab.room.peers.get(1) !== former,
  );
  await host.waitForFunction(() => lab.room?.ready && lab.room.paths.size === 3 && !lab.room.recovering.size);
  await match(all);
  assert.equal(await first.evaluate(() => lab.room.id), 2);
  assert.equal(await host.evaluate(() => lab.room.names.label(2)), "Two");
  console.log(
    "PASS simultaneous loss of the data link and both signaling sockets kept the player's ID and game",
  );
  if (loopback) {
    // The browser can detect a bad network before the remote service has
    // processed the old socket's close. The first resume races a live seat.
    await holdSignaling(first);
    await first.evaluate(() => {
      const room = lab.room;
      window.racing = room.socket;
      window.savedLink = room.peers.get(1);
      racing.onclose(new CloseEvent("close", { code: 1006 }));
    });
    await first.waitForFunction(() => !lab.room || lab.room.signalRetries >= 2);
    assert.ok(await first.evaluate(() => !!lab.room), "early reconnect discarded the active player");
    await first.evaluate(() => racing.close());
    await detached(first);
    assert.equal(await first.evaluate(() => lab.room.id === 2 && lab.room.peers.get(1) === savedLink), true);
    await match(all);
    console.log("PASS a reconnect arriving before the old close preserved the live game link");

    // The host process is no longer servicing timers. Its WebSocket and
    // game channels stay open, exactly the case that close handlers miss.
    await host.evaluate(() => lab.room.heartbeat.stop());
    const inactive = performance.now();
    await host.waitForFunction(() => lab.room && !lab.room.canOrder);
    await host.waitForFunction(() => lab.view === "fail");
    await each(all.slice(1), (p) =>
      p.waitForFunction(
        () =>
          lab.room?.term === 1 && lab.game?.w.players.length === 4 && ["waiting", "pause"].includes(lab.view),
      ),
    );
    const remaining = (await status()).filter((p) => p.term === 1);
    assert.equal(remaining.filter((p) => p.host).length, 1);
    assert.equal(new Set(remaining.map((p) => p.leader)).size, 1);
    const successor = all.slice(1)[remaining.findIndex((p) => p.host)];
    assert.ok(await successor.evaluate(() => lab.room.reconnecting(1)));
    await match(all.slice(1));
    console.log(
      "PASS open but silent host was fenced, one successor resumed after",
      Math.round(performance.now() - inactive),
      "ms",
    );
    // Release the reserved fighter as the expiry timer would. The
    // original tab must not silently join as a new player.
    await successor.evaluate(() => lab.room.drop(1));
    await host.setViewportSize({ width: 320, height: 568 });
    await host.getByRole("button", { name: /^Rejoin as guest$/i }).click();
    const joinFresh = host.getByRole("button", { name: /^Join as new player$/i });
    await joinFresh.waitFor();
    assert.equal(await host.locator("#heading").textContent(), "Your place expired");
    assert.ok(await joinFresh.evaluate((button) => button.scrollWidth <= button.clientWidth));
    assert.equal(await host.evaluate(() => lab.room), null);
    await joinFresh.click();
    await host.waitForFunction(() => lab.view === "waiting" && lab.room?.id > 4);
    console.log("PASS a new player is only created after confirming the old place expired");
  }
  await finish();

  const old = await join("Start", true),
    survivor = await join("Survivor");
  const peers = await each(["LobbyA", "LobbyB"], (name) => join(name));
  // One late ballot carries the only running game. The two lobby browsers
  // are a majority, but have not yet received the first state.
  await each(peers, (p) =>
    p.evaluate(() => {
      const packet = lab.room.cb.packet;
      lab.room.cb.packet = (id, msg) => {
        if (lab.room.term || (msg.type !== "state" && msg.type !== "step")) packet(id, msg);
      };
    }),
  );
  await survivor.evaluate(() => {
    const vote = lab.room.vote.bind(lab.room);
    lab.room.vote = () => setTimeout(vote, 400);
  });
  await old.click("[data-act=start]");
  await survivor.waitForFunction(() => lab.game?.w.tick >= 5);
  for (const p of peers) assert.equal(await p.evaluate(() => lab.view), "lobby");
  // The host can leave after announcing a new fighter to the team but
  // before that guest receives the acknowledgement and first snapshot.
  await old.evaluate(() => {
    const r = lab.room;
    const send = r.send.bind(r);
    r.send = (id, msg) => {
      if (msg.type !== "admitted") send(id, msg);
    };
  });
  const joining = await join("Joining");
  await survivor.waitForFunction(() => lab.game.w.players.length === 5);
  assert.equal(await joining.evaluate(() => lab.room.waitingToJoin && !lab.game), true);
  const pending = await join("Pending", false, true);
  await old.evaluate(() => lab.room.close());
  await pending.click("[data-act=ready]");
  await survivor.waitForFunction(
    () => lab.room?.host && lab.game.w.tick > 10 && lab.game.w.players.length === 5,
  );
  await each([...peers, joining, pending], (p) =>
    p.waitForFunction(() => lab.room?.registered && lab.view === "game" && lab.game?.w.tick > 10),
  );
  assert.equal(await survivor.evaluate(() => lab.room.compact), true);
  await survivor.keyboard.press("Escape");
  await match([survivor, ...peers, joining, pending]);
  console.log("PASS a running game survived a host change during two unfinished joins");
  await finish();

  const starter = await join("Original", true),
    winner = await join("Lead"),
    quick = await join("Quick"),
    slow = await join("Slow");
  await starter.click("[data-act=start]");
  await slow.waitForFunction(() => lab.game?.w.tick >= 6);
  await starter.keyboard.press("Escape");
  await each([winner, quick, slow], (p) => p.waitForFunction(() => lab.view === "waiting"));
  await match([starter, winner, quick, slow]);
  await winner.evaluate(() => {
    lab.room.cb.rank = () => 12;
  });
  await quick.evaluate(() => {
    lab.room.cb.rank = () => 1;
  });
  await slow.evaluate(() => {
    lab.room.cb.rank = () => 1;
    const signal = lab.room.signal.bind(lab.room);
    lab.room.signal = (s, ...args) => {
      if (s.type === "offer" && s.term === 1) window.releaseOffer = () => signal(s, ...args);
      else return signal(s, ...args);
    };
  });
  const departed = performance.now();
  await starter.evaluate(() => lab.room.close());
  await slow.waitForFunction(() => window.releaseOffer !== undefined);
  await quick.waitForFunction(() => lab.room.term === 1 && ["waiting", "pause"].includes(lab.view));
  await winner.waitForFunction(() => lab.room.term === 1 && ["waiting", "pause"].includes(lab.view));
  await match([winner, quick]);
  const elapsed = Math.round(performance.now() - departed);
  if (!remote) assert.ok(elapsed < 4600, "slow seat blocked the handoff for " + elapsed + " ms");
  assert.equal(await slow.evaluate(() => lab.view), "transfer");
  await slow.evaluate(() => releaseOffer());
  await slow.waitForFunction(() => lab.view === "waiting");
  await match([winner, quick, slow]);
  console.log("PASS a slow link resumed privately, others waited", elapsed, "ms");
  await finish();
  if (loopback) {
    // Split the room into two pairs. The old host has one working data link
    // but no signaling. Only the connected pair can take the next term.
    const original = await join("Old", true),
      isolated = await join("Isolated");
    const connected = await each(["LiveA", "LiveB"], (name) => join(name));
    await original.click("[data-act=start]");
    await each([isolated, ...connected], (p) => p.waitForFunction(() => lab.game?.w.tick > 8));
    const matchId = await original.evaluate(() => lab.room.match);
    await each([original, isolated], (p) =>
      p.evaluate(() => {
        const open = lab.room.openSocket;
        window.reopen = () => {
          lab.room.openSocket = open;
          lab.room.openSocket();
        };
        lab.room.openSocket = () => {};
        lab.room.socket?.close();
      }),
    );
    await original.waitForFunction(() => !lab.room.ready);
    if (safari)
      await each(connected, async (p) => {
        await p.evaluate(() => {
          window.cutErrors = [];
          addEventListener("error", (e) => cutErrors.push(e.message));
          addEventListener("unhandledrejection", (e) => cutErrors.push(String(e.reason)));
          lab.room.peers.get(1).channel.addEventListener("close", () => (window.cutClosed = true));
        });
        cutting.add(p);
      });
    const during = join("OnTheWay");
    await original.evaluate(() => {
      for (const [id, link] of lab.room.peers)
        if (id !== 2) {
          link.pc.close();
          lab.room.directClosed(id, link);
        }
    });
    if (safari)
      await each(connected, async (p) => {
        await p.waitForFunction(() => window.cutClosed);
        cutting.delete(p);
        assert.deepEqual(await p.evaluate(() => cutErrors), []);
      });
    const newcomer = await during;
    assert.ok(await newcomer.evaluate(() => lab.room.electionRetries > 4));
    await each(connected, (p) =>
      p.waitForFunction(
        () => lab.room?.term === 1 && lab.game?.w.players.length === 4 && lab.view === "game",
      ),
    );
    const oldTick = await original.evaluate(() => lab.game.w.tick);
    const fresh = await connected[0].evaluate(() => lab.game.w.tick);
    await connected[1].waitForFunction((t) => lab.game.w.tick > t + 15, fresh);
    await each([original, isolated], (p) =>
      p.waitForFunction(() => document.querySelector("#notice").textContent === "Reconnecting…"),
    );
    assert.equal(await original.evaluate(() => lab.game.w.tick), oldTick);
    assert.equal(await isolated.evaluate(() => lab.game.w.tick), oldTick);
    const active = await each([original, isolated, ...connected], (p) => p.evaluate(() => lab.room.canOrder));
    assert.equal(active.filter(Boolean).length, 1);
    await each([original, isolated], (p) => p.evaluate(() => reopen()));
    await each([original, isolated], (p) => p.waitForFunction(() => lab.view === "fail"));
    assert.equal(await original.locator("#heading").textContent(), "You’re no longer the host");
    assert.equal(await isolated.locator("#heading").textContent(), "Connection lost");
    assert.equal(await isolated.locator("[data-act=retry]").textContent(), "Try again");
    await original.getByRole("button", { name: /^Rejoin as guest$/i }).click();
    await original.waitForFunction(
      () => lab.room?.term === 1 && lab.view === "game" && lab.game?.w.players.length === 4,
    );
    assert.equal(await original.evaluate(() => lab.room.host), false);
    assert.equal(await original.evaluate(() => lab.room.id), 1);
    assert.equal(await original.evaluate(() => lab.room.match), matchId);
    await each(connected, (p) =>
      p.waitForFunction(() => lab.game?.w.players.length === 4 && !lab.room.reconnecting(1)),
    );
    console.log("PASS a split left one active host, the previous host rejoined the same match as P1");
    await finish(async () => {
      await original.reload();
      await original.waitForFunction(() => lab.view === "fail");
      assert.equal(await original.locator("#heading").textContent(), "Game ended");
      console.log("PASS reloading after the last host left explains that the game ended");
    });

    const boss = await join("Boss", true);
    await boss.evaluate(() => (lab.room.directLimit = 0));
    const refused = await browser.newPage();
    if (remote && loopback && !safari)
      await refused.context().grantPermissions(["local-network-access"], { origin: new URL(url).origin });
    if (remote) await refused.route(url, (r) => r.fulfill({ contentType: "text/html", body: html }));
    await refused.goto(invite);
    await refused.locator("[data-act=retry]").waitFor({ timeout: 4000 });
    assert.equal(await refused.locator("#heading").textContent(), "Game full");
    assert.equal(await boss.evaluate(() => lab.room.paths.size), 0);
    await refused.close();
    console.log("PASS a full room gives a clear answer without a phantom player");
    await boss.evaluate(() => (lab.room.directLimit = 2));
    const helpers = await each(["HelperA", "HelperB"], (name) => join(name));
    const child = await join("Leaf");
    const leaf = await child.evaluate(() => lab.room.id);
    const prior = await boss.evaluate((id) => lab.room.branches.parent.get(id), leaf);
    assert.ok(prior);
    const via = helpers[(await helpers[0].evaluate(() => lab.room.id)) === prior ? 0 : 1];
    await boss.click("[data-act=start]");
    await child.waitForFunction(() => lab.game?.w.tick > 6);
    // Keep every socket open but make just one helper stop forwarding.
    await via.evaluate((id) => {
      const link = lab.room.peers.get(id);
      link.channel.send = () => {};
    }, leaf);
    await boss.waitForFunction(
      ([id, prior]) =>
        lab.room.branches.parent.get(id) &&
        lab.room.branches.parent.get(id) !== prior &&
        !lab.room.recovering.size,
      [leaf, prior],
    );
    await child.waitForFunction(
      (id) =>
        lab.game?.w.tick > 100 &&
        lab.room.id === id &&
        lab.view === "game" &&
        document.querySelector("#notice").textContent !== "Reconnecting…",
      leaf,
    );
    await boss.keyboard.press("Escape");
    await match([boss, ...helpers, child]);
    console.log("PASS a stalled helper was bypassed, same player caught up through another link");
    await finish();
  }
  assert.deepEqual(errors, []);
} catch (e) {
  console.error(await status().catch(() => []), errors);
  throw e;
} finally {
  await browser.close();
  server?.close();
  await emulator?.worker.dispose();
}
