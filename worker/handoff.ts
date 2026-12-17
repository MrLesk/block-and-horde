import type { Run } from "./leaderboard.ts";
import type { Finish } from "../src/results.ts";
import { BALLOT_WINDOW, HISTORY_STEPS, VOTE_MS } from "../src/session.ts";

// The service only arbitrates room membership. A vote can compare how many
// ordered updates arrived, without receiving game data or credentials.
export type Peer = {
  session: string;
  id: number;
  run?: Run;
  exit?: Finish;
  counter?: number;
  token?: string;
  proof?: string;
  detached?: boolean;
  returning?: number;
  since?: number;
  attempt?: number;
  grants?: { start: number; count: number };
  playing?: boolean;
  digest?: number;
  version?: number;
  debug?: true;
  restarts?: number;
  phase?: "offer" | "answer" | "negotiated" | "issuing" | "turn-offer" | "turn-answer" | "done";
  term?: number;
  standby?: boolean;
  compact?: boolean;
  vote?: number;
  revision?: number;
  // Only the directory socket holds these fields while a seat is vacant.
  vacancy?: { former: number; electors: number; votes: number; deadline?: number; hasGame?: boolean };
};

export type Endpoint = {
  peer: Peer;
  save: (state: Peer) => void;
  send: (message: object) => void;
  close: () => void;
};
type Setup = { iceServers?: { urls: string[] }[]; turn?: boolean };

// Once guests have returned, election metadata lives in socket attachments.
// One socket carries the directory, even during a vote.
export function vacate(owner: Peer, peers: Endpoint[], setup: Setup) {
  const members = peers.filter((p) => p.peer.standby);
  if ((owner.version ?? 1) < 3 || !members.length) {
    for (const peer of peers) peer.close();
    return;
  }
  const vacancy = owner.vacancy;
  const term = (owner.term ?? 0) + (vacancy ? 0 : 1);
  const former = vacancy?.former ?? owner.id;
  const deadline = vacancy?.deadline ?? ((owner.version ?? 1) >= 5 ? Date.now() + VOTE_MS : undefined);
  const carrier = members[0],
    votes = vacancy ? members.filter((p) => p.peer.vote !== undefined).length : 0;
  for (const entry of peers) {
    const next: Peer = {
      ...entry.peer,
      term,
      counter: undefined,
      version: undefined,
      vacancy: undefined,
      exit: undefined,
    };
    if (!vacancy) {
      next.vote = next.revision = undefined;
      next.playing = next.digest = undefined;
    }
    if (entry === carrier) {
      next.counter = owner.counter;
      if (owner.returning) next.returning = owner.returning;
      if (owner.run) next.run = owner.run;
      // Keep the last snapshot only until someone takes over. Everyone
      // can disconnect during the vote, before there is a new host.
      if (owner.exit) next.exit = owner.exit;
      next.version = owner.version;
      if (owner.debug) next.debug = true;
      next.vacancy = {
        former,
        electors: members.length,
        votes,
        deadline,
        hasGame: vacancy && members.some((p) => p.peer.vote && p.peer.playing),
      };
    }
    entry.save(next);
    if (!vacancy && next.standby) entry.send({ type: "vacant", id: former, term });
  }
  if (enough(carrier.peer)) promote(carrier.peer, peers, setup);
  return carrier.peer.vacancy?.deadline;
}

// A fast majority still in the lobby cannot overwrite a match that has
// reached only one survivor. Give that copy a chance to report first.
function enough(owner: Peer) {
  const vote = owner.vacancy!;
  return (
    vote.votes * 2 > vote.electors &&
    (!vote.deadline ||
      vote.votes === vote.electors ||
      (vote.hasGame && Date.now() >= vote.deadline - VOTE_MS + BALLOT_WINDOW))
  );
}

// Only reachable after the old owner relinquished its seat or its authority
// expired. A browser suspended by its OS cannot hold a vote open forever.
export function finishVote(owner: Peer, peers: Endpoint[], setup: Setup) {
  if (!owner.vacancy?.deadline) return;
  const expired = Date.now() >= owner.vacancy.deadline;
  if (!expired && !enough(owner)) return;
  if (!promote(owner, peers, setup) && expired) for (const entry of peers) entry.close();
}

// A ballot is valid only after the old owner has lost authority. Older
// games still require the original majority plus a closed upstream channel.
// A slow or repeated vote cannot start a second term.
export function claim(
  directory: Endpoint,
  voter: Endpoint,
  rank: unknown,
  all: () => Endpoint[],
  setup: Setup,
  revision: unknown = 0,
  playing: unknown = false,
  digest?: unknown,
) {
  const owner = directory.peer,
    choice = voter.peer;
  if (
    !owner.vacancy ||
    !choice.standby ||
    choice.vote !== undefined ||
    choice.term !== owner.term ||
    choice.session !== owner.session ||
    typeof rank !== "number" ||
    !Number.isInteger(rank) ||
    rank < 0 ||
    rank > 15 ||
    typeof revision !== "number" ||
    !Number.isSafeInteger(revision) ||
    revision < 0
  )
    return;
  // The directory and the voter may refer to the same physical socket.
  const vacancy = { ...owner.vacancy, votes: owner.vacancy.votes + 1 };
  const verified = !!vacancy.deadline && playing === true;
  const ballot = {
    vote: rank,
    revision,
    playing: verified,
    digest: verified && typeof digest === "number" && digest >>> 0 === digest ? digest : undefined,
  };
  if (rank && ballot.playing) vacancy.hasGame = true;
  if (owner.id !== choice.id) voter.save({ ...choice, ...ballot });
  directory.save({ ...owner, vacancy, ...(owner.id === choice.id ? ballot : {}) });
  if (enough(directory.peer)) promote(directory.peer, all(), setup);
}

