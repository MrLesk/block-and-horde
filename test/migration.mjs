import { chromium } from "playwright";
import { serve } from "../scripts/serve.mjs";
import { bundle } from "../scripts/build.mjs";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

const remote = process.argv.find((s) => s.startsWith("--site="))?.slice(7);
const relay = process.argv.includes("--relay");
const server = remote ? null : await serve({ port: 0, test: "previous" });
const url = remote ?? "http://127.0.0.1:" + server.address().port + "/";
const html = remote && (await bundle({ test: "previous", hosted: true }));
const browser = await chromium.launch();
const players = new Map();
const errors = [];
const records = [];
let invite;
async function join(name, whileVoting) {
  const page = await browser.newPage({ viewport: { width: 930, height: 635 } });
  page.setDefaultTimeout(28000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("websocket", (ws) => {
    for (const direction of ["framesent", "framereceived"])
      ws.on(direction, ({ payload }) => {
        const { type, id, term } = JSON.parse(payload);
        if (
          ![
            "ready",
            "hello",
            "answer",
            "offer",
            "bye",
            "turn",
            "restart",
            "release",
            "leader",
            "claim",
            "standby",
            "vacant",
            "pulse",
            "alive",
            "resumed",
            "return",
            "check",
            "suspect",
          ].includes(type)
        )
          errors.push("unexpected signaling " + type);
        records.push({ name, type, id, term });
      });
  });
  await page.addInitScript(
    ([name, relay]) => {
      localStorage.setItem("bh-mute", "yes");
      localStorage.setItem("bh-name", name);
      if (relay) {
        const Base = window.RTCPeerConnection;
        window.RTCPeerConnection = class extends Base {
          constructor(o) {
            super({ ...o, iceTransportPolicy: "relay" });
          }
        };
      }
    },
    [name, relay],
  );
  if (remote && new URL(remote).hostname === "127.0.0.1") {
    // Intercepted documents otherwise lose their loopback address space.
    await page.context().grantPermissions(["local-network-access"], { origin: new URL(url).origin });
  }
  if (remote) await page.route(url, (r) => r.fulfill({ contentType: "text/html", body: html }));
  await page.goto(invite ?? url);
  if (!invite) {
    await page.click("[data-act=coop]");
    await page.click("[data-act=host]");
    invite = url + "#room=" + (await page.locator("#code").textContent());
  }
  if (typeof whileVoting === "function") {
    await page.waitForFunction(() => lab.room?.electionRetries > 0);
    await whileVoting();
  }
  await page.waitForFunction(() => lab.room?.host || lab.room?.registered);
  if (!(await page.evaluate(() => lab.room.host))) await page.click("[data-act=ready]");
  const id = await page.evaluate(() => {
    lab.room.directLimit = 2;
    return lab.room.id;
  });
  players.set(id, page);
  return page;
}
async function status() {
  return Promise.all(
    [...players.values()].map((p) =>
      p.evaluate(() => ({
        id: lab.room?.id,
        term: lab.room?.term,
        view: lab.view,
        leader: lab.room?.leaderId,
        host: lab.room?.host,
        active: lab.room?.paths.size,
        registered: lab.room?.registered,
        waiting: lab.room?.migrating?.size,
        tick: lab.game?.w.tick,
        players: lab.game?.w.players.map((p) => p.id),
        ammo: lab.game?.w.players.find((p) => p.id === 6)?.ammo,
        label: lab.room?.names.label(6),
        hash: lab.checksum,
      })),
    ),
  );
}
async function handoff(page, expectedTerm, phase, menu = false) {
  if (expectedTerm === 2 && process.argv.includes("--broken-probe")) {
    // A native channel can report open while sending the first probe fails.
    // Trigger it while the old game path is otherwise still live.
    const via = await page.evaluate(() => lab.room.branches.parent.get(6));
    const next = players.get(via);
    assert.ok(next, "Player six must be behind a helper");
    await next.evaluate(() => {
      const old = lab.room.peers.get(1).channel,
        send = old.send.bind(old);
      old.send = (data) => {
        if (data === "?") {
          window.probeFailed = true;
          throw new DOMException("Channel closed", "InvalidStateError");
        }
        send(data);
      };
    });
    await page.evaluate(() => lab.room.socket.close());
    await next.evaluate(() => lab.room.write(1, lab.room.peers.get(1), "?"));
    await next.waitForFunction(() => window.probeFailed);
    await page.waitForFunction((id) => !lab.room.peers.has(id), via, { timeout: 3500 });
    await delay(80);
    assert.ok(
      await page.evaluate(
        (id) =>
          lab.game.w.players.some((p) => p.id === id) &&
          lab.game.w.players.some((p) => p.id === 6 && p.ammo < 60),
        via,
      ),
      "A broken helper during an election must not erase a returning fighter",
    );
    assert.ok(
      await next.evaluate(() => lab.room && lab.view !== "fail"),
      "A closing link must not remove a survivor",
    );
  }
  const start = performance.now();
  const id = await page.evaluate(() => lab.room.id);
  if (menu) {
    assert.equal(await page.locator('#panel [data-act="home"]').textContent(), "Leave game");
    await page.click('#panel [data-act="home"]');
  }
  await page.close();
  players.delete(id);
  await Promise.all(
    [...players.values()].map((p) =>
      p.waitForFunction(
        ([term, n, phase]) => {
          const room = lab.room;
          if (room?.term !== term || room.migrating) return false;
          if (phase === "lobby")
            return (
              lab.view === "lobby" &&
              (n ? document.querySelector("#players")?.textContent?.startsWith(String(n)) : true)
            );
          return (
            lab.game?.w.players.length === n &&
            lab.view === (phase === "pause" && !room.host ? "waiting" : phase)
          );
        },
        [expectedTerm, players.size, phase],
      ),
    ),
  );
  const rows = await status();
  const chosen = rows.filter((p) => p.host);
  assert.equal(chosen.length, 1);
  assert.ok(rows.every((r) => r.leader === chosen[0].id));
  if (phase === "pause") assert.equal(new Set(rows.map((r) => r.hash)).size, 1);
  const leader = players.get(chosen[0].id);
  if (phase !== "lobby" && relay)
    assert.ok(await leader.evaluate(() => [...lab.room.paths.values()].every((s) => s === "relayed")));
  console.log(
    "Handoff",
    expectedTerm,
    phase,
    "remaining",
    players.size,
    "duration ms",
    Math.round(performance.now() - start),
  );
  return leader;
}
try {
  let host = await join("First");
  await Promise.all(["Red", "Blue"].map(join));
  await Promise.all(["Yellow", "Violet"].map(join));
  await host.waitForFunction(() => lab.room.paths.size === 4 && lab.room.branches.parent.size === 2);
  host = await handoff(host, 1, "lobby");
  assert.equal(await host.locator("#code").textContent(), invite.split("=").at(-1));
  assert.equal(await host.locator("#lobby-route, .mate").count(), 0);
  const late = await join("Late");
  assert.equal(await late.evaluate(() => lab.room.id), 6);
  await host.waitForFunction(() => lab.room.names.label(6) === "Late");
  await host.click("[data-act=start]");
  await late.waitForFunction(() => lab.view === "game");
  await host.click("#skip");
  await late.waitForFunction(() => lab.game.w.wave === 1);
  await late.keyboard.press("2");
  await late.mouse.move(890, 300);
  await late.mouse.down();
  await host.waitForFunction(() => lab.game.w.players.find((p) => p.id === 6)?.ammo < 56);
  await late.mouse.up();
  const previous = await host.evaluate(() => ({ tick: lab.game.w.tick, peak: lab.game.w.peak }));
  host = await handoff(host, 2, "game");
  await host.waitForFunction((t) => lab.game.w.tick > t + 15, previous.tick);
  assert.ok(
    await host.evaluate(
      (peak) =>
        lab.game.w.wave === 1 &&
        lab.game.w.peak === peak &&
        lab.game.w.players.find((p) => p.id === 6)?.ammo < 60 &&
        lab.room.names.label(6) === "Late",
      previous.peak,
    ),
  );
  const leadId = await host.evaluate(() => lab.room.id);
  await host.keyboard.down("KeyA");
  await host.waitForFunction((id) => lab.game.w.players.find((p) => p.id === id).walk > 0, leadId);
  await host.keyboard.up("KeyA");
  const latest = await join("Again");
  await host.waitForFunction(() => lab.game.w.players.some((p) => p.id === 7));
  await latest.waitForFunction(() => lab.view === "game" && lab.game.w.wave === 1);
  await host.keyboard.press("Escape");
  await latest.waitForFunction(() => lab.view === "waiting");
  const tick = await host.evaluate(() => lab.game.w.tick);
  const drift = process.argv.includes("--drift");
  if (drift) {
    // Give the damaged copy the highest preference. Several matching
    // copies at the very same revision must still beat it.
    await latest.evaluate(() => {
      lab.room.cb.rank = () => 15;
      lab.game.w.players[0].fortified += 1000;
    });
    await Promise.all(
      [...players.values()].map((p) =>
        p.evaluate(() => {
          window.copies = [];
          const receive = lab.room.cb.packet;
          lab.room.cb.packet = (who, msg) => {
            if (msg.type === "state") copies.push(msg.checkpoint ? "check" : "full");
            receive(who, msg);
          };
        }),
      ),
    );
  }
  host = await handoff(host, 3, "pause", true);
  assert.equal(await host.evaluate(() => lab.game.w.tick), tick);
  if (drift) {
    assert.notEqual(host, latest);
    for (const p of players.values()) {
      const receipts = await p.evaluate(() => copies);
      assert.deepEqual(receipts, p === host ? [] : p === latest ? ["check", "full"] : ["check"]);
    }
    console.log("PASS only the damaged returning copy needed a full repair");
  }
  await host.click('[data-act="resume"]');
  await host.waitForFunction((t) => lab.game.w.tick > t + 6, tick);
  // A signaling interruption alone must never elect a second coordinator.
  await host.evaluate(() => {
    window.priorSocket = lab.room.socket;
    priorSocket.close();
  });
  await host.waitForFunction(() => lab.room.socket !== priorSocket && lab.room.ready);
  await delay(400);
  const rows = await status();
  assert.ok(rows.every((r) => r.term === 3 && r.tick > tick + 6 && r.view === "game"));
  assert.equal(records.filter((r) => r.type === "claim" && r.term === 4).length, 0);
  // Hold ballots while a friend opens the same invite. Even a very fast
  // local vote must give the test a real chance to see "Changing host".
  const previousOwner = await host.evaluate(() => lab.room.id);
  players.delete(previousOwner);
  await Promise.all(
    [...players.values()].map((p) =>
      p.evaluate(() => {
        window.castVote = lab.room.vote.bind(lab.room);
        lab.room.vote = () => {};
      }),
    ),
  );
  await host.evaluate(() => lab.room.close());
  await host.close();
  await Promise.all([...players.values()].map((p) => p.waitForFunction(() => lab.room?.vacant === 4)));
  const arriving = await join("Newcomer", async () => {
    await Promise.all(
      [...players.values()].map((p) =>
        p.evaluate(() => {
          lab.room.vote = castVote;
          castVote();
        }),
      ),
    );
  });
  assert.equal(await arriving.evaluate(() => lab.room.id), 8);
  await Promise.all(
    [...players.values()].map((p) =>
      p.waitForFunction(
        (n) => lab.room.term === 4 && lab.view === "game" && lab.game.w.players.length === n,
        players.size,
      ),
    ),
  );
  const resumed = await status();
  assert.equal(resumed.filter((p) => p.host).length, 1);
  assert.equal(new Set(resumed.map((p) => p.leader)).size, 1);
  assert.ok(resumed.every((p) => p.tick > tick && p.players.includes(8)));
  console.log("PASS a guest who opened the invite during the election could join");
  assert.deepEqual(errors, []);
  console.log(
    "PASS lobby, forwarded links, abrupt departure during combat, pause, clean leave, same invite, new joins, signaling outage",
    relay ? "TURN" : "direct",
  );
} catch (e) {
  console.error(await status().catch(() => []), records.slice(-14), errors);
  throw e;
} finally {
  await browser.close();
  server?.close();
}
