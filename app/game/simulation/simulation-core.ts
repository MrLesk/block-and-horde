import {
  GamePhysicsWorld,
  loadRapierPhysics,
  type PhysicsCollision,
  type PhysicsEntityRef,
  type PhysicsEntityType,
} from '../physics'
import {
  FIRST_PLAYABLE_PERFORMANCE_BUDGETS,
  SIMULATION_FIXED_DELTA_MS,
  SIMULATION_TICK_RATE,
  simulationPlayerIds,
  type GameSimulationConfig,
  type SimulationArenaObjectRegistration,
  type SimulationArenaObjectState,
  type SimulationEnemyKind,
  type SimulationEnemyRegistration,
  type SimulationEnemyState,
  type SimulationEntityType,
  type SimulationEvent,
  type SimulationExplosionRegistration,
  type SimulationHealthMetrics,
  type SimulationHealthSnapshot,
  type SimulationInputCommand,
  type SimulationInspection,
  type SimulationPickupKind,
  type SimulationPickupRegistration,
  type SimulationPickupState,
  type SimulationPlayerId,
  type SimulationPlayerReviveState,
  type SimulationPlayerRegistration,
  type SimulationPlayerState,
  type SimulationPlayerWeaponInventory,
  type SimulationPlayerWeaponState,
  type SimulationProjectileRegistration,
  type SimulationProjectileState,
  type SimulationSnapshot,
  type SimulationState,
  type SimulationStepResult,
  type SimulationVector,
  type SimulationWeaponDefinitionSnapshots,
  type SimulationWeaponKind,
  type SimulationWeaponSwitchIntent,
  type SimulationWaveState,
  type SimulationWaveTuning,
} from './types'

type SimulationEventDraft = SimulationEvent extends infer Event
  ? Event extends SimulationEvent
    ? Omit<Event, 'seq' | 'tick'>
    : never
  : never

const DEFAULT_PLAYER_HEALTH = 100
const DEFAULT_PLAYER_MOVEMENT_SPEED = 1
const DEFAULT_ARENA_OBJECT_HEALTH = 100
const DEFAULT_ARENA_OBJECT_DAMAGE = 15
const DEFAULT_BARREL_EXPLOSION_DAMAGE = 80
const DEFAULT_BARREL_EXPLOSION_RADIUS = 3
const DEFAULT_BARREL_KNOCKBACK_IMPULSE = 120
const PROJECTILE_KNOCKBACK_EXAGGERATION = 2.2
const PICKUP_COLLECTION_RADIUS = 0.75
const KNOCKBACK_DECAY = 0.82
const MIN_KNOCKBACK_SPEED = 0.01
const CRATE_DEBRIS_COUNT = 3
const CRATE_DEBRIS_SPREAD_RADIANS = Math.PI / 2.4
const CRATE_DEBRIS_BASE_SPEED = 2.4
const CRATE_DEBRIS_KNOCKBACK_IMPULSE = 16
const AMMO_PICKUP_GRENADE_DIVISOR = 6
const GRENADE_COLLISION_BOUNCE_DAMPING = 0.58
const GRENADE_WALL_BOUNCE_CLEARANCE = 0.1
const ENEMY_PICKUP_DROP_INTERVAL = 5
const ENEMY_SEPARATION_RADIUS = 1.1
const ENEMY_SEPARATION_MAX_WEIGHT = 0.85
const ENEMY_OBSTACLE_LOOKAHEAD_DISTANCE = 0.9
const ENEMY_OBSTACLE_PADDING = 0.4
const ENEMY_OBSTACLE_SLIDE_WEIGHT = 0.75
const ENEMY_OBSTACLE_CLEARANCE_WEIGHT = 0.35
const ENEMY_SPAWN_TELEGRAPH_TICKS = 30
const ENEMY_SPAWN_CONTACT_GRACE_TICKS = 12
const BREAKABLE_PROP_SPAWN_START_TICKS = 360
const BREAKABLE_PROP_SPAWN_INTERVAL_TICKS = 480
const BREAKABLE_PROP_SPAWN_ACTIVE_LIMIT = 14
const BREAKABLE_PROP_WALL_CLEARANCE = 1.15
const BREAKABLE_PROP_OBJECT_CLEARANCE = 1.25
const BREAKABLE_PROP_PLAYER_CLEARANCE = 2.5
const BREAKABLE_PROP_ENEMY_CLEARANCE = 1.45
const PLAYER_REVIVE_RADIUS = 1.25
const PLAYER_REVIVE_REQUIRED_TICKS = 180
const PLAYER_REVIVE_RESTORE_HEALTH = 35
const PLAYER_REVIVE_COMBAT_BLOCK_RADIUS = 2.25
const HEALTH_SAMPLE_SIZE = 120
const SNAPSHOT_RATE_WINDOW_MS = 1000
const WEAPON_ORDER = ['pistol', 'shotgun', 'grenade'] as const satisfies readonly SimulationWeaponKind[]

type ResolvedWaveTuning = Required<SimulationWaveTuning>
type NonEmptyReadonlyArray<T> = readonly [T, ...T[]]
type BreakablePropKind = 'crate' | 'barrel'
type ArenaBounds = {
  minX: number
  maxX: number
  minY: number
  maxY: number
}
type PickupSpawnDefinition = {
  kind: SimulationPickupKind
  amount: number
}

const INTERMISSION_PICKUPS = [
  { kind: 'shotgun', amount: 8 },
  { kind: 'ammo', amount: 18 },
  { kind: 'grenades', amount: 2 },
  { kind: 'health', amount: 35 },
] as const satisfies NonEmptyReadonlyArray<PickupSpawnDefinition>

const INTERMISSION_PICKUP_OFFSETS = [
  { x: -2.8, y: -2.2 },
  { x: 2.8, y: -2.2 },
  { x: -2.8, y: 2.2 },
  { x: 2.8, y: 2.2 },
] as const satisfies NonEmptyReadonlyArray<SimulationVector>

const ENEMY_DROP_PICKUPS = [
  { kind: 'ammo', amount: 12 },
  { kind: 'health', amount: 25 },
] as const satisfies NonEmptyReadonlyArray<PickupSpawnDefinition>

const CRATE_PICKUPS = [
  { kind: 'health', amount: 20 },
  { kind: 'ammo', amount: 10 },
  { kind: 'grenades', amount: 1 },
] as const satisfies NonEmptyReadonlyArray<PickupSpawnDefinition>

const BREAKABLE_PROP_SPAWN_KINDS = [
  'crate',
  'crate',
  'barrel',
] as const satisfies NonEmptyReadonlyArray<BreakablePropKind>

const BREAKABLE_PROP_SPAWN_CANDIDATES = [
  { x: -0.58, y: -0.34 },
  { x: 0.52, y: -0.38 },
  { x: -0.3, y: 0.58 },
  { x: 0.34, y: 0.56 },
  { x: -0.78, y: -0.08 },
  { x: 0.76, y: 0.1 },
  { x: -0.12, y: -0.76 },
  { x: 0.14, y: 0.78 },
  { x: -0.72, y: 0.42 },
  { x: 0.7, y: -0.46 },
  { x: -0.42, y: 0.16 },
  { x: 0.46, y: -0.14 },
] as const satisfies NonEmptyReadonlyArray<SimulationVector>

const ENEMY_DEFINITIONS = {
  zombie: {
    maxHealth: 60,
    movementSpeed: 1.45,
    contactDamage: 10,
    contactRadius: 0.82,
    attackCooldownTicks: 36,
    contactKnockbackImpulse: 14,
    scoreValue: 25,
  },
  brute: {
    maxHealth: 140,
    movementSpeed: 1.15,
    contactDamage: 22,
    contactRadius: 0.9,
    attackCooldownTicks: 48,
    contactKnockbackImpulse: 30,
    scoreValue: 75,
  },
  runner: {
    maxHealth: 45,
    movementSpeed: 2.35,
    contactDamage: 8,
    contactRadius: 0.74,
    attackCooldownTicks: 30,
    contactKnockbackImpulse: 10,
    scoreValue: 35,
  },
} as const satisfies Record<SimulationEnemyKind, {
  maxHealth: number
  movementSpeed: number
  contactDamage: number
  contactRadius: number
  attackCooldownTicks: number
  contactKnockbackImpulse: number
  scoreValue: number
}>

const DEFAULT_WAVE_TUNING = {
  initialBudget: 6,
  budgetIncreasePerWave: 4,
  initialActiveEnemyCap: 8,
  activeEnemyCapIncreaseEveryWaves: 2,
  activeEnemyCapIncrease: 2,
  maxActiveEnemyCap: 24,
  initialSpawnEveryTicks: 50,
  spawnEveryTicksReductionPerWave: 4,
  minSpawnEveryTicks: 20,
  initialIntermissionTicks: 240,
  intermissionReductionPerWave: 15,
  minIntermissionTicks: 90,
  bruteStartWave: 3,
  bruteEvery: 5,
  runnerStartWave: 4,
  runnerEvery: 4,
  clearScoreBase: 100,
} as const satisfies ResolvedWaveTuning

const PLAYER_RENDER_SCALE = 1.46
const FIREARM_PROJECTILE_RENDER_SCALE = 0.46
const FIREARM_PROJECTILE_RENDER_LENGTHS = {
  pistol: 0.44,
  shotgun: 0.26,
} as const
const FIREARM_PROJECTILE_FIRST_TICK_TRAVEL = {
  pistol: 24 / SIMULATION_TICK_RATE,
  shotgun: 22 / SIMULATION_TICK_RATE,
} as const
const FIREARM_MUZZLE_FORWARD_OFFSETS = {
  pistol: 1.16 * PLAYER_RENDER_SCALE,
  shotgun: 1.5 * PLAYER_RENDER_SCALE,
} as const
const FIREARM_MUZZLE_SIDE_OFFSET = 0.31 * PLAYER_RENDER_SCALE

const WEAPON_DEFINITIONS = {
  pistol: {
    projectileKind: 'pistol-round',
    projectileCount: 1,
    damage: 20,
    cooldownTicks: 18,
    projectileSpeed: 24,
    projectileMass: 0.18,
    lifetimeTicks: 32,
    spreadRadians: 0,
    blastRadius: null,
    fuseTicks: null,
    aimCueDistance: 2.2,
    spawnOffset: firearmProjectileSpawnOffset('pistol'),
    spawnSideOffset: FIREARM_MUZZLE_SIDE_OFFSET,
  },
  shotgun: {
    projectileKind: 'shotgun-pellet',
    projectileCount: 5,
    damage: 16,
    cooldownTicks: 42,
    projectileSpeed: 22,
    projectileMass: 0.7,
    lifetimeTicks: 14,
    spreadRadians: Math.PI / 6,
    blastRadius: null,
    fuseTicks: null,
    aimCueDistance: 1.45,
    spawnOffset: firearmProjectileSpawnOffset('shotgun'),
    spawnSideOffset: FIREARM_MUZZLE_SIDE_OFFSET,
  },
  grenade: {
    projectileKind: 'grenade',
    projectileCount: 1,
    damage: 80,
    cooldownTicks: 60,
    projectileSpeed: 9,
    projectileMass: 6.1,
    lifetimeTicks: 90,
    spreadRadians: 0,
    blastRadius: DEFAULT_BARREL_EXPLOSION_RADIUS,
    fuseTicks: 90,
    aimCueDistance: 3.2,
    spawnOffset: 0.58,
    spawnSideOffset: 0,
  },
} as const satisfies Record<SimulationWeaponKind, {
  projectileKind: SimulationProjectileState['kind']
  projectileCount: number
  damage: number
  cooldownTicks: number
  projectileSpeed: number
  projectileMass: number
  lifetimeTicks: number
  spreadRadians: number
  blastRadius: number | null
  fuseTicks: number | null
  aimCueDistance: number
  spawnOffset: number
  spawnSideOffset: number
}>

function weaponDefinitionSnapshots(): SimulationWeaponDefinitionSnapshots {
  return {
    pistol: weaponDefinitionSnapshot('pistol'),
    shotgun: weaponDefinitionSnapshot('shotgun'),
    grenade: weaponDefinitionSnapshot('grenade'),
  }
}

function weaponDefinitionSnapshot(weapon: SimulationWeaponKind): SimulationWeaponDefinitionSnapshots[SimulationWeaponKind] {
  const definition = WEAPON_DEFINITIONS[weapon]

  return {
    cooldownTicks: definition.cooldownTicks,
    aimCueDistance: definition.aimCueDistance,
    spreadAngles: Array.from({ length: definition.projectileCount }, (_, index) =>
      projectileSpreadAngle(index, definition.projectileCount, definition.spreadRadians),
    ),
    fuseTicks: definition.fuseTicks,
    blastRadius: definition.blastRadius,
  }
}

function firearmProjectileSpawnOffset(weapon: 'pistol' | 'shotgun'): number {
  return FIREARM_MUZZLE_FORWARD_OFFSETS[weapon]
    + (FIREARM_PROJECTILE_RENDER_LENGTHS[weapon] * FIREARM_PROJECTILE_RENDER_SCALE) / 2
    - FIREARM_PROJECTILE_FIRST_TICK_TRAVEL[weapon]
}

