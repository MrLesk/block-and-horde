// Fixed strategies that play from the first wave using ordinary Game commands.
// No free ammo, health, time skips, injected kills or pre-built fortresses.
import assert from "node:assert/strict";
import { aimX, aimY, charge } from "../src/charge.ts";
import { center, LASHER } from "../src/infected.ts";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import {
  Game,
  HZ,
  CX,
  CY,
  S,
  coord,
  idle,
  cleared,
  equipment,
  defenseSlots,
  variants,
  PISTOL,
  UZI,
  SHOTGUN,
  BAZOOKA,
  MINIGUN,
  BARRICADE,
  FORTIFIED,
  SPIKES,
  BLAST_WALL,
} from "../src/game.ts";

const profiles = ["pistol", "fort", "uzi", "kit", "camp", "manual", "move", "loot", "manual-loot"];
const ring = [-1, 0, 1].flatMap((i) => [
  [i, -2],
  [i, 2],
  [-2, i],
  [2, i],
]);
const camp = [...ring, [3, 0, SPIKES], [-3, 0, SPIKES], [0, -4, BLAST_WALL], [0, 5, BLAST_WALL]];
// Start a second row when Lashers appear. Salvaging and rebuilding
// three blocks across each side takes several waves before the first giant.
const fortifiedCamp = [
  ...[2, -2, 3, -3].flatMap((d) =>
    [0, -1, 1].flatMap((k) => [
      [d, k, FORTIFIED],
      [k, d, FORTIFIED],
    ]),
  ),
  ...camp,
];

// Use 12 barricades for a closed ring. Repair damaged blocks
// before adding spikes and blast walls outside the camp.
function build(g, p) {
  const wall = g.w.wave > 1 && p.fortified > 0 ? FORTIFIED : BARRICADE;
  const layout = g.w.wave >= variants[LASHER].wave ? fortifiedCamp : camp;
  for (const [x, y, kind] of layout) {
    const c = { ...idle(), slot: kind ?? wall, action: 1, ax: coord(CX + x) - p.x, ay: coord(CY + y) - p.y };
    const plan = g.plan(p, c);
    // A build on occupied ground only repairs. Salvage first if a fortified wall is available.
    if (kind === FORTIFIED && plan.existing && plan.existing.kind !== kind && p.fortified > 0) {
      const salvage = { ...c, action: 2 };
      if (!g.plan(p, salvage).error) return salvage;
    }
    if (!plan.error && (!plan.existing || plan.existing.hp < equipment[plan.existing.kind].hp * 0.75))
      return c;
  }
}

