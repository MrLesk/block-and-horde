import {
  createWasmBevyGameplay,
  type BevyGameplayEvent,
  type BevyGameplaySnapshot,
  type WasmBevyGameplay,
} from './wasm-bevy-gameplay'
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
  type SimulationGameplayEventKind,
  type SimulationInputCommand,
  type SimulationInspection,
  type SimulationHealthMetrics,
  type SimulationMatchState,
  type SimulationPickupRegistration,
  type SimulationPickupState,
  type SimulationPlayerRegistration,
  type SimulationPlayerState,
  type SimulationPlayerWeaponInventory,
  type SimulationProjectileRegistration,
  type SimulationProjectileState,
  type SimulationSnapshot,
  type SimulationStepResult,
  type SimulationWeaponDefinitionSnapshots,
} from '../simulation'
import type { GameSimulation } from '../simulation-core'

const BEVY_DEFAULT_MATCH_ID = 'bevy-gameplay'
const PLAYER_SPEED = 5.2
const PISTOL_COOLDOWN_TICKS = 18
const SHOTGUN_COOLDOWN_TICKS = 42
const GRENADE_COOLDOWN_TICKS = 60
const BUILD_WALL_COOLDOWN_TICKS = 24
const BUILD_BARREL_COOLDOWN_TICKS = 60
const BEVY_RENDER_FRAME_SAMPLE_SIZE = 120
const BEVY_TICK_DURATION_SAMPLE_SIZE = 120
const BEVY_OUTBOUND_TRAFFIC_WINDOW_MS = 1000
const SHOTGUN_SPREAD_ANGLES = [
  -Math.PI / 12,
  -Math.PI / 24,
  0,
  Math.PI / 24,
  Math.PI / 12,
]

type BevyGameSimulationConfig = Partial<GameSimulationConfig>
type BevyLifecycleEventKind = 'match-started' | 'match-paused' | 'match-resumed' | 'match-ended'
type BevyHealthMetricOverrides = Pick<
  SimulationHealthMetrics,
  | 'averageTickDurationMs'
  | 'worstTickDurationMs'
  | 'renderFrameRate'
  | 'peerCount'
  | 'outboundSnapshotRate'
  | 'lastOutboundSnapshotBytes'
>

export interface BevyGameplaySnapshotMappingOptions {
  matchId: string
  lifecycle: SimulationSnapshot['lifecycle']
  snapshotSeq: number
  previousSnapshot?: SimulationSnapshot | undefined
  playerMetadata?: ReadonlyMap<string, SimulationPlayerRegistration> | undefined
  healthMetrics?: BevyHealthMetricOverrides | undefined
}

export async function createBevyGameSimulation(
  config: BevyGameSimulationConfig = {},
): Promise<GameSimulation> {
  const gameplay = await createWasmBevyGameplay()
  const simulation = new BevyGameSimulation(gameplay, config)

  simulation.registerConfig(config)

  return simulation
}

export interface BevyLightyearGameSimulation extends GameSimulation {
  readonly bevyLightyearGameplay: WasmBevyGameplay
}

export async function createBevyLightyearGameSimulation(
  config: BevyGameSimulationConfig = {},
): Promise<BevyLightyearGameSimulation> {
  const gameplay = await createWasmBevyGameplay({ lightyear: true })
  const simulation = new BevyGameSimulation(gameplay, config, gameplay)

  simulation.registerConfig(config)

  return simulation as BevyLightyearGameSimulation
}

export function isBevyLightyearGameSimulation(
  simulation: GameSimulation,
): simulation is BevyLightyearGameSimulation {
  return simulation instanceof BevyGameSimulation && Boolean(simulation.bevyLightyearGameplay)
}

class BevyGameSimulation implements GameSimulation {
  private lifecycle: SimulationSnapshot['lifecycle'] = 'lobby'
  private lastSnapshot: SimulationSnapshot
  private lastStep: SimulationStepResult = {
    tick: 0,
    ticksAdvanced: 0,
    events: [],
  }
  private eventSeq = 0
  private snapshotSeq = 0
  private accumulatorMs = 0
  private readonly events: SimulationEvent[] = []
  private readonly renderFrameDurationMs: number[] = []
  private readonly tickDurationMs: number[] = []
  private readonly outboundTrafficSampleMs: number[] = []
  private inputSeqByPlayer: Partial<Record<string, number>> = {}
  private peerCount = 0
  private lastOutboundSnapshotBytes = 0
  private readonly playerMetadata = new Map<string, SimulationPlayerRegistration>()

  constructor(
    private readonly gameplay: WasmBevyGameplay,
    private config: BevyGameSimulationConfig,
    readonly bevyLightyearGameplay?: WasmBevyGameplay,
  ) {
    this.lastSnapshot = this.toSimulationSnapshot(gameplay.snapshot())
  }

