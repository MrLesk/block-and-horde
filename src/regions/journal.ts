import { readLetters, writeLetters } from "./events.ts";
import type { World, Effect, Structure } from "../game.ts";
import { Reader, Writer, diff, readRows, type Rows } from "./codec.ts";
import {
  apply,
  changes,
  picture,
  readPicture,
  packStage,
  readStage,
  wall,
  type Pages,
  type Stage,
} from "./scene.ts";
import type { Copy, Data, Letter, Mail, Score } from "./state.ts";

type Batch = ReturnType<Mail["batch"]>;
type Summary = { score: Score; focus: number[]; space: number[] };
export type Location = { id: number; x: number; y: number; generation: number; sample?: number };
export type Commit = {
  index: number;
  stage: Stage;
  pages: Pages;
  mail: Batch;
  summary?: Summary;
  wave: number;
  rest: number;
  locations: Location[];
};

// The standby receives the public changes once, plus private bookkeeping.
// Most entries are unchanged. Only the changing counters and new letters
// need bytes, even with a thousand forwarding entries.
function metadata({ w, m }: Copy) {
  const r: Rows = new Map();
  r.set(0, [
    w.tick,
    w.seed,
    w.wave,
    w.peak,
    w.spawning,
    w.spawned,
    w.countdown,
    w.intermission,
    w.kills,
    w.nextId,
    +w.over,
    w.lastDrop ?? -1,
    m.serial,
    m.coins,
    m.spent,
    m.cap,
    m.opening,
    m.drain,
    m.announced,
    m.blocked,
    m.clearance,
  ]);
  for (const key in m.sent) r.set(+key * 16 + 1, [m.sent[key], m.seen[key] ?? 0, m.sent[key]]);
  for (const key in m.seen) if (!m.sent[key]) r.set(+key * 16 + 1, [0, m.seen[key], 0]);
  for (const e of m.out) {
    const row = r.get(16 * e.to + 1)!;
    row[2] = Math.min(row[2], e.seq - 1);
  }
  for (const key in m.next) r.set(+key * 16 + 2, [m.next[key]]);
  for (const key in m.holds) r.set(+key * 16 + 3, [m.holds[key]]);
  for (const key in m.departed) r.set(+key * 16 + 4, m.departed[key].slice());
  for (const key in m.blasts) r.set(+key * 16 + 5, m.blasts[key].slice());
  for (const key in m.locks) r.set(+key * 16 + 6, [m.locks[key]]);
  for (const key in m.edges) {
    const b = m.edges[key];
    r.set(+key * 16 + 7, [+b.vertical, b.kind, b.hp, b.pressure, b.who, b.fuse]);
  }
  const b = m.ledger;
  if (b) {
    r.set(16, [b.base, b.goal, b.credited, b.planks, b.nextId, b.ordinal, b.revision, b.check]);
    for (const a of b.waiting) r.set(a * 16 + 13, [1]);
    for (let i = 0; i < b.counts.length; i++) {
      const c = b.counts[i];
      r.set(i * 16 + 8, [c.kills, c.spent, c.down, c.users, c.focus, c.busy, c.space]);
    }
    for (const [i, cell] of b.supplies.entries()) r.set(i * 16 + 12, [cell]);
    for (const a of b.ready) r.set(a * 16 + 9, [1]);
  }
  for (let i = 0; i < m.ids.length; i++) r.set(i * 16 + 10, m.ids[i].slice());
  for (const key in m.jobs) {
    const j = m.jobs[key],
      p = j.project;
    r.set(+key * 16 + 11, [
      p.x,
      p.y,
      p.who,
      +p.vertical,
      p.kind,
      +j.repair,
      j.cost,
      j.reserved,
      +j.rejected,
      +j.retry,
      j.waiting.length,
      ...j.waiting,
      ...j.donors,
    ]);
  }
  return r;
}

function restore(rows: Rows, pages: Pages, pending: Letter[]): Copy {
  const head = rows.get(0);
  if (!head || head.length !== 21) throw Error("Missing replica header");
  const [
    tick,
    seed,
    wave,
    peak,
    spawning,
    spawned,
    countdown,
    intermission,
    kills,
    nextId,
    over,
    lastDrop,
    serial,
    coins,
    spent,
    cap,
    opening,
    drain,
    announced,
    blocked,
    clearance,
  ] = head;
  // Use the same representation as mail on the wire, including omission
  // of optional fields on rejected crossings. This runs only on restore.
  const out: Letter[] = pending.length ? JSON.parse(JSON.stringify(pending)) : [];
  const m: Data = {
    seen: {},
    sent: {},
    out,
    next: {},
    generations: {},
    samples: {},
    holds: {},
    departed: {},
    blasts: {},
    serial,
    jobs: {},
    locks: {},
    edges: {},
    coins,
    spent,
    ids: [],
    cap,
    opening,
    drain,
    announced,
    blocked,
    clearance,
  };
  const b = rows.get(16);
  if (b)
    m.ledger = {
      base: b[0],
      goal: b[1],
      credited: b[2],
      planks: b[3],
      nextId: b[4],
      ordinal: b[5],
      revision: b[6],
      counts: [],
      ready: [],
      supplies: [],
      check: b[7],
      waiting: [],
    };
  for (const [key, a] of rows) {
    const k = Math.floor(key / 16);
    switch (key % 16) {
      case 1:
        if (a[0]) m.sent[k] = a[0];
        if (a[1]) m.seen[k] = a[1];
        break;
      case 2:
        m.next[k] = a[0];
        break;
      case 3:
        m.holds[k] = a[0];
        break;
      case 4:
        m.departed[k] = [a[0], a[1]];
        break;
      case 5:
        m.blasts[k] = a.slice();
        break;
      case 6:
        m.locks[k] = a[0];
        break;
      case 7:
        m.edges[k] = wall(k, a);
        break;
      case 8:
        m.ledger!.counts[k] = {
          kills: a[0],
          spent: a[1],
          down: a[2],
          users: a[3],
          focus: a[4],
          busy: a[5],
          space: a[6],
        };
        break;
      case 9:
        m.ledger!.ready.push(k);
        break;
      case 10:
        m.ids[k] = [a[0], a[1], a[2], a[3]];
        break;
      case 13:
        m.ledger!.waiting.push(k);
        break;
      case 12:
        m.ledger!.supplies[k] = a[0];
        break;
      case 11:
        m.jobs[k] = {
          key: k,
          project: { x: a[0], y: a[1], who: a[2], vertical: !!a[3], kind: a[4] as Structure },
          repair: !!a[5],
          cost: a[6],
          reserved: a[7],
          rejected: !!a[8],
          retry: !!a[9],
          waiting: a.slice(11, 11 + a[10]),
          donors: a.slice(11 + a[10]),
        };
        break;
    }
  }
  const w: World = {
    tick,
    seed,
    wave,
    peak,
    spawning,
    spawned,
    countdown,
    intermission,
    kills,
    nextId,
    over: !!over,
    wood: coins,
    ...(lastDrop >= 0 ? { lastDrop } : {}),
    ...readPicture(pages, tick, m),
  };
  return { w, m };
}

