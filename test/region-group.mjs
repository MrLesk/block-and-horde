// Same code runs inside a Playwright page or an optional native process.
// Keep this function self-contained. No user-supplied code is evaluated.
export async function inspectGroup({ action, target }) {
  const peers = window.peers;
  switch (action) {
    case "ready":
    case "settled": {
      const end = Date.now() + 25000;
      const ready = (p) =>
        action === "ready"
          ? p.ready && p.room.registered
          : p.room.regions.paused && p.room.regions.runtime?.settled;
      while (!peers.every(ready)) {
        const issue = peers.find((p) => p.failure);
        if (issue) throw Error("Peer " + issue.room.id + " failed " + issue.failure);
        if (Date.now() > end)
          throw Error(
            "Waiting for " +
              action +
              " on " +
              peers
                .filter((p) => !ready(p))
                .map((p) => p.room.id)
                .join(", "),
          );
        await new Promise((resolve) => setTimeout(resolve, 30));
      }
      return true;
    }
    case "begin":
    case "read":
      if (action === "begin") window.bytes?.late?.fill(0);
      return peers.map((p, index) => {
        if (action === "begin") p.inputs.reset();
        const a = p.room.regions,
          g = a.runtime;
        return {
          id: p.room.id,
          delayedByDriver: window.bytes?.injected ?? 0,
          heldByDriver: window.bytes?.delayed ?? 0,
          late: index === 0 && action === "read" ? window.bytes?.late : undefined,
          stage: a.phase,
          worker: g?.worker,
          thread: !!g?.thread,
          tick: p.game?.w.tick,
          frames: g?.stats.frames,
          room: p.room.gameBytesSent,
          view: p.game?.w.players.length,
          epoch: a.epoch,
          time: performance.now(),
          steps: g?.stats.steps,
          stalls: g?.stats.stalls,
          packets: a.links?.stats.packets,
          buffer: a.links?.stats.peak,
          published: g?.committedTick,
          traffic: g?.stats.sentBytes,
          bytes: a.links?.stats.bytes,
          received: a.links?.stats.incoming,
          window: g?.stats.peakWindow,
          reused: a.links?.stats.reused,
          registered: p.room.registered,
          ack: p.inputs.read(),
          failure: p.failure,
          faults: a.stats.failures,
          lastFault: a.stats.reason,
        };
      });
    case "copies":
      return (
        await Promise.all(
          peers.map(async (p) => {
            const r = p.room?.regions.runtime;
            if (r?.audit)
              return (await r.audit()).copies.map((c) => ({ ...c, worker: r.worker, settled: r.settled }));
            return (
              r?.statuses.map(([area, index]) => ({
                area,
                index,
                worker: r.worker,
                settled: r.settled,
                data: r.copy(area),
              })) ?? []
            );
          }),
        )
      ).flat();
    case "abrupt":
    case "exit": {
      const i = peers.findIndex((p) => p.room.id === target);
      if (i < 0) return false;
      const room = peers[i].room;
      if (action === "abrupt") {
        // The entire page remains alive for other independent peers.
        // Cut this player's links before its normal exit can be sent.
        for (const link of room.peers.values()) link.pc.close();
        room.regions.links?.close();
      }
      room.close();
      peers.splice(i, 1);
      return true;
    }
    default:
      throw Error("Unknown request");
  }
}
