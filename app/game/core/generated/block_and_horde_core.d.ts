/* tslint:disable */
/* eslint-disable */

export class GameCoreSimulation {
    free(): void;
    [Symbol.dispose](): void;
    drainEvents(): any;
    end(): void;
    inspect(): any;
    constructor(config: any);
    pause(): void;
    queueCommand(command: any): void;
    recordOutboundSnapshot(snapshot_bytes: number, _published_at_ms?: number | null, count_toward_rate?: boolean | null): void;
    recordPeerCount(peer_count: number): void;
    recordRenderFrame(elapsed_ms: number): void;
    registerArenaObject(registration: any): any;
    registerEnemy(registration: any): any;
    registerPickup(registration: any): any;
    registerPlayer(registration: any): any;
    registerProjectile(registration: any): any;
    removeEntity(entity_type: string, entity_id: string): void;
    reset(config: any): void;
    resume(): void;
    snapshot(): any;
    start(): void;
    step(elapsed_ms: number): any;
    stepTicks(tick_count: number): any;
}

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_gamecoresimulation_free: (a: number, b: number) => void;
    readonly gamecoresimulation_drainEvents: (a: number) => [number, number, number];
    readonly gamecoresimulation_end: (a: number) => void;
    readonly gamecoresimulation_inspect: (a: number) => [number, number, number];
    readonly gamecoresimulation_new: (a: any) => [number, number, number];
    readonly gamecoresimulation_pause: (a: number) => void;
    readonly gamecoresimulation_queueCommand: (a: number, b: any) => [number, number];
    readonly gamecoresimulation_recordOutboundSnapshot: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly gamecoresimulation_recordPeerCount: (a: number, b: number) => void;
    readonly gamecoresimulation_recordRenderFrame: (a: number, b: number) => void;
    readonly gamecoresimulation_registerArenaObject: (a: number, b: any) => [number, number, number];
    readonly gamecoresimulation_registerEnemy: (a: number, b: any) => [number, number, number];
    readonly gamecoresimulation_registerPickup: (a: number, b: any) => [number, number, number];
    readonly gamecoresimulation_registerPlayer: (a: number, b: any) => [number, number, number];
    readonly gamecoresimulation_registerProjectile: (a: number, b: any) => [number, number, number];
    readonly gamecoresimulation_removeEntity: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly gamecoresimulation_reset: (a: number, b: any) => [number, number];
    readonly gamecoresimulation_resume: (a: number) => void;
    readonly gamecoresimulation_snapshot: (a: number) => [number, number, number];
    readonly gamecoresimulation_start: (a: number) => void;
    readonly gamecoresimulation_step: (a: number, b: number) => [number, number, number];
    readonly gamecoresimulation_stepTicks: (a: number, b: number) => [number, number, number];
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_exn_store: (a: number) => void;
    readonly __externref_table_alloc: () => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
