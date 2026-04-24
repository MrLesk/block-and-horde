import { describe, expect, it } from 'vitest'

import {
  createGameSimulation,
  SIMULATION_FIXED_DELTA_MS,
  type GameSimulationConfig,
} from '../app/game/simulation'

const baseConfig = {
  matchId: 'match-test',
  players: [
    {
      id: 'player1',
      seat: 'player1',
      position: { x: 0, y: 0 },
      movementSpeed: 60,
    },
  ],
} satisfies GameSimulationConfig

describe('game simulation fixed tick loop', () => {
  it('advances canonical state by fixed ticks independent of render frame chunking', async () => {
    const singleFrame = await createGameSimulation(baseConfig)
    const splitFrames = await createGameSimulation(baseConfig)

    singleFrame.start()
    splitFrames.start()

    singleFrame.queueCommand({
      kind: 'player-input',
      playerId: 'player1',
      inputSeq: 1,
      movement: { x: 1, y: 0 },
      aim: { x: 1, y: 0 },
      firing: false,
      switchWeapon: 'none',
    })
    splitFrames.queueCommand({
      kind: 'player-input',
      playerId: 'player1',
      inputSeq: 1,
      movement: { x: 1, y: 0 },
      aim: { x: 1, y: 0 },
      firing: false,
      switchWeapon: 'none',
    })

    singleFrame.step(SIMULATION_FIXED_DELTA_MS * 3)
    splitFrames.step(SIMULATION_FIXED_DELTA_MS)
    splitFrames.step(SIMULATION_FIXED_DELTA_MS)
    splitFrames.step(SIMULATION_FIXED_DELTA_MS)

    const singleSnapshot = singleFrame.snapshot()
    const splitSnapshot = splitFrames.snapshot()

    expect(singleSnapshot.tick).toBe(3)
    expect(splitSnapshot.tick).toBe(3)
    expect(singleSnapshot.players[0]?.position).toEqual(splitSnapshot.players[0]?.position)
    expect(singleSnapshot.players[0]?.position.x).toBeCloseTo(3)
  })

  it('keeps elapsed time in the accumulator until a full tick is available', async () => {
    const simulation = await createGameSimulation(baseConfig)

    simulation.start()

    expect(simulation.step(SIMULATION_FIXED_DELTA_MS / 2).ticksAdvanced).toBe(0)
    expect(simulation.inspect().state.clock.tick).toBe(0)

    expect(simulation.step(SIMULATION_FIXED_DELTA_MS / 2).ticksAdvanced).toBe(1)
    expect(simulation.inspect().state.clock.tick).toBe(1)
  })
})

describe('game simulation command application', () => {
  it('accepts player input commands as data and applies them on the next tick', async () => {
    const simulation = await createGameSimulation({
      ...baseConfig,
      players: [
        {
          ...baseConfig.players[0],
          weapons: {
            shotgun: {
              available: true,
              ammo: 6,
            },
          },
        },
      ],
    })

    simulation.start()
    simulation.queueCommand({
      kind: 'player-input',
      playerId: 'player1',
      inputSeq: 7,
      movement: { x: 0, y: -1 },
      aim: { x: 1, y: 1 },
      firing: true,
      switchWeapon: 'shotgun',
    })

    const result = simulation.stepTicks(1)
    const player = simulation.inspect().state.entities.players.player1

    expect(result.events).toContainEqual(
      expect.objectContaining({
        kind: 'player-input-applied',
        playerId: 'player1',
        inputSeq: 7,
      }),
    )
    expect(player?.lastInputSeq).toBe(7)
    expect(player?.movementIntent).toEqual({ x: 0, y: -1 })
    expect(player?.aimDirection.x).toBeCloseTo(Math.SQRT1_2)
    expect(player?.aimDirection.y).toBeCloseTo(Math.SQRT1_2)
    expect(player?.firing).toBe(true)
    expect(player?.currentWeapon).toBe('shotgun')
  })
})