  start(): void {
    if (this.lifecycle === 'running') {
      return
    }

    this.lifecycle = 'running'
    this.emit('match-started')
    this.lastSnapshot = this.toSimulationSnapshot(this.gameplay.snapshot())
  }

  pause(): void {
    if (this.lifecycle !== 'running') {
      return
    }

    this.lifecycle = 'paused'
    this.emit('match-paused')
    this.lastSnapshot = this.toSimulationSnapshot(this.gameplay.snapshot())
  }

  resume(): void {
    if (this.lifecycle !== 'paused') {
      return
    }

    this.lifecycle = 'running'
    this.emit('match-resumed')
    this.lastSnapshot = this.toSimulationSnapshot(this.gameplay.snapshot())
  }

  end(): void {
    if (this.lifecycle === 'ended') {
      return
    }

    this.lifecycle = 'ended'
    this.emit('match-ended')
    this.lastSnapshot = snapshotWithManualEndResult(this.toSimulationSnapshot(this.gameplay.snapshot()))
  }

  reset(config: GameSimulationConfig): void {
    this.lifecycle = 'lobby'
    this.config = config
    this.snapshotSeq = 0
    this.accumulatorMs = 0
    this.inputSeqByPlayer = {}
    this.renderFrameDurationMs.length = 0
    this.tickDurationMs.length = 0
    this.outboundTrafficSampleMs.length = 0
    this.peerCount = 0
    this.lastOutboundSnapshotBytes = 0
    this.playerMetadata.clear()
    this.gameplay.reset()
    this.registerConfig(config)
  }

  queueCommand(command: SimulationInputCommand): void {
    this.gameplay.queuePlayerInput({
      playerId: command.playerId,
      inputSeq: command.inputSeq,
      movement: [command.movement.x, command.movement.y],
      aim: [command.aim.x, command.aim.y],
      firing: command.firing,
      switchWeapon: command.switchWeapon,
    })
  }

  recordRenderFrame(elapsedMs: number): void {
    if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) {
      return
    }

