import test from "node:test";
import assert from "node:assert/strict";
import { GRENADE, COLS, CX, CY, coord, idle, REVIVE_TICKS, HZ } from "../src/game.ts";
import { Directory, firstArea } from "../src/regions/layout.ts";
import { DOWN, Living, SPECTATE_TICKS, chooseTarget } from "../src/regions/spectate.ts";
import { traffic } from "../src/regions/runtime.ts";
import { Lab } from "./region-lab.mjs";

test("cycling wraps in player number order and skips a missing target", () => {
  const ids = [2, 7, 0xffffffff];
  assert.equal(chooseTarget([]), 0);
  assert.equal(chooseTarget(ids), 2);
  assert.equal(chooseTarget(ids, 2, -1), 0xffffffff);
  assert.equal(chooseTarget(ids, 0xffffffff, 1), 2);
  assert.equal(chooseTarget(ids, 5), 7);
  assert.equal(chooseTarget(ids, 5, -1), 2);
  assert.equal(chooseTarget(ids, 7), 7);
  assert.equal(chooseTarget([7], 7, 1), 7);
});

test("only subscribers get living IDs and only watched targets send further page changes", () => {
  const d = new Directory(firstArea(1, [1, 2, 3, 4, 5], [2, 3, 4]));
  const reports = [],
    requests = [];
  const cb = {
    observe(peer, ids) {
      requests.push([peer, ids]);
    },
    report(peer, rows) {
      reports.push([peer, [...rows]]);
    },
  };
  const host = new Living(d, 0, cb);
  host.local(1, 11);
  host.local(5, 45);
  host.flush();
  assert.deepEqual(reports, []);
  host.observe(2, []);
  assert.deepEqual(reports.pop(), [
    2,
    [
      [1, 11],
      [5, 45],
    ],
  ]);
  host.local(1, 10);
  host.local(5, 46);
  host.flush();
  assert.deepEqual(reports, []);
  host.observe(2, [1]);
  assert.deepEqual(reports.pop(), [2, [[1, 10]]]);
  host.local(1, 14);
  host.local(1, 15);
  host.local(5, 47);
  host.flush();
  assert.deepEqual(reports.pop(), [2, [[1, 15]]]);
  host.local(5, DOWN);
  host.flush();
  assert.deepEqual(reports.pop(), [2, [[5, DOWN]]]);
  host.observe(2);
  host.local(1, 17);
  host.flush();
  assert.deepEqual(reports, []);
  const guest = new Living(d, 2, cb);
  assert.equal(guest.receive(0, 1, 16), false, "unsolicited position");
  guest.flush(new Set());
  assert.equal(guest.receive(1, 1, 16), false, "wrong source");
  assert.equal(guest.receive(0, 2, 34), false, "someone else's player");
  assert.equal(guest.receive(0, 1, DOWN + 1), false, "invalid page");
  assert.equal(guest.receive(0, 1, 17), true);
  assert.equal(guest.receive(0, 5, 47), true);
  requests.length = 0;
  guest.flush(new Set([1]));
  guest.flush(new Set([1]));
  assert.deepEqual(requests, [[0, [1]]]);
  guest.flush();
  assert.deepEqual(guest.ids, []);
  assert.equal(guest.receive(0, 5, 11), false, "late report after last revive");
  assert.equal(d.via(1, 3), 0, "the two passive copies only have a link through the owner");
});

function quiet(w) {
  w.walls = [];
  w.zombies = [];
  w.spawning = 200;
  w.countdown = 2000;
}
function step(l, n) {
  for (let i = 0; i < n; i++) l.play(idle);
}
function fighter(l, id) {
  return l.owners.flatMap((owner) => owner.sector.w.players).find((p) => p.id === id);
}