export class GameSimulationCore {
  private commandQueue: SimulationInputCommand[] = []
  private eventSeq = 0
  private events: SimulationEvent[] = []
  private generatedEntitySeq = 0
  private lastOutboundSnapshotBytes = 0
  private outboundSnapshotPublishedAtMs: number[] = []
  private peerCount = 0
  private renderFrameDurationMs: number[] = []
  private snapshotSeq = 0
  private state: SimulationState
  private tickDurationMs: number[] = []

  constructor(
    private configuration: GameSimulationConfig,
    private readonly physics: GamePhysicsWorld,
  ) {
    this.state = createInitialState(configuration)
    this.registerInitialEntities(configuration)
  }

  start(): void {
    if (this.state.match.lifecycle === 'running') {
      return
    }

    if (this.state.match.lifecycle === 'ended') {
      throw new Error('Cannot start an ended simulation. Reset before starting another run.')
    }

    const wasLobby = this.state.match.lifecycle === 'lobby'

    this.state.match = {
      ...this.state.match,
      lifecycle: 'running',
      startedAtTick: this.state.clock.tick,
      pausedAtTick: null,
    }
    this.emit({ kind: 'match-started' })

    if (wasLobby) {
      this.startWave(1)
    }
  }

  pause(): void {
    if (this.state.match.lifecycle !== 'running') {
      return
    }

    this.state.match = {
      ...this.state.match,
      lifecycle: 'paused',
      pausedAtTick: this.state.clock.tick,
    }
    this.emit({ kind: 'match-paused' })
  }

  resume(): void {
    if (this.state.match.lifecycle !== 'paused') {
      return
    }

    this.state.match = {
      ...this.state.match,
      lifecycle: 'running',
      pausedAtTick: null,
    }
    this.emit({ kind: 'match-resumed' })
  }

  end(): void {
    if (this.state.match.lifecycle === 'ended') {
      return
    }

    this.state.match = {
      ...this.state.match,
      lifecycle: 'ended',
      endedAtTick: this.state.clock.tick,
      pausedAtTick: null,
      result: {
        score: this.state.match.score,
        waveReached: this.state.match.wave,
        survivalTicks: this.survivalTicks(),
        enemiesDefeated: this.state.match.enemyDefeatCount,
      },
    }
    this.emit({ kind: 'match-ended' })
  }

  reset(configuration: GameSimulationConfig = this.configuration): void {
    this.configuration = structuredClone(configuration)
    this.commandQueue = []
    this.eventSeq = 0
    this.events = []
    this.generatedEntitySeq = 0
    this.lastOutboundSnapshotBytes = 0
    this.outboundSnapshotPublishedAtMs = []
    this.peerCount = 0
    this.renderFrameDurationMs = []
    this.snapshotSeq = 0
    this.tickDurationMs = []
    this.physics.reset()
    this.state = createInitialState(this.configuration)
    this.registerInitialEntities(this.configuration)
  }

  queueCommand(command: SimulationInputCommand): void {
    if (!this.state.entities.players[command.playerId]) {
      throw new Error(`Cannot queue input for unknown player ${command.playerId}.`)
    }

    assertPlayerInputCommand(command)
    this.commandQueue.push(structuredClone(command))
  }

  recordRenderFrame(elapsedMs: number): void {
    if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) {
      throw new Error('Render frame duration must be a positive finite number.')
    }