    this.renderFrameDurationMs.push(elapsedMs)
    if (this.renderFrameDurationMs.length > BEVY_RENDER_FRAME_SAMPLE_SIZE) {
      this.renderFrameDurationMs.shift()
    }
  }

  recordPeerCount(peerCount: number): void {
    if (!Number.isFinite(peerCount)) {
      return
    }

    this.peerCount = Math.max(0, Math.floor(peerCount))
  }

  recordOutboundSnapshot(
    snapshotBytes: number,
    publishedAtMs?: number,
    countTowardRate = true,
  ): void {
    if (Number.isFinite(snapshotBytes)) {
      this.lastOutboundSnapshotBytes = Math.max(0, Math.floor(snapshotBytes))
    }

    if (!countTowardRate) {
      return
    }

    this.outboundTrafficSampleMs.push(publishedAtMs ?? nowMs())
    this.pruneOutboundTrafficSamples()
  }

  registerPlayer(registration: SimulationPlayerRegistration): SimulationPlayerState {
    this.registerPlayerCore(registration)
    this.lastSnapshot = this.toSimulationSnapshot(this.gameplay.snapshot())

    return this.requirePlayer(registration.id)
  }

  registerEnemy(registration: SimulationEnemyRegistration): SimulationEnemyState {
    this.registerEnemyCore(registration)
    this.lastSnapshot = this.toSimulationSnapshot(this.gameplay.snapshot())

    return this.requireEnemy(registration.id)
  }

  registerArenaObject(registration: SimulationArenaObjectRegistration): SimulationArenaObjectState {
    this.registerArenaObjectCore(registration)
    this.lastSnapshot = this.toSimulationSnapshot(this.gameplay.snapshot())

    return this.requireArenaObject(registration.id)
  }

  registerProjectile(_registration: SimulationProjectileRegistration): SimulationProjectileState {
    throw unsupported('Manual projectile registration is not supported by the Bevy adapter yet.')
  }

  registerPickup(_registration: SimulationPickupRegistration): SimulationPickupState {
    this.registerPickupCore(_registration)
    this.lastSnapshot = this.toSimulationSnapshot(this.gameplay.snapshot())

    return this.requirePickup(_registration.id)
  }

  removeEntity(entityType: SimulationEntityType, entityId: string): void {
    switch (entityType) {
      case 'player':
        this.gameplay.removePlayer(entityId)
        this.playerMetadata.delete(entityId)
        this.inputSeqByPlayer = withoutPlayerInputSeq(this.inputSeqByPlayer, entityId)
        break
      case 'enemy':
        this.gameplay.removeZombie(entityId)
        break
      case 'arena-object':
        this.gameplay.removeArenaObject(entityId)
        break
      case 'projectile':
        throw unsupported(`Removing ${entityType} entities is not supported by the Bevy adapter yet.`)
      case 'pickup':
        this.gameplay.removePickup(entityId)
        break
    }

    this.lastSnapshot = this.toSimulationSnapshot(this.gameplay.snapshot())
  }

  step(elapsedMs: number): SimulationStepResult {
    if (this.lifecycle !== 'running' || elapsedMs < 0) {
      return this.stepTicks(0)
    }

    this.accumulatorMs += elapsedMs
    const ticks = Math.floor(this.accumulatorMs / SIMULATION_FIXED_DELTA_MS)
    this.accumulatorMs -= ticks * SIMULATION_FIXED_DELTA_MS

    if (Math.abs(this.accumulatorMs) < Number.EPSILON) {
      this.accumulatorMs = 0
    }

    return this.stepTicks(ticks)
  }

  stepTicks(tickCount: number): SimulationStepResult {
    if (!Number.isInteger(tickCount) || tickCount < 0) {
      throw new Error('Simulation tick count must be a non-negative integer.')
    }

    if (tickCount === 0 || this.lifecycle !== 'running') {
      this.lastStep = {
        tick: this.lastSnapshot.tick,
        ticksAdvanced: 0,
        events: [],
      }

      return this.lastStep
    }

    const startedAtMs = nowMs()
    const snapshot = this.gameplay.stepTicks(tickCount)
    const previousTick = this.lastSnapshot.tick
    const gameplayEvents = this.bevyGameplayEvents(snapshot.events)
    const nextSnapshot = this.toSimulationSnapshot(snapshot)
    const lifecycleEvents: SimulationEvent[] = this.lifecycle === 'running' && nextSnapshot.lifecycle === 'ended'
      ? [{
          seq: this.eventSeq++,
          tick: nextSnapshot.tick,
          kind: 'match-ended',
        }]
      : []

    this.lifecycle = nextSnapshot.lifecycle
    this.lastSnapshot = nextSnapshot
    const ticksAdvanced = this.lastSnapshot.tick - previousTick
    const events = [...gameplayEvents, ...lifecycleEvents]
    this.recordTickDuration(nowMs() - startedAtMs, ticksAdvanced)
    this.lastStep = {
      tick: this.lastSnapshot.tick,
      ticksAdvanced,
      events,
    }
    this.events.push(...events)

    return this.lastStep
  }

  inspect(): SimulationInspection {
    const snapshot = this.lastSnapshotWithCurrentHealth()

    return {
      state: {
        clock: {
          tick: snapshot.tick,
          tickRate: SIMULATION_TICK_RATE,
          fixedDeltaMs: SIMULATION_FIXED_DELTA_MS,
          elapsedMs: snapshot.tick * SIMULATION_FIXED_DELTA_MS,
          accumulatorMs: this.accumulatorMs,
        },
        match: snapshot.match,
        entities: {
          players: Object.fromEntries(snapshot.players.map(player => [player.id, player])),
          enemies: Object.fromEntries(snapshot.enemies.map(enemy => [enemy.id, enemy])),
          arenaObjects: Object.fromEntries(snapshot.arenaObjects.map(arenaObject => [arenaObject.id, arenaObject])),
          projectiles: Object.fromEntries(snapshot.projectiles.map(projectile => [projectile.id, projectile])),
          pickups: Object.fromEntries(snapshot.pickups.map(pickup => [pickup.id, pickup])),
        },
      },
      queuedCommands: [],
      events: this.events.slice(),
    }
  }

  snapshot(): SimulationSnapshot {
    return structuredClone(this.lastSnapshotWithCurrentHealth())
  }

  drainEvents(): SimulationEvent[] {
    return this.events.splice(0)
  }

  dispose(): void {
    this.gameplay.dispose()
  }

  registerConfig(config: BevyGameSimulationConfig): void {
    for (const player of config.players ?? []) {
      this.registerPlayerCore(player)
    }
    for (const enemy of config.enemies ?? []) {
      this.registerEnemyCore(enemy)
    }
    for (const arenaObject of config.arenaObjects ?? []) {
      this.registerArenaObjectCore(arenaObject)
    }
    for (const pickup of config.pickups ?? []) {
      this.registerPickupCore(pickup)
    }
    this.lastSnapshot = this.toSimulationSnapshot(this.gameplay.snapshot())
  }

  private toSimulationSnapshot(snapshot: BevyGameplaySnapshot): SimulationSnapshot {
    const simulationSnapshot = bevyGameplaySnapshotToSimulationSnapshot(snapshot, {
      matchId: this.config.matchId ?? BEVY_DEFAULT_MATCH_ID,
      lifecycle: this.lifecycle,
      snapshotSeq: this.snapshotSeq,
      previousSnapshot: this.lastSnapshot,
      playerMetadata: this.playerMetadata,
      healthMetrics: this.currentHealthMetrics(),
    })

    this.snapshotSeq += 1
    this.inputSeqByPlayer = simulationSnapshot.inputSeqByPlayer

    return simulationSnapshot
  }

  private lastSnapshotWithCurrentHealth(): SimulationSnapshot {
    return {
      ...this.lastSnapshot,
      health: {
        ...this.lastSnapshot.health,
        metrics: {
          ...this.lastSnapshot.health.metrics,
          ...this.currentHealthMetrics(),
        },
      },
    }
  }

  private currentHealthMetrics(): BevyHealthMetricOverrides {
    this.pruneOutboundTrafficSamples()

    return {
      averageTickDurationMs: this.averageTickDurationMs(),
      worstTickDurationMs: this.worstTickDurationMs(),
      renderFrameRate: this.renderFrameRate(),
      peerCount: this.peerCount,
      outboundSnapshotRate: this.outboundTrafficSampleMs.length,
      lastOutboundSnapshotBytes: this.lastOutboundSnapshotBytes,
    }
  }

  private renderFrameRate(): number | null {
    if (this.renderFrameDurationMs.length === 0) {
      return null
    }

    const averageFrameMs = this.renderFrameDurationMs.reduce((total, sample) => total + sample, 0)
      / this.renderFrameDurationMs.length

    return Math.round((1000 / averageFrameMs) * 100) / 100
  }

  private recordTickDuration(elapsedMs: number, ticksAdvanced: number): void {
    if (!Number.isFinite(elapsedMs) || elapsedMs < 0 || ticksAdvanced <= 0) {
      return
    }

    this.tickDurationMs.push(roundMetric(elapsedMs / ticksAdvanced))
    if (this.tickDurationMs.length > BEVY_TICK_DURATION_SAMPLE_SIZE) {
      this.tickDurationMs.shift()
    }
  }

  private averageTickDurationMs(): number {
    if (this.tickDurationMs.length === 0) {
      return 0
    }

    const total = this.tickDurationMs.reduce((sum, sample) => sum + sample, 0)

    return roundMetric(total / this.tickDurationMs.length)
  }

  private worstTickDurationMs(): number {
    if (this.tickDurationMs.length === 0) {
      return 0
    }

    return Math.max(...this.tickDurationMs)
  }

  private pruneOutboundTrafficSamples(): void {
    const oldestSampleMs = nowMs() - BEVY_OUTBOUND_TRAFFIC_WINDOW_MS

    while (this.outboundTrafficSampleMs[0] !== undefined && this.outboundTrafficSampleMs[0] < oldestSampleMs) {
      this.outboundTrafficSampleMs.shift()
    }
  }

  private requirePlayer(playerId: string): SimulationPlayerState {
    const player = this.lastSnapshot.players.find(candidate => candidate.id === playerId)

    if (!player) {
      throw new Error(`Bevy player ${playerId} was not registered.`)
    }

    return player
  }

  private requireEnemy(enemyId: string): SimulationEnemyState {
    const enemy = this.lastSnapshot.enemies.find(candidate => candidate.id === enemyId)

    if (!enemy) {
      throw new Error(`Bevy enemy ${enemyId} was not registered.`)
    }

    return enemy
  }

  private requireArenaObject(arenaObjectId: string): SimulationArenaObjectState {
    const arenaObject = this.lastSnapshot.arenaObjects.find(candidate => candidate.id === arenaObjectId)

    if (!arenaObject) {
      throw new Error(`Bevy arena object ${arenaObjectId} was not registered.`)
    }

    return arenaObject
  }

  private requirePickup(pickupId: string): SimulationPickupState {
    const pickup = this.lastSnapshot.pickups.find(candidate => candidate.id === pickupId)

    if (!pickup) {
      throw new Error(`Bevy pickup ${pickupId} was not registered.`)
    }

    return pickup
  }

  private registerPlayerCore(registration: SimulationPlayerRegistration): void {
    this.playerMetadata.set(registration.id, registration)
    this.gameplay.registerPlayer(registration.id, 'host-local', [
      registration.position.x,
      registration.position.y,
    ], {
      health: registration.health,
      maxHealth: registration.maxHealth,
      currentWeapon: registration.currentWeapon,
    })
  }

  private registerEnemyCore(registration: SimulationEnemyRegistration): void {
    this.gameplay.registerZombie({
      id: registration.id,
      kind: registration.kind,
      status: registration.status,
      position: [registration.position.x, registration.position.y],
      waveNumber: registration.waveNumber,
      spawnStartedTick: registration.spawnStartedTick,
      spawnActivationTick: registration.spawnActivationTick,
      health: registration.health,
      maxHealth: registration.maxHealth,
      movementSpeed: registration.movementSpeed,
      contactDamage: registration.contactDamage,
      contactRadius: registration.contactRadius,
      attackCooldownTicks: registration.attackCooldownTicks,
      attackCooldownTicksRemaining: registration.attackCooldownTicksRemaining,
      contactKnockbackImpulse: registration.contactKnockbackImpulse,
      scoreValue: registration.scoreValue,
    })
  }

  private registerArenaObjectCore(registration: SimulationArenaObjectRegistration): void {
    this.gameplay.registerArenaObject({
      id: registration.id,
      kind: registration.kind,
      position: [registration.position.x, registration.position.y],
      size: [registration.size.x, registration.size.y],
      solid: registration.solid,
      bodyMode: registration.bodyMode,
      damage: registration.damage,
      health: registration.health,
      maxHealth: registration.maxHealth,
    })
  }

  private registerPickupCore(registration: SimulationPickupRegistration): void {
    this.gameplay.registerPickup({
      id: registration.id,
      kind: registration.kind,
      position: [registration.position.x, registration.position.y],
      amount: registration.amount,
    })
  }

  private emit(kind: BevyLifecycleEventKind): void {
    this.events.push({
      seq: this.eventSeq++,
      tick: this.lastSnapshot.tick,
      kind,
    })
  }

  private bevyGameplayEvents(events: readonly BevyGameplayEvent[]): SimulationEvent[] {
    return events.map((event) => {
      if (!isBevyGameplayEventKind(event.kind)) {
        throw new Error(`Unsupported Bevy gameplay event kind: ${event.kind}`)
      }

      return {
        seq: this.eventSeq++,
        tick: event.tick,
        kind: event.kind,
        entityId: event.entity_id ?? undefined,
        playerId: event.player_id ?? undefined,
        reviverPlayerId: event.reviver_player_id ?? undefined,
        position: event.position ? vectorFromTuple(event.position) : undefined,
        radius: event.radius ?? undefined,
        damage: event.damage ?? undefined,
        knockbackImpulse: event.knockback_impulse ?? undefined,
        affectedEntityIds: event.affected_entity_ids,
        spawnedEntityIds: event.spawned_entity_ids,
      } satisfies SimulationEvent
    })
  }
}

