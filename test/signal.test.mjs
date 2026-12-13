import { test } from "node:test";
import { once } from "node:events";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { WebSocket } from "ws";
import { attachSignal } from "../scripts/signal.mjs";

test(
  "room setup routes one offer and answer per connection and ignores game messages",
  { timeout: 3000 },
  async (t) => {
    const server = createServer();
    const hub = attachSignal(server);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => {
      for (const socket of hub.clients) socket.terminate();
      hub.close();
      server.close();
    });
    const connect = (role, code = "ABC234") =>
      new WebSocket("ws://127.0.0.1:" + server.address().port + "/signal?room=" + code + "&role=" + role);
    const next = async (socket) => JSON.parse((await once(socket, "message"))[0].toString());
    const host = connect("host");
    assert.deepEqual(await next(host), { type: "ready", id: 1 });
    assert.equal((await once(connect("host"), "close"))[0], 4001);
    assert.equal((await once(connect("join", "ABC235"), "close"))[0], 4004);
    const hello = next(host),
      guest = connect("join");
    assert.deepEqual(await next(guest), { type: "ready", id: 2 });
    assert.deepEqual(await hello, { type: "hello", id: 2 });
    const sdp = "v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n";
    const offer = { type: "offer", id: 2, sdp },
      answer = { type: "answer", id: 2, sdp };
    const incoming = next(guest);
    host.send(JSON.stringify({ type: "state", id: 2, players: [] }));
    host.send(JSON.stringify({ ...offer, sdp: "not a description" }));
    host.send(JSON.stringify({ ...offer, extra: 99 }));
    assert.deepEqual(await incoming, offer);
    const response = next(host);
    guest.send(JSON.stringify({ type: "input", command: {} }));
    guest.send(JSON.stringify({ ...answer, id: 9 }));
    assert.deepEqual(await response, answer);
    const bye = next(host);
    guest.send(JSON.stringify(answer));
    guest.close();
    assert.deepEqual(await bye, { type: "bye", id: 2 });
  },
);
