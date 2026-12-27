import type { ResultRow } from "../match.ts";
import type { Sample } from "../wire.ts";
import type { Drain } from "./clock.ts";
import type { Layout } from "./layout.ts";
import type { Reading } from "./report.ts";
import type { Seal } from "./resize.ts";
import type { Runtime } from "./runtime.ts";
import type { Copy } from "./state.ts";

export type Screen = [width: number, height: number, wider?: boolean, bird?: boolean];
export type Bytes = Uint8Array<ArrayBuffer>;
export type Delivery = [to: number, data: Bytes, urgent: boolean];
export type Settings = { until: number; paused: boolean; screen: Screen; busy: number[] };
export type Snapshot = { area: number; index: number; data: Copy };
export type Archive = { copies: Snapshot[]; live?: Copy };
export type TestChange = { id?: number; inv?: number; health?: number; seed?: number };

// For short input and receipt packets the cost of transferring ownership
// exceeds a small copy. Large frames pass between threads by ownership.
export const TRANSFER_AT = 256;

// Private, ordered page ↔ worker messages. No functions, room identifiers,
// connection credentials or input from a peer can choose a command here.
export type Command =
  | { op: "open"; id: number; layout: Layout; copy?: Copy; replacing: boolean }
  | { op: "begin" | "settings"; value: Settings }
  | { op: "receive"; from: number; data: Bytes }
  | { op: "submit"; input: Sample }
  | { op: "spectate"; direction: -1 | 1 }
  | { op: "join"; id: number; via: number; area: number }
  | { op: "enter" | "leave" | "mute"; id: number }
  | { op: "friendly"; enabled: boolean }
  | { op: "skip" | "resume" | "inspect" | "ping" }
  | { op: "scores"; only?: number }
  | { op: "scout"; id: number; growing: boolean }
  | { op: "seal"; drain: Drain }
  | { op: "freeze"; live: boolean }
  | { op: "test"; change?: TestChange };

export type Progress = {
  stats: Runtime["stats"];
  latest: number;
  committed: number;
  tick: number;
  lag: [number, number][];
  settled: boolean;
  stepMs: number;
  drawMs: number;
};
export type Response =
  | { op: "ready" }
  | {
      op: "delivery";
      packets: Delivery[];
      replica?: Bytes[];
      progress?: Progress;
      received: number;
      bytes: number;
    }
  | { op: "sealed"; id: number; value: Seal }
  | { op: "scores"; rows: ResultRow[] }
  | { op: "inspection"; value?: Reading }
  | { op: "frozen" | "test"; value: Archive }
  | { op: "error"; reason: string; archive?: Archive };
