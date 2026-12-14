// Runs inside a Playwright page or a local native WebRTC test process.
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
  const bytes = (window.bytes = {
    direct: 0,
    socket: 0,
    maxQueue: 0,
    observation: 0,
    delayed: 0,
    injected: 0,
    late: Array(251).fill(0),
  });
  // The native driver also services browser timeouts between WebRTC
  // callbacks. Both paths use the same deadline and real clock.
  const schedule = window.setTimeout?.bind(window) ?? setTimeout;
  // Many peers can share a page. A timer per queued packet can overload
  // the test driver. Keep one real timer and group sends by their next
  // whole-millisecond deadline. Never send earlier than requested.
  const scheduled = new Map(),
    order = [];
  let timer;
  function arm() {
    clearTimeout(timer);
    if (order.length) timer = schedule(flush, Math.max(0, Math.ceil(order[0] - performance.now())));
  }
  function flush() {
    const now = performance.now();
    while (order.length && order[0] <= now) {
      const when = order.shift();
      const batch = scheduled.get(when);
      scheduled.delete(when);
      for (const { channel, data, send } of batch) {
        if (channel.readyState === "open") {
          bytes.late[Math.min(250, Math.max(0, Math.floor(performance.now() - when)))]++;
          send.call(channel, data);
          bytes.injected++;
        }
      }
    }
    arm();
  }
  function enqueue(when, entry) {
    const found = scheduled.get(when);
    if (found) {
      found.push(entry);
      return;
    }
    scheduled.set(when, [entry]);
    let i = order.length;
    while (i && order[i - 1] > when) i--;
    order.splice(i, 0, when);
    if (!i) arm();
  }
  for (const [type, proto] of [
    ["direct", RTCDataChannel.prototype],
    ["socket", WebSocket.prototype],
  ]) {
    const send = proto.send;
    const delivery = new WeakMap();
    let serial = 0;
    if (type === "direct" && (rtt || jitter || stall) && proto.close) {
      // The simulated network holds bytes outside the native channel.
      // Let an explicit, orderly close drain them like WebRTC does.
      const close = proto.close;
      proto.close = function () {
        const left = (delivery.get(this)?.last ?? 0) - performance.now();
        if (left > 0) schedule(() => close.call(this), Math.ceil(left) + 2);
        else close.call(this);
      };
    }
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
        state = { last: 0, random: 17 + ++serial * 97, other: 23 };
        delivery.set(this, state);
      }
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
      // A stalled message holds only later messages on this channel.
      // Equal deadlines preserve insertion order within the batch.
      state.last = Math.max(state.last, Math.ceil(when));
      enqueue(state.last, { channel: this, data, send });
    };
  }
}
