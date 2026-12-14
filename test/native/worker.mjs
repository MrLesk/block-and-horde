// Optional local load generator. Uses the same Room, input codec and prediction
// as browser peers, with a native WebRTC implementation and no browser UI.
import { RTCDataChannel, RTCPeerConnection } from "node-datachannel/polyfill";
import { WebSocket } from "ws";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
import { checkTransport, watchTransport } from "./coverage.mjs";
import { browserTimers } from "./timers.mjs";
import { instrument } from "../rtc.mjs";
import { inspectGroup } from "../region-group.mjs";
const url = new URL(process.argv[2]);
assert.equal(url.hostname, "127.0.0.1");
// Confine the native driver to this computer. The loopback interface can
// carry larger packets for the older transport test. Areas also send
// large peer-to-browser images, so keep WebRTC's default MTU for those.
class LoopbackConnection extends RTCPeerConnection {
  constructor(options) {
    super({ ...options, bindAddress: "127.0.0.1", ...(process.argv[3] === "regions" ? {} : { mtu: 4000 }) });
  }
}
const timers = browserTimers();
Object.assign(globalThis, {
  RTCDataChannel,
  RTCPeerConnection: LoopbackConnection,
  WebSocket,
  window: Object.assign(Object.create(globalThis), { setTimeout: timers.setTimeout }),
  document: { hidden: false },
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
// A busy batch of data-channel callbacks can also delay local controls
// during an area run. Check the same real deadlines between callbacks.
if (process.argv[3] === "regions") {
  const { rtt = 0, jitter = 0, stall = 0 } = JSON.parse(process.argv[4] ?? "{}");
  if (rtt || jitter || stall) instrument({ relay: false, rtt, jitter, stall, audio: true });
  const dispatch = RTCDataChannel.prototype.dispatchEvent;
  RTCDataChannel.prototype.dispatchEvent = function (event) {
    const result = dispatch.call(this, event);
    if (event.type === "message") sampleDuePeers();
    return result;
  };
}
process.on("disconnect", () => process.exit(0));
process.on("message", async ({ op, id, code, n, transportOnly, tick, layout, action, target }) => {
  try {
    const start = Date.now();
    if (op === "regions") {
      process.send({ id, rows: await inspectGroup({ action, target }) });
    } else if (op === "add") {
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
