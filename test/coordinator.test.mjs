import test from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { coordinatorSource } from "../scripts/build.mjs";
import { Game, HZ, checksum } from "../src/game.ts";
import { LEASE_MS } from "../src/session.ts";
import { Directory, firstArea } from "../src/regions/layout.ts";
import { Viewer } from "../src/regions/interest.ts";
import { receiveView } from "../src/regions/runtime.ts";
import { Coordinator } from "../src/regions/thread.ts";
import { MAX_FRAME } from "../src/regions/codec.ts";
import { splitWorld } from "../src/regions/state.ts";
import { driveCommand } from "./workload.ts";
import { record } from "./wasm/record.mjs";

const source = await coordinatorSource();
const screen = [550, 360];
const settings = { until: LEASE_MS, screen, busy: [], paused: false };

// Run the actual minified release worker on a controlled clock. Clone both
// directions and detach transferred buffers just as a browser does.
function coordinator(allowFault = false) {
  let now = 0,
    wall = 0,
    onTick,
    delay;
  const replies = [];
  const self = {
    postMessage(data, transfer) {
      const copy = structuredClone(data, { transfer });
      if (copy.op === "error" && !allowFault) throw Error(copy.reason);
      replies.push(copy);
    },
  };
  runInNewContext(source, {
    self,
    TextEncoder,
    TextDecoder,
    structuredClone,
    Date: { now: () => wall },
    performance: { now: () => now },
    setTimeout(fn, ms) {
      onTick = fn;
      delay = ms;
      return 1;
    },
    clearTimeout() {
      onTick = undefined;
    },
  });
  assert.deepEqual(replies.shift(), { op: "ready" });
  const send = (c) => self.onmessage({ data: structuredClone(c) });
  return {
    send,
    delay: () => delay,
    open(id, layout, copy, options = settings) {
      send({ op: "open", id, layout, copy, replacing: false });
      send({ op: "begin", value: options });
    },
    pulse(time, real = time) {
      now = time;
      wall = real;
      onTick?.();
    },
    read() {
      return replies.splice(0);
    },
    freeze() {
      send({ op: "freeze", live: true });
      const reply = replies.pop();
      assert.equal(reply.op, "frozen");
      return reply.value;
    },
  };
}

for (const [players, layout, wave] of [
  [10, "crowd", 3],
  [24, "split", 4],
]) {
  test("release worker reproduces every packet in a " + players + "-player fight", () => {
    const { meta, plan, opening, inputs, outputs } = record(players, layout, wave, 80)("decisions");
    const run = coordinator();
    const view = new Viewer(meta.id);
    let shown = 0;
    run.open(meta.id, plan, opening);
    for (let step = 0; step < outputs.length; step++) {
      if (step) {
        for (const [from, payload] of inputs[step - 1])
          run.send({ op: "receive", from, data: Uint8Array.from(Buffer.from(payload, "base64")) });
        run.send({ op: "submit", input: { ...driveCommand(step, meta.id, layout), sample: step } });
        run.pulse((step * 1000) / HZ + 0.1);
      }
      const sent = [];
      for (const response of run.read()) {
        assert.equal(response.op, "delivery");
        for (const [to, data] of response.packets) {
          if (to === meta.id) receiveView(view, data);
          else sent.push([to, Buffer.from(data).toString("base64")]);
        }
      }
      if (view.draw()) shown++;
      assert.deepEqual(sent, outputs[step], "outgoing packets at tick " + step);
    }
    const result = run.freeze();
    assert.equal(checksum(result.live.w), meta.hash);
    assert.equal(shown, meta.frames);
    const d = new Directory(plan);
    const assigned = plan.regions
      .map((_, i) => i)
      .filter((i) => i === meta.worker || d.backups(i).includes(meta.worker));
    assert.deepEqual(result.copies.map((c) => c.area).sort(), assigned);
    assert.ok(result.copies.every((c) => c.index > 1 && c.data.w.tick > 0));
  });
}

function room(config) {
  const d = new Directory(firstArea(1, [1], []));
  const run = coordinator();
  run.open(1, d.layout, splitWorld(new Game([1], 42).w, d)[0], config);
  return run;
}

test("a worker stops at the original lease expiry, including late delivery and clock rollback", () => {
  const run = room({ ...settings, until: 70 });
  run.pulse(34);
  run.pulse(68);
  run.pulse(102);
  run.send({ op: "settings", value: { ...settings, until: 71 } });
  run.pulse(200, 80);
  run.pulse(300, -LEASE_MS);
  assert.equal(run.freeze().live.w.tick, 2);
});

test("a rejected packet preserves the last journal and stops the writer", () => {
  const d = new Directory(firstArea(1, [1, 2], [2]));
  const run = coordinator(true);
  run.open(1, d.layout, splitWorld(new Game([1, 2], 42).w, d)[0]);
  run.pulse(35);
  run.read();
  run.send({ op: "receive", from: 2, data: Uint8Array.of(0) });
  const [fault] = run.read();
  assert.equal(fault.op, "error");
  assert.equal(fault.archive.live, undefined);
  assert.equal(fault.archive.copies.length, 1);
  assert.equal(fault.archive.copies[0].area, 0);
  assert.equal(fault.archive.copies[0].data.w.tick, 1);
  run.pulse(90);
  run.send({ op: "ping" });
  assert.deepEqual(run.read(), []);
});

