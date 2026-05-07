import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'

import { buildGameHudState, formatTicks } from '../app/game/hud'
import type { SimulationSnapshot } from '../app/game/simulation'

const baseSnapshot = {
  matchId: 'hud-test',
  snapshotSeq: 1,
  tick: 180,
  tickRate: 60,
  lifecycle: 'running',
  health: {
    metrics: {
      averageTickDurationMs: 2,
      worstTickDurationMs: 4,
      renderFrameRate: 60,
      dynamicBodyCount: 4,
      activeEnemyCount: 1,
      projectileCount: 0,
      gameplayDebrisCount: 0,
      peerCount: 0,
      outboundSnapshotRate: 0,
      lastOutboundSnapshotBytes: 0,
    },
    issues: [],
  },
  weaponDefinitions: {
    pistol: {
      cooldownTicks: 18,
      aimCueDistance: 2.2,
      spreadAngles: [0],
      fuseTicks: null,
      blastRadius: null,
    },
    shotgun: {
      cooldownTicks: 42,
      aimCueDistance: 1.45,
      spreadAngles: [-Math.PI / 12, -Math.PI / 24, 0, Math.PI / 24, Math.PI / 12],
      fuseTicks: null,
      blastRadius: null,
    },
    grenade: {
      cooldownTicks: 60,
      aimCueDistance: 3.2,
      spreadAngles: [0],
      fuseTicks: 90,
      blastRadius: 3,
    },
  },
  inputSeqByPlayer: { player1: 2 },
  match: {
    id: 'hud-test',
    lifecycle: 'running',
    wave: 2,
    waveState: {
      wave: 2,
      phase: 'spawning',
      budget: 8,
      spawned: 2,
      defeated: 1,
      activeEnemyCap: 6,
      spawnEveryTicks: 60,
      nextSpawnTick: 240,
      intermissionTicksRemaining: 0,
      entranceIndex: 0,
      entrances: [{ x: 0, y: -5 }],
    },
    score: 125,
    enemyDefeatCount: 1,
    startedAtTick: 0,
    pausedAtTick: null,
    endedAtTick: null,
    result: null,
  },
  players: [
    {
      id: 'player1',
      seat: 'player1',
      status: 'alive',
      position: { x: 0, y: 0 },
      velocity: { x: 0, y: 0 },
      knockbackVelocity: { x: 0, y: 0 },
      movementIntent: { x: 0, y: 0 },
      aimDirection: { x: 1, y: 0 },
      firing: false,
      currentWeapon: 'shotgun',
      weapons: {
        pistol: {
          available: true,
          ammo: null,
          cooldownTicksRemaining: 0,
        },
        shotgun: {
          available: true,
          ammo: 6,
          cooldownTicksRemaining: 0,
        },
        grenade: {
          available: true,
          ammo: 2,
          cooldownTicksRemaining: 0,
        },
      },
      health: 84,
      maxHealth: 100,
      revive: null,
      movementSpeed: 5.2,
      lastInputSeq: 2,
      lastInputTick: 3,
    },
    {
      id: 'player2',
      seat: 'player2',
      status: 'alive',
      position: { x: 1, y: 0 },
      velocity: { x: 0, y: 0 },
      knockbackVelocity: { x: 0, y: 0 },
      movementIntent: { x: 0, y: 0 },
      aimDirection: { x: -1, y: 0 },
      firing: false,
      currentWeapon: 'pistol',
      weapons: {
        pistol: {
          available: true,
          ammo: null,
          cooldownTicksRemaining: 0,
        },
        shotgun: {
          available: false,
          ammo: 0,
          cooldownTicksRemaining: 0,
        },
        grenade: {
          available: false,
          ammo: 0,
          cooldownTicksRemaining: 0,
        },
      },
      health: 100,
      maxHealth: 100,
      revive: null,
      movementSpeed: 5.2,
      lastInputSeq: 0,
      lastInputTick: null,
    },
  ],
  enemies: [
    {
      id: 'zombie-1',
      kind: 'zombie',
      status: 'active',
      waveNumber: 2,
      position: { x: 4, y: 0 },
      velocity: { x: -1, y: 0 },
      knockbackVelocity: { x: 0, y: 0 },
      health: 50,
      maxHealth: 50,
      movementSpeed: 2.4,
      contactDamage: 8,
      contactRadius: 0.7,
      attackCooldownTicks: 35,
      attackCooldownTicksRemaining: 0,
      contactKnockbackImpulse: 3,
      scoreValue: 25,
      targetPlayerId: 'player1',
    },
    {
      id: 'zombie-defeated',
      kind: 'zombie',
      status: 'defeated',
      waveNumber: 2,
      position: { x: -4, y: 0 },
      velocity: { x: 0, y: 0 },
      knockbackVelocity: { x: 0, y: 0 },
      health: 0,
      maxHealth: 50,
      movementSpeed: 2.4,
      contactDamage: 8,
      contactRadius: 0.7,
      attackCooldownTicks: 35,
      attackCooldownTicksRemaining: 0,
      contactKnockbackImpulse: 3,
      scoreValue: 25,
      targetPlayerId: null,
    },
  ],
  arenaObjects: [],
  projectiles: [],
  pickups: [],
} satisfies SimulationSnapshot

