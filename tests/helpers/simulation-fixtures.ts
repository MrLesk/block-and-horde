import {
  SIMULATION_TICK_RATE,
  type GameSimulationConfig,
  type SimulationArenaObjectRegistration,
  type SimulationArenaObjectState,
  type SimulationEnemyRegistration,
  type SimulationEnemyState,
  type SimulationLifecycle,
  type SimulationMatchState,
  type SimulationPickupRegistration,
  type SimulationPickupState,
  type SimulationPlayerRegistration,
  type SimulationPlayerState,
  type SimulationProjectileRegistration,
  type SimulationProjectileState,
  type SimulationSnapshot,
  type SimulationVector,
  type SimulationWeaponDefinitionSnapshots,
} from '../../app/game/simulation'

const zeroVector: SimulationVector = { x: 0, y: 0 }

export function simulationSnapshot(
  config: GameSimulationConfig,
  overrides: Partial<SimulationSnapshot> = {},
): SimulationSnapshot {
  const tick = overrides.tick ?? 0
  const lifecycle = overrides.lifecycle ?? 'lobby'
  const players = overrides.players ?? (config.players ?? []).map(createPlayerState)
  const enemies = overrides.enemies ?? (config.enemies ?? []).map(createEnemyState)
  const arenaObjects = overrides.arenaObjects ?? (config.arenaObjects ?? []).map(createArenaObjectState)
  const projectiles = overrides.projectiles ?? (config.projectiles ?? []).map(createProjectileState)
  const pickups = overrides.pickups ?? (config.pickups ?? []).map(createPickupState)
  const match = overrides.match ?? createMatchState(config.matchId, lifecycle, tick)

  return {
    matchId: config.matchId,
    snapshotSeq: 1,
    tick,
    tickRate: SIMULATION_TICK_RATE,
    lifecycle,
    health: {
      metrics: {
        averageTickDurationMs: 0,
        worstTickDurationMs: 0,
        renderFrameRate: null,
        dynamicBodyCount: players.length + enemies.length + projectiles.length,
        activeEnemyCount: enemies.filter(enemy => enemy.status === 'active').length,
        projectileCount: projectiles.length,
        peerCount: 0,
        outboundSnapshotRate: 0,
        lastOutboundSnapshotBytes: 0,
      },
      issues: [],
    },
    weaponDefinitions: weaponDefinitions(),
    inputSeqByPlayer: Object.fromEntries(players.map(player => [player.id, player.lastInputSeq])),
    match,
    players,
    enemies,
    arenaObjects,
    projectiles,
    pickups,
    ...overrides,
  }
}

function createMatchState(matchId: string, lifecycle: SimulationLifecycle, tick: number): SimulationMatchState {
  return {
    id: matchId,
    lifecycle,
    wave: lifecycle === 'lobby' ? 0 : 1,
    waveState: {
      wave: lifecycle === 'lobby' ? 0 : 1,
      phase: lifecycle === 'lobby' ? 'pending' : 'spawning',
      budget: lifecycle === 'lobby' ? 0 : 6,
      spawned: 0,
      defeated: 0,
      activeEnemyCap: lifecycle === 'lobby' ? 0 : 8,
      spawnEveryTicks: lifecycle === 'lobby' ? 0 : 50,
      nextSpawnTick: lifecycle === 'lobby' ? null : 1,
      intermissionTicksRemaining: 0,
      entranceIndex: 0,
      entrances: [],
    },
    score: 0,
    enemyDefeatCount: 0,
    startedAtTick: lifecycle === 'lobby' ? null : 0,
    pausedAtTick: lifecycle === 'paused' ? tick : null,
    endedAtTick: lifecycle === 'ended' ? tick : null,
    result: lifecycle === 'ended'
      ? {
          score: 0,
          waveReached: 1,
          survivalTicks: tick,
          enemiesDefeated: 0,
        }
      : null,
  }
}

function createPlayerState(registration: SimulationPlayerRegistration): SimulationPlayerState {
  const maxHealth = registration.maxHealth ?? 100
  const currentWeapon = registration.currentWeapon ?? 'pistol'

  return {
    id: registration.id,
    seat: registration.seat,
    status: registration.health === 0 ? 'down' : 'alive',
    position: { ...registration.position },
    velocity: { ...zeroVector },
    knockbackVelocity: { ...zeroVector },
    movementIntent: { ...zeroVector },
    aimDirection: registration.aimDirection ?? { x: 1, y: 0 },
    firing: false,
    currentWeapon,
    weapons: {
      pistol: {
        available: true,
        ammo: null,
        cooldownTicksRemaining: 0,
        ...registration.weapons?.pistol,
      },
      shotgun: {
        available: currentWeapon === 'shotgun',
        ammo: currentWeapon === 'shotgun' ? 6 : 0,
        cooldownTicksRemaining: 0,
        ...registration.weapons?.shotgun,
      },
      grenade: {
        available: currentWeapon === 'grenade',
        ammo: currentWeapon === 'grenade' ? 3 : 0,
        cooldownTicksRemaining: 0,
        ...registration.weapons?.grenade,
      },
      wall: {
        available: true,
        ammo: 6,
        cooldownTicksRemaining: 0,
        ...registration.weapons?.wall,
      },
      barrel: {
        available: true,
        ammo: 2,
        cooldownTicksRemaining: 0,
        ...registration.weapons?.barrel,
      },
    },
    health: registration.health ?? maxHealth,
    maxHealth,
    revive: null,
    movementSpeed: registration.movementSpeed ?? 5.2,
    lastInputSeq: 0,
    lastInputTick: null,
  }
}

