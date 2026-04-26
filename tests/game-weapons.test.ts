import { describe, expect, it } from 'vitest'

import {
  createGameSimulation,
  type GameSimulationConfig,
  type SimulationPlayerRegistration,
  type SimulationWeaponKind,
  type SimulationWeaponSwitchIntent,
} from '../app/game/simulation'

const playerWeapons = {
  shotgun: {
    available: true,
    ammo: 6,
  },
  grenade: {
    available: true,
    ammo: 2,
  },
} satisfies SimulationPlayerRegistration['weapons']

const EXPECTED_PISTOL_KNOCKBACK = 0.18 * 24 * 2.2
const EXPECTED_SHOTGUN_PELLET_KNOCKBACK = 0.7 * 22 * 2.2
const EXPECTED_GRENADE_KNOCKBACK = 6.1 * 9 * 2.2

function weaponConfig(currentWeapon: SimulationWeaponKind = 'pistol'): GameSimulationConfig {
  return {
    matchId: `weapon-${currentWeapon}`,
    players: [
      {
        id: 'player1',
        seat: 'player1',
        position: { x: 0, y: 0 },
        currentWeapon,
        weapons: playerWeapons,
      },
    ],
  }
}

function fireCommand(
  inputSeq: number,
  switchWeapon: SimulationWeaponSwitchIntent = 'none',
) {
  return {
    kind: 'player-input' as const,
    playerId: 'player1' as const,
    inputSeq,
    movement: { x: 0, y: 0 },
    aim: { x: 1, y: 0 },
    firing: true,
    switchWeapon,
  }
}

