import { describe, expect, it } from 'vitest'

import {
  createGameSimulation,
  type GameSimulationConfig,
} from '../app/game/simulation'

const enemyConfig = {
  matchId: 'enemy-test',
  players: [
    {
      id: 'player1',
      seat: 'player1',
      position: { x: 0, y: 0 },
      health: 40,
      movementSpeed: 5,
    },
  ],
} satisfies GameSimulationConfig

describe('game simulation enemies', () => {
  it('targets the nearest reachable alive player and pursues through simulation state', async () => {
    const simulation = await createGameSimulation({
      matchId: 'enemy-targeting',
      players: [
        {
          id: 'player1',
          seat: 'player1',
          position: { x: 0, y: 0 },
        },
        {
          id: 'player2',
          seat: 'player2',
          position: { x: 6, y: 4 },
        },
      ],
      enemies: [
        {
          id: 'zombie-1',
          kind: 'zombie',
          position: { x: 6, y: 0 },
        },
      ],
      arenaObjects: [
        {
          id: 'wall-between',
          kind: 'wall',
          position: { x: 3, y: 0 },
          size: { x: 0.8, y: 4 },
          solid: true,
        },
      ],
    })

    simulation.start()
    simulation.stepTicks(1)

    const zombie = simulation.snapshot().enemies.find(enemy => enemy.id === 'zombie-1')

    expect(zombie).toEqual(expect.objectContaining({
      targetPlayerId: 'player2',
    }))
    expect(zombie?.velocity.y).toBeGreaterThan(0)
    expect(zombie?.position.y).toBeGreaterThan(0)
  })

  it('deals contact damage on cooldown and applies contact knockback to alive players', async () => {
    const simulation = await createGameSimulation({
      ...enemyConfig,
      enemies: [
        {
          id: 'brute-1',
          kind: 'brute',
          position: { x: 0.72, y: 0 },
        },
      ],
    })

    simulation.start()
    simulation.stepTicks(1)

    const afterHit = simulation.snapshot()
    const damagedPlayer = afterHit.players[0]
    const brute = afterHit.enemies.find(enemy => enemy.id === 'brute-1')

    expect(damagedPlayer?.health).toBe(18)
    expect(damagedPlayer?.knockbackVelocity.x).toBeLessThan(0)
    expect(brute?.attackCooldownTicksRemaining).toBe(48)

    simulation.stepTicks(1)

    expect(simulation.snapshot().players[0]?.health).toBe(18)
  })

  it('takes weapon and explosion damage with authoritative knockback state', async () => {
    const simulation = await createGameSimulation({
      ...enemyConfig,
      players: [
        {
          ...enemyConfig.players[0],
          currentWeapon: 'shotgun',
          weapons: {
            shotgun: {
              available: true,
              ammo: 4,
            },
          },
        },
      ],
      enemies: [
        {
          id: 'zombie-1',
          kind: 'zombie',
          position: { x: 2, y: 0 },
          health: 100,
          maxHealth: 100,
        },
        {
          id: 'zombie-2',
          kind: 'zombie',
          position: { x: 4, y: 0 },
          health: 100,
          maxHealth: 100,
        },
      ],
    })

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
    simulation.stepTicks(6)
    simulation.detonateExplosion({
      entityId: 'test-blast',
      position: { x: 4, y: 0 },
      radius: 2,
      damage: 30,
      knockbackImpulse: 40,
    })

    const snapshot = simulation.snapshot()
    const shotEnemy = snapshot.enemies.find(enemy => enemy.id === 'zombie-1')
    const blastedEnemy = snapshot.enemies.find(enemy => enemy.id === 'zombie-2')

    expect(shotEnemy?.health).toBeLessThan(100)
    expect(shotEnemy?.knockbackVelocity.x).toBeGreaterThan(0)
    expect(blastedEnemy?.health).toBeLessThan(100)
    expect(Math.abs(blastedEnemy?.knockbackVelocity.x ?? 0)).toBeGreaterThan(0)
  })

  it('respects intact breakables as obstacles and pursues after they are destroyed', async () => {
    const simulation = await createGameSimulation({
      ...enemyConfig,
      enemies: [
        {
          id: 'zombie-1',
          kind: 'zombie',
          position: { x: 5.2, y: 0 },
        },
      ],
      arenaObjects: [
        {
          id: 'barrel-1',
          kind: 'barrel',
          position: { x: 2, y: 0 },
          size: { x: 1, y: 1 },
          solid: true,
          health: 10,
          maxHealth: 10,
        },
      ],
      projectiles: [
        {
          id: 'crate-breaker',
          kind: 'pistol-round',
          ownerPlayerId: 'player1',
          position: { x: 0, y: 0 },
          velocity: { x: 60, y: 0 },
          damage: 12,
          knockbackImpulse: 0,
          lifetimeTicks: 20,
        },
      ],
    })

    simulation.start()
    simulation.stepTicks(1)

    expect(simulation.snapshot().enemies.find(enemy => enemy.id === 'zombie-1')).toEqual(
      expect.objectContaining({
        targetPlayerId: null,
        velocity: { x: 0, y: 0 },
      }),
    )

    simulation.stepTicks(3)

    const snapshot = simulation.snapshot()
    const zombie = snapshot.enemies.find(enemy => enemy.id === 'zombie-1')

    expect(snapshot.arenaObjects.find(object => object.id === 'barrel-1')?.status).toBe('destroyed')
    expect(zombie?.targetPlayerId).toBe('player1')
    expect(zombie?.velocity.x).toBeLessThan(0)
  })
})
