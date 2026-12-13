import type { Path } from "./connection.ts";
import type { Fight } from "./fights.ts";

// All rates describe this match. The browser does not need a bandwidth test,
// device identifiers, addresses, or a connection to every other player.
export type Load = {
  tick: number;
  stepMs: number;
  delayMs: number | null;
  rttMs: number | null;
  bytesPerSecond: number;
  queuedBytes: number;
  hidden: boolean;
};
export type Peer = {
  id: number;
  parent: number | null;
  path: Path | "self" | "offline";
  load?: Load;
  warming?: boolean;
  weight?: 1 | 2;
};
type Score = { network: number; work: number; locality: number; otherFights: number; total: number };
type Choice = { id: number; score: Score };
type Evidence = Choice & {
  meanMs: number | null;
  measured: number;
  indirect: number;
  unknown: number;
};
export type Recommendation = Fight & {
  live: Evidence;
  suggested: Evidence | null;
  backups: number[];
  reason: "initial" | "stable" | "checking" | "improved" | "promoted" | "replaced" | "unavailable";
  pending?: { candidate: number; wins: number };
};

export function unavailable(p: Peer) {
  const m = p.load;
  if (p.path === "offline") return "offline";
  if (!m) return "no fresh sample";
  if (m.hidden) return "background";
  if (m.stepMs >= 16) return "slow simulation";
  if (m.queuedBytes >= 65536) return "busy upload";
  if (m.delayMs !== null && m.delayMs >= 500) return "late inputs";
  if (p.path !== "self" && (m.delayMs === null || !m.bytesPerSecond)) return "unconfirmed inputs";
  if (p.warming) return "warming up";
}

// These weights are policy points, not predictions of latency after a move.
// Upload measures work already being done. Unknown capacity is never treated
// as unlimited, and a quiet connection is not proof of a fast connection.
function work(p: Peer) {
  const m = p.load;
  if (!m) return 100;
  const delay = p.path === "self" ? 0 : (m.delayMs ?? 100);
  return (
    m.stepMs * 2 +
    Math.max(0, delay - 33) * 0.15 +
    m.queuedBytes / 2048 +
    Math.min(20, m.bytesPerSecond / 50000)
  );
}
const round = (n: number) => Math.round(n * 10) / 10;
const compare = (a: Choice, b: Choice) => a.score.total - b.score.total || a.id - b.id;

// The existing transport is a tree of depth at most two. Moving the root
// across an edge brings its subtree one edge closer and all others one edge
// farther away. This gives every candidate's mean route cost in linear time.
function scoreFight(group: Fight, peers: Map<number, Peer>, leader: number, used: Map<number, number>) {
  const local = new Set(group.members);
  const below = new Map<number, number>();
  const n = group.members.length;
  const edge = (p: Peer) => (p.load?.rttMs ?? 80) + (p.path === "relayed" ? 4 : 0);
  let sum = 0;
  for (const id of local) {
    for (let p = peers.get(id); p && p.parent !== null; p = peers.get(p.parent)) {
      below.set(p.id, (below.get(p.id) ?? 0) + 1);
      sum += edge(p);
    }
  }

  function score(id: number): Choice {
    const peer = peers.get(id)!;
    let network = sum / n;
    for (let p: Peer | undefined = peer; p && p.parent !== null; p = peers.get(p.parent)) {
      network += edge(p) * (1 - (2 * (below.get(p.id) ?? 0)) / n);
    }
    const locality = local.has(id) ? 0 : below.has(id) ? 8 : 20;
    const cost = round(work(peer));
    const otherFights = (used.get(id) ?? 0) * 24;
    network = round(Math.max(0, network));
    const total = round(network + cost + locality + otherFights);
    return { id, score: { network, work: cost, locality, otherFights, total } };
  }

  // Summarize only the live and proposed routes. Never present an imputed
  // edge weight, or a route through another browser, as a measured direct RTT.
  function evidence(choice: Choice): Evidence {
    const path = (id: number) => {
      const edges: Peer[] = [];
      for (let p = peers.get(id); p && p.parent !== null; p = peers.get(p.parent)) edges.push(p);
      return edges;
    };
    const source = path(choice.id);
    let measured = 0,
      indirect = 0,
      unknown = 0,
      total = 0;
    for (const id of group.members) {
      if (id === choice.id) continue;
      const dest = path(id);
      let a = source.length,
        b = dest.length;
      while (a && b && source[a - 1] === dest[b - 1]) {
        a--;
        b--;
      }
      let ms = 0;
      for (let i = 0; i < a; i++) ms += source[i].load?.rttMs ?? NaN;
      for (let i = 0; i < b; i++) ms += dest[i].load?.rttMs ?? NaN;
      if (!Number.isFinite(ms)) unknown++;
      else {
        total += ms;
        if (a + b === 1) measured++;
        else indirect++;
      }
    }
    const known = measured + indirect;
    return { ...choice, meanMs: known ? round(total / known) : null, measured, indirect, unknown };
  }
  return { score, evidence, candidates: new Set([leader, ...below.keys()]) };
}