    pushBounded(this.renderFrameDurationMs, elapsedMs, HEALTH_SAMPLE_SIZE)
  }

  recordPeerCount(peerCount: number): void {
    if (!Number.isInteger(peerCount) || peerCount < 0) {
      throw new Error('Peer count must be a non-negative integer.')
    }

    this.peerCount = peerCount
  }

  recordOutboundSnapshot(
    snapshotBytes: number,
    publishedAtMs: number = performance.now(),
    countTowardRate = true,
  ): void {
    if (!Number.isInteger(snapshotBytes) || snapshotBytes < 0) {
      throw new Error('Outbound snapshot size must be a non-negative integer.')
    }

    if (!Number.isFinite(publishedAtMs) || publishedAtMs < 0) {
      throw new Error('Outbound snapshot time must be a non-negative finite number.')
    }

    this.lastOutboundSnapshotBytes = snapshotBytes
    if (!countTowardRate) {
      return
    }

    this.outboundSnapshotPublishedAtMs.push(publishedAtMs)
    this.pruneOutboundSnapshotSamples(publishedAtMs)
  }

  step(elapsedMs: number): SimulationStepResult {
    if (elapsedMs < 0) {
      throw new Error('Simulation step duration must be zero or greater.')
    }

    if (this.state.match.lifecycle !== 'running') {
      return this.stepResult(0, this.events.length)
    }

    const eventStartIndex = this.events.length
    this.state.clock.accumulatorMs += elapsedMs

    const ticksToRun = Math.floor(
      (this.state.clock.accumulatorMs + Number.EPSILON) / this.state.clock.fixedDeltaMs,
    )

    this.state.clock.accumulatorMs -= ticksToRun * this.state.clock.fixedDeltaMs

    if (this.state.clock.accumulatorMs < Number.EPSILON) {
      this.state.clock.accumulatorMs = 0
    }

    this.advanceTicks(ticksToRun)

    return this.stepResult(ticksToRun, eventStartIndex)
  }

  stepTicks(tickCount: number): SimulationStepResult {
    if (!Number.isInteger(tickCount) || tickCount < 0) {
      throw new Error('Simulation tick count must be a non-negative integer.')
    }

    if (this.state.match.lifecycle !== 'running') {
      return this.stepResult(0, this.events.length)
    }

    const eventStartIndex = this.events.length
    this.advanceTicks(tickCount)

    return this.stepResult(tickCount, eventStartIndex)
  }

  registerPlayer(registration: SimulationPlayerRegistration): SimulationPlayerState {
    if (this.state.entities.players[registration.id]) {
      throw new Error(`Player ${registration.id} is already registered.`)
    }

    const player = createPlayer(registration)
    this.state.entities.players[player.id] = player
    this.physics.registerPlayer(player.id, player.position)
    this.emitEntityEvent('entity-registered', 'player', player.id)

    return structuredClone(player)
  }

  registerEnemy(registration: SimulationEnemyRegistration): SimulationEnemyState {
    assertUnusedEntityId(this.state.entities.enemies, registration.id, 'enemy')

    const enemy = createEnemy(registration)
    this.state.entities.enemies[enemy.id] = enemy
    if (enemy.status === 'active') {
      this.physics.registerEnemy(enemy.id, enemy.position)
    }
    this.emitEntityEvent('entity-registered', 'enemy', enemy.id)

    return structuredClone(enemy)
  }

  registerArenaObject(registration: SimulationArenaObjectRegistration): SimulationArenaObjectState {
    assertUnusedEntityId(this.state.entities.arenaObjects, registration.id, 'arena object')

    const arenaObject = createArenaObject(registration)
    this.state.entities.arenaObjects[arenaObject.id] = arenaObject
    this.physics.registerArenaObject(arenaObject)
    this.emitEntityEvent('entity-registered', 'arena-object', arenaObject.id)

    return structuredClone(arenaObject)
  }

  registerProjectile(registration: SimulationProjectileRegistration): SimulationProjectileState {
    assertUnusedEntityId(this.state.entities.projectiles, registration.id, 'projectile')

    const projectile = createProjectile(registration)
    this.state.entities.projectiles[projectile.id] = projectile
    this.physics.registerProjectile(projectile.id, projectile.position)
    this.emitEntityEvent('entity-registered', 'projectile', projectile.id)

    return structuredClone(projectile)
  }

  registerPickup(registration: SimulationPickupRegistration): SimulationPickupState {
    assertUnusedEntityId(this.state.entities.pickups, registration.id, 'pickup')

    const pickup = createPickup(registration)
    this.state.entities.pickups[pickup.id] = pickup
    this.emitEntityEvent('entity-registered', 'pickup', pickup.id)

    return structuredClone(pickup)
  }

  detonateExplosion(explosion: SimulationExplosionRegistration): void {
    this.resolveExplosions([structuredClone(explosion)])
    this.finishMatchIfAllPlayersDown()
  }

  removeEntity(entityType: SimulationEntityType, entityId: string): void {
    switch (entityType) {
      case 'player':
        this.removePlayer(entityId)
        return
      case 'enemy':
        removeRegisteredEntity(this.state.entities.enemies, entityId, 'enemy')
        this.physics.removeEntity('enemy', entityId)
        break
      case 'arena-object':
        removeRegisteredEntity(this.state.entities.arenaObjects, entityId, 'arena object')
        this.physics.removeEntity('arena-object', entityId)
        break
      case 'projectile':
        removeRegisteredEntity(this.state.entities.projectiles, entityId, 'projectile')
        this.physics.removeEntity('projectile', entityId)
        break
      case 'pickup':
        removeRegisteredEntity(this.state.entities.pickups, entityId, 'pickup')
        break
    }

    this.emitEntityEvent('entity-removed', entityType, entityId)
  }

  inspect(): SimulationInspection {
    return structuredClone({
      state: this.state,
      queuedCommands: this.commandQueue,
      events: this.events,
    })
  }

  snapshot(): SimulationSnapshot {
    this.snapshotSeq += 1

    return structuredClone({
      matchId: this.state.match.id,
      snapshotSeq: this.snapshotSeq,
      tick: this.state.clock.tick,
      tickRate: this.state.clock.tickRate,
      lifecycle: this.state.match.lifecycle,
      health: this.healthSnapshot(),
      weaponDefinitions: weaponDefinitionSnapshots(),
      inputSeqByPlayer: this.inputSeqByPlayer(),
      match: this.state.match,
      players: sortedEntities(this.state.entities.players),
      enemies: sortedEntities(this.state.entities.enemies),
      arenaObjects: sortedEntities(this.state.entities.arenaObjects),
      projectiles: sortedEntities(this.state.entities.projectiles),
      pickups: sortedEntities(this.state.entities.pickups),
    })
  }

  private advanceTicks(tickCount: number): void {
    for (let i = 0; i < tickCount; i += 1) {
      const startedAtMs = performance.now()

      this.state.clock.tick += 1
      this.state.clock.elapsedMs = this.state.clock.tick * this.state.clock.fixedDeltaMs
      this.applyQueuedCommands()
      this.tickWeaponCooldowns()
      this.fireReadyWeapons()
      this.advanceWaveIntermission()
      this.spawnWaveEnemies()
      this.spawnBreakablePropsOverTime()
      this.activateSpawningEnemies()
      this.updateEnemyBehavior()
      this.preparePhysicsStep()
      this.resolvePhysicsCollisions(this.physics.step())
      this.advanceProjectileLifetimes()
      this.syncPhysicsState()
      this.resolveEnemyContactAttacks()
      this.finishCurrentWaveIfCleared()
      this.collectPickups()
      this.decayKnockback()
      this.resolveRevives()
      this.recordTickDuration(performance.now() - startedAtMs)
      if (this.finishMatchIfAllPlayersDown()) {
        break
      }
    }
  }

  private spawnBreakablePropsOverTime(): void {
    if (this.state.match.startedAtTick === null) {
      return
    }

    const runTick = this.state.clock.tick - this.state.match.startedAtTick

    if (
      runTick < BREAKABLE_PROP_SPAWN_START_TICKS
      || (runTick - BREAKABLE_PROP_SPAWN_START_TICKS) % BREAKABLE_PROP_SPAWN_INTERVAL_TICKS !== 0
      || this.activeBreakablePropCount() >= BREAKABLE_PROP_SPAWN_ACTIVE_LIMIT
      || this.dynamicBodyCount() >= FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxDynamicBodies
    ) {
      return
    }

    const bounds = this.playableArenaBounds()

    if (!bounds) {
      return
    }

    const position = this.breakablePropSpawnPosition(bounds, runTick)

    if (!position) {
      return
    }

    const kind = BREAKABLE_PROP_SPAWN_KINDS[
      stableIndexFromId(`${this.state.match.id}:${runTick}:breakable-kind`, BREAKABLE_PROP_SPAWN_KINDS.length)
    ]!

    this.registerArenaObject({
      id: `timed-${kind}-${runTick}`,
      kind,
      position,
      size: { x: 1, y: 1 },
      solid: true,
    })
  }

  private breakablePropSpawnPosition(bounds: ArenaBounds, runTick: number): SimulationVector | null {
    const startIndex = stableIndexFromId(
      `${this.state.match.id}:${runTick}:breakable-position`,
      BREAKABLE_PROP_SPAWN_CANDIDATES.length,
    )

    for (let offset = 0; offset < BREAKABLE_PROP_SPAWN_CANDIDATES.length; offset += 1) {
      const ratio = BREAKABLE_PROP_SPAWN_CANDIDATES[
        (startIndex + offset) % BREAKABLE_PROP_SPAWN_CANDIDATES.length
      ]!
      const position = {
        x: roundSpawnCoordinate(lerp(bounds.minX, bounds.maxX, (ratio.x + 1) / 2)),
        y: roundSpawnCoordinate(lerp(bounds.minY, bounds.maxY, (ratio.y + 1) / 2)),
      }

      if (this.canSpawnBreakablePropAt(position)) {
        return position
      }
    }

    return null
  }

  private playableArenaBounds(): ArenaBounds | null {
    const walls = sortedEntities(this.state.entities.arenaObjects)
      .filter(arenaObject => arenaObject.kind === 'wall' && arenaObject.status === 'intact')
    const verticalWalls = walls.filter(arenaObject => arenaObject.size.x <= arenaObject.size.y)
      .sort((left, right) => left.position.x - right.position.x)
    const horizontalWalls = walls.filter(arenaObject => arenaObject.size.y < arenaObject.size.x)
      .sort((left, right) => left.position.y - right.position.y)
    const west = verticalWalls[0]
    const east = verticalWalls.at(-1)
    const north = horizontalWalls[0]
    const south = horizontalWalls.at(-1)

    if (!west || !east || !north || !south || west.id === east.id || north.id === south.id) {
      return null
    }

    const bounds = {
      minX: west.position.x + west.size.x / 2 + BREAKABLE_PROP_WALL_CLEARANCE,
      maxX: east.position.x - east.size.x / 2 - BREAKABLE_PROP_WALL_CLEARANCE,
      minY: north.position.y + north.size.y / 2 + BREAKABLE_PROP_WALL_CLEARANCE,
      maxY: south.position.y - south.size.y / 2 - BREAKABLE_PROP_WALL_CLEARANCE,
    }

    return bounds.minX < bounds.maxX && bounds.minY < bounds.maxY ? bounds : null
  }

  private canSpawnBreakablePropAt(position: SimulationVector): boolean {
    for (const arenaObject of sortedEntities(this.state.entities.arenaObjects)) {
      if (
        arenaObject.status === 'intact'
        && distanceToRectangle(position, arenaObject) < BREAKABLE_PROP_OBJECT_CLEARANCE
      ) {
        return false
      }
    }

    for (const player of sortedEntities(this.state.entities.players)) {
      if (
        player.status === 'alive'
        && distanceBetween(position, player.position) < BREAKABLE_PROP_PLAYER_CLEARANCE
      ) {
        return false
      }
    }

    for (const enemy of sortedEntities(this.state.entities.enemies)) {
      if (
        (enemy.status === 'active' || enemy.status === 'spawning')
        && distanceBetween(position, enemy.position) < BREAKABLE_PROP_ENEMY_CLEARANCE
      ) {
        return false
      }
    }

    return true
  }

  private applyQueuedCommands(): void {
    const commands = this.commandQueue
    this.commandQueue = []

    for (const command of commands) {
      const player = this.state.entities.players[command.playerId]

      if (!player || player.status !== 'alive') {
        continue
      }

      const movementIntent = normalizeVector(command.movement)
      const aimDirection = normalizeAim(command.aim, player.aimDirection)

      this.state.entities.players[player.id] = {
        ...player,
        movementIntent,
        aimDirection,
        firing: command.firing,
        currentWeapon: this.resolveWeaponSwitch(player, command.switchWeapon),
        lastInputSeq: command.inputSeq,
        lastInputTick: this.state.clock.tick,
      }
      this.emit({
        kind: 'player-input-applied',
        playerId: player.id,
        inputSeq: command.inputSeq,
      })
    }
  }

  private tickWeaponCooldowns(): void {
    for (const player of sortedEntities(this.state.entities.players)) {
      this.state.entities.players[player.id] = {
        ...player,
        weapons: mapWeapons(player.weapons, weapon => ({
          ...weapon,
          cooldownTicksRemaining: Math.max(0, weapon.cooldownTicksRemaining - 1),
        })),
      }
    }
  }

  private fireReadyWeapons(): void {
    for (const player of sortedEntities(this.state.entities.players)) {
      if (player.status !== 'alive' || !player.firing) {
        continue
      }

      const weapon = player.weapons[player.currentWeapon]

      if (!weapon.available || weapon.cooldownTicksRemaining > 0 || weapon.ammo === 0) {
        continue
      }

      if (!this.hasProjectileBudget(WEAPON_DEFINITIONS[player.currentWeapon].projectileCount)) {
        continue
      }

      const projectileIds = this.spawnWeaponProjectiles(player)
      const consumedWeapon = player.weapons[player.currentWeapon]
      const ammo = consumedWeapon.ammo === null ? null : consumedWeapon.ammo - 1

      this.state.entities.players[player.id] = {
        ...player,
        weapons: {
          ...player.weapons,
          [player.currentWeapon]: {
            ...consumedWeapon,
            ammo,
            cooldownTicksRemaining: WEAPON_DEFINITIONS[player.currentWeapon].cooldownTicks,
          },
        },
      }
      this.emit({
        kind: 'weapon-fired',
        playerId: player.id,
        entityId: player.currentWeapon,
        position: player.position,
        spawnedEntityIds: projectileIds,
      })
    }
  }

  private spawnWeaponProjectiles(player: SimulationPlayerState): string[] {
    const definition = WEAPON_DEFINITIONS[player.currentWeapon]
    const aimDirection = normalizeAim(player.aimDirection, { x: 1, y: 0 })
    const spawnPosition = {
      x: player.position.x + aimDirection.x * definition.spawnOffset - aimDirection.y * definition.spawnSideOffset,
      y: player.position.y + aimDirection.y * definition.spawnOffset + aimDirection.x * definition.spawnSideOffset,
    }
    const projectileIds: string[] = []

    for (let index = 0; index < definition.projectileCount; index += 1) {
      const direction = rotateVector(
        aimDirection,
        projectileSpreadAngle(index, definition.projectileCount, definition.spreadRadians),
      )
      this.generatedEntitySeq += 1
      const id = `${player.id}-${definition.projectileKind}-${this.generatedEntitySeq}`
      this.registerProjectile({
        id,
        kind: definition.projectileKind,
        ownerPlayerId: player.id,
        position: spawnPosition,
        velocity: {
          x: direction.x * definition.projectileSpeed,
          y: direction.y * definition.projectileSpeed,
        },
        damage: definition.damage,
        knockbackImpulse: projectileKnockbackImpulse(definition),
        blastRadius: definition.blastRadius,
        lifetimeTicks: definition.lifetimeTicks,
      })
      projectileIds.push(id)
    }

    return projectileIds
  }

  private resolveWeaponSwitch(
    player: SimulationPlayerState,
    switchWeapon: SimulationWeaponSwitchIntent,
  ): SimulationWeaponKind {
    switch (switchWeapon) {
      case 'none':
        return player.currentWeapon
      case 'next':
        return this.cycleWeapon(player, 1)
      case 'previous':
        return this.cycleWeapon(player, -1)
      case 'pistol':
      case 'shotgun':
      case 'grenade':
        return player.weapons[switchWeapon].available ? switchWeapon : player.currentWeapon
    }
  }

  private cycleWeapon(player: SimulationPlayerState, direction: 1 | -1): SimulationWeaponKind {
    const availableWeapons = WEAPON_ORDER.filter(weapon => player.weapons[weapon].available)
    const currentIndex = availableWeapons.indexOf(player.currentWeapon)
    const safeIndex = currentIndex === -1 ? 0 : currentIndex
    const nextIndex = (safeIndex + direction + availableWeapons.length) % availableWeapons.length

    return availableWeapons[nextIndex] ?? 'pistol'
  }

  private advanceWaveIntermission(): void {
    const waveState = this.state.match.waveState

    if (waveState.phase !== 'intermission') {
      return
    }

    const intermissionTicksRemaining = Math.max(0, waveState.intermissionTicksRemaining - 1)

    if (intermissionTicksRemaining > 0) {
      this.state.match = {
        ...this.state.match,
        waveState: {
          ...waveState,
          intermissionTicksRemaining,
        },
      }
      return
    }

    this.startWave(waveState.wave + 1)
  }

  private spawnWaveEnemies(): void {
    const waveState = this.state.match.waveState

    if (
      waveState.phase !== 'spawning'
      || waveState.entrances.length === 0
      || waveState.spawned >= waveState.budget
      || this.state.clock.tick < (waveState.nextSpawnTick ?? 0)
      || this.activeEnemyCount() >= Math.min(waveState.activeEnemyCap, FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxActiveEnemies)
      || this.dynamicBodyCount() >= FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxDynamicBodies
    ) {
      return
    }

    const enemyKind = waveEnemyKind(waveState, this.waveTuning())
    const entrance = waveState.entrances[waveState.entranceIndex % waveState.entrances.length]

    if (!entrance) {
      return
    }

    const nextSpawnNumber = waveState.spawned + 1
    const spawnStartedTick = this.state.clock.tick
    this.registerEnemy({
      id: `wave-${waveState.wave}-${enemyKind}-${nextSpawnNumber}`,
      kind: enemyKind,
      status: 'spawning',
      position: entrance,
      waveNumber: waveState.wave,
      spawnStartedTick,
      spawnActivationTick: spawnStartedTick + ENEMY_SPAWN_TELEGRAPH_TICKS,
    })

    this.state.match = {
      ...this.state.match,
      waveState: {
        ...this.state.match.waveState,
        spawned: nextSpawnNumber,
        nextSpawnTick: this.state.clock.tick + waveState.spawnEveryTicks,
        entranceIndex: waveState.entranceIndex + 1,
      },
    }
  }

  private activateSpawningEnemies(): void {
    for (const enemy of sortedEntities(this.state.entities.enemies)) {
      if (
        enemy.status !== 'spawning'
        || enemy.spawnActivationTick === null
        || this.state.clock.tick < enemy.spawnActivationTick
      ) {
        continue
      }

      this.state.entities.enemies[enemy.id] = {
        ...enemy,
        status: 'active',
        // Active enemy cooldowns decrement later in this tick.
        attackCooldownTicksRemaining: Math.max(
          enemy.attackCooldownTicksRemaining,
          ENEMY_SPAWN_CONTACT_GRACE_TICKS + 1,
        ),
      }
      this.physics.registerEnemy(enemy.id, enemy.position)
    }
  }

  private updateEnemyBehavior(): void {
    const activeEnemies = sortedEntities(this.state.entities.enemies)
      .filter(enemy => enemy.status === 'active')

    for (const enemy of sortedEntities(this.state.entities.enemies)) {
      if (enemy.status !== 'active') {
        this.state.entities.enemies[enemy.id] = {
          ...enemy,
          velocity: { x: 0, y: 0 },
        }
        continue
      }

      const target = this.nearestAlivePlayer(enemy)
      const velocity = target
        ? this.enemySteeringVelocity(enemy, target, activeEnemies)
        : { x: 0, y: 0 }

      this.state.entities.enemies[enemy.id] = {
        ...enemy,
        targetPlayerId: target?.id ?? null,
        velocity,
        attackCooldownTicksRemaining: Math.max(0, enemy.attackCooldownTicksRemaining - 1),
      }
    }
  }

  private enemySteeringVelocity(
    enemy: SimulationEnemyState,
    target: SimulationPlayerState,
    activeEnemies: readonly SimulationEnemyState[],
  ): SimulationVector {
    const pursuitDirection = normalizeVector({
      x: target.position.x - enemy.position.x,
      y: target.position.y - enemy.position.y,
    })
    const separation = enemySeparation(enemy, activeEnemies)
    const separatedDirection = normalizeOrFallback(
      addVectors(pursuitDirection, separation),
      pursuitDirection,
    )
    const direction = this.slideEnemyAroundObstacles(enemy, target, separatedDirection)

    return scaleVector(direction, enemy.movementSpeed)
  }

  private slideEnemyAroundObstacles(
    enemy: SimulationEnemyState,
    target: SimulationPlayerState,
    direction: SimulationVector,
  ): SimulationVector {
    if (direction.x === 0 && direction.y === 0) {
      return direction
    }

    const projectedPosition = addVectors(
      enemy.position,
      scaleVector(direction, ENEMY_OBSTACLE_LOOKAHEAD_DISTANCE),
    )
    const obstacle = this.nearestEnemySteeringObstacle(enemy.position, projectedPosition)

    if (!obstacle) {
      return direction
    }

    return normalizeOrFallback(
      addVectors(
        direction,
        scaleVector(
          enemyObstacleSlideDirection(enemy, target, obstacle),
          ENEMY_OBSTACLE_SLIDE_WEIGHT,
        ),
      ),
      direction,
    )
  }

  private nearestEnemySteeringObstacle(
    start: SimulationVector,
    end: SimulationVector,
  ): SimulationArenaObjectState | null {
    return sortedEntities(this.state.entities.arenaObjects)
      .filter(arenaObject =>
        arenaObject.status === 'intact'
        && arenaObject.solid
        && segmentIntersectsExpandedRectangle(start, end, arenaObject, ENEMY_OBSTACLE_PADDING),
      )
      .sort((left, right) =>
        distanceToRectangle(start, left) - distanceToRectangle(start, right),
      )[0] ?? null
  }

  private nearestAlivePlayer(enemy: SimulationEnemyState): SimulationPlayerState | null {
    const players = sortedEntities(this.state.entities.players)
      .filter(player => player.status === 'alive')
      .sort((left, right) =>
        distanceBetween(enemy.position, left.position) - distanceBetween(enemy.position, right.position),
      )

    return players[0] ?? null
  }

  private preparePhysicsStep(): void {
    for (const player of sortedEntities(this.state.entities.players)) {
      const velocity = {
        x: player.status === 'alive'
          ? player.movementIntent.x * player.movementSpeed + player.knockbackVelocity.x
          : 0,
        y: player.status === 'alive'
          ? player.movementIntent.y * player.movementSpeed + player.knockbackVelocity.y
          : 0,
      }
      this.state.entities.players[player.id] = {
        ...player,
        velocity,
      }
      this.physics.setVelocity('player', player.id, velocity)
    }

    for (const enemy of sortedEntities(this.state.entities.enemies)) {
      const velocity = enemy.status === 'active'
        ? addVectors(enemy.velocity, enemy.knockbackVelocity)
        : { x: 0, y: 0 }

      this.state.entities.enemies[enemy.id] = {
        ...enemy,
        velocity,
      }
      this.physics.setVelocity('enemy', enemy.id, velocity)
    }

    for (const projectile of sortedEntities(this.state.entities.projectiles)) {
      this.physics.setVelocity('projectile', projectile.id, projectile.velocity)
    }

    for (const arenaObject of sortedEntities(this.state.entities.arenaObjects)) {
      if (arenaObject.status !== 'intact' || arenaObject.bodyMode !== 'dynamic') {
        continue
      }

      const velocity = addVectors(arenaObject.velocity, arenaObject.knockbackVelocity)
      this.state.entities.arenaObjects[arenaObject.id] = {
        ...arenaObject,
        velocity,
      }
      this.physics.setVelocity('arena-object', arenaObject.id, velocity)
    }
  }

  private resolvePhysicsCollisions(collisions: PhysicsCollision[]): void {
    for (const collision of collisions) {
      const projectileRef = pickRef(collision, 'projectile')

      if (projectileRef) {
        this.resolveProjectileCollision(projectileRef, otherRef(collision, projectileRef))
        continue
      }

      const debrisRef = pickCategory(collision, 'debris')
      const enemyRef = pickRef(collision, 'enemy')

      if (debrisRef && enemyRef) {
        this.damageEnemy(enemyRef.entityId, DEFAULT_ARENA_OBJECT_DAMAGE)
      }
    }
  }

  private resolveProjectileCollision(projectileRef: PhysicsEntityRef, targetRef: PhysicsEntityRef): void {
    const storedProjectile = this.state.entities.projectiles[projectileRef.entityId]

    if (!storedProjectile) {
      return
    }

    const bodyState = this.physics.bodyState('projectile', storedProjectile.id)
    const projectile = bodyState
      ? { ...storedProjectile, position: bodyState.position }
      : storedProjectile

    if (projectile.kind === 'grenade') {
      this.resolveGrenadeCollision(projectile, targetRef)
      return
    }

    switch (targetRef.entityType) {
      case 'enemy':
        this.damageEnemy(targetRef.entityId, projectile.damage)
        this.applyKnockback(
          'enemy',
          targetRef.entityId,
          normalizeVector(projectile.velocity),
          projectile.knockbackImpulse,
        )
        break
      case 'arena-object':
        this.resolveExplosions(this.damageArenaObject(
          targetRef.entityId,
          projectile.damage,
          normalizeVector(projectile.velocity),
        ))
        break
      case 'player':
      case 'projectile':
        break
    }

    this.removeProjectile(projectile.id)
  }

  private resolveGrenadeCollision(projectile: SimulationProjectileState, targetRef: PhysicsEntityRef): void {
    const wall = targetRef.category === 'wall'
      ? this.state.entities.arenaObjects[targetRef.entityId]
      : null

    if (wall?.kind === 'wall') {
      const position = grenadeWallBouncePosition(projectile.position, projectile.velocity, wall)
      const velocity = grenadeWallBounceVelocity(projectile.velocity, wall)

      this.state.entities.projectiles[projectile.id] = {
        ...projectile,
        position,
        velocity,
      }
      this.physics.setPosition('projectile', projectile.id, position)
      this.physics.setVelocity('projectile', projectile.id, velocity)
      return
    }

    const targetPosition = this.collisionTargetPosition(targetRef)

    if (!targetPosition) {
      return
    }

    const collisionNormal = normalizeOrFallback(
      subtractVectors(projectile.position, targetPosition),
      scaleVector(normalizeOrFallback(projectile.velocity, { x: 1, y: 0 }), -1),
    )
    const velocity = scaleVector(
      reflectVector(projectile.velocity, collisionNormal),
      GRENADE_COLLISION_BOUNCE_DAMPING,
    )

    this.state.entities.projectiles[projectile.id] = {
      ...projectile,
      velocity,
    }
    this.physics.setVelocity('projectile', projectile.id, velocity)
  }

  private collisionTargetPosition(targetRef: PhysicsEntityRef): SimulationVector | null {
    const bodyState = this.physics.bodyState(targetRef.entityType, targetRef.entityId)

    if (bodyState) {
      return bodyState.position
    }

    switch (targetRef.entityType) {
      case 'player':
        return this.state.entities.players[targetRef.entityId as SimulationPlayerId]?.position ?? null
      case 'enemy':
        return this.state.entities.enemies[targetRef.entityId]?.position ?? null
      case 'arena-object':
        return this.state.entities.arenaObjects[targetRef.entityId]?.position ?? null
      case 'projectile':
        return this.state.entities.projectiles[targetRef.entityId]?.position ?? null
    }
  }

  private advanceProjectileLifetimes(): void {
    for (const projectile of sortedEntities(this.state.entities.projectiles)) {
      const nextProjectile = {
        ...projectile,
        ageTicks: projectile.ageTicks + 1,
      }

      if (nextProjectile.ageTicks >= nextProjectile.lifetimeTicks) {
        if (nextProjectile.blastRadius !== null) {
          this.resolveExplosions([projectileExplosion(nextProjectile)])
        }

        this.removeProjectile(nextProjectile.id)
        continue
      }

      this.state.entities.projectiles[nextProjectile.id] = nextProjectile
    }
  }

  private syncPhysicsState(): void {
    for (const player of sortedEntities(this.state.entities.players)) {
      const bodyState = this.physics.bodyState('player', player.id)

      if (!bodyState) {
        continue
      }

      this.state.entities.players[player.id] = {
        ...player,
        position: bodyState.position,
        velocity: bodyState.velocity,
      }
    }

    for (const enemy of sortedEntities(this.state.entities.enemies)) {
      const bodyState = this.physics.bodyState('enemy', enemy.id)

      if (!bodyState) {
        continue
      }

      this.state.entities.enemies[enemy.id] = {
        ...enemy,
        position: bodyState.position,
        velocity: bodyState.velocity,
      }
    }

    for (const projectile of sortedEntities(this.state.entities.projectiles)) {
      const bodyState = this.physics.bodyState('projectile', projectile.id)

      if (!bodyState) {
        continue
      }

      this.state.entities.projectiles[projectile.id] = {
        ...projectile,
        position: bodyState.position,
      }
    }

    for (const arenaObject of sortedEntities(this.state.entities.arenaObjects)) {
      if (arenaObject.status !== 'intact' || arenaObject.bodyMode !== 'dynamic') {
        continue
      }

      const bodyState = this.physics.bodyState('arena-object', arenaObject.id)

      if (!bodyState) {
        continue
      }

      this.state.entities.arenaObjects[arenaObject.id] = {
        ...arenaObject,
        position: bodyState.position,
        velocity: bodyState.velocity,
      }
    }
  }

  private resolveEnemyContactAttacks(): void {
    for (const enemy of sortedEntities(this.state.entities.enemies)) {
      if (enemy.status !== 'active' || enemy.attackCooldownTicksRemaining > 0 || !enemy.targetPlayerId) {
        continue
      }

      const player = this.state.entities.players[enemy.targetPlayerId]

      if (!player || player.status !== 'alive') {
        continue
      }

      const direction = normalizeVector({
        x: player.position.x - enemy.position.x,
        y: player.position.y - enemy.position.y,
      })

      if (distanceBetween(enemy.position, player.position) > enemy.contactRadius) {
        continue
      }

      this.damagePlayer(player.id, enemy.contactDamage)
      this.applyKnockback('player', player.id, direction, enemy.contactKnockbackImpulse)

      const currentEnemy = this.state.entities.enemies[enemy.id]

      if (currentEnemy && currentEnemy.status === 'active') {
        this.state.entities.enemies[enemy.id] = {
          ...currentEnemy,
          attackCooldownTicksRemaining: currentEnemy.attackCooldownTicks,
        }
      }
    }
  }

  private finishCurrentWaveIfCleared(): void {
    const waveState = this.state.match.waveState

    if (
      waveState.phase !== 'spawning'
      || waveState.spawned < waveState.budget
      || this.activeWaveEnemyCount(waveState.wave) > 0
    ) {
      return
    }

    const tuning = this.waveTuning()
    const spawnedEntityIds = this.spawnIntermissionPickup(waveState.wave)

    this.state.match = {
      ...this.state.match,
      score: this.state.match.score + waveState.wave * tuning.clearScoreBase,
      waveState: {
        ...waveState,
        defeated: waveState.budget,
        phase: 'intermission',
        nextSpawnTick: null,
        intermissionTicksRemaining: waveIntermissionTicks(waveState.wave, tuning),
      },
    }
    this.emit({
      kind: 'wave-cleared',
      entityId: `wave-${waveState.wave}`,
      spawnedEntityIds,
    })
  }

  private spawnIntermissionPickup(waveNumber: number): string[] {
    return this.spawnPickup(
      `wave-${waveNumber}`,
      intermissionPickupPosition(waveNumber, this.spawnMarkers()),
      pickupDefinition(INTERMISSION_PICKUPS, waveNumber - 1),
    )
  }

  private spawnEnemyDrop(enemy: SimulationEnemyState, defeatCount: number): string[] {
    if (defeatCount % ENEMY_PICKUP_DROP_INTERVAL !== 0) {
      return []
    }

    return this.spawnPickup(
      `enemy-${enemy.id}`,
      enemy.position,
      pickupDefinition(ENEMY_DROP_PICKUPS, defeatCount / ENEMY_PICKUP_DROP_INTERVAL - 1),
    )
  }

  private spawnCratePickup(arenaObject: SimulationArenaObjectState): string[] {
    return this.spawnPickup(
      `crate-${arenaObject.id}`,
      arenaObject.position,
      pickupDefinition(CRATE_PICKUPS, this.generatedEntitySeq),
    )
  }

  private spawnPickup(
    sourceId: string,
    position: SimulationVector,
    pickup: PickupSpawnDefinition,
  ): string[] {
    this.generatedEntitySeq += 1
    const id = `${sourceId}-${pickup.kind}-${this.generatedEntitySeq}`

    this.registerPickup({
      id,
      kind: pickup.kind,
      position,
      amount: pickup.amount,
    })

    return [id]
  }

  private collectPickups(): void {
    for (const pickup of sortedEntities(this.state.entities.pickups)) {
      if (!pickup.available) {
        continue
      }

      const player = sortedEntities(this.state.entities.players)
        .find(candidate =>
          candidate.status === 'alive'
          && distanceBetween(candidate.position, pickup.position) <= PICKUP_COLLECTION_RADIUS,
        )

      if (!player) {
        continue
      }

      this.applyPickup(player.id, pickup.id)
    }
  }

  private applyPickup(playerId: SimulationPlayerId, pickupId: string): void {
    const player = this.state.entities.players[playerId]
    const pickup = this.state.entities.pickups[pickupId]

    if (!player || !pickup || !pickup.available) {
      return
    }

    this.state.entities.players[player.id] = applyPickupToPlayer(player, pickup)
    Reflect.deleteProperty(this.state.entities.pickups, pickup.id)
    this.emit({
      kind: 'pickup-collected',
      entityId: pickup.id,
      playerId: player.id,
      position: pickup.position,
    })
    this.emitEntityEvent('entity-removed', 'pickup', pickup.id)
  }

  private decayKnockback(): void {
    for (const player of sortedEntities(this.state.entities.players)) {
      this.state.entities.players[player.id] = {
        ...player,
        knockbackVelocity: decayVector(player.knockbackVelocity),
      }
    }

    for (const enemy of sortedEntities(this.state.entities.enemies)) {
      this.state.entities.enemies[enemy.id] = {
        ...enemy,
        knockbackVelocity: decayVector(enemy.knockbackVelocity),
      }
    }

    for (const arenaObject of sortedEntities(this.state.entities.arenaObjects)) {
      if (arenaObject.bodyMode !== 'dynamic') {
        continue
      }

      this.state.entities.arenaObjects[arenaObject.id] = {
        ...arenaObject,
        knockbackVelocity: decayVector(arenaObject.knockbackVelocity),
      }
    }
  }

  private resolveRevives(): void {
    const players = sortedEntities(this.state.entities.players)
    const alivePlayers = players.filter(player => player.status === 'alive')

    for (const downedPlayer of players.filter(player => player.status === 'down')) {
      const previousRevive = downedPlayer.revive ?? createReviveState()
      const blockingEnemy = this.reviveBlockingEnemy(downedPlayer)

      if (blockingEnemy) {
        this.state.entities.players[downedPlayer.id] = {
          ...downedPlayer,
          revive: createReviveState({
            blockedByEnemyId: blockingEnemy.id,
          }),
        }
        continue
      }

      const reviver = this.reviveCandidate(downedPlayer, alivePlayers, previousRevive.reviverPlayerId)

      if (!reviver) {
        this.state.entities.players[downedPlayer.id] = {
          ...downedPlayer,
          revive: createReviveState(),
        }
        continue
      }

      const progressTicks = previousRevive.reviverPlayerId === reviver.id
        ? previousRevive.progressTicks + 1
        : 1

      if (progressTicks >= PLAYER_REVIVE_REQUIRED_TICKS) {
        this.revivePlayer(downedPlayer, reviver.id)
        continue
      }

      this.state.entities.players[downedPlayer.id] = {
        ...downedPlayer,
        revive: createReviveState({
          reviverPlayerId: reviver.id,
          progressTicks,
        }),
      }
    }
  }

  private reviveCandidate(
    downedPlayer: SimulationPlayerState,
    alivePlayers: readonly SimulationPlayerState[],
    previousReviverId: SimulationPlayerId | null,
  ): SimulationPlayerState | null {
    const previousReviver = previousReviverId
      ? alivePlayers.find(player =>
          player.id === previousReviverId
          && distanceBetween(player.position, downedPlayer.position) <= PLAYER_REVIVE_RADIUS,
        )
      : null

    if (previousReviver) {
      return previousReviver
    }

    return alivePlayers
      .filter(player => distanceBetween(player.position, downedPlayer.position) <= PLAYER_REVIVE_RADIUS)
      .sort((left, right) =>
        distanceBetween(left.position, downedPlayer.position) - distanceBetween(right.position, downedPlayer.position),
      )[0] ?? null
  }

  private reviveBlockingEnemy(downedPlayer: SimulationPlayerState): SimulationEnemyState | null {
    return sortedEntities(this.state.entities.enemies)
      .filter(enemy =>
        enemy.status === 'active'
        && distanceBetween(enemy.position, downedPlayer.position) <= PLAYER_REVIVE_COMBAT_BLOCK_RADIUS,
      )
      .sort((left, right) =>
        distanceBetween(left.position, downedPlayer.position) - distanceBetween(right.position, downedPlayer.position),
      )[0] ?? null
  }

  private revivePlayer(downedPlayer: SimulationPlayerState, reviverPlayerId: SimulationPlayerId): void {
    const revivedPlayer = {
      ...downedPlayer,
      status: 'alive' as const,
      health: Math.min(downedPlayer.maxHealth, PLAYER_REVIVE_RESTORE_HEALTH),
      revive: null,
      velocity: { x: 0, y: 0 },
      knockbackVelocity: { x: 0, y: 0 },
      movementIntent: { x: 0, y: 0 },
      firing: false,
    }

    this.state.entities.players[downedPlayer.id] = revivedPlayer
    this.physics.registerPlayer(revivedPlayer.id, revivedPlayer.position)
    this.emit({
      kind: 'player-revived',
      playerId: revivedPlayer.id,
      reviverPlayerId,
      position: revivedPlayer.position,
    })
  }

  private damageEnemy(enemyId: string, damage: number): void {
    const enemy = this.state.entities.enemies[enemyId]

    if (!enemy || enemy.status !== 'active') {
      return
    }

    const health = Math.max(0, enemy.health - damage)
    this.state.entities.enemies[enemy.id] = {
      ...enemy,
      health,
      status: health === 0 ? 'defeated' : enemy.status,
    }

    if (health === 0) {
      this.physics.removeEntity('enemy', enemy.id)
      this.state.match.enemyDefeatCount += 1
      this.state.match.score += enemy.scoreValue
      this.markWaveEnemyDefeated(enemy.waveNumber)
      this.emit({
        kind: 'enemy-defeated',
        entityId: enemy.id,
        position: enemy.position,
        spawnedEntityIds: this.spawnEnemyDrop(enemy, this.state.match.enemyDefeatCount),
      })
      Reflect.deleteProperty(this.state.entities.enemies, enemy.id)
      this.emitEntityEvent('entity-removed', 'enemy', enemy.id)
    }
  }

  private markWaveEnemyDefeated(waveNumber: number | null): void {
    const waveState = this.state.match.waveState

    if (waveNumber === null || waveState.wave !== waveNumber) {
      return
    }

    this.state.match = {
      ...this.state.match,
      waveState: {
        ...waveState,
        defeated: Math.min(waveState.budget, waveState.defeated + 1),
      },
    }
  }

  private damagePlayer(playerId: SimulationPlayerId, damage: number): void {
    const player = this.state.entities.players[playerId]

    if (!player || player.status !== 'alive') {
      return
    }

    const health = Math.max(0, player.health - damage)
    this.state.entities.players[player.id] = {
      ...player,
      health,
      status: health === 0 ? 'down' : player.status,
      velocity: health === 0 ? { x: 0, y: 0 } : player.velocity,
      knockbackVelocity: health === 0 ? { x: 0, y: 0 } : player.knockbackVelocity,
      movementIntent: health === 0 ? { x: 0, y: 0 } : player.movementIntent,
      firing: health === 0 ? false : player.firing,
      revive: health === 0 ? createReviveState() : player.revive,
    }

    if (health === 0) {
      this.physics.removeEntity('player', player.id)
      this.emit({ kind: 'player-downed', playerId: player.id })
    }
  }

  private damageArenaObject(
    arenaObjectId: string,
    damage: number,
    destructionDirection?: SimulationVector,
  ): SimulationExplosionRegistration[] {
    const arenaObject = this.state.entities.arenaObjects[arenaObjectId]

    if (
      !arenaObject
      || arenaObject.status !== 'intact'
      || arenaObject.kind === 'wall'
      || arenaObject.kind === 'entrance'
      || arenaObject.kind === 'spawn'
    ) {
      return []
    }

    const health = Math.max(0, arenaObject.health - damage)
    this.state.entities.arenaObjects[arenaObject.id] = {
      ...arenaObject,
      health,
    }

    if (health === 0) {
      return this.destroyArenaObject(arenaObject.id, destructionDirection)
    }

    return []
  }

  private destroyArenaObject(
    arenaObjectId: string,
    destructionDirection?: SimulationVector,
  ): SimulationExplosionRegistration[] {
    const arenaObject = this.state.entities.arenaObjects[arenaObjectId]

    if (!arenaObject || arenaObject.status === 'destroyed') {
      return []
    }

    const spawnedEntityIds = arenaObject.kind === 'crate'
      ? [
          ...this.spawnGameplayDebris(arenaObject, destructionDirection),
          ...this.spawnCratePickup(arenaObject),
        ]
      : []

    this.state.entities.arenaObjects[arenaObject.id] = {
      ...arenaObject,
      status: 'destroyed',
      solid: false,
      health: 0,
      velocity: { x: 0, y: 0 },
      knockbackVelocity: { x: 0, y: 0 },
    }
    this.physics.removeEntity('arena-object', arenaObject.id)
    this.emit({
      kind: 'breakable-destroyed',
      entityId: arenaObject.id,
      position: cloneVector(arenaObject.position),
      spawnedEntityIds,
    })

    if (arenaObject.kind !== 'barrel') {
      return []
    }

    return [barrelExplosion(arenaObject)]
  }

  private spawnGameplayDebris(
    source: SimulationArenaObjectState,
    destructionDirection?: SimulationVector,
  ): string[] {
    const spawnedEntityIds: string[] = []
    const budgetRemaining = Math.min(
      FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxGameplayDebris - this.gameplayDebrisCount(),
      FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxDynamicBodies - this.dynamicBodyCount(),
    )
    const debrisCount = Math.max(0, Math.min(CRATE_DEBRIS_COUNT, budgetRemaining))
    const baseDirection = normalizeOrFallback(
      destructionDirection ?? { x: 0, y: 0 },
      stableDirectionFromId(source.id),
    )

    for (let index = 0; index < debrisCount; index += 1) {
      this.generatedEntitySeq += 1
      const id = `${source.id}-debris-${this.generatedEntitySeq}`
      const direction = rotateVector(
        baseDirection,
        projectileSpreadAngle(index, debrisCount, CRATE_DEBRIS_SPREAD_RADIANS),
      )
      const sizeScale = index === 1 ? 0.34 : 0.26
      const speed = CRATE_DEBRIS_BASE_SPEED + index * 0.45
      const debris: SimulationArenaObjectState = {
        id,
        kind: 'debris',
        status: 'intact',
        position: {
          x: source.position.x + direction.x * source.size.x * 0.28,
          y: source.position.y + direction.y * source.size.y * 0.28,
        },
        size: {
          x: Math.max(source.size.x * sizeScale, 0.18),
          y: Math.max(source.size.y * (0.42 - sizeScale), 0.16),
        },
        velocity: {
          x: direction.x * speed,
          y: direction.y * speed,
        },
        knockbackVelocity: {
          x: direction.x * (CRATE_DEBRIS_KNOCKBACK_IMPULSE + index * 2),
          y: direction.y * (CRATE_DEBRIS_KNOCKBACK_IMPULSE + index * 2),
        },
        solid: true,
        bodyMode: 'dynamic',
        gameplayRelevant: true,
        damage: DEFAULT_ARENA_OBJECT_DAMAGE,
        health: 20,
        maxHealth: 20,
      }

      this.state.entities.arenaObjects[id] = debris
      this.physics.registerArenaObject(debris)
      this.emitEntityEvent('entity-registered', 'arena-object', id)
      spawnedEntityIds.push(id)
    }

    return spawnedEntityIds
  }

  private resolveExplosions(initialExplosions: SimulationExplosionRegistration[]): void {
    const queue = [...initialExplosions]

    while (queue.length > 0) {
      const explosion = queue.shift()

      if (!explosion) {
        continue
      }

      queue.push(...this.applyExplosion(explosion))
    }
  }

  private applyExplosion(explosion: SimulationExplosionRegistration): SimulationExplosionRegistration[] {
    const chainedExplosions: SimulationExplosionRegistration[] = []
    const affectedEntityIds = new Set<string>()

    for (const player of sortedEntities(this.state.entities.players)) {
      if (player.status !== 'alive') {
        continue
      }

      const impact = explosionImpact(explosion, player.position)

      if (!impact) {
        continue
      }

      affectedEntityIds.add(player.id)
      this.damagePlayer(player.id, explosion.damage * impact.strength)
      this.applyKnockback('player', player.id, impact.direction, explosion.knockbackImpulse * impact.strength)
    }

    for (const enemy of sortedEntities(this.state.entities.enemies)) {
      if (enemy.status !== 'active') {
        continue
      }

      const impact = explosionImpact(explosion, enemy.position)

      if (!impact) {
        continue
      }

      affectedEntityIds.add(enemy.id)
      this.damageEnemy(enemy.id, this.enemyExplosionDamage(explosion, enemy, impact.strength))
      this.applyKnockback('enemy', enemy.id, impact.direction, explosion.knockbackImpulse * impact.strength)
    }

    for (const arenaObject of sortedEntities(this.state.entities.arenaObjects)) {
      if (
        arenaObject.status !== 'intact'
        || arenaObject.kind === 'wall'
        || arenaObject.kind === 'entrance'
        || arenaObject.kind === 'spawn'
      ) {
        continue
      }

      const impact = explosionImpact(explosion, arenaObject.position)

      if (!impact) {
        continue
      }

      affectedEntityIds.add(arenaObject.id)
      this.applyKnockback('arena-object', arenaObject.id, impact.direction, explosion.knockbackImpulse * impact.strength)
      const healthBefore = this.state.entities.arenaObjects[arenaObject.id]?.health ?? 0
      if (healthBefore > 0) {
        chainedExplosions.push(...this.damageArenaObject(
          arenaObject.id,
          explosion.damage * impact.strength,
          impact.direction,
        ))
      }
    }

    this.emit({
      kind: 'explosion',
      entityId: explosion.entityId,
      position: explosion.position,
      radius: explosion.radius,
      damage: explosion.damage,
      knockbackImpulse: explosion.knockbackImpulse,
      affectedEntityIds: [...affectedEntityIds].sort(),
    })

    return chainedExplosions
  }

  private enemyExplosionDamage(
    explosion: SimulationExplosionRegistration,
    enemy: SimulationEnemyState,
    impactStrength: number,
  ): number {
    const damage = explosion.damage * impactStrength
    const sourceArenaObject = explosion.entityId
      ? this.state.entities.arenaObjects[explosion.entityId]
      : undefined

    if (sourceArenaObject?.kind === 'barrel' && enemy.kind === 'zombie') {
      return Math.max(damage, enemy.health)
    }

    return damage
  }

  private applyKnockback(
    entityType: PhysicsEntityType,
    entityId: string,
    direction: SimulationVector,
    impulse: number,
  ): void {
    if (impulse <= 0) {
      return
    }

    const velocity = {
      x: direction.x * impulse,
      y: direction.y * impulse,
    }

    switch (entityType) {
      case 'player': {
        const playerId = entityId as SimulationPlayerId
        const player = this.state.entities.players[playerId]

        if (player && player.status === 'alive') {
          this.state.entities.players[playerId] = {
            ...player,
            knockbackVelocity: addVectors(player.knockbackVelocity, velocity),
          }
        }
        break
      }
      case 'enemy': {
        const enemy = this.state.entities.enemies[entityId]

        if (enemy && enemy.status === 'active') {
          this.state.entities.enemies[entityId] = {
            ...enemy,
            knockbackVelocity: addVectors(enemy.knockbackVelocity, velocity),
          }
        }
        break
      }
      case 'arena-object': {
        const arenaObject = this.state.entities.arenaObjects[entityId]

        if (arenaObject && arenaObject.status === 'intact' && arenaObject.bodyMode === 'dynamic') {
          this.state.entities.arenaObjects[entityId] = {
            ...arenaObject,
            knockbackVelocity: addVectors(arenaObject.knockbackVelocity, velocity),
          }
        }
        break
      }
      case 'projectile':
        break
    }
  }

  private removeProjectile(projectileId: string): void {
    if (!this.state.entities.projectiles[projectileId]) {
      return
    }

    Reflect.deleteProperty(this.state.entities.projectiles, projectileId)
    this.physics.removeEntity('projectile', projectileId)
    this.emitEntityEvent('entity-removed', 'projectile', projectileId)
  }

  private removePlayer(entityId: string): void {
    if (!simulationPlayerIds.includes(entityId as SimulationPlayerId)) {
      throw new Error(`Unknown player ${entityId}.`)
    }
    const playerId = entityId as SimulationPlayerId

    if (!this.state.entities.players[playerId]) {
      throw new Error(`Unknown player ${entityId}.`)
    }

    Reflect.deleteProperty(this.state.entities.players, playerId)
    this.physics.removeEntity('player', playerId)
    this.commandQueue = this.commandQueue.filter((command) => command.playerId !== playerId)
    this.emitEntityEvent('entity-removed', 'player', playerId)
  }

  private startWave(waveNumber: number): void {
    const tuning = this.waveTuning()
    const waveState = createWaveState(
      waveNumber,
      tuning,
      this.waveEntrances(),
      this.state.clock.tick,
    )

    this.state.match = {
      ...this.state.match,
      wave: waveNumber,
      waveState,
    }
    this.emit({
      kind: 'wave-started',
      entityId: `wave-${waveNumber}`,
    })
  }

  private finishMatchIfAllPlayersDown(): boolean {
    if (this.state.match.lifecycle !== 'running') {
      return false
    }

    const players = sortedEntities(this.state.entities.players)

    if (players.length === 0 || players.some(player => player.status === 'alive')) {
      return false
    }

    this.state.match = {
      ...this.state.match,
      waveState: {
        ...this.state.match.waveState,
        phase: 'failed',
        nextSpawnTick: null,
        intermissionTicksRemaining: 0,
      },
    }
    this.end()

    return true
  }

  private activeEnemyCount(): number {
    return sortedEntities(this.state.entities.enemies)
      .filter(enemy => enemy.status === 'active' || enemy.status === 'spawning')
      .length
  }

  private activeBreakablePropCount(): number {
    return sortedEntities(this.state.entities.arenaObjects)
      .filter(arenaObject =>
        arenaObject.status === 'intact'
        && (arenaObject.kind === 'crate' || arenaObject.kind === 'barrel'),
      )
      .length
  }

  private activeWaveEnemyCount(waveNumber: number): number {
    return sortedEntities(this.state.entities.enemies)
      .filter(enemy =>
        enemy.waveNumber === waveNumber
        && (enemy.status === 'active' || enemy.status === 'spawning'),
      )
      .length
  }

  private waveEntrances(): SimulationVector[] {
    return sortedEntities(this.state.entities.arenaObjects)
      .filter(arenaObject => arenaObject.kind === 'entrance' && arenaObject.status === 'intact')
      .map(arenaObject => cloneVector(arenaObject.position))
  }

  private spawnMarkers(): SimulationVector[] {
    return sortedEntities(this.state.entities.arenaObjects)
      .filter(arenaObject => arenaObject.kind === 'spawn' && arenaObject.status === 'intact')
      .map(arenaObject => cloneVector(arenaObject.position))
  }

  private waveTuning(): ResolvedWaveTuning {
    return resolveWaveTuning(this.configuration.waveTuning)
  }

  private hasProjectileBudget(projectileCount: number): boolean {
    return this.projectileCount() + projectileCount <= FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxProjectiles
      && this.dynamicBodyCount() + projectileCount <= FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxDynamicBodies
  }

  private healthSnapshot(): SimulationHealthSnapshot {
    const nowMs = performance.now()

    this.pruneOutboundSnapshotSamples(nowMs)

    const metrics = {
      averageTickDurationMs: roundMetric(average(this.tickDurationMs)),
      worstTickDurationMs: roundMetric(maximum(this.tickDurationMs)),
      renderFrameRate: this.renderFrameRate(),
      dynamicBodyCount: this.dynamicBodyCount(),
      activeEnemyCount: this.activeEnemyCount(),
      projectileCount: this.projectileCount(),
      gameplayDebrisCount: this.gameplayDebrisCount(),
      peerCount: this.peerCount,
      outboundSnapshotRate: this.outboundSnapshotPublishedAtMs.length,
      lastOutboundSnapshotBytes: this.lastOutboundSnapshotBytes,
    }

    return {
      metrics,
      issues: simulationHealthIssues(metrics),
    }
  }

  private renderFrameRate(): number | null {
    if (this.renderFrameDurationMs.length === 0) {
      return null
    }

    return roundMetric(1000 / average(this.renderFrameDurationMs))
  }

  private recordTickDuration(durationMs: number): void {
    pushBounded(this.tickDurationMs, Math.max(0, durationMs), HEALTH_SAMPLE_SIZE)
  }

  private pruneOutboundSnapshotSamples(nowMs: number): void {
    this.outboundSnapshotPublishedAtMs = this.outboundSnapshotPublishedAtMs
      .filter(sampleMs => nowMs - sampleMs <= SNAPSHOT_RATE_WINDOW_MS)
  }

  private dynamicBodyCount(): number {
    return sortedEntities(this.state.entities.players).filter(player => player.status === 'alive').length
      + this.activeEnemyCount()
      + this.projectileCount()
      + this.gameplayDebrisCount()
  }

  private projectileCount(): number {
    return sortedEntities(this.state.entities.projectiles).length
  }

  private gameplayDebrisCount(): number {
    return sortedEntities(this.state.entities.arenaObjects)
      .filter(arenaObject =>
        arenaObject.kind === 'debris'
        && arenaObject.status === 'intact'
        && arenaObject.bodyMode === 'dynamic',
      )
      .length
  }

  private inputSeqByPlayer(): Partial<Record<SimulationPlayerId, number>> {
    const inputSeqByPlayer: Partial<Record<SimulationPlayerId, number>> = {}

    for (const player of sortedEntities(this.state.entities.players)) {
      inputSeqByPlayer[player.id] = player.lastInputSeq
    }

    return inputSeqByPlayer
  }

  private survivalTicks(): number {
    if (this.state.match.startedAtTick === null) {
      return 0
    }

    return this.state.clock.tick - this.state.match.startedAtTick
  }

  private stepResult(ticksAdvanced: number, eventStartIndex: number): SimulationStepResult {
    return {
      tick: this.state.clock.tick,
      ticksAdvanced,
      events: structuredClone(this.events.slice(eventStartIndex)),
    }
  }

  private emit(event: SimulationEventDraft): void {
    this.eventSeq += 1
    this.events.push({
      ...event,
      seq: this.eventSeq,
      tick: this.state.clock.tick,
    } as SimulationEvent)
  }

  private emitEntityEvent(
    kind: 'entity-registered' | 'entity-removed',
    entityType: SimulationEntityType,
    entityId: string,
  ): void {
    this.emit({ kind, entityType, entityId })
  }

  private registerInitialEntities(configuration: GameSimulationConfig): void {
    for (const player of configuration.players ?? []) {
      this.registerPlayer(player)
    }

    for (const enemy of configuration.enemies ?? []) {
      this.registerEnemy(enemy)
    }

    for (const arenaObject of configuration.arenaObjects ?? []) {
      this.registerArenaObject(arenaObject)
    }

    for (const projectile of configuration.projectiles ?? []) {
      this.registerProjectile(projectile)
    }

    for (const pickup of configuration.pickups ?? []) {
      this.registerPickup(pickup)
    }
  }
}

