// Test-only adapter. Replace methods on a *single* fresh Game or Sector.
// No prototype patches, feature flags, dependencies or changes in production.
// We intentionally use the private derived fields here. The parity tests
// catch changes to routing, fields, timing or the order of effects.
import { COLOSSUS, LASHER } from "../../src/infected.ts";
import { modes } from "./stats.mjs";
import {
  COLS,
  ROWS,
  S,
  BUILD_RANGE,
  coord,
  grid,
  living,
  variants,
  wallCell,
} from "../../src/game.ts";

const N = COLS * ROWS;
const radius = Math.ceil(BUILD_RANGE / S);
const status = (p) => (p.health <= 0 ? 0 : p.inv ? 2 : 1);

export function attach(game, mode, module, audit) {
  if (mode === "ts") return;
  if (
    !modes.includes(mode) ||
    game.viewOnly ||
    game.sources ||
    Object.hasOwn(game, "flood") ||
    typeof game.flood !== "function"
  )
    throw Error("Expected a fresh simulation and known mode");
  const due = [];
  let people;
  // The host applies mutations to the live objects. In a split match this
  // includes transfers, reservation of the return tile and remote damage.
  function commit(index, kind, value, bonus) {
    const z = due[index];
    const v = variants[z.kind];
    if (audit) audit.commits++;
    if (kind === 1) game.shift(z, value);
    else if (kind === 2) game.strike(game.barriers[value], z, v.force + bonus);
    else {
      game.bite(people[value], v.bite, z);
      targets[value * 3 + 2] = status(people[value]);
    }
  }

  const core = new WebAssembly.Instance(module, { game: { commit } }).exports;
  if (core.dimensions() !== ((COLS << 16) | (ROWS << 8) | S)) throw Error("Arena dimensions changed");
  const view = (i, type = Uint16Array, n = N) => new type(core.memory.buffer, core.buffer(i), n);
  const graphs = [0, 2].map((i) => ({ tiles: view(i, Uint16Array, 8 * N), end: view(i + 1, Uint32Array) }));
  const seeds = view(4);
  game.distance = view(5);
  game.detour = view(6);
  game.goal = view(7);
  const known = [];
  const flood = game.flood.bind(game);
  game.flood = (players, field, routes, until) => {
    // The Rust kernel has only the two shared player fields. A turret's
    // partial search must not overwrite either of them.
    if (until !== undefined) return flood(players, field, routes, until);
    const avoid = Number(field === game.detour);
    if (known[avoid] !== routes) {
      // Only the initial direct graph is shared across games in JS.
      // Detour graphs are local. Keep their buffers live for incremental
      // changes to the eight neighbors when a barricade goes up or down.
      const graph = graphs[avoid];
      graph.tiles.set(routes.tiles);
      graph.end.set(routes.end);
      if (avoid) {
        routes.tiles = graph.tiles;
        routes.end = graph.end;
      }
      known[avoid] = routes;
      if (audit) audit.graphBytes += graph.tiles.byteLength + graph.end.byteLength;
    }
    if (players.length > N) throw Error("Too many sources");
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      seeds[i] = grid(p.x) + COLS * grid(p.y);
    }
    if (audit) {
      audit.searches++;
      audit.sourceBytes += players.length * 2;
    }
    core.paths(players.length, avoid);
  };
  const ground = mode === "horde" ? view(8, Uint8Array) : undefined;
  ground?.set(game.terrain);
  const openProp = game.openProp.bind(game);
  game.openProp = (p) => {
    openProp(p);
    // Later openings update the same direct graph in place.
    known[0] = undefined;
    ground?.set(game.terrain);
  };
  if (mode === "paths") return;

  const walls = view(9, Uint8Array);
  const crowd = view(10, Int32Array);
  const input = view(11, Uint32Array, 3 * N);
  const targets = view(12, Int32Array, 3 * N);
  crowd.set(game.crowd);
  game.crowd = crowd;
  for (let i = 0; i < N; i++) if (game.barriers[i]) walls[i] = 1;
  const indexWall = game.indexWall.bind(game);
  game.indexWall = (wall, present = true) => {
    indexWall(wall, present);
    walls[wallCell(wall)] = Number(present);
  };

  const horde = game.horde.bind(game);
  game.horde = (orders, players = living(game.w)) => {
    if (orders !== undefined) throw Error("Legacy order replay is outside this benchmark");
    // The batched kernel only knows how to pursue players.
    if (game.turrets.size) return horde(orders, players);
    const { w } = game;
    if (players.length > N || w.zombies.length > N) throw Error("Batch too large");
    for (const wall of w.walls) wall.pressure = 0;
    let count = 0;
    const flush = () => {
      if (!count) return;
      game.paths(players);
      people = players;
      for (let i = 0; i < players.length; i++) {
        const p = players[i];
        targets[i * 3] = p.x;
        targets[i * 3 + 1] = p.y;
        targets[i * 3 + 2] = status(p);
      }
      if (audit) {
        audit.batches++;
        audit.actors += count;
        audit.actorBytes += (players.length + count) * 12;
      }
      core.simulate(count, w.tick, game.distantWalls ? radius : 0, players.length);
      count = 0;
    };
    // Timers stay with game objects. Only pack the zombies actually due
    // this step. Effects on another actor are always applied in input order.
    for (const z of w.zombies) {
      if (z.hp <= 0 || (!players.length && !z.charge)) continue;
      if (z.hit) z.hit--;
      if (--z.delay > 0) continue;
      z.delay = variants[z.kind].stepTicks;
      // The kernel makes single-cell decisions. Commit earlier actions
      // before resolving a special turn so the next batch sees its edits.
      if (z.kind === COLOSSUS || z.kind === LASHER) {
        flush();
        if (z.kind === COLOSSUS) {
          game.stomp(z, players);
          continue;
        }
        if (game.lash(z, players)) continue;
      }
      const i = count * 3;
      input[i] = z.x + z.y * COLS;
      input[i + 1] = z.id;
      input[i + 2] = z.delay;
      due[count++] = z;
    }
    flush();
    for (let i = w.walls.length - 1; i >= 0; i--) {
      const wall = w.walls[i];
      if (!wall.fuse && wall.pressure && (wall.hp -= wall.pressure) <= 0) {
        game.remove(wall);
        game.events.push({ type: "break", x: coord(wall.x), y: coord(wall.y) });
      }
    }
    game.resolveBursts();
  };
}

export const counters = () => ({
  graphBytes: 0,
  searches: 0,
  sourceBytes: 0,
  batches: 0,
  actors: 0,
  actorBytes: 0,
  commits: 0,
});
