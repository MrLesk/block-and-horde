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

function breakablePropSpawnConfig(
  extraArenaObjects: NonNullable<GameSimulationConfig['arenaObjects']> = [],
): GameSimulationConfig {
  return {
    matchId: 'breakable-spawn-test',
    players: [
      {
        id: 'player1',
        seat: 'player1',
        position: { x: 0, y: 0 },
      },
    ],
    arenaObjects: [
      {
        id: 'wall-north',
        kind: 'wall',
        position: { x: 0, y: -8 },
        size: { x: 16, y: 1 },
        solid: true,
      },
      {
        id: 'wall-south',
        kind: 'wall',
        position: { x: 0, y: 8 },
        size: { x: 16, y: 1 },
        solid: true,
      },
      {
        id: 'wall-west',
        kind: 'wall',
        position: { x: -8, y: 0 },
        size: { x: 1, y: 16 },
        solid: true,
      },
      {
        id: 'wall-east',
        kind: 'wall',
        position: { x: 8, y: 0 },
        size: { x: 1, y: 16 },
        solid: true,
      },
      {
        id: 'spawn-center',
        kind: 'spawn',
        position: { x: 0, y: 0 },
        size: { x: 3.2, y: 3 },
        solid: false,
      },
      ...extraArenaObjects,
    ],
  }
}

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

