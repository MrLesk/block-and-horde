import { describe, expect, it } from 'vitest'

import {
  FIRST_PLAYABLE_PERFORMANCE_BUDGETS,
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
  it('uses slower canonical enemy movement speeds for readable early pressure', async () => {
    const simulation = await createGameSimulation({
      ...enemyConfig,
      enemies: [
        {
          id: 'zombie-slow',
          kind: 'zombie',
          position: { x: 6, y: 0 },
        },
        {
          id: 'brute-slow',
          kind: 'brute',
          position: { x: -6, y: 0 },
        },
        {
          id: 'runner-fast',
          kind: 'runner',
          position: { x: 0, y: 6 },
        },
      ],
    })

    simulation.start()
    simulation.stepTicks(1)

    const snapshot = simulation.snapshot()
    const zombie = snapshot.enemies.find(enemy => enemy.id === 'zombie-slow')
    const brute = snapshot.enemies.find(enemy => enemy.id === 'brute-slow')
    const runner = snapshot.enemies.find(enemy => enemy.id === 'runner-fast')

    expect(zombie?.movementSpeed).toBe(1.45)
    expect(Math.hypot(zombie?.velocity.x ?? 0, zombie?.velocity.y ?? 0)).toBeCloseTo(1.45)
    expect(brute?.movementSpeed).toBe(1.15)
    expect(runner?.movementSpeed).toBe(2.35)
    expect(runner?.contactDamage).toBe(8)
    expect(runner?.scoreValue).toBe(35)
  })

  it('separates nearby active enemies while preserving target pursuit', async () => {
    const simulation = await createGameSimulation({
      ...enemyConfig,
      players: [
        {
          ...enemyConfig.players[0],
          health: 100,
        },
      ],
      enemies: [
        {
          id: 'zombie-top',
          kind: 'zombie',
          position: { x: 6, y: 0.1 },
        },
        {
          id: 'zombie-bottom',
          kind: 'zombie',
          position: { x: 6, y: -0.1 },
        },
      ],
    })

    simulation.start()
    simulation.stepTicks(1)

    const enemies = simulation.snapshot().enemies
    const top = enemies.find(enemy => enemy.id === 'zombie-top')
    const bottom = enemies.find(enemy => enemy.id === 'zombie-bottom')

    expect(top?.targetPlayerId).toBe('player1')
    expect(bottom?.targetPlayerId).toBe('player1')
    expect(top?.velocity.x).toBeLessThan(0)
    expect(bottom?.velocity.x).toBeLessThan(0)
    expect(top?.velocity.y).toBeGreaterThan(0)
    expect(bottom?.velocity.y).toBeLessThan(0)
    expect((top?.position.y ?? 0) - (bottom?.position.y ?? 0)).toBeGreaterThan(0.2)
  })

  it('targets the nearest alive player even when a solid object blocks the direct line', async () => {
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
          position: { x: 6, y: 8 },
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
      targetPlayerId: 'player1',
    }))
    expect(zombie?.velocity.x).toBeLessThan(0)
  })

  it('keeps pursuing when a crate stands between the enemy and target', async () => {
    const simulation = await createGameSimulation({
      ...enemyConfig,
      players: [
        {
          ...enemyConfig.players[0],
          position: { x: 0, y: 0 },
          health: 100,
        },
      ],
      enemies: [
        {
          id: 'zombie-1',
          kind: 'zombie',
          position: { x: 3, y: 0 },
        },
      ],
      arenaObjects: [
        {
          id: 'crate-between',
          kind: 'crate',
          position: { x: 2, y: 0 },
          size: { x: 1, y: 1 },
          solid: true,
        },
      ],
    })

    simulation.start()
    simulation.stepTicks(1)

    const zombie = simulation.snapshot().enemies.find(enemy => enemy.id === 'zombie-1')

    expect(zombie?.targetPlayerId).toBe('player1')
    expect(Math.hypot(zombie?.velocity.x ?? 0, zombie?.velocity.y ?? 0)).toBeGreaterThan(0)
    expect(zombie?.position.x).toBeLessThan(3)
  })

  it('slides around nearby solid objects when projected pursuit would clip them', async () => {
    const simulation = await createGameSimulation({
      ...enemyConfig,
      players: [
        {
          ...enemyConfig.players[0],
          position: { x: 0, y: 0 },
          health: 100,
        },
      ],
      enemies: [
        {
          id: 'zombie-1',
          kind: 'zombie',
          position: { x: 3, y: 1.2 },
        },
      ],
      arenaObjects: [
        {
          id: 'wall-1',
          kind: 'wall',
          position: { x: 2, y: 0 },
          size: { x: 1, y: 1 },
          solid: true,
        },
      ],
    })

    simulation.start()
    simulation.stepTicks(1)

    const zombie = simulation.snapshot().enemies.find(enemy => enemy.id === 'zombie-1')

    expect(zombie?.targetPlayerId).toBe('player1')
    expect(zombie?.velocity.x).toBeLessThan(0)
    expect(zombie?.velocity.y).toBeGreaterThan(0)
    expect(zombie?.position.y).toBeGreaterThan(1.2)
  })

  it('moves a full active horde without exceeding enemy or dynamic body budgets', async () => {
    const simulation = await createGameSimulation({
      ...enemyConfig,
      players: [
        {
          ...enemyConfig.players[0],
          health: 100,
        },
      ],
      enemies: Array.from(
        { length: FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxActiveEnemies },
        (_, index) => ({
          id: `zombie-${index.toString().padStart(2, '0')}`,
          kind: 'zombie' as const,
          position: {
            x: 8 + Math.floor(index / 6) * 0.35,
            y: (index % 6 - 2.5) * 0.35,
          },
        }),
      ),
    })

    simulation.start()
    simulation.stepTicks(12)

    const snapshot = simulation.snapshot()

    expect(snapshot.enemies).toHaveLength(FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxActiveEnemies)
    expect(snapshot.enemies.every(enemy => enemy.targetPlayerId === 'player1')).toBe(true)
    expect(snapshot.health.metrics.activeEnemyCount).toBe(FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxActiveEnemies)
    expect(snapshot.health.metrics.dynamicBodyCount).toBe(FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxActiveEnemies + 1)
    expect(snapshot.health.metrics.projectileCount).toBe(0)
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
          position: { x: 2, y: 0.4526 },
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

  it('kills basic zombies caught in barrel explosions without one-shotting stronger variants by special case', async () => {
    const simulation = await createGameSimulation({
      ...enemyConfig,
      players: [
        {
          ...enemyConfig.players[0],
          position: { x: -8, y: -8 },
          health: 100,
        },
      ],
      enemies: [
        {
          id: 'zombie-in-blast',
          kind: 'zombie',
          position: { x: 2.8, y: 0 },
        },
        {
          id: 'brute-in-blast',
          kind: 'brute',
          position: { x: 0, y: 2.8 },
        },
        {
          id: 'runner-in-blast',
          kind: 'runner',
          position: { x: -2.8, y: 0 },
        },
      ],
      arenaObjects: [
        {
          id: 'barrel-source',
          kind: 'barrel',
          position: { x: 0, y: 0 },
          size: { x: 1, y: 1 },
          solid: true,
        },
      ],
    })

    simulation.detonateExplosion({
      entityId: 'barrel-source',
      position: { x: 0, y: 0 },
      radius: 3,
      damage: 80,
      knockbackImpulse: 120,
    })

    const snapshot = simulation.snapshot()
    const brute = snapshot.enemies.find(enemy => enemy.id === 'brute-in-blast')
    const runner = snapshot.enemies.find(enemy => enemy.id === 'runner-in-blast')

    expect(snapshot.enemies.find(enemy => enemy.id === 'zombie-in-blast')).toBeUndefined()
    expect(snapshot.match.enemyDefeatCount).toBe(1)
    expect(snapshot.match.score).toBe(25)
    expect(brute?.health).toBeGreaterThan(0)
    expect(brute?.health).toBeLessThan(140)
    expect(runner?.health).toBeGreaterThan(0)
    expect(runner?.health).toBeLessThan(45)
  })

  it('keeps pursuing through intact breakables and after they are destroyed', async () => {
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
          blastRadius: null,
          lifetimeTicks: 20,
        },
      ],
    })

    simulation.start()
    simulation.stepTicks(1)

    const blockedZombie = simulation.snapshot().enemies.find(enemy => enemy.id === 'zombie-1')

    expect(blockedZombie?.targetPlayerId).toBe('player1')
    expect(blockedZombie?.velocity.x).toBeLessThan(0)

    simulation.stepTicks(3)

    const snapshot = simulation.snapshot()
    const zombie = snapshot.enemies.find(enemy => enemy.id === 'zombie-1')

    expect(snapshot.arenaObjects.find(object => object.id === 'barrel-1')?.status).toBe('destroyed')
    expect(zombie?.targetPlayerId).toBe('player1')
    expect(zombie?.velocity.x).toBeLessThan(0)
  })
})
