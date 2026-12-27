// The normal browser entry point with no URL overrides. Start alone,
// admit a player as the wave approaches, grow in combat and lose the room owner.
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { tileAt } from "./build-rows.mjs";
import { CY, coord } from "../src/grid.ts";
import { serve } from "../scripts/serve.mjs";
import { instrument } from "./rtc.mjs";
import { driveCommand } from "./workload.ts";
import { fold } from "../src/regions/recovery.ts";
import { Directory } from "../src/regions/layout.ts";
import { badges } from "../src/connection.ts";

assert.ok(!process.env.SIGNAL_URL && !process.env.STUN_URL);
const args = process.argv.slice(2);
const branch = args.includes("--branch"),
  relay = args.includes("--loopback-turn");
const abrupt = args.includes("--abrupt");
const kit = process.env.BROWSER === "webkit";
const errors = [];
const tabs = new Map();
const departed = new Set();
const server = relay
  ? await (await import("./turn/index.mjs")).loopbackRelay()
  : await serve({ port: 0, test: true });
const home = server.url ?? "http://127.0.0.1:" + server.address().port + "/";
const launch = (useKit) =>
  useKit
    ? webkit.launch({ executablePath: process.env.WEBKIT_PATH })
    : chromium.launch(relay ? { args: ["--allow-loopback-in-peer-connection"] } : {});
