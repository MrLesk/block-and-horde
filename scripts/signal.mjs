// Local WebSocket signaling. The Cloudflare switchboard uses the same
// membership and coordinator handoff rules. Neither runs a game simulation.
import { WebSocketServer, WebSocket } from "ws";
import { claim, vacate, finishVote, passHost } from "../worker/handoff.ts";
import { Reservations, VoteTimer, ticket, resumed } from "../worker/continuity.ts";
import { DetachedGuests } from "../worker/detached.ts";
import { MAX_PLAYERS, MAX_RESTARTS, PULSE, ECHO, FENCE_MS } from "../src/session.ts";
import { GAME_VERSION } from "../src/version.ts";

export function attachSignal(server) {
  const socketServer = new WebSocketServer({ server, path: "/signal", maxPayload: 32768 });
  const rooms = new Map();
  server.on("close", () => {
    for (const [code, room] of rooms) {
      room.seats.clear(code);
      room.detached.clear();
      room.vote.arm(undefined, () => {});
    }
    rooms.clear();
  });
  socketServer.on("connection", (socket, req) => {
    socket.on("error", () => socket.terminate());
    const query = new URL(req.url, "http://localhost").searchParams;
    const code = query.get("room"),
      role = query.get("role"),
      host = role === "host";
    if ((!host && role !== "join") || !code || !/^[A-Z2-9]{6}$/.test(code))
      return socket.close(4000, "Bad code");
    const version = Number(query.get("v") ?? 1);
    if (!Number.isInteger(version) || version < 1 || version > GAME_VERSION)
      return socket.close(4009, "Game updated");
    let room = rooms.get(code);
    const key = socket.protocol.startsWith("bh5.") && socket.protocol.slice(4);
    const sleeping = key && room?.detached.find(key);
    const held = sleeping || (key && room?.seats.find(key));
    const reload = query.get("reload") === "1";
    if (socket.protocol) {
      if (reload && !room) return socket.close(4005, "Room closed");
      if (reload && (room.owner.peer.vacancy || room.detached.former))
        return socket.close(4004, "Changing host");
      if (
        !held ||
        host !== (held.counter !== undefined) ||
        version !== room.owner.peer.version ||
        held.term !== room.owner.peer.term ||
        room.owner.peer.vacancy ||
        (host && room.detached.former)
      )
        return socket.close(4012, "Seat expired");
      if (!host && room.seats.owner && !sleeping) return socket.close(4004, "Changing host");
      if (sleeping) room.detached.remove(held.id);
      room.seats.take(key);
    } else if (host) {
      if (room) return socket.close(4001, "Code in use");
      room = {
        peers: new Map(),
        seats: new Reservations(),
        detached: new DetachedGuests(),
        vote: new VoteTimer(),
      };
      rooms.set(code, room);
    } else if (!room || room.owner.peer.vacancy || room.seats.owner || room.detached.former) {
      return socket.close(4004, room ? "Changing host" : "Room not found");
    } else if (version !== room.owner.peer.version) {
      return socket.close(4009, "Game updated");
    } else if (
      room.owner.peer.counter >= 0xffffffff ||
      (version >= 5 && room.peers.size + room.seats.size + room.detached.size >= MAX_PLAYERS)
    ) {
      return socket.close(4011, "Game full");
    }
    const id = held ? held.id : host ? 1 : ++room.owner.peer.counter;
    const term = held ? held.term : host ? undefined : room.owner.peer.term;
    const auth = ticket(version);
    const debug = host ? (version >= 10 && query.get("debug") === "1") || undefined : room.owner.peer.debug;
    const endpoint = {
      peer: held
        ? { ...held, token: key, since: Date.now() }
        : host
          ? { session: code, id, counter: 1, version, debug, ...auth }
          : { session: code, id, term, phase: "offer", debug, ...auth },
      save(state) {
        this.peer = state;
        if (state.counter !== undefined) room.owner = this;
      },
      send(msg) {
        if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(msg));
      },
      close() {
        socket.close(4005, "Room closed");
      },
      socket,
    };
    if (host) room.owner = endpoint;
    room.peers.set(id, endpoint);
    const all = () => [...room.peers.values()].filter((e) => e.socket.readyState === WebSocket.OPEN);
    if (held) {
      const members = host
        ? [...room.peers.keys(), ...room.seats.members(code), ...room.detached.members()].filter(
            (n) => n !== id,
          )
        : undefined;
      if (reload && !host) endpoint.peer.standby = undefined;
      endpoint.send(resumed(endpoint.peer, room.owner.peer, members));
      if (room.detached.former) room.detached.returned();
      else if (!host) room.owner.send({ type: "return", id, term, reload: reload || undefined });
    } else {
      endpoint.send({
        type: "ready",
        id,
        term,
        token: auth.token,
        debug,
        leader: term ? room.owner.peer.id : undefined,
      });
      if (!host) room.owner.send({ type: "hello", id, term });
    }
    const elect = (timedOut = false) => {
      if (rooms.get(code) !== room) return;
      const peers = all();
      room.seats.prepareVote(room.owner.peer, peers, (state) => leave(state), timedOut);
      if (room.owner.peer.version < 3 || !peers.some((p) => p.peer.standby)) rooms.delete(code);
      const deadline = vacate(room.owner.peer, peers, {});
      room.vote.arm(deadline, () => {
        if (rooms.get(code) === room) finishVote(room.owner.peer, all(), {});
      });
    };
    const leave = (state, waitedForOwner = false) => {
      if (rooms.get(code) !== room || room.detached.former) return;
      if (room.owner.peer.vacancy) return elect();
      if (state.counter !== undefined)
        return room.detached.recall(state, waitedForOwner, () => elect(waitedForOwner));
      room.owner.send({ type: "bye", id: state.id, term: room.owner.peer.term });
    };
    socket.on("close", (status, reason) => {
      if (room.peers.get(id) !== endpoint || rooms.get(code) !== room) return;
      room.peers.delete(id);
      room.seats.close(endpoint.peer, status, reason.toString(), !!room.owner.peer.vacancy, leave);
    });
    socket.on("message", (buf, binary) => {
      if (binary) return socket.close(4000);
      if (room.peers.get(id) !== endpoint || rooms.get(code) !== room || room.detached.former) return;
      try {
        const data = buf.toString();
        if (data === PULSE) {
          endpoint.peer.since = Date.now();
          return socket.send(ECHO);
        }
        const {
          id: target,
          type,
          sdp,
          term,
          rank,
          revision,
          compact,
          playing,
          digest,
          detach,
          count,
        } = JSON.parse(data);
        if (room.seats.owner && type !== "standby") return;
        if ((term ?? 0) !== (room.owner.peer.term ?? 0)) return;
        if (room.owner.peer.vacancy) {
          if (type === "claim") claim(room.owner, endpoint, rank, all, {}, revision, playing, digest);
          return;
        }
        const owner = room.owner === endpoint,
          from = owner ? target : id;
        if (owner && type === "pass" && endpoint.peer.debug) {
          if (room.seats.size || room.detached.size || !passHost(endpoint.peer, all(), {}, target, count))
            endpoint.send({ type: "busy", id: target, term });
          return;
        }
        if (owner && type === "release" && version >= 6 && Number.isSafeInteger(from) && from !== id) {
          room.detached.remove(from);
          room.seats.release(code, from);
          room.peers.get(from)?.socket.close(4012, "Seat expired");
          return;
        }
        const guest = room.peers.get(from);
        if (!guest) {
          if (
            owner &&
            type === "restart" &&
            Number.isSafeInteger(from) &&
            !room.detached.has(from) &&
            ![...room.seats.members(code)].includes(from)
          )
            room.owner.send({ type: "bye", id: from, term });
          return;
        }
        if (guest === room.owner) return;
        const state = guest.peer;
        if (!owner && type === "suspect" && state.standby && version >= 5) {
          if (Date.now() - room.owner.peer.since >= FENCE_MS) {
            const old = room.owner;
            room.peers.delete(old.peer.id);
            old.socket.close(4012, "Seat expired");
            leave(old.peer, true);
          } else room.owner.send({ type: "check", id, term });
          return;
        }
        if (!owner && type === "standby" && state.phase === "negotiated" && version >= 3) {
          state.standby = true;
          state.restarts = 0;
          state.compact = compact === true;
          if (detach === true && version >= 6 && room.detached.add(state)) {
            room.peers.delete(id);
            guest.send({ type: "standby", id, term, detach: true });
            socket.close(1000, "detach");
          } else guest.send({ type: "standby", id, term });
          return;
        }
        if (owner && type === "full" && !state.standby) return guest.socket.close(4011, "Game full");
        if (owner && type === "restart" && (state.restarts ?? 0) < MAX_RESTARTS) {
          state.restarts = (state.restarts ?? 0) + 1;
          state.phase = "offer";
          guest.send({ type: "restart", id: from, term });
          room.owner.send({ type: "hello", id: from, term });
          return;
        }
        if (
          type !== state.phase ||
          type !== (owner ? "offer" : "answer") ||
          typeof sdp !== "string" ||
          !sdp.startsWith("v=0") ||
          !sdp.includes("m=application")
        )
          return;
        state.phase = owner ? "answer" : "negotiated";
        (owner ? guest : room.owner).send({ type, id: from, sdp, term });
      } catch {
        socket.close(4000);
      }
    });
  });
  return socketServer;
}
