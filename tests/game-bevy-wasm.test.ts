import { describe, expect, it } from 'vitest'

import { createWasmBevyGameplay } from '../app/game/bevy-core'

describe('Bevy/WASM gameplay bridge', () => {
  it('drives player movement, zombie pursuit, firing, and projectiles from TypeScript', async () => {
    const gameplay = await createWasmBevyGameplay()

    try {
      gameplay.registerPlayer('online-1', 'guest', [0, 0])
      gameplay.registerZombie('zombie-1', [2, 0])
      gameplay.queuePlayerInput({
        playerId: 'online-1',
        inputSeq: 1,
        movement: [1, 0],
        aim: [1, 0],
        firing: true,
      })

      const firstSnapshot = gameplay.stepTicks(1)
      expect(firstSnapshot.tick).toBe(1)
      expect(firstSnapshot.players[0]).toEqual(expect.objectContaining({
        id: 'online-1',
      }))
      expect(firstSnapshot.players[0]!.position[0]).toBeGreaterThan(0)
      expect(firstSnapshot.zombies[0]!.position[0]).toBeLessThan(2)
      expect(firstSnapshot.projectiles).toHaveLength(1)

      const nextSnapshot = gameplay.stepTicks(1)
      expect(nextSnapshot.tick).toBe(2)
      expect(nextSnapshot.projectiles).toHaveLength(1)
      expect(nextSnapshot.projectiles[0]!.position[0]).toBeGreaterThan(firstSnapshot.projectiles[0]!.position[0])
    } finally {
      gameplay.dispose()
    }
  })
})
