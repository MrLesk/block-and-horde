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

  it('places wall and barrel buildables from TypeScript inputs', async () => {
    const gameplay = await createWasmBevyGameplay()

    try {
      gameplay.registerPlayer('online-1', 'guest', [0, 0], {
        currentWeapon: 'wall',
      })
      gameplay.queuePlayerInput({
        playerId: 'online-1',
        inputSeq: 1,
        movement: [0, 0],
        aim: [1, 0],
        firing: true,
        switchWeapon: 'none',
      })

      const wallSnapshot = gameplay.stepTicks(1)
      const playerAfterWall = wallSnapshot.players[0]!
      const wall = wallSnapshot.arena_objects.find(arenaObject => arenaObject.kind === 'wall')

      expect(wallSnapshot.projectiles).toEqual([])
      expect(playerAfterWall.current_weapon).toBe('wall')
      expect(playerAfterWall.weapons.wall).toEqual({
        available: true,
        ammo: 5,
        cooldown_ticks_remaining: 24,
      })
      expect(wall).toEqual(expect.objectContaining({
        id: 'online-1-wall-build-1-1',
        solid: true,
        status: 'intact',
      }))
      expect(wall?.position[0]).toBeCloseTo(1.15)
      expect(wall?.position[1]).toBeCloseTo(0)

      for (let tick = 0; tick < 24; tick += 1) {
        gameplay.stepTicks(1)
      }
      gameplay.queuePlayerInput({
        playerId: 'online-1',
        inputSeq: 2,
        movement: [0, 0],
        aim: [0, 1],
        firing: true,
        switchWeapon: 'barrel',
      })

      const barrelSnapshot = gameplay.stepTicks(1)
      const playerAfterBarrel = barrelSnapshot.players[0]!
      const barrel = barrelSnapshot.arena_objects.find(arenaObject => arenaObject.kind === 'barrel')

      expect(playerAfterBarrel.current_weapon).toBe('barrel')
      expect(playerAfterBarrel.weapons.barrel).toEqual({
        available: true,
        ammo: 1,
        cooldown_ticks_remaining: 60,
      })
      expect(barrel).toEqual(expect.objectContaining({
        id: 'online-1-barrel-build-26-2',
        solid: true,
        status: 'intact',
      }))
      expect(barrel?.position[0]).toBeCloseTo(0)
      expect(barrel?.position[1]).toBeCloseTo(1.15)
    } finally {
      gameplay.dispose()
    }
  })

  it('applies Bevy grenade explosions to players in WASM snapshots', async () => {
    const gameplay = await createWasmBevyGameplay()

    try {
      gameplay.registerPlayer('thrower', 'host-local', [0, 0], {
        currentWeapon: 'grenade',
      })
      gameplay.registerPlayer('target', 'guest', [13, 0], {
        health: 80,
        maxHealth: 100,
      })
      gameplay.queuePlayerInput({
        playerId: 'thrower',
        inputSeq: 1,
        movement: [0, 0],
        aim: [1, 0],
        firing: true,
        switchWeapon: 'none',
      })

      const explodedSnapshot = gameplay.stepTicks(90)
      const target = explodedSnapshot.players.find(player => player.id === 'target')
      const thrower = explodedSnapshot.players.find(player => player.id === 'thrower')

      expect(target).toEqual(expect.objectContaining({
        status: 'down',
        health: 0,
        movement_intent: [0, 0],
        firing: false,
        knockback_velocity: [120, 0],
      }))
      expect(target?.revive).toEqual(expect.objectContaining({
        progress_ticks: 0,
      }))
      expect(thrower).toEqual(expect.objectContaining({
        status: 'alive',
        health: 100,
      }))
      expect(explodedSnapshot.events).toEqual(expect.arrayContaining([
        expect.objectContaining({
          kind: 'player-downed',
          player_id: 'target',
        }),
        expect.objectContaining({
          kind: 'explosion',
          affected_entity_ids: ['target'],
        }),
      ]))
    } finally {
      gameplay.dispose()
    }
  })

  it('registers and collects pickups from TypeScript', async () => {
    const gameplay = await createWasmBevyGameplay()

    try {
      gameplay.registerPlayer('online-1', 'guest', [0, 0], {
        health: 60,
        maxHealth: 100,
      })
      gameplay.registerPickup({
        id: 'health-1',
        kind: 'health',
        position: [0.2, 0],
        amount: 25,
      })
      gameplay.registerPickup({
        id: 'shotgun-1',
        kind: 'shotgun',
        position: [0.3, 0],
        amount: 6,
      })

      const snapshot = gameplay.stepTicks(1)
      expect(snapshot.pickups).toEqual([])
      expect(snapshot.players[0]).toEqual(expect.objectContaining({
        health: 85,
      }))
      expect(snapshot.players[0]!.weapons.shotgun).toEqual(expect.objectContaining({
        available: true,
        ammo: 6,
      }))
      expect(snapshot.events).toEqual(expect.arrayContaining([
        expect.objectContaining({
          kind: 'pickup-collected',
          entity_id: 'health-1',
          player_id: 'online-1',
        }),
        expect.objectContaining({
          kind: 'pickup-collected',
          entity_id: 'shotgun-1',
          player_id: 'online-1',
        }),
      ]))
    } finally {
      gameplay.dispose()
    }
  })

  it('exposes revive progress, revive completion, and failed match results from TypeScript', async () => {
    const reviveGameplay = await createWasmBevyGameplay()

    try {
      reviveGameplay.registerPlayer('online-1', 'guest', [0, 0], {
        health: 0,
        maxHealth: 100,
      })
      reviveGameplay.registerPlayer('teammate', 'host-local', [1, 0])

      const progressSnapshot = reviveGameplay.stepTicks(1)

      expect(progressSnapshot.players.find(player => player.id === 'online-1')?.revive).toEqual({
        reviver_player_id: 'teammate',
        progress_ticks: 1,
        required_ticks: 180,
        radius: 1.25,
        combat_block_radius: 2.25,
        blocked_by_enemy_id: null,
      })

      const revivedSnapshot = reviveGameplay.stepTicks(179)

      expect(revivedSnapshot.players.find(player => player.id === 'online-1')).toEqual(expect.objectContaining({
        status: 'alive',
        health: 35,
        revive: null,
      }))
      expect(revivedSnapshot.events).toEqual(expect.arrayContaining([
        expect.objectContaining({
          kind: 'player-revived',
          player_id: 'online-1',
          reviver_player_id: 'teammate',
        }),
      ]))
    } finally {
      reviveGameplay.dispose()
    }

    const failureGameplay = await createWasmBevyGameplay()

    try {
      failureGameplay.registerPlayer('online-1', 'guest', [0, 0], {
        health: 0,
        maxHealth: 100,
      })

      const failedSnapshot = failureGameplay.stepTicks(1)

      expect(failedSnapshot.match_state).toEqual({
        lifecycle: 'ended',
        started_at_tick: 0,
        ended_at_tick: 1,
        result: {
          score: 0,
          wave_reached: 0,
          survival_ticks: 1,
          enemies_defeated: 0,
        },
      })
      expect(failedSnapshot.wave_state.phase).toBe('failed')
    } finally {
      failureGameplay.dispose()
    }
  })

  it('destroys breakable crates and exposes drops from TypeScript', async () => {
    const gameplay = await createWasmBevyGameplay()

    try {
      gameplay.registerPlayer('online-1', 'guest', [0, 0])
      gameplay.registerArenaObject({
        id: 'crate-1',
        kind: 'crate',
        position: [0.8, 0],
        size: [1, 1],
        solid: true,
        health: 20,
        maxHealth: 20,
      })
      gameplay.queuePlayerInput({
        playerId: 'online-1',
        inputSeq: 1,
        movement: [0, 0],
        aim: [1, 0],
        firing: true,
        switchWeapon: 'none',
      })

      const snapshot = gameplay.stepTicks(1)

      expect(snapshot.projectiles).toEqual([])
      expect(snapshot.arena_objects.find(arenaObject => arenaObject.id === 'crate-1')).toEqual(expect.objectContaining({
        status: 'destroyed',
        health: 0,
        solid: false,
      }))
      expect(snapshot.pickups).toContainEqual(expect.objectContaining({
        id: 'crate-1-loot',
        available: true,
      }))
      expect(snapshot.arena_objects.map(arenaObject => arenaObject.id)).toEqual(['crate-1'])
      expect(snapshot.events).toEqual(expect.arrayContaining([
        expect.objectContaining({
          kind: 'breakable-destroyed',
          entity_id: 'crate-1',
          spawned_entity_ids: [],
        }),
      ]))
    } finally {
      gameplay.dispose()
    }
  })

  it('exposes enemy defeat reward drops from TypeScript', async () => {
    const gameplay = await createWasmBevyGameplay()

    try {
      gameplay.registerPlayer('online-1', 'guest', [0, 0])

      let inputSeq = 1
      let rewardSnapshot = gameplay.snapshot()

      for (let enemyIndex = 1; enemyIndex <= 5; enemyIndex += 1) {
        gameplay.registerZombie({
          id: `zombie-${enemyIndex}`,
          kind: 'zombie',
          status: 'active',
          position: [1.3, 0],
          health: 20,
          maxHealth: 20,
          movementSpeed: 0,
        })
        gameplay.queuePlayerInput({
          playerId: 'online-1',
          inputSeq,
          movement: [0, 0],
          aim: [1, 0],
          firing: true,
          switchWeapon: 'none',
        })
        rewardSnapshot = gameplay.stepTicks(1)

        expect(rewardSnapshot.zombies.find(zombie => zombie.id === `zombie-${enemyIndex}`)).toEqual(
          expect.objectContaining({
            status: 'defeated',
            health: 0,
          }),
        )

        inputSeq += 1
        gameplay.queuePlayerInput({
          playerId: 'online-1',
          inputSeq,
          movement: [0, 0],
          aim: [1, 0],
          firing: false,
          switchWeapon: 'none',
        })

        if (enemyIndex < 5) {
          gameplay.stepTicks(18)
          inputSeq += 1
        }
      }

      expect(rewardSnapshot.enemy_defeat_count).toBe(5)
      expect(rewardSnapshot.pickups).toContainEqual(expect.objectContaining({
        id: 'zombie-5-drop',
        kind: 'ammo',
        amount: 12,
        available: true,
        position: [1.3, 0],
      }))

      inputSeq += 1
      gameplay.queuePlayerInput({
        playerId: 'online-1',
        inputSeq,
        movement: [1, 0],
        aim: [1, 0],
        firing: false,
        switchWeapon: 'none',
      })
      let collectedSnapshot = gameplay.snapshot()
      let collectionEvents = collectedSnapshot.events
      for (let tick = 0; tick < 12; tick += 1) {
        collectedSnapshot = gameplay.stepTicks(1)
        collectionEvents = collectionEvents.concat(collectedSnapshot.events)
        if (!collectedSnapshot.pickups.some(pickup => pickup.id === 'zombie-5-drop')) {
          break
        }
      }

      expect(collectedSnapshot.pickups.map(pickup => pickup.id)).not.toContain('zombie-5-drop')
      expect(collectionEvents).toEqual(expect.arrayContaining([
        expect.objectContaining({
          kind: 'pickup-collected',
          entity_id: 'zombie-5-drop',
          player_id: 'online-1',
        }),
      ]))
    } finally {
      gameplay.dispose()
    }
  })

  it('advances Bevy waves through later enemy mixes from TypeScript', async () => {
    const gameplay = await createWasmBevyGameplay()

    try {
      gameplay.registerArenaObject({
        id: 'entrance-east',
        kind: 'entrance',
        position: [6, 0],
        size: [0.8, 2],
        solid: false,
      })

      const firstSpawn = gameplay.stepTicks(1)
      expect(firstSpawn.wave_state).toEqual(expect.objectContaining({
        wave: 1,
        phase: 'spawning',
        budget: 6,
        spawned: 1,
      }))
      expect(firstSpawn.events).toEqual([
        expect.objectContaining({
          kind: 'wave-started',
          entity_id: 'wave-1',
        }),
      ])

      gameplay.registerZombie({
        id: 'wave-3-brute-5',
        kind: 'brute',
        status: 'spawning',
        position: [6, 0],
        waveNumber: 3,
      })
      const brute = gameplay.stepTicks(1).zombies.find(zombie => zombie.id === 'wave-3-brute-5')

      expect(brute).toEqual(expect.objectContaining({
        kind: 'brute',
        health: 140,
        max_health: 140,
        movement_speed: 1.15,
        contact_damage: 22,
        score_value: 75,
      }))
    } finally {
      gameplay.dispose()
    }
  })
})