export class Planner {
  private last = new Map<number, Recommendation>();

  plan(leader: number, fights: Fight[], samples: Peer[]): Recommendation[] {
    const peers = new Map(samples.map((p) => [p.id, p]));
    const eligible = samples.filter((p) => !unavailable(p));
    const ready = new Set(eligible.map((p) => p.id));
    // Keep a small reserve of browsers for tiny camps and disconnected
    // groups. Do not rank the entire room again for every fight.
    const reserve = eligible.sort((a, b) => work(a) - work(b) || a.id - b.id).slice(0, 8);
    const used = new Map<number, number>();
    const result = fights.map((group): Recommendation => {
      const old = this.last.get(group.id);
      const current = old?.suggested?.id;
      const { score, evidence, candidates } = scoreFight(group, peers, leader, used);
      const live = evidence(score(leader));
      for (const p of reserve) candidates.add(p.id);
      if (current) candidates.add(current);
      if (old?.pending) candidates.add(old.pending.candidate);
      for (const id of old?.backups ?? []) candidates.add(id);
      const ranked = [...candidates]
        .filter((id) => ready.has(id))
        .map(score)
        .sort(compare);
      const best = ranked[0];
      let pick: Choice | undefined = best;
      let reason: Recommendation["reason"] = best ? "initial" : "unavailable";
      let pending: Recommendation["pending"];
      if (best && current) {
        const incumbent = ranked.find((p) => p.id === current);
        if (!incumbent) {
          const backup = old?.backups.find((id) => ready.has(id));
          if (backup) pick = score(backup);
          reason = backup ? "promoted" : "replaced";
        } else {
          pick = incumbent;
          reason = "stable";
          // With dozens of similar browsers the lowest score can change
          // every second. Keep testing the same healthy challenger while
          // it stays near the best and still clears the full improvement bar.
          const margin = Math.max(8, incumbent.score.total * 0.15);
          const beatsCurrent = (p: Choice) => incumbent.score.total - p.score.total >= margin;
          const pendingId = old?.pending?.candidate;
          const previous = pendingId && ranked.find((p) => p.id === pendingId);
          const challenger =
            previous && previous.score.total <= best.score.total + 3 && beatsCurrent(previous)
              ? previous
              : best;
          if (beatsCurrent(challenger)) {
            const wins = old?.pending?.candidate === challenger.id ? old.pending.wins + 1 : 1;
            if (wins >= 3) {
              pick = challenger;
              reason = "improved";
            } else {
              pending = { candidate: challenger.id, wins };
              reason = "checking";
            }
          }
        }
      }

      // Prefer copies on distinct first hops. This reduces exposure to a
      // single forwarding peer, without guessing at physical networks.
      const branch = (id: number) => {
        const parent = peers.get(id)!.parent;
        return parent !== null && parent !== leader ? parent : id;
      };
      const backups: number[] = [];
      if (pick) {
        used.set(pick.id, (used.get(pick.id) ?? 0) + 1);
        const branches = new Set([branch(pick.id)]);
        for (const distinct of [true, false]) {
          for (const { id } of ranked) {
            if (backups.length >= 2) break;
            if (id === pick.id || backups.includes(id) || (distinct && branches.has(branch(id)))) continue;
            branches.add(branch(id));
            backups.push(id);
          }
        }
      }
      return { ...group, live, suggested: pick ? evidence(pick) : null, backups, reason, pending };
    });
    this.last = new Map(result.map((r) => [r.id, r]));
    return result;
  }
}
