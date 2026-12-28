import { test } from "node:test";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
import { localSignalWorker, scoreDatabase } from "./signal-worker.mjs";
import { WebSocket } from "ws";
import { GAME_VERSION } from "../src/version.ts";

async function signaling(t, turn = false) {
  const { worker, calls } = await localSignalWorker(turn);
  const sockets = [];
  t.after(async () => {
    for (const ws of sockets) if (ws.readyState === WebSocket.OPEN) ws.terminate();
    await worker.dispose();
  });
  const origin = (await worker.ready).origin;
  function connect(role, code = "UTH234", from = origin, version = 1, token, debug = false, reload = false) {
    // Keep the emulator's TCP teardown short. The WebSocket close code is still checked below.
    const ws = new WebSocket(
      origin.replace("http:", "ws:") +
        "/signal?room=" +
        code +
        "&role=" +
        role +
        "&v=" +
        version +
        (debug ? "&debug=1" : "") +
        (reload ? "&reload=1" : ""),
      token ? ["bh5." + token] : [],
      {
        origin: from,
        closeTimeout: 350,
      },
    );

    sockets.push(ws);
    return ws;
  }
  if (!turn) t.after(() => assert.deepEqual(calls, [], "Room setup made an external request"));
  return { connect, origin, calls, worker };
}
test("wave links accept only a target and never include a room, name or match ID", async (t) => {
  const { origin } = await signaling(t);
  const url = origin + "/beat/12?name=NeverInTheCard&room=ABC234";
  const preview = await fetch(url);
  assert.equal(preview.status, 200);
  const html = await preview.text();
  assert.ok(html.includes('property="og:url" content="https://blockandhorde.com/beat/12"'));
  assert.ok(html.includes('property="og:title" content="Can you beat wave 12 in Block &amp; Horde?"'));
  assert.ok(html.includes('href="/#beat=12"'));
  assert.doesNotMatch(html, /ABC234|NeverInTheCard|#match=/);
  assert.equal(await (await fetch(url, { method: "HEAD" })).text(), "");
  for (const path of ["/beat/0", "/beat/001", "/beat/-1", "/beat/2.1", "/beat/123456", "/beat/3/go"])
    assert.equal((await fetch(origin + path)).status, 404);
});
test("invite cards preserve only the validated code and never create or join rooms", async (t) => {
  const { connect, origin } = await signaling(t);
  const url = origin + "/join/uth234?name=NeverInTheCard";
  const head = await fetch(url, { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), "");
  const preview = await fetch(url);
  assert.equal(preview.status, 200);
  assert.match(preview.headers.get("content-type"), /text\/html/);
  const html = await preview.text();
  assert.ok(html.includes('property="og:url" content="https://blockandhorde.com/join/UTH234"'));
  assert.ok(html.includes('href="/#room=UTH234"'));
  assert.doesNotMatch(html, /NeverInTheCard/);
  assert.equal((await once(connect("join"), "close"))[0], 4004);
  const host = connect("host");
  assert.deepEqual(await next(host), { type: "ready", id: 1 });
  assert.equal(await (await fetch(url)).text(), html);
  assert.equal((await next(connect("join"))).id, 2);
  for (const path of ["/join/", "/join/ABC123", "/join/ABC234/other", "/join/%22ABC234"])
    assert.equal((await fetch(origin + path)).status, 404);
  assert.equal((await fetch(url, { method: "POST" })).status, 404);
});
async function next(ws) {
  const [message] = await once(ws, "message");
  assert.doesNotMatch(message.toString(), /credential|turns?:/);
  return JSON.parse(message.toString());
}

test(
  "Cloudflare room restricts signaling and uses address discovery without TURN",
  { timeout: 5000 },
  async (t) => {
    const { connect } = await signaling(t);
    for (const [code, origin, status] of [
      ["UTH234", "https://unrelated.example", 403],
      ["123", undefined, 400],
    ]) {
      // Attach the handler before a fast rejection can arrive.
      const ws = connect("host", code, origin);
      const [, response] = await once(ws, "unexpected-response");
      response.resume();
      assert.equal(response.statusCode, status);
    }
    const host = connect("host");
    assert.deepEqual(await next(host), { type: "ready", id: 1 });
    assert.equal((await once(connect("host"), "close"))[0], 4001);
    assert.equal((await once(connect("join", "ABC234"), "close"))[0], 4004);

    const incoming = next(host),
      guest = connect("join");
    const [hello, ready] = await Promise.all([incoming, next(guest)]);
    const config = { id: 2, iceServers: [{ urls: ["stun:stun.cloudflare.com:3478"] }], turn: false };
    assert.deepEqual(hello, { type: "hello", ...config });
    assert.deepEqual(ready, { type: "ready", ...config });
    const sdp = "v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n";
    const offer = { type: "offer", id: 2, sdp },
      answer = { type: "answer", id: 2, sdp };
    const gotOffer = next(guest);
    host.send(JSON.stringify({ type: "step", seq: 1 }));
    host.send(JSON.stringify({ ...offer, sdp: "invalid" }));
    host.send(JSON.stringify({ ...offer, iceServers: ["third-party"] }));
    assert.deepEqual(await gotOffer, offer);
    const gotAnswer = next(host);
    guest.send(JSON.stringify({ ...answer, id: 777 }));
    assert.deepEqual(await gotAnswer, answer);
    const left = next(host);
    guest.send(JSON.stringify(answer));
    guest.close(1000);
    assert.deepEqual(await left, { type: "bye", id: 2 });

    const fallback = next(host),
      returning = connect("join");
    const [retry, joined] = await Promise.all([fallback, next(returning)]);
    assert.equal(retry.id, 3);
    assert.deepEqual(joined.iceServers, [{ urls: ["stun:stun.cloudflare.com:3478"] }]);
    const closed = once(returning, "close");
    host.close(1000);
    assert.equal((await closed)[0], 4005);
    assert.equal((await once(connect("join"), "close"))[0], 4004);
    assert.deepEqual(await next(connect("host")), { type: "ready", id: 1 });
  },
);

test("old rooms can finish without mixing versions of the game or signaling protocol", async (t) => {
  const { connect } = await signaling(t);
  for (const [code, version, other] of [
    ["ABC234", 3, GAME_VERSION],
    ["DEF234", GAME_VERSION, 3],
    ["GHI234", 5, GAME_VERSION],
    ["JKM234", GAME_VERSION, 5],
  ]) {
    const host = connect("host", code, undefined, version);
    await next(host);
    const incompatible = connect("join", code, undefined, other);
    assert.equal((await once(incompatible, "close"))[0], 4009);
    const hello = next(host);
    const guest = connect("join", code, undefined, version);
    assert.equal((await next(guest)).id, 2);
    assert.equal((await hello).id, 2);
  }
  for (const bad of [0, 1.5, GAME_VERSION + 1])
    assert.equal((await once(connect("host", "JKL234", undefined, bad), "close"))[0], 4009);
});

test("guests arriving together get unique IDs, scoped to their room", { timeout: 5000 }, async (t) => {
  const { connect } = await signaling(t);
  const first = connect("host"),
    second = connect("host", "ZYX234");
  await Promise.all([next(first), next(second)]);
  const messages = [];
  first.on("message", (raw) => messages.push(JSON.parse(raw.toString()).id));
  const otherHello = next(second);
  const guests = await Promise.all([
    next(connect("join")),
    next(connect("join")),
    next(connect("join", "ZYX234")),
  ]);
  assert.deepEqual(
    guests
      .slice(0, 2)
      .map((s) => s.id)
      .sort(),
    [2, 3],
  );
  assert.equal(guests[2].id, 2);
  assert.equal((await otherHello).id, 2);
  while (messages.length < 2) await once(first, "message");
  assert.deepEqual(messages.sort(), [2, 3]);
});

const sdp = "v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n";
const send = (ws, message) => ws.send(JSON.stringify(message));
async function negotiate(host, guest, id, term) {
  const generation = term ? { term } : {};
  const offer = { type: "offer", id, sdp, ...generation },
    answer = { type: "answer", id, sdp, ...generation };
  const getOffer = next(guest);
  send(host, offer);
  assert.deepEqual(await getOffer, offer);
  const getAnswer = next(host);
  send(guest, { ...answer, id: 999 });
  assert.deepEqual(await getAnswer, answer);
}
test(
  "TURN is issued once, to a negotiated pair only, and the room never relays gameplay",
  { timeout: 5000 },
  async (t) => {
    const { connect, calls } = await signaling(t, true);
    const host = connect("host");
    await next(host);
    const hello = next(host),
      guest = connect("join");
    for (const msg of await Promise.all([hello, next(guest)])) assert.equal(msg.turn, true);
    const otherHello = next(host),
      other = connect("join");
    await Promise.all([otherHello, next(other)]);
    const retry = { type: "turn", id: 2 };
    send(host, retry);
    send(guest, retry);
    await negotiate(host, guest, 2);
    assert.deepEqual(calls, []);
    const responses = [host, guest].map(async (ws) => JSON.parse((await once(ws, "message"))[0].toString()));
    send(guest, retry);
    send(other, retry);
    send(host, { type: "relay", id: 2 });
    send(host, { type: "packet", id: 2, chunk: '{"type":"step"}' });
    send(host, retry);
    send(host, retry);
    const expected = {
      ...retry,
      iceServers: [
        { urls: ["turn:turn.cloudflare.com:3478?transport=udp"], username: "short", credential: "temporary" },
      ],
    };
    for (const msg of await Promise.all(responses)) assert.deepEqual(msg, expected);
    await negotiate(host, guest, 2);
    send(host, retry);
    await negotiate(host, other, 3);
    assert.deepEqual(calls, [
      {
        url: "https://rtc.live.cloudflare.com/v1/turn/keys/test-id/credentials/generate-ice-servers",
        auth: "Bearer private-token",
        body: { ttl: 7200, customIdentifier: "block-and-horde" },
      },
    ]);
    const closed = once(guest, "close"),
      bye = next(host);
    for (let i = 0; i < 20; i++) send(guest, { type: "unknown" });
    assert.equal((await closed)[0], 4008);
    assert.deepEqual(await bye, { type: "bye", id: 2 });
  },
);
test("failed TURN setup closes only that guest without sharing keys", { timeout: 5000 }, async (t) => {
  const { connect, calls } = await signaling(t, "denied");
  const host = connect("host");
  await next(host);
  const hello = next(host),
    guest = connect("join");
  await Promise.all([hello, next(guest)]);
  await negotiate(host, guest, 2);
  const closed = once(guest, "close"),
    bye = next(host);
  send(host, { type: "turn", id: 2 });
  assert.equal((await closed)[0], 4010);
  assert.deepEqual(await bye, { type: "bye", id: 2 });
  assert.equal(calls.length, 1);
});

test(
  "only the coordinator can request a bounded helper restart or negotiate a TURN retry",
  { timeout: 5000 },
  async (t) => {
    const { connect, calls } = await signaling(t, true);
    const host = connect("host", undefined, undefined, 3);
    await next(host);
    assert.equal((await once(connect("join", undefined, undefined, 2), "close"))[0], 4009);
    const hello = next(host),
      guest = connect("join", undefined, undefined, 3);
    await Promise.all([hello, next(guest)]);
    const restart = { type: "restart", id: 2 };
    send(guest, restart);
    await negotiate(host, guest, 2);
    for (let n = 0; n < 3; n++) {
      const offer = next(host),
        setup = next(guest);
      send(host, restart);
      assert.equal((await offer).type, "hello");
      assert.equal((await setup).type, "restart");
      send(host, { type: "turn", id: 2 });
      await negotiate(host, guest, 2);
    }
    assert.deepEqual(calls, []);
    const last = next(host);
    send(host, restart);
    guest.close();
    assert.deepEqual(await last, { type: "bye", id: 2 });
  },
);

test(
  "host loss needs a majority, allows one winner and fences old terms across multiple handoffs",
  { timeout: 7000 },
  async (t) => {
    const { connect } = await signaling(t);
    const enter = (role) => connect(role, undefined, undefined, 3);
    const host = enter("host");
    await next(host);
    const guests = [];
    for (let n = 2; n <= 4; n++) {
      const hello = next(host),
        g = enter("join");
      await Promise.all([hello, next(g)]);
      await negotiate(host, g, n);
      const registered = next(g);
      // One old build in an otherwise current room must get a full copy.
      send(g, { type: "standby", compact: n !== 2 });
      assert.deepEqual(await registered, { type: "standby", id: n });
      guests.push(g);
    }
    const [a, b, c] = guests;
    const vacancies = guests.map(next);
    const won = [];
    for (const g of guests)
      g.on("message", (raw) => {
        const packet = JSON.parse(raw.toString());
        if (packet.type === "leader") won.push(packet);
      });
    host.close();
    for (const event of await Promise.all(vacancies))
      assert.deepEqual(event, { type: "vacant", id: 1, term: 1 });
    send(a, { type: "claim", term: 0, rank: 12 });
    send(a, { type: "claim", term: 1, rank: 15, revision: -1 });
    send(a, { type: "claim", term: 1, rank: 14, revision: 550 });
    send(a, { type: "claim", term: 1, rank: 15, revision: 900 });
    // Joining a room mid-vote cannot create a second owner or replace a vote.
    assert.equal((await once(enter("host"), "close"))[0], 4001);
    assert.equal((await once(enter("join"), "close"))[0], 4004);
    assert.equal(won.length, 0);
    const elected = guests.map(next);
    const hello = [];
    b.on("message", (raw) => {
      const p = JSON.parse(raw.toString());
      if (p.type === "hello") hello.push(p.id);
    });
    // The more recent copy wins even when its connection is less preferred.
    send(b, { type: "claim", term: 1, rank: 11, revision: 551 });
    for (const result of await Promise.all(elected)) {
      assert.equal(result.type, "leader");
      assert.equal(result.id, 3);
      assert.equal(result.term, 1);
    }
    while (hello.length < 2) await once(b, "message");
    assert.deepEqual(hello.sort(), [2, 4]);
    assert.deepEqual(won.find((p) => p.members).members.sort(), [2, 4]);
    assert.equal(won.find((p) => p.members).compact, false);
    send(c, { type: "claim", term: 1, rank: 15 });
    const offer = next(a);
    send(b, { type: "offer", id: 2, sdp });
    send(b, { type: "offer", id: 2, term: 1, sdp });
    assert.deepEqual(await offer, { type: "offer", id: 2, term: 1, sdp });
    const answer = next(b);
    send(a, { type: "answer", id: 4, term: 1, sdp });
    assert.deepEqual(await answer, { type: "answer", id: 2, term: 1, sdp });
    const incoming = next(b),
      late = enter("join");
    assert.equal((await incoming).id, 5);
    const ready = await next(late);
    assert.equal(ready.leader, 3);
    assert.equal(ready.term, 1);
    const bye = next(b);
    late.close();
    assert.equal((await bye).id, 5);
    assert.equal(won.length, 3);
    // One of the registered browsers disappears during the next election.
    const second = [a, c].map(next);
    b.close();
    for (const event of await Promise.all(second))
      assert.deepEqual(event, { type: "vacant", id: 3, term: 2 });
    const only = next(c);
    send(c, { type: "claim", term: 2, rank: 14 });
    a.close();
    assert.deepEqual(await only, { type: "leader", term: 2, id: 4, members: [], compact: true });
    const after = next(c),
      last = enter("join");
    assert.equal((await after).id, 6);
    assert.equal((await next(last)).leader, 4);
  },
);

async function registered(connect, host, code) {
  const hello = next(host);
  const guest = connect("join", code, undefined, GAME_VERSION);
  const ready = await next(guest);
  const arrival = await hello;
  assert.equal(arrival.id, ready.id);
  assert.equal(arrival.token, undefined);
  await negotiate(host, guest, ready.id);
  const registered = next(guest);
  send(guest, { type: "standby", compact: true });
  assert.equal((await registered).type, "standby");
  return { guest, ready };
}

test("only the current debug host can pass a live room and keep its seat", { timeout: 8000 }, async (t) => {
  const { connect } = await signaling(t);
  const normal = connect("host", "GAME23", undefined, GAME_VERSION);
  assert.equal((await next(normal)).debug, undefined);
  const { guest: plain } = await registered(connect, normal, "GAME23");
  const arrival = next(normal);
  send(normal, { type: "pass", id: 2, count: 2 });
  const extra = connect("join", "GAME23", undefined, GAME_VERSION, undefined, true);
  assert.equal((await next(extra)).debug, undefined);
  assert.equal((await arrival).type, "hello");
  plain.close(1000);

  const a = connect("host", "LAB234", undefined, GAME_VERSION, undefined, true);
  const first = await next(a);
  assert.ok(first.debug);
  const { guest: b, ready } = await registered(connect, a, "LAB234");
  assert.ok(ready.debug);
  const pass = { type: "pass", id: 2, count: 2 };
  const busy = next(a);
  send(b, pass);
  send(a, { ...pass, count: 3 });
  assert.equal((await busy).type, "busy");
  const ack = next(b);
  send(b, { type: "standby", compact: true, detach: true });
  assert.ok((await ack).detach);
  const notHere = next(a);
  send(a, pass);
  assert.equal((await notHere).type, "busy");
  const returning = next(a);
  const guest = connect("join", "LAB234", undefined, GAME_VERSION, ready.token);
  assert.equal((await next(guest)).type, "resumed");
  assert.equal((await returning).type, "return");
  const elected = next(guest),
    demoted = next(a);
  send(a, pass);
  assert.deepEqual(await elected, { type: "leader", term: 1, id: 2, members: [1], compact: true });
  assert.equal((await demoted).id, 2);
  await negotiate(guest, a, 1, 1);
  const done = next(a);
  send(a, { type: "standby", term: 1, compact: true, detach: true });
  assert.ok((await done).detach);
  const woke = next(guest);
  const back = connect("join", "LAB234", undefined, GAME_VERSION, first.token);
  const seat = await next(back);
  assert.equal(seat.id, 1);
  assert.equal(seat.leader, 2);
  assert.equal((await woke).id, 1);
  const lead = next(back),
    becomeGuest = next(guest);
  send(guest, { ...pass, id: 1, term: 1 });
  assert.deepEqual(await lead, { type: "leader", term: 2, id: 1, members: [2], compact: true });
  assert.equal((await becomeGuest).term, 2);
});

test(
  "a detached guest keeps a private seat until the owner reports a WebRTC departure",
  { timeout: 6000 },
  async (t) => {
    const { connect } = await signaling(t);
    const enter = (role, token) => connect(role, undefined, undefined, GAME_VERSION, token);
    const detach = async (socket) => {
      const ack = next(socket),
        gone = once(socket, "close");
      send(socket, { type: "standby", compact: true, detach: true });
      assert.deepEqual(await ack, { type: "standby", id: 2, detach: true });
      assert.equal((await gone)[0], 1000);
    };
    const owner = enter("host"),
      start = await next(owner);
    const { guest, ready } = await registered(connect, owner);
    await detach(guest);
    // A restart racing a sleeping guest must not turn into a departure.
    const ack = next(owner);
    send(owner, { type: "restart", id: 2 });
    send(owner, { type: "pulse" });
    assert.deepEqual(await ack, { type: "alive" });
    const down = once(owner, "close");
    owner.close();
    await down;
    const host = enter("host", start.token);
    assert.deepEqual((await next(host)).members, [2]);
    assert.equal((await once(enter("host", ready.token), "close"))[0], 4012);
    assert.equal((await once(enter("join", crypto.randomUUID()), "close"))[0], 4012);
    const notice = next(host);
    const returned = enter("join", ready.token);
    assert.equal((await next(returned)).id, 2);
    assert.deepEqual(await notice, { type: "return", id: 2 });
    assert.equal((await once(enter("join", ready.token), "close"))[0], 4012);
    await detach(returned);
    const flushed = next(host);
    send(host, { type: "release", id: 2 });
    send(host, { type: "pulse" });
    assert.deepEqual(await flushed, { type: "alive" });
    assert.equal((await once(enter("join", ready.token), "close"))[0], 4012);
  },
);

test("a guest can finish setup while host signaling is reconnecting", { timeout: 5000 }, async (t) => {
  const { connect } = await signaling(t);
  const enter = (role, token) => connect(role, undefined, undefined, GAME_VERSION, token);
  const host = enter("host");
  const start = await next(host);
  const hello = next(host);
  const guest = enter("join");
  const ready = await next(guest);
  assert.equal((await hello).id, ready.id);
  await negotiate(host, guest, ready.id);
  const down = once(host, "close");
  host.close();
  await down;
  const gone = once(guest, "close");
  const ack = next(guest);
  send(guest, { type: "standby", compact: true, detach: true });
  assert.deepEqual(await ack, { type: "standby", id: ready.id, detach: true });
  assert.equal((await gone)[0], 1000);
  assert.deepEqual((await next(enter("host", start.token))).members, [ready.id]);
});

test(
  "the host at game over inherits the run and only one finish is accepted",
  { timeout: 8000 },
  async (t) => {
    const { connect, worker, origin } = await signaling(t);
    const db = await scoreDatabase(worker);
    const host = connect("host", undefined, undefined, GAME_VERSION);
    await next(host);
    const { guest } = await registered(connect, host);
    const score = { wave: 1, kills: 5, ticks: 60, roster: [[2, "New host"]] };
    send(host, { type: "begin" });
    send(guest, { type: "finish", score, request: 1 });
    const vacancy = next(guest);
    host.close(1000, "leave");
    assert.equal((await vacancy).type, "vacant");
    const election = next(guest);
    send(guest, { type: "claim", term: 1, rank: 7, revision: 30, playing: true });
    assert.equal((await election).type, "leader");
    const receipt = next(guest);
    send(guest, { type: "finish", term: 0, request: 2, score });
    send(guest, { type: "finish", term: 1, request: 3, score });
    send(guest, { type: "finish", term: 1, request: 4, score: { ...score, kills: 17 } });
    assert.deepEqual(await receipt, { type: "ranked", request: 3, term: 1, place: 1 });
    const rows = async () => (await fetch(origin + "/api/leaderboard")).json();
    assert.deepEqual(await rows(), [{ host: "New host", wave: 1, players: 1, kills: 5, seconds: 2 }]);
    const again = next(guest);
    send(guest, { type: "begin", term: 1 });
    send(guest, { type: "finish", term: 1, request: 5, score: { ...score, kills: 12 } });
    assert.equal((await again).place, 1);
    assert.deepEqual(
      (await rows()).map((g) => g.kills),
      [12, 5],
    );
    assert.equal(await db.prepare("SELECT count(DISTINCT run) as n FROM games").first("n"), 2);
  },
);

test("a host's exit is provisional until the room empties", { timeout: 8000 }, async (t) => {
  const { connect, worker } = await signaling(t);
  const db = await scoreDatabase(worker);
  const rows = async () => (await db.prepare("SELECT host, players, kills FROM games").all()).results;
  const first = connect("host", undefined, undefined, GAME_VERSION);
  const { token } = await next(first);
  const score = { wave: 1, kills: 1, ticks: 50, roster: [[1, "First"]] };
  send(first, { type: "begin" });
  send(first, { type: "departure", score });
  first.close(1000, "refresh");
  await once(first, "close");
  const host = connect("host", undefined, undefined, GAME_VERSION, token, false, true);
  assert.equal((await next(host)).type, "resumed");
  const { guest } = await registered(connect, host);
  send(guest, { type: "departure", score: { ...score, roster: [[2, "Guest"]] } });
  send(host, { type: "departure", score });
  const vacancy = next(guest);
  host.close(1000, "leave");
  assert.equal((await vacancy).type, "vacant");
  const election = next(guest);
  send(guest, { type: "claim", term: 1, rank: 7, revision: 30, playing: true });
  assert.equal((await election).type, "leader");
  assert.deepEqual(await rows(), []);
  const exit = { type: "departure", term: 1, score: { ...score, roster: [[2, "Last"]], kills: 3 } };
  send(guest, exit);
  send(guest, exit);
  guest.close(1000, "leave");
  await once(guest, "close");
  for (let i = 0; i < 80 && !(await rows()).length; i++) await delay(25);
  assert.deepEqual(await rows(), [{ host: "Last", players: 1, kills: 3 }]);
});

test("reloading, cancelling a departure or starting over discards a pending room result", async (t) => {
  const { connect, worker } = await signaling(t);
  const db = await scoreDatabase(worker);
  const score = { wave: 1, kills: 5, ticks: 60, roster: [[1, "Early"]] };
  for (const code of ["RELOAD", "CANCEL", "REPLAY"]) {
    let host = connect("host", code, undefined, GAME_VERSION);
    const { token } = await next(host);
    send(host, { type: "begin" });
    send(host, { type: "departure", score });
    if (code === "RELOAD") {
      host.close(1000, "refresh");
      await once(host, "close");
      host = connect("host", code, undefined, GAME_VERSION, token, false, true);
      assert.equal((await next(host)).type, "resumed");
    } else send(host, { type: code === "CANCEL" ? "departure" : "begin" });
    send(host, { type: "departure", term: 8, score });
    send(host, { type: "departure", score: { ...score, roster: [[2, "Other"]] } });
    host.close(1000, "leave");
    await once(host, "close");
  }
  assert.equal(await db.prepare("SELECT count(*) as n FROM games").first("n"), 0);
});

test("the final host's score survives everyone closing during an election", { timeout: 8000 }, async (t) => {
  const { connect, worker } = await signaling(t);
  const db = await scoreDatabase(worker);
  const host = connect("host", undefined, undefined, GAME_VERSION);
  await next(host);
  const { guest } = await registered(connect, host);
  send(host, { type: "begin" });
  send(host, { type: "departure", score: { wave: 1, kills: 12, ticks: 70, roster: [[1, "Last host"]] } });
  const vacancy = next(guest);
  host.close(1000, "leave");
  assert.equal((await vacancy).type, "vacant");
  const result = () => db.prepare("SELECT host, kills FROM games").first();
  assert.equal(await result(), null);
  guest.close(1000, "leave");
  await once(guest, "close");
  for (let i = 0; i < 80 && !(await result()); i++) await delay(25);
  assert.deepEqual(await result(), { host: "Last host", kills: 12 });
});

test("debug games cannot publish scores", async (t) => {
  const { connect, worker } = await signaling(t);
  const db = await scoreDatabase(worker);
  const host = connect("host", "LAB234", undefined, GAME_VERSION, undefined, true);
  assert.equal((await next(host)).debug, true);
  const seen = next(host);
  send(host, { type: "begin" });
  send(host, { type: "departure", score: { wave: 1, kills: 1, ticks: 60, roster: [[1, "Debug"]] } });
  send(host, { type: "finish", request: 1, score: { wave: 1, kills: 1, ticks: 60, roster: [[1, "Debug"]] } });
  send(host, { type: "pulse" });
  assert.equal((await seen).type, "alive");
  host.close(1000, "leave");
  await once(host, "close");
  assert.equal(await db.prepare("SELECT count(*) as n FROM games").first("n"), 0);
});

test(
  "a refreshing host returns as a guest with the same seat and cannot reclaim authority",
  { timeout: 6000 },
  async (t) => {
    const { connect, worker } = await signaling(t);
    const db = await scoreDatabase(worker);
    const first = connect("host", undefined, undefined, GAME_VERSION);
    const { token } = await next(first);
    const { guest } = await registered(connect, first);
    send(first, { type: "begin" });
    const vacancy = next(guest);
    first.close(1000, "rejoin");
    assert.equal((await vacancy).type, "vacant");
    const claim = (role, key = token) => connect(role, undefined, undefined, GAME_VERSION, key, false, true);
    assert.equal((await once(claim("join"), "close"))[0], 4004, "hold the seat during the election");
    const promotion = next(guest);
    send(guest, { type: "claim", term: 1, rank: 7, revision: 40, playing: true });
    assert.deepEqual(await promotion, {
      type: "leader",
      term: 1,
      id: 2,
      members: [],
      returning: 1,
      compact: true,
    });
    assert.equal((await once(claim("host"), "close"))[0], 4012);
    assert.equal((await once(claim("join", crypto.randomUUID()), "close"))[0], 4012);
    const announcement = next(guest);
    const back = claim("join");
    const resumed = await next(back);
    assert.equal(resumed.id, 1);
    assert.equal(resumed.leader, 2);
    assert.deepEqual(await announcement, { type: "return", term: 1, id: 1, reload: true });
    assert.equal((await once(claim("join"), "close"))[0], 4012);
    const a = next(back),
      b = next(guest);
    send(guest, { type: "restart", term: 1, id: 1 });
    assert.equal((await a).type, "restart");
    assert.equal((await b).type, "hello");
    await negotiate(guest, back, 1, 1);
    const detached = once(back, "close");
    send(back, { type: "standby", term: 1, compact: true, detach: true });
    await detached;
    const ranked = next(guest);
    send(guest, {
      type: "finish",
      term: 1,
      request: 1,
      score: {
        wave: 1,
        kills: 5,
        ticks: 60,
        roster: [
          [2, "Next"],
          [1, "First"],
        ],
      },
    });
    assert.equal((await ranked).place, 1);
    assert.deepEqual(await db.prepare("SELECT host,players FROM games").first(), {
      host: "Next",
      players: 2,
    });
  },
);

test("the last guest can elect itself after every setup socket has closed", { timeout: 5000 }, async (t) => {
  const { connect } = await signaling(t);
  const host = connect("host", undefined, undefined, GAME_VERSION);
  await next(host);
  const { guest, ready } = await registered(connect, host);
  const gone = once(guest, "close");
  send(guest, { type: "standby", compact: true, detach: true });
  await gone;
  const down = once(host, "close");
  host.close(1000, "leave");
  await down;
  assert.equal((await once(connect("host", undefined, undefined, GAME_VERSION), "close"))[0], 4001);
  const back = connect("join", undefined, undefined, GAME_VERSION, ready.token);
  const received = [];
  back.on("message", (data) => received.push(JSON.parse(data)));
  while (received.length < 2) await once(back, "message");
  assert.deepEqual(
    received.map((m) => m.type),
    ["resumed", "vacant"],
  );
  const won = next(back);
  send(back, { type: "claim", term: 1, rank: 7, revision: 15, playing: true });
  assert.deepEqual(await won, { type: "leader", id: 2, term: 1, compact: true, members: [] });
});

test(
  "only the correct browser can restore a temporary loss of signaling, including after election",
  { timeout: 10000 },
  async (t) => {
    const { connect } = await signaling(t);
    const enter = (role, token, code = "UTH234") => connect(role, code, undefined, GAME_VERSION, token);
    const host = enter("host"),
      start = await next(host);
    const { guest, ready } = await registered(connect, host);
    assert.ok(start.token && ready.token && start.token !== ready.token);
    const pong = next(host);
    send(host, { type: "pulse" });
    assert.deepEqual(await pong, { type: "alive" });
    const check = next(host);
    send(guest, { type: "suspect", id: 55 });
    assert.deepEqual(await check, { type: "check", id: 2 });
    const down = once(host, "close");
    host.close();
    await down;
    assert.equal((await once(enter("host"), "close"))[0], 4001);
    assert.equal((await once(enter("join"), "close"))[1].toString(), "Changing host");
    for (const [role, key, code] of [
      ["join", start.token],
      ["host", ready.token],
      ["host", start.token, "ABC234"],
      ["host", crypto.randomUUID()],
    ])
      assert.equal((await once(enter(role, key, code), "close"))[0], 4012);
    const back = enter("host", start.token);
    assert.deepEqual(await next(back), {
      type: "resumed",
      id: 1,
      leader: 1,
      members: [2],
      token: start.token,
    });
    assert.equal((await once(enter("host", start.token), "close"))[0], 4012);
    const lost = once(guest, "close");
    guest.close();
    await lost;
    const notice = next(back);
    const again = enter("join", ready.token);
    assert.deepEqual(await next(again), {
      type: "resumed",
      id: 2,
      leader: 1,
      standby: true,
      token: ready.token,
    });
    assert.deepEqual(await notice, { type: "return", id: 2 });
    const vacant = next(again);
    back.close(1000, "leave");
    assert.equal((await vacant).type, "vacant");
    const elected = next(again);
    send(again, { type: "claim", term: 1, playing: true, rank: 7, revision: 1 });
    assert.equal((await elected).id, 2);
    const gap = once(again, "close");
    again.close();
    await gap;
    const newHost = enter("host", ready.token);
    assert.deepEqual(await next(newHost), {
      type: "resumed",
      id: 2,
      leader: 2,
      term: 1,
      members: [],
      token: ready.token,
    });
    const hello = next(newHost);
    const third = enter("join");
    assert.equal((await next(third)).leader, 2);
    assert.equal((await hello).id, 3);
  },
);

test(
  "lobby votes cannot beat an active copy and unfinished joins keep the compact handoff",
  { timeout: 8000 },
  async (t) => {
    const { connect } = await signaling(t);
    const host = connect("host", undefined, undefined, GAME_VERSION);
    await next(host);
    const peers = [];
    for (let i = 0; i < 3; i++) peers.push((await registered(connect, host)).guest);
    const hello = next(host);
    const pending = connect("join", undefined, undefined, GAME_VERSION);
    await Promise.all([hello, next(pending)]);
    const votes = peers.map(next);
    host.close(1000, "leave");
    await Promise.all(votes);
    const results = [...peers, pending].map(next);
    for (const guest of peers.slice(0, 2))
      send(guest, { type: "claim", rank: 15, term: 1, playing: false, revision: 900 });
    await new Promise((resolve) => setTimeout(resolve, 80));
    send(peers[2], { type: "claim", rank: 1, term: 1, playing: true, revision: 1 });
    const newOwners = await Promise.all(results);
    for (const elected of newOwners) assert.equal(elected.id, 4);
    assert.equal(newOwners[2].compact, true);
    assert.deepEqual(newOwners[2].members.sort(), [2, 3]);
  },
);

test(
  "a sleeping socket cannot veto the sole available game copy after the old owner left",
  { timeout: 7500 },
  async (t) => {
    const { connect } = await signaling(t);
    const host = connect("host", undefined, undefined, GAME_VERSION);
    await next(host);
    const a = (await registered(connect, host)).guest,
      b = (await registered(connect, host)).guest;
    const votes = [a, b].map(next);
    host.close(1000, "leave");
    await Promise.all(votes);
    const leaders = [a, b].map(next);
    send(a, { type: "claim", rank: 10, term: 1, playing: true });
    for (const elected of await Promise.all(leaders)) assert.equal(elected.id, 2);
  },
);

test(
  "five successful relay reconnects reuse the same grant without sharing it with another guest",
  { timeout: 8000 },
  async (t) => {
    const { connect, calls } = await signaling(t, true);
    const host = connect("host", undefined, undefined, GAME_VERSION);
    await next(host);
    const grant = async (ws) => {
      const [frame] = await once(ws, "message");
      const result = JSON.parse(frame);
      assert.equal(result.type, "turn");
      return result.iceServers[0].credential;
    };
    const hello = next(host),
      guest = connect("join", undefined, undefined, GAME_VERSION);
    const [, ready] = await Promise.all([hello, next(guest)]);
    for (let n = 0; n < 6; n++) {
      // Stay below the independent service flood limit even in the emulator.
      if (n === 3) await new Promise((resolve) => setTimeout(resolve, 2010));
      if (n) {
        const setup = [host, guest].map(next);
        send(host, { type: "restart", id: 2 });
        const [offer, reset] = await Promise.all(setup);
        assert.equal(offer.type, "hello");
        assert.equal(reset.type, "restart");
      }
      await negotiate(host, guest, 2);
      const relay = [host, guest].map(grant);
      send(host, { type: "turn", id: 2 });
      assert.deepEqual(await Promise.all(relay), ["temporary", "temporary"]);
      await negotiate(host, guest, 2);
      const ok = next(guest);
      send(guest, { type: "standby", compact: true });
      assert.equal((await ok).type, "standby");
    }
    assert.equal(calls.length, 1);
    // Completing a relayed setup also lets the guest close signaling.
    // Returning for recovery reuses its seat without issuing a new grant.
    const gone = once(guest, "close");
    const ack = next(guest);
    send(guest, { type: "standby", compact: true, detach: true });
    assert.equal((await ack).detach, true);
    assert.equal((await gone)[0], 1000);
    const notice = next(host);
    const back = connect("join", undefined, undefined, GAME_VERSION, ready.token);
    assert.equal((await next(back)).id, ready.id);
    assert.deepEqual(await notice, { type: "return", id: ready.id });
    assert.equal(calls.length, 1);
    const { guest: other } = await registered(connect, host);
    const second = [host, other].map(grant);
    send(host, { type: "turn", id: 3 });
    assert.deepEqual(await Promise.all(second), ["separate", "separate"]);
    assert.equal(calls.length, 2);
  },
);

test(
  "version 4 rooms retain their original setup and handoff without the new browser protocol",
  { timeout: 5000 },
  async (t) => {
    const { connect } = await signaling(t);
    const old = (role) => connect(role, "OLD234", undefined, 4);
    const host = old("host");
    assert.deepEqual(await next(host), { type: "ready", id: 1 });
    const hello = next(host),
      survivor = old("join");
    assert.equal((await next(survivor)).token, undefined);
    assert.equal((await hello).id, 2);
    await negotiate(host, survivor, 2);
    const registered = next(survivor);
    send(survivor, { type: "standby", compact: true });
    assert.equal((await registered).type, "standby");
    assert.equal((await once(connect("join", "OLD234", undefined, GAME_VERSION), "close"))[0], 4009);
    const election = next(survivor);
    host.close();
    assert.deepEqual(await election, { type: "vacant", id: 1, term: 1 });
    const elected = next(survivor);
    send(survivor, { type: "claim", term: 1, rank: 11, revision: 444 });
    assert.deepEqual(await elected, { type: "leader", term: 1, id: 2, members: [], compact: true });
    const late = old("join");
    const ready = await next(late);
    assert.equal(ready.id, 3);
    assert.equal(ready.leader, 2);
    assert.equal(ready.term, 1);
  },
);
