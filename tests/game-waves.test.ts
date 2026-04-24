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
      clearScoreBase: 10,
    },
    ...overrides,
  }
}

describe('game simulation waves', () => {
  it('spawns wave enemies from entrances while enforcing the active enemy cap', async () => {
    const simulation = await createGameSimulation(waveConfig())

    simulation.start()
    simulation.stepTicks(6)

    const snapshot = simulation.snapshot()
    const activeEnemies = snapshot.enemies.filter(enemy => enemy.status === 'active')

    expect(snapshot.match.waveState).toEqual(expect.objectContaining({
      wave: 1,
      phase: 'spawning',
      budget: 3,
      spawned: 2,
      activeEnemyCap: 2,
      spawnEveryTicks: 1,
    }))
    expect(activeEnemies).toHaveLength(2)
    expect(activeEnemies.every(enemy => enemy.waveNumber === 1)).toBe(true)
    expect(activeEnemies.every(enemy => enemy.position.x < 5)).toBe(true)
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
    simulation.stepTicks(1)

    const firstEnemy = simulation.snapshot().enemies.find(enemy => enemy.waveNumber === 1)

    expect(firstEnemy?.kind).toBe('zombie')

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
    expect(waveTwoEnemies.map(enemy => enemy.kind)).toEqual(expect.arrayContaining(['zombie', 'brute']))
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