// Re-aim five times per second. The manual profiles have a small, repeatable
// aiming error and never use the Space key. Moving players also change direction.
function fight(g, p, profile, tick) {
  const manual = profile === "manual" || profile === "move" || profile === "manual-loot";
  let nearest = Infinity,
    x = 0,
    y = 0,
    close = 0;
  for (const z of g.w.zombies) {
    const dx = center(z, "x") - p.x,
      dy = center(z, "y") - p.y;
    const d2 = dx * dx + dy * dy;
    if (d2 <= (8 * S) ** 2) close++;
    if (d2 >= nearest || d2 > (16 * S) ** 2) continue;
    const d = Math.sqrt(d2) || 1;
    if (g.ray(p.x, p.y, dx / d, dy / d, d) < d) continue;
    nearest = d2;
    x = dx;
    y = dy;
  }
  const done = cleared(g.w);
  const c = { ...idle(), fire: manual ? (nearest === Infinity ? 0 : 1) : 2, slot: PISTOL };
  if (done >= equipment[BAZOOKA].after && p.rockets && close >= 12) c.slot = BAZOOKA;
  else if (done >= equipment[MINIGUN].after && p.belt && close >= 6) c.slot = MINIGUN;
  else if (done >= equipment[SHOTGUN].after && p.shells && close >= 4) c.slot = SHOTGUN;
  else if (p.ammo && close >= 2) c.slot = UZI;
  if (close >= 10 && p.grenades && !g.w.grenades.length && !g.w.rockets.length && c.slot !== BAZOOKA)
    c.action = 3;
  const error = manual ? (((g.w.tick * 17 + p.id * 37) % 101) - 50) / 1000 : 0;
  c.ax = Math.round(x - y * error);
  c.ay = Math.round(y + x * error);
  if (profile === "move") {
    const direction = (Math.floor(tick / 12) + p.id) % 4;
    c.dx = [1, 0, -1, 0][direction];
    c.dy = [0, 1, 0, -1][direction];
  }
  // Use the kit team's usual aim and gear. One player leaves the starting
  // walls for the closest crate, then tries to get back into cover.
  if ((profile === "loot" || profile === "manual-loot") && p.id === 1) {
    let tx = coord(CX),
      ty = coord(CY),
      best = (16 * S) ** 2;
    if (!p.rapid || p.rapid <= HZ || p.health <= 50)
      for (const b of g.w.crates ?? []) {
        const distance = (b.x - p.x) ** 2 + (b.y - p.y) ** 2;
        if (distance < best && distance < ((b.end - g.w.tick) * 3) ** 2) {
          best = distance;
          tx = b.x;
          ty = b.y;
        }
      }
    c.dx = Math.abs(tx - p.x) > 7 ? Math.sign(tx - p.x) : 0;
    c.dy = Math.abs(ty - p.y) > 7 ? Math.sign(ty - p.y) : 0;
    // Step sideways out of the warning ring before resuming the supply run.
    for (const z of g.w.zombies) {
      if (!z.charge || !("target" in z.charge)) continue;
      const x = aimX(z.charge.target),
        y = aimY(z.charge.target);
      if (Math.hypot(x - p.x, y - p.y) > 2 * charge.radius) continue;
      const vertical = center(z, "x") === x;
      const delta = vertical ? p.x - x : p.y - y;
      const dodge = Math.abs(delta) <= charge.radius ? Math.sign(delta) || 1 : 0;
      c.dx = vertical ? dodge : 0;
      c.dy = vertical ? 0 : dodge;
      break;
    }
  }
  return c;
}

export function play(profile, players, seed, limit = 18, seconds = 180) {
  assert.ok(profiles.includes(profile), "Unknown profile: " + profile);
  const g = new Game(
      Array.from({ length: players }, (_, i) => i + 1),
      seed,
    ),
    w = g.w;
  assert.equal(w.players.length, players);
  const waves = [];
  const frame = {};
  const builder = profile === "camp" || profile === "fort";
  const single = profile === "pistol" || profile === "fort" || profile === "uzi";
  g.step({});
  while (!w.over && w.wave <= limit) {
    const start = w.tick;
    const row = {
      wave: w.wave,
      total: w.zombies.length + w.spawning,
      kills: 0,
      hits: 0,
      downs: 0,
      revives: 0,
      breaches: 0,
      drops: 0,
      pickups: 0,
      peak: 0,
      shots: {},
    };
    while (!w.over && w.wave === row.wave && w.tick - start < seconds * HZ) {
      const tick = w.tick - start;
      for (const p of w.players) {
        if (single) {
          // Keep the Uzi-only benchmark comparable when more guns unlock.
          const command = (frame[p.id] = { ...idle(), fire: 2 });
          command.slot = profile === "uzi" && p.ammo ? UZI : PISTOL;
        } else if (tick % 6 === 0) frame[p.id] = fight(g, p, profile, tick);
        else frame[p.id].action = 0;
      }
      // Place one block at a time during the approach, using the same
      // controls and inventory that a player has while the wave is live.
      if (builder && tick < 10 * HZ && tick % 12 === 0) {
        const c = build(g, w.players[0]);
        if (c) frame[1] = c;
      }
      row.peak = Math.max(row.peak, w.zombies.length);
      g.step(frame);
      if (w.lastDrop === w.tick) row.drops++;
      for (const e of g.events) {
        if (e.type === "down") row.downs++;
        if (e.type === "ouch" || e.type === "down") row.hits++;
        if (e.type === "revive") row.revives++;
        if (e.type === "break") row.breaches++;
        if (e.type === "pickup") row.pickups++;
        if (e.type === "kill") row.kills++;
        if ((e.type === "fire" && !e.pellet) || e.type === "toss") {
          const name = e.type === "toss" ? "Grenade" : equipment[e.gun].name;
          row.shots[name] = (row.shots[name] ?? 0) + 1;
        }
      }
    }
    const complete = w.wave > row.wave;
    assert.equal(row.kills + (complete ? 0 : w.zombies.length + w.spawning), row.total);
    row.seconds = +((w.tick - start) / HZ).toFixed(1);
    for (const kind of defenseSlots) {
      const { stock } = equipment[kind];
      row[stock] = w.players.reduce((sum, p) => sum + p[stock], 0);
    }
    row.hp = w.players.map((p) => p.health);
    row.end = w.over ? "lost" : complete ? "cleared" : "timeout";
    waves.push(row);
    if (row.end !== "cleared") break;
  }
  return waves;
}

