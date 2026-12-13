// Optional local load generator. Uses the same Room, input codec and prediction
// as browser peers, with a native WebRTC implementation and no browser UI.
import { RTCPeerConnection } from "node-datachannel/polyfill";
import { WebSocket } from "ws";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
import { checkTransport, watchTransport } from "./coverage.mjs";
import { browserTimers } from "./timers.mjs";
const url = new URL(process.argv[2]);
assert.equal(url.hostname, "127.0.0.1");
// Confine the native driver to this computer. The loopback interface can
// carry larger packets, reducing fragmentation across thousands of sockets.
// Browser connections and public TURN trials keep their usual settings.
class LoopbackConnection extends RTCPeerConnection {
  constructor(options) {
    super({ ...options, bindAddress: "127.0.0.1", mtu: 4000 });
  }
}
const timers = browserTimers();
Object.assign(globalThis, {
  RTCPeerConnection: LoopbackConnection,
  WebSocket,
  window: Object.assign(Object.create(globalThis), { setTimeout: timers.setTimeout }),
  clearTimeout: timers.clearTimeout,
  location: url,
  __SIGNAL__: "",
  __STUN__: "",
});
await import("../load-peer.ts");
const { addPeers, peers, peerResults } = window;
const monitors = new Map();
let lastCheck = 0;
// Large groups of native callbacks can delay the normal 8 ms timer. Check
// the same wall clock during delivery, too. Each peer still enforces its
// own 30 Hz deadline. Never invent or backdate missing commands.
function sampleDuePeers() {
  const now = performance.now();
  if (now - lastCheck < 4) return;
  lastCheck = now;
  timers.check(now);
  for (const p of peers) p.sample(now);
}
process.on("disconnect", () => process.exit(0));
process.on("message", async ({ op, id, code, n, transportOnly, tick, layout }) => {
  try {
    const start = Date.now();
    if (op === "add") {
      const first = peers.length;
      addPeers(code, n, transportOnly, layout);
      if (transportOnly)
        for (const p of peers.slice(first)) monitors.set(p, watchTransport(p, sampleDuePeers));
      while (!peers.every((p) => p.ready || p.failure) && Date.now() - start < 30000) await delay(50);
      const failures = peers.filter((p) => p.failure || !p.ready);
      if (failures.length)
        throw Error(
          failures.length +
            " failed connections for " +
            failures
              .slice(0, 5)
              .map((x) => x.room.id)
              .join(", ") +
            ": " +
            (failures[0].failure || "timeout"),
        );
      process.send({ id });
    } else if (op === "collect") {
      while (
        !peers.every((p) => p.failure || (p.tick ?? p.game?.w.tick) === tick) &&
        Date.now() - start < 10000
      )
        await delay(30);
      const rows = peerResults();
      const errors = [];
      for (const [i, row] of rows.entries()) {
        const stats = monitors.get(peers[i]);
        if (!stats) continue;
        Object.assign(row, stats());
        const issue = checkTransport(row);
        if (issue) {
          row.failure ||= issue;
          errors.push(issue);
        }
      }
      if (errors.length) console.error("Insufficient load from", errors.length, "native clients.", errors[0]);
      process.send({ id, rows });
    }
  } catch (e) {
    process.send({ id, error: e.message });
  }
});