export const WINDOW = 12;

// Pipeline replication independently for each area. There is no global
// per-frame vote. A frozen peer must rejoin under a newer room epoch.
export class Journal {
  private pages: Pages = new Map();
  private rows: Rows = new Map();
  private pending: Commit[] = [];
  private out: Letter[] = [];
  private index = 0;
  private owned = new Map<number, number>();
  committed = 0;
  get backlog() {
    return this.pending.length;
  }
  get latest() {
    return this.index;
  }
  record(copy: Copy, mail: Batch, events: Effect[], summary?: Summary, replicate = true) {
    if (this.pending.length >= WINDOW) throw Error("Replica window full");
    const pages = picture(copy.w, copy.m);
    const stage = { tick: copy.w.tick, patches: changes(pages, this.pages), events };
    const rows = metadata(copy);
    const b = new Writer();
    this.index++;
    if (replicate) {
      const privateBytes = new Writer();
      diff(privateBytes, rows, this.rows);
      b.uint(this.index).bytes(privateBytes.done());
      // The first record also contains outgoing messages restored from
      // the previous term, even if they had already been sent once.
      writeLetters(b, this.index === 1 ? copy.m.out : mail.out);
      packStage(b, { ...stage, events: [] });
    }
    this.pages = pages;
    this.rows = rows;
    this.out = copy.m.out.slice();
    const locations: Location[] = [];
    const owned = new Map<number, number>();
    for (const p of copy.w.players) {
      const generation = copy.m.generations[p.id] ?? 0;
      owned.set(p.id, generation);
      if (this.owned.get(p.id) !== generation)
        locations.push({ id: p.id, x: p.x, y: p.y, generation, sample: copy.m.samples[p.id] });
    }
    this.owned = owned;
    this.pending.push({
      index: this.index,
      mail,
      stage,
      pages,
      summary,
      wave: copy.w.wave,
      rest: copy.w.intermission,
      locations,
    });
    return b.done();
  }
  confirm(index: number) {
    if (!Number.isSafeInteger(index) || index < 1 || index > this.index)
      throw Error("Invalid replica acknowledgement");
    if (index <= this.committed) return [];
    const n = index - this.committed;
    this.committed = index;
    return this.pending.splice(0, n);
  }
  snapshot() {
    return restore(this.rows, this.pages, this.out);
  }
}

export class Standby {
  private pages: Pages = new Map();
  private rows: Rows = new Map();
  private out: Letter[] = [];
  index = 0;
  private broken = false;
  // A camera may reuse a page change the same link already delivered as
  // a backup. Keep encoded deltas, never the latest mutable page state.
  // The writer must publish before it can advance beyond WINDOW.
  private recent: Stage[] = [];
  hydrate(index: number, view: Stage) {
    if (!this.available || !index || index > this.index || index <= this.index - WINDOW)
      throw Error("Reference outside replica window");
    const stage = this.recent[index % WINDOW];
    if (stage.tick !== view.tick) throw Error("Reference tick mismatch");
    for (const p of view.patches) {
      if (p.full || p.data.length) continue;
      const saved = stage.patches.find((row) => row.page === p.page);
      if (!saved) throw Error("Missing replica page");
      p.data = saved.data;
    }
  }
  append(bytes: Uint8Array) {
    if (this.broken) throw Error("Replica must resync");
    const r = new Reader(bytes),
      index = r.uint();
    if (index <= this.index) return this.index;
    if (index !== this.index + 1) throw Error("Replica gap");
    // On any decoding failure this object cannot acknowledge or recover.
    this.broken = true;
    readRows(r.bytes(), this.rows);
    const sent = readLetters(r);
    if (sent.length) this.out.push(...sent);
    if (this.out.length) this.out = this.out.filter((e) => e.seq > this.rows.get(16 * e.to + 1)![2]);
    const stage = readStage(r);
    r.end();
    if (stage.tick !== this.rows.get(0)?.[0]) throw Error("Replica tick mismatch");
    apply(this.pages, stage.patches);
    this.recent[index % WINDOW] = stage;
    this.broken = false;
    return (this.index = index);
  }
  get available() {
    return this.index > 0 && !this.broken;
  }
  snapshot() {
    if (!this.available) throw Error("No usable replica");
    return restore(this.rows, this.pages, this.out);
  }
}
