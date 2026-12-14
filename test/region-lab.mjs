import { Game, ACTIVE_LIMIT } from "../src/game.ts";
import { mix } from "../src/areas.ts";
import {
  Directory,
  assign,
  firstArea,
  targetRegions,
  requiredSaves,
  requiredReports,
} from "../src/regions/layout.ts";
import { splitWorld } from "../src/regions/state.ts";
import { Runtime, traffic } from "../src/regions/runtime.ts";
import { fold } from "../src/regions/recovery.ts";
import { driveCommand, startingWorld } from "./workload.ts";
import assert from "node:assert/strict";
export class Lab {
  now = 0;
  sent = 0;
  received = 0;
  frames = new Map();
  views = new Map();
  queues = new Map();
  clients = new Map();
  tx = new Map();
  drop = new Set();
  cut = new Set();
  constructor(n = 10, mode = "split", options = {}) {
    const {
      seed = 435,
      live = true,
      rtt = 2,
      jitter = 0,
      wave = 1,
      screen = [550, 360],
      regions = targetRegions(n),
      edit,
    } = options;
    // Optional inclusive elapsed time per peer and virtual step. Include
    // callbacks that delivered input or committed a replica in this step.
    this.elapsed = options.profile ? new Float64Array(n + 1) : undefined;
    const w = startingWorld(n, seed, mode);
    if (live) {
      const game = new Game([], 0, w);
      w.wave = wave;
      game.startWave();
    }
    edit?.(w);
    this.initial = w;
    this.mode = mode;
    this.rtt = rtt;
    this.jitter = jitter;
    const ids = w.players.map((p) => p.id);
    const plan =
      regions === 1
        ? firstArea(1, ids, ids.slice(1))
        : assign(
            w,
            seed,
            w.players.slice(1).map((p) => p.id),
            regions,
          );
    const parts = splitWorld(w, new Directory(plan));
    this.layout = plan;
    for (const [id] of plan.seats) {
      this.tx.set(id, new Map());
      const a = plan.workers.indexOf(id);
      const peer = new Runtime(
        new Directory(plan),
        id,
        {
          send: (to, data) => {
            assert.ok(to !== id);
            const via = this.tx.get(id);
            const time =
              this.now +
              Math.max(
                1,
                Math.floor(rtt / 2) + (jitter ? (mix(seed + this.sent) % (jitter * 2 + 1)) - jitter : 0),
              );
            const after = Math.max(time, via.get(to) ?? 0);
            via.set(to, after);
            this.sent++;
            if (this.drop.has(id) || this.drop.has(to) || this.cut.has(id) || this.cut.has(to)) return;
            if (!this.queues.has(after)) this.queues.set(after, []);
            this.queues.get(after).push({ from: id, to, data });
          },
          screen: () => screen,
          view: (v) => {
            this.frames.set(id, (this.frames.get(id) ?? 0) + 1);
            this.views.set(id, v);
            assert.ok(
              v.w.players.some((p) => p.id === id),
              "own player missing",
            );
            assert.equal(new Set(v.w.players.map((p) => p.id)).size, v.w.players.length);
            assert.equal(new Set(v.w.zombies.map((z) => z.id)).size, v.w.zombies.length);
          },
        },
        parts[a],
      );
      this.clients.set(id, peer);
    }
    for (const p of w.players) this.clients.get(p.id).begin();
  }
  deliver() {
    this.now++;
    this.elapsed?.fill(0);
    for (const { from, to, data } of this.queues.get(this.now) ?? []) {
      if (this.drop.has(to) || this.cut.has(to) || this.cut.has(from)) continue;
      const start = this.elapsed ? performance.now() : 0;
      try {
        this.clients.get(to).receive(from, data);
        this.received++;
      } catch (e) {
        throw Error("at step " + this.now + " from " + from + " to " + to + " via " + traffic[data[0]], {
          cause: e,
        });
      }
      if (this.elapsed) this.elapsed[to] += performance.now() - start;
    }
    this.queues.delete(this.now);
  }
  play(cmd = (id, t) => driveCommand(t, id, this.mode), draw = true) {
    this.deliver();
    for (const [id, c] of this.clients)
      if (!this.drop.has(id)) {
        const sample = cmd?.(id, this.now);
        const start = this.elapsed ? performance.now() : 0;
        if (sample) c.submit({ ...sample, sample: this.now & 65535 });
        c.tick();
        if (draw) c.draw();
        if (this.elapsed) this.elapsed[id] += performance.now() - start;
      }
  }
  get owners() {
    return this.layout.workers.slice(0, this.layout.regions.length).map((id) => this.clients.get(id));
  }
  // Inspect the live cut of a simulated network without draining it.
  // Count an in-flight actor or quota at the sender only until the
  // receiving area's watermark includes that message.
  audit() {
    const owners = this.owners,
      ledger = owners[0].sector.m.ledger;
    const people = new Set(),
      mobs = new Set();
    let kills = ledger.base,
      left = 0,
      free = 0;
    function player(id) {
      assert.ok(!people.has(id), "Duplicated player " + id);
      people.add(id);
    }
    function mob(id) {
      assert.ok(!mobs.has(id), "Duplicated zombie " + id);
      mobs.add(id);
    }
    for (const peer of owners) {
      const { w, m } = peer.sector;
      assert.equal(
        m.ids.reduce((n, t) => n + t[2], 0),
        w.spawning,
      );
      assert.ok(m.cap >= 0);
      free += m.cap;
      kills += w.kills;
      left += w.spawning;
      for (const p of w.players) player(p.id);
      for (const z of w.zombies) mob(z.id);
      for (const e of m.out) {
        const { op, from, to, seq } = e;
        if (seq <= (owners[to].sector.m.seen[from] ?? 0)) continue;
        if (op.k === "arrive") player(op.p.id);
        else if (op.k === "zombie") mob(op.z.id);
        else if (op.k === "rehome") {
          left += op.count;
          free += op.slots;
        } else if (op.k === "budget") left += op.count;
      }
    }
    assert.equal(people.size, this.clients.size);
    assert.equal(kills + left + mobs.size, ledger.goal, "Unbalanced wave at step " + this.now);
    // Every region receives its share of the new cap separately.
    if (owners.every((o) => o.sector.w.wave === owners[0].sector.w.wave))
      assert.equal(free + mobs.size, ACTIVE_LIMIT, "Unbalanced active limit at step " + this.now);
    return { kills, left, living: mobs.size };
  }
  verifyBackups() {
    for (const owner of this.owners) {
      const area = owner.worker;
      assert.ok(owner.stats.steps > 0 && owner.stats.commits > 0, "Area did not publish " + area);
      const recorded = [];
      for (const to of owner.d.backups(area)) {
        const peer = this.clients.get(this.layout.workers[to]);
        const copy = peer.copies.get(area);
        assert.ok(copy?.available && peer.stats.replicated > 0, "Missing backup " + to + " for area " + area);
        assert.ok(copy.index <= owner.journal.latest, "Backup ahead of writer");
        recorded.push(copy.index);
      }
      assert.ok(
        recorded.filter((i) => i >= owner.stats.commits).length >= requiredSaves(recorded.length),
        "Published beyond saved progress " + area,
      );
    }
  }
  recover(missing = new Set()) {
    const choices = this.layout.regions.map(() => []);
    for (const [id, c] of this.clients)
      if (!missing.has(id)) for (const [a, i] of c.statuses) choices[a].push({ id, i });
    const map = new Directory(this.layout);
    const parts = choices.map((list, area) => {
      if (!list.some((record) => record.id === this.layout.workers[area])) {
        const need = requiredReports(map.backups(area).length);
        assert.ok(list.length >= need, "Missing evidence for area " + area);
      }
      const best = list.sort((a, b) => b.i - a.i)[0];
      assert.ok(best, "Missing backup for area " + area);
      return this.clients.get(best.id).copy(area);
    });
    const all = [...map.seats.keys()];
    for (const id of missing) map.seats.delete(id);
    return fold(
      map,
      parts,
      all.filter((id) => !missing.has(id)),
    );
  }
  report() {
    const owners = this.owners,
      roster = [...this.clients.values()],
      players = roster.filter((c) => c.worker < 0);
    const avg = (peers, map) => Math.round(peers.reduce((a, c) => a + map(c), 0) / peers.length);
    const kbps = (n) => Math.round((n * 30) / this.now / 10) / 100;
    return {
      ticks: this.now,
      areas: owners.length,
      players: roster.length,
      sent: this.sent,
      steps: owners.map((c) => c.stats.steps),
      window: Math.max(...owners.map((c) => c.stats.peakWindow)),
      stalls: owners.reduce((a, c) => a + c.stats.stalls, 0),
      airborne: owners.reduce((a, c) => a + c.journal.backlog, 0),
      cross: owners.reduce((a, c) => a + c.sector.stats.departures, 0),
      shots: owners.reduce((a, c) => a + c.sector.stats.shots, 0),
      playersDrawn: avg(players, (p) => this.views.get(p.id)?.w.players.length ?? 0),
      mobsDrawn: avg(players, (p) => this.views.get(p.id)?.w.zombies.length ?? 0),
      clientUp: kbps(avg(players, (p) => p.stats.sentBytes)),
      clientDown: kbps(avg(players, (p) => p.stats.receivedBytes)),
      workerUp: kbps(avg(owners, (p) => p.stats.sentBytes)),
      workerDown: kbps(avg(owners, (p) => p.stats.receivedBytes)),
      meanUp: kbps(avg(roster, (p) => p.stats.sentBytes)),
      meanFrames: avg(players, (p) => this.frames.get(p.id) ?? 0),
      workerOutByType: Object.fromEntries(
        traffic.slice(1).map((name, i) => [name, kbps(avg(owners, (c) => c.stats.traffic[i + 1]))]),
      ),
    };
  }
}
