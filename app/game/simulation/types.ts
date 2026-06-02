export const SIMULATION_TICK_RATE = 60
export const SIMULATION_FIXED_DELTA_MS = 1000 / SIMULATION_TICK_RATE

export const FIRST_PLAYABLE_PERFORMANCE_BUDGETS = {
  maxAverageTickDurationMs: 6,
  maxWorstTickDurationMs: 12,
  minRenderFrameRate: 50,
  maxDynamicBodies: 96,
  maxActiveEnemies: 24,
  maxProjectiles: 96,
  maxGameplayDebris: 12,
  maxPeers: 100,
  maxOutboundSnapshotRate: 20,
  maxOutboundSnapshotBytes: 65_536,
} as const

export const simulationPlayerIds = [
  'player1',
  'player2',
  'player3',
  'player4',
  'player5',
  'player6',
  'player7',
  'player8',
  'player9',
  'player10',
  'player11',
  'player12',
  'player13',
  'player14',
  'player15',
  'player16',
] as const

export type SimulationLifecycle = 'lobby' | 'running' | 'paused' | 'ended'
export type LocalSimulationPlayerId = typeof simulationPlayerIds[number]
export type SimulationPlayerId = string
export type SimulationPlayerSeat = SimulationPlayerId
export type SimulationPlayerStatus = 'alive' | 'down'
export type SimulationEnemyKind = 'zombie' | 'brute' | 'runner'
export type SimulationEnemyStatus = 'spawning' | 'active' | 'defeated'
export type SimulationWavePhase = 'pending' | 'spawning' | 'intermission' | 'failed'
export type SimulationArenaObjectKind = 'wall' | 'crate' | 'barrel' | 'debris' | 'entrance' | 'spawn'
export type SimulationArenaObjectStatus = 'intact' | 'destroyed'
export type SimulationProjectileKind = 'pistol-round' | 'shotgun-pellet' | 'grenade'
export type SimulationPickupKind = 'health' | 'ammo' | 'shotgun' | 'grenades'
export type SimulationWeaponKind = 'pistol' | 'shotgun' | 'grenade'
export type SimulationWeaponSwitchIntent =
  | 'none'
  | 'next'
  | 'previous'
  | SimulationWeaponKind
export type SimulationEntityType = 'player' | 'enemy' | 'arena-object' | 'projectile' | 'pickup'
export type SimulationPhysicsBodyMode = 'fixed' | 'dynamic'

export interface SimulationVector {
  x: number
  y: number
}

export interface SimulationClockState {
  tick: number
  tickRate: number
  fixedDeltaMs: number
  elapsedMs: number
  accumulatorMs: number
}

export interface SimulationRunResult {
  score: number
  waveReached: number
  survivalTicks: number
  enemiesDefeated: number
}

export interface SimulationWaveState {
  wave: number
  phase: SimulationWavePhase
  budget: number
  spawned: number
  defeated: number
  activeEnemyCap: number
  spawnEveryTicks: number
  nextSpawnTick: number | null
  intermissionTicksRemaining: number
  entranceIndex: number
  entrances: SimulationVector[]
}

export interface SimulationPlayerWeaponState {
  available: boolean
  ammo: number | null
  cooldownTicksRemaining: number
}

export type SimulationPlayerWeaponInventory = Record<SimulationWeaponKind, SimulationPlayerWeaponState>

export interface SimulationWeaponDefinitionSnapshot {
  cooldownTicks: number
  aimCueDistance: number
  spreadAngles: number[]
  fuseTicks: number | null
  blastRadius: number | null
}

export type SimulationWeaponDefinitionSnapshots = Record<SimulationWeaponKind, SimulationWeaponDefinitionSnapshot>

export interface SimulationPlayerReviveState {
  reviverPlayerId: SimulationPlayerId | null
  progressTicks: number
  requiredTicks: number
  radius: number
  combatBlockRadius: number
  blockedByEnemyId: string | null
}

export interface SimulationMatchState {
  id: string
  lifecycle: SimulationLifecycle
  wave: number
  waveState: SimulationWaveState
  score: number
  enemyDefeatCount: number
  startedAtTick: number | null
  pausedAtTick: number | null
  endedAtTick: number | null
  result: SimulationRunResult | null
}