export async function createGameSimulation(configuration: GameSimulationConfig): Promise<GameSimulationCore> {
  const rapier = await loadRapierPhysics()
  const physics = new GamePhysicsWorld(rapier, SIMULATION_FIXED_DELTA_MS / 1000)

  return new GameSimulationCore(structuredClone(configuration), physics)
}

function createInitialState(configuration: GameSimulationConfig): SimulationState {
  return {
    clock: {
      tick: 0,
      tickRate: SIMULATION_TICK_RATE,
      fixedDeltaMs: SIMULATION_FIXED_DELTA_MS,
      elapsedMs: 0,
      accumulatorMs: 0,
    },
    match: {
      id: configuration.matchId,
      lifecycle: 'lobby',
      wave: 1,
      waveState: createPendingWaveState(configuration),
      score: 0,
      enemyDefeatCount: 0,
      startedAtTick: null,
      pausedAtTick: null,
      endedAtTick: null,
      result: null,
    },
    entities: {
      players: {},
      enemies: {},
      arenaObjects: {},
      projectiles: {},
      pickups: {},
    },
  }
}

function createPlayer(registration: SimulationPlayerRegistration): SimulationPlayerState {
  const maxHealth = registration.maxHealth ?? DEFAULT_PLAYER_HEALTH
  const weapons = createPlayerWeapons(registration.weapons)
  const currentWeapon = registration.currentWeapon ?? 'pistol'

  if (!weapons[currentWeapon].available) {
    throw new Error(`Player ${registration.id} cannot start with unavailable weapon ${currentWeapon}.`)
  }

  return {
    id: registration.id,
    seat: registration.seat,
    status: 'alive',
    position: cloneVector(registration.position),
    velocity: { x: 0, y: 0 },
    knockbackVelocity: { x: 0, y: 0 },
    movementIntent: { x: 0, y: 0 },
    aimDirection: normalizeAim(registration.aimDirection ?? { x: 1, y: 0 }, { x: 1, y: 0 }),
    firing: false,
    currentWeapon,
    weapons,
    health: registration.health ?? maxHealth,
    maxHealth,
    revive: null,
    movementSpeed: registration.movementSpeed ?? DEFAULT_PLAYER_MOVEMENT_SPEED,
    lastInputSeq: 0,
    lastInputTick: null,
  }
}