describe('game simulation timed breakable props', () => {
  it('spawns deterministic crate and barrel props as authoritative arena objects over time', async () => {
    const simulation = await createGameSimulation(breakablePropSpawnConfig())

    simulation.start()
    const firstResult = simulation.stepTicks(360)

    let timedBreakables = simulation.snapshot().arenaObjects
      .filter(arenaObject => arenaObject.id.startsWith('timed-'))

    expect(timedBreakables).toHaveLength(1)
    expect(timedBreakables[0]).toEqual(expect.objectContaining({
      kind: expect.stringMatching(/^(crate|barrel)$/),
      status: 'intact',
      size: { x: 1, y: 1 },
      solid: true,
      health: 100,
      maxHealth: 100,
    }))
    expect(Math.hypot(timedBreakables[0]!.position.x, timedBreakables[0]!.position.y)).toBeGreaterThan(2.5)
    expect(firstResult.events).toContainEqual(expect.objectContaining({
      kind: 'entity-registered',
      entityType: 'arena-object',
      entityId: timedBreakables[0]!.id,
    }))

    simulation.stepTicks(480)
    timedBreakables = simulation.snapshot().arenaObjects
      .filter(arenaObject => arenaObject.id.startsWith('timed-'))

    expect(timedBreakables).toHaveLength(2)
    expect(new Set(timedBreakables.map(arenaObject => arenaObject.id)).size).toBe(2)
    expect(new Set(timedBreakables.map(arenaObject =>
      `${arenaObject.position.x},${arenaObject.position.y}`,
    )).size).toBe(2)
  })

  it('does not add timed breakables once the active prop budget is full', async () => {
    const existingBreakables = Array.from({ length: 14 }, (_, index) => ({
      id: `budget-crate-${index}`,
      kind: 'crate' as const,
      position: { x: -6 + (index % 7) * 2, y: index < 7 ? -5 : 5 },
      size: { x: 1, y: 1 },
      solid: true,
    }))
    const simulation = await createGameSimulation(breakablePropSpawnConfig(existingBreakables))

    simulation.start()
    simulation.stepTicks(360)

    expect(simulation.snapshot().arenaObjects.filter(arenaObject => arenaObject.id.startsWith('timed-')))
      .toHaveLength(0)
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

describe('game simulation cooperative revives', () => {
  const reviveConfig = {
    matchId: 'revive-test',
    players: [
      {
        id: 'player1',
        seat: 'player1',
        position: { x: 0, y: 0 },
        movementSpeed: 60,
      },
      {
        id: 'player2',
        seat: 'player2',
        position: { x: 0.75, y: 0 },
        health: 10,
      },
    ],
  } satisfies GameSimulationConfig

  it('revives a downed teammate after the host-owned proximity hold completes', async () => {
    const simulation = await createGameSimulation(reviveConfig)

    simulation.start()
    simulation.detonateExplosion({
      entityId: 'down-player2',
      position: { x: 0.75, y: 0 },
      radius: 0.05,
      damage: 50,
      knockbackImpulse: 0,
    })

    expect(simulation.snapshot()).toEqual(expect.objectContaining({
      lifecycle: 'running',
      players: expect.arrayContaining([
        expect.objectContaining({
          id: 'player2',
          status: 'down',
          revive: expect.objectContaining({
            requiredTicks: 180,
            radius: 1.25,
            combatBlockRadius: 2.25,
          }),
        }),
      ]),
    }))

    simulation.stepTicks(179)

    expect(simulation.snapshot().players.find(player => player.id === 'player2')).toEqual(expect.objectContaining({
      status: 'down',
      revive: expect.objectContaining({
        reviverPlayerId: 'player1',
        progressTicks: 179,
      }),
    }))

    const result = simulation.stepTicks(1)
    const revivedPlayer = simulation.snapshot().players.find(player => player.id === 'player2')

    expect(revivedPlayer).toEqual(expect.objectContaining({
      status: 'alive',
      health: 35,
      revive: null,
    }))
    expect(result.events).toContainEqual(expect.objectContaining({
      kind: 'player-revived',
      playerId: 'player2',
      reviverPlayerId: 'player1',
    }))
  })

  it('resets revive progress when proximity is lost', async () => {
    const simulation = await createGameSimulation(reviveConfig)

    simulation.start()
    simulation.detonateExplosion({
      entityId: 'down-player2',
      position: { x: 0.75, y: 0 },
      radius: 0.05,
      damage: 50,
      knockbackImpulse: 0,
    })
    simulation.stepTicks(30)

    expect(simulation.snapshot().players.find(player => player.id === 'player2')?.revive).toEqual(
      expect.objectContaining({
        progressTicks: 30,
        reviverPlayerId: 'player1',
      }),
    )

    simulation.queueCommand({
      kind: 'player-input',
      playerId: 'player1',
      inputSeq: 1,
      movement: { x: -1, y: 0 },
      aim: { x: 1, y: 0 },
      firing: false,
      switchWeapon: 'none',
    })
    simulation.stepTicks(1)

    expect(simulation.snapshot().players.find(player => player.id === 'player2')?.revive).toEqual(
      expect.objectContaining({
        progressTicks: 0,
        reviverPlayerId: null,
      }),
    )
  })

  it('blocks and resets revive progress while an active enemy is near the downed player', async () => {
    const simulation = await createGameSimulation({
      ...reviveConfig,
      enemies: [
        {
          id: 'zombie-blocker',
          kind: 'zombie',
          position: { x: 1.5, y: 0 },
          movementSpeed: 0,
          attackCooldownTicksRemaining: 999,
        },
      ],
    })

    simulation.start()
    simulation.detonateExplosion({
      entityId: 'down-player2',
      position: { x: 0.75, y: 0 },
      radius: 0.05,
      damage: 50,
      knockbackImpulse: 0,
    })
    simulation.stepTicks(30)

    expect(simulation.snapshot().players.find(player => player.id === 'player2')?.revive).toEqual(
      expect.objectContaining({
        blockedByEnemyId: 'zombie-blocker',
        progressTicks: 0,
        reviverPlayerId: null,
      }),
    )

    simulation.detonateExplosion({
      entityId: 'clear-blocker',
      position: { x: 1.5, y: 0 },
      radius: 0.05,
      damage: 999,
      knockbackImpulse: 0,
    })
    simulation.stepTicks(180)

    expect(simulation.snapshot().players.find(player => player.id === 'player2')).toEqual(expect.objectContaining({
      status: 'alive',
      health: 35,
      revive: null,
    }))
  })

  it('keeps downed players from moving, firing, collecting pickups, or drawing enemy targets', async () => {
    const simulation = await createGameSimulation({
      matchId: 'downed-restrictions-test',
      players: [
        {
          id: 'player1',
          seat: 'player1',
          position: { x: 4, y: 0 },
        },
        {
          id: 'player2',
          seat: 'player2',
          position: { x: 0, y: 0 },
          health: 10,
        },
      ],
      enemies: [
        {
          id: 'zombie-targeting',
          kind: 'zombie',
          position: { x: 0.4, y: 0 },
          movementSpeed: 0,
          attackCooldownTicksRemaining: 999,
        },
      ],
      pickups: [
        {
          id: 'health-on-downed-player',
          kind: 'health',
          position: { x: 0, y: 0 },
          amount: 25,
        },
      ],
    })

    simulation.start()
    simulation.detonateExplosion({
      entityId: 'down-player2',
      position: { x: 0, y: 0 },
      radius: 0.05,
      damage: 50,
      knockbackImpulse: 0,
    })
    simulation.queueCommand({
      kind: 'player-input',
      playerId: 'player2',
      inputSeq: 1,
      movement: { x: 1, y: 0 },
      aim: { x: 1, y: 0 },
      firing: true,
      switchWeapon: 'pistol',
    })
    simulation.stepTicks(1)

    const snapshot = simulation.snapshot()
    const downedPlayer = snapshot.players.find(player => player.id === 'player2')

    expect(downedPlayer).toEqual(expect.objectContaining({
      status: 'down',
      position: { x: 0, y: 0 },
      movementIntent: { x: 0, y: 0 },
      firing: false,
      lastInputSeq: 0,
    }))
    expect(snapshot.projectiles).toEqual([])
    expect(snapshot.pickups).toEqual([expect.objectContaining({ id: 'health-on-downed-player' })])
    expect(snapshot.enemies.find(enemy => enemy.id === 'zombie-targeting')).toEqual(expect.objectContaining({
      targetPlayerId: 'player1',
    }))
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
      blastRadius: null,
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
