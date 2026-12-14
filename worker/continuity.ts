import { FENCE_MS, BALLOT_WINDOW, VOTE_MS } from "../src/session.ts";
import type { Peer } from "./handoff.ts";

// Keep only a short-lived claim to the old seat. Nothing here is an invite
// or a saved game. Timers exist only while a socket is being replaced.
type Reservation = { state: Peer; timer: ReturnType<typeof setTimeout> };
export class Reservations {
  private seats = new Map<string, Reservation>();
  owner?: Peer;
  get size() {
    return this.seats.size;
  }
  hold(state: Peer, expire: (state: Peer) => void) {
    const key = state.token!;
    if (state.counter !== undefined) this.owner = state;
    const timer = setTimeout(() => {
      if (this.take(key)) expire(state);
    }, FENCE_MS);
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
}

// A resume secret is kept in memory on its one socket. It never appears in
// a URL, a QR code or in an offer sent to a different browser.
export function ticket(version: number) {
  return version >= 5 ? { token: crypto.randomUUID(), since: Date.now() } : {};
}
// "Going away" is sent when the browser discards the document. An
// abnormal transport close (1006) gives the same page time to reconnect.
export function transient(state: Peer, code: number, reason: string) {
  return Boolean(
    state.token && !state.vacancy && code < 4000 && code !== 1001 && !(code === 1000 && reason === "leave"),
  );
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