function createReviveState(overrides: Partial<SimulationPlayerReviveState> = {}): SimulationPlayerReviveState {
  return {
    reviverPlayerId: null,
    progressTicks: 0,
    requiredTicks: PLAYER_REVIVE_REQUIRED_TICKS,
    radius: PLAYER_REVIVE_RADIUS,
    combatBlockRadius: PLAYER_REVIVE_COMBAT_BLOCK_RADIUS,
    blockedByEnemyId: null,
    ...overrides,
  }
}

function createEnemy(registration: SimulationEnemyRegistration): SimulationEnemyState {
  const definition = ENEMY_DEFINITIONS[registration.kind]
  const maxHealth = registration.maxHealth ?? definition.maxHealth

  return {
    id: registration.id,
    kind: registration.kind,
    status: registration.status ?? 'active',
    waveNumber: registration.waveNumber ?? null,
    spawnStartedTick: registration.spawnStartedTick ?? null,
    spawnActivationTick: registration.spawnActivationTick ?? null,
    position: cloneVector(registration.position),
    velocity: { x: 0, y: 0 },
    knockbackVelocity: { x: 0, y: 0 },
    health: registration.health ?? maxHealth,
    maxHealth,
    movementSpeed: registration.movementSpeed ?? definition.movementSpeed,
    contactDamage: registration.contactDamage ?? definition.contactDamage,
    contactRadius: registration.contactRadius ?? definition.contactRadius,
    attackCooldownTicks: registration.attackCooldownTicks ?? definition.attackCooldownTicks,
    attackCooldownTicksRemaining: registration.attackCooldownTicksRemaining ?? 0,
    contactKnockbackImpulse: registration.contactKnockbackImpulse ?? definition.contactKnockbackImpulse,
    scoreValue: registration.scoreValue ?? definition.scoreValue,
    targetPlayerId: registration.targetPlayerId ?? null,
  }
}

