import { artReady } from "../src/actor-sheet.ts";
import { Arena } from "../src/render.ts";
import { Game, HZ } from "../src/game.ts";
import { Prediction } from "../src/prediction.ts";
import { Runtime } from "../src/regions/runtime.ts";
import { Directory, type Layout } from "../src/regions/layout.ts";
import { Packets, collectCandidates } from "../src/regions/links.ts";
import type { Copy } from "../src/regions/state.ts";
import { driveCommand, type Layout as Pattern } from "./workload.ts";

type Packet = [number, string];
type Recording = {
  id: number;
  worker: number;
  role: string;
  opening?: Copy;
  inputs: Packet[][];
  outputs: Packet[][];
};
type Test = { trace: Recording; layout: Layout; mode: Pattern };
type Bytes = Uint8Array<ArrayBuffer>;
type Channel = { player: RTCDataChannel; remote: RTCDataChannel; close: () => void };
const period = 1000 / HZ;
const now = () => performance.now();
const empty = () => new Packets();
const ready = (channel: RTCDataChannel) =>
  new Promise<void>((resolve) => {
    channel.binaryType = "arraybuffer";
    channel.onopen = () => resolve();
    if (channel.readyState === "open") resolve();
  });
async function loopback(): Promise<Channel> {
  // No discovery or relay providers. Each recorded peer has an actual
  // reliable, ordered local data channel to the browser being measured.
  const a = new RTCPeerConnection({ iceServers: [] }),
    b = new RTCPeerConnection({ iceServers: [] });
  const player = a.createDataChannel("play", { ordered: true });
  const incoming = new Promise<RTCDataChannel>((resolve) => (b.ondatachannel = (e) => resolve(e.channel)));
  const outgoing = ready(player);
  await a.setLocalDescription(await a.createOffer());
  await collectCandidates(a);
  await b.setRemoteDescription(a.localDescription!);
  await b.setLocalDescription(await b.createAnswer());
  await collectCandidates(b);
  await a.setRemoteDescription(b.localDescription!);
  const remote = await incoming;
  await Promise.all([outgoing, ready(remote)]);
  return {
    player,
    remote,
    close: () => {
      a.close();
      b.close();
    },
  };
}
function range(list: number[]) {
  const sorted = list.slice().sort((a, b) => a - b);
  const pick = (p: number) => Number((sorted[Math.ceil(p * sorted.length) - 1] ?? 0).toFixed(2));
  return { median: pick(0.5), p95: pick(0.95), p99: pick(0.99), max: pick(1) };
}
function unpack(s: string) {
  const str = atob(s);
  const data = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) data[i] = str.charCodeAt(i);
  return data;
}
const ms = (n: number) => new Promise<void>((resolve) => setTimeout(resolve, n));
async function run({ trace, layout, mode }: Test) {
  const { id, worker, role } = trace;
  const d = new Directory(layout);
  const ids = d.neighbors(id);
  const links = new Map<number, Channel>();
  const frames = trace.inputs.map((rows) =>
    rows.map(([from, payload]) => ({ from, bytes: unpack(payload) })),
  );
  const expected = new Map<number, Bytes[]>(),
    received = new Map<number, Uint8Array[]>();
  let total = 0,
    checked = 0;
  let error: unknown;
  if (!(await artReady)) throw Error("Actor sheet unavailable for replay");
  const arena = new Arena(document.querySelector("canvas")!);
  const prediction = new Prediction();
  let game: Game | undefined,
    last = 0,
    offset = -1,
    step = 0;
  const begin = now();
  const interval: number[] = [],
    processing: number[] = [],
    paint: number[] = [],
    late: number[] = [],
    delivery: number[] = [];
  let peakPlayers = 0,
    peakZombies = 0,
    peakTick = 0,
    outstanding = 0;
  let startTransfer = 0,
    rxCost = 0,
    previous = 0,
    drawing = 0;
  // The recorder determines the order between different links within
  // the same step. Keep that order even if WebRTC delivers B before A.
  type Queued = { from: number; data?: Uint8Array };
  let inbox: Queued[] = [];
  const waiting = new Map<number, Queued[]>();
  const pending = new Map<number, Packets>();
  const issued = new Map<number, Packets>();
  const flush = (packets: Map<number, Packets>, side: "player" | "remote") => {
    for (const [to, p] of packets) if (p.bytes) p.flush((b) => links.get(to)![side].send(b));
  };
  const runtime = new Runtime(
    d,
    id,
    {
      send(to, data, urgent) {
        const p = issued.get(to)!;
        p.push(data);
        if (urgent) p.flush((b) => links.get(to)!.player.send(b));
      },
      screen: () => [arena.canvas.width, arena.canvas.height],
      view({ w, events, ack }) {
        if (!game) {
          game = new Game([], 0, w);
          offset = step;
        } else arena.motion.capture(game.w.tick, game.w.players);
        game.display(w, events);
        peakPlayers = Math.max(peakPlayers, w.players.length);
        peakZombies = Math.max(peakZombies, w.zombies.length);
        if (peakPlayers === w.players.length) peakTick = step;
        last = now();
        const seq = ack === undefined || ack <= offset ? undefined : ack - offset;
        arena.beginEffects(w.players.length);
        for (const e of events) {
          if (e.who === id && prediction.played(e, seq)) continue;
          if (e.who !== id && e.type !== "wave" && !arena.visible(e)) continue;
          arena.impact(e, id);
        }
        const me = w.players.find((p) => p.id === id)!;
        prediction.reconcile(game, me, seq, last);
      },
    },
    trace.opening,
  );
  const sendFrame = (index: number) => {
    const rows = frames[index];
    startTransfer = now();
    outstanding = rows.length;
    inbox = rows.map(({ from, bytes }) => {
      const item: Queued = { from };
      waiting.get(from)!.push(item);
      pending.get(from)!.push(bytes);
      return item;
    });
    flush(pending, "remote");
  };
  const draw = (at: number) => {
    try {
      if (game) {
        const start = now();
        if (previous) interval.push(at - previous);
        previous = at;
        arena.draw(
          game,
          id,
          driveCommand(step, id, mode),
          { touch: false, targeting: false, salvage: false },
          at,
          Math.max(0, (at - last) / period),
          false,
          () => "online",
          (who) => "P" + who,
          prediction.visual(at),
          true,
        );
        paint.push(now() - start);
      }
      drawing = requestAnimationFrame(draw);
    } catch (e) {
      error = e;
    }
  };
  const until = async (done: () => boolean) => {
    const end = now() + 2500;
    while (!done()) {
      if (error) throw error;
      if (now() > end)
        throw Error(
          "Incomplete local delivery at step " +
            step +
            " from " +
            outstanding +
            " records, checked " +
            checked +
            "/" +
            total,
        );
      await ms(1);
    }
  };
  try {
    await Promise.all(
      ids.map(async (who) => {
        const c = await loopback();
        links.set(who, c);
        const rx = empty(),
          tx = empty();
        waiting.set(who, []);
        issued.set(who, empty());
        pending.set(who, empty());
        expected.set(who, []);
        received.set(who, []);
        c.player.onmessage = ({ data }) => {
          const start = now();
          try {
            rx.unpack(new Uint8Array(data), (packet) => {
              const item = waiting.get(who)!.shift()!;
              item.data = packet;
              if (!--outstanding) delivery.push(now() - startTransfer);
            });
          } catch (e) {
            error = e;
          }
          rxCost += now() - start;
        };
        c.remote.onmessage = ({ data }) => {
          try {
            tx.unpack(new Uint8Array(data), (packet) => {
              received.get(who)!.push(packet);
              checked++;
            });
          } catch (e) {
            error = e;
          }
        };
      }),
    );
    for (const batch of trace.outputs)
      for (const [to, bytes] of batch) {
        expected.get(to)!.push(unpack(bytes));
        total++;
      }
    const setupMs = now() - begin;
    runtime.begin();
    flush(issued, "player");
    drawing = requestAnimationFrame(draw);
    const start = now();
    // Send one input batch ahead. A late batch delays the step rather
    // than allowing a replay to skip it or show a different outcome.
    for (let index = 0; index < frames.length; index++) {
      sendFrame(index);
      const due = start + (index + 1) * period;
      if (now() < due) await ms(due - now());
      await until(() => !outstanding);
      if (error) throw error;
      const t = now();
      step = index + 1;
      for (const { from, data } of inbox) runtime.receive(from, data!);
      const cmd = driveCommand(step, id, mode);
      if (game) {
        const me = game.w.players.find((p) => p.id === id)!;
        prediction.sample(game, me, cmd, (e) => arena.impact(e, id));
      }
      runtime.submit({ ...cmd, sample: step });
      runtime.tick();
      runtime.draw();
      flush(issued, "player");
      const end = now();
      processing.push(end - t + rxCost);
      rxCost = 0;
      late.push(Math.max(0, end - due));
    }
    const elapsed = now() - start;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    cancelAnimationFrame(drawing);
    await until(() => checked >= total);
    if (error) throw error;
    for (const [to, rows] of expected) {
      const got = received.get(to)!;
      if (rows.length !== got.length)
        throw Error("Different reply count to " + to + " got " + got.length + ", expected " + rows.length);
      rows.forEach((want, index) => {
        const bytes = got[index];
        if (want.length !== bytes.length || !want.every((v, i) => v === bytes[i]))
          throw Error(
            "Message " +
              index +
              " to " +
              to +
              " differs, type " +
              want[0] +
              " expected " +
              want.length +
              " bytes got " +
              bytes.length,
          );
      });
    }
    const { steps, commits, frames: updates, receivedBytes, sentBytes } = runtime.stats;
    return {
      role,
      id,
      worker,
      links: links.size,
      checked,
      actual: { steps, commits, frames: updates, receivedBytes, sentBytes },
      setupMs: Math.round(setupMs),
      elapsedMs: Math.round(elapsed),
      periodMs: period,
      peakPlayers,
      peakZombies,
      peakTick,
      renders: paint.length,
      interval: range(interval),
      game: range(processing),
      draw: range(paint),
      late: range(late),
      delivery: range(delivery),
    };
  } finally {
    cancelAnimationFrame(drawing);
    for (const link of links.values()) link.close();
  }
}
Object.assign(window, {
  runEndpoint: (data: Test) =>
    Promise.race([
      run(data),
      ms(20000 + data.trace.inputs.length * period).then(() => {
        throw Error("Replay timed out");
      }),
    ]),
});
