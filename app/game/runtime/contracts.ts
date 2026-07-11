export const simulationTicksPerSecond = 60
export const maximumLocalFighters = 16

export const keyboardControlIds = ['keyboard-1', 'keyboard-2', 'keyboard-3', 'keyboard-4'] as const
export type KeyboardControlId = typeof keyboardControlIds[number]
export type ClaimableControlId = KeyboardControlId | 'mouse' | 'touch'
export type FighterControls = ClaimableControlId | 'gamepad' | 'combined'

export const weaponIds = [
  'sidearm',
  'scattergun',
  'grenade',
  'repeater',
  'barricade',
  'volatileDrum',
  'tripCharge',
  'boltDriver',
  'remoteCharge',
  'breachLauncher',
] as const

export type WeaponId = typeof weaponIds[number]
export type WeaponSwitchIntent = 'none' | 'next' | 'previous' | WeaponId
export type MatchPhase = 'lobby' | 'running' | 'paused' | 'results'
export type PlayerStatus = 'alive' | 'downed'
export type WaveStatus = 'spawning' | 'active' | 'cleared'
export type MatchEndReason = 'allPlayersDown' | 'noPlayersRemaining' | 'hostEnded'
export type MilestoneId = 'scattergun'
  | 'grenade'
  | 'repeater'
  | 'tripCharge'
  | 'boltDriver'
  | 'remoteCharge'
  | 'breachLauncher'
  | 'reinforcedBarricades'
  | 'expandedSupplies'
  | 'overpressure'
  | 'rapidHandling'
export type WeaponActionKind = 'projectile' | 'thrown' | 'placement' | 'triggered'
export type EnemyKind = 'zombie' | 'runner' | 'brute' | 'spitter'
export type EnemyStatus = 'spawning' | 'active'
export type ProjectileKind = 'sidearmRound'
  | 'scattergunPellet'
  | 'grenade'
  | 'repeaterRound'
  | 'bolt'
  | 'breachRound'
  | 'spit'
export type PickupKind = 'health' | 'ammunition' | 'buildUses'
export type ArenaObjectKind = 'staticWall'
  | 'entrance'
  | 'spawnMarker'
  | 'crate'
  | 'arenaDrum'
  | 'barricade'
  | 'volatileDrum'
  | 'tripCharge'
  | 'remoteCharge'

export interface Vector2 {
  x: number
  y: number
}

export interface PlayerInput {
  playerId: string
  sequence: string
  movement: Vector2
  aim: Vector2
  fire: boolean
  weaponSwitch: WeaponSwitchIntent
}

export interface LocalFighter {
  playerId: string
  inputSourceId: string
  playerNumber: number
  controls: FighterControls
  gamepadIndex?: number
  connected: boolean
  gamepadName?: string
}

export interface PlayerSnapshot {
  id: string
  playerId: string
  position: Vector2
  aim: Vector2
  health: number
  maximumHealth: number
  status: PlayerStatus
  selectedWeaponId: WeaponId
  inventory: InventoryItemSnapshot[]
  revive: ReviveSnapshot | null
}

export interface InventoryItemSnapshot {
  weaponId: WeaponId
  unlocked: boolean
  ammoOrUses: number | null
  capacity: number | null
  cooldownTicksRemaining: number
}

export interface ReviveSnapshot {
  reviverPlayerId: string | null
  progressTicks: number
  requiredTicks: number
}

export interface AppliedInputSequence {
  playerId: string
  sequence: string
}

export interface WaveSnapshot {
  number: number
  status: WaveStatus
  remainingToSpawn: number
  activeEnemies: number
}

export interface RunProgress {
  momentumCredits: number
  chainCount: number
  lastDefeatTick: string | null
  unlockedMilestoneIds: MilestoneId[]
}

