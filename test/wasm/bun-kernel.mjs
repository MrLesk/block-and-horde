// Diagnostic for the native Bun build. Use the same binary as the game
// experiment. Keep the two map searches and remove the game tick and
// per-query preparation from the timer.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import wasmFile from "../../game-core/target/wasm32-unknown-unknown/release/horde_bench.wasm" with { type: "file" };
import { COLS, ROWS, grid } from "../../src/game.ts";
import { routing } from "./workloads.mjs";

const { samples, warmups } = JSON.parse(process.argv[2]);
const bytes = readFileSync(wasmFile);
const digest = createHash("sha256").update(bytes).digest("hex");
const module = new WebAssembly.Module(bytes);
const core = new WebAssembly.Instance(module, {
  game: {
    commit() {
      throw Error("Unexpected action");
    },
  },
}).exports;
const view = (index, n = COLS * ROWS) => new Uint16Array(core.memory.buffer, core.buffer(index), n);
const seed = view(4),
  distance = view(5),
  detour = view(6),
  goal = view(7);
const check = (a, b) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) throw Error("Search mismatch at " + i);
};
const sources = [];
const fixture = routing()((game) => {
  const flood = game.flood.bind(game);
  const loaded = new Set();
  game.flood = (targets, field, routes) => {
    flood(targets, field, routes);
    const avoid = Number(field === game.detour);
    if (!loaded.has(avoid)) {
      view(2 * avoid, routes.tiles.length).set(routes.tiles);
      new Uint32Array(core.memory.buffer, core.buffer(2 * avoid + 1), routes.end.length).set(routes.end);
      loaded.add(avoid);
    }
    const p = targets[0];
    seed[0] = grid(p.x) + COLS * grid(p.y);
    if (!avoid) sources.push(seed[0]);
    core.paths(1, avoid);
    check(field, avoid ? detour : distance);
    check(game.goal, goal);
  };
});
fixture.run();
const reference = fixture.check();
if (sources.length !== fixture.units) throw Error("Unexpected cached query");
const inputs = Uint16Array.from(sources);
const paths = core.paths;
const msPerStep = [];
for (let pass = 0; pass < warmups + samples; pass++) {
  const start = performance.now();
  for (let i = 0; i < inputs.length; i++) {
    seed[0] = inputs[i];
    paths(1, 0);
    paths(1, 1);
  }
  const elapsed = performance.now() - start;
  if (distance[42 + 30 * COLS] + detour[42 + 30 * COLS] !== reference) throw Error("Changed final field");
  if (pass >= warmups) msPerStep.push(elapsed / inputs.length);
}
console.log(
  JSON.stringify({
    version: Bun.version,
    revision: Bun.revision,
    digest,
    results: { kernel: { msPerStep, queries: inputs.length, result: reference } },
  }),
);