function createArenaObject(registration: SimulationArenaObjectRegistration): SimulationArenaObjectState {
  const maxHealth = registration.maxHealth ?? DEFAULT_ARENA_OBJECT_HEALTH

  return {
    id: registration.id,
    kind: registration.kind,
    status: 'intact',
    position: cloneVector(registration.position),
    size: cloneVector(registration.size),
    velocity: { x: 0, y: 0 },
    knockbackVelocity: { x: 0, y: 0 },
    solid: registration.solid,
    bodyMode: registration.bodyMode ?? (registration.kind === 'debris' ? 'dynamic' : 'fixed'),
    gameplayRelevant: true,
    damage: registration.damage ?? DEFAULT_ARENA_OBJECT_DAMAGE,
    health: registration.health ?? maxHealth,
    maxHealth,
  }
}

function createProjectile(registration: SimulationProjectileRegistration): SimulationProjectileState {
  return {
    id: registration.id,
    kind: registration.kind,
    ownerPlayerId: registration.ownerPlayerId,
    position: cloneVector(registration.position),
    velocity: cloneVector(registration.velocity),
    damage: registration.damage,
    knockbackImpulse: registration.knockbackImpulse,
    blastRadius: registration.blastRadius,
    ageTicks: 0,
    lifetimeTicks: registration.lifetimeTicks,
  }
}

