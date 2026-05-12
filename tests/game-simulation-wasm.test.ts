import { describe, expect, it } from 'vitest'

import { createWasmGameSimulation } from '../app/game/simulation-core'
import { collectRenderEffectsFromEvents } from '../app/game/rendering'
import type { GameSimulationConfig, SimulationInputCommand } from '../app/game/simulation'

describe('Rust/WASM game simulation bridge', () => {
  it('creates a match simulation and advances fixed ticks through Rust-owned physics', async () => {
    const simulation = await createWasmGameSimulation(bridgeConfig())

    try {
      expect(simulation.snapshot()).toEqual(expect.objectContaining({
        matchId: 'wasm-bridge',
        tick: 0,
        tickRate: 60,
        lifecycle: 'lobby',
      }))

      simulation.start()
      simulation.queueCommand(playerInput(1, { x: 1, y: 0 }))
      const step = simulation.stepTicks(12)
      const snapshot = simulation.snapshot()
      const player = snapshot.players.find(candidate => candidate.id === 'player1')

      expect(step).toEqual(expect.objectContaining({
        tick: 12,
        ticksAdvanced: 12,
      }))
      expect(step.events).toContainEqual(expect.objectContaining({
        kind: 'player-input-applied',
        playerId: 'player1',
        inputSeq: 1,
      }))
      expect(player).toEqual(expect.objectContaining({
        id: 'player1',
        lastInputSeq: 1,
      }))
      expect(player?.position.x).toBeGreaterThan(0.9)
      expect(snapshot.inputSeqByPlayer.player1).toBe(1)
    } finally {
      simulation.dispose()
    }
  })

  it('exposes lifecycle controls, elapsed-time stepping, inspection, events, and reset', async () => {
    const simulation = await createWasmGameSimulation(bridgeConfig())

    try {
      simulation.start()
      expect(simulation.step(1000 / 60)).toEqual(expect.objectContaining({
        tick: 1,
        ticksAdvanced: 1,
      }))

      simulation.pause()
      expect(simulation.snapshot().lifecycle).toBe('paused')
      expect(simulation.stepTicks(5).ticksAdvanced).toBe(0)

      simulation.resume()
      expect(simulation.stepTicks(1).ticksAdvanced).toBe(1)

      const inspected = simulation.inspect()
      expect(inspected.events.map(event => event.kind)).toEqual(expect.arrayContaining([
        'match-started',
        'match-paused',
        'match-resumed',
      ]))
      expect(simulation.drainEvents()).not.toHaveLength(0)
      expect(simulation.inspect().events).toHaveLength(0)

      simulation.end()
      expect(simulation.snapshot().lifecycle).toBe('ended')

      simulation.reset({
        ...bridgeConfig(),
        matchId: 'wasm-bridge-reset',
      })
      expect(simulation.snapshot()).toEqual(expect.objectContaining({
        matchId: 'wasm-bridge-reset',
        tick: 0,
        lifecycle: 'lobby',
      }))
    } finally {
      simulation.dispose()
    }
  })

  it('spawns weapon projectiles and weapon-fired events from firing input', async () => {
    const simulation = await createWasmGameSimulation(bridgeConfig())

    try {
      simulation.start()
      simulation.queueCommand({
        ...playerInput(1, { x: 0, y: 0 }),
        aim: { x: 1, y: 0 },
        firing: true,
      })
      const step = simulation.stepTicks(1)
      const snapshot = simulation.snapshot()
      const projectile = snapshot.projectiles[0]
      const player = snapshot.players.find(candidate => candidate.id === 'player1')
      const muzzleFlash = collectRenderEffectsFromEvents(step.events, snapshot, 0)
        .find(effect => effect.kind === 'muzzle-flash')

      expect(step.events).toContainEqual(expect.objectContaining({
        kind: 'weapon-fired',
        playerId: 'player1',
        entityId: 'pistol',
      }))
      expect(projectile).toEqual(expect.objectContaining({
        kind: 'pistol-round',
        ownerPlayerId: 'player1',
        damage: 20,
        blastRadius: null,
      }))
      expect(muzzleFlash).toEqual(expect.objectContaining({
        kind: 'muzzle-flash',
      }))
      expect(projectile?.position.x).toBeCloseTo(muzzleFlash!.position.x)
      expect(projectile?.position.y).toBeCloseTo(muzzleFlash!.position.y)
      expect(projectile?.velocity.x).toBeGreaterThan(0)
      expect(player?.weapons.pistol.cooldownTicksRemaining).toBe(18)
      expect(snapshot.health.metrics.projectileCount).toBe(1)
    } finally {
      simulation.dispose()
    }
  })

  it('removes weapon projectiles when they hit solid arena walls', async () => {
    const simulation = await createWasmGameSimulation(bridgeConfig())

    try {
      simulation.start()
      simulation.queueCommand({
        ...playerInput(1, { x: 0, y: 0 }),
        aim: { x: 1, y: 0 },
        firing: true,
      })

      expect(simulation.stepTicks(1).ticksAdvanced).toBe(1)
      expect(simulation.snapshot().projectiles).toHaveLength(1)

      simulation.stepTicks(7)

      expect(simulation.snapshot().projectiles).toHaveLength(0)
      expect(simulation.snapshot().health.metrics.projectileCount).toBe(0)
    } finally {
      simulation.dispose()
    }
  })

  it('keeps diagonal weapon projectiles alive until their traveled segment reaches a wall', async () => {
    const simulation = await createWasmGameSimulation({
      ...bridgeConfig(),
      arenaObjects: [
        {
          id: 'far-diagonal-wall',
          kind: 'wall',
          position: { x: 12, y: 12 },
          size: { x: 1, y: 1 },
          solid: true,
        },
      ],
    })

    try {
      simulation.start()
      simulation.queueCommand({
        ...playerInput(1, { x: 0, y: 0 }),
        aim: { x: 1, y: 1 },
        firing: true,
      })

      simulation.stepTicks(2)

      expect(simulation.snapshot().projectiles).toHaveLength(1)
    } finally {
      simulation.dispose()
    }
  })

  it('spawns wave enemies from configured arena entrances', async () => {
    const simulation = await createWasmGameSimulation({
      ...bridgeConfig(),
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
      simulation.stepTicks(1)

      const spawningSnapshot = simulation.snapshot()
      const spawningEnemy = spawningSnapshot.enemies[0]

      expect(spawningSnapshot.match.waveState.spawned).toBe(1)
      expect(spawningEnemy).toEqual(expect.objectContaining({
        kind: 'zombie',
        status: 'spawning',
        waveNumber: 1,
        position: { x: 6, y: 0 },
        spawnStartedTick: 1,
        spawnActivationTick: 31,
      }))
      expect(spawningSnapshot.health.metrics.activeEnemyCount).toBe(0)

      simulation.stepTicks(30)

      const activeSnapshot = simulation.snapshot()
      const activeEnemy = activeSnapshot.enemies[0]

      expect(activeEnemy).toEqual(expect.objectContaining({
        status: 'active',
        targetPlayerId: 'player1',
      }))
      expect(activeSnapshot.health.metrics.activeEnemyCount).toBe(1)
    } finally {
      simulation.dispose()
    }
  })

  it('damages breakable arena objects with weapon projectiles', async () => {
    const simulation = await createWasmGameSimulation({
      ...bridgeConfig(),
      arenaObjects: [
        {
          id: 'crate-east',
          kind: 'crate',
          position: { x: 2.6, y: 0.4526 },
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
        ...playerInput(1, { x: 0, y: 0 }),
        aim: { x: 1, y: 0 },
        firing: true,
      })
      simulation.stepTicks(1)

      const step = simulation.stepTicks(3)
      const snapshot = simulation.snapshot()
      const crate = snapshot.arenaObjects.find(arenaObject => arenaObject.id === 'crate-east')
      const pickup = snapshot.pickups.find(candidate => candidate.id === 'crate-east-loot')

      expect(crate).toEqual(expect.objectContaining({
        status: 'destroyed',
        health: 0,
        solid: false,
      }))
      expect(snapshot.projectiles).toHaveLength(0)
      expect(snapshot.pickups).toHaveLength(1)
      expect(pickup).toEqual(expect.objectContaining({
        available: true,
      }))
      expect(pickup?.position.x).toBeCloseTo(2.6)
      expect(pickup?.position.y).toBeCloseTo(0.4526)
      expect(['health', 'ammo', 'shotgun', 'grenades']).toContain(pickup?.kind)
      expect(pickup?.amount).toBeGreaterThan(0)
      expect(step.events).toContainEqual(expect.objectContaining({
        kind: 'breakable-destroyed',
        entityId: 'crate-east',
      }))
    } finally {
      simulation.dispose()
    }
  })

  it('resolves enemy contact attacks and downed-player events', async () => {
    const simulation = await createWasmGameSimulation({
      ...bridgeConfig(),
      players: [
        {
          id: 'player1',
          seat: 'player1',
          position: { x: 0, y: 0 },
          health: 20,
          maxHealth: 20,
        },
      ],
      enemies: [
        {
          id: 'zombie-1',
          kind: 'zombie',
          status: 'active',
          position: { x: 0.6, y: 0 },
          movementSpeed: 0,
          contactDamage: 10,
          contactRadius: 3,
          attackCooldownTicks: 3,
          attackCooldownTicksRemaining: 0,
          contactKnockbackImpulse: 2,
        },
      ],
    })

    try {
      simulation.start()
      simulation.stepTicks(1)

      const damagedSnapshot = simulation.snapshot()
      const damagedPlayer = damagedSnapshot.players.find(player => player.id === 'player1')
      const enemy = damagedSnapshot.enemies.find(candidate => candidate.id === 'zombie-1')

      expect(damagedPlayer).toEqual(expect.objectContaining({
        health: 10,
        status: 'alive',
      }))
      expect(enemy?.attackCooldownTicksRemaining).toBe(3)

      simulation.stepTicks(2)

      expect(
        simulation.snapshot().players.find(player => player.id === 'player1')?.health,
      ).toBe(10)

      const step = simulation.stepTicks(1)
      const downedSnapshot = simulation.snapshot()
      const downedPlayer = downedSnapshot.players.find(player => player.id === 'player1')

      expect(downedPlayer).toEqual(expect.objectContaining({
        health: 0,
        status: 'down',
      }))
      expect(step.events).toContainEqual(expect.objectContaining({
        kind: 'player-downed',
        playerId: 'player1',
      }))

      simulation.stepTicks(1)

      expect(
        simulation.snapshot().enemies.find(candidate => candidate.id === 'zombie-1')?.targetPlayerId,
      ).toBeNull()
    } finally {
      simulation.dispose()
    }
  })

  it('collects touched pickups through authoritative Rust state', async () => {
    const simulation = await createWasmGameSimulation({
      ...bridgeConfig(),
      players: [
        {
          id: 'player1',
          seat: 'player1',
          position: { x: 0, y: 0 },
          health: 60,
          maxHealth: 100,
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
          position: { x: 0.4, y: 0 },
          amount: 6,
        },
      ],
    })

    try {
      simulation.start()

      const step = simulation.stepTicks(1)
      const snapshot = simulation.snapshot()
      const player = snapshot.players.find(candidate => candidate.id === 'player1')

      expect(snapshot.pickups).toHaveLength(0)
      expect(player).toEqual(expect.objectContaining({
        health: 85,
      }))
      expect(player?.weapons.shotgun).toEqual(expect.objectContaining({
        available: true,
        ammo: 6,
      }))
      expect(step.events).toEqual(expect.arrayContaining([
        expect.objectContaining({
          kind: 'pickup-collected',
          entityId: 'health-1',
          playerId: 'player1',
        }),
        expect.objectContaining({
          kind: 'pickup-collected',
          entityId: 'shotgun-1',
          playerId: 'player1',
        }),
      ]))
    } finally {
      simulation.dispose()
    }
  })

  it('registers and removes every canonical entity kind through the WASM authority', async () => {
    const simulation = await createWasmGameSimulation({
      matchId: 'wasm-registration',
    })

    try {
      expect(simulation.registerPlayer({
        id: 'player1',
        seat: 'player1',
        position: { x: 0, y: 0 },
      })).toEqual(expect.objectContaining({
        id: 'player1',
      }))
      expect(simulation.registerEnemy({
        id: 'zombie-1',
        kind: 'zombie',
        status: 'active',
        position: { x: 2, y: 0 },
      })).toEqual(expect.objectContaining({
        id: 'zombie-1',
      }))
      expect(simulation.registerArenaObject({
        id: 'crate-1',
        kind: 'crate',
        position: { x: 3, y: 0 },
        size: { x: 1, y: 1 },
        solid: true,
      })).toEqual(expect.objectContaining({
        id: 'crate-1',
      }))
      expect(simulation.registerProjectile({
        id: 'projectile-1',
        kind: 'pistol-round',
        ownerPlayerId: 'player1',
        position: { x: 0, y: 0 },
        velocity: { x: 1, y: 0 },
        damage: 1,
        knockbackImpulse: 1,
        blastRadius: null,
        lifetimeTicks: 5,
      })).toEqual(expect.objectContaining({
        id: 'projectile-1',
      }))
      expect(simulation.registerPickup({
        id: 'pickup-1',
        kind: 'health',
        position: { x: 0, y: 1 },
        amount: 25,
      })).toEqual(expect.objectContaining({
        id: 'pickup-1',
      }))

      expect(simulation.snapshot()).toEqual(expect.objectContaining({
        players: [expect.objectContaining({ id: 'player1' })],
        enemies: [expect.objectContaining({ id: 'zombie-1' })],
        arenaObjects: [expect.objectContaining({ id: 'crate-1' })],
        projectiles: [expect.objectContaining({ id: 'projectile-1' })],
        pickups: [expect.objectContaining({ id: 'pickup-1' })],
      }))

      simulation.removeEntity('projectile', 'projectile-1')
      simulation.removeEntity('pickup', 'pickup-1')
      simulation.removeEntity('arena-object', 'crate-1')
      simulation.removeEntity('enemy', 'zombie-1')
      simulation.removeEntity('player', 'player1')

      expect(simulation.snapshot()).toEqual(expect.objectContaining({
        players: [],
        enemies: [],
        arenaObjects: [],
        projectiles: [],
        pickups: [],
      }))
    } finally {
      simulation.dispose()
    }
  })

  it('revives downed teammates through authoritative Rust state', async () => {
    const simulation = await createWasmGameSimulation({
      matchId: 'wasm-revive',
      players: [
        {
          id: 'player1',
          seat: 'player1',
          position: { x: 0, y: 0 },
          health: 10,
          maxHealth: 100,
        },
        {
          id: 'player2',
          seat: 'player2',
          position: { x: 0.6, y: 0 },
        },
      ],
      enemies: [
        {
          id: 'zombie-1',
          kind: 'zombie',
          status: 'active',
          position: { x: 0.2, y: 0 },
          movementSpeed: 0,
          contactDamage: 10,
          contactRadius: 1,
          attackCooldownTicks: 60,
          attackCooldownTicksRemaining: 0,
          contactKnockbackImpulse: 0,
        },
      ],
    })

    try {
      simulation.start()
      simulation.stepTicks(1)
      simulation.removeEntity('enemy', 'zombie-1')

      const step = simulation.stepTicks(180)
      const player = simulation.snapshot().players.find(candidate => candidate.id === 'player1')

      expect(player).toEqual(expect.objectContaining({
        status: 'alive',
        health: 35,
        revive: null,
      }))
      expect(step.events).toContainEqual(expect.objectContaining({
        kind: 'player-revived',
        playerId: 'player1',
        reviverPlayerId: 'player2',
      }))
    } finally {
      simulation.dispose()
    }
  })

  it('explodes grenade projectiles on fuse expiry and spawns crate debris', async () => {
    const simulation = await createWasmGameSimulation({
      matchId: 'wasm-grenade',
      players: [
        {
          id: 'player1',
          seat: 'player1',
          position: { x: -4, y: 0 },
        },
      ],
      enemies: [
        {
          id: 'zombie-1',
          kind: 'zombie',
          status: 'active',
          position: { x: 0.8, y: 0 },
          movementSpeed: 0,
        },
      ],
      arenaObjects: [
        {
          id: 'crate-1',
          kind: 'crate',
          position: { x: 1.2, y: 0 },
          size: { x: 1, y: 1 },
          solid: true,
          health: 20,
          maxHealth: 20,
        },
      ],
      projectiles: [
        {
          id: 'grenade-1',
          kind: 'grenade',
          ownerPlayerId: 'player1',
          position: { x: 0, y: 0 },
          velocity: { x: 0, y: 0 },
          damage: 80,
          knockbackImpulse: 120,
          blastRadius: 3,
          lifetimeTicks: 2,
        },
      ],
    })

    try {
      simulation.start()
      const step = simulation.stepTicks(2)
      const snapshot = simulation.snapshot()

      expect(snapshot.projectiles).toHaveLength(0)
      expect(snapshot.enemies.find(enemy => enemy.id === 'zombie-1')).toEqual(expect.objectContaining({
        status: 'defeated',
      }))
      expect(snapshot.arenaObjects.find(arenaObject => arenaObject.id === 'crate-1')).toEqual(expect.objectContaining({
        status: 'destroyed',
      }))
      expect(snapshot.pickups).toContainEqual(expect.objectContaining({
        id: 'crate-1-loot',
      }))
      expect(snapshot.arenaObjects.filter(arenaObject => arenaObject.kind === 'debris')).toHaveLength(3)
      expect(step.events).toContainEqual(expect.objectContaining({
        kind: 'explosion',
        entityId: 'grenade-1',
        radius: 3,
        damage: 80,
        knockbackImpulse: 120,
      }))
    } finally {
      simulation.dispose()
    }
  })
})

function bridgeConfig(): GameSimulationConfig {
  return {
    matchId: 'wasm-bridge',
    players: [
      {
        id: 'player1',
        seat: 'player1',
        position: { x: 0, y: 0 },
        movementSpeed: 6,
      },
    ],
    arenaObjects: [
      {
        id: 'wall-east',
        kind: 'wall',
        position: { x: 4, y: 0 },
        size: { x: 1, y: 8 },
        solid: true,
      },
    ],
  }
}

function playerInput(inputSeq: number, movement: { x: number, y: number }): SimulationInputCommand {
  return {
    kind: 'player-input',
    playerId: 'player1',
    inputSeq,
    movement,
    aim: movement,
    firing: false,
    switchWeapon: 'none',
  }
}
