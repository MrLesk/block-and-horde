import { exitScore, leaderboard, newRun, recordGame, type ScoreEnv, type SoloExit } from "./leaderboard.ts";
import { DurableObject } from "cloudflare:workers";
import { claim, vacate, finishVote, passHost, type Endpoint, type Peer } from "./handoff.ts";
import { invitePage } from "../src/share.ts";
import { GAME_VERSION } from "../src/version.ts";
import { Reservations, VoteTimer, ticket, resumed } from "./continuity.ts";
import { DetachedGuests, verifier } from "./detached.ts";
import { MAX_PLAYERS, MAX_RESTARTS, PULSE, ECHO, FENCE_MS } from "../src/session.ts";

declare global {
  namespace Cloudflare {
    interface GlobalProps {
      mainModule: typeof import("./index.ts");
      durableNamespaces: "SignalRoom";
    }
  }
}
type Env = ScoreEnv & {
  ROOM_LIMIT: RateLimit;
  TURN_KEY_API_TOKEN?: string;
  TURN_KEY_ID?: string;
  OPENGAME_ORIGIN?: string;
  OPENGAME_PREVIEW_ORIGIN?: string;
};
const iceServers = [{ urls: ["stun:stun.cloudflare.com:3478"] }];

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    // Every game has its own origin. Never trust a shared domain or an opaque frame.
    const openGame =
      origin &&
      origin !== "null" &&
      (origin === env.OPENGAME_ORIGIN || origin === env.OPENGAME_PREVIEW_ORIGIN);
    const allowed = origin === url.origin || openGame;
    if (url.pathname === "/api/leaderboard" || url.pathname === "/api/run" || url.pathname === "/api/exit") {
      if (request.method === "POST" && !allowed) return new Response(null, { status: 403 });
      const response =
        request.method === "OPTIONS" && openGame
          ? new Response(null, {
              status: 204,
              headers: {
                "Access-Control-Allow-Methods": "GET, POST",
                "Access-Control-Allow-Headers": "Content-Type",
                "Access-Control-Max-Age": "600",
              },
            })
          : await leaderboard(request, env, (id, exit) =>
              ctx.exports.SignalRoom.getByName("solo:" + id).soloExit(exit),
            );
      response.headers.append("Vary", "Origin");
      if (openGame) response.headers.set("Access-Control-Allow-Origin", origin);
      return response;
    }
    if (request.method === "GET" || request.method === "HEAD") {
      const html = invitePage(url.pathname);
      if (html)
        return new Response(request.method === "HEAD" ? null : html, {
          headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
        });
    }
    if (url.pathname !== "/signal") return new Response("Not found", { status: 404 });
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket")
      return new Response("WebSocket required", { status: 426 });
    if (!allowed) return new Response(null, { status: 403 });
    const code = url.searchParams.get("room"),
      role = url.searchParams.get("role");
    if (!code || !/^[A-Z2-9]{6}$/.test(code) || (role !== "host" && role !== "join"))
      return new Response(null, { status: 400 });
    const ip = request.headers.get("CF-Connecting-IP") || "local";
    if (!(await env.ROOM_LIMIT.limit({ key: ip })).success) return new Response(null, { status: 429 });
    return ctx.exports.SignalRoom.getByName(code).fetch(request);
  },
} satisfies ExportedHandler<Env>;

const peer = (ws: WebSocket): Peer => ws.deserializeAttachment();
function send(ws: WebSocket, message: object) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
}

