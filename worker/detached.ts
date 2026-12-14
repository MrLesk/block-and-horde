import { FENCE_MS, VOTE_MS } from "../src/session.ts";
import type { Peer } from "./handoff.ts";

// The Worker can hibernate with only the owner connected. Persist a verifier,
// never a usable browser key, TURN credentials or a copy of the game.
export async function verifier(key: string) {
  const buffer = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, "0")).join("");
}

export class DetachedGuests {
  private byProof = new Map<string, Peer>();
  private byId = new Map<number, string>();
  private store?: SyncKvStorage;
  private timer?: ReturnType<typeof setTimeout>;
  private finish?: () => void;
  former?: Peer;

  constructor(store?: SyncKvStorage) {
    this.store = store;
    if (store) {
      for (const [, seat] of store.list<Peer>({ prefix: "guest:" })) this.index(seat);
    }
  }
  private index(seat: Peer) {
    this.byId.set(seat.id, seat.proof!);
    this.byProof.set(seat.proof!, seat);
  }
  add(state: Peer) {
    // The local Node service has no persistent storage.
    const proof = this.store ? state.proof : state.token;
    if (!proof || !state.standby || state.counter !== undefined) return false;
    const seat = { ...state, token: undefined, proof };
    this.index(seat);
    this.store?.put("guest:" + state.id, seat);
    return true;
  }
  get size() {
    return this.byId.size;
  }
  members() {
    return this.byId.keys();
  }
  has(id: number) {
    return this.byId.has(id);
  }
  find(proof: string) {
    return this.byProof.get(proof);
  }
  remove(id: number) {
    const proof = this.byId.get(id);
    if (!proof) return;
    this.byProof.delete(proof);
    this.byId.delete(id);
    this.store?.delete("guest:" + id);
  }
  clear() {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.former = this.finish = undefined;
    for (const id of this.members()) this.remove(id);
  }

  // Only after the owner has lost authority. A browser that saw a clean
  // disconnect can arrive before another detects silence on WebRTC. Give
  // both a chance to return, counting time already spent waiting for the
  // owner. Start the vote immediately if everyone is back.
  recall(owner: Peer, waitedForOwner: boolean, elect: () => void) {
    if (!this.size) return elect();
    this.former = owner;
    this.finish = () => {
      this.clear();
      elect();
    };
    this.timer = setTimeout(this.finish, (waitedForOwner ? 0 : FENCE_MS) + VOTE_MS);
  }
  returned() {
    if (!this.size) this.finish?.();
  }
}