test("a living player cannot move their game camera and no spectator data flows in a live team", () => {
  const l = new Lab(8, "split", { regions: 1, screen: [350, 260], edit: quiet });
  step(l, 16);
  for (const [, client] of l.clients) client.spectate(1);
  step(l, 16);
  for (const [id, client] of l.clients) {
    assert.equal(l.views.get(id).watching, undefined);
    assert.ok(l.views.get(id).w.players.every((p) => p.id % 2 === id % 2));
    assert.equal(client.stats.traffic[traffic.indexOf("living players")], 0);
    assert.equal(client.stats.traffic[traffic.indexOf("spectator interest")], 0);
  }
});

test("only the nearest downed friend is marked across distant cameras until revived or gone", () => {
  const l = new Lab(8, "split", { regions: 2, screen: [350, 260], edit: quiet });
  step(l, 12);
  const me = fighter(l, 1),
    remote = fighter(l, 2),
    near = fighter(l, 3);
  assert.equal(l.views.get(1).rescue, undefined);
  assert.ok(Math.abs(me.x - remote.x) > 260);
  remote.health = 0;
  step(l, 10);
  const point = ({ id, x, y }) => ({ id, x, y });
  assert.deepEqual(l.views.get(1).rescue, point(remote));
  assert.ok(
    l.views.get(1).w.players.every((p) => p.id !== 2),
    "a distant marker needs no extra camera pages",
  );
  assert.equal(l.views.get(2).rescue, undefined);
  near.health = 0;
  step(l, 10);
  assert.deepEqual(l.views.get(1).rescue, point(near));
  near.health = 60;
  step(l, 10);
  assert.deepEqual(l.views.get(1).rescue, point(remote));
  remote.health = 60;
  step(l, 10);
  assert.equal(l.views.get(1).rescue, undefined);
});

test("a lethal bite keeps the live camera on your character for four seconds before watching a survivor", () => {
  const l = new Lab(2, "split", {
    regions: 1,
    screen: [350, 260],
    edit(w) {
      quiet(w);
      const [p] = w.players;
      Object.assign(p, { x: coord(16), y: coord(30), health: 10, inv: 0 });
      const x = 17,
        y = 30;
      w.zombies.push({
        id: w.nextId++,
        kind: 0,
        x,
        y,
        from: x + y * COLS,
        moved: -30,
        delay: 5,
        hp: 1,
        hit: 0,
      });
    },
  });
  assert.equal(SPECTATE_TICKS, 4 * HZ);
  for (let i = 0; i < 18 && !l.views.get(1)?.spectateIn; i++) step(l, 1);
  const start = l.views.get(1);
  assert.equal(start.spectateIn, SPECTATE_TICKS);
  const hit = start.events.find((e) => e.type === "down");
  assert.deepEqual([hit.tx, hit.ty], [coord(17), coord(30)]);
  l.clients.get(1).spectate(1);
  step(l, SPECTATE_TICKS - 1);
  const last = l.views.get(1);
  assert.equal(last.w.tick - start.w.tick, SPECTATE_TICKS - 1);
  assert.equal(last.spectateIn, 1);
  assert.equal(last.watching, undefined);
  assert.deepEqual(
    last.w.players.map((p) => p.id),
    [1],
  );
  step(l, 3);
  assert.equal(l.views.get(1).watching?.id, 2);
  assert.equal(l.views.get(1).spectateIn, undefined);
  const p = fighter(l, 1),
    q = fighter(l, 2);
  const before = [p.x, p.ammo, q.x, q.ammo];
  for (let i = 0; i < 24; i++)
    l.play((id) => (id === 1 ? { ...idle(), dx: 1, slot: 1, ax: 100, fire: 1 } : idle()));
  assert.equal(p.health, 0);
  assert.deepEqual([p.x, p.ammo, q.x, q.ammo], before);
  assert.equal(l.views.get(1).watching.id, 2);
});

