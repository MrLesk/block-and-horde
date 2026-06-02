import initBevyGameplayWasm, {
  BevyGameplaySimulation as WasmBevyGameplaySimulation,
} from './generated/block_and_horde_bevy.js'

export type BevyGameplayPlayerSource = 'host-local' | 'guest'
export type BevyGameplayWeaponKind = 'pistol' | 'shotgun' | 'grenade' | 'wall' | 'barrel'
export type BevyGameplayWeaponSwitchIntent = 'none' | 'next' | 'previous' | BevyGameplayWeaponKind

export interface BevyGameplayActorSnapshot {
  id: string
  position: [number, number]
}

export interface BevyGameplayPlayerWeaponState {
  available: boolean
  ammo: number | null
  cooldown_ticks_remaining: number
}

export interface BevyGameplayPlayerReviveSnapshot {
  reviver_player_id: string | null
  progress_ticks: number
  required_ticks: number
  radius: number
  combat_block_radius: number
  blocked_by_enemy_id: string | null
}

export interface BevyGameplayPlayerSnapshot extends BevyGameplayActorSnapshot {
  status: string
  knockback_velocity: [number, number]
  movement_intent: [number, number]
  aim_direction: [number, number]
  firing: boolean
  current_weapon: BevyGameplayWeaponKind
  weapons: Record<BevyGameplayWeaponKind, BevyGameplayPlayerWeaponState>
  health: number
  max_health: number
  revive: BevyGameplayPlayerReviveSnapshot | null
  last_input_seq: number
}

export interface BevyGameplayPlayerRegistrationOptions {
  health?: number
  maxHealth?: number
  currentWeapon?: BevyGameplayWeaponKind
}

export interface BevyGameplayZombieSnapshot extends BevyGameplayActorSnapshot {
  kind: string
  status: string
  wave_number: number | null
  spawn_started_tick: number | null
  spawn_activation_tick: number | null
  velocity: [number, number]
  knockback_velocity: [number, number]
  health: number
  max_health: number
  movement_speed: number
  contact_damage: number
  contact_radius: number
  attack_cooldown_ticks: number
  attack_cooldown_ticks_remaining: number
  contact_knockback_impulse: number
  score_value: number
  target_player_id: string | null
}

export interface BevyGameplayProjectileSnapshot {
  id: string
  kind: string
  owner_id: string
  position: [number, number]
  velocity: [number, number]
  damage: number
  knockback_impulse: number
  blast_radius: number | null
  age_ticks: number
  lifetime_ticks: number
}

export interface BevyGameplayPickupRegistration {
  id: string
  kind: string
  position: [number, number]
  amount: number
}

export interface BevyGameplayPickupSnapshot extends BevyGameplayActorSnapshot {
  kind: string
  amount: number
  available: boolean
}

export interface BevyGameplayZombieRegistration {
  id: string
  kind?: string
  status?: string
  position: [number, number]
  waveNumber?: number | null
  spawnStartedTick?: number | null
  spawnActivationTick?: number | null
  health?: number
  maxHealth?: number
  movementSpeed?: number
  contactDamage?: number
  contactRadius?: number
  attackCooldownTicks?: number
  attackCooldownTicksRemaining?: number
  contactKnockbackImpulse?: number
  scoreValue?: number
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

export interface BevyGameplayEvent {
  seq: number
  tick: number
  kind: string
  entity_id: string | null
  player_id: string | null
  reviver_player_id: string | null
  position: [number, number] | null
  radius: number | null
  damage: number | null
  knockback_impulse: number | null
  affected_entity_ids: string[]
  spawned_entity_ids: string[]
}

export interface BevyGameplayRunResult {
  score: number
  wave_reached: number
  survival_ticks: number
  enemies_defeated: number
}

export interface BevyGameplayMatchSnapshot {
  lifecycle: string
  started_at_tick: number | null
  ended_at_tick: number | null
  result: BevyGameplayRunResult | null
}

export interface BevyGameplaySnapshot {
  tick: number
  match_state: BevyGameplayMatchSnapshot
  score: number
  enemy_defeat_count: number
  players: BevyGameplayPlayerSnapshot[]
  zombies: BevyGameplayZombieSnapshot[]
  arena_objects: BevyGameplayArenaObjectSnapshot[]
  pickups: BevyGameplayPickupSnapshot[]
  projectiles: BevyGameplayProjectileSnapshot[]
  events: BevyGameplayEvent[]
  wave_state: BevyGameplayWaveSnapshot
}

export interface BevyGameplayInput {
  playerId: string
  inputSeq: number
  movement: [number, number]
  aim: [number, number]
  firing: boolean
  switchWeapon: BevyGameplayWeaponSwitchIntent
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

export interface WasmBevyGameplayOptions {
  lightyear?: boolean
}

export async function createWasmBevyGameplay(
  options: WasmBevyGameplayOptions = {},
): Promise<WasmBevyGameplay> {
  await loadBevyGameplayWasm()

  const core = options.lightyear
    ? WasmBevyGameplaySimulation.newLightyear()
    : new WasmBevyGameplaySimulation()

  return new WasmBevyGameplay(core)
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

  registerPlayer(
    id: string,
    source: BevyGameplayPlayerSource,
    position: [number, number],
    options: BevyGameplayPlayerRegistrationOptions = {},
  ): void {
    const maxHealth = options.maxHealth ?? 100

    this.core.registerPlayer(
      id,
      source,
      position[0],
      position[1],
      options.health ?? maxHealth,
      maxHealth,
      options.currentWeapon ?? 'pistol',
    )
  }

  registerZombie(registration: BevyGameplayZombieRegistration): void {
    this.core.registerZombie(
      registration.id,
      registration.kind ?? 'zombie',
      registration.status ?? 'active',
      registration.position[0],
      registration.position[1],
      nullableNumber(registration.waveNumber),
      nullableNumber(registration.spawnStartedTick),
      nullableNumber(registration.spawnActivationTick),
      registration.health ?? -1,
      registration.maxHealth ?? -1,
      registration.movementSpeed ?? -1,
      registration.contactDamage ?? 0,
      registration.contactRadius ?? 0,
      registration.attackCooldownTicks ?? 0,
      registration.attackCooldownTicksRemaining ?? 0,
      registration.contactKnockbackImpulse ?? 0,
      registration.scoreValue ?? 0,
    )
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

  registerPickup(registration: BevyGameplayPickupRegistration): void {
    this.core.registerPickup(
      registration.id,
      registration.kind,
      registration.position[0],
      registration.position[1],
      registration.amount,
    )
  }

  removePickup(id: string): boolean {
    return this.core.removePickup(id)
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

  queueNetworkPlayerInput(linkId: string, input: BevyGameplayInput): void {
    this.core.queueNetworkPlayerInput(
      linkId,
      input.playerId,
      input.inputSeq,
      input.movement[0],
      input.movement[1],
      input.aim[0],
      input.aim[1],
      input.firing,
      input.switchWeapon,
    )
  }

  drainNetworkSnapshots(linkId: string): BevyGameplaySnapshot[] {
    return parseJsonPayload<BevyGameplaySnapshot[]>(this.core.drainNetworkSnapshots(linkId))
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
      input.switchWeapon,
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

function nullableNumber(value: number | null | undefined): number {
  return value ?? -1
}

function parseJsonPayload<T>(payload: string): T {
  return JSON.parse(payload) as T
}