function createPickup(registration: SimulationPickupRegistration): SimulationPickupState {
  return {
    id: registration.id,
    kind: registration.kind,
    position: cloneVector(registration.position),
    amount: registration.amount,
    available: true,
  }
}

function createPendingWaveState(configuration: GameSimulationConfig): SimulationWaveState {
  const tuning = resolveWaveTuning(configuration.waveTuning)

  return {
    ...createWaveState(1, tuning, waveEntrancesFromConfiguration(configuration), 0),
    phase: 'pending',
    nextSpawnTick: null,
  }
}

function createWaveState(
  waveNumber: number,
  tuning: ResolvedWaveTuning,
  entrances: SimulationVector[],
  currentTick: number,
): SimulationWaveState {
  return {
    wave: waveNumber,
    phase: 'spawning',
    budget: waveBudget(waveNumber, tuning),
    spawned: 0,
    defeated: 0,
    activeEnemyCap: waveActiveEnemyCap(waveNumber, tuning),
    spawnEveryTicks: waveSpawnEveryTicks(waveNumber, tuning),
    nextSpawnTick: currentTick,
    intermissionTicksRemaining: 0,
    entranceIndex: 0,
    entrances: entrances.map(cloneVector),
  }
}

function waveEntrancesFromConfiguration(configuration: GameSimulationConfig): SimulationVector[] {
  return (configuration.arenaObjects ?? [])
    .filter(arenaObject => arenaObject.kind === 'entrance')
    .sort((left, right) => left.id.localeCompare(right.id))
    .map(arenaObject => cloneVector(arenaObject.position))
}

function resolveWaveTuning(tuning: SimulationWaveTuning = {}): ResolvedWaveTuning {
  return {
    ...DEFAULT_WAVE_TUNING,
    ...tuning,
  }
}

function waveBudget(waveNumber: number, tuning: ResolvedWaveTuning): number {
  return tuning.initialBudget + (waveNumber - 1) * tuning.budgetIncreasePerWave
}

function waveActiveEnemyCap(waveNumber: number, tuning: ResolvedWaveTuning): number {
  return Math.min(
    tuning.maxActiveEnemyCap,
    tuning.initialActiveEnemyCap
      + Math.floor((waveNumber - 1) / tuning.activeEnemyCapIncreaseEveryWaves) * tuning.activeEnemyCapIncrease,
  )
}

function waveSpawnEveryTicks(waveNumber: number, tuning: ResolvedWaveTuning): number {
  return Math.max(
    tuning.minSpawnEveryTicks,
    tuning.initialSpawnEveryTicks - (waveNumber - 1) * tuning.spawnEveryTicksReductionPerWave,
  )
}

function waveIntermissionTicks(waveNumber: number, tuning: ResolvedWaveTuning): number {
  return Math.max(
    tuning.minIntermissionTicks,
    tuning.initialIntermissionTicks - (waveNumber - 1) * tuning.intermissionReductionPerWave,
  )
}

function waveEnemyKind(waveState: SimulationWaveState, tuning: ResolvedWaveTuning): SimulationEnemyKind {
  const nextSpawnNumber = waveState.spawned + 1

  if (waveState.wave >= tuning.bruteStartWave && nextSpawnNumber % tuning.bruteEvery === 0) {
    return 'brute'
  }

  if (waveState.wave >= tuning.runnerStartWave && nextSpawnNumber % tuning.runnerEvery === 0) {
    return 'runner'
  }

  return 'zombie'
}

function intermissionPickupPosition(waveNumber: number, spawnMarkers: SimulationVector[]): SimulationVector {
  if (spawnMarkers.length === 0) {
    throw new Error('Intermission pickup spawning requires at least one spawn marker.')
  }

  const marker = spawnMarkers[(waveNumber - 1) % spawnMarkers.length]!
  const offset = INTERMISSION_PICKUP_OFFSETS[(waveNumber - 1) % INTERMISSION_PICKUP_OFFSETS.length]!

  return addVectors(marker, offset)
}

function pickupDefinition(
  pickups: NonEmptyReadonlyArray<PickupSpawnDefinition>,
  index: number,
): PickupSpawnDefinition {
  return pickups[index % pickups.length]!
}

function createPlayerWeapons(
  registration: SimulationPlayerRegistration['weapons'] = {},
): SimulationPlayerWeaponInventory {
  const weapons: SimulationPlayerWeaponInventory = {
    pistol: {
      available: true,
      ammo: null,
      cooldownTicksRemaining: 0,
    },
    shotgun: {
      available: false,
      ammo: 0,
      cooldownTicksRemaining: 0,
    },
    grenade: {
      available: false,
      ammo: 0,
      cooldownTicksRemaining: 0,
    },
  }

  for (const weapon of WEAPON_ORDER) {
    const override = registration[weapon]

    if (!override) {
      continue
    }

    const nextWeapon = {
      ...weapons[weapon],
      ...override,
    }

    assertWeaponState(weapon, nextWeapon)
    weapons[weapon] = nextWeapon
  }

  return weapons
}

function mapWeapons(
  weapons: SimulationPlayerWeaponInventory,
  mapWeapon: (weapon: SimulationPlayerWeaponState) => SimulationPlayerWeaponState,
): SimulationPlayerWeaponInventory {
  return {
    pistol: mapWeapon(weapons.pistol),
    shotgun: mapWeapon(weapons.shotgun),
    grenade: mapWeapon(weapons.grenade),
  }
}

function applyPickupToPlayer(
  player: SimulationPlayerState,
  pickup: SimulationPickupState,
): SimulationPlayerState {
  switch (pickup.kind) {
    case 'health':
      return {
        ...player,
        health: Math.min(player.maxHealth, player.health + pickup.amount),
      }
    case 'shotgun':
      return grantLimitedWeapon(player, 'shotgun', pickup.amount)
    case 'grenades':
      return grantLimitedWeapon(player, 'grenade', pickup.amount)
    case 'ammo':
      return refillLimitedWeapons(player, pickup.amount)
  }
}

function grantLimitedWeapon(
  player: SimulationPlayerState,
  weapon: Exclude<SimulationWeaponKind, 'pistol'>,
  amount: number,
): SimulationPlayerState {
  const current = player.weapons[weapon]

  return {
    ...player,
    weapons: {
      ...player.weapons,
      [weapon]: {
        ...current,
        available: true,
        ammo: (current.ammo ?? 0) + amount,
      },
    },
  }
}

function refillLimitedWeapons(player: SimulationPlayerState, amount: number): SimulationPlayerState {
  const grenadeAmount = Math.max(1, Math.floor(amount / AMMO_PICKUP_GRENADE_DIVISOR))

  return {
    ...player,
    weapons: {
      ...player.weapons,
      shotgun: player.weapons.shotgun.available
        ? {
            ...player.weapons.shotgun,
            ammo: (player.weapons.shotgun.ammo ?? 0) + amount,
          }
        : player.weapons.shotgun,
      grenade: player.weapons.grenade.available
        ? {
            ...player.weapons.grenade,
            ammo: (player.weapons.grenade.ammo ?? 0) + grenadeAmount,
          }
        : player.weapons.grenade,
    },
  }
}

function sortedEntities<T extends { id: string }>(
  entities: Record<string, T> | Partial<Record<SimulationPlayerId, T>>,
): T[] {
  return Object.values(entities)
    .filter((entity): entity is T => Boolean(entity))
    .sort((left, right) => left.id.localeCompare(right.id))
}

function simulationHealthIssues(metrics: SimulationHealthMetrics): SimulationHealthSnapshot['issues'] {
  const issues: SimulationHealthSnapshot['issues'] = []

  if (metrics.averageTickDurationMs > FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxAverageTickDurationMs) {
    issues.push({
      kind: 'slow-simulation',
      severity: 'warning',
      metric: metrics.averageTickDurationMs,
      budget: FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxAverageTickDurationMs,
    })
  }

  if (metrics.worstTickDurationMs > FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxWorstTickDurationMs) {
    issues.push({
      kind: 'slow-simulation',
      severity: 'danger',
      metric: metrics.worstTickDurationMs,
      budget: FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxWorstTickDurationMs,
    })
  }

  if (metrics.renderFrameRate !== null && metrics.renderFrameRate < FIRST_PLAYABLE_PERFORMANCE_BUDGETS.minRenderFrameRate) {
    issues.push({
      kind: 'slow-render',
      severity: 'warning',
      metric: metrics.renderFrameRate,
      budget: FIRST_PLAYABLE_PERFORMANCE_BUDGETS.minRenderFrameRate,
    })
  }

  if (metrics.dynamicBodyCount >= FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxDynamicBodies) {
    issues.push({
      kind: 'crowded-arena',
      severity: 'danger',
      metric: metrics.dynamicBodyCount,
      budget: FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxDynamicBodies,
    })
  }

  if (metrics.activeEnemyCount >= FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxActiveEnemies) {
    issues.push({
      kind: 'enemy-budget-full',
      severity: 'warning',
      metric: metrics.activeEnemyCount,
      budget: FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxActiveEnemies,
    })
  }

  if (metrics.projectileCount >= FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxProjectiles) {
    issues.push({
      kind: 'projectile-budget-full',
      severity: 'warning',
      metric: metrics.projectileCount,
      budget: FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxProjectiles,
    })
  }

  if (metrics.gameplayDebrisCount >= FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxGameplayDebris) {
    issues.push({
      kind: 'debris-budget-full',
      severity: 'warning',
      metric: metrics.gameplayDebrisCount,
      budget: FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxGameplayDebris,
    })
  }

  if (metrics.peerCount > FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxPeers) {
    issues.push({
      kind: 'peer-budget-full',
      severity: 'warning',
      metric: metrics.peerCount,
      budget: FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxPeers,
    })
  }

  if (
    metrics.outboundSnapshotRate > FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxOutboundSnapshotRate
    || metrics.lastOutboundSnapshotBytes > FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxOutboundSnapshotBytes
  ) {
    issues.push({
      kind: 'snapshot-budget-full',
      severity: 'warning',
      metric: Math.max(metrics.outboundSnapshotRate, metrics.lastOutboundSnapshotBytes),
      budget: metrics.outboundSnapshotRate > FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxOutboundSnapshotRate
        ? FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxOutboundSnapshotRate
        : FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxOutboundSnapshotBytes,
    })
  }

  return issues
}

function pushBounded<T>(samples: T[], sample: T, maxSize: number): void {
  samples.push(sample)

  if (samples.length > maxSize) {
    samples.splice(0, samples.length - maxSize)
  }
}

function average(samples: readonly number[]): number {
  if (samples.length === 0) {
    return 0
  }

  return samples.reduce((sum, sample) => sum + sample, 0) / samples.length
}

function maximum(samples: readonly number[]): number {
  return samples.length === 0 ? 0 : Math.max(...samples)
}

function roundMetric(value: number): number {
  return Math.round(value * 100) / 100
}

function assertUnusedEntityId<T>(entities: Record<string, T>, id: string, entityName: string): void {
  if (entities[id]) {
    throw new Error(`${entityName} ${id} is already registered.`)
  }
}

function removeRegisteredEntity<T>(entities: Record<string, T>, id: string, entityName: string): void {
  if (!entities[id]) {
    throw new Error(`Unknown ${entityName} ${id}.`)
  }

  Reflect.deleteProperty(entities, id)
}

function assertPlayerInputCommand(command: SimulationInputCommand): void {
  if (!Number.isInteger(command.inputSeq) || command.inputSeq < 0) {
    throw new Error('Player input sequence must be a non-negative integer.')
  }

  assertFiniteVector(command.movement, 'movement')
  assertFiniteVector(command.aim, 'aim')

  if (typeof command.firing !== 'boolean') {
    throw new Error('Player input firing state must be a boolean.')
  }

  if (!isWeaponSwitchIntent(command.switchWeapon)) {
    throw new Error(`Unknown weapon switch intent ${String(command.switchWeapon)}.`)
  }
}

function assertFiniteVector(vector: SimulationVector, label: string): void {
  if (!Number.isFinite(vector.x) || !Number.isFinite(vector.y)) {
    throw new Error(`Player input ${label} vector must contain finite numbers.`)
  }
}

function isWeaponSwitchIntent(value: unknown): value is SimulationWeaponSwitchIntent {
  return value === 'none'
    || value === 'next'
    || value === 'previous'
    || value === 'pistol'
    || value === 'shotgun'
    || value === 'grenade'
}