export interface SimulationPlayerState {
  id: SimulationPlayerId
  seat: SimulationPlayerSeat
  status: SimulationPlayerStatus
  position: SimulationVector
  velocity: SimulationVector
  knockbackVelocity: SimulationVector
  movementIntent: SimulationVector
  aimDirection: SimulationVector
  firing: boolean
  currentWeapon: SimulationWeaponKind
  weapons: SimulationPlayerWeaponInventory
  health: number
  maxHealth: number
  revive: SimulationPlayerReviveState | null
  movementSpeed: number
  lastInputSeq: number
  lastInputTick: number | null
}

export interface SimulationEnemyState {
  id: string
  kind: SimulationEnemyKind
  status: SimulationEnemyStatus
  waveNumber: number | null
  spawnStartedTick: number | null
  spawnActivationTick: number | null
  position: SimulationVector
  velocity: SimulationVector
  knockbackVelocity: SimulationVector
  health: number
  maxHealth: number
  movementSpeed: number
  contactDamage: number
  contactRadius: number
  attackCooldownTicks: number
  attackCooldownTicksRemaining: number
  contactKnockbackImpulse: number
  scoreValue: number
  targetPlayerId: SimulationPlayerId | null
}

export interface SimulationArenaObjectState {
  id: string
  kind: SimulationArenaObjectKind
  status: SimulationArenaObjectStatus
  position: SimulationVector
  size: SimulationVector
  velocity: SimulationVector
  knockbackVelocity: SimulationVector
  solid: boolean
  bodyMode: SimulationPhysicsBodyMode
  gameplayRelevant: true
  damage: number
  health: number
  maxHealth: number
}

export interface SimulationProjectileState {
  id: string
  kind: SimulationProjectileKind
  ownerPlayerId: SimulationPlayerId
  position: SimulationVector
  velocity: SimulationVector
  damage: number
  knockbackImpulse: number
  blastRadius: number | null
  ageTicks: number
  lifetimeTicks: number
}

export interface SimulationPickupState {
  id: string
  kind: SimulationPickupKind
  position: SimulationVector
  amount: number
  available: boolean
}

export interface SimulationEntityRegistry {
  players: Partial<Record<SimulationPlayerId, SimulationPlayerState>>
  enemies: Record<string, SimulationEnemyState>
  arenaObjects: Record<string, SimulationArenaObjectState>
  projectiles: Record<string, SimulationProjectileState>
  pickups: Record<string, SimulationPickupState>
}

export type SimulationHealthIssueKind =
  | 'slow-simulation'
  | 'slow-render'
  | 'crowded-arena'
  | 'enemy-budget-full'
  | 'projectile-budget-full'
  | 'debris-budget-full'
  | 'peer-budget-full'
  | 'snapshot-budget-full'

export type SimulationHealthSeverity = 'warning' | 'danger'

export interface SimulationHealthIssue {
  kind: SimulationHealthIssueKind
  severity: SimulationHealthSeverity
  metric: number
  budget: number
}

export interface SimulationHealthMetrics {
  averageTickDurationMs: number
  worstTickDurationMs: number
  renderFrameRate: number | null
  dynamicBodyCount: number
  activeEnemyCount: number
  projectileCount: number
  gameplayDebrisCount: number
  peerCount: number
  outboundSnapshotRate: number
  lastOutboundSnapshotBytes: number
}

export interface SimulationHealthSnapshot {
  metrics: SimulationHealthMetrics
  issues: SimulationHealthIssue[]
}

export interface SimulationPlayerInputCommand {
  kind: 'player-input'
  playerId: SimulationPlayerId
  inputSeq: number
  movement: SimulationVector
  aim: SimulationVector
  firing: boolean
  switchWeapon: SimulationWeaponSwitchIntent
}

export type SimulationInputCommand = SimulationPlayerInputCommand

export type SimulationGameplayEventKind =
  | 'weapon-fired'
  | 'explosion'
  | 'pickup-collected'
  | 'player-downed'
  | 'player-revived'
  | 'enemy-defeated'
  | 'breakable-destroyed'
  | 'wave-started'
  | 'wave-cleared'

