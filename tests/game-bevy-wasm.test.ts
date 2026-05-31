import { describe, expect, it } from 'vitest'

import { createWasmBevyGameplay } from '../app/game/bevy-core'

describe('Bevy/WASM gameplay bridge', () => {
  it('drives player movement, zombie pursuit, firing, and projectiles from TypeScript', async () => {
    const gameplay = await createWasmBevyGameplay()

    try {
      gameplay.registerPlayer('online-1', 'guest', [0, 0], {
        health: 75,
        maxHealth: 90,
        currentWeapon: 'grenade',
      })
      gameplay.registerZombie({
        id: 'zombie-1',
        position: [2, 0],
      })
      gameplay.queuePlayerInput({
        playerId: 'online-1',
        inputSeq: 1,
        movement: [1, 0],
        aim: [1, 0],
        firing: true,
        switchWeapon: 'previous',
      })

      const firstSnapshot = gameplay.stepTicks(1)
      expect(firstSnapshot.tick).toBe(1)
      expect(firstSnapshot.players[0]).toEqual(expect.objectContaining({
        id: 'online-1',
        status: 'alive',
        current_weapon: 'pistol',
        health: 75,
        max_health: 90,
      }))
      expect(firstSnapshot.players[0]!.weapons.grenade).toEqual({
        available: true,
        ammo: 3,
        cooldown_ticks_remaining: 0,
      })
      expect(firstSnapshot.players[0]!.position[0]).toBeGreaterThan(0)
      expect(firstSnapshot.zombies[0]!.position[0]).toBeLessThan(2)
      expect(firstSnapshot.projectiles).toHaveLength(1)
      expect(firstSnapshot.projectiles[0]).toEqual(expect.objectContaining({
        id: 'online-1-pistol-round-1-1',
        kind: 'pistol-round',
        owner_id: 'online-1',
        damage: 20,
        age_ticks: 1,
        lifetime_ticks: 45,
      }))

      const nextSnapshot = gameplay.stepTicks(1)
      expect(nextSnapshot.tick).toBe(2)
      expect(nextSnapshot.projectiles).toHaveLength(1)
      expect(nextSnapshot.projectiles[0]!.position[0]).toBeGreaterThan(firstSnapshot.projectiles[0]!.position[0])
    } finally {
      gameplay.dispose()
    }
  })

  it('returns grenade explosion events on fuse expiry', async () => {
    const gameplay = await createWasmBevyGameplay()

    try {
      gameplay.registerPlayer('online-1', 'guest', [0, 0], {
        currentWeapon: 'grenade',
      })
      gameplay.queuePlayerInput({
        playerId: 'online-1',
        inputSeq: 1,
        movement: [0, 0],
        aim: [1, 0],
        firing: true,
        switchWeapon: 'none',
      })

      const armedSnapshot = gameplay.stepTicks(1)
      expect(armedSnapshot.projectiles).toEqual([
        expect.objectContaining({
          kind: 'grenade',
          age_ticks: 1,
        }),
      ])
      expect(armedSnapshot.events).toEqual([])

      const explodedSnapshot = gameplay.stepTicks(89)
      expect(explodedSnapshot.tick).toBe(90)
      expect(explodedSnapshot.projectiles.map(projectile => projectile.id)).not.toContain(
        armedSnapshot.projectiles[0]!.id,
      )
      expect(explodedSnapshot.events).toEqual([
        expect.objectContaining({
          kind: 'explosion',
          entity_id: armedSnapshot.projectiles[0]!.id,
          radius: 3,
          damage: 80,
          knockback_impulse: 120,
          affected_entity_ids: [],
        }),
      ])
    } finally {
      gameplay.dispose()
    }
  })
})