const bevyGameplayEventKinds = new Set<SimulationGameplayEventKind>([
  'breakable-destroyed',
  'enemy-defeated',
  'explosion',
  'pickup-collected',
  'player-downed',
  'player-revived',
  'wave-cleared',
  'wave-started',
])

function isBevyGameplayEventKind(kind: string): kind is SimulationGameplayEventKind {
  return bevyGameplayEventKinds.has(kind as SimulationGameplayEventKind)
}

export function bevyGameplaySnapshotToSimulationSnapshot(
  snapshot: BevyGameplaySnapshot,
  options: BevyGameplaySnapshotMappingOptions,
): SimulationSnapshot {
  const players = snapshot.players.map(player => {
    const previous = options.previousSnapshot?.players.find(candidate => candidate.id === player.id)
    const metadata = options.playerMetadata?.get(player.id)

    return bevyPlayerState({
      id: player.id,
      status: player.status,
      position: vectorFromTuple(player.position),
      knockbackVelocity: vectorFromTuple(player.knockback_velocity),
      movementIntent: vectorFromTuple(player.movement_intent),
      aimDirection: vectorFromTuple(player.aim_direction),
      firing: player.firing,
      currentWeapon: player.current_weapon,
      weapons: bevyWeaponInventory(player.weapons),
      health: player.health,
      maxHealth: player.max_health,
      revive: player.revive
        ? {
            reviverPlayerId: player.revive.reviver_player_id,
            progressTicks: player.revive.progress_ticks,
            requiredTicks: player.revive.required_ticks,
            radius: player.revive.radius,
            combatBlockRadius: player.revive.combat_block_radius,
            blockedByEnemyId: player.revive.blocked_by_enemy_id,
          }
        : null,
      previous,
      metadata,
      lastInputSeq: player.last_input_seq,
      tick: snapshot.tick,
    })
  })
  const inputSeqByPlayer = Object.fromEntries(
    players
      .filter(player => player.lastInputSeq > 0)
      .map(player => [player.id, player.lastInputSeq]),
  )
  const enemies = snapshot.zombies.map(zombie => {
    const previous = options.previousSnapshot?.enemies.find(candidate => candidate.id === zombie.id)

    return bevyEnemyState({
      id: zombie.id,
      kind: zombie.kind,
      status: zombie.status,
      waveNumber: zombie.wave_number,
      spawnStartedTick: zombie.spawn_started_tick,
      spawnActivationTick: zombie.spawn_activation_tick,
      position: vectorFromTuple(zombie.position),
      velocity: vectorFromTuple(zombie.velocity),
      knockbackVelocity: vectorFromTuple(zombie.knockback_velocity),
      health: zombie.health,
      maxHealth: zombie.max_health,
      movementSpeed: zombie.movement_speed,
      contactDamage: zombie.contact_damage,
      contactRadius: zombie.contact_radius,
      attackCooldownTicks: zombie.attack_cooldown_ticks,
      attackCooldownTicksRemaining: zombie.attack_cooldown_ticks_remaining,
      contactKnockbackImpulse: zombie.contact_knockback_impulse,
      scoreValue: zombie.score_value,
      targetPlayerId: zombie.target_player_id,
      previous,
    })
  })
  const projectiles = snapshot.projectiles.map((projectile) => {
    return {
      id: projectile.id,
      kind: projectile.kind as SimulationProjectileState['kind'],
      ownerPlayerId: projectile.owner_id,
      position: vectorFromTuple(projectile.position),
      velocity: vectorFromTuple(projectile.velocity),
      damage: projectile.damage,
      knockbackImpulse: projectile.knockback_impulse,
      blastRadius: projectile.blast_radius,
      ageTicks: projectile.age_ticks,
      lifetimeTicks: projectile.lifetime_ticks,
    } satisfies SimulationProjectileState
  })
  const arenaObjects = snapshot.arena_objects.map(bevyArenaObjectState)
  const pickups = snapshot.pickups.map(bevyPickupState)
  const dynamicArenaObjectCount = arenaObjects.filter(arenaObject =>
    arenaObject.bodyMode === 'dynamic' && arenaObject.status !== 'destroyed',
  ).length
  const lifecycle = bevySnapshotLifecycle(snapshot, options.lifecycle)
  const match = bevyMatchState(
    options.matchId,
    lifecycle,
    snapshot.tick,
    snapshot.match_state,
    snapshot.wave_state,
    snapshot.score,
    snapshot.enemy_defeat_count,
  )
  const activeEnemyCount = enemies.filter(enemy => enemy.status === 'active').length
  const healthMetrics = options.healthMetrics

  return {
    matchId: match.id,
    snapshotSeq: options.snapshotSeq,
    tick: snapshot.tick,
    tickRate: SIMULATION_TICK_RATE,
    lifecycle,
    health: {
      metrics: {
        averageTickDurationMs: healthMetrics?.averageTickDurationMs ?? 0,
        worstTickDurationMs: healthMetrics?.worstTickDurationMs ?? 0,
        renderFrameRate: healthMetrics?.renderFrameRate ?? null,
        dynamicBodyCount: players.length + enemies.length + projectiles.length + dynamicArenaObjectCount,
        activeEnemyCount,
        projectileCount: projectiles.length,
        peerCount: healthMetrics?.peerCount ?? 0,
        outboundSnapshotRate: healthMetrics?.outboundSnapshotRate ?? 0,
        lastOutboundSnapshotBytes: healthMetrics?.lastOutboundSnapshotBytes ?? 0,
      },
      issues: [],
    },
    weaponDefinitions: bevyWeaponDefinitions(),
    inputSeqByPlayer,
    match,
    players,
    enemies,
    arenaObjects,
    projectiles,
    pickups,
  }
}

