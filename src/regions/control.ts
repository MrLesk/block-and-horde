import type { PlayerProfile } from "../names.ts";
import type { Finished, ResultRow } from "../match.ts";
import type { Admin } from "../authority.ts";
import type { Path } from "../connection.ts";
import type { Layout } from "./layout.ts";
import type { Description } from "./links.ts";
import type { Capacity } from "./capacity.ts";
import type { Reading } from "./report.ts";
import type { Change, Preview, Seal } from "./resize.ts";
import type { Copy } from "./state.ts";

export type Intent =
  | {
      op: "plan";
      layout: Layout;
      early?: boolean;
      late?: boolean;
      restart?: boolean;
      paused: boolean;
      friendlyFire: boolean;
      names?: PlayerProfile[];
      paths?: string;
      sources?: number[];
      change?: Change;
    }
  | { op: "ice"; from?: number; offer: Description }
  | { op: "probe"; token: number }
  | { op: "profile"; token: number; ms100: number }
  | { op: "online" }
  | { op: "lock"; tick: number; hash: number; copy?: Copy }
  | { op: "locked" }
  | { op: "go"; remaining: number }
  | { op: "abort" }
  | { op: "admin"; command: Admin }
  | { op: "admit"; id: number; via: number; area: number }
  | { op: "admitted"; id: number }
  | { op: "spawn"; id: number }
  | { op: "landed" }
  | {
      op: "refresh";
      request: number;
      seats: [number, number][];
      names: PlayerProfile[];
      paths?: string;
      paused: boolean;
      friendlyFire: boolean;
    }
  | { op: "refreshed"; request: number }
  | { op: "reopen"; id: number; request: number }
  | { op: "back"; id: number }
  | { op: "viewing"; request: number }
  | { op: "reserve"; id: number; via: number; path?: Path }
  | { op: "leave"; id: number }
  | { op: "lost"; id: number }
  | { op: "quiet"; id: number }
  | { op: "bridge"; a: number; b: number; via: number }
  | { op: "blocked"; id: number }
  | { op: "access"; id: number; via: number }
  | { op: "scores"; request: number }
  | { op: "scores-area"; request: number; rows: ResultRow[] }
  | { op: "departure-score"; row: ResultRow }
  | { op: "scores-team"; rows: ResultRow[]; final?: Finished }
  | { op: "inspect"; request: number }
  | { op: "reading"; request: number; value: Reading }
  | { op: "scout"; growing: boolean; id: number }
  | { op: "warm"; id: number; map: Preview }
  | { op: "warmReady"; id: number }
  | { op: "drain"; id: number }
  | { op: "sealed"; value: Seal; id: number }
  | { op: "continue"; id: number }
  | { op: "trouble"; workerStopped?: true }
  | ({ op: "renew" } & Capacity)
  | { op: "grant"; ms: number }
  | { op: "freeze"; round: number }
  | { op: "index"; round: number; rows: [number, number][]; status: Capacity }
  | { op: "pull"; round: number; area: number }
  | { op: "copy"; round: number; area: number; data: Copy };

export type Msg = Intent & { epoch: number; term: number };

// A late join or a new host can skip the opening room snapshot. Use the
// existing seat order so the route list costs one byte per player.
const routes: readonly Path[] = ["direct", "lan", "online", "relayed"];
export function packPaths(seats: Layout["seats"], paths: ReadonlyMap<number, Path>) {
  return seats.map(([id]) => routes.indexOf(paths.get(id) ?? "direct")).join("");
}
export function restorePaths(
  seats: Layout["seats"],
  packed: unknown,
  leader: number,
  paths: Map<number, Path>,
) {
  if (typeof packed !== "string" || packed.length !== seats.length || /[^0-3]/.test(packed)) return;
  paths.clear();
  seats.forEach(([id], i) => {
    if (id !== leader) paths.set(id, routes[Number(packed[i])]);
  });
}

// Room control is ordered and separate from gameplay. Leave space for
// the parent address on a branch. UTF-8 bytes matter for player names.
const PART = 10500,
  MAX_CONTROL = 1_600_000,
  MAX_SEAL = 64_000;
const maxInFlight = 8 * MAX_CONTROL;
const encoder = new TextEncoder();
export function sendControl(
  value: Intent,
  epoch: number,
  term: number,
  all: boolean,
  send: (text: string) => number,
) {
  const text = JSON.stringify({ ...value, epoch, term });
  if (text.length > MAX_CONTROL) throw Error("Oversized area control");
  const prefix = all ? "#R" : "#r";
  let bytes = 0;
  // Most traffic is a short ASCII record. Never cut a Unicode character
  // in half, even when forwarding a full roster of multibyte names.
  for (let begin = 0; begin < text.length;) {
    let end = Math.min(text.length, begin + PART);
    let slice = text.slice(begin, end);
    let n = encoder.encode(slice).length;
    if (n > PART) {
      const size = new Uint8Array(PART);
      const encoded = encoder.encodeInto(slice, size);
      end = begin + encoded.read;
      n = encoded.written;
      slice = text.slice(begin, end);
    } else if (end < text.length && (text.charCodeAt(end - 1) & 0xfc00) === 0xd800) {
      end--;
      slice = text.slice(begin, end);
      n = encoder.encode(slice).length;
    }
    const tag = begin === 0 ? (end === text.length ? "=" : "^") : end === text.length ? "." : "+";
    bytes += (n + 3) * send(prefix + tag + slice);
    begin = end;
  }
  return bytes;
}

export class Messages {
  private partial = new Map<number, string>();
  private size = 0;
  clear() {
    this.partial.clear();
    this.size = 0;
  }
  forget(from: number) {
    this.size -= this.partial.get(from)?.length ?? 0;
    this.partial.delete(from);
  }
  receive(from: number, text: string, permit: "single" | "seal" | "checkpoint"): Msg | undefined {
    const tag = text[2];
    let prev = this.partial.get(from);
    this.forget(from);
    if (text.length > PART + 3 || text.length < 4 || !(text.startsWith("#r") || text.startsWith("#R")))
      return;
    if (tag === "=" || tag === "^") prev = "";
    else if (!prev || (tag !== "+" && tag !== ".")) return;
    // An ordinary guest never needs a multipart message. A worker can
    // submit a large split report. Only selected sources send checkpoints.
    const max = permit === "checkpoint" ? MAX_CONTROL : permit === "seal" ? MAX_SEAL : PART;
    if ((permit === "single" && tag !== "=") || prev.length + text.length - 3 > max) return;
    const body = prev + text.slice(3);
    if (tag === "^" || tag === "+") {
      if (body.length + this.size > maxInFlight) return;
      this.size += body.length;
      this.partial.set(from, body);
      return;
    }
    try {
      return JSON.parse(body);
    } catch {
      return;
    }
  }
}