describe('game simulation weapon state', () => {
  it('starts players with pistol state and switches only to available weapons', async () => {
    const simulation = await createGameSimulation({
      ...weaponConfig(),
      players: [
        {
          ...weaponConfig().players![0]!,
          weapons: {
            shotgun: {
              available: true,
              ammo: 3,
            },
          },
        },
      ],
    })

    simulation.start()
    simulation.queueCommand(fireCommand(1, 'grenade'))
    simulation.stepTicks(1)

    expect(simulation.snapshot().players[0]).toEqual(
      expect.objectContaining({
        currentWeapon: 'pistol',
        weapons: expect.objectContaining({
          pistol: {
            available: true,
            ammo: null,
            cooldownTicksRemaining: 12,
          },
          shotgun: {
            available: true,
            ammo: 3,
            cooldownTicksRemaining: 0,
          },
        }),
      }),
    )

    simulation.queueCommand(fireCommand(2, 'next'))
    simulation.stepTicks(1)

    const player = simulation.snapshot().players[0]

    expect(player?.currentWeapon).toBe('shotgun')
    expect(player?.weapons.shotgun.ammo).toBe(2)
    expect(player?.weapons.shotgun.cooldownTicksRemaining).toBe(42)
  })

  it('fires pistol rounds with unlimited ammo and cadence cooldown', async () => {
    const simulation = await createGameSimulation(weaponConfig())

    simulation.start()
    simulation.queueCommand(fireCommand(1))

    const firstStep = simulation.stepTicks(1)
    let snapshot = simulation.snapshot()

    expect(firstStep.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'weapon-fired',
          playerId: 'player1',
          entityId: 'pistol',
        }),
      ]),
    )
    expect(snapshot.players[0]?.weapons.pistol).toEqual({
      available: true,
      ammo: null,
      cooldownTicksRemaining: 12,
    })
    expect(snapshot.projectiles.filter(projectile => projectile.kind === 'pistol-round')).toHaveLength(1)
    expect(snapshot.projectiles.find(projectile => projectile.kind === 'pistol-round')?.knockbackImpulse)
      .toBeCloseTo(EXPECTED_PISTOL_KNOCKBACK)

    simulation.stepTicks(11)
    snapshot = simulation.snapshot()

    expect(snapshot.projectiles.filter(projectile => projectile.kind === 'pistol-round')).toHaveLength(1)

    simulation.stepTicks(1)
    snapshot = simulation.snapshot()

    expect(snapshot.projectiles.filter(projectile => projectile.kind === 'pistol-round')).toHaveLength(2)
  })

  it('applies light mass-derived pistol pushback to enemies', async () => {
    const simulation = await createGameSimulation({
      ...weaponConfig(),
      enemies: [
        {
          id: 'zombie-1',
          kind: 'zombie',
          position: { x: 2, y: 0 },
          health: 100,
          maxHealth: 100,
        },
      ],
    })

    simulation.start()
    simulation.queueCommand(fireCommand(1))
    simulation.stepTicks(6)

    const enemy = simulation.snapshot().enemies.find(candidate => candidate.id === 'zombie-1')

    expect(enemy?.health).toBe(80)
    expect(enemy?.knockbackVelocity.x).toBeGreaterThan(0)
    expect(enemy?.knockbackVelocity.x).toBeLessThan(EXPECTED_SHOTGUN_PELLET_KNOCKBACK)
  })

  it('spends shotgun ammo and applies close-range projectile damage and knockback', async () => {
    const simulation = await createGameSimulation({
      ...weaponConfig('shotgun'),
      enemies: [
        {
          id: 'zombie-1',
          kind: 'zombie',
          position: { x: 2, y: 0 },
          health: 100,
          maxHealth: 100,
        },
      ],
    })

    simulation.start()
    simulation.queueCommand(fireCommand(1))
    simulation.stepTicks(6)

    const snapshot = simulation.snapshot()
    const player = snapshot.players[0]
    const enemy = snapshot.enemies.find(candidate => candidate.id === 'zombie-1')

    expect(player?.weapons.shotgun.ammo).toBe(5)
    expect(player?.weapons.shotgun.cooldownTicksRemaining).toBeGreaterThan(0)
    expect(enemy?.health).toBeLessThan(100)
    expect(enemy?.knockbackVelocity.x).toBeGreaterThan(0)
  })

  it('publishes shotgun spread and grenade blast affordances in authoritative snapshots', async () => {
    const shotgunSimulation = await createGameSimulation(weaponConfig('shotgun'))

    shotgunSimulation.start()
    shotgunSimulation.queueCommand(fireCommand(1))
    shotgunSimulation.stepTicks(1)

    const shotgunSnapshot = shotgunSimulation.snapshot()
    const shotgunPellets = shotgunSnapshot.projectiles
      .filter(projectile => projectile.kind === 'shotgun-pellet')
    const pelletAngles = shotgunPellets
      .map(projectile => Math.atan2(projectile.velocity.y, projectile.velocity.x))

    expect(shotgunSnapshot.weaponDefinitions.shotgun).toEqual({
      cooldownTicks: 42,
      aimCueDistance: 1.45,
      spreadAngles: [-Math.PI / 8, -Math.PI / 16, 0, Math.PI / 16, Math.PI / 8],
      fuseTicks: null,
      blastRadius: null,
    })
    expect(pelletAngles).toHaveLength(5)
    expect(pelletAngles[0]).toBeCloseTo(-Math.PI / 8)
    expect(pelletAngles[2]).toBeCloseTo(0)
    expect(pelletAngles[4]).toBeCloseTo(Math.PI / 8)
    expect(shotgunPellets.map(projectile => projectile.knockbackImpulse)).toHaveLength(5)
    for (const pellet of shotgunPellets) {
      expect(pellet.knockbackImpulse).toBeCloseTo(EXPECTED_SHOTGUN_PELLET_KNOCKBACK)
    }

    const grenadeSimulation = await createGameSimulation(weaponConfig('grenade'))

    grenadeSimulation.start()
    grenadeSimulation.queueCommand(fireCommand(1))
    grenadeSimulation.stepTicks(1)

    const grenadeSnapshot = grenadeSimulation.snapshot()
    const grenade = grenadeSnapshot.projectiles.find(projectile => projectile.kind === 'grenade')

    expect(grenadeSnapshot.weaponDefinitions.grenade).toEqual({
      cooldownTicks: 60,
      aimCueDistance: 3.2,
      spreadAngles: [0],
      fuseTicks: 90,
      blastRadius: 3,
    })
    expect(grenade).toEqual(expect.objectContaining({
      blastRadius: 3,
      lifetimeTicks: 90,
    }))
    expect(grenade?.knockbackImpulse).toBeCloseTo(EXPECTED_GRENADE_KNOCKBACK)
  })

  it('spends grenade uses and resolves delayed area damage through explosion events', async () => {
    const simulation = await createGameSimulation({
      ...weaponConfig('grenade'),
      enemies: [
        {
          id: 'brute-1',
          kind: 'brute',
          position: { x: 13.5, y: 0 },
          health: 120,
          maxHealth: 120,
        },
      ],
    })

    simulation.start()
    simulation.queueCommand(fireCommand(1))
    simulation.stepTicks(1)
    simulation.queueCommand({
      ...fireCommand(2),
      firing: false,
    })
    simulation.stepTicks(89)

    const snapshot = simulation.snapshot()
    const enemy = snapshot.enemies.find(candidate => candidate.id === 'brute-1')
    const explosion = simulation.inspect().events.find(event => event.kind === 'explosion')

    expect(snapshot.players[0]?.weapons.grenade.ammo).toBe(1)
    expect(snapshot.projectiles.filter(projectile => projectile.kind === 'grenade')).toHaveLength(0)
    expect(enemy?.health).toBeLessThan(120)
    expect(enemy?.knockbackVelocity.x).toBeGreaterThan(0)
    expect(explosion).toEqual(
      expect.objectContaining({
        kind: 'explosion',
        affectedEntityIds: expect.arrayContaining(['brute-1']),
      }),
    )
  })

  it('collects weapon and ammo pickups into authoritative player weapon state', async () => {
    const simulation = await createGameSimulation({
      matchId: 'pickup-weapons',
      players: [
        {
          id: 'player1',
          seat: 'player1',
          position: { x: 0, y: 0 },
          health: 80,
        },
      ],
      pickups: [
        {
          id: 'grenades-1',
          kind: 'grenades',
          position: { x: 0, y: 0 },
          amount: 2,
        },
        {
          id: 'health-1',
          kind: 'health',
          position: { x: 0, y: 0 },
          amount: 15,
        },
        {
          id: 'shotgun-1',
          kind: 'shotgun',
          position: { x: 0, y: 0 },
          amount: 6,
        },
      ],
    })

    simulation.start()
    simulation.stepTicks(1)

    let player = simulation.snapshot().players[0]

    expect(player?.health).toBe(95)
    expect(player?.weapons.shotgun).toEqual({
      available: true,
      ammo: 6,
      cooldownTicksRemaining: 0,
    })
    expect(player?.weapons.grenade).toEqual({
      available: true,
      ammo: 2,
      cooldownTicksRemaining: 0,
    })

    simulation.registerPickup({
      id: 'ammo-1',
      kind: 'ammo',
      position: { x: 0, y: 0 },
      amount: 12,
    })
    simulation.stepTicks(1)
    player = simulation.snapshot().players[0]

    expect(player?.weapons.shotgun.ammo).toBe(18)
    expect(player?.weapons.grenade.ammo).toBe(4)
  })

  it('rejects invalid player input commands before they enter the queue', async () => {
    const simulation = await createGameSimulation(weaponConfig())

    expect(() => {
      simulation.queueCommand({
        ...fireCommand(1),
        aim: { x: Number.NaN, y: 0 },
      })
    }).toThrow('Player input aim vector must contain finite numbers.')

    expect(() => {
      simulation.queueCommand({
        ...fireCommand(1),
        switchWeapon: 'laser',
      } as Parameters<typeof simulation.queueCommand>[0])
    }).toThrow('Unknown weapon switch intent laser.')
  })
})
