// Browser-side code. Time batches, never individual sub-millisecond calls.
// Allocate initial game objects before the timer. Include the first graph
// copy, all JS/WASM transitions, state mutation and outgoing serialization.
import { Game, idle, checksum, coord, COLS, terrain } from "../../src/game.ts";
import { Runtime } from "../../src/regions/runtime.ts";
import { Directory } from "../../src/regions/layout.ts";
import { driveCommand } from "../workload.ts";
import { crowd } from "../crowd.mjs";
import { attach, counters } from "./adapter.mjs";

function bytes(encoded) {
  const raw = atob(encoded);
  const a = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) a[i] = raw.charCodeAt(i);
  return a;
}
function ensure(ok, text) {
  if (!ok) throw Error(text);
}

export function routing() {
  // Always move to a new open tile, away from the original camp, to
  // exercise both a normal route and a detour around distant walls.
  const path = [];
  for (let i = 0; path.length < 384; i++) {
    const x = 5 + (i % (COLS - 10)),
      y = 7;
    if (!terrain[x + COLS * y]) path.push([{ x: coord(x), y: coord(y) }]);
  }
  return (configure) => {
    const g = new Game();
    configure(g);
    return {
      units: path.length,
      run() {
        for (const p of path) g.paths(p);
      },
      check() {
        ensure(g.distantWalls, "Expected detours");
        return g.distance[42 + 30 * COLS] + g.detour[42 + 30 * COLS];
      },
    };
  };
}

export function simulation() {
  // Same controls and initial horde as test/benchmark.mjs.
  const w = crowd();
  const frames = Array.from({ length: 150 }, (_, i) => ({
    1: { ...idle(), dx: i % 80 < 40 ? 1 : -1 },
    2: { ...idle(), dy: i % 80 < 40 ? -1 : 1 },
  }));
  return (configure) => {
    const g = new Game([], 0, structuredClone(w));
    configure(g);
    return {
      units: frames.length,
      run() {
        for (const frame of frames) {
          for (const p of g.w.players) p.inv = 99;
          g.step(frame);
        }
      },
      check() {
        ensure(g.w.zombies.length === 1000 && g.w.tick === 150, "Incomplete simulation");
        return checksum(g.w);
      },
    };
  };
}

export function owner({ meta, plan, opening, inputs, outputs }) {
  const decode = (rows) => rows.map(([id, text]) => [id, bytes(text)]);
  const frames = inputs.map(decode);
  const replies = outputs.map(decode);
  const commands = frames.map((_, t) => ({ ...driveCommand(t + 1, meta.id, meta.layout), sample: t + 1 }));
  return (configure, verify) => {
    let step = 0,
      sent = 0,
      seen = 0;
    const peer = new Runtime(
      new Directory(plan),
      meta.id,
      {
        screen: () => [550, 360],
        view: () => seen++,
        send(to, data) {
          if (verify) {
            const expected = replies[step][sent];
            if (
              !expected ||
              expected[0] !== to ||
              expected[1].length !== data.length ||
              !data.every((b, i) => b === expected[1][i])
            )
              throw Error(`${meta.players} players, step ${step}, packet ${sent} to ${to} differs`);
          }
          sent++;
        },
      },
      structuredClone(opening),
    );
    configure(peer.sector);
    peer.begin();
    if (verify) ensure(sent === replies[0].length, "Initial reply count");
    return {
      units: frames.length,
      run() {
        for (let i = 0; i < frames.length; i++) {
          step = i + 1;
          sent = 0;
          for (const [from, packet] of frames[i]) peer.receive(from, packet);
          peer.submit(commands[i]);
          peer.tick();
          peer.draw();
          if (verify) ensure(sent === replies[step].length, "Reply count at step " + step);
        }
      },
      check() {
        for (const k of ["steps", "frames", "sentBytes", "receivedBytes"])
          ensure(peer.stats[k] === meta[k], k + " changed");
        ensure(seen === meta.frames, "Missing view");
        const hash = checksum(peer.sector.w);
        ensure(hash === meta.hash, "Different owner state");
        return hash;
      },
    };
  };
}

export function sample(make, mode, module, repeat, verify = false) {
  const audit = verify && mode !== "ts" ? counters() : undefined;
  const cases = Array.from({ length: repeat }, () =>
    make((game) => attach(game, mode, module, audit), verify),
  );
  const start = performance.now();
  for (const entry of cases) entry.run();
  const elapsed = performance.now() - start;
  const result = cases[0].check();
  for (let i = 1; i < cases.length; i++) ensure(cases[i].check() === result, "Unrepeatable run");
  return { ms: elapsed, units: cases[0].units * repeat, result, audit };
}

// The browser and the optional Bun executables use the same timed loop.
// Only the source of the recorded messages and module bytes differs.
export function measure(name, mode, module, warmups, samples, tape) {
  const make = name === "routes" ? routing() : name === "horde" ? simulation() : owner(tape);
  const repeat = name === "horde" ? 10 : 1;
  const { audit, result } = sample(make, mode, module, 1, true);
  const measured = [];
  for (let i = 0; i < warmups + samples; i++) {
    const row = sample(make, mode, module, repeat);
    ensure(result === row.result, "Different replay");
    if (i >= warmups) measured.push(row.ms / row.units);
  }
  return { result, msPerStep: measured, audit };
}

export async function run({ mode, warmups, samples, names }) {
  const data = mode === "ts" ? null : await (await fetch("/core.wasm")).arrayBuffer();
  const start = performance.now();
  const module = data ? await WebAssembly.compile(data) : null;
  const compilationMs = performance.now() - start;
  const results = {};
  for (const name of names) {
    const tape =
      name === "routes" || name === "horde" ? null : await (await fetch("/" + name + ".json")).json();
    results[name] = measure(name, mode, module, warmups, samples, tape);
  }
  return { mode, compilationMs, results };
}
