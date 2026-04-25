import { describe, expect, it } from 'vitest'

import {
  createGameSimulation,
  type GameSimulationConfig,
} from '../app/game/simulation'

function waveConfig(overrides: Partial<GameSimulationConfig> = {}): GameSimulationConfig {
  return {
    matchId: 'wave-test',
    players: [
      {
        id: 'player1',
        seat: 'player1',
        position: { x: 0, y: 0 },
      },
    ],
    arenaObjects: [
      {
        id: 'spawn-center',
        kind: 'spawn',
        position: { x: 0, y: 0 },
        size: { x: 1, y: 1 },
        solid: false,
      },
      {
        id: 'entrance-east',
        kind: 'entrance',
        position: { x: 5, y: 0 },
        size: { x: 1, y: 1 },
        solid: false,
      },
    ],
    waveTuning: {
      initialBudget: 3,
      budgetIncreasePerWave: 1,
      initialActiveEnemyCap: 2,
      activeEnemyCapIncreaseEveryWaves: 1,
      activeEnemyCapIncrease: 0,
      maxActiveEnemyCap: 2,
      initialSpawnEveryTicks: 1,
      spawnEveryTicksReductionPerWave: 0,
      minSpawnEveryTicks: 1,
      initialIntermissionTicks: 2,
      intermissionReductionPerWave: 0,
      minIntermissionTicks: 1,
      bruteStartWave: 2,
      bruteEvery: 2,
      runnerStartWave: 4,
      runnerEvery: 4,
      clearScoreBase: 10,
    },
    ...overrides,
  }
}

