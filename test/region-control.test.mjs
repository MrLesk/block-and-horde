import test from "node:test";
import assert from "node:assert/strict";
import { Messages, sendControl } from "../src/regions/control.ts";

function parts(msg, all = false, fan = 1) {
  const frames = [];
  const count = sendControl(msg, 39, 12, all, (text) => {
    frames.push(text);
    assert.ok(Buffer.byteLength(text) <= 10503);
    assert.ok(text.startsWith(all ? "#R" : "#r"));
    return fan;
  });
  assert.equal(
    count,
    frames.reduce((n, f) => n + fan * Buffer.byteLength(f), 0),
  );
  return frames;
}
const stamped = (msg) => ({ ...msg, epoch: 39, term: 12 });

test("a full roster of multibyte names survives WebRTC encoding and reassembly", () => {
  const roster = {
    op: "refresh",
    names: Array.from({ length: 1701 }, (_, i) => [i + 1, "Δ🧟一Я".repeat(4)]),
    seats: [],
    paused: true,
    request: 2,
  };
  const frames = parts(roster, true, 8);
  assert.ok(frames.length > 4);
  const buffer = new Messages();
  const got = frames.map((f) => buffer.receive(1, Buffer.from(f).toString("utf8"), "checkpoint"));
  assert.ok(got.slice(0, -1).every((v) => v === undefined));
  assert.deepEqual(got.at(-1), stamped(roster));
});
test("an interrupted proposal cannot consume the next command or another peer's report", () => {
  const m = new Messages();
  const seal = {
    op: "sealed",
    id: 9,
    value: { users: Array.from({ length: 1701 }, (_, i) => 4294967295 - i) },
  };
  const [a, b] = parts(seal);
  assert.ok(b);
  const pause = { op: "admin", command: "pause" };
  assert.equal(m.receive(1, a, "seal"), undefined);
  assert.equal(m.receive(2, b, "seal"), undefined);
  assert.equal(m.receive(2, a, "single"), undefined);
  assert.equal(m.receive(2, b, "single"), undefined);
  assert.equal(m.receive(3, a, "seal"), undefined);
  assert.deepEqual(m.receive(1, parts(pause)[0], "checkpoint"), stamped(pause));
  assert.equal(m.receive(1, b, "checkpoint"), undefined);
  assert.deepEqual(m.receive(3, b, "seal"), stamped(seal));
  m.receive(4, a, "seal");
  m.clear();
  assert.equal(m.receive(4, b, "seal"), undefined);
});
test("only a recovery source can send a large checkpoint", () => {
  const msg = { op: "copy", round: 3, area: 0, data: { note: "X".repeat(65_000) } };
  const frames = parts(msg);
  for (const permit of ["single", "seal", "checkpoint"]) {
    const reader = new Messages();
    const results = frames.map((f) => reader.receive(4, f, permit)).filter(Boolean);
    assert.deepEqual(results, permit === "checkpoint" ? [stamped(msg)] : []);
  }
  assert.throws(() => parts({ ...msg, data: "A".repeat(1_600_001) }), /Oversized/);
});
