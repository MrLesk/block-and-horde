import { COLOSSUS, canFitGiant, wideCells } from "../infected.ts";
import { Game, COLS, type World } from "../game.ts";
import { Directory } from "./layout.ts";
import { Sector } from "./sector.ts";
import { rowCount, score, type Copy, type Letter } from "./state.ts";

// Run only when changing the layout or returning to the small-room game.
// No in-flight transfer can be discarded. The sender retains a letter until
// the recipient has saved both its effect and its sequence on a second peer.
export function settleCopies(d: Directory, parts: Copy[]) {
  if (parts.length !== d.layout.regions.length || !parts[0]?.m.ledger) throw Error("Incomplete recovery");
  const sectors = parts.map((p, i) => new Sector(i, d, p));
  for (let n = 0; n < parts.length * 8 + 32; n++) {
    const inbox: Letter[][] = parts.map(() => []);
    for (const s of sectors)
      for (const e of s.mail.batch().out) {
        if (e.from !== s.area || !inbox[e.to]) throw Error("Bad retained message");
        inbox[e.to].push(e);
      }
    const space = sectors.map((s) => rowCount(s.w, s.m).space);
    for (const s of sectors) {
      s.receive(inbox[s.area], { players: [], zombies: [], crates: [], focus: [], space });
      s.settle();
    }
    if (!inbox.some((row) => row.length)) {
      for (const s of sectors) {
        const { m } = s;
        for (const [to, seq] of Object.entries(m.sent))
          if ((parts[+to].m.seen[s.area] ?? 0) !== seq) throw Error("Missing transfer");
        if (s.mail.delayed) throw Error("Unresolved wave transition");
        m.out = [];
      }
      return sectors;
    }
  }
  throw Error("Unresolved transfers");
}

export function fold(d: Directory, parts: Copy[], roster: number[]): World {
  const sectors = settleCopies(d, parts);
  const first = sectors[0],
    b = first.m.ledger!;
  for (const s of sectors) first.waves.counted(s.area, rowCount(s.w, s.m));
  const totals = score(first.w, first.m, roster.length);
  const tick = Math.max(...sectors.map((s) => s.w.tick));
  const w: World = {
    ...first.w,
    tick,
    kills: totals.kills,
    nextId: b.nextId,
    spawning: 0,
    spawned: 0,
    players: [],
    zombies: [],
    walls: [],
    crates: [],
    grenades: [],
    rockets: [],
  };
  const cells = new Set<number>(),
    zombies = new Set<number>(),
    players = new Set<number>();
  let last = -Infinity;
  for (const s of sectors) {
    const src = s.w,
      delta = tick - src.tick;
    if (src.wave !== w.wave || !!src.intermission !== !!w.intermission)
      throw Error("Missing wave transition");
    if (src.lastDrop !== undefined && src.lastDrop + delta > last) {
      last = src.lastDrop + delta;
      w.lastTier = src.lastTier;
    }
    if (src.combo && (!w.combo || w.combo.start < src.combo.start + delta))
      w.combo = { ...src.combo, start: src.combo.start + delta };
    for (const p of src.players) {
      if (players.has(p.id)) throw Error("Two copies of a player");
      players.add(p.id);
      if (roster.includes(p.id)) w.players.push({ ...p });
    }
    for (const z of src.zombies) {
      const cell = z.x + COLS * z.y;
      if (
        zombies.has(z.id) ||
        (z.kind === COLOSSUS ? !canFitGiant(cell, (c) => !cells.has(c)) : cells.has(cell))
      )
        throw Error("Duplicate zombie");
      for (const offset of z.kind === COLOSSUS ? wideCells : [0]) cells.add(cell + offset);
      zombies.add(z.id);
      w.zombies.push({ ...z, moved: z.moved + delta });
    }
    if (src.propDamage) w.propDamage = { ...w.propDamage, ...src.propDamage };
    for (const b of src.walls) w.walls.push({ ...b, fuse: b.fuse ? b.fuse + delta : 0, pressure: 0 });
    for (const c of src.crates) w.crates.push({ ...c, end: c.end + delta });
    for (const g of src.grenades) w.grenades.push({ ...g, end: g.end + delta });
    for (const r of src.rockets) w.rockets.push({ ...r, start: r.start + delta, end: r.end + delta });
    w.spawning += src.spawning;
  }
  w.spawned = b.ordinal - w.spawning;
  // A faster area can spend ticket 64 before another spends ticket 0.
  // Keep the holes, or a recovery could skip a Colossus or spawn it twice.
  const ranges = parts.flatMap((part) => part.m.ids).sort((a, b) => a[1] - b[1]);
  const pending: [number, number][] = [];
  for (const [, first, count] of ranges) {
    const prev = pending.at(-1);
    if (prev && prev[0] + prev[1] === first) prev[1] += count;
    else pending.push([first, count]);
  }
  // The unbroken tail already follows from the count of spawns consumed.
  const tail = pending.at(-1);
  if (tail && tail[0] + tail[1] === b.ordinal) pending.pop();
  if (pending.length) w.pendingSpawns = pending;
  if (w.spawning + w.zombies.length !== totals.left) throw Error("Incomplete wave budget");
  if (Number.isFinite(last)) w.lastDrop = last;
  w.crates.sort((a, b) => a.end - b.end || a.y - b.y || a.x - b.x);
  w.walls.sort((a, b) => a.y - b.y || a.x - b.x);
  w.grenades.sort((a, b) => a.end - b.end || a.who - b.who);
  w.rockets.sort((a, b) => a.start - b.start || a.who - b.who);
  w.players.sort((a, b) => a.id - b.id);
  w.zombies.sort((a, b) => a.id - b.id);
  const game = new Game([], 0, w);
  for (const id of roster)
    if (!players.has(id) && !w.over && !game.addPlayer(id)) throw Error("No room on map");
  if (!w.players.some((p) => p.health)) w.over = true;
  return w;
}