describe('game simulation waves', () => {
  it('telegraphs wave enemies from entrances while enforcing the active enemy cap', async () => {
    const simulation = await createGameSimulation(waveConfig())

    simulation.start()
    simulation.stepTicks(6)

    const snapshot = simulation.snapshot()
    const spawningEnemies = snapshot.enemies.filter(enemy => enemy.status === 'spawning')

    expect(snapshot.match.waveState).toEqual(expect.objectContaining({
      wave: 1,
      phase: 'spawning',
      budget: 3,
      spawned: 2,
      activeEnemyCap: 2,
      spawnEveryTicks: 1,
    }))
    expect(spawningEnemies).toHaveLength(2)
    expect(spawningEnemies.every(enemy => enemy.waveNumber === 1)).toBe(true)
    expect(spawningEnemies.every(enemy => enemy.position.x === 5)).toBe(true)
    expect(spawningEnemies.map(enemy => enemy.spawnActivationTick)).toEqual([31, 32])
  })

  it('keeps telegraphed enemies harmless until they emerge with contact grace', async () => {
    const simulation = await createGameSimulation(waveConfig({
      players: [
        {
          id: 'player1',
          seat: 'player1',
          position: { x: 5, y: 0 },
          health: 100,
        },
      ],
      waveTuning: {
        ...waveConfig().waveTuning,
        initialBudget: 1,
        initialActiveEnemyCap: 1,
        maxActiveEnemyCap: 1,
      },
    }))

    simulation.start()
    simulation.stepTicks(1)

    let snapshot = simulation.snapshot()
    let enemy = snapshot.enemies[0]

    expect(enemy).toEqual(expect.objectContaining({
      status: 'spawning',
      spawnStartedTick: 1,
      spawnActivationTick: 31,
      targetPlayerId: null,
      velocity: { x: 0, y: 0 },
    }))
    expect(snapshot.players[0]?.health).toBe(100)

    simulation.stepTicks(29)
    snapshot = simulation.snapshot()
    enemy = snapshot.enemies[0]

    expect(snapshot.tick).toBe(30)
    expect(enemy?.status).toBe('spawning')
    expect(enemy?.position).toEqual({ x: 5, y: 0 })
    expect(snapshot.players[0]?.position).toEqual({ x: 5, y: 0 })
    expect(snapshot.players[0]?.health).toBe(100)

    simulation.stepTicks(1)
    snapshot = simulation.snapshot()
    enemy = snapshot.enemies[0]

    expect(snapshot.tick).toBe(31)
    expect(enemy?.status).toBe('active')
    expect(enemy?.attackCooldownTicksRemaining).toBe(12)
    expect(snapshot.players[0]?.health).toBe(100)

    const firstDamageTick = enemy!.spawnActivationTick! + 12

    simulation.stepTicks(firstDamageTick - 1 - snapshot.tick)
    snapshot = simulation.snapshot()

    expect(snapshot.tick).toBe(firstDamageTick - 1)
    expect(snapshot.players[0]?.health).toBe(100)

    simulation.stepTicks(1)
    snapshot = simulation.snapshot()

    expect(snapshot.tick).toBe(firstDamageTick)
    expect(snapshot.players[0]?.health).toBe(90)
  })

  it('continues into later waves after all current wave enemies are defeated and intermission finishes', async () => {
    const simulation = await createGameSimulation(waveConfig({
      players: [],
      waveTuning: {
        ...waveConfig().waveTuning,
        initialBudget: 1,
      },
    }))

    simulation.start()
    simulation.stepTicks(31)

    const firstEnemy = simulation.snapshot().enemies.find(enemy => enemy.waveNumber === 1)

    expect(firstEnemy).toEqual(expect.objectContaining({
      kind: 'zombie',
      status: 'active',
    }))

    simulation.detonateExplosion({
      entityId: 'clear-wave-1',
      position: firstEnemy!.position,
      radius: 1,
      damage: 999,
      knockbackImpulse: 0,
    })
    simulation.stepTicks(1)

    expect(simulation.snapshot().match.waveState).toEqual(expect.objectContaining({
      wave: 1,
      phase: 'intermission',
      defeated: 1,
      intermissionTicksRemaining: 2,
    }))

    simulation.stepTicks(2)

    const waveTwoSnapshot = simulation.snapshot()

    expect(waveTwoSnapshot.match).toEqual(expect.objectContaining({
      wave: 2,
      score: 35,
    }))
    expect(waveTwoSnapshot.match.waveState).toEqual(expect.objectContaining({
      wave: 2,
      phase: 'spawning',
      budget: 2,
      spawned: 1,
    }))

    simulation.stepTicks(1)

    const waveTwoEnemies = simulation.snapshot().enemies.filter(enemy => enemy.waveNumber === 2)

    expect(waveTwoEnemies).toHaveLength(2)
    expect(waveTwoEnemies.every(enemy => enemy.status === 'spawning')).toBe(true)
    expect(waveTwoEnemies.map(enemy => enemy.kind)).toEqual(expect.arrayContaining(['zombie', 'brute']))
  })

  it('introduces runner enemies through deterministic late-wave spawn selection', async () => {
    const simulation = await createGameSimulation(waveConfig({
      waveTuning: {
        ...waveConfig().waveTuning,
        initialBudget: 4,
        initialActiveEnemyCap: 4,
        maxActiveEnemyCap: 4,
        bruteStartWave: 99,
        runnerStartWave: 1,
        runnerEvery: 2,
      },
    }))

    simulation.start()
    simulation.stepTicks(4)

    const enemies = simulation.snapshot().enemies
      .toSorted((left, right) => (left.spawnStartedTick ?? 0) - (right.spawnStartedTick ?? 0))

    expect(enemies).toHaveLength(4)
    expect(enemies.map(enemy => enemy.kind)).toEqual(['zombie', 'runner', 'zombie', 'runner'])
    expect(enemies.filter(enemy => enemy.kind === 'runner').every(enemy => enemy.movementSpeed === 2.35)).toBe(true)
  })

  it('marks the wave failed and ends the run when every active player is down', async () => {
    const simulation = await createGameSimulation(waveConfig({
      players: [
        {
          id: 'player1',
          seat: 'player1',
          position: { x: 0, y: 0 },
          health: 10,
        },
      ],
      enemies: [
        {
          id: 'zombie-contact',
          kind: 'zombie',
          position: { x: 0.72, y: 0 },
        },
      ],
      arenaObjects: [],
    }))

    simulation.start()
    simulation.stepTicks(1)

    const snapshot = simulation.snapshot()

    expect(snapshot.lifecycle).toBe('ended')
    expect(snapshot.players[0]?.status).toBe('down')
    expect(snapshot.match.waveState.phase).toBe('failed')
    expect(snapshot.match.result).toEqual(expect.objectContaining({
      waveReached: 1,
      enemiesDefeated: 0,
    }))
  })
})
