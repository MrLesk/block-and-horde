/* tslint:disable */
/* eslint-disable */

export class BevyGameplaySimulation {
    free(): void;
    [Symbol.dispose](): void;
    constructor();
    queuePlayerInput(player_id: string, input_seq: number, movement_x: number, movement_y: number, aim_x: number, aim_y: number, firing: boolean): void;
    registerPlayer(id: string, source: string, x: number, y: number): void;
    registerZombie(id: string, x: number, y: number): void;
    removePlayer(id: string): boolean;
    removeZombie(id: string): boolean;
    reset(): void;
    snapshot(): any;
    stepTicks(tick_count: number): any;
}

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_bevygameplaysimulation_free: (a: number, b: number) => void;
    readonly bevygameplaysimulation_new: () => number;
    readonly bevygameplaysimulation_queuePlayerInput: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => void;
    readonly bevygameplaysimulation_registerPlayer: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => [number, number];
    readonly bevygameplaysimulation_registerZombie: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly bevygameplaysimulation_removePlayer: (a: number, b: number, c: number) => number;
    readonly bevygameplaysimulation_removeZombie: (a: number, b: number, c: number) => number;
    readonly bevygameplaysimulation_reset: (a: number) => void;
    readonly bevygameplaysimulation_snapshot: (a: number) => [number, number, number];
    readonly bevygameplaysimulation_stepTicks: (a: number, b: number) => [number, number, number];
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