// Connection metadata and a run ID survive hibernation. Browsers run the game.
export class SignalRoom extends DurableObject<Env> {
  private seats = new Reservations();
  private detached: DetachedGuests;
  private vote = new VoteTimer();
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.detached = new DetachedGuests(ctx.storage.kv);
    // The usual host-only echo doesn't need to wake the object.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PULSE, ECHO));
  }

  // Solo runs have no socket. Use a separate instance per signed run only
  // when its page goes away. A reload can arrive before the beacon, so keep
  // its cancellation until late messages for this attempt have passed.
  async soloExit(exit: SoloExit) {
    const storage = this.ctx.storage;
    const previous = storage.kv.get<SoloExit>("exit");
    if (previous && previous.attempt > exit.attempt) return;
    // At the same attempt, only a cancellation can replace an exit.
    if (previous?.attempt === exit.attempt && (exit.result || !previous.result)) return;
    const due = Date.now() + (exit.result ? 15_000 : 60_000);
    storage.kv.put("exit", { ...exit, due });
    await storage.setAlarm(due);
  }
  async alarm() {
    const storage = this.ctx.storage;
    const exit = storage.kv.get<SoloExit & { due: number }>("exit");
    if (!exit) return;
    if (exit.due > Date.now()) return storage.setAlarm(exit.due);
    if (exit.result) {
      const { run, score } = exit.result;
      await recordGame(this.env.SCORES, run, score, 1, new Set([1]), 1);
    }
    // Release the temporary solo instance unless a new message arrived
    // during the D1 write. Room codes cannot address these instances.
    const current = storage.kv.get<typeof exit>("exit");
    if (current?.attempt === exit.attempt && current.due === exit.due) await storage.deleteAll();
  }
  // Reuse a recent relay allocation only on the same live guest socket
  // and term. Credentials are never written to an attachment or storage.
  private relay = new WeakMap<WebSocket, { at: number; term?: number; reply: object }>();
  private traffic = new WeakMap<WebSocket, { start: number; count: number; limit: number }>();

  private directory?: WebSocket;
  private departed = new WeakSet<WebSocket>();
  private setup() {
    return { iceServers, turn: !!(this.env.TURN_KEY_API_TOKEN && this.env.TURN_KEY_ID) };
  }
  private endpoint(ws: WebSocket): Endpoint {
    const room = this;
    return {
      peer: peer(ws),
      save(state) {
        this.peer = state;
        ws.serializeAttachment(state);
        if (state.counter !== undefined) room.directory = ws;
      },
      send(message) {
        send(ws, message);
      },
      close() {
        ws.close(4005, "Room closed");
      },
    };
  }
  private participants(session: string, except?: WebSocket) {
    return this.ctx
      .getWebSockets(session)
      .filter((ws) => ws !== except && !this.departed.has(ws) && ws.readyState === WebSocket.OPEN)
      .map((ws) => this.endpoint(ws));
  }
  host() {
    // Socket tags are immutable. After a handoff, find the directory by its
    // attachment on the first event following hibernation, then cache it.
    if (this.directory?.readyState === WebSocket.OPEN && !this.departed.has(this.directory))
      return this.directory;
    return (this.directory = this.ctx
      .getWebSockets()
      .find(
        (ws) => ws.readyState === WebSocket.OPEN && !this.departed.has(ws) && peer(ws).counter !== undefined,
      ));
  }
  async fetch(request: Request) {
    const query = new URL(request.url).searchParams;
    const isHost = query.get("role") === "host";
    const version = Number(query.get("v") ?? 1);
    const [client, socket] = Object.values(new WebSocketPair());
    const protocol = request.headers.get("Sec-WebSocket-Protocol");
    const key = protocol?.match(/^bh5\.([a-f0-9-]{36})$/)?.[1];
    const upgrade = new Response(null, {
      status: 101,
      webSocket: client,
      headers: key ? { "Sec-WebSocket-Protocol": protocol! } : undefined,
    });
    function reject(code: number, reason: string) {
      socket.accept();
      socket.close(code, reason);
      return upgrade;
    }
    if (!Number.isInteger(version) || version < 1 || version > GAME_VERSION)
      return reject(4009, "Game updated");
    const auth = ticket(version);
    // Hash before reading the room so a concurrent close cannot invalidate a
    // decision partway through claiming a seat.
    const debug = isHost && version >= 10 && query.get("debug") === "1" ? true : undefined;
    const proof = version >= 6 && (!isHost || debug) ? await verifier(key ?? auth.token!) : undefined;
    const host = this.host();
    if (protocol) {
      const sleeping = key && proof && this.detached.find(proof);
      const held = sleeping || (key && this.seats.find(key));
      const owner = host ? peer(host) : (this.seats.owner ?? this.detached.former);
      const reload = query.get("reload") === "1";
      if (reload && !owner) return reject(4005, "Room closed");
      if (reload && (owner?.vacancy || this.detached.former)) return reject(4004, "Changing host");
      if (
        !held ||
        !owner ||
        held.session !== owner.session ||
        held.term !== owner.term ||
        owner.vacancy ||
        (isHost && this.detached.former) ||
        isHost !== (held.counter !== undefined) ||
        owner.version !== version
      )
        return reject(4012, "Seat expired");
      if (!isHost && !host && !sleeping && !this.detached.former) return reject(4004, "Changing host");
      if (sleeping) this.detached.remove(held.id);
      this.seats.take(key!);
      const state = { ...held, exit: undefined, token: key!, since: Date.now(), proof: proof ?? held.proof };
      if (reload && !isHost) state.standby = undefined;
      this.ctx.acceptWebSocket(
        socket,
        isHost && state.id === 1 && !state.debug ? ["host"] : [state.session, state.session + ":" + state.id],
      );
      if (isHost) this.directory = socket;
      socket.serializeAttachment(state);
      const members = isHost
        ? [
            ...this.participants(state.session, socket).map((e) => e.peer.id),
            ...this.seats.members(state.session),
            ...this.detached.members(),
          ]
        : undefined;
      send(socket, resumed(state, owner, members));
      if (this.detached.former) this.detached.returned();
      else if (!isHost && host)
        send(host, { type: "return", id: state.id, term: owner.term, reload: reload || undefined });
      return upgrade;
    }
    if (isHost) {
      if (host || this.seats.owner || this.detached.former) return reject(4001, "Code in use");
      this.detached.clear();
      // Tags are immutable. A debug owner can become a guest and must
      // remain reachable by the same session and seat after the switch.
      const session = crypto.randomUUID();
      this.ctx.acceptWebSocket(socket, debug ? [session, session + ":1"] : ["host"]);
      this.directory = socket;
      socket.serializeAttachment({ session, id: 1, counter: 1, version, debug, proof, ...auth });
      send(socket, { type: "ready", id: 1, token: auth.token, debug });
      return upgrade;
    }
    if (!host)
      return reject(4004, this.seats.owner || this.detached.former ? "Changing host" : "Room not found");
    const owner = peer(host);
    if (owner.vacancy) return reject(4004, "Changing host");
    if ((owner.version ?? 1) !== version) return reject(4009, "Game updated");
    if (
      owner.counter! >= 0xffffffff ||
      (version >= 5 &&
        owner.counter! >= MAX_PLAYERS &&
        this.ctx.getWebSockets(owner.session).filter((ws) => ws !== host && ws.readyState === WebSocket.OPEN)
          .length +
          this.seats.size +
          this.detached.size >=
          MAX_PLAYERS - 1)
    )
      return reject(4011, "Game full");
    const { session, term } = owner,
      id = owner.counter! + 1;
    host.serializeAttachment({ ...owner, counter: id });
    this.ctx.acceptWebSocket(socket, [session, session + ":" + id]);
    socket.serializeAttachment({ session, id, term, phase: "offer", proof, debug: owner.debug, ...auth });
    send(socket, {
      type: "ready",
      id,
      term,
      token: auth.token,
      debug: owner.debug,
      leader: term ? owner.id : undefined,
      ...this.setup(),
    });
    send(host, { type: "hello", id, term, ...this.setup() });
    return upgrade;
  }

  // Only after a direct answer, once for this pair. No public credentials URL,
  // API key in the bundle, or game traffic through this object.
  private async issueTurn(host: WebSocket, guest: WebSocket, state: Peer) {
    const { TURN_KEY_API_TOKEN: token, TURN_KEY_ID: key } = this.env;
    if (!token || !key) return;
    const now = Date.now();
    const recent = this.relay.get(guest);
    if (recent && recent.term === state.term && now - recent.at < 60000) {
      guest.serializeAttachment({ ...state, phase: "turn-offer" });
      send(guest, recent.reply);
      send(host, recent.reply);
      return;
    }
    const grants = state.grants && now - state.grants.start < 60000 ? state.grants : { start: now, count: 0 };
    if (grants.count >= MAX_RESTARTS + 1) return guest.close(4010, "Connection unavailable");
    state = { ...state, grants: { ...grants, count: grants.count + 1 } };
    guest.serializeAttachment({ ...state, phase: "issuing" });
    // Successful links reset their retry budget. A separate attempt number
    // prevents an older asynchronous response overwriting a new handshake.
    const current = () => {
      if (host.readyState !== WebSocket.OPEN || guest.readyState !== WebSocket.OPEN || this.host() !== host)
        return false;
      const active = peer(guest);
      return active.term === state.term && active.attempt === state.attempt && active.phase === "issuing";
    };
    try {
      const response = await fetch(
        `https://rtc.live.cloudflare.com/v1/turn/keys/${key}/credentials/generate-ice-servers`,
        {
          method: "POST",
          headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
          body: JSON.stringify({ ttl: 7200, customIdentifier: "block-and-horde" }),
          signal: AbortSignal.timeout(6000),
        },
      );
      if (!response.ok) throw new Error("TURN unavailable");
      const data = await response.json<{
        iceServers: { urls: string[]; username?: string; credential?: string }[];
      }>();
      const servers = data.iceServers.flatMap(({ urls, username, credential }) => {
        if (!username || !credential) return [];
        const safe = urls.filter((url) =>
          /^turns?:turn\.cloudflare\.com:(3478|5349|80|443)(\?transport=(udp|tcp))?$/.test(url),
        );
        return safe.length ? [{ urls: safe, username, credential }] : [];
      });
      if (!servers.length) throw new Error("No usable TURN endpoints");
      if (!current()) return;
      guest.serializeAttachment({ ...state, phase: "turn-offer" });
      const reply = { type: "turn", id: state.id, term: state.term, iceServers: servers };
      if (state.token) this.relay.set(guest, { at: now, term: state.term, reply });
      send(guest, reply);
      send(host, reply);
    } catch {
      if (current()) guest.close(4010, "Connection unavailable");
    }
  }

  async webSocketMessage(socket: WebSocket, data: string | ArrayBuffer) {
    if (typeof data !== "string") return socket.close(4000, "Invalid message");
    if (this.departed.has(socket)) return;
    const sender = peer(socket);
    if (sender.detached) return;
    const owner = sender.counter !== undefined && !sender.vacancy;
    // Large final rosters are accepted only from the current host.
    if (data.length > 32768 && (!owner || !sender.run || data.length > MAX_PLAYERS * 72))
      return socket.close(4000, "Invalid message");
    // Count rejected packets, too. Each guest has at most two offer/answer exchanges.
    const now = Date.now();
    let traffic = this.traffic.get(socket);
    if (!traffic || now - traffic.start >= 2000) {
      traffic = { start: now, count: 0, limit: owner ? 360 : 16 };
      this.traffic.set(socket, traffic);
    }
    if (++traffic.count > traffic.limit) {
      if (owner)
        traffic.limit = Math.max(
          360,
          6 * (this.ctx.getWebSockets(sender.session).length + this.detached.size),
        );
      if (traffic.count > traffic.limit) return socket.close(4008, "Too many messages");
    }
    let message;
    try {
      message = JSON.parse(data);
    } catch {
      return socket.close(4000, "Invalid JSON");
    }
    const { type, id, sdp, term, rank, revision, compact, playing, digest, detach } = message ?? {};
    if ((term ?? 0) !== (sender.term ?? 0)) return;
    if (type === "begin" || type === "finish" || type === "departure") {
      if (!owner || sender.debug || this.host() !== socket || (sender.version ?? 1) < 13) return;
      if (type === "begin") {
        const solo =
          typeof message.solo === "string" && message.solo.length <= 128 ? message.solo : undefined;
        socket.serializeAttachment({ ...sender, exit: undefined, run: { ...newRun(), solo } });
        return;
      }
      const run = sender.run;
      if (!run) return;
      if (type === "departure") {
        // A last message is only a candidate. Reconnecting or choosing
        // another host keeps this run alive and discards the candidate.
        const exit = exitScore(message.score, sender.id);
        if (exit || message.score === undefined) socket.serializeAttachment({ ...sender, exit });
        return;
      }
      // Consume the run before awaiting D1. A rematch or a host change
      // can arrive while the final score is being stored.
      socket.serializeAttachment({ ...sender, run: undefined, exit: undefined });
      const members = new Set([
        sender.id,
        ...this.participants(sender.session, socket).map((p) => p.peer.id),
        ...this.seats.members(sender.session),
        ...this.detached.members(),
      ]);
      const place = await recordGame(
        this.env.SCORES,
        run,
        message.score,
        sender.id,
        members,
        sender.counter!,
      ).catch(() => undefined);
      if (Number.isSafeInteger(message.request))
        send(socket, { type: "ranked", request: message.request, term, place });
      return;
    }
    if (data.length > 32768) return socket.close(4000, "Invalid message");
    if (type === "claim") {
      const directory = this.host();
      if (directory && sender.standby && peer(directory).vacancy)
        claim(
          this.endpoint(directory),
          this.endpoint(socket),
          rank,
          () => this.participants(sender.session),
          this.setup(),
          revision,
          playing,
          digest,
        );
      return;
    }
    if (sender.vacancy || (owner && id === sender.id)) return;
    if (owner && !Number.isSafeInteger(id)) return;
    if (owner && sender.debug && type === "pass" && this.host() === socket) {
      if (
        this.seats.size ||
        this.detached.size ||
        !passHost(sender, this.participants(sender.session), this.setup(), id, message.count)
      )
        send(socket, { type: "busy", id, term });
      return;
    }
    const guest = owner
      ? this.ctx
          .getWebSockets(sender.session + ":" + id)
          .find((ws) => ws.readyState === WebSocket.OPEN && !this.departed.has(ws))
      : socket;
    if (owner && type === "release" && (sender.version ?? 1) >= 6) {
      this.detached.remove(id);
      this.seats.release(sender.session, id);
      guest?.close(4012, "Seat expired");
      return;
    }
    if (!guest || guest.readyState !== WebSocket.OPEN) {
      if (
        owner &&
        type === "restart" &&
        !this.detached.has(id) &&
        ![...this.seats.members(sender.session)].includes(id)
      )
        send(socket, { type: "bye", id, term });
      return;
    }
    const target = owner ? guest : this.host();
    const state = owner ? peer(guest) : sender;
    // The host can briefly lose signaling between the answer and the first
    // game copy. The guest can still finish setup for that same host.
    if (!owner && type === "standby") {
      const room = target ? peer(target) : this.seats.owner;
      if (
        !room ||
        room.session !== state.session ||
        room.vacancy ||
        room.term !== state.term ||
        (room.version ?? 1) < 3 ||
        (state.phase !== "negotiated" && state.phase !== "done")
      )
        return;
      const seat = { ...state, standby: true, compact: compact === true, restarts: 0 };
      if (detach === true && (room.version ?? 1) >= 6 && this.detached.add(seat)) {
        this.departed.add(socket);
        socket.serializeAttachment({ ...seat, detached: true });
        send(socket, { type: "standby", id: state.id, term, detach: true });
        socket.close(1000, "detach");
      } else {
        socket.serializeAttachment(seat);
        send(socket, { type: "standby", id: state.id, term });
      }
      return;
    }
    if (!target || (owner ? state : peer(target)).session !== sender.session) return;

    if (!owner) {
      const room = peer(target);
      if (room.vacancy || room.term !== sender.term) return;
      if (type === "suspect" && sender.standby && room.token) {
        const last = Math.max(
          room.since ?? 0,
          this.ctx.getWebSocketAutoResponseTimestamp(target)?.getTime() ?? 0,
        );
        if (now - last >= FENCE_MS) {
          this.departed.add(target);
          target.close(4012, "Seat expired");
          this.leave(room, true);
        } else send(target, { type: "check", id: sender.id, term });
        return;
      }
    }
    // A guest can only reach this session's host. Never trust a guest-supplied ID.
    if (owner && type === "full" && !state.standby) return guest.close(4011, "Game full");
    if (owner && type === "restart" && (state.restarts ?? 0) < MAX_RESTARTS) {
      // Only a room owner can move an existing guest to another browser.
      const turn = !!(this.env.TURN_KEY_API_TOKEN && this.env.TURN_KEY_ID);
      guest.serializeAttachment({
        ...state,
        phase: "offer",
        restarts: (state.restarts ?? 0) + 1,
        attempt: (state.attempt ?? 0) + 1,
      });
      send(guest, { type: "restart", id, term, iceServers, turn });
      send(socket, { type: "hello", id, term, iceServers, turn });
      return;
    }
    if (owner && type === "turn" && state.phase === "negotiated") return this.issueTurn(socket, guest, state);
    if (type !== (owner ? "offer" : "answer")) return;
    const retry = state.phase === "turn-" + type;
    if (!retry && state.phase !== type) return;
    if (typeof sdp !== "string" || !sdp.startsWith("v=0") || !sdp.includes("m=application")) return;
    const phase = retry ? (owner ? "turn-answer" : "done") : owner ? "answer" : "negotiated";
    guest.serializeAttachment({ ...state, phase });
    send(target, { type, id: state.id, term, sdp });
  }
  private elect(owner: Peer, timedOut = false) {
    const peers = this.participants(owner.session);
    this.seats.prepareVote(owner, peers, (state) => this.leave(state), timedOut);
    if (owner.run && owner.exit && !peers.some((p) => p.peer.standby)) {
      const id = owner.vacancy?.former ?? owner.id;
      this.ctx.waitUntil(
        recordGame(this.env.SCORES, owner.run, owner.exit, id, new Set([id]), owner.counter!),
      );
    }
    const deadline = vacate(owner, peers, this.setup());
    this.vote.arm(deadline, () => {
      const current = this.host();
      if (current && peer(current).session === owner.session)
        finishVote(peer(current), this.participants(owner.session), this.setup());
    });
  }
  private leave(leaving: Peer, waitedForOwner = false) {
    const { session, id } = leaving;
    if (leaving.counter !== undefined) {
      this.directory = undefined;
      this.detached.recall(leaving, waitedForOwner, () => this.elect(leaving, waitedForOwner));
      return;
    }
    const host = this.host();
    if (!host) return;
    const owner = peer(host);
    if (owner.session !== session) return;
    if (owner.vacancy) this.elect(owner);
    else send(host, { type: "bye", id, term: owner.term });
  }
  webSocketClose(socket: WebSocket, code = 1006, reason = "") {
    if (this.departed.has(socket)) return;
    this.departed.add(socket);
    if (socket.readyState === WebSocket.CLOSING) socket.close(1000);
    const leaving = peer(socket);
    if (leaving.detached) return;
    const host = this.host();
    this.seats.close(leaving, code, reason, !!(host && peer(host).vacancy), (state, waited) =>
      this.leave(state, waited),
    );
  }
  webSocketError(socket: WebSocket) {
    this.webSocketClose(socket);
  }
}
