import { describe, expect, it } from 'vitest'

import { createWasmGameAuthority } from '../app/game/authority'
import { collectRenderEffectsFromEvents } from '../app/game/rendering'
import type { GameSimulationConfig, SimulationInputCommand } from '../app/game/simulation'

describe('Rust/WASM game authority bridge', () => {
  it('creates a match authority and advances fixed ticks through Rust-owned physics', async () => {
    const authority = await createWasmGameAuthority(bridgeConfig())

    try {
      expect(authority.snapshot()).toEqual(expect.objectContaining({
        matchId: 'wasm-bridge',
        tick: 0,
        tickRate: 60,
        lifecycle: 'lobby',
      }))

      authority.start()
      authority.queueCommand(playerInput(1, { x: 1, y: 0 }))
      const step = authority.stepTicks(12)
      const snapshot = authority.snapshot()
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
      authority.dispose()
    }
  })

  it('exposes lifecycle controls, elapsed-time stepping, inspection, events, and reset', async () => {
    const authority = await createWasmGameAuthority(bridgeConfig())

    try {
      authority.start()
      expect(authority.step(1000 / 60)).toEqual(expect.objectContaining({
        tick: 1,
        ticksAdvanced: 1,
      }))

      authority.pause()
      expect(authority.snapshot().lifecycle).toBe('paused')
      expect(authority.stepTicks(5).ticksAdvanced).toBe(0)

      authority.resume()
      expect(authority.stepTicks(1).ticksAdvanced).toBe(1)

      const inspected = authority.inspect()
      expect(inspected.events.map(event => event.kind)).toEqual(expect.arrayContaining([
        'match-started',
        'match-paused',
        'match-resumed',
      ]))
      expect(authority.drainEvents()).not.toHaveLength(0)
      expect(authority.inspect().events).toHaveLength(0)

      authority.end()
      expect(authority.snapshot().lifecycle).toBe('ended')

      authority.reset({
        ...bridgeConfig(),
        matchId: 'wasm-bridge-reset',
      })
      expect(authority.snapshot()).toEqual(expect.objectContaining({
        matchId: 'wasm-bridge-reset',
        tick: 0,
        lifecycle: 'lobby',
      }))
    } finally {
      authority.dispose()
    }
  })

  it('spawns weapon projectiles and weapon-fired events from firing input', async () => {
    const authority = await createWasmGameAuthority(bridgeConfig())

    try {
      authority.start()
      authority.queueCommand({
        ...playerInput(1, { x: 0, y: 0 }),
        aim: { x: 1, y: 0 },
        firing: true,
      })
      const step = authority.stepTicks(1)
      const snapshot = authority.snapshot()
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
      authority.dispose()
    }
  })

  it('removes weapon projectiles when they hit solid arena walls', async () => {
    const authority = await createWasmGameAuthority(bridgeConfig())

    try {
      authority.start()
      authority.queueCommand({
        ...playerInput(1, { x: 0, y: 0 }),
        aim: { x: 1, y: 0 },
        firing: true,
      })

      expect(authority.stepTicks(1).ticksAdvanced).toBe(1)
      expect(authority.snapshot().projectiles).toHaveLength(1)

      authority.stepTicks(7)

      expect(authority.snapshot().projectiles).toHaveLength(0)
      expect(authority.snapshot().health.metrics.projectileCount).toBe(0)
    } finally {
      authority.dispose()
    }
  })

  it('keeps diagonal weapon projectiles alive until their traveled segment reaches a wall', async () => {
    const authority = await createWasmGameAuthority({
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
      authority.start()
      authority.queueCommand({
        ...playerInput(1, { x: 0, y: 0 }),
        aim: { x: 1, y: 1 },
        firing: true,
      })

      authority.stepTicks(2)

      expect(authority.snapshot().projectiles).toHaveLength(1)
    } finally {
      authority.dispose()
    }
  })

  it('spawns wave enemies from configured arena entrances', async () => {
    const authority = await createWasmGameAuthority({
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
      authority.start()
      authority.stepTicks(1)

      const spawningSnapshot = authority.snapshot()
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

      authority.stepTicks(30)

      const activeSnapshot = authority.snapshot()
      const activeEnemy = activeSnapshot.enemies[0]

      expect(activeEnemy).toEqual(expect.objectContaining({
        status: 'active',
        targetPlayerId: 'player1',
      }))
      expect(activeSnapshot.health.metrics.activeEnemyCount).toBe(1)
    } finally {
      authority.dispose()
    }
  })

  it('damages breakable arena objects with weapon projectiles', async () => {
    const authority = await createWasmGameAuthority({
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
      authority.start()
      authority.queueCommand({
        ...playerInput(1, { x: 0, y: 0 }),
        aim: { x: 1, y: 0 },
        firing: true,
      })
      authority.stepTicks(1)

      const step = authority.stepTicks(3)
      const snapshot = authority.snapshot()
      const crate = snapshot.arenaObjects.find(arenaObject => arenaObject.id === 'crate-east')

      expect(crate).toEqual(expect.objectContaining({
        status: 'destroyed',
        health: 0,
        solid: false,
      }))
      expect(snapshot.projectiles).toHaveLength(0)
      expect(step.events).toContainEqual(expect.objectContaining({
        kind: 'breakable-destroyed',
        entityId: 'crate-east',
      }))
    } finally {
      authority.dispose()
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
