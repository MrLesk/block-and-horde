import { FENCE_MS, HOST_REJOIN_MS, BALLOT_WINDOW, VOTE_MS } from "../src/session.ts";
import type { Endpoint, Peer } from "./handoff.ts";

// Keep only a short-lived claim to the old seat. Nothing here is an invite
// or a saved game. Timers exist only while a socket is being replaced.
type Reservation = { state: Peer; timer: ReturnType<typeof setTimeout> };
export class Reservations {
  private seats = new Map<string, Reservation>();
  owner?: Peer;
  get size() {
    return this.seats.size;
  }
  hold(state: Peer, expire: (state: Peer) => void, timeout = FENCE_MS) {
    const key = state.token!;
    if (state.counter !== undefined) this.owner = state;
    const timer = setTimeout(() => {
      if (this.take(key)) expire(state);
    }, timeout);
    this.seats.set(key, { state, timer });
  }
  find(key: string) {
    return this.seats.get(key)?.state;
  }
  take(key: string) {
    const seat = this.seats.get(key);
    if (!seat) return;
    this.seats.delete(key);
    clearTimeout(seat.timer);
    if (this.owner === seat.state) this.owner = undefined;
    return seat.state;
  }
  *members(session: string) {
    for (const { state } of this.seats.values()) {
      if (state.session === session && state.counter === undefined) yield state.id;
    }
  }
  release(session: string, id: number) {
    for (const [key, { state }] of this.seats)
      if (state.session === session && state.id === id && state.counter === undefined) this.take(key);
  }
  clear(session: string) {
    for (const [key, { state }] of this.seats) if (state.session === session) this.take(key);
  }
  close(
    state: Peer,
    code: number,
    reason: string,
    voting: boolean,
    leave: (peer: Peer, waited?: boolean) => void,
  ) {
    // A group can replace its host right away. A lone host or a guest
    // needs a brief hold while its new document reconnects.
    if (state.token && !state.vacancy && !voting && code < 4000 && code !== 1001) {
      if (code === 1000 && reason === "rejoin") {
        if (state.counter !== undefined) state.returning = state.id;
      } else if (code !== 1000 || reason !== "leave") {
        return this.hold(state, (seat) => leave(seat, true));
      }
    }
    leave(state);
  }
  prepareVote(owner: Peer, peers: Endpoint[], expire: (peer: Peer) => void, timedOut = false) {
    // A second disconnect may change the voter list. Keep the original
    // reservation and its deadline while the same vote is in progress.
    if (owner.vacancy) return;
    this.clear(owner.session);
    if (!peers.some((p) => p.peer.standby)) return;
    // Version 18 introduced the guest reservation for a refreshing host.
    // An expired host can use the same path after the player confirms.
    if (timedOut && owner.token && !owner.debug && (owner.version ?? 1) >= 18) owner.returning = owner.id;
    if (!owner.returning) return;
    // Keep only the fighter. Authority and the score ticket go to the
    // winner of the vote, never to the returning guest.
    const { session, id, token } = owner;
    this.hold(
      { session, id, token, term: (owner.term ?? 0) + 1 },
      expire,
      timedOut ? HOST_REJOIN_MS : FENCE_MS,
    );
  }
}

// A resume secret never appears in a URL, QR code or peer offer.
export function ticket(version: number) {
  return version >= 5 ? { token: crypto.randomUUID(), since: Date.now() } : {};
}
export function resumed(state: Peer, owner: Peer, members?: number[]) {
  return {
    type: "resumed",
    id: state.id,
    term: owner.term,
    leader: owner.id,
    members,
    standby: state.standby,
    token: state.token,
  };
}

// A changing directory socket must not extend (or multiply) vote timers.
export class VoteTimer {
  private timer?: ReturnType<typeof setTimeout>;
  private until?: number;
  private early?: ReturnType<typeof setTimeout>;
  arm(deadline: number | undefined, finish: () => void) {
    if (deadline === this.until) return;
    if (this.timer !== undefined) clearTimeout(this.timer);
    if (this.early !== undefined) clearTimeout(this.early);
    this.until = deadline;
    if (!deadline) return;
    this.early = setTimeout(finish, Math.max(0, deadline - VOTE_MS + BALLOT_WINDOW - Date.now()));
    this.timer = setTimeout(
      () => {
        this.until = undefined;
        if (Date.now() < deadline) this.arm(deadline, finish);
        else finish();
      },
      Math.max(0, deadline - Date.now()),
    );
  }
}