// A claimed preference cannot beat an independently matching copy at
// the same revision. A lone jump past the entire recovery window cannot
// overrule two matching active copies. This is a fault check, not a way to
// prove which browser is honest when peers collude or no copies agree.
function chooseLeader(all: Endpoint[]) {
  const reported = all.filter((p) => p.peer.standby && p.peer.vote !== undefined);
  const playing = reported.some((p) => p.peer.playing);
  const votes = reported.filter((p) => !!p.peer.playing === playing && p.peer.vote);
  const counts = new Map<string, number>();
  const key = (p: Endpoint) => p.peer.revision + "." + p.peer.digest;
  for (const p of votes) if (p.peer.digest !== undefined) counts.set(key(p), (counts.get(key(p)) ?? 0) + 1);
  const support = (p: Endpoint) => counts.get(key(p)) ?? 0;
  votes.sort(
    (a, b) =>
      (b.peer.revision ?? 0) - (a.peer.revision ?? 0) ||
      support(b) - support(a) ||
      b.peer.vote! - a.peer.vote! ||
      a.peer.id - b.peer.id,
  );
  const best = votes[0];
  if (!best || !playing) return best;
  const agreed = votes.find((p) => support(p) > 1);
  if (
    agreed &&
    best.peer.revision! - agreed.peer.revision! > HISTORY_STEPS &&
    best.peer.revision! - votes[1].peer.revision! > HISTORY_STEPS
  )
    return agreed;
  return best;
}

function promote(owner: Peer, all: Endpoint[], setup: Setup) {
  const leader = chooseLeader(all);
  if (!leader || !owner.vacancy) return;
  return install(owner, leader, all, setup);
}

// A planned transfer is different from a failed host. Everyone, including
// the original owner, keeps their seat. Reject the entire request if anyone
// is still joining or disconnected. Never accept an ID as proof of ownership.
export function passHost(owner: Peer, all: Endpoint[], setup: Setup, target: number, count: number) {
  if (
    !owner.debug ||
    owner.counter === undefined ||
    owner.vacancy ||
    owner.id === target ||
    all.length !== count ||
    !all.some((e) => e.peer.id === owner.id && e.peer.counter === owner.counter) ||
    all.some(
      ({ peer: p }) =>
        p.session !== owner.session ||
        p.term !== owner.term ||
        (p.id !== owner.id && (!p.standby || (p.phase !== "negotiated" && p.phase !== "done"))),
    )
  )
    return false;
  const leader = all.find((e) => e.peer.id === target);
  if (!leader) return false;
  return install({ ...owner, term: (owner.term ?? 0) + 1 }, leader, all, setup, owner.id);
}

function install(owner: Peer, leader: Endpoint, all: Endpoint[], setup: Setup, former?: number) {
  const survivors = all.filter((p) => p !== leader);
  // A forwarding guest uses key 1 for its own upstream link. Keep the
  // original player on a direct link after a debug handoff, even in a
  // room large enough to have forwarding guests.
  if (owner.debug) {
    const first = survivors.findIndex((p) => p.peer.id === 1);
    if (first > 0) survivors.unshift(...survivors.splice(first, 1));
  }
  const members = survivors.filter((p) => p.peer.standby || p.peer.id === former).map((p) => p.peer.id);
  const { term, counter, version, session } = owner;
  const id = leader.peer.id;
  // Pending guests get their own initial state after the checkpoint.
  const compact = all.every((p) => (p.peer.standby ? p.peer.compact : (version ?? 1) >= 5));
  const options = owner.debug
    ? { debug: true as const, proof: leader.peer.proof, grants: leader.peer.grants }
    : {};
  leader.save({
    session,
    id,
    term,
    counter,
    version,
    ...(owner.run ? { run: owner.run } : {}),
    token: leader.peer.token,
    since: Date.now(),
    ...options,
  });
  leader.send({ type: "leader", term, id, members, compact, returning: owner.returning });
  for (const guest of survivors) {
    const next = {
      session,
      id: guest.peer.id,
      term,
      phase: "offer",
      token: guest.peer.token,
      proof: guest.peer.proof,
      grants: guest.peer.grants,
      standby: guest.peer.id === former || guest.peer.standby,
      compact: guest.peer.id === former || guest.peer.compact,
      ...(owner.debug ? { debug: true as const } : {}),
    } as const;
    guest.save(next);
    guest.send({ type: "leader", term, id, ...setup });
    leader.send({ type: "hello", term, id: next.id, ...setup });
  }
  return true;
}
