import {
  createWasmBevyGameplay,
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
  type SimulationInputCommand,
  type SimulationInspection,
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
const PROJECTILE_SPEED = 16
const PROJECTILE_LIFETIME_TICKS = 42
const PLAYER_SPEED = 5.2
const ZOMBIE_SPEED = 1.45

type BevyGameSimulationConfig = Partial<GameSimulationConfig>
type BevyLifecycleEventKind = 'match-started' | 'match-paused' | 'match-resumed' | 'match-ended'

export async function createBevyGameSimulation(
  config: BevyGameSimulationConfig = {},
): Promise<GameSimulation> {
  const gameplay = await createWasmBevyGameplay()
  const simulation = new BevyGameSimulation(gameplay, config)

  simulation.registerConfig(config)

  return simulation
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
  private readonly events: SimulationEvent[] = []
  private inputSeqByPlayer: Partial<Record<string, number>> = {}
  private readonly playerMetadata = new Map<string, SimulationPlayerRegistration>()
  private readonly enemyMetadata = new Map<string, SimulationEnemyRegistration>()

  constructor(
    private readonly gameplay: WasmBevyGameplay,
    private config: BevyGameSimulationConfig,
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
    this.lastSnapshot = this.toSimulationSnapshot(this.gameplay.snapshot())
  }

  reset(config: GameSimulationConfig): void {
    this.lifecycle = 'lobby'
    this.config = config
    this.snapshotSeq = 0
    this.inputSeqByPlayer = {}
    this.playerMetadata.clear()
    this.enemyMetadata.clear()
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
    })
  }

  recordRenderFrame(_elapsedMs: number): void {}

  recordPeerCount(_peerCount: number): void {}

  recordOutboundSnapshot(
    _snapshotBytes: number,
    _publishedAtMs?: number,
    _countTowardRate?: boolean,
  ): void {}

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
    throw unsupported('Pickups are not supported by the Bevy adapter yet.')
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
        this.enemyMetadata.delete(entityId)
        break
      case 'arena-object':
        this.gameplay.removeArenaObject(entityId)
        break
      case 'projectile':
      case 'pickup':
        throw unsupported(`Removing ${entityType} entities is not supported by the Bevy adapter yet.`)
    }

    this.lastSnapshot = this.toSimulationSnapshot(this.gameplay.snapshot())
  }

  step(elapsedMs: number): SimulationStepResult {
    const ticks = this.lifecycle === 'running'
      ? Math.max(0, Math.floor(elapsedMs / SIMULATION_FIXED_DELTA_MS))
      : 0

    return this.stepTicks(ticks)
  }

  stepTicks(tickCount: number): SimulationStepResult {
    if (!Number.isInteger(tickCount) || tickCount < 0) {
      throw new Error('Simulation tick count must be a non-negative integer.')
    }

    const snapshot = tickCount > 0 && this.lifecycle === 'running'
      ? this.gameplay.stepTicks(tickCount)
      : this.gameplay.snapshot()
    const previousTick = this.lastSnapshot.tick
    this.lastSnapshot = this.toSimulationSnapshot(snapshot)
    this.lastStep = {
      tick: this.lastSnapshot.tick,
      ticksAdvanced: this.lastSnapshot.tick - previousTick,
      events: [],
    }

    return this.lastStep
  }

  inspect(): SimulationInspection {
    return {
      state: {
        clock: {
          tick: this.lastSnapshot.tick,
          tickRate: SIMULATION_TICK_RATE,
          fixedDeltaMs: SIMULATION_FIXED_DELTA_MS,
          elapsedMs: this.lastSnapshot.tick * SIMULATION_FIXED_DELTA_MS,
          accumulatorMs: 0,
        },
        match: this.lastSnapshot.match,
        entities: {
          players: Object.fromEntries(this.lastSnapshot.players.map(player => [player.id, player])),
          enemies: Object.fromEntries(this.lastSnapshot.enemies.map(enemy => [enemy.id, enemy])),
          arenaObjects: Object.fromEntries(this.lastSnapshot.arenaObjects.map(arenaObject => [arenaObject.id, arenaObject])),
          projectiles: Object.fromEntries(this.lastSnapshot.projectiles.map(projectile => [projectile.id, projectile])),
          pickups: {},
        },
      },
      queuedCommands: [],
      events: this.events.slice(),
    }
  }

  snapshot(): SimulationSnapshot {
    return structuredClone(this.lastSnapshot)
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
    this.lastSnapshot = this.toSimulationSnapshot(this.gameplay.snapshot())
  }

  private toSimulationSnapshot(snapshot: BevyGameplaySnapshot): SimulationSnapshot {
    const players = snapshot.players.map(player => {
      const previous = this.lastSnapshot?.players.find(candidate => candidate.id === player.id)
      const metadata = this.playerMetadata.get(player.id)

      return bevyPlayerState({
        id: player.id,
        position: vectorFromTuple(player.position),
        movementIntent: vectorFromTuple(player.movement_intent),
        aimDirection: vectorFromTuple(player.aim_direction),
        firing: player.firing,
        previous,
        metadata,
        lastInputSeq: player.last_input_seq,
        tick: snapshot.tick,
      })
    })
    this.inputSeqByPlayer = Object.fromEntries(
      players
        .filter(player => player.lastInputSeq > 0)
        .map(player => [player.id, player.lastInputSeq]),
    )
    const enemies = snapshot.zombies.map(zombie => {
      const previous = this.lastSnapshot?.enemies.find(candidate => candidate.id === zombie.id)
      const metadata = this.enemyMetadata.get(zombie.id)

      return bevyEnemyState({
        id: zombie.id,
        kind: zombie.kind,
        status: zombie.status,
        waveNumber: zombie.wave_number,
        spawnStartedTick: zombie.spawn_started_tick,
        spawnActivationTick: zombie.spawn_activation_tick,
        position: vectorFromTuple(zombie.position),
        previous,
        metadata,
      })
    })
    const projectiles = snapshot.projectiles.map((projectile, index) => {
      const position = vectorFromTuple(projectile.position)
      const previous = this.lastSnapshot?.projectiles.find(candidate => candidate.id === bevyProjectileId(projectile.owner_id, index))

      return {
        id: bevyProjectileId(projectile.owner_id, index),
        kind: 'pistol-round',
        ownerPlayerId: projectile.owner_id,
        position,
        velocity: previous ? velocityBetween(previous.position, position) : { x: PROJECTILE_SPEED, y: 0 },
        damage: 20,
        knockbackImpulse: 2.2,
        blastRadius: null,
        ageTicks: PROJECTILE_LIFETIME_TICKS - projectile.remaining_ticks,
        lifetimeTicks: PROJECTILE_LIFETIME_TICKS,
      } satisfies SimulationProjectileState
    })
    const arenaObjects = snapshot.arena_objects.map(bevyArenaObjectState)
    const dynamicArenaObjectCount = arenaObjects.filter(arenaObject =>
      arenaObject.bodyMode === 'dynamic' && arenaObject.status !== 'destroyed',
    ).length
    const gameplayDebrisCount = arenaObjects.filter(arenaObject =>
      arenaObject.kind === 'debris' && arenaObject.status !== 'destroyed',
    ).length
    const match = bevyMatchState(
      this.config.matchId ?? BEVY_DEFAULT_MATCH_ID,
      this.lifecycle,
      snapshot.tick,
      snapshot.wave_state,
    )
    const activeEnemyCount = enemies.filter(enemy => enemy.status === 'active').length

    return {
      matchId: match.id,
      snapshotSeq: this.snapshotSeq++,
      tick: snapshot.tick,
      tickRate: SIMULATION_TICK_RATE,
      lifecycle: this.lifecycle,
      health: {
        metrics: {
          averageTickDurationMs: 0,
          worstTickDurationMs: 0,
          renderFrameRate: null,
          dynamicBodyCount: players.length + enemies.length + projectiles.length + dynamicArenaObjectCount,
          activeEnemyCount,
          projectileCount: projectiles.length,
          gameplayDebrisCount,
          peerCount: 0,
          outboundSnapshotRate: 0,
          lastOutboundSnapshotBytes: 0,
        },
        issues: [],
      },
      weaponDefinitions: bevyWeaponDefinitions(),
      inputSeqByPlayer: { ...this.inputSeqByPlayer },
      match,
      players,
      enemies,
      arenaObjects,
      projectiles,
      pickups: [],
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

  private registerPlayerCore(registration: SimulationPlayerRegistration): void {
    this.playerMetadata.set(registration.id, registration)
    this.gameplay.registerPlayer(registration.id, 'host-local', [
      registration.position.x,
      registration.position.y,
    ])
  }

  private registerEnemyCore(registration: SimulationEnemyRegistration): void {
    this.enemyMetadata.set(registration.id, registration)
    this.gameplay.registerZombie(registration.id, [
      registration.position.x,
      registration.position.y,
    ])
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

  private emit(kind: BevyLifecycleEventKind): void {
    this.events.push({
      seq: this.eventSeq++,
      tick: this.lastSnapshot.tick,
      kind,
    })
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
  position: SimulationPlayerState['position']
  movementIntent: SimulationPlayerState['movementIntent']
  aimDirection: SimulationPlayerState['aimDirection']
  firing: boolean
  previous?: SimulationPlayerState
  metadata?: SimulationPlayerRegistration
  lastInputSeq: number
  tick: number
}): SimulationPlayerState {
  return {
    id: options.id,
    seat: options.metadata?.seat ?? options.id,
    status: 'alive',
    position: options.position,
    velocity: options.previous ? velocityBetween(options.previous.position, options.position) : { x: 0, y: 0 },
    knockbackVelocity: { x: 0, y: 0 },
    movementIntent: options.movementIntent,
    aimDirection: options.aimDirection,
    firing: options.firing,
    currentWeapon: 'pistol',
    weapons: bevyWeaponInventory(),
    health: options.metadata?.health ?? options.previous?.health ?? 100,
    maxHealth: options.metadata?.maxHealth ?? options.previous?.maxHealth ?? 100,
    revive: null,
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
  previous?: SimulationEnemyState
  metadata?: SimulationEnemyRegistration
}): SimulationEnemyState {
  return {
    id: options.id,
    kind: options.metadata?.kind ?? (options.kind as SimulationEnemyState['kind']),
    status: options.metadata?.status ?? (options.status as SimulationEnemyState['status']),
    waveNumber: options.metadata?.waveNumber ?? options.waveNumber,
    spawnStartedTick: options.metadata?.spawnStartedTick ?? options.spawnStartedTick,
    spawnActivationTick: options.metadata?.spawnActivationTick ?? options.spawnActivationTick,
    position: options.position,
    velocity: options.previous ? velocityBetween(options.previous.position, options.position) : { x: 0, y: 0 },
    knockbackVelocity: { x: 0, y: 0 },
    health: options.metadata?.health ?? options.previous?.health ?? 30,
    maxHealth: options.metadata?.maxHealth ?? options.previous?.maxHealth ?? 30,
    movementSpeed: options.metadata?.movementSpeed ?? ZOMBIE_SPEED,
    contactDamage: options.metadata?.contactDamage ?? 10,
    contactRadius: options.metadata?.contactRadius ?? 0.82,
    attackCooldownTicks: options.metadata?.attackCooldownTicks ?? 36,
    attackCooldownTicksRemaining: options.metadata?.attackCooldownTicksRemaining ?? 0,
    contactKnockbackImpulse: options.metadata?.contactKnockbackImpulse ?? 4,
    scoreValue: options.metadata?.scoreValue ?? 10,
    targetPlayerId: options.metadata?.targetPlayerId ?? null,
  }
}

function bevyMatchState(
  matchId: string,
  lifecycle: SimulationMatchState['lifecycle'],
  tick: number,
  waveState: BevyGameplaySnapshot['wave_state'],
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
    score: 0,
    enemyDefeatCount: 0,
    startedAtTick: lifecycle === 'lobby' ? null : 0,
    pausedAtTick: lifecycle === 'paused' ? tick : null,
    endedAtTick: lifecycle === 'ended' ? tick : null,
    result: null,
  }
}

function bevyWeaponInventory(): SimulationPlayerWeaponInventory {
  return {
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
}

function bevyWeaponDefinitions(): SimulationWeaponDefinitionSnapshots {
  return {
    pistol: {
      cooldownTicks: 8,
      aimCueDistance: 4,
      spreadAngles: [0],
      fuseTicks: null,
      blastRadius: null,
    },
    shotgun: {
      cooldownTicks: 32,
      aimCueDistance: 3.2,
      spreadAngles: [-0.18, 0, 0.18],
      fuseTicks: null,
      blastRadius: null,
    },
    grenade: {
      cooldownTicks: 42,
      aimCueDistance: 2.6,
      spreadAngles: [0],
      fuseTicks: 90,
      blastRadius: 2.4,
    },
  }
}

function bevyProjectileId(ownerPlayerId: string, index: number): string {
  return `bevy-projectile:${ownerPlayerId}:${index}`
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

function unsupported(message: string): Error {
  return new Error(message)
}