export interface WeaponDefinition {
  id: WeaponId
  playerName: string
  actionKind: WeaponActionKind
  startingUnlocked: boolean
  unlimitedAmmo: boolean
  startingAmmoOrUses: number | null
  capacity: number | null
  cooldownTicks: number
  damage: number
  projectileSpeedPerSecond: number
  projectilesPerAction: number
  projectileLifetimeTicks: number | null
  explosionRadius: number | null
  explosionKnockback: number | null
  triggerRadius: number | null
  penetratesEnemies: boolean
}

export interface EnemySnapshot {
  id: string
  kind: EnemyKind
  position: Vector2
  health: number
  maximumHealth: number
  status: EnemyStatus
  activationTick: string
  targetPlayerId: string | null
}

export interface ProjectileSnapshot {
  id: string
  projectileKind: ProjectileKind
  ownerPlayerId: string | null
  ownerEnemyId: string | null
  weaponId: WeaponId | null
  position: Vector2
  velocity: Vector2
  damage: number
  lifetimeTicksRemaining: number
  fuseTicksRemaining: number | null
  penetratesEnemies: boolean
  stopped: boolean
}

export interface PickupSnapshot {
  id: string
  kind: PickupKind
  position: Vector2
  amount: number
}

export interface ArenaObjectSnapshot {
  id: string
  kind: ArenaObjectKind
  position: Vector2
  orientationSteps: number
  halfExtents: Vector2
  endpoints: [Vector2, Vector2] | null
  solid: boolean
  destructible: boolean
  health: number | null
  maximumHealth: number | null
  playerBuilt: boolean
  ownerPlayerId: string | null
  chargeTrigger: 'enemyProximity' | 'remote' | null
  triggerRadius: number | null
  status: 'active' | 'destroyed'
}

export interface MatchResult {
  reason: MatchEndReason
  score: string
  waveReached: number
  survivalTimeTicks: string
  enemyDefeats: number
}

export interface GameplaySnapshot {
  matchId: string
  runSeed: string
  hostTick: string
  snapshotSequence: string
  phase: MatchPhase
  lastAppliedInputs: AppliedInputSequence[]
  wave: WaveSnapshot
  score: string
  survivalTimeTicks: string
  runProgress: RunProgress
  weaponDefinitions: WeaponDefinition[]
  players: PlayerSnapshot[]
  enemies: EnemySnapshot[]
  projectiles: ProjectileSnapshot[]
  pickups: PickupSnapshot[]
  arenaObjects: ArenaObjectSnapshot[]
  result: MatchResult | null
}

export interface GameplayEvent {
  eventId: string
  hostTick: string
  kind: {
    type: string
    data: unknown
  }
}

export interface StepOutput {
  publications: GameplaySnapshot[]
  events: GameplayEvent[]
}

export interface MatchAuthority {
  registerPlayer: (registration: string) => string
  removePlayer: (playerId: string) => void
  start: () => void
  pause: () => void
  resume: () => void
  end: () => void
  restart: () => string
  queueInput: (inputSourceId: string, input: string) => void
  step: (ticks: number) => string
  drainOutput: () => string
  snapshot: () => string
}

export interface RawGameplayLink {
  pushInbound: (packet: Uint8Array) => void
  takeInbound: () => Uint8Array
  pushOutbound: (packet: Uint8Array) => void
  takeOutbound: () => Uint8Array
}

export interface BrowserGameRuntime {
  createMatchAuthority: (seed: bigint) => MatchAuthority
  createRawLink: () => RawGameplayLink
  encodePlayerInput: (input: string) => Uint8Array
  decodePlayerInput: (packet: Uint8Array) => string
  encodeGameplaySnapshot: (snapshot: string) => Uint8Array
  decodeGameplaySnapshot: (packet: Uint8Array) => string
  default: () => Promise<unknown>
  presentSnapshot: (snapshot: string) => void
  presentStepOutput: (output: string) => void
  presentLocalInputPrediction: (input: string) => void
  presentationActive: () => boolean
  presentationDiagnostics: () => string
  setPresentationActive: (active: boolean) => void
  setPresentationFocus: (playerIds: string) => void
  startPresentation: () => void
}
