import { describe, expect, it } from 'vitest'

import { createWasmGameSimulation } from '../app/game/simulation-core'
import type { GameSimulationConfig, SimulationInputCommand } from '../app/game/simulation'

describe('Rust/WASM gameplay physics', () => {
  it('advances player bodies through the simulation bridge', async () => {
    const simulation = await createWasmGameSimulation(physicsConfig())

    try {
      simulation.start()
      simulation.queueCommand(playerInput(1, { x: 1, y: 0 }))
      simulation.stepTicks(12)

      const player = simulation.snapshot().players.find(candidate => candidate.id === 'player1')

      expect(player).toEqual(expect.objectContaining({
        id: 'player1',
        lastInputSeq: 1,
        movementIntent: { x: 1, y: 0 },
      }))
      expect(player?.position.x).toBeGreaterThan(0.9)
      expect(player?.velocity.x).toBeGreaterThan(0)
    } finally {
      simulation.dispose()
    }
  })

  it('resolves solid wall collision inside the Rust-owned Rapier world', async () => {
    const simulation = await createWasmGameSimulation({
      ...physicsConfig(),
      arenaObjects: [
        {
          id: 'wall-east',
          kind: 'wall',
          position: { x: 1, y: 0 },
          size: { x: 0.5, y: 4 },
          solid: true,
        },
      ],
    })

    try {
      simulation.start()
      simulation.queueCommand(playerInput(1, { x: 1, y: 0 }))
      simulation.stepTicks(30)

      const player = simulation.snapshot().players.find(candidate => candidate.id === 'player1')

      expect(player?.position.x).toBeLessThan(0.45)
    } finally {
      simulation.dispose()
    }
  })

  it('reports host diagnostics from the WASM simulation boundary', async () => {
    const simulation = await createWasmGameSimulation(physicsConfig())

    try {
      simulation.start()
      simulation.recordRenderFrame(20)
      simulation.recordPeerCount(3)
      simulation.recordOutboundSnapshot(4096)
      simulation.stepTicks(1)

      expect(simulation.snapshot().health.metrics).toEqual(expect.objectContaining({
        renderFrameRate: 50,
        dynamicBodyCount: 1,
        activeEnemyCount: 0,
        projectileCount: 0,
        gameplayDebrisCount: 0,
        peerCount: 3,
        outboundSnapshotRate: 1,
        lastOutboundSnapshotBytes: 4096,
      }))
    } finally {
      simulation.dispose()
    }
  })
})

function physicsConfig(): GameSimulationConfig {
  return {
    matchId: 'physics-test',
    players: [
      {
        id: 'player1',
        seat: 'player1',
        position: { x: 0, y: 0 },
        movementSpeed: 6,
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