function makeSnapshot(overrides: Partial<SimulationSnapshot> = {}): SimulationSnapshot {
  const snapshot = structuredClone(baseSnapshot)

  return {
    ...snapshot,
    ...overrides,
    match: {
      ...snapshot.match,
      ...overrides.match,
    },
  }
}

describe('game HUD state mapping', () => {
  it('maps running combat state into player-facing HUD labels', () => {
    const hud = buildGameHudState(makeSnapshot())

    expect(hud.statusLabel).toBe('Fighting')
    expect(hud.waveLabel).toBe('Wave 2')
    expect(hud.scoreLabel).toBe('125')
    expect(hud.survivalTimeLabel).toBe('0:03')
    expect(hud.enemyPressure).toEqual({
      activeCount: 1,
      waveBudget: 8,
      remainingCount: 7,
      defeatedCount: 1,
      label: '1 threat',
      detailLabel: '7 left in wave',
    })
    expect(hud.localPlayer).toEqual(
      expect.objectContaining({
        label: 'Player 1',
        slotNumber: 1,
        healthPercent: 84,
        weaponKind: 'shotgun',
        weaponLabel: 'Shotgun',
        ammoLabel: '6 shells',
        weaponStatusLabel: 'Ready',
        weaponDetailLabel: 'Wide close-range blast',
        weaponReadinessPercent: 100,
        weaponReadinessTone: 'ready',
      }),
    )
    expect(hud.topActions).toEqual([{ action: 'pause', label: 'Pause', tone: 'secondary' }])
    expect(hud.flowPanel).toBeNull()
  })

  it('maps active players into scalable roster state with their own weapons', () => {
    const player3 = {
      ...baseSnapshot.players[0]!,
      id: 'player3' as const,
      seat: 'player3' as const,
      currentWeapon: 'grenade' as const,
      health: 62,
    }
    const player4 = {
      ...baseSnapshot.players[1]!,
      id: 'player4' as const,
      seat: 'player4' as const,
      currentWeapon: 'shotgun' as const,
      weapons: {
        ...baseSnapshot.players[1]!.weapons,
        shotgun: {
          available: true,
          ammo: 3,
          cooldownTicksRemaining: 0,
        },
      },
    }
    const player16 = {
      ...baseSnapshot.players[0]!,
      id: 'player16' as const,
      seat: 'player16' as const,
      currentWeapon: 'grenade' as const,
    }
    const hud = buildGameHudState(makeSnapshot({
      players: [
        ...baseSnapshot.players,
        player3,
        player4,
        player16,
      ],
    }))

    expect(hud.players.map(player => [player.id, player.slotNumber, player.weaponKind])).toEqual([
      ['player1', 1, 'shotgun'],
      ['player2', 2, 'pistol'],
      ['player3', 3, 'grenade'],
      ['player4', 4, 'shotgun'],
      ['player16', 16, 'grenade'],
    ])
    expect(hud.players.map(player => [player.id, player.weaponLabel, player.ammoLabel])).toEqual([
      ['player1', 'Shotgun', '6 shells'],
      ['player2', 'Pistol', 'Unlimited'],
      ['player3', 'Grenades', '2 throws'],
      ['player4', 'Shotgun', '3 shells'],
      ['player16', 'Grenades', '2 throws'],
    ])
  })

  it('maps selected weapon readiness without exposing cooldown ticks', () => {
    const recovering = buildGameHudState(makeSnapshot({
      players: baseSnapshot.players.map(player =>
        player.id === 'player1'
          ? {
              ...player,
              weapons: {
                ...player.weapons,
                shotgun: {
                  ...player.weapons.shotgun,
                  cooldownTicksRemaining: 21,
                },
              },
            }
          : player,
      ),
    }))
    const emptyGrenades = buildGameHudState(makeSnapshot({
      players: baseSnapshot.players.map(player =>
        player.id === 'player1'
          ? {
              ...player,
              currentWeapon: 'grenade',
              weapons: {
                ...player.weapons,
                grenade: {
                  ...player.weapons.grenade,
                  ammo: 0,
                },
              },
            }
          : player,
      ),
    }))

    expect(recovering.localPlayer).toEqual(expect.objectContaining({
      weaponStatusLabel: 'Recovering',
      weaponReadinessPercent: 50,
      weaponReadinessTone: 'recovering',
    }))
    expect(emptyGrenades.localPlayer).toEqual(expect.objectContaining({
      weaponLabel: 'Grenades',
      ammoLabel: '0 throws',
      weaponStatusLabel: 'Out of throws',
      weaponReadinessPercent: 0,
      weaponReadinessTone: 'empty',
    }))
    expect(collectHudCopy(recovering)).not.toMatch(/tick|cooldown/i)
  })

  it('maps revive progress into player-facing status without exposing simulation terms', () => {
    const reviving = buildGameHudState(makeSnapshot({
      players: baseSnapshot.players.map(player =>
        player.id === 'player2'
          ? {
              ...player,
              status: 'down',
              health: 0,
              revive: {
                reviverPlayerId: 'player1',
                progressTicks: 90,
                requiredTicks: 180,
                radius: 1.25,
                combatBlockRadius: 2.25,
                blockedByEnemyId: null,
              },
            }
          : player,
      ),
    }))
    const blocked = buildGameHudState(makeSnapshot({
      players: baseSnapshot.players.map(player =>
        player.id === 'player2'
          ? {
              ...player,
              status: 'down',
              health: 0,
              revive: {
                reviverPlayerId: null,
                progressTicks: 0,
                requiredTicks: 180,
                radius: 1.25,
                combatBlockRadius: 2.25,
                blockedByEnemyId: 'zombie-1',
              },
            }
          : player,
      ),
    }))
    const revivingPlayer = reviving.players.find(player => player.id === 'player2')
    const blockedPlayer = blocked.players.find(player => player.id === 'player2')

    expect(revivingPlayer).toEqual(expect.objectContaining({
      statusLabel: 'Reviving',
      reviveLabel: 'Hold position',
      reviveProgressPercent: 50,
      reviveTone: 'active',
    }))
    expect(blockedPlayer).toEqual(expect.objectContaining({
      statusLabel: 'Pinned down',
      reviveLabel: 'Clear enemies nearby',
      reviveProgressPercent: 0,
      reviveTone: 'blocked',
    }))
    expect(collectHudCopy(reviving)).not.toMatch(/tick|radius|simulation|snapshot|backend|server/i)
  })

  it('maps pause and lobby states to explicit match-flow actions', () => {
    const paused = buildGameHudState(makeSnapshot({
      lifecycle: 'paused',
      match: {
        ...baseSnapshot.match,
        lifecycle: 'paused',
        pausedAtTick: 180,
      },
    }))
    const lobby = buildGameHudState(makeSnapshot({
      lifecycle: 'lobby',
      tick: 0,
      match: {
        ...baseSnapshot.match,
        lifecycle: 'lobby',
        startedAtTick: null,
      },
    }))

    expect(paused.statusLabel).toBe('Paused')
    expect(paused.topActions).toEqual([])
    expect(paused.flowPanel?.actions.map(action => action.action)).toEqual(['resume', 'restart', 'end'])
    expect(lobby.flowPanel?.actions).toEqual([{ action: 'start', label: 'Enter Arena', tone: 'primary' }])
  })

  it('maps downed-player failure prompts and completed run results', () => {
    const failed = buildGameHudState(makeSnapshot({
      players: baseSnapshot.players.map(player => ({
        ...player,
        status: 'down',
        health: 0,
      })),
    }))
    const ended = buildGameHudState(makeSnapshot({
      lifecycle: 'ended',
      tick: 4500,
      players: baseSnapshot.players.map(player => ({
        ...player,
        status: 'down',
        health: 0,
      })),
      match: {
        ...baseSnapshot.match,
        lifecycle: 'ended',
        endedAtTick: 4500,
        result: {
          score: 425,
          waveReached: 4,
          survivalTicks: 4500,
          enemiesDefeated: 17,
        },
      },
    }))

    expect(failed.statusLabel).toBe('Everyone down')
    expect(failed.flowPanel?.kind).toBe('failure')
    expect(failed.flowPanel?.actions).toEqual([])
    expect(ended.statusLabel).toBe('Run over')
    expect(ended.flowPanel?.kind).toBe('failure')
    expect(ended.flowPanel?.resultStats).toEqual([
      { label: 'Score', value: '425' },
      { label: 'Wave', value: '4' },
      { label: 'Time', value: '1:15' },
      { label: 'Defeated', value: '17' },
    ])
    expect(ended.flowPanel?.actions.map(action => action.action)).toEqual(['restart'])
  })

  it('maps manual match end separately from an everyone-down result', () => {
    const ended = buildGameHudState(makeSnapshot({
      lifecycle: 'ended',
      tick: 360,
      match: {
        ...baseSnapshot.match,
        lifecycle: 'ended',
        endedAtTick: 360,
        result: {
          score: 125,
          waveReached: 2,
          survivalTicks: 360,
          enemiesDefeated: 1,
        },
      },
    }))

    expect(ended.flowPanel).toEqual(expect.objectContaining({
      kind: 'ended',
      badgeLabel: 'Run result',
      title: 'Run ended',
      body: 'The run is recorded.',
    }))
  })

  it('keeps HUD copy in player language', () => {
    const hudCopy = collectHudCopy(buildGameHudState(makeSnapshot({
      lifecycle: 'paused',
      match: {
        ...baseSnapshot.match,
        lifecycle: 'paused',
      },
    })))

    expect(hudCopy).not.toMatch(/webrtc|signaling|durable object|backend|server|snapshot|lifecycle/i)
  })

  it('surfaces host pressure in player-facing language', () => {
    const hud = buildGameHudState(makeSnapshot({
      health: {
        ...baseSnapshot.health,
        issues: [
          {
            kind: 'slow-simulation',
            severity: 'warning',
            metric: 8,
            budget: 6,
          },
        ],
      },
    }))

    expect(hud.roomHealth).toEqual({
      visible: true,
      tone: 'warning',
      title: 'Host under pressure',
      detail: 'This browser is struggling to keep the room smooth.',
    })
    expect(collectHudCopy(hud)).not.toMatch(/webrtc|signaling|durable object|backend|server|snapshot|tick|fps/i)
  })

  it('formats simulation ticks as run time', () => {
    expect(formatTicks(0, 60)).toBe('0:00')
    expect(formatTicks(3661, 60)).toBe('1:01')
  })

  it('renders lifecycle actions through the HUD overlay component', async () => {
    const component = await readFile(
      new URL('../app/components/game/hud/GameHudOverlay.vue', import.meta.url),
      'utf8',
    )

    expect(component).toContain('(event: GameHudAction): void')
    expect(component).toContain('emit(action)')
    expect(component).toContain('state.flowPanel.badgeLabel')
    expect(component).toContain('grid-cols-8')
    expect(component).toContain('characterIconSrc')
    expect(component).toContain('weaponIconSrc')
    expect(component).toContain('state.players')
    expect(component).toContain('Readiness')
    expect(component).toContain('weaponReadinessPercent')
    expect(component).toContain('reviveProgressPercent')
    expect(component).toContain('Smoothness')
    expect(component).not.toContain('state.localPlayer.weaponLabel')
    expect(component).not.toContain('Weapon\\n')
    expect(component).not.toContain('Match flow')
    expect(component).not.toContain('Room health')
  })
})

function collectHudCopy(hud: ReturnType<typeof buildGameHudState>): string {
  const copy = [
    hud.statusLabel,
    hud.waveLabel,
    hud.scoreLabel,
    hud.survivalTimeLabel,
    hud.enemyPressure.label,
    hud.enemyPressure.detailLabel,
    ...hud.topActions.flatMap(action => [action.label]),
    ...hud.players.flatMap(player => [
      player.label,
      player.statusLabel,
      player.weaponLabel,
      player.ammoLabel,
      player.weaponStatusLabel,
      player.weaponDetailLabel,
      player.reviveLabel ?? '',
    ]),
  ]

  if (hud.roomHealth.visible) {
    copy.push(hud.roomHealth.title, hud.roomHealth.detail)
  }

  if (hud.flowPanel) {
    copy.push(
      hud.flowPanel.badgeLabel,
      hud.flowPanel.title,
      hud.flowPanel.body,
      ...hud.flowPanel.actions.flatMap(action => [action.label]),
      ...hud.flowPanel.resultStats.flatMap(stat => [stat.label, stat.value]),
    )
  }

  return copy.join('\n')
}
