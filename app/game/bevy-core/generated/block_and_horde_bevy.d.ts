/* tslint:disable */
/* eslint-disable */

export class BevyGameplaySimulation {
    free(): void;
    [Symbol.dispose](): void;
    createClientRawLink(link_id: string, local_port: number, remote_port: number): void;
    createServerPeerRawLink(server_link_id: string, peer_link_id: string, peer_port: number): void;
    createServerRawLink(server_link_id: string, local_port: number): void;
    drainNetworkSnapshots(link_id: string): string;
    drainOutboundRawPackets(link_id: string): string;
    constructor();
    static newLightyear(): BevyGameplaySimulation;
    pushInboundRawPacket(link_id: string, packet: Uint8Array): void;
    queueNetworkPlayerInput(link_id: string, player_id: string, input_seq: number, movement_x: number, movement_y: number, aim_x: number, aim_y: number, firing: boolean, switch_weapon: string): void;
    queueOutboundRawPacket(link_id: string, packet: Uint8Array): void;
    queuePlayerInput(player_id: string, input_seq: number, movement_x: number, movement_y: number, aim_x: number, aim_y: number, firing: boolean, switch_weapon: string): void;
    rawLinkSnapshot(link_id: string): string;
    registerArenaObject(id: string, kind: string, x: number, y: number, size_x: number, size_y: number, solid: boolean, body_mode: string, damage: number, health: number, max_health: number): void;
    registerPickup(id: string, kind: string, x: number, y: number, amount: number): void;
    registerPlayer(id: string, source: string, x: number, y: number, health: number, max_health: number, current_weapon: string): void;
    registerZombie(id: string, kind: string, status: string, x: number, y: number, wave_number: number, spawn_started_tick: number, spawn_activation_tick: number, health: number, max_health: number, movement_speed: number, contact_damage: number, contact_radius: number, attack_cooldown_ticks: number, attack_cooldown_ticks_remaining: number, contact_knockback_impulse: number, score_value: number): void;
    removeArenaObject(id: string): boolean;
    removePickup(id: string): boolean;
    removePlayer(id: string): boolean;
    removeZombie(id: string): boolean;
    reset(): void;
    snapshot(): string;
    stepTicks(tick_count: number): string;
}

export class BevyPresentationProof {
    free(): void;
    [Symbol.dispose](): void;
    destroy(): void;
    constructor(width: number, height: number);
    renderFrame(): string;
    resize(width: number, height: number): void;
    setArenaObjects(arena_objects_json: string): void;
    setCombatSnapshot(combat_json: string): void;
    setFocused(focused: boolean): void;
}

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_bevygameplaysimulation_free: (a: number, b: number) => void;
    readonly __wbg_bevypresentationproof_free: (a: number, b: number) => void;
    readonly bevygameplaysimulation_createClientRawLink: (a: number, b: number, c: number, d: number, e: number) => [number, number];
    readonly bevygameplaysimulation_createServerPeerRawLink: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number];
    readonly bevygameplaysimulation_createServerRawLink: (a: number, b: number, c: number, d: number) => [number, number];
    readonly bevygameplaysimulation_drainNetworkSnapshots: (a: number, b: number, c: number) => [number, number, number, number];
    readonly bevygameplaysimulation_drainOutboundRawPackets: (a: number, b: number, c: number) => [number, number, number, number];
    readonly bevygameplaysimulation_new: () => number;
    readonly bevygameplaysimulation_newLightyear: () => number;
    readonly bevygameplaysimulation_pushInboundRawPacket: (a: number, b: number, c: number, d: number, e: number) => [number, number];
    readonly bevygameplaysimulation_queueNetworkPlayerInput: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number, m: number) => [number, number];
    readonly bevygameplaysimulation_queueOutboundRawPacket: (a: number, b: number, c: number, d: number, e: number) => [number, number];
    readonly bevygameplaysimulation_queuePlayerInput: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number) => void;
    readonly bevygameplaysimulation_rawLinkSnapshot: (a: number, b: number, c: number) => [number, number, number, number];
    readonly bevygameplaysimulation_registerArenaObject: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number, m: number, n: number, o: number) => [number, number];
    readonly bevygameplaysimulation_registerPickup: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => [number, number];
    readonly bevygameplaysimulation_registerPlayer: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number) => [number, number];
    readonly bevygameplaysimulation_registerZombie: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number, m: number, n: number, o: number, p: number, q: number, r: number, s: number, t: number, u: number) => [number, number];
    readonly bevygameplaysimulation_removeArenaObject: (a: number, b: number, c: number) => number;
    readonly bevygameplaysimulation_removePickup: (a: number, b: number, c: number) => number;
    readonly bevygameplaysimulation_removePlayer: (a: number, b: number, c: number) => number;
    readonly bevygameplaysimulation_removeZombie: (a: number, b: number, c: number) => number;
    readonly bevygameplaysimulation_reset: (a: number) => void;
    readonly bevygameplaysimulation_snapshot: (a: number) => [number, number, number, number];
    readonly bevygameplaysimulation_stepTicks: (a: number, b: number) => [number, number, number, number];
    readonly bevypresentationproof_destroy: (a: number) => void;
    readonly bevypresentationproof_new: (a: number, b: number) => number;
    readonly bevypresentationproof_renderFrame: (a: number) => [number, number, number, number];
    readonly bevypresentationproof_resize: (a: number, b: number, c: number) => void;
    readonly bevypresentationproof_setArenaObjects: (a: number, b: number, c: number) => [number, number];
    readonly bevypresentationproof_setCombatSnapshot: (a: number, b: number, c: number) => [number, number];
    readonly bevypresentationproof_setFocused: (a: number, b: number) => void;
    readonly wasm_bindgen__convert__closures_____invoke__hdd04bba63e173fa2: (a: number, b: number) => void;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_exn_store: (a: number) => void;
    readonly __externref_table_alloc: () => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_destroy_closure: (a: number, b: number) => void;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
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
