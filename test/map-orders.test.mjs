import { test } from "node:test";
import assert from "node:assert/strict";
import { Room } from "../src/room.ts";
import { COLS, ROWS } from "../src/grid.ts";
import { zone } from "../src/map-orders.ts";

const last = COLS * ROWS - 1;
const match = "ABCDEFAABBCC";
const packet = { type: "mapOrder", match, id: 2, kind: "Attack", tile: last };

test("map grid uses the same seven columns and five rows at both edges", () => {
  assert.equal(zone(0), "A1");
  assert.equal(zone(23 + 23 * COLS), "A1");
  assert.equal(zone(24 + 24 * COLS), "B2");
  assert.equal(zone(last), "G5");
});

test("only current players can send their own valid orders and each sender has a separate cooldown", () => {
  const local = [],
    relayed = [];
  let paused = false;
  const room = new Room(
    true,
    "TEST23",
    {
      packet: (from, order) => local.push([from, order]),
      paused: () => paused,
    },
    {},
  );
  room.id = 1;
  room.match = match;
  room.paths.set(2, "direct");
  room.paths.set(3, "lan");
  room.broadcast = (order) => relayed.push(order);
  const send = (values = {}, from = 2) =>
    room.incoming(from, { partial: "" }, JSON.stringify({ ...packet, ...values }));
  for (const invalid of [
    { match: "old" },
    { id: 3 },
    { id: 1 },
    { kind: "Fire" },
    { tile: -1 },
    { tile: last + 1 },
    { tile: 0.5 },
    { tile: "1" },
  ])
    send(invalid);
  send({ id: 4 }, 4);
  room.unready.add(2);
  send();
  room.unready.delete(2);
  paused = true;
  send();
  paused = false;
  assert.deepEqual(relayed, []);
  assert.deepEqual(local, []);
  send({ extra: "ignore" });
  send({ tile: 1 });
  const other = { ...packet, id: 3, tile: 0, kind: "Defend" };
  send(other, 3);
  assert.deepEqual(relayed, [packet, other]);
  assert.deepEqual(local, [
    [2, packet],
    [3, other],
  ]);
  room.match = "CCBBAAFEDCBA";
  send();
  send({ match: room.match });
  assert.deepEqual(relayed.at(2), { ...packet, match: room.match });
  assert.equal(local.length, 3);
  assert.equal(room.revision, 0);
});

test("guests ignore their own echo but receive orders from teammates", () => {
  const received = [];
  const room = new Room(false, "TEST23", { packet: (_from, msg) => received.push(msg) }, {});
  room.id = 3;
  room.match = match;
  for (const order of [{ ...packet, id: 3 }, { ...packet, match: "old" }, packet])
    room.incoming(1, { partial: "" }, JSON.stringify(order));
  assert.deepEqual(received, [packet]);
});
