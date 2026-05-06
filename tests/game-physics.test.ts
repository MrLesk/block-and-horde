import { describe, expect, it } from 'vitest'

import {
  canCollisionGroupsInteract,
  loadRapierPhysics,
  physicsInteractionGroups,
} from '../app/game/physics'
import {
  createGameSimulation,
  type GameSimulationConfig,
} from '../app/game/simulation'

const physicsConfig = {
  matchId: 'physics-test',
  players: [
    {
      id: 'player1',
      seat: 'player1',
      position: { x: 0, y: 0 },
      movementSpeed: 60,
    },
  ],
} satisfies GameSimulationConfig

describe('game physics loading and collision groups', () => {
  it('loads Rapier through the explicit async runtime path', async () => {
    const rapier = await loadRapierPhysics()

    expect(typeof rapier.World).toBe('function')
    expect(typeof rapier.RigidBodyDesc.dynamic).toBe('function')
  })

  it('keeps gameplay collision categories explicit', () => {
    const player = physicsInteractionGroups('player')
    const projectile = physicsInteractionGroups('projectile')
    const enemy = physicsInteractionGroups('enemy')
    const enemyHitbox = physicsInteractionGroups('enemy-hitbox')
    const wall = physicsInteractionGroups('wall')
    const barrel = physicsInteractionGroups('barrel')

    expect(canCollisionGroupsInteract(projectile, enemy)).toBe(true)
    expect(canCollisionGroupsInteract(projectile, enemyHitbox)).toBe(true)
    expect(canCollisionGroupsInteract(projectile, wall)).toBe(true)
    expect(canCollisionGroupsInteract(projectile, barrel)).toBe(true)
    expect(canCollisionGroupsInteract(player, wall)).toBe(true)
    expect(canCollisionGroupsInteract(player, projectile)).toBe(false)
    expect(canCollisionGroupsInteract(player, enemyHitbox)).toBe(false)
  })
})

