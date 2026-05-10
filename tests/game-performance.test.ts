import { describe, expect, it } from 'vitest'

import { createWasmGameAuthority } from '../app/game/authority'
import { FIRST_PLAYABLE_PERFORMANCE_BUDGETS, type GameSimulationConfig } from '../app/game/simulation'

describe('host authority diagnostics', () => {
  it('reports bounded health metrics from the Rust/WASM authority', async () => {
    const authority = await createWasmGameAuthority(performanceConfig())

    try {
      authority.start()
      authority.recordRenderFrame(100)
      authority.recordPeerCount(1)
      authority.recordOutboundSnapshot(2048)
      authority.stepTicks(1)

      const health = authority.snapshot().health

      expect(health.metrics).toEqual(expect.objectContaining({
        renderFrameRate: 10,
        dynamicBodyCount: 2,
        activeEnemyCount: 0,
        projectileCount: 0,
        gameplayDebrisCount: 0,
        peerCount: 1,
        outboundSnapshotRate: 1,
        lastOutboundSnapshotBytes: 2048,
      }))
      expect(health.metrics.dynamicBodyCount).toBeLessThanOrEqual(FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxDynamicBodies)
      expect(health.metrics.lastOutboundSnapshotBytes)
        .toBeLessThan(FIRST_PLAYABLE_PERFORMANCE_BUDGETS.maxOutboundSnapshotBytes)
    } finally {
      authority.dispose()
    }
  })
})

function performanceConfig(): GameSimulationConfig {
  return {
    matchId: 'health-diagnostics-test',
    players: [
      {
        id: 'player1',
        seat: 'player1',
        position: { x: 0, y: 0 },
      },
      {
        id: 'player2',
        seat: 'player2',
        position: { x: 2, y: 0 },
      },
    ],
  }
}
