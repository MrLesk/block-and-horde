import { describe, expect, it } from 'vitest'

import { createWasmGameSimulation } from '../app/game/simulation-core'
import { FIRST_PLAYABLE_PERFORMANCE_BUDGETS, type GameSimulationConfig } from '../app/game/simulation'

describe('host simulation diagnostics', () => {
  it('reports bounded health metrics from the Rust/WASM simulation', async () => {
    const simulation = await createWasmGameSimulation(performanceConfig())

    try {
      simulation.start()
      simulation.recordRenderFrame(100)
      simulation.recordPeerCount(1)
      simulation.recordOutboundSnapshot(2048)
      simulation.stepTicks(1)

      const health = simulation.snapshot().health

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
      simulation.dispose()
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
