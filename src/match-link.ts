import { isSlot, type Slot, type World } from "./game.ts";
import type { Departure } from "./match.ts";
import { packWorld, unpackWorld } from "./snapshot.ts";
import { GAME_VERSION } from "./version.ts";

export const validMatch = (id: unknown): id is string => typeof id === "string" && /^[A-Z2-9]{12}$/.test(id);

// A public link identifies a match. Only a tab leaving that match has a
// private seat key or the last playable copy of a one-player world.
export type ReturnSeat = {
  match: string;
  goal?: number;
  code?: string;
  key?: string;
  world?: World;
  departures?: Departure[];
  ticket?: string;
  exitAttempt?: number;
  paused: boolean;
  slot: Slot;
  sequence: number;
};

const storageKey = "bh-return";
const playedKey = "bh-played";
// A finished match has no seat to reclaim. Remember the public IDs only
// so this tab can tell a reload from a new invite, even after a redirect.
export function rememberMatch(match: string, code: string) {
  try {
    sessionStorage.setItem(playedKey, code + "." + match);
  } catch {
    // The game can still run when tab storage is unavailable.
  }
}
export function playedHere(match: string, code: string) {
  try {
    return sessionStorage.getItem(playedKey) === code + "." + match;
  } catch {
    return false;
  }
}
export function forgetSeat() {
  try {
    sessionStorage.removeItem(storageKey);
    sessionStorage.removeItem(playedKey);
  } catch {
    // Private storage may be unavailable, especially for file:// games.
  }
}
export function keepSeat(seat: ReturnSeat) {
  try {
    const world = seat.world && packWorld(seat.world);
    sessionStorage.setItem(storageKey, JSON.stringify({ ...seat, world, version: GAME_VERSION }));
    return true;
  } catch {
    forgetSeat();
    return false;
  }
}
export function takeSeat(match: string, code?: string): ReturnSeat | undefined {
  try {
    const raw = sessionStorage.getItem(storageKey);
    forgetSeat();
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (
      saved?.version !== GAME_VERSION ||
      !validMatch(match) ||
      saved.match !== match ||
      saved.code !== code ||
      !isSlot(saved.slot) ||
      !Number.isInteger(saved.sequence) ||
      saved.sequence < 0 ||
      saved.sequence > 65535
    )
      return;
    let world: World | undefined;
    if (saved.world !== undefined) {
      world = unpackWorld(saved.world);
      if (!world || world.over || world.players.length !== 1) return;
    } else if (!code) return;
    if (code) {
      const offline = world && saved.key === undefined && location.protocol === "file:";
      if (!offline && (typeof saved.key !== "string" || !/^[a-f0-9-]{36}$/.test(saved.key))) return;
    }
    return {
      match,
      goal: Number.isInteger(saved.goal) && saved.goal > 0 && saved.goal <= 99999 ? saved.goal : undefined,
      code,
      world,
      departures: world && code ? saved.departures : undefined,
      key: code ? saved.key : undefined,
      ticket: typeof saved.ticket === "string" ? saved.ticket : undefined,
      exitAttempt:
        Number.isSafeInteger(saved.exitAttempt) && saved.exitAttempt > 0 ? saved.exitAttempt : undefined,
      paused: saved.paused === true,
      slot: saved.slot,
      sequence: saved.sequence,
    };
  } catch {
    // A missing or incompatible save must never block the menu or an invite.
  }
}

export function matchLocation(hosted: boolean, match?: string, code?: string) {
  const url = new URL(location.href);
  if (hosted && (url.pathname.startsWith("/join/") || url.pathname.startsWith("/beat/"))) url.pathname = "/";
  if (code && hosted) url.pathname = "/join/" + code;
  const hash = new URLSearchParams();
  if (code && !hosted) hash.set("room", code);
  if (match) hash.set("match", match);
  url.hash = hash.toString();
  if (url.href === location.href) return;
  try {
    // A rematch replaces the previous match. Back must not replay old joins.
    history.replaceState(null, "", url.href);
  } catch {
    location.replace(url.hash || "#");
  }
}