function createEnemyState(registration: SimulationEnemyRegistration): SimulationEnemyState {
  const kindDefaults = enemyDefaults(registration.kind)
  const maxHealth = registration.maxHealth ?? kindDefaults.maxHealth

  return {
    id: registration.id,
    kind: registration.kind,
    status: registration.status ?? 'active',
    waveNumber: registration.waveNumber ?? null,
    spawnStartedTick: registration.spawnStartedTick ?? null,
    spawnActivationTick: registration.spawnActivationTick ?? null,
    position: { ...registration.position },
    velocity: { ...zeroVector },
    knockbackVelocity: { ...zeroVector },
    health: registration.health ?? maxHealth,
    maxHealth,
    movementSpeed: registration.movementSpeed ?? kindDefaults.movementSpeed,
    contactDamage: registration.contactDamage ?? kindDefaults.contactDamage,
    contactRadius: registration.contactRadius ?? kindDefaults.contactRadius,
    attackCooldownTicks: registration.attackCooldownTicks ?? kindDefaults.attackCooldownTicks,
    attackCooldownTicksRemaining: registration.attackCooldownTicksRemaining ?? 0,
    contactKnockbackImpulse: registration.contactKnockbackImpulse ?? kindDefaults.contactKnockbackImpulse,
    scoreValue: registration.scoreValue ?? kindDefaults.scoreValue,
    targetPlayerId: registration.targetPlayerId ?? null,
  }
}

function enemyDefaults(kind: SimulationEnemyRegistration['kind']): {
  maxHealth: number
  movementSpeed: number
  contactDamage: number
  contactRadius: number
  attackCooldownTicks: number
  contactKnockbackImpulse: number
  scoreValue: number
} {
  switch (kind) {
    case 'brute':
      return {
        maxHealth: 160,
        movementSpeed: 1.15,
        contactDamage: 22,
        contactRadius: 0.9,
        attackCooldownTicks: 48,
        contactKnockbackImpulse: 5,
        scoreValue: 35,
      }
    case 'runner':
      return {
        maxHealth: 45,
        movementSpeed: 2.35,
        contactDamage: 8,
        contactRadius: 0.74,
        attackCooldownTicks: 30,
        contactKnockbackImpulse: 2.4,
        scoreValue: 15,
      }
    case 'zombie':
      return {
        maxHealth: 60,
        movementSpeed: 1.45,
        contactDamage: 10,
        contactRadius: 0.82,
        attackCooldownTicks: 36,
        contactKnockbackImpulse: 3,
        scoreValue: 10,
      }
  }
}

function createArenaObjectState(registration: SimulationArenaObjectRegistration): SimulationArenaObjectState {
  const maxHealth = registration.maxHealth ?? 100

  return {
    id: registration.id,
    kind: registration.kind,
    status: 'intact',
    position: { ...registration.position },
    size: { ...registration.size },
    velocity: { ...zeroVector },
    knockbackVelocity: { ...zeroVector },
    solid: registration.solid,
    bodyMode: registration.bodyMode ?? 'fixed',
    gameplayRelevant: true,
    damage: registration.damage ?? 15,
    health: registration.health ?? maxHealth,
    maxHealth,
  }
}

function createProjectileState(registration: SimulationProjectileRegistration): SimulationProjectileState {
  return {
    id: registration.id,
    kind: registration.kind,
    ownerPlayerId: registration.ownerPlayerId,
    position: { ...registration.position },
    velocity: { ...registration.velocity },
    damage: registration.damage,
    knockbackImpulse: registration.knockbackImpulse,
    blastRadius: registration.blastRadius,
    ageTicks: 0,
    lifetimeTicks: registration.lifetimeTicks,
  }
}

function createPickupState(registration: SimulationPickupRegistration): SimulationPickupState {
  return {
    id: registration.id,
    kind: registration.kind,
    position: { ...registration.position },
    amount: registration.amount,
    available: true,
  }
}

function weaponDefinitions(): SimulationWeaponDefinitionSnapshots {
  return {
    pistol: {
      cooldownTicks: 18,
      aimCueDistance: 2.2,
      spreadAngles: [0],
      fuseTicks: null,
      blastRadius: null,
    },
    shotgun: {
      cooldownTicks: 42,
      aimCueDistance: 1.45,
      spreadAngles: [-Math.PI / 12, -Math.PI / 24, 0, Math.PI / 24, Math.PI / 12],
      fuseTicks: null,
      blastRadius: null,
    },
    grenade: {
      cooldownTicks: 60,
      aimCueDistance: 3.2,
      spreadAngles: [0],
      fuseTicks: 90,
      blastRadius: 3,
    },
    wall: {
      cooldownTicks: 24,
      aimCueDistance: 1.15,
      spreadAngles: [0],
      fuseTicks: null,
      blastRadius: null,
    },
    barrel: {
      cooldownTicks: 60,
      aimCueDistance: 1.15,
      spreadAngles: [0],
      fuseTicks: null,
      blastRadius: null,
    },
  }
}