function bevyPickupState(
  pickup: BevyGameplaySnapshot['pickups'][number],
): SimulationPickupState {
  return {
    id: pickup.id,
    kind: pickup.kind as SimulationPickupState['kind'],
    position: vectorFromTuple(pickup.position),
    amount: pickup.amount,
    available: pickup.available,
  }
}

function bevyArenaObjectState(
  arenaObject: BevyGameplaySnapshot['arena_objects'][number],
): SimulationArenaObjectState {
  return {
    id: arenaObject.id,
    kind: arenaObject.kind as SimulationArenaObjectState['kind'],
    status: arenaObject.status as SimulationArenaObjectState['status'],
    position: vectorFromTuple(arenaObject.position),
    size: vectorFromTuple(arenaObject.size),
    velocity: vectorFromTuple(arenaObject.velocity),
    knockbackVelocity: vectorFromTuple(arenaObject.knockback_velocity),
    solid: arenaObject.solid,
    bodyMode: arenaObject.body_mode as SimulationArenaObjectState['bodyMode'],
    gameplayRelevant: true,
    damage: arenaObject.damage,
    health: arenaObject.health,
    maxHealth: arenaObject.max_health,
  }
}

function bevyPlayerState(options: {
  id: string
  status: string
  position: SimulationPlayerState['position']
  knockbackVelocity: SimulationPlayerState['knockbackVelocity']
  movementIntent: SimulationPlayerState['movementIntent']
  aimDirection: SimulationPlayerState['aimDirection']
  firing: boolean
  currentWeapon: SimulationPlayerState['currentWeapon']
  weapons: SimulationPlayerState['weapons']
  health: number
  maxHealth: number
  revive: SimulationPlayerState['revive']
  previous?: SimulationPlayerState
  metadata?: SimulationPlayerRegistration
  lastInputSeq: number
  tick: number
}): SimulationPlayerState {
  return {
    id: options.id,
    seat: options.metadata?.seat ?? options.id,
    status: options.status as SimulationPlayerState['status'],
    position: options.position,
    velocity: options.previous ? velocityBetween(options.previous.position, options.position) : { x: 0, y: 0 },
    knockbackVelocity: options.knockbackVelocity,
    movementIntent: options.movementIntent,
    aimDirection: options.aimDirection,
    firing: options.firing,
    currentWeapon: options.currentWeapon,
    weapons: options.weapons,
    health: options.health,
    maxHealth: options.maxHealth,
    revive: options.revive,
    movementSpeed: options.metadata?.movementSpeed ?? PLAYER_SPEED,
    lastInputSeq: options.lastInputSeq,
    lastInputTick: bevyLastInputTick(options.previous, options.lastInputSeq, options.tick),
  }
}