test("a guest can watch another camp and switch back on revival without sharing private data", () => {
  const l = new Lab(5, "split", {
    regions: 1,
    rtt: 2,
    screen: [350, 260],
    edit(w) {
      quiet(w);
      for (const p of w.players) {
        p.health = p.id % 2 ? 0 : 100;
        p.ammo = p.id + 7;
      }
    },
  });
  const guest = l.clients.get(5);
  assert.equal(guest.worker, -1);
  step(l, 22);
  let frame = l.views.get(5);
  const target = frame.watching.id;
  assert.ok([2, 4].includes(target));
  assert.equal(frame.canCycle, true);
  assert.equal(guest.view.position.id, 5);
  assert.equal(guest.view.position.health, 0);
  assert.equal(guest.view.position.ammo, 12);
  assert.equal(frame.watching.ammo, 0, "watched player's ammo stays private");
  assert.ok(frame.ack >= 12);
  assert.deepEqual(frame.w.players.map((p) => p.id).sort(), [2, 4, 5]);
  guest.spectate(-1);
  step(l, 12);
  const other = l.views.get(5).watching;
  assert.equal(other.id, 6 - target);
  fighter(l, other.id).health = 0;
  step(l, 12);
  frame = l.views.get(5);
  assert.equal(frame.watching.id, target);
  assert.equal(frame.canCycle, false);
  fighter(l, 1).health = 100;
  step(l, 20);
  assert.ok(guest.view.position.revive > 0);
  assert.equal(l.views.get(5).watching.id, target);
  assert.equal(l.views.get(5).canCycle, true);
  step(l, REVIVE_TICKS);
  frame = l.views.get(5);
  assert.equal(guest.view.position.health, 60);
  assert.equal(frame.watching, undefined);
  assert.ok(frame.w.players.every((p) => p.id % 2));
});

test("a watched player crosses a region under jitter without showing the body or a second actor", () => {
  const l = new Lab(30, "split", {
    regions: 4,
    rtt: 6,
    jitter: 2,
    screen: [350, 260],
    edit(w) {
      quiet(w);
      for (const p of w.players) {
        const alive = p.id === 2;
        p.health = alive ? 100 : 0;
        // Walk west on the southern road, across an area boundary on pages above 255.
        p.x = coord(alive ? CX + 50 : 5);
        p.y = coord(alive ? CY + 34 : 12);
      }
    },
  });
  const areas = new Set();
  const client = l.clients.get(1);
  let previous = 0;
  for (let i = 0; i < 260; i++) {
    l.play((id, t) => ({ ...idle(), dx: id === 2 && t > 35 ? -1 : 0 }));
    if (i < 36) continue;
    const frame = l.views.get(1);
    assert.equal(frame.watching?.id, 2, "lost the only survivor on step " + i);
    assert.equal(frame.canCycle, false);
    assert.ok(frame.w.tick >= previous);
    previous = frame.w.tick;
    assert.equal(frame.w.players.filter((p) => p.id === 2).length, 1);
    assert.equal(client.view.position.x, coord(5));
    areas.add(client.d.player(frame.watching));
  }
  assert.equal(areas.size, 2);
  assert.ok(l.report().cross > 0);
  assert.ok(client.view.pageCount < 80);
});

test("clearing a wave returns a downed player to their own camera", () => {
  const l = new Lab(2, "split", {
    regions: 1,
    screen: [350, 260],
    edit(w) {
      quiet(w);
      w.players[0].health = 0;
      w.spawning = 0;
      w.grenades = [{ kind: GRENADE, x: coord(40), y: coord(30), tx: coord(40), ty: coord(31), end: w.tick + HZ, who: 2 }];
    },
  });
  step(l, 18);
  assert.equal(l.views.get(1).watching?.id, 2);
  step(l, HZ);
  const frame = l.views.get(1);
  assert.equal(frame.w.wave, 2);
  assert.equal(frame.w.intermission, 0);
  assert.equal(frame.w.players[0].health, 60);
  assert.equal(frame.watching, undefined);
  assert.deepEqual(
    frame.w.players.map((p) => p.id),
    [1],
  );
});
