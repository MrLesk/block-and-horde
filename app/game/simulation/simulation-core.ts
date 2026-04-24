import {
  SIMULATION_FIXED_DELTA_MS,
  SIMULATION_TICK_RATE,
  type GameSimulationConfig,
  type SimulationArenaObjectRegistration,
  type SimulationArenaObjectState,
  type SimulationEnemyRegistration,
  type SimulationEnemyState,
  type SimulationEntityType,
  type SimulationEvent,
  type SimulationInputCommand,
  type SimulationInspection,
  type SimulationPickupRegistration,
  type SimulationPickupState,
  type SimulationPlayerId,
  type SimulationPlayerRegistration,
  type SimulationPlayerState,
  type SimulationProjectileRegistration,
  type SimulationProjectileState,
  type SimulationSnapshot,
  type SimulationState,
  type SimulationStepResult,
  type SimulationVector,
} from './types'

type SimulationEventDraft = SimulationEvent extends infer Event
  ? Event extends SimulationEvent
    ? Omit<Event, 'seq' | 'tick'>
    : never
  : never

const DEFAULT_PLAYER_HEALTH = 100
const DEFAULT_PLAYER_MOVEMENT_SPEED = 1
const DEFAULT_ENEMY_HEALTH = 60
const DEFAULT_ARENA_OBJECT_HEALTH = 100

export class GameSimulationCore {
  private commandQueue: SimulationInputCommand[] = []
  private eventSeq = 0
  private events: SimulationEvent[] = []
  private snapshotSeq = 0
  private state: SimulationState

  constructor(private configuration: GameSimulationConfig) {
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

    this.state.match = {
      ...this.state.match,
      lifecycle: 'running',
      startedAtTick: this.state.clock.tick,
      pausedAtTick: null,
    }
    this.emit({ kind: 'match-started' })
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
    this.snapshotSeq = 0
    this.state = createInitialState(this.configuration)
    this.registerInitialEntities(this.configuration)
  }

  queueCommand(command: SimulationInputCommand): void {
    if (!this.state.entities.players[command.playerId]) {
      throw new Error(`Cannot queue input for unknown player ${command.playerId}.`)
    }

    this.commandQueue.push(structuredClone(command))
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
    this.emitEntityEvent('entity-registered', 'player', player.id)

    return structuredClone(player)
  }

  registerEnemy(registration: SimulationEnemyRegistration): SimulationEnemyState {
    assertUnusedEntityId(this.state.entities.enemies, registration.id, 'enemy')

    const enemy = createEnemy(registration)
    this.state.entities.enemies[enemy.id] = enemy
    this.emitEntityEvent('entity-registered', 'enemy', enemy.id)

    return structuredClone(enemy)
  }

  registerArenaObject(registration: SimulationArenaObjectRegistration): SimulationArenaObjectState {
    assertUnusedEntityId(this.state.entities.arenaObjects, registration.id, 'arena object')

    const arenaObject = createArenaObject(registration)
    this.state.entities.arenaObjects[arenaObject.id] = arenaObject
    this.emitEntityEvent('entity-registered', 'arena-object', arenaObject.id)

    return structuredClone(arenaObject)
  }

  registerProjectile(registration: SimulationProjectileRegistration): SimulationProjectileState {
    assertUnusedEntityId(this.state.entities.projectiles, registration.id, 'projectile')

    const projectile = createProjectile(registration)
    this.state.entities.projectiles[projectile.id] = projectile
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

  removeEntity(entityType: SimulationEntityType, entityId: string): void {
    switch (entityType) {
      case 'player':
        this.removePlayer(entityId)
        return
      case 'enemy':
        removeRegisteredEntity(this.state.entities.enemies, entityId, 'enemy')
        break
      case 'arena-object':
        removeRegisteredEntity(this.state.entities.arenaObjects, entityId, 'arena object')
        break
      case 'projectile':
        removeRegisteredEntity(this.state.entities.projectiles, entityId, 'projectile')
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
      this.state.clock.tick += 1
      this.state.clock.elapsedMs = this.state.clock.tick * this.state.clock.fixedDeltaMs
      this.applyQueuedCommands()
      this.advancePlayers()
    }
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
        currentWeapon: command.switchWeaponTo ?? player.currentWeapon,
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

  private advancePlayers(): void {
    for (const player of sortedEntities(this.state.entities.players)) {
      if (player.status !== 'alive') {
        continue
      }

      const velocity = {
        x: player.movementIntent.x * player.movementSpeed,
        y: player.movementIntent.y * player.movementSpeed,
      }
      const nextPlayer = {
        ...player,
        velocity,
        position: {
          x: player.position.x + velocity.x * (this.state.clock.fixedDeltaMs / 1000),
          y: player.position.y + velocity.y * (this.state.clock.fixedDeltaMs / 1000),
        },
      }

      this.state.entities.players[player.id] = nextPlayer
    }
  }

  private removePlayer(entityId: string): void {
    if (entityId !== 'player1' && entityId !== 'player2') {
      throw new Error(`Unknown player ${entityId}.`)
    }

    if (!this.state.entities.players[entityId]) {
      throw new Error(`Unknown player ${entityId}.`)
    }

    Reflect.deleteProperty(this.state.entities.players, entityId)
    this.commandQueue = this.commandQueue.filter((command) => command.playerId !== entityId)
    this.emitEntityEvent('entity-removed', 'player', entityId)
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

export function createGameSimulation(configuration: GameSimulationConfig): GameSimulationCore {
  return new GameSimulationCore(structuredClone(configuration))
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

  return {
    id: registration.id,
    seat: registration.seat,
    status: 'alive',
    position: cloneVector(registration.position),
    velocity: { x: 0, y: 0 },
    movementIntent: { x: 0, y: 0 },
    aimDirection: normalizeAim(registration.aimDirection ?? { x: 1, y: 0 }, { x: 1, y: 0 }),
    firing: false,
    currentWeapon: registration.currentWeapon ?? 'pistol',
    health: registration.health ?? maxHealth,
    maxHealth,
    movementSpeed: registration.movementSpeed ?? DEFAULT_PLAYER_MOVEMENT_SPEED,
    lastInputSeq: 0,
    lastInputTick: null,
  }
}

function createEnemy(registration: SimulationEnemyRegistration): SimulationEnemyState {
  const maxHealth = registration.maxHealth ?? DEFAULT_ENEMY_HEALTH

  return {
    id: registration.id,
    kind: registration.kind,
    status: 'active',
    position: cloneVector(registration.position),
    velocity: { x: 0, y: 0 },
    health: registration.health ?? maxHealth,
    maxHealth,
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
    solid: registration.solid,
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

function sortedEntities<T extends { id: string }>(
  entities: Record<string, T> | Partial<Record<SimulationPlayerId, T>>,
): T[] {
  return Object.values(entities)
    .filter((entity): entity is T => Boolean(entity))
    .sort((left, right) => left.id.localeCompare(right.id))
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
