import { describe, expect, it } from 'vitest'

import { createBevyGameSimulation } from '../app/game/bevy-core'
import { buildGameRenderFrame } from '../app/game/rendering'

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
        lastInputSeq: 1,
        lastInputTick: 1,
      }))
      expect(firstEnemy?.position.x).toBeLessThan(2)

      const firstProjectile = firstSnapshot.projectiles[0]
      expect(firstProjectile).toEqual(expect.objectContaining({
        kind: 'pistol-round',
        ownerPlayerId: 'online-1',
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

  it('keeps unsupported full-game operations explicit while the migration is partial', async () => {
    const simulation = await createBevyGameSimulation()

    try {
      expect(() => simulation.registerPickup({
        id: 'health-1',
        kind: 'health',
        position: { x: 0, y: 0 },
        amount: 25,
      })).toThrow('Pickups are not supported')
    } finally {
      simulation.dispose()
    }
  })
})
