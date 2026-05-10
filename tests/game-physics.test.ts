import { describe, expect, it } from 'vitest'

import { createWasmGameAuthority } from '../app/game/authority'
import type { GameSimulationConfig, SimulationInputCommand } from '../app/game/simulation'

describe('Rust/WASM gameplay physics', () => {
  it('advances player bodies through the authority bridge', async () => {
    const authority = await createWasmGameAuthority(physicsConfig())

    try {
      authority.start()
      authority.queueCommand(playerInput(1, { x: 1, y: 0 }))
      authority.stepTicks(12)

      const player = authority.snapshot().players.find(candidate => candidate.id === 'player1')

      expect(player).toEqual(expect.objectContaining({
        id: 'player1',
        lastInputSeq: 1,
        movementIntent: { x: 1, y: 0 },
      }))
      expect(player?.position.x).toBeGreaterThan(0.9)
      expect(player?.velocity.x).toBeGreaterThan(0)
    } finally {
      authority.dispose()
    }
  })

  it('resolves solid wall collision inside the Rust-owned Rapier world', async () => {
    const authority = await createWasmGameAuthority({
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
      authority.start()
      authority.queueCommand(playerInput(1, { x: 1, y: 0 }))
      authority.stepTicks(30)

      const player = authority.snapshot().players.find(candidate => candidate.id === 'player1')

      expect(player?.position.x).toBeLessThan(0.45)
    } finally {
      authority.dispose()
    }
  })

  it('reports host diagnostics from the WASM authority boundary', async () => {
    const authority = await createWasmGameAuthority(physicsConfig())

    try {
      authority.start()
      authority.recordRenderFrame(20)
      authority.recordPeerCount(3)
      authority.recordOutboundSnapshot(4096)
      authority.stepTicks(1)

      expect(authority.snapshot().health.metrics).toEqual(expect.objectContaining({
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
      authority.dispose()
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
