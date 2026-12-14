import { AREA_COUNT } from "./area-address.ts";
import { HZ } from "./game.ts";
import { unavailable, type Peer, type Recommendation } from "./placement.ts";

export type Grant = {
  area: number;
  owner: number | null;
  // When a hot area splits, the second coordinator takes its eastern half.
  east?: number;
  cells?: number[];
  backups: number[];
  fight?: number;
  cooling?: boolean;
};

// Weighted rendezvous hashing. A peer gets one stable score per area. Giving
// a stronger browser two independent chances is equivalent to weight two.
// No modulo by peer count, so adding a browser only moves areas it wins.
export function mix(value: number) {
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
  return (value ^ (value >>> 16)) >>> 0;
}
export function roomSalt(code: string) {
  let seed = 0;
  for (const c of code) seed = mix(seed ^ c.charCodeAt(0));
  return seed;
}
export function capacity(p: Peer) {
  if (unavailable(p)) return 0;
  if (p.weight) return p.weight;
  const m = p.load!;
  return m.stepMs <= 8 && (m.delayMs ?? 0) <= 160 && m.queuedBytes <= 8192 ? 2 : 1;
}

// Keep a vacated area with its last fight briefly. Otherwise pacing back
// and forth across a border would continually move it to the idle hash
// winner and back. A new fight or an ineligible owner bypasses this hold.
export class AreaDirectory {
  private recent = new Map<number, { owner: number; until: number }>();
  plan(salt: number, tick: number, peers: Peer[], fights: Recommendation[]) {
    const grants = assignAreas(salt, peers, fights);
    const ready = new Set(peers.filter((p) => !unavailable(p)).map((p) => p.id));
    for (const g of grants) {
      if (g.fight && g.owner) {
        this.recent.set(g.area, { owner: g.owner, until: tick + HZ * 8 });
        continue;
      }
      const prev = this.recent.get(g.area);
      if (!prev) continue;
      if (prev.until <= tick || !ready.has(prev.owner) || g.fight) {
        this.recent.delete(g.area);
        continue;
      }
      if (prev.owner === g.owner) continue;
      if (g.owner) g.backups = [g.owner, ...g.backups].filter((id) => id !== prev.owner).slice(0, 2);
      g.owner = prev.owner;
      g.cooling = true;
    }
    return grants;
  }
}

// Independent of the transport. A connected client with no proven capacity
// can send input but cannot appear in the proposed coordinator set.
export function assignAreas(salt: number, peers: Peer[], fights: Recommendation[]): Grant[] {
  const pool = peers.map((p) => ({ id: p.id, weight: capacity(p) })).filter((p) => p.weight);
  const busy = new Map<number, Recommendation>();
  for (const g of fights) for (const area of g.areas) busy.set(area, g);
  return Array.from({ length: AREA_COUNT }, (_, index) => {
    const area = 1 + index;
    const g = busy.get(area);
    if (g) return { area, owner: g.suggested?.id ?? null, backups: g.backups, fight: g.id };
    const key = mix(salt ^ area);
    const ids: number[] = [],
      scores: number[] = [];
    for (const { id, weight } of pool) {
      const first = mix(key ^ id);
      const score = weight === 2 ? Math.max(first, mix(key ^ id ^ 0x9e3779b9)) : first;
      let i = 0;
      while (i < ids.length && (scores[i] > score || (scores[i] === score && ids[i] < id))) i++;
      if (i >= 3) continue;
      ids.splice(i, 0, id);
      scores.splice(i, 0, score);
      if (ids.length > 3) {
        ids.pop();
        scores.pop();
      }
    }
    return { area, owner: ids[0] ?? null, backups: ids.slice(1) };
  });
}
