import { describe, expect, it } from 'vitest'

import { GAME_ASSET_ALIASES } from '../app/game/assets/manifest'
import {
  buildGameRenderFrame,
  collectRenderEffectsFromEvents,
  GameRenderFrameBuffer,
  normalizeGameRenderViewport,
} from '../app/game/rendering'
import { createLocalPlayableSimulationConfig } from '../app/game/runtime'
import {
  createGameSimulation,
  SIMULATION_FIXED_DELTA_MS,
  type GameSimulationConfig,
  type SimulationEvent,
} from '../app/game/simulation'

const renderConfig = {
  matchId: 'render-test',
  players: [
    {
      id: 'player1',
      seat: 'player1',
      position: { x: 0, y: 0 },
      movementSpeed: 60,
    },
    {
      id: 'player2',
      seat: 'player2',
      position: { x: 2, y: 0 },
      aimDirection: { x: -1, y: 0 },
    },
  ],
  enemies: [
    {
      id: 'zombie-1',
      kind: 'zombie',
      position: { x: 4, y: -1 },
    },
    {
      id: 'brute-1',
      kind: 'brute',
      position: { x: -4, y: 2 },
    },
  ],
  arenaObjects: [
    {
      id: 'wall-north',
      kind: 'wall',
      position: { x: 0, y: -5 },
      size: { x: 12, y: 1 },
      solid: true,
    },
    {
      id: 'crate-1',
      kind: 'crate',
      position: { x: 1, y: 2 },
      size: { x: 1, y: 1 },
      solid: true,
    },
    {
      id: 'barrel-1',
      kind: 'barrel',
      position: { x: -2, y: -1 },
      size: { x: 1, y: 1 },
      solid: true,
    },
  ],
  projectiles: [
    {
      id: 'round-1',
      kind: 'pistol-round',
      ownerPlayerId: 'player1',
      position: { x: 1.5, y: -0.2 },
      velocity: { x: 1, y: 0 },
      damage: 10,
      knockbackImpulse: 0,
      lifetimeTicks: 30,
    },
  ],
  pickups: [
    {
      id: 'health-1',
      kind: 'health',
      position: { x: 3, y: 3 },
      amount: 25,
    },
  ],
} satisfies GameSimulationConfig