test("an idle backup sleeps between heartbeats and immediately acknowledges a save", () => {
  const d = new Directory(firstArea(1, [1, 2], [2]));
  const owner = coordinator(),
    backup = coordinator(true);
  owner.open(1, d.layout, splitWorld(new Game([1, 2], 42).w, d)[0]);
  backup.open(2, d.layout);
  backup.pulse(35);
  assert.equal(backup.delay(), 500);
  backup.read();
  const [to, replica] = owner.read().flatMap((r) => r.packets)[0];
  assert.equal(to, 2);
  backup.send({ op: "receive", from: 1, data: replica });
  const [[target, receipt, urgent]] = backup.read().flatMap((r) => r.packets);
  assert.equal(target, 1);
  assert.ok(urgent);
  owner.send({ op: "receive", from: 2, data: receipt });
  owner.send({ op: "ping" });
  assert.equal(owner.read().at(-1).progress.committed, 1);

  // The next record is incomplete. Never use a half-written backup.
  backup.send({ op: "receive", from: 1, data: Uint8Array.of(replica[0], 2, 1) });
  const [fault] = backup.read();
  assert.equal(fault.op, "error");
  assert.deepEqual(fault.archive.copies, []);
});

test("pause, wake and freeze cannot replay old steps, and the release worker ignores test edits", () => {
  const run = room();
  run.pulse(35);
  run.send({ op: "settings", value: { ...settings, paused: true } });
  run.pulse(630);
  run.send({ op: "settings", value: settings });
  run.pulse(650);
  run.pulse(670);
  run.pulse(1300);
  run.send({ op: "test", change: { health: 0 } });
  run.read();
  const result = run.freeze();
  assert.equal(result.live.w.tick, 3);
  assert.equal(result.live.w.players[0].health, 100);
  assert.equal(result.copies[0].data.w.tick, 3);
  run.send({ op: "skip" });
  run.pulse(1400);
  assert.deepEqual(run.read(), []);
});

function endpoint() {
  let stopped = 0;
  const messages = [],
    faults = [],
    sent = [];
  const thread = {
    postMessage(data, transfer) {
      messages.push(structuredClone(data, { transfer }));
    },
    terminate() {
      stopped++;
    },
  };
  const port = { screen: () => screen, send: (...args) => sent.push(args) };
  const rt = new Coordinator(thread, new Directory(firstArea(1, [1, 2], [2])), 2, port, {
    fault: (reason) => faults.push(reason),
  });
  return { rt, messages, faults, sent, stopped: () => stopped, emit: (data) => thread.onmessage?.({ data }) };
}

test("transferring a large packet cannot detach neighboring WebRTC records", () => {
  const { rt, messages } = endpoint();
  const group = new Uint8Array(1024);
  group[0] = 17;
  group[512] = 23;
  rt.receive(1, group.subarray(0, 512));
  rt.receive(1, group.subarray(512));
  assert.equal(group.byteLength, 1024);
  assert.deepEqual(
    messages.slice(1).map((m) => [m.data.length, m.data[0]]),
    [
      [512, 17],
      [512, 23],
    ],
  );
  const full = group.slice();
  rt.receive(1, full);
  assert.equal(full.byteLength, 0);
  assert.deepEqual(messages.at(-1).data, group);
  rt.close();
});

test("changing assignment fences queued output until the old worker returns its records", async () => {
  const { rt, messages, sent, stopped, emit } = endpoint();
  rt.begin(Date.now() + LEASE_MS, false);
  rt.freeze();
  rt.skip();
  emit({ op: "delivery", packets: [[1, Uint8Array.of(1), true]], received: 0, bytes: 0 });
  assert.deepEqual(sent, []);
  assert.deepEqual(
    messages.map((m) => m.op),
    ["open", "begin", "freeze"],
  );
  emit({ op: "frozen", value: { copies: [{ area: 0, index: 42, data: { w: { tick: 40 } } }] } });
  await rt.frozen;
  assert.deepEqual(rt.statuses, [[0, 42]]);
  rt.copy(0).w.tick++;
  assert.equal(rt.copy(0).w.tick, 40);
  rt.close();
  assert.equal(stopped(), 1);
});

test("a stalled thread cannot accumulate an unlimited queue of game records", () => {
  for (const [size, count] of [
    [9, 2048],
    [MAX_FRAME, 4],
  ]) {
    const { rt, messages, faults, stopped } = endpoint();
    for (let i = 0; i < count; i++) rt.receive(1, new Uint8Array(size));
    assert.deepEqual(faults, []);
    rt.receive(1, Uint8Array.of(1));
    rt.receive(1, Uint8Array.of(2));
    assert.deepEqual(faults, ["worker queue full"]);
    assert.equal(messages.length, count + 1);
    assert.equal(stopped(), 1);
  }
});