function bevyLastInputTick(
  previous: SimulationPlayerState | undefined,
  lastInputSeq: number,
  tick: number,
): number | null {
  if (lastInputSeq <= 0) {
    return null
  }

  return previous?.lastInputSeq === lastInputSeq ? previous.lastInputTick : tick
}

function bevyEnemyState(options: {
  id: string
  kind: string
  status: string
  waveNumber: number | null
  spawnStartedTick: number | null
  spawnActivationTick: number | null
  position: SimulationEnemyState['position']
  velocity: SimulationEnemyState['velocity']
  knockbackVelocity: SimulationEnemyState['knockbackVelocity']
  health: number
  maxHealth: number
  movementSpeed: number
  contactDamage: number
  contactRadius: number
  attackCooldownTicks: number
  attackCooldownTicksRemaining: number
  contactKnockbackImpulse: number
  scoreValue: number
  targetPlayerId: SimulationEnemyState['targetPlayerId']
  previous?: SimulationEnemyState
}): SimulationEnemyState {
  return {
    id: options.id,
    kind: options.kind as SimulationEnemyState['kind'],
    status: options.status as SimulationEnemyState['status'],
    waveNumber: options.waveNumber,
    spawnStartedTick: options.spawnStartedTick,
    spawnActivationTick: options.spawnActivationTick,
    position: options.position,
    velocity: options.previous ? velocityBetween(options.previous.position, options.position) : options.velocity,
    knockbackVelocity: options.knockbackVelocity,
    health: options.health,
    maxHealth: options.maxHealth,
    movementSpeed: options.movementSpeed,
    contactDamage: options.contactDamage,
    contactRadius: options.contactRadius,
    attackCooldownTicks: options.attackCooldownTicks,
    attackCooldownTicksRemaining: options.attackCooldownTicksRemaining,
    contactKnockbackImpulse: options.contactKnockbackImpulse,
    scoreValue: options.scoreValue,
    targetPlayerId: options.targetPlayerId,
  }
}