describe('game simulation entity registry', () => {
  it('registers and removes simulation entities without renderer objects', async () => {
    const simulation = await createGameSimulation(baseConfig)

    simulation.registerEnemy({
      id: 'enemy-1',
      kind: 'zombie',
      position: { x: 4, y: 5 },
    })
    simulation.registerArenaObject({
      id: 'crate-1',
      kind: 'crate',
      position: { x: 2, y: 2 },
      size: { x: 1, y: 1 },
      solid: true,
    })
    simulation.registerProjectile({
      id: 'projectile-1',
      kind: 'pistol-round',
      ownerPlayerId: 'player1',
      position: { x: 0, y: 0 },
      velocity: { x: 1, y: 0 },
      damage: 10,
      knockbackImpulse: 0,
      lifetimeTicks: 30,
    })
    simulation.registerPickup({
      id: 'pickup-1',
      kind: 'health',
      position: { x: 3, y: 3 },
      amount: 25,
    })
    simulation.removeEntity('enemy', 'enemy-1')

    const inspection = simulation.inspect()
    const eventKinds = inspection.events.map((event) => event.kind)

    expect(inspection.state.entities.enemies['enemy-1']).toBeUndefined()
    expect(inspection.state.entities.arenaObjects['crate-1']).toEqual(
      expect.objectContaining({
        kind: 'crate',
        solid: true,
      }),
    )
    expect(inspection.state.entities.projectiles['projectile-1']).toEqual(
      expect.objectContaining({
        kind: 'pistol-round',
        ownerPlayerId: 'player1',
      }),
    )
    expect(inspection.state.entities.pickups['pickup-1']).toEqual(
      expect.objectContaining({
        kind: 'health',
        available: true,
      }),
    )
    expect(eventKinds).toEqual(
      expect.arrayContaining([
        'entity-registered',
        'entity-removed',
      ]),
    )
  })
})

describe('game simulation lifecycle and snapshots', () => {
  it('starts, pauses, resumes, ends, and resets through explicit APIs', async () => {
    const simulation = await createGameSimulation(baseConfig)

    expect(simulation.inspect().state.match.lifecycle).toBe('lobby')

    simulation.start()
    simulation.stepTicks(2)
    simulation.pause()
    const pausedTick = simulation.inspect().state.clock.tick

    simulation.stepTicks(2)

    expect(simulation.inspect().state.clock.tick).toBe(pausedTick)
    expect(simulation.inspect().state.match.lifecycle).toBe('paused')

    simulation.resume()
    simulation.stepTicks(1)
    simulation.end()

    const ended = simulation.inspect().state.match

    expect(ended.lifecycle).toBe('ended')
    expect(ended.result).toEqual(
      expect.objectContaining({
        waveReached: 1,
        survivalTicks: 3,
      }),
    )

    simulation.reset()

    expect(simulation.inspect().state.clock.tick).toBe(0)
    expect(simulation.inspect().state.match.lifecycle).toBe('lobby')
    expect(simulation.inspect().events).toHaveLength(1)
  })

  it('generates serializable snapshots for rendering and network state publication', async () => {
    const simulation = await createGameSimulation({
      ...baseConfig,
      enemies: [
        {
          id: 'enemy-1',
          kind: 'brute',
          position: { x: 10, y: 0 },
        },
      ],
      pickups: [
        {
          id: 'pickup-1',
          kind: 'ammo',
          position: { x: 1, y: 1 },
          amount: 12,
        },
      ],
    })

    simulation.start()
    simulation.queueCommand({
      kind: 'player-input',
      playerId: 'player1',
      inputSeq: 3,
      movement: { x: 0, y: 0 },
      aim: { x: 0, y: -1 },
      firing: false,
      switchWeapon: 'none',
    })
    simulation.stepTicks(1)

    const snapshot = simulation.snapshot()

    expect(snapshot).toEqual(
      expect.objectContaining({
        matchId: 'match-test',
        snapshotSeq: 1,
        tick: 1,
        tickRate: 60,
        lifecycle: 'running',
        inputSeqByPlayer: { player1: 3 },
      }),
    )
    expect(snapshot.players).toHaveLength(1)
    expect(snapshot.players[0]?.weapons.pistol).toEqual({
      available: true,
      ammo: null,
      cooldownTicksRemaining: 0,
    })
    expect(snapshot.enemies).toEqual([
      expect.objectContaining({
        id: 'enemy-1',
        kind: 'brute',
      }),
    ])
    expect(snapshot.pickups).toEqual([
      expect.objectContaining({
        id: 'pickup-1',
        kind: 'ammo',
      }),
    ])
    expect(JSON.parse(JSON.stringify(snapshot))).toEqual(snapshot)
  })
})