function assertWeaponState(weapon: SimulationWeaponKind, state: SimulationPlayerWeaponState): void {
  if (typeof state.available !== 'boolean') {
    throw new Error(`Weapon ${weapon} availability must be a boolean.`)
  }

  if (!Number.isInteger(state.cooldownTicksRemaining) || state.cooldownTicksRemaining < 0) {
    throw new Error(`Weapon ${weapon} cooldown must be a non-negative integer.`)
  }

  if (weapon === 'pistol') {
    if (!state.available) {
      throw new Error('Pistol must be available because every player starts with a pistol.')
    }

    if (state.ammo !== null) {
      throw new Error('Pistol ammo must be null because pistol ammo is unlimited.')
    }

    return
  }

  const ammo = state.ammo

  if (ammo === null || !Number.isInteger(ammo) || ammo < 0) {
    throw new Error(`Weapon ${weapon} ammo must be a non-negative integer.`)
  }
}

function normalizeVector(vector: SimulationVector): SimulationVector {
  const length = Math.hypot(vector.x, vector.y)

  if (length === 0) {
    return { x: 0, y: 0 }
  }

  return {
    x: vector.x / length,
    y: vector.y / length,
  }
}

function normalizeOrFallback(vector: SimulationVector, fallback: SimulationVector): SimulationVector {
  const normalized = normalizeVector(vector)

  if (normalized.x === 0 && normalized.y === 0) {
    return cloneVector(fallback)
  }

  return normalized
}

function normalizeAim(vector: SimulationVector, currentAim: SimulationVector): SimulationVector {
  const normalized = normalizeVector(vector)

  if (normalized.x === 0 && normalized.y === 0) {
    return cloneVector(currentAim)
  }

  return normalized
}

function cloneVector(vector: SimulationVector): SimulationVector {
  return {
    x: vector.x,
    y: vector.y,
  }
}

function addVectors(left: SimulationVector, right: SimulationVector): SimulationVector {
  return {
    x: left.x + right.x,
    y: left.y + right.y,
  }
}

function subtractVectors(left: SimulationVector, right: SimulationVector): SimulationVector {
  return {
    x: left.x - right.x,
    y: left.y - right.y,
  }
}

function rotateVector(vector: SimulationVector, radians: number): SimulationVector {
  const sin = Math.sin(radians)
  const cos = Math.cos(radians)

  return {
    x: vector.x * cos - vector.y * sin,
    y: vector.x * sin + vector.y * cos,
  }
}

function reflectVector(vector: SimulationVector, normal: SimulationVector): SimulationVector {
  const unitNormal = normalizeVector(normal)
  const projection = dotProduct(vector, unitNormal)

  if (projection >= 0) {
    return cloneVector(vector)
  }

  return subtractVectors(vector, scaleVector(unitNormal, 2 * projection))
}

function grenadeWallBouncePosition(
  position: SimulationVector,
  velocity: SimulationVector,
  wall: SimulationArenaObjectState,
): SimulationVector {
  if (wall.size.y >= wall.size.x) {
    const side = velocity.x > 0
      ? -1
      : velocity.x < 0 ? 1 : Math.sign(position.x - wall.position.x) || 1

    return {
      ...position,
      x: wall.position.x + side * (wall.size.x / 2 + GRENADE_WALL_BOUNCE_CLEARANCE),
    }
  }

  const side = velocity.y > 0
    ? -1
    : velocity.y < 0 ? 1 : Math.sign(position.y - wall.position.y) || 1

  return {
    ...position,
    y: wall.position.y + side * (wall.size.y / 2 + GRENADE_WALL_BOUNCE_CLEARANCE),
  }
}

function grenadeWallBounceVelocity(velocity: SimulationVector, wall: SimulationArenaObjectState): SimulationVector {
  if (wall.size.y >= wall.size.x) {
    return {
      x: -velocity.x * GRENADE_COLLISION_BOUNCE_DAMPING,
      y: velocity.y * GRENADE_COLLISION_BOUNCE_DAMPING,
    }
  }

  return {
    x: velocity.x * GRENADE_COLLISION_BOUNCE_DAMPING,
    y: -velocity.y * GRENADE_COLLISION_BOUNCE_DAMPING,
  }
}

function dotProduct(left: SimulationVector, right: SimulationVector): number {
  return left.x * right.x + left.y * right.y
}

function projectileSpreadAngle(index: number, projectileCount: number, spreadRadians: number): number {
  if (projectileCount === 1) {
    return 0
  }

  const interval = spreadRadians / (projectileCount - 1)

  return -spreadRadians / 2 + interval * index
}

function projectileKnockbackImpulse(definition: { projectileMass: number, projectileSpeed: number }): number {
  return definition.projectileMass * definition.projectileSpeed * PROJECTILE_KNOCKBACK_EXAGGERATION
}

function distanceBetween(left: SimulationVector, right: SimulationVector): number {
  return Math.hypot(left.x - right.x, left.y - right.y)
}

function vectorLength(vector: SimulationVector): number {
  return Math.hypot(vector.x, vector.y)
}

function segmentIntersectsExpandedRectangle(
  start: SimulationVector,
  end: SimulationVector,
  rectangle: SimulationArenaObjectState,
  padding: number,
): boolean {
  const minX = rectangle.position.x - rectangle.size.x / 2 - padding
  const maxX = rectangle.position.x + rectangle.size.x / 2 + padding
  const minY = rectangle.position.y - rectangle.size.y / 2 - padding
  const maxY = rectangle.position.y + rectangle.size.y / 2 + padding
  const delta = {
    x: end.x - start.x,
    y: end.y - start.y,
  }
  let near = 0
  let far = 1

  const xRange = clipSegmentAxis(start.x, delta.x, minX, maxX, near, far)

  if (!xRange) {
    return false
  }

  near = xRange.near
  far = xRange.far

  const yRange = clipSegmentAxis(start.y, delta.y, minY, maxY, near, far)

  return Boolean(yRange)
}

function clipSegmentAxis(
  start: number,
  delta: number,
  min: number,
  max: number,
  currentNear: number,
  currentFar: number,
): { near: number, far: number } | null {
  if (Math.abs(delta) < Number.EPSILON) {
    return start >= min && start <= max
      ? { near: currentNear, far: currentFar }
      : null
  }

  const first = (min - start) / delta
  const second = (max - start) / delta
  const near = Math.max(currentNear, Math.min(first, second))
  const far = Math.min(currentFar, Math.max(first, second))

  if (near > far) {
    return null
  }

  return { near, far }
}

function scaleVector(vector: SimulationVector, scale: number): SimulationVector {
  return {
    x: vector.x * scale,
    y: vector.y * scale,
  }
}

function limitVector(vector: SimulationVector, maxLength: number): SimulationVector {
  const length = vectorLength(vector)

  if (length <= maxLength) {
    return vector
  }

  return scaleVector(vector, maxLength / length)
}

function enemySeparation(
  enemy: SimulationEnemyState,
  activeEnemies: readonly SimulationEnemyState[],
): SimulationVector {
  let separation = { x: 0, y: 0 }

  for (const neighbor of activeEnemies) {
    if (neighbor.id === enemy.id) {
      continue
    }

    const offset = subtractVectors(enemy.position, neighbor.position)
    const distance = vectorLength(offset)

    if (distance >= ENEMY_SEPARATION_RADIUS) {
      continue
    }

    const direction = distance === 0
      ? enemyPairFallbackDirection(enemy.id, neighbor.id)
      : scaleVector(offset, 1 / distance)
    const strength = (ENEMY_SEPARATION_RADIUS - distance) / ENEMY_SEPARATION_RADIUS
    separation = addVectors(separation, scaleVector(direction, strength))
  }

  return limitVector(separation, ENEMY_SEPARATION_MAX_WEIGHT)
}

function enemyPairFallbackDirection(enemyId: string, neighborId: string): SimulationVector {
  return enemyId.localeCompare(neighborId) <= 0
    ? { x: 0, y: -1 }
    : { x: 0, y: 1 }
}

function stableIndexFromId(id: string, length: number): number {
  let hash = 0

  for (let index = 0; index < id.length; index += 1) {
    hash = (Math.imul(hash, 31) + id.charCodeAt(index)) >>> 0
  }

  return hash % length
}

function stableDirectionFromId(id: string): SimulationVector {
  let hash = 0

  for (let index = 0; index < id.length; index += 1) {
    hash = (hash * 31 + id.charCodeAt(index)) % 360
  }

  const angle = hash * Math.PI / 180

  return {
    x: Math.cos(angle),
    y: Math.sin(angle),
  }
}

function lerp(start: number, end: number, amount: number): number {
  return start + (end - start) * amount
}

function roundSpawnCoordinate(value: number): number {
  return Number(value.toFixed(2))
}

function enemyObstacleSlideDirection(
  enemy: SimulationEnemyState,
  target: SimulationPlayerState,
  obstacle: SimulationArenaObjectState,
): SimulationVector {
  const closestPoint = closestPointOnRectangle(enemy.position, obstacle)
  const awayFromObstacle = normalizeOrFallback(
    subtractVectors(enemy.position, closestPoint),
    normalizeOrFallback(
      subtractVectors(enemy.position, obstacle.position),
      enemyPairFallbackDirection(enemy.id, obstacle.id),
    ),
  )
  const targetOffset = subtractVectors(target.position, obstacle.position)
  const tangent = chooseObstacleTangent(awayFromObstacle, targetOffset)

  return normalizeOrFallback(
    addVectors(tangent, scaleVector(awayFromObstacle, ENEMY_OBSTACLE_CLEARANCE_WEIGHT)),
    tangent,
  )
}

function chooseObstacleTangent(normal: SimulationVector, targetOffset: SimulationVector): SimulationVector {
  const tangent = { x: -normal.y, y: normal.x }

  return dotVectors(tangent, targetOffset) >= 0
    ? tangent
    : scaleVector(tangent, -1)
}

function closestPointOnRectangle(
  position: SimulationVector,
  rectangle: SimulationArenaObjectState,
): SimulationVector {
  return {
    x: clamp(
      position.x,
      rectangle.position.x - rectangle.size.x / 2,
      rectangle.position.x + rectangle.size.x / 2,
    ),
    y: clamp(
      position.y,
      rectangle.position.y - rectangle.size.y / 2,
      rectangle.position.y + rectangle.size.y / 2,
    ),
  }
}

function distanceToRectangle(position: SimulationVector, rectangle: SimulationArenaObjectState): number {
  return distanceBetween(position, closestPointOnRectangle(position, rectangle))
}

function dotVectors(left: SimulationVector, right: SimulationVector): number {
  return left.x * right.x + left.y * right.y
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function decayVector(vector: SimulationVector): SimulationVector {
  const next = scaleVector(vector, KNOCKBACK_DECAY)

  if (Math.hypot(next.x, next.y) < MIN_KNOCKBACK_SPEED) {
    return { x: 0, y: 0 }
  }

  return next
}

function pickRef(collision: PhysicsCollision, entityType: PhysicsEntityType): PhysicsEntityRef | null {
  if (collision.left.entityType === entityType) {
    return collision.left
  }

  if (collision.right.entityType === entityType) {
    return collision.right
  }

  return null
}

function pickCategory(
  collision: PhysicsCollision,
  category: PhysicsEntityRef['category'],
): PhysicsEntityRef | null {
  if (collision.left.category === category) {
    return collision.left
  }

  if (collision.right.category === category) {
    return collision.right
  }

  return null
}

function otherRef(collision: PhysicsCollision, ref: PhysicsEntityRef): PhysicsEntityRef {
  return collision.left === ref ? collision.right : collision.left
}

function explosionImpact(
  explosion: SimulationExplosionRegistration,
  position: SimulationVector,
): { direction: SimulationVector, strength: number } | null {
  const offset = {
    x: position.x - explosion.position.x,
    y: position.y - explosion.position.y,
  }
  const distance = Math.hypot(offset.x, offset.y)

  if (distance > explosion.radius) {
    return null
  }

  return {
    direction: distance === 0 ? { x: 1, y: 0 } : { x: offset.x / distance, y: offset.y / distance },
    strength: Math.max(0.2, 1 - distance / explosion.radius),
  }
}

function projectileExplosion(projectile: SimulationProjectileState): SimulationExplosionRegistration {
  if (projectile.blastRadius === null) {
    throw new Error(`Projectile ${projectile.id} cannot explode without a blast radius.`)
  }

  return {
    entityId: projectile.id,
    position: projectile.position,
    radius: projectile.blastRadius,
    damage: projectile.damage,
    knockbackImpulse: projectile.knockbackImpulse,
  }
}

function barrelExplosion(barrel: SimulationArenaObjectState): SimulationExplosionRegistration {
  return {
    entityId: barrel.id,
    position: barrel.position,
    radius: DEFAULT_BARREL_EXPLOSION_RADIUS,
    damage: DEFAULT_BARREL_EXPLOSION_DAMAGE,
    knockbackImpulse: DEFAULT_BARREL_KNOCKBACK_IMPULSE,
  }
}