function bevyMatchState(
  matchId: string,
  lifecycle: SimulationMatchState['lifecycle'],
  tick: number,
  matchState: BevyGameplaySnapshot['match_state'],
  waveState: BevyGameplaySnapshot['wave_state'],
  score: number,
  enemyDefeatCount: number,
): SimulationMatchState {
  return {
    id: matchId,
    lifecycle,
    wave: waveState.wave,
    waveState: {
      wave: waveState.wave,
      phase: lifecycle === 'ended' ? 'failed' : (waveState.phase as SimulationMatchState['waveState']['phase']),
      budget: waveState.budget,
      spawned: waveState.spawned,
      defeated: waveState.defeated,
      activeEnemyCap: waveState.active_enemy_cap,
      spawnEveryTicks: waveState.spawn_every_ticks,
      nextSpawnTick: waveState.next_spawn_tick,
      intermissionTicksRemaining: waveState.intermission_ticks_remaining,
      entranceIndex: waveState.entrance_index,
      entrances: waveState.entrances.map(vectorFromTuple),
    },
    score,
    enemyDefeatCount,
    startedAtTick: lifecycle === 'lobby' ? null : matchState.started_at_tick,
    pausedAtTick: lifecycle === 'paused' ? tick : null,
    endedAtTick: lifecycle === 'ended' ? matchState.ended_at_tick : null,
    result: matchState.result
      ? {
          score: matchState.result.score,
          waveReached: matchState.result.wave_reached,
          survivalTicks: matchState.result.survival_ticks,
          enemiesDefeated: matchState.result.enemies_defeated,
        }
      : null,
  }
}

