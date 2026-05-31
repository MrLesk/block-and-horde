import initBevyGameplayWasm, {
  BevyGameplaySimulation as WasmBevyGameplaySimulation,
} from './generated/block_and_horde_bevy.js'

export type BevyGameplayPlayerSource = 'host-local' | 'guest'

export interface BevyGameplayActorSnapshot {
  id: string
  position: [number, number]
}

export interface BevyGameplayPlayerSnapshot extends BevyGameplayActorSnapshot {
  movement_intent: [number, number]
  aim_direction: [number, number]
  firing: boolean
  last_input_seq: number
}

export interface BevyGameplayZombieSnapshot extends BevyGameplayActorSnapshot {
  kind: string
  status: string
  wave_number: number | null
  spawn_started_tick: number | null
  spawn_activation_tick: number | null
}

export interface BevyGameplayProjectileSnapshot {
  owner_id: string
  position: [number, number]
  remaining_ticks: number
}

export interface BevyGameplayArenaObjectRegistration {
  id: string
  kind: string
  position: [number, number]
  size: [number, number]
  solid: boolean
  bodyMode?: string
  damage?: number
  health?: number
  maxHealth?: number
}

export interface BevyGameplayArenaObjectSnapshot {
  id: string
  kind: string
  status: string
  position: [number, number]
  size: [number, number]
  velocity: [number, number]
  knockback_velocity: [number, number]
  solid: boolean
  body_mode: string
  gameplay_relevant: true
  damage: number
  health: number
  max_health: number
}

export interface BevyGameplayWaveSnapshot {
  wave: number
  phase: string
  budget: number
  spawned: number
  defeated: number
  active_enemy_cap: number
  spawn_every_ticks: number
  next_spawn_tick: number | null
  intermission_ticks_remaining: number
  entrance_index: number
  entrances: [number, number][]
}

export interface BevyGameplaySnapshot {
  tick: number
  players: BevyGameplayPlayerSnapshot[]
  zombies: BevyGameplayZombieSnapshot[]
  arena_objects: BevyGameplayArenaObjectSnapshot[]
  projectiles: BevyGameplayProjectileSnapshot[]
  wave_state: BevyGameplayWaveSnapshot
}

export interface BevyGameplayInput {
  playerId: string
  inputSeq: number
  movement: [number, number]
  aim: [number, number]
  firing: boolean
}

export interface BevyRawLinkSnapshot {
  id: string
  linked: boolean
  connected: boolean
  client_of_server: boolean
  inbound_packet_count: number
  outbound_packet_count: number
}

export type BevyRawPacket = Uint8Array | readonly number[]

let bevyGameplayLoadPromise: Promise<unknown> | null = null

export async function createWasmBevyGameplay(): Promise<WasmBevyGameplay> {
  await loadBevyGameplayWasm()

  return new WasmBevyGameplay(new WasmBevyGameplaySimulation())
}

async function loadBevyGameplayWasm(): Promise<unknown> {
  bevyGameplayLoadPromise ??= initializeBevyGameplayWasm()

  return bevyGameplayLoadPromise
}

async function initializeBevyGameplayWasm(): Promise<unknown> {
  if (isNodeRuntime()) {
    const { readFile } = await import('node:fs/promises')
    const wasmBytes = await readFile(new URL('./generated/block_and_horde_bevy_bg.wasm', import.meta.url))

    return initBevyGameplayWasm({ module_or_path: wasmBytes })
  }

  return initBevyGameplayWasm()
}

function isNodeRuntime(): boolean {
  return typeof process !== 'undefined' && Boolean(process.versions?.node)
}

export class WasmBevyGameplay {
  constructor(private readonly core: WasmBevyGameplaySimulation) {}

  registerPlayer(id: string, source: BevyGameplayPlayerSource, position: [number, number]): void {
    this.core.registerPlayer(id, source, position[0], position[1])
  }

  registerZombie(id: string, position: [number, number]): void {
    this.core.registerZombie(id, position[0], position[1])
  }

  registerArenaObject(registration: BevyGameplayArenaObjectRegistration): void {
    const maxHealth = registration.maxHealth ?? 100

    this.core.registerArenaObject(
      registration.id,
      registration.kind,
      registration.position[0],
      registration.position[1],
      registration.size[0],
      registration.size[1],
      registration.solid,
      registration.bodyMode ?? 'fixed',
      registration.damage ?? 15,
      registration.health ?? maxHealth,
      maxHealth,
    )
  }

  removePlayer(id: string): boolean {
    return this.core.removePlayer(id)
  }

  removeZombie(id: string): boolean {
    return this.core.removeZombie(id)
  }

  removeArenaObject(id: string): boolean {
    return this.core.removeArenaObject(id)
  }

  reset(): void {
    this.core.reset()
  }

  createClientRawLink(linkId: string, localPort: number, remotePort: number): void {
    this.core.createClientRawLink(linkId, localPort, remotePort)
  }

  createServerRawLink(linkId: string, localPort: number): void {
    this.core.createServerRawLink(linkId, localPort)
  }

  createServerPeerRawLink(serverLinkId: string, peerLinkId: string, peerPort: number): void {
    this.core.createServerPeerRawLink(serverLinkId, peerLinkId, peerPort)
  }

  pushInboundRawPacket(linkId: string, packet: BevyRawPacket): void {
    this.core.pushInboundRawPacket(linkId, rawPacketBytes(packet))
  }

  queueOutboundRawPacket(linkId: string, packet: BevyRawPacket): void {
    this.core.queueOutboundRawPacket(linkId, rawPacketBytes(packet))
  }

  drainOutboundRawPackets(linkId: string): Uint8Array[] {
    return parseJsonPayload<number[][]>(this.core.drainOutboundRawPackets(linkId))
      .map(packet => Uint8Array.from(packet))
  }

  rawLinkSnapshot(linkId: string): BevyRawLinkSnapshot {
    return parseJsonPayload<BevyRawLinkSnapshot>(this.core.rawLinkSnapshot(linkId))
  }

  queuePlayerInput(input: BevyGameplayInput): void {
    this.core.queuePlayerInput(
      input.playerId,
      input.inputSeq,
      input.movement[0],
      input.movement[1],
      input.aim[0],
      input.aim[1],
      input.firing,
    )
  }

  stepTicks(tickCount: number): BevyGameplaySnapshot {
    return parseJsonPayload<BevyGameplaySnapshot>(this.core.stepTicks(tickCount))
  }

  snapshot(): BevyGameplaySnapshot {
    return parseJsonPayload<BevyGameplaySnapshot>(this.core.snapshot())
  }

  dispose(): void {
    this.core.free()
  }
}

function rawPacketBytes(packet: BevyRawPacket): Uint8Array {
  return packet instanceof Uint8Array ? packet : Uint8Array.from(packet)
}

function parseJsonPayload<T>(payload: string): T {
  return JSON.parse(payload) as T
}
