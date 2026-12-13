// Runs inside a Playwright page. Delays real sends, preserving delivery order.
export function instrument({ relay, rtt, jitter, audio, stall = 0 }) {
  if (!audio) localStorage.setItem("bh-mute", "yes");
  if (relay) {
    const Peer = window.RTCPeerConnection;
    window.RTCPeerConnection = class extends Peer {
      constructor(options) {
        super({ ...options, iceTransportPolicy: "relay" });
      }
    };
  }
  window.bytes = { direct: 0, socket: 0, maxQueue: 0, observation: 0, delayed: 0 };
  for (const [type, proto] of [
    ["direct", RTCDataChannel.prototype],
    ["socket", WebSocket.prototype],
  ]) {
    const send = proto.send;
    const delivery = new WeakMap();
    let serial = 0;
    proto.send = function (data) {
      const length = typeof data === "string" ? data.length : data.byteLength;
      const observation =
        typeof data === "string" && /^(?:@\d+:)?\{"type":"(?:areas|load|gossip)"/.test(data);
      if (observation) bytes.observation += length;
      bytes[type] += length;
      bytes.maxQueue = Math.max(bytes.maxQueue, this.bufferedAmount);
      if (type === "socket" || !(rtt || jitter || stall)) return send.call(this, data);
      // Each connection has its own seeded stream. Optional reports and
      // scheduling work on another channel cannot advance game jitter.
      let state = delivery.get(this);
      if (!state) {
        state = { queue: [], random: 17 + ++serial * 97, other: 23 };
        delivery.set(this, state);
      }
      const { queue } = state;
      const value = observation
        ? (state.other = (Math.imul(state.other, 1664525) + 1013904223) >>> 0)
        : (state.random = (Math.imul(state.random, 1664525) + 1013904223) >>> 0);
      const now = performance.now();
      // Delay one game packet every 2.2 seconds from the first binary
      // send. Do not rely on hitting a narrow wall-clock window by chance.
      let blocked = 0;
      if (stall && typeof data !== "string") {
        state.due ??= now + 2200;
        if (now >= state.due) {
          blocked = stall;
          bytes.delayed++;
          do state.due += 2200;
          while (state.due <= now);
        }
      }
      const when = Math.max(now, now + rtt / 2 + jitter * ((2 * value) / 2 ** 32 - 1) + blocked);
      queue.push({ data, when });
      if (queue.length > 1) return;
      const flush = () => {
        while (queue.length && queue[0].when <= performance.now()) {
          const item = queue.shift();
          if (this.readyState === "open") send.call(this, item.data);
        }
        if (queue.length) setTimeout(flush, Math.ceil(queue[0].when - performance.now()));
      };
      setTimeout(flush, Math.ceil(when - now));
    };
  }
}