function bevySnapshotLifecycle(
  snapshot: BevyGameplaySnapshot,
  fallbackLifecycle: SimulationMatchState['lifecycle'],
): SimulationMatchState['lifecycle'] {
  return snapshot.match_state.lifecycle === 'ended' ? 'ended' : fallbackLifecycle
}

function snapshotWithManualEndResult(snapshot: SimulationSnapshot): SimulationSnapshot {
  if (snapshot.match.result) {
    return snapshot
  }

  const startedAtTick = snapshot.match.startedAtTick ?? 0

  return {
    ...snapshot,
    match: {
      ...snapshot.match,
      endedAtTick: snapshot.match.endedAtTick ?? snapshot.tick,
      result: {
        score: snapshot.match.score,
        waveReached: Math.max(1, snapshot.match.wave),
        survivalTicks: Math.max(0, snapshot.tick - startedAtTick),
        enemiesDefeated: snapshot.match.enemyDefeatCount,
      },
    },
  }
}

function bevyWeaponInventory(
  weapons: BevyGameplaySnapshot['players'][number]['weapons'],
): SimulationPlayerWeaponInventory {
  return {
    pistol: bevyWeaponState(weapons.pistol),
    shotgun: bevyWeaponState(weapons.shotgun),
    grenade: bevyWeaponState(weapons.grenade),
    wall: bevyWeaponState(weapons.wall),
    barrel: bevyWeaponState(weapons.barrel),
  }
}

function bevyWeaponState(
  weapon: BevyGameplaySnapshot['players'][number]['weapons']['pistol'],
): SimulationPlayerWeaponInventory['pistol'] {
  return {
    available: weapon.available,
    ammo: weapon.ammo,
    cooldownTicksRemaining: weapon.cooldown_ticks_remaining,
  }
}

function bevyWeaponDefinitions(): SimulationWeaponDefinitionSnapshots {
  return {
    pistol: {
      cooldownTicks: PISTOL_COOLDOWN_TICKS,
      aimCueDistance: 2.2,
      spreadAngles: [0],
      fuseTicks: null,
      blastRadius: null,
    },
    shotgun: {
      cooldownTicks: SHOTGUN_COOLDOWN_TICKS,
      aimCueDistance: 1.45,
      spreadAngles: SHOTGUN_SPREAD_ANGLES,
      fuseTicks: null,
      blastRadius: null,
    },
    grenade: {
      cooldownTicks: GRENADE_COOLDOWN_TICKS,
      aimCueDistance: 3.2,
      spreadAngles: [0],
      fuseTicks: 90,
      blastRadius: 3,
    },
    wall: {
      cooldownTicks: BUILD_WALL_COOLDOWN_TICKS,
      aimCueDistance: 1.15,
      spreadAngles: [0],
      fuseTicks: null,
      blastRadius: null,
    },
    barrel: {
      cooldownTicks: BUILD_BARREL_COOLDOWN_TICKS,
      aimCueDistance: 1.15,
      spreadAngles: [0],
      fuseTicks: null,
      blastRadius: null,
    },
  }
}

function vectorFromTuple(tuple: readonly [number, number]) {
  return {
    x: tuple[0],
    y: tuple[1],
  }
}

function velocityBetween(previous: { x: number, y: number }, current: { x: number, y: number }) {
  return {
    x: (current.x - previous.x) * SIMULATION_TICK_RATE,
    y: (current.y - previous.y) * SIMULATION_TICK_RATE,
  }
}

function withoutPlayerInputSeq(
  inputSeqByPlayer: Partial<Record<string, number>>,
  removedPlayerId: string,
): Partial<Record<string, number>> {
  return Object.fromEntries(
    Object.entries(inputSeqByPlayer).filter(([playerId]) => playerId !== removedPlayerId),
  )
}

function roundMetric(value: number): number {
  return Math.round(value * 100) / 100
}

function nowMs(): number {
  return globalThis.performance?.now() ?? Date.now()
}

function unsupported(message: string): Error {
  return new Error(message)
}