describe('game render frame mapping', () => {
  it('maps simulation snapshots to renderable asset-backed entities', async () => {
    const snapshot = (await createGameSimulation(renderConfig)).snapshot()
    const frame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerId: 'player1',
    })
    const aliasesById = new Map(frame.entities.map(entity => [entity.id, entity.assetAlias]))

    expect(aliasesById.get('arena-floor')).toBe(GAME_ASSET_ALIASES.arenaFloorTile)
    expect(aliasesById.get('player:player1')).toBe(GAME_ASSET_ALIASES.playerHost)
    expect(aliasesById.get('player:player2')).toBe(GAME_ASSET_ALIASES.playerGuest)
    expect(aliasesById.get('enemy:zombie-1')).toBe(GAME_ASSET_ALIASES.enemyZombie)
    expect(aliasesById.get('enemy:brute-1')).toBe(GAME_ASSET_ALIASES.enemyBrute)
    expect(aliasesById.get('projectile:round-1')).toBe(GAME_ASSET_ALIASES.projectilePistolRound)
    expect(aliasesById.get('pickup:health-1')).toBe(GAME_ASSET_ALIASES.pickupHealth)
    expect(aliasesById.get('arena-object:wall-north')).toBe(GAME_ASSET_ALIASES.arenaWallBlock)
    expect(aliasesById.get('arena-object:crate-1')).toBe(GAME_ASSET_ALIASES.breakableCrate)
    expect(aliasesById.get('arena-object:barrel-1')).toBe(GAME_ASSET_ALIASES.breakableBarrel)
    expect(aliasesById.get('effect:projectile-trail:round-1')).toBe(GAME_ASSET_ALIASES.effectHitSpark)
    expect(aliasesById.get('ui:aim:player1')).toBe(GAME_ASSET_ALIASES.uiAimReticle)
  })

  it('derives camera framing from viewport size without mutating snapshots', async () => {
    const snapshot = (await createGameSimulation(renderConfig)).snapshot()
    const serializedSnapshot = JSON.stringify(snapshot)
    const desktopFrame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerId: 'player2',
    })
    const mobileFrame = buildGameRenderFrame(snapshot, {
      viewport: { width: 390, height: 620 },
      localPlayerId: 'player2',
    })
    const targetFrame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      cameraTarget: { x: 3, y: -2 },
    })

    expect(desktopFrame.camera.position).toEqual({ x: 2, y: 0 })
    expect(mobileFrame.camera.position).toEqual({ x: 2, y: 0 })
    expect(mobileFrame.camera.scale).toBeLessThan(desktopFrame.camera.scale)
    expect(mobileFrame.camera.viewport).toEqual({ width: 390, height: 620 })
    expect(targetFrame.camera.position).toEqual({ x: 3, y: -2 })
    expect(JSON.stringify(snapshot)).toBe(serializedSnapshot)
  })

  it('frames the enlarged local arena on desktop and mobile viewports', async () => {
    const snapshot = (await createGameSimulation(createLocalPlayableSimulationConfig())).snapshot()
    const desktopFrame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerId: 'player1',
    })
    const mobileFrame = buildGameRenderFrame(snapshot, {
      viewport: { width: 390, height: 620 },
      localPlayerId: 'player1',
    })
    const floor = desktopFrame.entities.find(entity => entity.id === 'arena-floor')

    expect(floor?.size).toEqual({ x: 30.2, y: 20.2 })
    expect(desktopFrame.camera.scale).toBeLessThan(0.7)
    expect(mobileFrame.camera.scale).toBeLessThan(desktopFrame.camera.scale)
    expect(mobileFrame.camera.viewport).toEqual({ width: 390, height: 620 })
  })

  it('normalizes invalid render viewport sizes before camera and resize use', async () => {
    const snapshot = (await createGameSimulation(renderConfig)).snapshot()
    const frame = buildGameRenderFrame(snapshot, {
      viewport: { width: 0, height: 480.6 },
      localPlayerId: 'player1',
    })

    expect(normalizeGameRenderViewport({ width: -20, height: 320.4 })).toEqual({ width: 1, height: 320 })
    expect(frame.camera.viewport).toEqual({ width: 1, height: 481 })
  })
})

describe('game render interpolation and effects', () => {
  it('interpolates between simulation snapshots without changing authoritative state', async () => {
    const firstSnapshot = (await createGameSimulation(renderConfig)).snapshot()
    const secondSnapshot = structuredClone(firstSnapshot)
    secondSnapshot.snapshotSeq = 2
    secondSnapshot.tick = 1
    secondSnapshot.players[0] = {
      ...secondSnapshot.players[0]!,
      position: { x: 10, y: 0 },
    }

    const serializedSecondSnapshot = JSON.stringify(secondSnapshot)
    const buffer = new GameRenderFrameBuffer()

    buffer.updateSnapshot(firstSnapshot, 0)
    buffer.updateSnapshot(secondSnapshot, 100)

    const frame = buffer.readFrame({
      viewport: { width: 1280, height: 720 },
      localPlayerId: 'player1',
      nowMs: 100 + SIMULATION_FIXED_DELTA_MS / 2,
    })
    const player = frame.entities.find(entity => entity.id === 'player:player1')

    expect(player?.position.x).toBeCloseTo(5)
    expect(JSON.stringify(secondSnapshot)).toBe(serializedSecondSnapshot)
  })

  it('turns simulation gameplay events into transient render effects', async () => {
    const snapshot = (await createGameSimulation(renderConfig)).snapshot()
    const events: SimulationEvent[] = [
      {
        seq: 14,
        tick: 4,
        kind: 'explosion',
        entityId: 'barrel-1',
        position: { x: 7, y: 8 },
      },
    ]
    const effects = collectRenderEffectsFromEvents(events, snapshot, 500)
    const frame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      effects,
      nowMs: 620,
    })
    const effect = frame.entities.find(entity => entity.id === 'effect:14:explosion')

    expect(effects).toEqual([
      expect.objectContaining({
        kind: 'explosion',
        position: { x: 7, y: 8 },
      }),
    ])
    expect(effect).toEqual(
      expect.objectContaining({
        assetAlias: GAME_ASSET_ALIASES.effectExplosionCore,
        position: { x: 7, y: 8 },
      }),
    )
  })
})