const b = await launch(kit);
let invite, host, guests;
async function join() {
  // In a mixed room every possible successor uses the other engine.
  const browser = invite && guests ? guests : b;
  const p = await browser.newPage({ viewport: { width: 980, height: 670 } });
  p.on("pageerror", (e) => errors.push(String(e)));
  p.setDefaultTimeout(22000);
  await p.addInitScript(() => {
    window.addEventListener(
      "keyup",
      (event) => {
        if (window.dropW && event.code === "KeyW") {
          event.stopImmediatePropagation();
          window.dropW = false;
        }
      },
      true,
    );
  });
  await p.addInitScript(instrument, { relay: false, rtt: 40, jitter: 5, audio: false });
  if (relay) await server.install(p, tabs.size === 1);
  await p.goto(invite ?? home);
  if (!invite) {
    await p.click("[data-act=coop]");
    await p.click("[data-act=host]");
    await p.waitForFunction(() => lab.room?.ready);
    invite = await p.locator("#invite").inputValue();
    if (branch) await p.evaluate(() => (lab.room.directLimit = 2));
  } else {
    await p.click("[data-act=ready]");
    await p.waitForFunction(() => lab.room?.registered && !lab.room.socket);
  }
  await p.addScriptTag({ content: "window.move=" + driveCommand.toString() });
  const id = await p.evaluate(() => {
    const read = lab.controls.read.bind(lab.controls);
    lab.controls.read = (...args) =>
      window.drive && lab.game?.w.wave
        ? { ...move(lab.game.w.tick, lab.room.id, "crowd"), fire: 2 }
        : read(...args);
    return lab.room.id;
  });
  tabs.set(id, p);
  return p;
}
async function live(n, paused = false) {
  await Promise.all(
    [...tabs.values()].map((p) =>
      p.waitForFunction(
        ([n, paused]) => {
          const r = lab.room?.regions,
            g = r?.runtime;
          return (
            lab.game?.viewOnly &&
            lab.room.sharding &&
            lab.room.observeAreas &&
            r.running &&
            r.links.shared &&
            !lab.room.authority.layer &&
            g.totals?.count === n &&
            g.view.position?.id === lab.room.id &&
            r.paused === paused &&
            r.directory.layout.workers.length === Math.min(n, 4) &&
            r.directory.layout.workers[0] === lab.room.leaderId &&
            r.directory.layout.regions.length === 1 &&
            !r.late.size
          );
        },
        [n, paused],
      ),
    ),
  );
}
async function loseReceipt(n) {
  const { epoch, worker, at } = await host.evaluate(() => {
    const r = lab.room.regions,
      g = r.runtime,
      worker = g.d.layout.workers[1];
    // Lose the backup receipts for this assignment only. Keep the
    // membership pings, normal input and all reliable room messages.
    const real = g.receive.bind(g);
    g.receive = (from, data) => {
      if (from !== worker || data[0] !== 6) real(from, data);
    };
    return { epoch: r.epoch, worker, at: g.committedTick };
  });
  if (n === 2) await host.waitForFunction(() => lab.room.regions.runtime?.stats.stalls > 0);
  await host.waitForFunction(
    ({ epoch, at }) => {
      const r = lab.room.regions;
      return r.epoch > epoch && r.runtime?.committedTick > at + 35 && r.stats.backupRepairs > 0;
    },
    { epoch, at },
  );
  await live(n);
  const stayed = await host.evaluate((id) => lab.room.regions.directory.layout.workers.includes(id), worker);
  assert.equal(stayed, n === 2);
  assert.equal(await host.evaluate(() => lab.room.paths.size), n - 1);
  console.log("PASS missing receipts repaired with", n, "members, same game and all seats");
}
async function checkRelayIcons() {
  // P2 joins via TURN. On P2's screen the globe belongs to the host.
  for (const [id, p] of tabs) {
    const row = p.locator('#teammates [data-path="relayed"]');
    const peer = id === 2 ? await p.evaluate(() => lab.room.leaderId) : 2;
    assert.equal(await row.locator("bdi").textContent(), "P" + peer);
    assert.equal(await row.locator(".route-icon path").getAttribute("d"), badges.relayed.shape);
    assert.equal(await p.locator("#teammates .route-icon").count(), tabs.size - 1);
  }
}
async function check(n) {
  await host.keyboard.press("Escape");
  await host.waitForFunction(() => lab.view === "pause");
  await live(n, true);
  await Promise.all(
    [...tabs.values()].map((p) => p.waitForFunction(() => lab.room.regions.runtime?.settled)),
  );
  const parts = await Promise.all(
    [...tabs.values()].map((p) =>
      p.evaluate(async () => {
        const g = lab.room.regions.runtime;
        const saved = g.audit ? (await g.audit()).copies.find((c) => c.area === 0) : undefined;
        return {
          thread: !!g.thread,
          id: lab.room.id,
          work: g.worker,
          steps: g.stats.steps,
          index: saved?.index ?? g.statuses[0]?.[1],
          data: saved?.data ?? g.copy(0),
        };
      }),
    ),
  );
  const main = parts.find((p) => p.work === 0);
  assert.ok(main && main.steps > 0);
  assert.ok(
    parts.every((p) => p.thread === p.work >= 0),
    "Only area owners and backups use workers",
  );
  const layout = await host.evaluate(() => {
    const d = lab.room.regions.runtime.d;
    return { ...d.layout, seats: [...d.seats] };
  });
  const d = new Directory(layout);
  const recover = (copy) => fold(d, [copy], [...d.seats.keys()]);
  const world = recover(main.data);
  assert.equal(world.players.length, n);
  const expected = world.players
    .slice()
    .sort((a, b) => a.id - b.id)
    .map((p) => [p.kills, p.built, p.looted]);
  await Promise.all(
    [...tabs.values()].map(async (p) => {
      await p.waitForFunction(
        (n) =>
          document.querySelectorAll("#match-board tbody tr").length === n &&
          !document.querySelector("#match-board tbody")?.textContent.includes("–"),
        n + departed.size,
        { timeout: 5000 },
      );
      const rows = await p.evaluate(() =>
        [...document.querySelectorAll("#match-board tbody tr")].map((tr) => [
          tr.classList.contains("mine") ? lab.room.id : Number(tr.querySelector("bdi").textContent.slice(1)),
          tr.querySelector("small")?.textContent === "Left",
          ...[...tr.cells].slice(2).map((c) => Number(c.textContent.replaceAll(",", ""))),
        ]),
      );
      rows.sort((a, b) => a[0] - b[0]);
      assert.deepEqual(new Set(rows.filter((r) => r[1]).map((r) => r[0])), departed);
      assert.deepEqual(
        rows.filter((r) => !r[1]).map((r) => r.slice(2)),
        expected,
      );
      if (departed.has(2)) assert.equal(rows.find((r) => r[0] === 2)[3], 6);
    }),
  );
  for (const p of parts.filter((p) => p !== main)) {
    assert.equal(p.steps, 0);
    if (p.work < 0) assert.equal(p.data, undefined);
    else {
      assert.equal(p.index, main.index);
      assert.deepEqual(recover(p.data), world);
    }
  }
  console.log(
    "PASS one area with",
    n,
    "players and",
    parts.filter((p) => p.work > 0).length,
    "matching backups",
    world.tick,
    world.wave,
    world.kills,
  );
  return world;
}
async function resume() {
  await host.click("[data-act=resume]");
  await host.waitForFunction(() => lab.view === "game");
}
async function remove(p, drop = false) {
  const id = [...tabs].find(([, page]) => p === page)[0];
  tabs.delete(id);
  departed.add(id);
  if (!drop) {
    await p.evaluate(() => lab.room.close());
    await p.waitForTimeout(135);
  }
  await p.close();
}
async function states() {
  return Promise.all(
    [...tabs.values()].map((p) =>
      p
        .evaluate(() => {
          const r = lab.room,
            s = r?.regions,
            g = s?.runtime;
          return {
            id: r?.id,
            phase: s?.phase,
            term: r?.term,
            roster: r?.paths.size,
            workers: s?.directory?.layout.workers,
            stage: lab.view,
            me: g?.worker,
            steps: g?.stats.steps,
            count: g?.totals?.count,
            go: s?.pending.size,
            pictures: g?.stats.frames,
            late: s?.late.size,
            link: g?.backupLag,
            loss: s?.stats.reason,
            last: s?.stats.repairs,
            body: document.querySelector("#panel")?.textContent?.slice(0, 112),
          };
        })
        .catch(() => null),
    ),
  );
}
try {
  if (args.includes("--mixed")) guests = await launch(!kit);
  host = await join();
  await host.click("[data-act=start]");
  await live(1);
  await host.waitForFunction(() => lab.game.w.tick > 10);
  const guest = await join();
  await live(2);
  if (relay) {
    await server.inspect(guest, 1, true, 1);
    await checkRelayIcons();
  }
  // Place a single block and salvage it while the horde approaches.
  const { x, y } = await tileAt(guest, 5, 2);
  const { count, barricades } = await guest.evaluate(() => ({
    count: lab.game.w.walls.length,
    barricades: lab.game.w.players[0].barricades,
  }));
  await guest.keyboard.press("KeyB");
  await guest.mouse.click(x, y);
  await host.waitForFunction(
    ({ count, barricades }) =>
      lab.game.w.walls.length === count + 1 &&
      lab.game.w.players[0].barricades === barricades &&
      lab.game.w.wave === 1,
    { count, barricades },
  );
  await guest.waitForFunction(
    ({ count, barricades }) =>
      lab.game.w.walls.length === count + 1 && lab.game.w.players[0].barricades === barricades - 1,
    { count, barricades },
  );
  await guest.keyboard.press("KeyX");
  await guest.waitForFunction(
    ({ count, barricades }) =>
      lab.game.w.walls.length === count && lab.game.w.players[0].barricades === barricades,
    { count, barricades },
  );
  // The host is two tiles south and east of this guest. Pass one row below.
  const from = await tileAt(guest, -2, 3),
    to = await tileAt(guest, 2, 3);
  await guest.mouse.move(from.x, from.y);
  await guest.mouse.down();
  await guest.mouse.move(to.x, to.y);
  await guest.mouse.up();
  await Promise.all(
    [host, guest].map((p) =>
      p.waitForFunction(
        ({ count, barricades }) =>
          lab.game.w.walls.length === count + 5 &&
          lab.game.w.players[0].barricades === barricades - (lab.room.host ? 0 : 5) &&
          lab.game.w.wave === 1,
        { count, barricades },
      ),
    ),
  );
  await guest.keyboard.press("Escape");
  assert.equal(await guest.evaluate(() => lab.view === "game" && !lab.controls.build), true);
  console.log(
    "PASS a guest built and salvaged a barricade, then dragged a five-block row while the first wave approached",
  );
  // Drop the guest's real W release before game code sees it. A single
  // reversal must move both the prediction and the owner away from the wall.
  const guestId = await guest.evaluate(() => {
    window.dropW = true;
    return lab.room.id;
  });
  await guest.keyboard.down("KeyW");
  await host.waitForFunction(
    ([id, y]) => lab.game.w.players.find((p) => p.id === id)?.y === y,
    [guestId, coord(CY - 4)],
  );
  await guest.keyboard.up("KeyW");
  assert.equal(await guest.evaluate(() => !window.dropW && lab.controls.keys.has("KeyW")), true);
  await guest.keyboard.down("KeyS");
  await host.waitForFunction(
    ([id, y]) => lab.game.w.players.find((p) => p.id === id).y >= y,
    [guestId, coord(CY - 3)],
  );
  await guest.keyboard.up("KeyS");
  await host.waitForFunction((id) => lab.game.w.players.find((p) => p.id === id).walk === 0, guestId);
  const stoppedY = await host.evaluate((id) => lab.game.w.players.find((p) => p.id === id).y, guestId);
  await guest.waitForTimeout(300);
  for (const p of [host, guest])
    assert.equal(await p.evaluate((id) => lab.game.w.players.find((p) => p.id === id).y, guestId), stoppedY);
  console.log("PASS guest backed away with S and stayed still on both screens after a missing W release");
  if (args.includes("--lost-save")) await loseReceipt(2);
  await guest.keyboard.down("a");
  await guest.waitForTimeout(330);
  await guest.keyboard.up("a");
  await guest.waitForFunction(() => lab.room.regions.runtime.view.position?.id === lab.room.id);
  await check(2);
  await resume();
  await Promise.all([...tabs.values()].map((p) => p.evaluate(() => (window.drive = true))));
  await host.waitForFunction(() => lab.game?.w.wave === 1 && lab.game.w.tick > 30);
  await host.evaluate(() => {
    return lab.room.regions.runtime.audit({ inv: 5000 });
  });
  const more = await join();
  await live(3);
  if (relay) await checkRelayIcons();
  await join();
  await live(4);
  await join();
  await live(5);
  if (args.includes("--lost-save")) await loseReceipt(5);
  await host.waitForFunction(() => lab.room.regions.runtime.stats.steps > 80 && lab.game.w.kills > 0, null, {
    timeout: 65_000,
  });
  const before = await check(5);
  if (branch) assert.ok(await host.evaluate(() => lab.room.branches.parent.size === 2));
  assert.equal(before.peak, 5);
  assert.ok(before.kills > 0);
  // A paused join must acquire a view without consuming a tick.
  const sixth = await join();
  await live(6, true);
  assert.equal(await host.evaluate(() => lab.game.w.tick), before.tick);
  await remove(sixth);
  await live(5, true);
  await resume();
  await remove(more);
  await live(4);
  await host.waitForFunction(() => lab.room.regions.runtime.stats.steps > 36);
  const saved = await check(4);
  assert.equal(saved.peak, 6);
  const t = Date.now();
  await remove(host, abrupt);
  await live(3, true);
  const next = await Promise.all([...tabs.values()].map((p) => p.evaluate(() => lab.room.host)));
  assert.equal(next.filter(Boolean).length, 1);
  host = [...tabs.values()][next.indexOf(true)];
  if (relay) await checkRelayIcons();
  if (guests) {
    assert.equal(host.context().browser(), guests);
    console.log("PASS handoff from", b.browserType().name(), "to", guests.browserType().name());
  }
  const current = await host.evaluate(async () => (await lab.room.regions.runtime.audit()).live.w);
  assert.equal(current.tick, saved.tick);
  assert.equal(current.wave, saved.wave);
  console.log("PASS owner changed with same paused fight in", Date.now() - t, "ms");
  await resume();
  await host.waitForFunction(() => lab.room.regions.runtime.stats.steps > 60);
  const recovered = await check(3);
  assert.ok(recovered.kills >= saved.kills);
  assert.equal(recovered.peak, 6);
  await resume();
  for (const p of [...tabs.values()].filter((p) => p !== host)) {
    await remove(p);
    await live(tabs.size);
  }
  await host.waitForFunction(() => lab.room.regions.runtime.stats.steps > 45);
  await check(1);
  await resume();
  await join();
  await live(2);
  await host.waitForFunction(() => lab.room.regions.runtime.stats.steps > 22);
  await check(2);
  if (args.includes("--rematch")) {
    await resume();
    await host.evaluate(() => {
      return lab.room.regions.runtime.audit({ health: 0 });
    });
    await Promise.all(
      [...tabs.values()].map((p) =>
        p.waitForFunction(() => lab.view === "over" && !lab.room.regions.working),
      ),
    );
    assert.ok(await host.evaluate(() => lab.room.regions.allowed));
    await host.click("[data-act=restart]");
    departed.clear();
    await live(2);
    await Promise.all(
      [...tabs.values()].map((p) =>
        p.waitForFunction(
          () => lab.view === "game" && lab.game.w.wave === 1 && lab.game.w.players[0].health === 100,
        ),
      ),
    );
    await check(2);
    console.log("PASS a shared loss returns everyone to the same new game");
  }
  assert.deepEqual(errors, []);
  console.log("PASS one browser can continue, accept another invitation and keep the run");
} catch (e) {
  console.error("page errors", errors.slice(0, 4), JSON.stringify(await states()));
  throw e;
} finally {
  await guests?.close();
  await b.close();
  if (relay) await server.close();
  else server.close();
}
