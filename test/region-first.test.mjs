import test from "node:test";
import assert from "node:assert/strict";
import { firstArea, validLayout, Directory, requiredSaves, requiredReports } from "../src/regions/layout.ts";
import { frameArea, readArea } from "../src/regions/room-frame.ts";
import { Links } from "../src/regions/links.ts";
import { Lab } from "./region-lab.mjs";
import { Room } from "../src/room.ts";
import { Game, HZ, idle } from "../src/game.ts";

test("two players receiving ordinary inputs in pairs advance one acknowledgement per step", () => {
  const lab = new Lab(2, "bridge", { live: false, regions: 1 });
  // Both cameras are live before the two browsers start moving. Deliver
  // two samples just before a tick, then none until the tick after that.
  for (let i = 0; i < 10; i++) lab.play(() => undefined);
  const stream = [[], []];
  for (let i = 0; i < 38; i++) {
    lab.deliver();
    for (const [id, client] of lab.clients) {
      if (i % 2 === 0) for (let j = 0; j < 2; j++) client.submit({ ...idle(), dx: 1, sample: i + j });
      client.tick();
      client.draw();
      const ack = lab.views.get(id)?.ack;
      if (ack !== undefined) stream[id - 1].push(ack);
    }
  }
  for (const acks of stream) {
    assert.ok(acks.length >= 30);
    assert.deepEqual(
      acks,
      acks.map((_, i) => i),
    );
  }
  lab.verifyBackups();
});

test("the first writer can be a replacement owner and backups are distinct passive guests", () => {
  const roster = [4, 2, 7, 9, 10, 19];
  const layout = firstArea(4, roster, [2, 4, 8, 2, 9, 7, 10]);
  assert.deepEqual(layout.workers, [4, 2, 9, 7]);
  assert.ok(validLayout(layout, 4));
  assert.ok(!validLayout(layout, 2));
  assert.ok(!validLayout({ ...layout, seats: [...layout.seats.slice(0, -1), [19, 1]] }, 4));
  const d = new Directory(layout);
  assert.deepEqual(
    d.neighbors(4).sort((a, b) => a - b),
    [2, 7, 9, 10, 19],
  );
  for (const id of roster.slice(1)) assert.deepEqual(d.neighbors(id), [4]);
  assert.deepEqual(d.backups(0), [1, 2, 3]);
  const single = firstArea(4, [4], []);
  assert.ok(validLayout(single, 4));
  assert.deepEqual(new Directory(single).backups(0), []);
  assert.equal(requiredSaves(0), 0);
  assert.equal(requiredReports(0), 1);
});
test("one area runs combat and renders the same type of view at every room size", () => {
  for (const count of [1, 2, 3, 4, 8, 10, 16, 20]) {
    const lab = new Lab(count, "split", {
      regions: 1,
      edit(w) {
        const g = new Game([], 0, w);
        // Let the first Walkers approach, then hand the live fight to the area.
        for (let t = 0; t < 12 * HZ; t++) g.step({});
        assert.ok(!w.over && w.kills === 0);
      },
    });
    for (let i = 0; i < 100; i++) lab.play(() => ({ ...idle(), fire: 2 }));
    const primary = lab.owners[0];
    assert.equal(primary.worker, 0);
    assert.equal(primary.stats.steps, 100);
    assert.equal(primary.stats.stalls, 0);
    assert.ok(primary.totals.kills > 0);
    for (const [id, p] of lab.clients) {
      if (id !== 1) assert.equal(p.stats.steps, 0);
      assert.ok((lab.frames.get(id) ?? 0) > 80);
      assert.equal(p.d.layout.regions.length, 1);
    }
    lab.verifyBackups();
    const all = lab.recover();
    assert.equal(all.players.length, count);
    if (count === 1) assert.throws(() => lab.recover(new Set([1])), /Missing evidence/);
    else {
      const next = lab.recover(new Set([1]));
      assert.equal(next.players.length, count - 1);
      assert.equal(next.peak, count);
      assert.ok(next.tick >= primary.committedTick);
      assert.equal(next.wave, all.wave);
    }
  }
});
test("room frames keep the sender, epoch and the last part of a large record unambiguous", async () => {
  const frames = [],
    received = [];
  const shared = {
    sendArea: (id, epoch, data) => frames.push(frameArea(id, epoch, data)),
    areaBacklog: () => 0,
  };
  const hooks = {
    opened() {},
    lost() {
      assert.fail("Unexpected link loss");
    },
    input: (id, bytes) => received.push([id, bytes]),
  };
  const sender = new Links(4, hooks),
    receiver = new Links(11, hooks);
  sender.openRoom(shared, 3);
  receiver.openRoom(shared, 3);
  const bytes = new Uint8Array(115413).fill(1);
  sender.send(11, bytes, true);
  await Promise.resolve();
  assert.ok(frames.length > 4);
  for (const frame of frames) {
    const { id, epoch, body } = readArea(frame.buffer);
    assert.equal(id, 11);
    assert.equal(epoch, 3);
    receiver.roomPacket(4, 2, body);
    receiver.roomPacket(4, epoch, body);
  }
  assert.equal(received.length, 1);
  assert.equal(received[0][0], 4);
  assert.deepEqual([...received[0][1]], [...bytes]);
  receiver.suspend();
  for (const frame of frames) receiver.roomPacket(4, 3, readArea(frame.buffer).body);
  assert.equal(received.length, 1);
  assert.equal(readArea(new ArrayBuffer(8)), undefined);
  assert.equal(readArea(frameArea(8, 0, bytes.slice(0, 20)).buffer), undefined);
  assert.equal(readArea(frameArea(8, 1, bytes).buffer), undefined);
  sender.close();
  receiver.close();
});
test("one-area forwarding accepts the guest only on its registered branch", () => {
  const delivered = [],
    forwarded = [];
  const packet = frameArea(9, 4, new Uint8Array([5, 12])).buffer;
  const owner = {
    host: true,
    paths: new Map([[9, "direct"]]),
    branches: { parent: new Map([[9, 3]]) },
    regions: { links: { roomPacket: (a, b) => delivered.push([a, b]) } },
  };
  for (const id of [1, 3, 5, 9]) Room.prototype.routeArea.call(owner, id, {}, packet);
  assert.deepEqual(delivered, [[9, 4]]);
  const helper = {
    host: false,
    id: 3,
    leaderId: 2,
    peers: new Map([
      [1, {}],
      [9, { forwarding: true }],
    ]),
    write: (id) => forwarded.push(id),
  };
  Room.prototype.routeArea.call(helper, 5, { forwarding: true }, packet);
  Room.prototype.routeArea.call(helper, 9, { forwarding: false }, packet);
  assert.deepEqual(forwarded, []);
  Room.prototype.routeArea.call(helper, 1, {}, packet);
  Room.prototype.routeArea.call(helper, 9, { forwarding: true }, packet);
  assert.deepEqual(forwarded, [9, 1]);
});
