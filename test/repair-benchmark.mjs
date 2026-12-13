// Isolate application bytes from rendering, timing and transport overhead.
// Use the real codec and Room send paths. Simulate the former global reset
// with an empty encoder. Hold controls steady to expose its avoidable cost.
import assert from "node:assert/strict";
import { Room } from "../src/room.ts";
import { Game, idle } from "../src/game.ts";
import { StepEncoder } from "../src/wire.ts";
import { driveCommand } from "./workload.ts";
import { DIRECT_LINKS, MAX_PLAYERS } from "../src/session.ts";

class OfflineRoom extends Room {
  connect() {}
}
function measure(players) {
  const room = new OfflineRoom(true, "TEST22", {});
  const links = [];
  const roster = Array.from({ length: players }, (_, index) => index + 1);
  const world = new Game(roster, 37).w;
  for (let id = 2; id <= Math.min(players, DIRECT_LINKS + 1); id++) {
    const bytes = [];
    links.push(bytes);
    room.peers.set(id, {
      online: true,
      channel: {
        readyState: "open",
        bufferedAmount: 0,
        send(data) {
          bytes.push(typeof data === "string" ? Buffer.byteLength(data) : data.byteLength);
        },
      },
    });
  }
  function advance(seq) {
    world.tick = seq;
    const inputs = Object.fromEntries(
      roster.map((id) => [id, { ...idle(), fire: 1, slot: 1, ax: id % 500, dx: 1, sample: seq }]),
    );
    const step = { type: "step", seq, skip: false, inputs };
    room.broadcast(step);
    room.flush();
    return step;
  }
  advance(1);
  advance(2);
  const state = { type: "state", roster, paused: false, world };
  room.write(2, room.peers.get(2), JSON.stringify({ ...state, revision: room.revision }));
  const raw = links[0].splice(2).reduce((a, b) => a + b, 0);
  room.send(2, state);
  const reset = new StepEncoder().encode(advance(3)).byteLength;
  const snapshot = links[0].slice(2, -1).reduce((a, b) => a + b, 0);
  assert.ok(snapshot < raw);
  for (const link of links) {
    assert.equal(link.at(-1), link[1], "private repair changed a normal step");
    assert.equal(link[1], 6);
  }
  return {
    players,
    hostLinks: links.length,
    raw,
    snapshot,
    resetPerLink: reset,
    nextPerLink: links[0].at(-1),
  };
}
console.table([10, 100, 1000, MAX_PLAYERS].map(measure));

// A batch of late input confirmations changes many acknowledgement offsets
// in the same step. Compare the old complete copy on every affected path
// with sending each of those paths only its own corrections.
function confirmations(perThousand) {
  const players = 1100;
  const route = new Map();
  for (let id = DIRECT_LINKS + 2; id <= players; id++) route.set(id, 2 + ((id - 2) % DIRECT_LINKS));
  const old = new StepEncoder(),
    current = new StepEncoder();
  const samples = new Uint16Array(players + 1);
  let before = 0,
    after = 0;
  for (let seq = 1; seq <= 300; seq++) {
    const inputs = {},
      affected = new Set();
    for (let id = 1; id <= players; id++) {
      const delayed = id > 1 && (Math.imul(id * 1000 + seq, 0x45d9f3b) >>> 0) % 1000 < perThousand;
      if (delayed) affected.add(route.get(id) ?? id);
      else samples[id]++;
      inputs[id] = {
        ...driveCommand(seq, id, "crowd"),
        sample: samples[id],
        facingOnly: (id + seq) % 4 !== 0,
      };
    }
    const step = { type: "step", seq, skip: false, inputs, hash: seq % 60 === 0 ? 777 : undefined };
    const full = old.encode(step);
    const packet = current.packets(step, route);
    for (let link = 2; link < DIRECT_LINKS + 2; link++) {
      const prior = affected.has(link) ? full : packet.common;
      const next = packet.forLink(link);
      assert.ok(next.length <= prior.length);
      before += prior.length;
      after += next.length;
    }
  }
  if (!perThousand) assert.equal(before, after);
  else assert.ok(after < before);
  return {
    players,
    latePercent: perThousand / 10,
    before,
    after,
    savedPercent: Math.round((1 - after / before) * 100),
  };
}
console.table([0, 60, 150, 500, 1000].map(confirmations));