const mean = (values) => +(values.reduce((sum, n) => sum + n, 0) / values.length).toFixed(1);
function summary(players, profile, runs) {
  const sum = (key) => runs.flat().reduce((s, w) => s + w[key], 0);
  return {
    players,
    profile,
    clears: mean(runs.map((rows) => rows.filter((w) => w.end === "cleared").length)),
    firstHit: runs.map((rows) => rows.find((w) => w.hits)?.wave ?? null),
    lastSeconds: mean(runs.map((rows) => rows.at(-1).seconds)),
    downs: sum("downs"),
    revives: sum("revives"),
    drops: sum("drops"),
    pickups: sum("pickups"),
    timeouts: runs.filter((rows) => rows.at(-1).end === "timeout").length,
  };
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      players: { type: "string", default: "1,2,4" },
      profiles: { type: "string", default: profiles.join(",") },
      seeds: { type: "string", default: "1,42,12345" },
      waves: { type: "string", default: "18" },
      seconds: { type: "string", default: "180" },
      against: { type: "string" },
      out: { type: "string" },
      details: { type: "string" },
    },
  });
  function integer(v, max, min = 1) {
    const n = Number(v);
    assert.ok(v.trim() && Number.isInteger(n) && n >= min && n <= max, "Invalid benchmark parameter: " + v);
    return n;
  }
  const config = {
    players: values.players.split(",").map((s) => integer(s, 1100)),
    profiles: values.profiles.split(","),
    seeds: values.seeds.split(",").map((s) => integer(s, 0xffffffff, 0)),
    waves: integer(values.waves, 1000),
    seconds: integer(values.seconds, 3600),
  };
  const hash = async (url) =>
    createHash("sha256")
      .update(await readFile(url))
      .digest("hex")
      .slice(0, 16);
  const driver = await hash(new URL(import.meta.url));
  const game = await hash(new URL("../src/game.ts", import.meta.url));
  const prior = values.against && JSON.parse(await readFile(values.against, "utf8"));
  if (prior) {
    assert.equal(prior.driver, driver, "Different bot logic");
    assert.deepEqual(prior.config, config, "Different runs");
  }
  const rows = [],
    details = [];
  for (const players of config.players)
    for (const profile of config.profiles) {
      const runs = config.seeds.map((seed) => play(profile, players, seed, config.waves, config.seconds));
      rows.push(summary(players, profile, runs));
      if (values.details) details.push({ players, profile, runs });
    }
  console.log(
    "Mean waves cleared and final wave seconds, first hit per seed, total downs, revives, pickups and timeouts.",
  );
  console.table(
    rows.map((row, i) => {
      const old = prior?.rows[i];
      if (prior) assert.ok(old?.players === row.players && old.profile === row.profile, "Missing comparison");
      const show = (key) => (old ? old[key] + " → " + row[key] : row[key]);
      return {
        players: row.players,
        profile: row.profile,
        clears: show("clears"),
        firstHit: row.firstHit.map((v) => v ?? "–").join(", "),
        finalSec: show("lastSeconds"),
        downs: show("downs"),
        revives: show("revives"),
        pickups: show("pickups"),
        timeouts: show("timeouts"),
      };
    }),
  );
  async function save(file, data) {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify({ driver, game, config, ...data }, null, 2) + "\n");
  }
  if (values.out) await save(values.out, { rows });
  if (values.details) await save(values.details, { details });
}
