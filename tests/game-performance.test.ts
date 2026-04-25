import { describe, expect, it } from 'vitest'

import {
  FIRST_PLAYABLE_PERFORMANCE_BUDGETS,
  createGameSimulation,
  type GameSimulationConfig,
  type SimulationProjectileRegistration,
} from '../app/game/simulation'

function projectile(index: number): SimulationProjectileRegistration {
  return {
    id: `budget-projectile-${index}`,
    kind: 'pistol-round',
    ownerPlayerId: 'player1',
    position: { x: index * 0.01, y: 8 },
    velocity: { x: 0, y: 1 },
    damage: 1,
    knockbackImpulse: 0,
    blastRadius: null,
    lifetimeTicks: 90,
  }
}

function projectileBudgetConfig(): GameSimulationConfig {
  return {
    matchId: 'projectile-budget-test',
    players: [
      {
        id: 'player1',
        seat: 'player1',
        position: { x: 0, y: 0 },
        currentWeapon: 'shotgun',
        weapons: {
          shotgun: {
            available: true,
            ammo: 6,
          },
        },
      },
    ],
    projectiles: Array.from(
      { length: FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxProjectiles - 1 },
      (_, index) => projectile(index),
    ),
  }
}

function debrisBudgetConfig(): GameSimulationConfig {
  return {
    matchId: 'debris-budget-test',
    arenaObjects: Array.from({ length: 10 }, (_, index) => ({
      id: `crate-${index}`,
      kind: 'crate' as const,
      position: { x: index * 2, y: 0 },
      size: { x: 1, y: 1 },
      solid: true,
    })),
  }
}

describe('first playable performance budgets', () => {
  it('reports simulation health metrics for host diagnostics', async () => {
    const simulation = await createGameSimulation({
      matchId: 'health-diagnostics-test',
      players: [
        {
          id: 'player1',
          seat: 'player1',
          position: { x: 0, y: 0 },
        },
      ],
      enemies: [
        {
          id: 'enemy-1',
          kind: 'zombie',
          position: { x: 4, y: 0 },
        },
      ],
    })

    simulation.start()
    simulation.recordRenderFrame(100)
    simulation.recordPeerCount(1)
    simulation.recordOutboundSnapshot(2048)
    simulation.stepTicks(1)

    const health = simulation.snapshot().health

    expect(health.metrics).toEqual(expect.objectContaining({
      renderFrameRate: 10,
      dynamicBodyCount: 2,
      activeEnemyCount: 1,
      projectileCount: 0,
      gameplayDebrisCount: 0,
      peerCount: 1,
      outboundSnapshotRate: 1,
      lastOutboundSnapshotBytes: 2048,
    }))
    expect(health.metrics.averageTickDurationMs).toBeGreaterThanOrEqual(0)
    expect(health.metrics.worstTickDurationMs).toBeGreaterThanOrEqual(0)
    expect(health.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'slow-render' }),
    ]))
  })

  it('holds weapon fire when projectile and dynamic-body budgets are full', async () => {
    const simulation = await createGameSimulation(projectileBudgetConfig())

    simulation.start()
    simulation.queueCommand({
      kind: 'player-input',
      playerId: 'player1',
      inputSeq: 1,
      movement: { x: 0, y: 0 },
      aim: { x: 1, y: 0 },
      firing: true,
      switchWeapon: 'none',
    })
    simulation.stepTicks(1)

    const snapshot = simulation.snapshot()

    expect(snapshot.projectiles).toHaveLength(FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxProjectiles - 1)
    expect(snapshot.players[0]?.weapons.shotgun).toEqual({
      available: true,
      ammo: 6,
      cooldownTicksRemaining: 0,
    })
    expect(snapshot.health.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'crowded-arena' }),
    ]))
  })

  it('caps gameplay-relevant debris and removes spent snapshot records', async () => {
    const simulation = await createGameSimulation(debrisBudgetConfig())

    simulation.detonateExplosion({
      entityId: 'budget-clear',
      position: { x: 9, y: 0 },
      radius: 30,
      damage: 999,
      knockbackImpulse: 0,
    })

    const debris = simulation.snapshot().arenaObjects.filter(arenaObject => arenaObject.kind === 'debris')

    expect(debris).toHaveLength(FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxGameplayDebris)
    expect(simulation.snapshot().health.metrics.gameplayDebrisCount)
      .toBe(FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxGameplayDebris)
    expect(simulation.snapshot().health.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'debris-budget-full' }),
    ]))

    const pickup = simulation.registerPickup({
      id: 'pickup-to-prune',
      kind: 'health',
      position: { x: 0, y: 0 },
      amount: 1,
    })
    simulation.registerPlayer({
      id: 'player1',
      seat: 'player1',
      position: pickup.position,
    })
    simulation.start()
    simulation.stepTicks(1)

    expect(simulation.snapshot().pickups.find(candidate => candidate.id === pickup.id)).toBeUndefined()
  })

  it('removes defeated enemies from authoritative snapshots after emitting the defeat event', async () => {
    const simulation = await createGameSimulation({
      matchId: 'defeated-enemy-prune-test',
      enemies: [
        {
          id: 'enemy-to-prune',
          kind: 'zombie',
          position: { x: 0, y: 0 },
        },
      ],
    })

    simulation.detonateExplosion({
      entityId: 'enemy-prune',
      position: { x: 0, y: 0 },
      radius: 2,
      damage: 999,
      knockbackImpulse: 0,
    })

    expect(simulation.snapshot().enemies.find(enemy => enemy.id === 'enemy-to-prune')).toBeUndefined()
    expect(simulation.inspect().events).toEqual(expect.arrayContaining([
      expect.objectContaining({
        kind: 'enemy-defeated',
        entityId: 'enemy-to-prune',
      }),
      expect.objectContaining({
        kind: 'entity-removed',
        entityType: 'enemy',
        entityId: 'enemy-to-prune',
      }),
    ]))
  })
})