export type SimulationEvent =
  | {
      seq: number
      tick: number
      kind: 'match-started' | 'match-paused' | 'match-resumed' | 'match-ended'
    }
  | {
      seq: number
      tick: number
      kind: 'entity-registered' | 'entity-removed'
      entityType: SimulationEntityType
      entityId: string
    }
  | {
      seq: number
      tick: number
      kind: 'player-input-applied'
      playerId: SimulationPlayerId
      inputSeq: number
    }
  | {
      seq: number
      tick: number
      kind: SimulationGameplayEventKind
      entityId?: string
      playerId?: SimulationPlayerId
      reviverPlayerId?: SimulationPlayerId
      position?: SimulationVector
      radius?: number
      damage?: number
      knockbackImpulse?: number
      affectedEntityIds?: string[]
      spawnedEntityIds?: string[]
    }

export interface SimulationState {
  clock: SimulationClockState
  match: SimulationMatchState
  entities: SimulationEntityRegistry
}

export interface SimulationInspection {
  state: SimulationState
  queuedCommands: SimulationInputCommand[]
  events: SimulationEvent[]
}

export interface SimulationSnapshot {
  matchId: string
  snapshotSeq: number
  tick: number
  tickRate: number
  lifecycle: SimulationLifecycle
  health: SimulationHealthSnapshot
  weaponDefinitions: SimulationWeaponDefinitionSnapshots
  inputSeqByPlayer: Partial<Record<SimulationPlayerId, number>>
  match: SimulationMatchState
  players: SimulationPlayerState[]
  enemies: SimulationEnemyState[]
  arenaObjects: SimulationArenaObjectState[]
  projectiles: SimulationProjectileState[]
  pickups: SimulationPickupState[]
}

export interface SimulationStepResult {
  tick: number
  ticksAdvanced: number
  events: SimulationEvent[]
}

export interface SimulationPlayerRegistration {
  id: SimulationPlayerId
  seat: SimulationPlayerSeat
  position: SimulationVector
  aimDirection?: SimulationVector
  health?: number
  maxHealth?: number
  movementSpeed?: number
  currentWeapon?: SimulationWeaponKind
  weapons?: Partial<Record<SimulationWeaponKind, Partial<SimulationPlayerWeaponState>>>
}

export interface SimulationEnemyRegistration {
  id: string
  kind: SimulationEnemyKind
  status?: SimulationEnemyStatus
  position: SimulationVector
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
  waveNumber?: number | null
  targetPlayerId?: SimulationPlayerId | null
}

export interface SimulationArenaObjectRegistration {
  id: string
  kind: SimulationArenaObjectKind
  position: SimulationVector
  size: SimulationVector
  solid: boolean
  bodyMode?: SimulationPhysicsBodyMode
  damage?: number
  health?: number
  maxHealth?: number
}

export interface SimulationExplosionRegistration {
  entityId?: string
  position: SimulationVector
  radius: number
  damage: number
  knockbackImpulse: number
}

export interface SimulationProjectileRegistration {
  id: string
  kind: SimulationProjectileKind
  ownerPlayerId: SimulationPlayerId
  position: SimulationVector
  velocity: SimulationVector
  damage: number
  knockbackImpulse: number
  blastRadius: number | null
  lifetimeTicks: number
}

export interface SimulationPickupRegistration {
  id: string
  kind: SimulationPickupKind
  position: SimulationVector
  amount: number
}

export interface SimulationWaveTuning {
  initialBudget?: number
  budgetIncreasePerWave?: number
  initialActiveEnemyCap?: number
  activeEnemyCapIncreaseEveryWaves?: number
  activeEnemyCapIncrease?: number
  maxActiveEnemyCap?: number
  initialSpawnEveryTicks?: number
  spawnEveryTicksReductionPerWave?: number
  minSpawnEveryTicks?: number
  initialIntermissionTicks?: number
  intermissionReductionPerWave?: number
  minIntermissionTicks?: number
  bruteStartWave?: number
  bruteEvery?: number
  runnerStartWave?: number
  runnerEvery?: number
  clearScoreBase?: number
}

export interface GameSimulationConfig {
  matchId: string
  waveTuning?: SimulationWaveTuning
  players?: SimulationPlayerRegistration[]
  enemies?: SimulationEnemyRegistration[]
  arenaObjects?: SimulationArenaObjectRegistration[]
  projectiles?: SimulationProjectileRegistration[]
  pickups?: SimulationPickupRegistration[]
}