describe('game physics fixed-step integration', () => {
  it('uses Rapier collisions to keep players inside solid arena objects', async () => {
    const simulation = await createGameSimulation({
      ...physicsConfig,
      arenaObjects: [
        {
          id: 'wall-1',
          kind: 'wall',
          position: { x: 1, y: 0 },
          size: { x: 1, y: 4 },
          solid: true,
        },
      ],
    })

    simulation.start()
    simulation.queueCommand({
      kind: 'player-input',
      playerId: 'player1',
      inputSeq: 1,
      movement: { x: 1, y: 0 },
      aim: { x: 1, y: 0 },
      firing: false,
      switchWeapon: 'none',
    })
    simulation.stepTicks(5)

    const player = simulation.snapshot().players[0]

    expect(player?.position.x).toBeLessThan(0.25)
    expect(player?.position.y).toBeCloseTo(0)
  })

  it('hits enemies when projectiles cross the visible arm silhouette', async () => {
    const simulation = await createGameSimulation({
      ...physicsConfig,
      enemies: [
        {
          id: 'zombie-arm-graze',
          kind: 'zombie',
          position: { x: 2, y: 0.95 },
          health: 100,
          maxHealth: 100,
          movementSpeed: 0,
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
    simulation.stepTicks(2)

    const enemy = simulation.snapshot().enemies.find(candidate => candidate.id === 'zombie-arm-graze')

    expect(enemy?.health).toBe(80)
    expect(enemy?.knockbackVelocity.x).toBeGreaterThan(0)
  })
})

describe('game physics explosions and destruction', () => {
  it('serializes explosion events and knockback state from the host simulation', async () => {
    const simulation = await createGameSimulation({
      ...physicsConfig,
      enemies: [
        {
          id: 'enemy-1',
          kind: 'zombie',
          position: { x: 1.5, y: 0 },
          health: 100,
          maxHealth: 100,
        },
      ],
    })

    simulation.start()
    simulation.detonateExplosion({
      entityId: 'test-blast',
      position: { x: 0, y: 0 },
      radius: 3,
      damage: 30,
      knockbackImpulse: 45,
    })

    const inspection = simulation.inspect()
    const player = inspection.state.entities.players.player1
    const enemy = inspection.state.entities.enemies['enemy-1']
    const explosion = inspection.events.find((event) => event.kind === 'explosion')

    expect(player?.health).toBeLessThan(player?.maxHealth ?? 0)
    expect(player?.knockbackVelocity.x).toBeGreaterThan(0)
    expect(enemy?.health).toBeLessThan(100)
    expect(enemy?.knockbackVelocity.x).toBeGreaterThan(0)
    expect(JSON.parse(JSON.stringify(explosion))).toEqual(explosion)

    simulation.stepTicks(1)

    expect(simulation.inspect().state.entities.players.player1?.position.x).toBeGreaterThan(0)
  })

  it('turns destroyed crates into gameplay-relevant dynamic debris', async () => {
    const simulation = await createGameSimulation({
      matchId: 'breakable-test',
      players: [],
      arenaObjects: [
        {
          id: 'crate-1',
          kind: 'crate',
          position: { x: 1, y: 0 },
          size: { x: 1, y: 1 },
          solid: true,
          health: 10,
          maxHealth: 10,
        },
      ],
      projectiles: [
        {
          id: 'projectile-1',
          kind: 'pistol-round',
          ownerPlayerId: 'player1',
          position: { x: 0, y: 0 },
          velocity: { x: 60, y: 0 },
          damage: 12,
          knockbackImpulse: 0,
          blastRadius: null,
          lifetimeTicks: 10,
        },
      ],
    })

    simulation.start()
    simulation.stepTicks(2)

    const arenaObjects = simulation.snapshot().arenaObjects
    const crate = arenaObjects.find((object) => object.id === 'crate-1')
    const debris = arenaObjects.filter((object) => object.kind === 'debris')
    const destructionEvent = simulation.inspect().events.find((event) => event.kind === 'breakable-destroyed')

    expect(crate).toEqual(expect.objectContaining({
      status: 'destroyed',
      solid: false,
      health: 0,
    }))
    expect(debris).toHaveLength(3)
    expect(debris).toEqual(expect.arrayContaining([
      expect.objectContaining({
        bodyMode: 'dynamic',
        gameplayRelevant: true,
        solid: true,
      }),
    ]))
    expect(debris.every((object) => object.position.x > 1 && object.knockbackVelocity.x > 0)).toBe(true)
    expect(destructionEvent).toEqual(expect.objectContaining({
      kind: 'breakable-destroyed',
      entityId: 'crate-1',
      position: { x: 1, y: 0 },
      spawnedEntityIds: expect.arrayContaining(debris.map((object) => object.id)),
    }))
  })

  it('allows barrel explosions to chain through nearby barrels', async () => {
    const simulation = await createGameSimulation({
      matchId: 'barrel-chain-test',
      players: [],
      arenaObjects: [
        {
          id: 'barrel-1',
          kind: 'barrel',
          position: { x: 0, y: 0 },
          size: { x: 1, y: 1 },
          solid: true,
          health: 10,
          maxHealth: 10,
        },
        {
          id: 'barrel-2',
          kind: 'barrel',
          position: { x: 2, y: 0 },
          size: { x: 1, y: 1 },
          solid: true,
          health: 10,
          maxHealth: 10,
        },
      ],
    })

    simulation.start()
    simulation.detonateExplosion({
      entityId: 'starter',
      position: { x: 0, y: 0 },
      radius: 0.75,
      damage: 20,
      knockbackImpulse: 0,
    })

    const arenaObjects = simulation.snapshot().arenaObjects
    const events = simulation.inspect().events
    const explosions = events.filter((event) => event.kind === 'explosion')
    const destroyedBreakables = events.filter((event) => event.kind === 'breakable-destroyed')

    expect(arenaObjects.find((object) => object.id === 'barrel-1')?.status).toBe('destroyed')
    expect(arenaObjects.find((object) => object.id === 'barrel-2')?.status).toBe('destroyed')
    expect(explosions.length).toBeGreaterThanOrEqual(2)
    expect(explosions).toEqual(expect.arrayContaining([
      expect.objectContaining({
        affectedEntityIds: expect.arrayContaining(['barrel-1']),
        position: { x: 0, y: 0 },
        radius: 0.75,
      }),
      expect.objectContaining({
        entityId: 'barrel-1',
        affectedEntityIds: expect.arrayContaining(['barrel-2']),
        position: { x: 0, y: 0 },
        radius: 3,
      }),
    ]))
    expect(destroyedBreakables).toEqual(expect.arrayContaining([
      expect.objectContaining({
        entityId: 'barrel-1',
        position: { x: 0, y: 0 },
      }),
      expect.objectContaining({
        entityId: 'barrel-2',
        position: { x: 2, y: 0 },
      }),
    ]))
  })
})
