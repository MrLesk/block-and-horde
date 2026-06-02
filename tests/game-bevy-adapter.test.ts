import { describe, expect, it, vi } from 'vitest'

import { createBevyGameSimulation } from '../app/game/bevy-core'
import { buildGameRenderFrame } from '../app/game/rendering'
import { SIMULATION_FIXED_DELTA_MS } from '../app/game/simulation'

describe('Bevy simulation adapter', () => {
  it('maps Bevy gameplay snapshots into the renderer-facing simulation contract', async () => {
    const simulation = await createBevyGameSimulation({
      matchId: 'bevy-adapter',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 0, y: 0 },
        },
      ],
      enemies: [
        {
          id: 'zombie-1',
          kind: 'zombie',
          status: 'active',
          position: { x: 2, y: 0 },
        },
      ],
    })

    try {
      simulation.start()
      simulation.queueCommand({
        kind: 'player-input',
        playerId: 'online-1',
        inputSeq: 1,
        movement: { x: 1, y: 0 },
        aim: { x: 1, y: 0 },
        firing: true,
        switchWeapon: 'none',
      })

      const firstStep = simulation.stepTicks(1)
      const firstSnapshot = simulation.snapshot()
      const firstPlayer = firstSnapshot.players.find(player => player.id === 'online-1')
      const firstEnemy = firstSnapshot.enemies.find(enemy => enemy.id === 'zombie-1')

      expect(firstStep).toEqual(expect.objectContaining({
        tick: 1,
        ticksAdvanced: 1,
      }))
      expect(firstSnapshot).toEqual(expect.objectContaining({
        matchId: 'bevy-adapter',
        tick: 1,
        tickRate: 60,
        lifecycle: 'running',
      }))
      expect(firstSnapshot.inputSeqByPlayer['online-1']).toBe(1)
      expect(firstSnapshot.health.metrics.activeEnemyCount).toBe(1)
      expect(firstSnapshot.health.metrics.projectileCount).toBe(1)
      expect(firstPlayer?.position.x).toBeGreaterThan(0)
      expect(firstPlayer).toEqual(expect.objectContaining({
        movementIntent: { x: 1, y: 0 },
        aimDirection: { x: 1, y: 0 },
        firing: true,
        currentWeapon: 'pistol',
        weapons: expect.objectContaining({
          pistol: {
            available: true,
            ammo: null,
            cooldownTicksRemaining: 18,
          },
        }),
        lastInputSeq: 1,
        lastInputTick: 1,
      }))
      expect(firstEnemy?.position.x).toBeLessThan(2)

      const firstProjectile = firstSnapshot.projectiles[0]
      expect(firstProjectile).toEqual(expect.objectContaining({
        id: 'online-1-pistol-round-1-1',
        kind: 'pistol-round',
        ownerPlayerId: 'online-1',
        velocity: { x: 18, y: 0 },
        damage: 20,
        knockbackImpulse: 22,
        ageTicks: 1,
        lifetimeTicks: 45,
      }))

      const nextSnapshot = simulation.stepTicks(1) && simulation.snapshot()
      expect(nextSnapshot.players[0]!.position.x).toBeGreaterThan(firstSnapshot.players[0]!.position.x)
      expect(nextSnapshot.enemies[0]!.position.x).toBeLessThan(firstSnapshot.enemies[0]!.position.x)
      expect(nextSnapshot.projectiles[0]!.position.x).toBeGreaterThan(firstProjectile!.position.x)

      const frame = buildGameRenderFrame(nextSnapshot, {
        viewport: { width: 1280, height: 720 },
        localPlayerIds: ['online-1'],
        focusedPlayerId: 'online-1',
      })
      expect(frame.entities.some(entity => entity.kind === 'player')).toBe(true)
      expect(frame.entities.some(entity => entity.kind === 'enemy')).toBe(true)
      expect(frame.entities.some(entity => entity.kind === 'projectile')).toBe(true)
    } finally {
      simulation.dispose()
    }
  })

  it('reports Bevy health diagnostics without changing authoritative gameplay state', async () => {
    const simulation = await createBevyGameSimulation({
      matchId: 'bevy-health',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 0, y: 0 },
        },
      ],
      enemies: [
        {
          id: 'zombie-1',
          kind: 'zombie',
          status: 'active',
          position: { x: 8, y: 0 },
        },
      ],
      arenaObjects: [
        {
          id: 'crate-1',
          kind: 'crate',
          position: { x: -3, y: 0 },
          size: { x: 0.4, y: 0.3 },
          solid: true,
          bodyMode: 'dynamic',
        },
      ],
    })
    let nowSpy: ReturnType<typeof vi.spyOn> | null = null

    try {
      const beforeDiagnostics = simulation.snapshot()

      simulation.recordRenderFrame(20)
      simulation.recordPeerCount(2)
      simulation.recordOutboundSnapshot(4096)

      expect(simulation.snapshot()).toEqual(expect.objectContaining({
        tick: beforeDiagnostics.tick,
        players: beforeDiagnostics.players,
        enemies: beforeDiagnostics.enemies,
        projectiles: beforeDiagnostics.projectiles,
      }))

      simulation.start()
      simulation.queueCommand({
        kind: 'player-input',
        playerId: 'online-1',
        inputSeq: 1,
        movement: { x: 0, y: 0 },
        aim: { x: 1, y: 0 },
        firing: true,
        switchWeapon: 'none',
      })
      nowSpy = vi.spyOn(globalThis.performance, 'now')
      nowSpy
        .mockReturnValueOnce(100)
        .mockReturnValueOnce(107)
        .mockReturnValue(107)
      simulation.stepTicks(1)

      expect(simulation.snapshot().health.metrics).toEqual(expect.objectContaining({
        averageTickDurationMs: 7,
        worstTickDurationMs: 7,
        renderFrameRate: 50,
        peerCount: 2,
        outboundSnapshotRate: 1,
        lastOutboundSnapshotBytes: 4096,
        activeEnemyCount: 1,
        projectileCount: 1,
        dynamicBodyCount: 4,
      }))

      simulation.reset({
        matchId: 'bevy-health-reset',
        players: [
          {
            id: 'online-2',
            seat: 'online-2',
            position: { x: 0, y: 0 },
          },
        ],
      })

      expect(simulation.snapshot().health.metrics).toEqual(expect.objectContaining({
        averageTickDurationMs: 0,
        worstTickDurationMs: 0,
        renderFrameRate: null,
        peerCount: 0,
        outboundSnapshotRate: 0,
        lastOutboundSnapshotBytes: 0,
        activeEnemyCount: 0,
        projectileCount: 0,
        dynamicBodyCount: 1,
      }))
    } finally {
      nowSpy?.mockRestore()
      simulation.dispose()
    }
  })

  it('maps Bevy weapon state, switch input, and non-pistol projectiles', async () => {
    const simulation = await createBevyGameSimulation({
      matchId: 'bevy-weapons',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 0, y: 0 },
          currentWeapon: 'shotgun',
        },
      ],
    })

    try {
      simulation.start()
      simulation.queueCommand({
        kind: 'player-input',
        playerId: 'online-1',
        inputSeq: 1,
        movement: { x: 0, y: 0 },
        aim: { x: 1, y: 0 },
        firing: false,
        switchWeapon: 'previous',
      })
      simulation.stepTicks(1)
      expect(simulation.snapshot().players[0]).toEqual(expect.objectContaining({
        currentWeapon: 'pistol',
      }))

      simulation.queueCommand({
        kind: 'player-input',
        playerId: 'online-1',
        inputSeq: 2,
        movement: { x: 0, y: 0 },
        aim: { x: 1, y: 0 },
        firing: true,
        switchWeapon: 'next',
      })
      simulation.stepTicks(1)
      const snapshot = simulation.snapshot()
      const player = snapshot.players[0]!

      expect(player.currentWeapon).toBe('shotgun')
      expect(player.weapons.shotgun).toEqual({
        available: true,
        ammo: 5,
        cooldownTicksRemaining: 42,
      })
      expect(snapshot.projectiles).toHaveLength(5)
      expect(snapshot.projectiles.map(projectile => projectile.kind)).toEqual([
        'shotgun-pellet',
        'shotgun-pellet',
        'shotgun-pellet',
        'shotgun-pellet',
        'shotgun-pellet',
      ])
      expect(snapshot.weaponDefinitions.shotgun).toEqual(expect.objectContaining({
        cooldownTicks: 42,
        spreadAngles: [
          -Math.PI / 12,
          -Math.PI / 24,
          0,
          Math.PI / 24,
          Math.PI / 12,
        ],
      }))
      expect(snapshot.weaponDefinitions.grenade).toEqual(expect.objectContaining({
        cooldownTicks: 60,
        fuseTicks: 90,
        blastRadius: 3,
      }))
    } finally {
      simulation.dispose()
    }
  })

  it('maps Bevy wall and barrel buildable placement through the simulation adapter', async () => {
    const simulation = await createBevyGameSimulation({
      matchId: 'bevy-buildables',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 0, y: 0 },
          currentWeapon: 'wall',
        },
      ],
    })

    try {
      simulation.start()
      simulation.queueCommand({
        kind: 'player-input',
        playerId: 'online-1',
        inputSeq: 1,
        movement: { x: 0, y: 0 },
        aim: { x: 1, y: 0 },
        firing: true,
        switchWeapon: 'none',
      })
      simulation.stepTicks(1)
      const wallSnapshot = simulation.snapshot()
      const playerAfterWall = wallSnapshot.players[0]!
      const wall = wallSnapshot.arenaObjects.find(arenaObject => arenaObject.kind === 'wall')

      expect(wallSnapshot.projectiles).toEqual([])
      expect(playerAfterWall.currentWeapon).toBe('wall')
      expect(playerAfterWall.weapons.wall).toEqual({
        available: true,
        ammo: 5,
        cooldownTicksRemaining: 24,
      })
      expect(wall).toEqual(expect.objectContaining({
        id: 'online-1-wall-build-1-1',
        kind: 'wall',
        solid: true,
        status: 'intact',
      }))
      expect(wall?.position.x).toBeCloseTo(1.15)
      expect(wall?.position.y).toBeCloseTo(0)

      for (let tick = 0; tick < 24; tick += 1) {
        simulation.stepTicks(1)
      }
      simulation.queueCommand({
        kind: 'player-input',
        playerId: 'online-1',
        inputSeq: 2,
        movement: { x: 0, y: 0 },
        aim: { x: 0, y: 1 },
        firing: true,
        switchWeapon: 'barrel',
      })
      simulation.stepTicks(1)
      const barrelSnapshot = simulation.snapshot()
      const playerAfterBarrel = barrelSnapshot.players[0]!
      const barrel = barrelSnapshot.arenaObjects.find(arenaObject => arenaObject.kind === 'barrel')

      expect(playerAfterBarrel.currentWeapon).toBe('barrel')
      expect(playerAfterBarrel.weapons.barrel).toEqual({
        available: true,
        ammo: 1,
        cooldownTicksRemaining: 60,
      })
      expect(barrel).toEqual(expect.objectContaining({
        id: 'online-1-barrel-build-26-2',
        kind: 'barrel',
        solid: true,
        status: 'intact',
      }))
      expect(barrel?.position.x).toBeCloseTo(0)
      expect(barrel?.position.y).toBeCloseTo(1.15)
    } finally {
      simulation.dispose()
    }
  })

  it('returns Bevy grenade explosion events from step results', async () => {
    const simulation = await createBevyGameSimulation({
      matchId: 'bevy-grenade-events',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 0, y: 0 },
          currentWeapon: 'grenade',
        },
      ],
    })

    try {
      simulation.start()
      simulation.queueCommand({
        kind: 'player-input',
        playerId: 'online-1',
        inputSeq: 1,
        movement: { x: 0, y: 0 },
        aim: { x: 1, y: 0 },
        firing: true,
        switchWeapon: 'none',
      })

      const armedStep = simulation.stepTicks(1)
      const armedSnapshot = simulation.snapshot()
      expect(armedStep.events).toEqual([])
      expect(armedSnapshot.projectiles).toEqual([
        expect.objectContaining({
          kind: 'grenade',
          ageTicks: 1,
        }),
      ])

      const explodedStep = simulation.stepTicks(89)
      expect(simulation.snapshot().projectiles.map(projectile => projectile.id)).not.toContain(
        armedSnapshot.projectiles[0]!.id,
      )
      expect(explodedStep.events).toEqual([
        expect.objectContaining({
          kind: 'explosion',
          entityId: armedSnapshot.projectiles[0]!.id,
          radius: 3,
          damage: 80,
          knockbackImpulse: 120,
          affectedEntityIds: [],
        }),
      ])
      expect(simulation.drainEvents()).toEqual(expect.arrayContaining(explodedStep.events))
    } finally {
      simulation.dispose()
    }
  })

  it('maps Bevy grenade explosion damage to player snapshots and events', async () => {
    const simulation = await createBevyGameSimulation({
      matchId: 'bevy-grenade-player-damage',
      players: [
        {
          id: 'thrower',
          seat: 'thrower',
          position: { x: 0, y: 0 },
          currentWeapon: 'grenade',
        },
        {
          id: 'target',
          seat: 'target',
          position: { x: 13, y: 0 },
          health: 80,
          maxHealth: 100,
        },
      ],
    })

    try {
      simulation.start()
      simulation.queueCommand({
        kind: 'player-input',
        playerId: 'thrower',
        inputSeq: 1,
        movement: { x: 0, y: 0 },
        aim: { x: 1, y: 0 },
        firing: true,
        switchWeapon: 'none',
      })

      const explodedStep = simulation.stepTicks(90)
      const snapshot = simulation.snapshot()
      const target = snapshot.players.find(player => player.id === 'target')

      expect(target).toEqual(expect.objectContaining({
        status: 'down',
        health: 0,
        movementIntent: { x: 0, y: 0 },
        firing: false,
        knockbackVelocity: { x: 120, y: 0 },
        revive: expect.objectContaining({
          progressTicks: 0,
        }),
      }))
      expect(snapshot.players.find(player => player.id === 'thrower')).toEqual(expect.objectContaining({
        status: 'alive',
        health: 100,
      }))
      expect(explodedStep.events).toEqual(expect.arrayContaining([
        expect.objectContaining({
          kind: 'player-downed',
          playerId: 'target',
        }),
        expect.objectContaining({
          kind: 'explosion',
          affectedEntityIds: ['target'],
        }),
      ]))
    } finally {
      simulation.dispose()
    }
  })

  it('registers, maps, collects, and removes Bevy pickups', async () => {
    const simulation = await createBevyGameSimulation({
      matchId: 'bevy-pickups',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 0, y: 0 },
          health: 60,
          maxHealth: 100,
          currentWeapon: 'grenade',
        },
      ],
      pickups: [
        {
          id: 'health-1',
          kind: 'health',
          position: { x: 0.2, y: 0 },
          amount: 25,
        },
        {
          id: 'shotgun-1',
          kind: 'shotgun',
          position: { x: 0.3, y: 0 },
          amount: 6,
        },
        {
          id: 'ammo-1',
          kind: 'ammo',
          position: { x: 2, y: 0 },
          amount: 6,
        },
      ],
    })

    try {
      expect(simulation.snapshot().pickups).toEqual(expect.arrayContaining([
        expect.objectContaining({
          id: 'health-1',
          kind: 'health',
          amount: 25,
          available: true,
        }),
        expect.objectContaining({
          id: 'ammo-1',
        }),
      ]))

      simulation.start()
      const step = simulation.stepTicks(1)
      const snapshot = simulation.snapshot()
      const player = snapshot.players[0]!

      expect(snapshot.pickups.map(pickup => pickup.id)).toEqual(['ammo-1'])
      expect(player.health).toBe(85)
      expect(player.weapons.shotgun).toEqual(expect.objectContaining({
        available: true,
        ammo: 6,
      }))
      expect(step.events).toEqual(expect.arrayContaining([
        expect.objectContaining({
          kind: 'pickup-collected',
          entityId: 'health-1',
          playerId: 'online-1',
        }),
        expect.objectContaining({
          kind: 'pickup-collected',
          entityId: 'shotgun-1',
          playerId: 'online-1',
        }),
      ]))

      expect(simulation.registerPickup({
        id: 'grenades-1',
        kind: 'grenades',
        position: { x: 5, y: 0 },
        amount: 2,
      })).toEqual(expect.objectContaining({
        id: 'grenades-1',
        kind: 'grenades',
      }))
      simulation.removeEntity('pickup', 'grenades-1')
      expect(simulation.snapshot().pickups.map(pickup => pickup.id)).not.toContain('grenades-1')
    } finally {
      simulation.dispose()
    }
  })

  it('accumulates sub-frame elapsed time before advancing Bevy fixed ticks', async () => {
    const simulation = await createBevyGameSimulation({
      matchId: 'bevy-sub-frame-accumulator',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 0, y: 0 },
        },
      ],
    })

    try {
      simulation.start()
      simulation.queueCommand({
        kind: 'player-input',
        playerId: 'online-1',
        inputSeq: 1,
        movement: { x: 1, y: 0 },
        aim: { x: 1, y: 0 },
        firing: false,
        switchWeapon: 'none',
      })

      const halfDeltaMs = SIMULATION_FIXED_DELTA_MS / 2
      const firstStep = simulation.step(halfDeltaMs)
      const firstSnapshot = simulation.snapshot()

      expect(firstStep).toEqual(expect.objectContaining({
        tick: 0,
        ticksAdvanced: 0,
      }))
      expect(firstSnapshot.players[0]!.position).toEqual({ x: 0, y: 0 })
      expect(simulation.inspect().state.clock.accumulatorMs).toBeCloseTo(halfDeltaMs)

      const secondStep = simulation.step(halfDeltaMs)
      const secondSnapshot = simulation.snapshot()

      expect(secondStep).toEqual(expect.objectContaining({
        tick: 1,
        ticksAdvanced: 1,
      }))
      expect(secondSnapshot.players[0]!.position.x).toBeGreaterThan(0)
      expect(simulation.inspect().state.clock.accumulatorMs).toBe(0)
    } finally {
      simulation.dispose()
    }
  })

  it('preserves Bevy adapter accumulator carryover between elapsed frames', async () => {
    const simulation = await createBevyGameSimulation({
      matchId: 'bevy-accumulator-carryover',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 0, y: 0 },
        },
      ],
    })

    try {
      simulation.start()

      const firstCarryMs = 3
      const secondElapsedMs = SIMULATION_FIXED_DELTA_MS - firstCarryMs + 1

      expect(simulation.step(SIMULATION_FIXED_DELTA_MS + firstCarryMs)).toEqual(expect.objectContaining({
        tick: 1,
        ticksAdvanced: 1,
      }))
      expect(simulation.inspect().state.clock.accumulatorMs).toBeCloseTo(firstCarryMs)
      expect(simulation.step(secondElapsedMs)).toEqual(expect.objectContaining({
        tick: 2,
        ticksAdvanced: 1,
      }))
      expect(simulation.inspect().state.clock.accumulatorMs).toBeCloseTo(1)
    } finally {
      simulation.dispose()
    }
  })

  it('preserves last Bevy snapshot velocity across sub-frame zero-tick steps', async () => {
    const simulation = await createBevyGameSimulation({
      matchId: 'bevy-zero-tick-velocity',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 0, y: 0 },
        },
      ],
    })

    try {
      simulation.start()
      simulation.queueCommand({
        kind: 'player-input',
        playerId: 'online-1',
        inputSeq: 1,
        movement: { x: 1, y: 0 },
        aim: { x: 1, y: 0 },
        firing: false,
        switchWeapon: 'none',
      })

      const tickStep = simulation.step(SIMULATION_FIXED_DELTA_MS)
      const tickSnapshot = simulation.snapshot()

      expect(tickStep).toEqual(expect.objectContaining({
        tick: 1,
        ticksAdvanced: 1,
      }))
      expect(tickSnapshot.players[0]?.velocity.x).toBeGreaterThan(0)

      const subFrameStep = simulation.step(SIMULATION_FIXED_DELTA_MS / 2)
      const subFrameSnapshot = simulation.snapshot()

      expect(subFrameStep).toEqual(expect.objectContaining({
        tick: 1,
        ticksAdvanced: 0,
      }))
      expect(subFrameSnapshot.snapshotSeq).toBe(tickSnapshot.snapshotSeq)
      expect(subFrameSnapshot.players[0]?.position).toEqual(tickSnapshot.players[0]?.position)
      expect(subFrameSnapshot.players[0]?.velocity).toEqual(tickSnapshot.players[0]?.velocity)
      expect(simulation.inspect().state.clock.accumulatorMs).toBeCloseTo(SIMULATION_FIXED_DELTA_MS / 2)
    } finally {
      simulation.dispose()
    }
  })

  it('keeps manual Bevy fixed-tick stepping exact and independent from elapsed accumulation', async () => {
    const simulation = await createBevyGameSimulation({
      matchId: 'bevy-manual-tick-step',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 0, y: 0 },
        },
      ],
    })

    try {
      simulation.start()

      const halfDeltaMs = SIMULATION_FIXED_DELTA_MS / 2

      simulation.step(halfDeltaMs)
      expect(simulation.inspect().state.clock.accumulatorMs).toBeCloseTo(halfDeltaMs)
      expect(simulation.stepTicks(2)).toEqual(expect.objectContaining({
        tick: 2,
        ticksAdvanced: 2,
      }))
      expect(simulation.inspect().state.clock.accumulatorMs).toBeCloseTo(halfDeltaMs)
      expect(simulation.step(halfDeltaMs)).toEqual(expect.objectContaining({
        tick: 3,
        ticksAdvanced: 1,
      }))
      expect(simulation.inspect().state.clock.accumulatorMs).toBe(0)
    } finally {
      simulation.dispose()
    }
  })

  it('does not accrue elapsed-time ticks while the Bevy adapter is not running', async () => {
    const simulation = await createBevyGameSimulation({
      matchId: 'bevy-non-running-accumulator',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 0, y: 0 },
        },
      ],
    })

    try {
      expect(simulation.step(SIMULATION_FIXED_DELTA_MS)).toEqual(expect.objectContaining({
        tick: 0,
        ticksAdvanced: 0,
      }))
      expect(simulation.inspect().state.clock.accumulatorMs).toBe(0)

      simulation.start()
      simulation.pause()

      expect(simulation.step(SIMULATION_FIXED_DELTA_MS)).toEqual(expect.objectContaining({
        tick: 0,
        ticksAdvanced: 0,
      }))
      expect(simulation.inspect().state.clock.accumulatorMs).toBe(0)

      simulation.end()

      expect(simulation.step(SIMULATION_FIXED_DELTA_MS)).toEqual(expect.objectContaining({
        tick: 0,
        ticksAdvanced: 0,
      }))
      expect(simulation.inspect().state.clock.accumulatorMs).toBe(0)
    } finally {
      simulation.dispose()
    }
  })

  it('keeps Bevy-applied player input state and ignores stale input', async () => {
    const simulation = await createBevyGameSimulation({
      matchId: 'bevy-stale-input',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 0, y: 0 },
        },
      ],
    })

    try {
      simulation.start()
      simulation.queueCommand({
        kind: 'player-input',
        playerId: 'online-1',
        inputSeq: 2,
        movement: { x: 1, y: 0 },
        aim: { x: 0, y: 1 },
        firing: true,
        switchWeapon: 'none',
      })
      simulation.queueCommand({
        kind: 'player-input',
        playerId: 'online-1',
        inputSeq: 1,
        movement: { x: -1, y: 0 },
        aim: { x: -1, y: 0 },
        firing: false,
        switchWeapon: 'none',
      })
      simulation.stepTicks(1)

      const player = simulation.snapshot().players[0]

      expect(player).toEqual(expect.objectContaining({
        movementIntent: { x: 1, y: 0 },
        aimDirection: { x: 0, y: 1 },
        firing: true,
        lastInputSeq: 2,
        lastInputTick: 1,
      }))
      expect(player!.position.x).toBeGreaterThan(0)
      expect(simulation.snapshot().inputSeqByPlayer['online-1']).toBe(2)
    } finally {
      simulation.dispose()
    }
  })

  it('supports Bevy player and enemy removal plus restart-to-lobby reset', async () => {
    const simulation = await createBevyGameSimulation({
      matchId: 'bevy-reset',
      players: [
        {
          id: 'player1',
          seat: 'player1',
          position: { x: 0, y: 0 },
        },
      ],
      enemies: [
        {
          id: 'zombie-1',
          kind: 'zombie',
          status: 'active',
          position: { x: 2, y: 0 },
        },
      ],
    })

    try {
      simulation.removeEntity('player', 'player1')
      simulation.removeEntity('enemy', 'zombie-1')

      expect(simulation.snapshot().players).toEqual([])
      expect(simulation.snapshot().enemies).toEqual([])

      simulation.reset({
        matchId: 'bevy-reset-next',
        players: [
          {
            id: 'player2',
            seat: 'player2',
            position: { x: 1, y: 0 },
          },
        ],
      })

      const snapshot = simulation.snapshot()

      expect(snapshot).toEqual(expect.objectContaining({
        matchId: 'bevy-reset-next',
        lifecycle: 'lobby',
        tick: 0,
      }))
      expect(snapshot.players.map(player => player.id)).toEqual(['player2'])
      expect(snapshot.enemies).toEqual([])
      expect(snapshot.projectiles).toEqual([])
      expect(snapshot.inputSeqByPlayer).toEqual({})
    } finally {
      simulation.dispose()
    }
  })

  it('supports arena object registration, removal, inspection, and reset', async () => {
    const simulation = await createBevyGameSimulation({
      matchId: 'bevy-arena',
      arenaObjects: [
        {
          id: 'wall-east',
          kind: 'wall',
          position: { x: 4, y: 0 },
          size: { x: 1, y: 8 },
          solid: true,
        },
        {
          id: 'barrel-1',
          kind: 'barrel',
          position: { x: 1, y: 1 },
          size: { x: 0.4, y: 0.3 },
          solid: true,
          bodyMode: 'dynamic',
          damage: 4,
          health: 12,
          maxHealth: 12,
        },
      ],
    })

    try {
      expect(simulation.snapshot().arenaObjects).toEqual(expect.arrayContaining([
        expect.objectContaining({
          id: 'wall-east',
          kind: 'wall',
          status: 'intact',
          position: { x: 4, y: 0 },
          size: { x: 1, y: 8 },
          velocity: { x: 0, y: 0 },
          knockbackVelocity: { x: 0, y: 0 },
          solid: true,
          bodyMode: 'fixed',
          gameplayRelevant: true,
          damage: 15,
          health: 100,
          maxHealth: 100,
        }),
        expect.objectContaining({
          id: 'barrel-1',
          bodyMode: 'dynamic',
          damage: 4,
          health: 12,
          maxHealth: 12,
        }),
      ]))
      expect(simulation.snapshot().health.metrics.dynamicBodyCount).toBe(1)
      expect(simulation.inspect().state.entities.arenaObjects['wall-east']).toEqual(expect.objectContaining({
        id: 'wall-east',
      }))

      expect(simulation.registerArenaObject({
        id: 'crate-1',
        kind: 'crate',
        position: { x: -2, y: 0 },
        size: { x: 1, y: 1 },
        solid: true,
      })).toEqual(expect.objectContaining({
        id: 'crate-1',
        damage: 15,
        health: 100,
        maxHealth: 100,
      }))
      expect(simulation.snapshot().arenaObjects.map(arenaObject => arenaObject.id).sort()).toEqual([
        'barrel-1',
        'crate-1',
        'wall-east',
      ])

      simulation.removeEntity('arena-object', 'wall-east')

      expect(simulation.snapshot().arenaObjects.map(arenaObject => arenaObject.id).sort()).toEqual([
        'barrel-1',
        'crate-1',
      ])
      expect(simulation.inspect().state.entities.arenaObjects['wall-east']).toBeUndefined()

      simulation.reset({
        matchId: 'bevy-arena-reset',
        arenaObjects: [
          {
            id: 'entrance-north',
            kind: 'entrance',
            position: { x: 0, y: -4 },
            size: { x: 2, y: 0.8 },
            solid: false,
          },
        ],
      })

      expect(simulation.snapshot()).toEqual(expect.objectContaining({
        matchId: 'bevy-arena-reset',
        lifecycle: 'lobby',
        tick: 0,
      }))
      expect(simulation.snapshot().arenaObjects).toEqual([
        expect.objectContaining({
          id: 'entrance-north',
          kind: 'entrance',
          solid: false,
          bodyMode: 'fixed',
        }),
      ])
      expect(simulation.snapshot().health.metrics.dynamicBodyCount).toBe(0)
    } finally {
      simulation.dispose()
    }
  })

  it('uses Bevy-owned solid arena objects for actor and projectile collision', async () => {
    const simulation = await createBevyGameSimulation({
      matchId: 'bevy-arena-collision',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 0, y: 0 },
        },
      ],
      enemies: [
        {
          id: 'zombie-1',
          kind: 'zombie',
          status: 'active',
          position: { x: 1, y: 0 },
        },
      ],
      arenaObjects: [
        {
          id: 'wall-east',
          kind: 'wall',
          position: { x: 0.7, y: 0 },
          size: { x: 0.2, y: 2 },
          solid: true,
        },
      ],
    })

    try {
      simulation.start()
      simulation.queueCommand({
        kind: 'player-input',
        playerId: 'online-1',
        inputSeq: 1,
        movement: { x: 1, y: 0 },
        aim: { x: 1, y: 0 },
        firing: true,
        switchWeapon: 'none',
      })
      simulation.stepTicks(10)

      const snapshot = simulation.snapshot()

      expect(snapshot.players[0]!.position.x).toBeLessThanOrEqual(0.29)
      expect(snapshot.enemies[0]!.position.x).toBeGreaterThanOrEqual(1)
      expect(snapshot.projectiles).toEqual([])
    } finally {
      simulation.dispose()
    }
  })

  it('maps Bevy-owned entrance wave spawning into simulation snapshots', async () => {
    const simulation = await createBevyGameSimulation({
      matchId: 'bevy-wave-spawn',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 0, y: 0 },
        },
      ],
      arenaObjects: [
        {
          id: 'entrance-east',
          kind: 'entrance',
          position: { x: 6, y: 0 },
          size: { x: 0.8, y: 2 },
          solid: false,
        },
      ],
    })

    try {
      simulation.start()
      const firstStep = simulation.stepTicks(1)

      const spawningSnapshot = simulation.snapshot()
      const spawningEnemy = spawningSnapshot.enemies[0]

      expect(spawningSnapshot.match.waveState).toEqual(expect.objectContaining({
        wave: 1,
        phase: 'spawning',
        budget: 6,
        spawned: 1,
        activeEnemyCap: 8,
        spawnEveryTicks: 50,
        entranceIndex: 0,
        entrances: [{ x: 6, y: 0 }],
      }))
      expect(spawningSnapshot.health.metrics.activeEnemyCount).toBe(0)
      expect(spawningEnemy).toEqual(expect.objectContaining({
        id: 'wave-1-zombie-1',
        kind: 'zombie',
        status: 'spawning',
        waveNumber: 1,
        spawnStartedTick: 1,
        spawnActivationTick: 31,
        position: { x: 6, y: 0 },
      }))
      expect(firstStep.events).toEqual([
        expect.objectContaining({
          kind: 'wave-started',
          entityId: 'wave-1',
        }),
      ])

      simulation.stepTicks(30)

      const activeSnapshot = simulation.snapshot()

      expect(activeSnapshot.enemies[0]).toEqual(expect.objectContaining({
        id: 'wave-1-zombie-1',
        status: 'active',
      }))
      expect(activeSnapshot.health.metrics.activeEnemyCount).toBe(1)
      expect(activeSnapshot.enemies[0]!.position.x).toBeLessThan(6)
    } finally {
      simulation.dispose()
    }
  })

  it('maps Bevy-owned breakable destruction and crate drops', async () => {
    const simulation = await createBevyGameSimulation({
      matchId: 'bevy-breakables',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 0, y: 0 },
        },
      ],
      arenaObjects: [
        {
          id: 'crate-1',
          kind: 'crate',
          position: { x: 0.8, y: 0 },
          size: { x: 1, y: 1 },
          solid: true,
          health: 20,
          maxHealth: 20,
        },
      ],
    })

    try {
      simulation.start()
      simulation.queueCommand({
        kind: 'player-input',
        playerId: 'online-1',
        inputSeq: 1,
        movement: { x: 0, y: 0 },
        aim: { x: 1, y: 0 },
        firing: true,
        switchWeapon: 'none',
      })
      const step = simulation.stepTicks(1)
      const snapshot = simulation.snapshot()

      expect(snapshot.projectiles).toEqual([])
      expect(snapshot.arenaObjects.find(arenaObject => arenaObject.id === 'crate-1')).toEqual(expect.objectContaining({
        status: 'destroyed',
        health: 0,
        solid: false,
      }))
      expect(snapshot.pickups).toContainEqual(expect.objectContaining({
        id: 'crate-1-loot',
        available: true,
      }))
      expect(snapshot.arenaObjects.map(arenaObject => arenaObject.id)).toEqual(['crate-1'])
      expect(step.events).toEqual(expect.arrayContaining([
        expect.objectContaining({
          kind: 'breakable-destroyed',
          entityId: 'crate-1',
          spawnedEntityIds: [],
        }),
      ]))
    } finally {
      simulation.dispose()
    }
  })

  it('maps Bevy reward drops from enemy defeats and wave clears', async () => {
    const simulation = await createBevyGameSimulation({
      matchId: 'bevy-rewards',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 0, y: 0 },
          health: 1000,
          maxHealth: 1000,
        },
      ],
      arenaObjects: [
        {
          id: 'entrance-east',
          kind: 'entrance',
          position: { x: 12, y: 0 },
          size: { x: 0.8, y: 2 },
          solid: false,
        },
        {
          id: 'spawn-center',
          kind: 'spawn',
          position: { x: 1.5, y: 0 },
          size: { x: 3.2, y: 3 },
          solid: false,
        },
      ],
    })

    try {
      simulation.start()
      simulation.queueCommand({
        kind: 'player-input',
        playerId: 'online-1',
        inputSeq: 1,
        movement: { x: 0, y: 0 },
        aim: { x: 1, y: 0 },
        firing: true,
        switchWeapon: 'none',
      })

      let waveClearStep = simulation.stepTicks(0)
      for (let tick = 0; tick < 700; tick += 1) {
        waveClearStep = simulation.stepTicks(1)
        if (waveClearStep.events.some(event => event.kind === 'wave-cleared')) {
          break
        }
      }

      const rewardSnapshot = simulation.snapshot()
      const inspectedRewards = simulation.inspect().state.entities.pickups

      expect(rewardSnapshot.match.waveState.phase).toBe('intermission')
      expect(rewardSnapshot.match.enemyDefeatCount).toBe(6)
      expect(rewardSnapshot.pickups).toEqual(expect.arrayContaining([
        expect.objectContaining({
          id: 'wave-1-zombie-5-drop',
          kind: 'ammo',
          amount: 12,
          available: true,
        }),
        expect.objectContaining({
          id: 'wave-1-intermission-pickup',
          kind: 'shotgun',
          amount: 6,
          available: true,
          position: { x: 1.5, y: 0 },
        }),
      ]))
      expect(inspectedRewards['wave-1-intermission-pickup']).toEqual(expect.objectContaining({
        kind: 'shotgun',
        amount: 6,
        available: true,
      }))
      expect(waveClearStep.events).toEqual(expect.arrayContaining([
        expect.objectContaining({
          kind: 'wave-cleared',
          entityId: 'wave-1',
        }),
      ]))

      simulation.queueCommand({
        kind: 'player-input',
        playerId: 'online-1',
        inputSeq: 2,
        movement: { x: 1, y: 0 },
        aim: { x: 1, y: 0 },
        firing: false,
        switchWeapon: 'none',
      })

      let collectionStep = simulation.stepTicks(0)
      for (let tick = 0; tick < 24; tick += 1) {
        collectionStep = simulation.stepTicks(1)
        if (!simulation.snapshot().pickups.some(pickup => pickup.id === 'wave-1-intermission-pickup')) {
          break
        }
      }

      expect(simulation.snapshot().pickups.map(pickup => pickup.id)).not.toContain('wave-1-intermission-pickup')
      expect(collectionStep.events).toEqual(expect.arrayContaining([
        expect.objectContaining({
          kind: 'pickup-collected',
          entityId: 'wave-1-intermission-pickup',
          playerId: 'online-1',
        }),
      ]))
    } finally {
      simulation.dispose()
    }
  })

  it('maps canonical Bevy enemy defaults for later enemy kinds', async () => {
    const simulation = await createBevyGameSimulation({
      matchId: 'bevy-later-enemies',
      enemies: [
        {
          id: 'brute-1',
          kind: 'brute',
          status: 'active',
          position: { x: 2, y: 0 },
        },
        {
          id: 'runner-1',
          kind: 'runner',
          status: 'active',
          position: { x: -2, y: 0 },
        },
      ],
    })

    try {
      const snapshot = simulation.snapshot()

      expect(snapshot.enemies.find(enemy => enemy.id === 'brute-1')).toEqual(expect.objectContaining({
        kind: 'brute',
        health: 140,
        maxHealth: 140,
        movementSpeed: 1.15,
        contactDamage: 22,
        contactRadius: 0.9,
        attackCooldownTicks: 48,
        contactKnockbackImpulse: 5,
        scoreValue: 75,
      }))
      expect(snapshot.enemies.find(enemy => enemy.id === 'runner-1')).toEqual(expect.objectContaining({
        kind: 'runner',
        health: 45,
        maxHealth: 45,
        movementSpeed: 2.35,
        contactDamage: 8,
        contactRadius: 0.74,
        attackCooldownTicks: 30,
        contactKnockbackImpulse: 2.4,
        scoreValue: 35,
      }))
    } finally {
      simulation.dispose()
    }
  })

  it('maps Bevy-owned projectile hits and enemy defeat state', async () => {
    const simulation = await createBevyGameSimulation({
      matchId: 'bevy-projectile-hit',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 0, y: 0 },
        },
      ],
      enemies: [
        {
          id: 'zombie-1',
          kind: 'zombie',
          status: 'active',
          position: { x: 1.3, y: 0 },
          health: 20,
          maxHealth: 20,
        },
      ],
    })

    try {
      simulation.start()
      simulation.queueCommand({
        kind: 'player-input',
        playerId: 'online-1',
        inputSeq: 1,
        movement: { x: 0, y: 0 },
        aim: { x: 1, y: 0 },
        firing: true,
        switchWeapon: 'none',
      })
      const step = simulation.stepTicks(1)

      const snapshot = simulation.snapshot()

      expect(snapshot.projectiles).toEqual([])
      expect(snapshot.enemies[0]).toEqual(expect.objectContaining({
        id: 'zombie-1',
        status: 'defeated',
        health: 0,
        maxHealth: 20,
        knockbackVelocity: { x: 22, y: 0 },
        scoreValue: 25,
        targetPlayerId: null,
      }))
      expect(snapshot.match).toEqual(expect.objectContaining({
        score: 25,
        enemyDefeatCount: 1,
      }))
      expect(step.events).toEqual([
        expect.objectContaining({
          kind: 'enemy-defeated',
          entityId: 'zombie-1',
        }),
      ])
      expect(snapshot.health.metrics.activeEnemyCount).toBe(0)
    } finally {
      simulation.dispose()
    }
  })

  it('maps Bevy-owned enemy contact damage and player downing', async () => {
    const simulation = await createBevyGameSimulation({
      matchId: 'bevy-contact-attack',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 0, y: 0 },
          health: 10,
          maxHealth: 100,
        },
        {
          id: 'teammate',
          seat: 'teammate',
          position: { x: 4, y: 0 },
        },
      ],
      enemies: [
        {
          id: 'zombie-1',
          kind: 'zombie',
          status: 'active',
          position: { x: 0.5, y: 0 },
        },
      ],
    })

    try {
      simulation.start()
      simulation.queueCommand({
        kind: 'player-input',
        playerId: 'online-1',
        inputSeq: 1,
        movement: { x: 1, y: 0 },
        aim: { x: 1, y: 0 },
        firing: true,
        switchWeapon: 'none',
      })
      simulation.stepTicks(1)

      const downedSnapshot = simulation.snapshot()
      const downedPlayer = downedSnapshot.players[0]!
      const attackingEnemy = downedSnapshot.enemies[0]!

      expect(downedPlayer).toEqual(expect.objectContaining({
        id: 'online-1',
        status: 'down',
        health: 0,
        maxHealth: 100,
        movementIntent: { x: 0, y: 0 },
        firing: false,
        knockbackVelocity: { x: -3, y: 0 },
        lastInputSeq: 1,
      }))
      expect(attackingEnemy).toEqual(expect.objectContaining({
        id: 'zombie-1',
        targetPlayerId: 'online-1',
        attackCooldownTicksRemaining: 36,
      }))
      expect(downedSnapshot.lifecycle).toBe('running')

      simulation.queueCommand({
        kind: 'player-input',
        playerId: 'online-1',
        inputSeq: 2,
        movement: { x: 1, y: 0 },
        aim: { x: 1, y: 0 },
        firing: true,
        switchWeapon: 'none',
      })
      simulation.stepTicks(1)

      const ignoredInputSnapshot = simulation.snapshot()

      expect(ignoredInputSnapshot.players[0]).toEqual(expect.objectContaining({
        status: 'down',
        movementIntent: { x: 0, y: 0 },
        firing: false,
        lastInputSeq: 2,
      }))
      expect(ignoredInputSnapshot.players[0]!.position).toEqual(downedPlayer.position)
      expect(ignoredInputSnapshot.enemies[0]).toEqual(expect.objectContaining({
        targetPlayerId: 'teammate',
      }))
    } finally {
      simulation.dispose()
    }
  })

  it('maps Bevy revive progress, completion events, and no-revive failure results', async () => {
    const reviveSimulation = await createBevyGameSimulation({
      matchId: 'bevy-revive',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 0, y: 0 },
          health: 0,
          maxHealth: 100,
        },
        {
          id: 'teammate',
          seat: 'teammate',
          position: { x: 1, y: 0 },
        },
      ],
    })

    try {
      reviveSimulation.start()
      reviveSimulation.stepTicks(1)

      const progress = reviveSimulation.snapshot().players.find(player => player.id === 'online-1')?.revive

      expect(progress).toEqual({
        reviverPlayerId: 'teammate',
        progressTicks: 1,
        requiredTicks: 180,
        radius: 1.25,
        combatBlockRadius: 2.25,
        blockedByEnemyId: null,
      })

      const revivedStep = reviveSimulation.stepTicks(179)
      const revivedPlayer = reviveSimulation.snapshot().players.find(player => player.id === 'online-1')

      expect(revivedPlayer).toEqual(expect.objectContaining({
        status: 'alive',
        health: 35,
        revive: null,
        movementIntent: { x: 0, y: 0 },
        firing: false,
        knockbackVelocity: { x: 0, y: 0 },
      }))
      expect(revivedStep.events).toEqual(expect.arrayContaining([
        expect.objectContaining({
          kind: 'player-revived',
          playerId: 'online-1',
          reviverPlayerId: 'teammate',
        }),
      ]))
    } finally {
      reviveSimulation.dispose()
    }

    const failureSimulation = await createBevyGameSimulation({
      matchId: 'bevy-failure',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 0, y: 0 },
          health: 0,
          maxHealth: 100,
        },
      ],
    })

    try {
      failureSimulation.start()
      const failedStep = failureSimulation.stepTicks(1)
      const failedSnapshot = failureSimulation.snapshot()

      expect(failedSnapshot.lifecycle).toBe('ended')
      expect(failedSnapshot.match).toEqual(expect.objectContaining({
        lifecycle: 'ended',
        endedAtTick: 1,
        result: {
          score: 0,
          waveReached: 0,
          survivalTicks: 1,
          enemiesDefeated: 0,
        },
      }))
      expect(failedStep.events).toEqual(expect.arrayContaining([
        expect.objectContaining({
          kind: 'match-ended',
        }),
      ]))
    } finally {
      failureSimulation.dispose()
    }
  })

  it('keeps unsupported full-game operations explicit while the migration is partial', async () => {
    const simulation = await createBevyGameSimulation()

    try {
      expect(() => simulation.registerProjectile({
        id: 'projectile-1',
        kind: 'pistol-round',
        ownerPlayerId: 'player1',
        position: { x: 0, y: 0 },
        velocity: { x: 1, y: 0 },
        damage: 20,
        knockbackImpulse: 2,
        blastRadius: null,
        lifetimeTicks: 30,
      })).toThrow('Manual projectile registration is not supported')
      expect(() => simulation.removeEntity('projectile', 'projectile-1')).toThrow('Removing projectile entities is not supported')
    } finally {
      simulation.dispose()
    }
  })
})
