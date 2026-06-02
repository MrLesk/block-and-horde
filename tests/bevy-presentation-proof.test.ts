import { describe, expect, it, vi } from 'vitest'

import {
  createBevyGameSceneRenderer,
  createBevyGameSimulation,
  createBevyPresentationProofRenderer,
  createWasmBevyPresentationProof,
  type BevyPresentationArenaObjectSnapshot,
  type BevyPresentationProofSprite,
} from '../app/game/bevy-core'
import type { GameSimulationConfig, SimulationEvent, SimulationSnapshot } from '../app/game/simulation'
import { createLocalPlayableSimulationConfig } from '../app/game/runtime'
import { simulationSnapshot } from './helpers/simulation-fixtures'

describe('Bevy presentation proof', () => {
  it('exposes Bevy-owned frame lifecycle and committed game asset references', async () => {
    const proof = await createWasmBevyPresentationProof({ width: 320, height: 180 })

    try {
      proof.setArenaObjects(localArenaPresentationObjects())
      const firstFrame = proof.renderFrame()
      const assetPaths = firstFrame.assets.map(asset => asset.path)
      const assetIds = firstFrame.assets.map(asset => asset.id)

      expect(firstFrame).toEqual(expect.objectContaining({
        frame: 1,
        canvas_width: 320,
        canvas_height: 180,
        focused: true,
        destroyed: false,
        background_color: '#080a08',
        world_half_extent: 18,
        tile_size: 2.5,
      }))
      expect(assetPaths).toEqual(expect.arrayContaining([
        '/assets/game/v1/arena/floor-tile.png',
        '/assets/game/v1/arena/floor-tile-cracked.png',
        '/assets/game/v1/arena/floor-tile-scorched.png',
        '/assets/game/v1/arena/floor-tile-worn.png',
        '/assets/game/v1/arena/wall-block.png',
        '/assets/game/v1/arena/wall-corner.png',
        '/assets/game/v1/arena/entrance-marker.png',
        '/assets/game/v1/arena/spawn-marker.png',
        '/assets/game/v1/arena/buildable-wall.png',
        '/assets/game/v1/arena/floor-crack.png',
        '/assets/game/v1/arena/scorch-mark.png',
        '/assets/game/v1/breakables/crate.png',
        '/assets/game/v1/breakables/barrel.png',
        '/assets/game/v1/breakables/placed-barrel.png',
        '/assets/game/v1/characters/player-p01-east.png',
        '/assets/game/v1/characters/player-p16-north.png',
        '/assets/game/v1/characters/enemy-zombie-west.png',
        '/assets/game/v1/characters/enemy-brute-east.png',
        '/assets/game/v1/characters/enemy-runner-south.png',
        '/assets/game/v1/projectiles/pistol-round.png',
        '/assets/game/v1/projectiles/shotgun-pellet.png',
        '/assets/game/v1/projectiles/grenade.png',
        '/assets/game/v1/pickups/health.png',
        '/assets/game/v1/effects/muzzle-flash.png',
        '/assets/game/v1/effects/explosion-core.png',
        '/assets/game/v1/ui/local-player-marker.png',
        '/assets/game/v1/ui/remote-player-marker.png',
        '/assets/game/v1/ui/player-nameplate.png',
        '/assets/game/v1/ui/health-bar.png',
        '/assets/game/v1/ui/ammo-pips.png',
      ]))
      expect(assetIds).toEqual(expect.arrayContaining([
        'player.p01.east',
        'player.p16.north',
        'player.host.east',
        'player.guest.east',
        'enemy.zombie.west',
        'enemy.brute.east',
        'enemy.runner.south',
        'projectile.pistol-round',
        'projectile.shotgun-pellet',
        'projectile.grenade',
        'pickup.health',
        'effect.hit-spark',
        'ui.downed-marker',
      ]))
      expect(new Set(assetIds).size).toBe(assetIds.length)
      expect(firstFrame.tiles).toHaveLength(196)
      expect(new Set(firstFrame.tiles.map(tile => tile.asset_id))).toEqual(new Set([
        'floor',
        'floor-cracked',
        'floor-scorched',
        'floor-worn',
      ]))
      expect(firstFrame.floor_decals.map(sprite => sprite.asset_id)).toEqual([
        'floor-crack',
        'floor-crack',
        'scorch-mark',
        'scorch-mark',
      ])
      expect(firstFrame.static_props.map(sprite => sprite.asset_id)).toEqual([
        'wall-corner',
        'wall-corner',
        'wall-corner',
        'wall-corner',
      ])
      expect(new Map(firstFrame.arena_objects.map(sprite => [sprite.id, sprite.asset_id]))).toEqual(new Map([
        ['arena-object:entrance-north', 'entrance-marker'],
        ['arena-object:entrance-west', 'entrance-marker'],
        ['arena-object:spawn-center', 'spawn-marker'],
        ['arena-object:wall-north-west', 'wall-block'],
        ['arena-object:wall-north-east', 'wall-block'],
        ['arena-object:crate-north-center', 'crate'],
        ['arena-object:barrel-northwest', 'barrel'],
        ['arena-object:crate-mid-west', 'crate'],
        ['arena-object:wall-west-north', 'wall-block'],
        ['arena-object:wall-east-north', 'wall-block'],
        ['arena-object:crate-mid-east', 'crate'],
        ['arena-object:barrel-northeast', 'barrel'],
        ['arena-object:wall-west-south', 'wall-block'],
        ['arena-object:wall-east-south', 'wall-block'],
        ['arena-object:barrel-southwest', 'barrel'],
        ['arena-object:crate-south-center', 'crate'],
        ['arena-object:wall-south-west', 'wall-block'],
        ['arena-object:wall-south-east', 'wall-block'],
        ['arena-object:barrel-southeast', 'barrel'],
        ['arena-object:entrance-east', 'entrance-marker'],
        ['arena-object:entrance-south', 'entrance-marker'],
      ]))

      proof.resize(640, 360)
      proof.setFocused(false)

      const resizedFrame = proof.renderFrame()

      expect(resizedFrame.canvas_width).toBe(640)
      expect(resizedFrame.canvas_height).toBe(360)
      expect(resizedFrame.focused).toBe(false)
      expect(resizedFrame.frame).toBe(2)
      expect(terrainSignature(resizedFrame)).toEqual(terrainSignature(firstFrame))
    } finally {
      proof.destroy()
    }

    expect(() => proof.renderFrame()).toThrow('Bevy presentation proof is destroyed.')
  })

  it('mounts, draws a nonblank canvas, resizes, tracks focus, and destroys cleanly', async () => {
    const fillRect = vi.fn()
    const drawImage = vi.fn()
    const fillText = vi.fn()
    const context = {
      fillStyle: '',
      font: '',
      globalAlpha: 1,
      textAlign: 'start',
      textBaseline: 'alphabetic',
      fillRect,
      drawImage,
      fillText,
      rotate: vi.fn(),
      setTransform: vi.fn(),
      translate: vi.fn(),
    } as unknown as CanvasRenderingContext2D
    const remove = vi.fn()
    const canvas = {
      className: '',
      dataset: {},
      width: 0,
      height: 0,
      getContext: vi.fn(() => context),
      remove,
    } as unknown as HTMLCanvasElement
    const appendChild = vi.fn()
    const container = {
      clientWidth: 320,
      clientHeight: 180,
      appendChild,
    } as unknown as HTMLElement
    const loadedAssetPaths: string[] = []
    const fakeImage = { width: 32, height: 32 } as unknown as CanvasImageSource

    const renderer = await createBevyPresentationProofRenderer(container, {
      createCanvas: () => canvas,
      loadImage: async (asset) => {
        loadedAssetPaths.push(asset.path)
        return fakeImage
      },
    })

    expect(appendChild).toHaveBeenCalledWith(canvas)
    expect(canvas.className).toBe('block h-full w-full')
    expect(canvas.dataset.bevyPresentationProof).toBe('true')
    expect(canvas.width).toBe(320)
    expect(canvas.height).toBe(180)
    expect(loadedAssetPaths).toContain('/assets/game/v1/arena/floor-tile.png')
    expect(loadedAssetPaths).toContain('/assets/game/v1/arena/wall-corner.png')
    expect(loadedAssetPaths).toContain('/assets/game/v1/breakables/placed-barrel.png')
    expect(loadedAssetPaths).toContain('/assets/game/v1/characters/player-p01-east.png')
    expect(loadedAssetPaths).toContain('/assets/game/v1/ui/player-nameplate.png')
    expect(fillRect).toHaveBeenCalledWith(0, 0, 320, 180)
    expect(drawImage).toHaveBeenCalled()

    const combatFrame = renderer.setCombatSnapshot(combatPresentationSnapshot(), {
      localPlayerIds: ['player1'],
      playerLabels: { player1: 'P1' },
      events: combatPresentationEvents().slice(0, 2),
    })

    expect(combatFrame.combat_sprites.length).toBeGreaterThan(0)
    expect(combatFrame.combat_sprites).toContainEqual(expect.objectContaining({
      id: 'ui:nameplate:player1',
      label: 'P1',
    }))
    expect(combatFrame.combat_sprites).toContainEqual(expect.objectContaining({
      id: 'ui:health:player1',
      progress: 0.75,
    }))
    expect(fillText).toHaveBeenCalledWith('P1', expect.any(Number), expect.any(Number))

    const resizedFrame = renderer.resize({ width: 640, height: 360 })

    expect(canvas.width).toBe(640)
    expect(canvas.height).toBe(360)
    expect(resizedFrame.canvas_width).toBe(640)
    expect(resizedFrame.canvas_height).toBe(360)

    const blurredFrame = renderer.setFocused(false)

    expect(blurredFrame.focused).toBe(false)

    renderer.destroy()

    expect(remove).toHaveBeenCalledTimes(1)
    expect(() => renderer.renderFrame()).toThrow('Bevy presentation proof renderer is destroyed.')
  })

  it('maps buildable props from arena object snapshots without mutating gameplay state', async () => {
    const simulation = await createBevyGameSimulation(createLocalPlayableSimulationConfig(['player1']))
    const proof = await createWasmBevyPresentationProof({ width: 512, height: 512 })

    try {
      simulation.start()
      simulation.registerArenaObject({
        id: 'player1-wall-build-1-1',
        kind: 'wall',
        position: { x: 2, y: 0 },
        size: { x: 0.9, y: 0.9 },
        solid: true,
      })
      simulation.registerArenaObject({
        id: 'player1-barrel-build-2-1',
        kind: 'barrel',
        position: { x: -2, y: 0 },
        size: { x: 0.8, y: 0.8 },
        solid: true,
      })

      const beforeSnapshot = simulation.snapshot()

      proof.setArenaObjects(beforeSnapshot.arenaObjects)
      proof.setCombatSnapshot(beforeSnapshot, {
        events: [{
          seq: 1,
          tick: beforeSnapshot.tick,
          kind: 'weapon-fired',
          playerId: 'player1',
          entityId: 'pistol',
        }],
        localPlayerIds: ['player1'],
      })
      const frame = proof.renderFrame()
      const afterSnapshot = simulation.snapshot()
      const arenaSprites = new Map(frame.arena_objects.map(sprite => [sprite.id, sprite]))

      expect(frame.combat_sprites).toContainEqual(expect.objectContaining({
        id: 'player:player1',
        kind: 'player',
      }))
      expect(frame.combat_sprites).toContainEqual(expect.objectContaining({
        id: 'effect:1:weapon-fired',
        kind: 'effect',
      }))
      expect(afterSnapshot.arenaObjects).toEqual(beforeSnapshot.arenaObjects)
      expect(afterSnapshot.players).toEqual(beforeSnapshot.players)
      expect(afterSnapshot.projectiles).toEqual(beforeSnapshot.projectiles)
      expect(afterSnapshot.pickups).toEqual(beforeSnapshot.pickups)
      expect(afterSnapshot.arenaObjects).not.toContainEqual(expect.objectContaining({
        kind: 'arena-floor',
      }))
      expect(arenaSprites.get('arena-object:player1-wall-build-1-1')).toEqual(expect.objectContaining({
        asset_id: 'buildable-wall',
        x: 2,
        y: 0,
        width: 0.9,
        height: 0.9,
      }))
      expect(arenaSprites.get('arena-object:player1-barrel-build-2-1')).toEqual(expect.objectContaining({
        asset_id: 'placed-barrel',
        x: -2,
        y: 0,
        width: 0.8,
        height: 0.8,
      }))

      const entranceSprites = frame.arena_objects.filter(sprite => sprite.asset_id === 'entrance-marker')
      const entrancePositions = entranceSprites.map(sprite => [sprite.x, sprite.y])

      expect(entrancePositions).toEqual(expect.arrayContaining([
        [0, -17.35],
        [0, 17.35],
        [-17.35, 0],
        [17.35, 0],
      ]))

      simulation.stepTicks(50)
      expect(simulation.snapshot().enemies.length).toBeGreaterThan(0)
    } finally {
      proof.destroy()
      simulation.dispose()
    }
  })

  it('maps combat snapshots and gameplay events into bounded presentation-only sprites', async () => {
    const proof = await createWasmBevyPresentationProof({ width: 512, height: 512 })
    const snapshot = combatPresentationSnapshot()
    const events = combatPresentationEvents()

    try {
      proof.setCombatSnapshot(snapshot, {
        events,
        localPlayerIds: ['player1', 'player16'],
        playerLabels: {
          player1: 'P1',
          player16: 'P16',
          host: 'Host',
          guest: 'Guest',
        },
      })

      const frame = proof.renderFrame()
      const sprites = new Map(frame.combat_sprites.map(sprite => [sprite.id, sprite]))
      const effectSprites = frame.combat_sprites.filter(sprite => /^effect:\d+:/.test(sprite.id))

      expect(spriteAsset(sprites, 'player:player1')).toBe('player.p01.east')
      expect(spriteAsset(sprites, 'player:player16')).toBe('player.p16.north')
      expect(spriteAsset(sprites, 'player:host')).toBe('player.host.west')
      expect(spriteAsset(sprites, 'player:guest')).toBe('player.guest.south')
      expect(spriteAsset(sprites, 'enemy:zombie-east')).toBe('enemy.zombie.east')
      expect(spriteAsset(sprites, 'enemy:brute-west')).toBe('enemy.brute.west')
      expect(spriteAsset(sprites, 'enemy:runner-north')).toBe('enemy.runner.north')
      expect(sprites.get('enemy:spawning-zombie')).toEqual(expect.objectContaining({
        asset_id: 'enemy.zombie.southeast',
        label: 'zombie',
      }))
      expect(sprites.get('effect:spawn-warning:spawning-zombie')).toEqual(expect.objectContaining({
        asset_id: 'ui.wave-marker',
        tint: 0xff6674,
      }))

      expect(spriteAsset(sprites, 'projectile:pistol-shot')).toBe('projectile.pistol-round')
      expect(spriteAsset(sprites, 'projectile:shotgun-shot')).toBe('projectile.shotgun-pellet')
      expect(spriteAsset(sprites, 'projectile:grenade-shot')).toBe('projectile.grenade')
      expect(sprites.get('ui:grenade-blast:grenade-shot')).toEqual(expect.objectContaining({
        asset_id: 'ui.wave-marker',
        progress: 0.5,
      }))
      expect(spriteAsset(sprites, 'pickup:health-pickup')).toBe('pickup.health')
      expect(spriteAsset(sprites, 'pickup:ammo-pickup')).toBe('pickup.ammo')
      expect(spriteAsset(sprites, 'pickup:shotgun-pickup')).toBe('pickup.shotgun')
      expect(spriteAsset(sprites, 'pickup:grenades-pickup')).toBe('pickup.grenades')
      expect(sprites.has('pickup:collected-pickup')).toBe(false)

      expect(sprites.get('ui:nameplate:player1')).toEqual(expect.objectContaining({
        asset_id: 'ui.player-nameplate',
        label: 'P1',
      }))
      expect(sprites.get('ui:marker:player1')).toEqual(expect.objectContaining({
        asset_id: 'ui.local-player-marker',
      }))
      expect(sprites.get('ui:marker:host')).toEqual(expect.objectContaining({
        asset_id: 'ui.remote-player-marker',
      }))
      expect(sprites.get('ui:health:player1')).toEqual(expect.objectContaining({
        asset_id: 'ui.health-bar',
        progress: 0.75,
      }))
      expect(sprites.get('ui:weapon:player1')).toEqual(expect.objectContaining({
        asset_id: 'weapon.shotgun',
        progress: 1,
      }))
      expect(sprites.get('ui:ammo:player1')).toEqual(expect.objectContaining({
        asset_id: 'ui.ammo-pips',
        progress: 0.5,
      }))
      expect(sprites.get('ui:downed:player16')).toEqual(expect.objectContaining({
        asset_id: 'ui.downed-marker',
      }))
      expect(sprites.get('ui:revive:player16')).toEqual(expect.objectContaining({
        asset_id: 'ui.wave-marker',
        progress: 0.5,
        tint: 0xf4c95d,
      }))

      expect(effectSprites).toHaveLength(48)
      expect([...new Set(effectSprites.map(sprite => sprite.asset_id))]).toEqual(expect.arrayContaining([
        'effect.muzzle-flash',
        'effect.explosion-core',
        'effect.revive-pulse',
        'ui.downed-marker',
        'effect.hit-spark',
      ]))
    } finally {
      proof.destroy()
    }
  })

  it('adapts authoritative game snapshots into the live Bevy scene renderer contract', async () => {
    const fillRect = vi.fn()
    const drawImage = vi.fn()
    const fillText = vi.fn()
    const context = {
      fillStyle: '',
      font: '',
      globalAlpha: 1,
      textAlign: 'start',
      textBaseline: 'alphabetic',
      fillRect,
      drawImage,
      fillText,
      rotate: vi.fn(),
      setTransform: vi.fn(),
      translate: vi.fn(),
    } as unknown as CanvasRenderingContext2D
    const canvas = {
      className: '',
      dataset: {},
      width: 0,
      height: 0,
      getContext: vi.fn(() => context),
      remove: vi.fn(),
    } as unknown as HTMLCanvasElement
    const appendChild = vi.fn()
    const container = {
      clientWidth: 640,
      clientHeight: 360,
      appendChild,
    } as unknown as HTMLElement
    const fakeImage = { width: 32, height: 32 } as unknown as CanvasImageSource
    const smokeFrames: unknown[] = []
    const previousSmokeHook = (globalThis as typeof globalThis & {
      __blockAndHordeSmokeRenderFrame?: (sample: unknown) => void
    }).__blockAndHordeSmokeRenderFrame

    ;(globalThis as typeof globalThis & {
      __blockAndHordeSmokeRenderFrame?: (sample: unknown) => void
    }).__blockAndHordeSmokeRenderFrame = sample => smokeFrames.push(sample)

    const renderer = await createBevyGameSceneRenderer(container, {
      createCanvas: () => canvas,
      loadImage: async () => fakeImage,
      localPlayerIds: ['player1'],
      focusedPlayerId: 'player1',
      playerLabels: { player1: 'P1' },
    })
    const snapshot = combatPresentationSnapshot()

    try {
      const frame = renderer.renderSnapshot(snapshot, {
        viewport: { width: 640, height: 360 },
        localPlayerIds: ['player1'],
        focusedPlayerId: 'player1',
        playerLabels: { player1: 'P1' },
        cameraTarget: snapshot.players.find(player => player.id === 'player1')?.position,
        cameraSubjects: [snapshot.players.find(player => player.id === 'player1')!.position],
        events: combatPresentationEvents().slice(0, 2),
        nowMs: 250,
      })

      expect(appendChild).toHaveBeenCalledWith(canvas)
      expect(canvas.dataset.bevyPresentationProof).toBe('true')
      expect(frame.snapshotSeq).toBe(snapshot.snapshotSeq)
      expect(frame.camera.viewport).toEqual({ width: 640, height: 360 })
      expect(frame.camera.position).toEqual(snapshot.players.find(player => player.id === 'player1')?.position)
      expect(frame.entities.some(entity => entity.id === 'player:player1')).toBe(true)
      expect(drawImage).toHaveBeenCalled()
      expect(fillText).toHaveBeenCalledWith('P1', expect.any(Number), expect.any(Number))
      expect(smokeFrames).toContainEqual(expect.objectContaining({
        snapshotSeq: snapshot.snapshotSeq,
        focusedPlayerId: 'player1',
        localPlayerIds: ['player1'],
        projectileCount: 3,
      }))

      renderer.destroy()

      expect(canvas.remove).toHaveBeenCalledTimes(1)
      expect(() => renderer.renderSnapshot(snapshot, {
        viewport: { width: 640, height: 360 },
      })).toThrow('Bevy game scene renderer is destroyed.')
    } finally {
      renderer.destroy()
      ;(globalThis as typeof globalThis & {
        __blockAndHordeSmokeRenderFrame?: (sample: unknown) => void
      }).__blockAndHordeSmokeRenderFrame = previousSmokeHook
    }
  })
})

function localArenaPresentationObjects(): BevyPresentationArenaObjectSnapshot[] {
  return (createLocalPlayableSimulationConfig([]).arenaObjects ?? []).map(arenaObject => ({
    id: arenaObject.id,
    kind: arenaObject.kind,
    status: 'intact',
    position: arenaObject.position,
    size: arenaObject.size,
    solid: arenaObject.solid,
  }))
}

function terrainSignature(frame: { tiles: Array<{ id: string, asset_id: string, rotation: number }> }): string[] {
  return frame.tiles.map(tile => `${tile.id}:${tile.asset_id}:${tile.rotation}`)
}

function spriteAsset(sprites: ReadonlyMap<string, BevyPresentationProofSprite>, id: string): string | undefined {
  return sprites.get(id)?.asset_id
}

function combatPresentationSnapshot(): SimulationSnapshot {
  const players: NonNullable<GameSimulationConfig['players']> = Array.from({ length: 16 }, (_, index) => {
    const slot = index + 1

    return {
      id: `player${slot}`,
      seat: `player${slot}`,
      position: { x: -7.5 + (index % 4) * 2.25, y: -5 + Math.floor(index / 4) * 2.25 },
      aimDirection: slot === 16 ? { x: 0, y: -1 } : { x: 1, y: 0 },
      health: slot === 16 ? 0 : slot === 1 ? 75 : 100,
      maxHealth: 100,
      currentWeapon: slot === 1 ? 'shotgun' : 'pistol',
      weapons: slot === 1
        ? {
            shotgun: {
              available: true,
              ammo: 4,
              cooldownTicksRemaining: 0,
            },
          }
        : undefined,
    }
  })

  const snapshot = simulationSnapshot({
    matchId: 'combat-presentation-proof',
    players: [
      ...players,
      {
        id: 'host',
        seat: 'host',
        position: { x: 5, y: -3 },
        aimDirection: { x: -1, y: 0 },
      },
      {
        id: 'guest',
        seat: 'guest',
        position: { x: 6, y: 3 },
        aimDirection: { x: 0, y: 1 },
      },
    ],
    enemies: [
      {
        id: 'zombie-east',
        kind: 'zombie',
        position: { x: -10, y: -5 },
        targetPlayerId: 'player1',
      },
      {
        id: 'brute-west',
        kind: 'brute',
        position: { x: 8, y: -5 },
        targetPlayerId: 'player1',
      },
      {
        id: 'runner-north',
        kind: 'runner',
        position: { x: 0, y: 7 },
        targetPlayerId: 'player1',
      },
      {
        id: 'spawning-zombie',
        kind: 'zombie',
        status: 'spawning',
        position: { x: -4, y: -4 },
        spawnStartedTick: 80,
        spawnActivationTick: 140,
        targetPlayerId: 'guest',
      },
    ],
    arenaObjects: [],
    projectiles: [
      {
        id: 'pistol-shot',
        kind: 'pistol-round',
        ownerPlayerId: 'player1',
        position: { x: -3, y: 0 },
        velocity: { x: 12, y: 0 },
        damage: 20,
        knockbackImpulse: 2,
        blastRadius: null,
        lifetimeTicks: 90,
      },
      {
        id: 'shotgun-shot',
        kind: 'shotgun-pellet',
        ownerPlayerId: 'player1',
        position: { x: -2, y: 1 },
        velocity: { x: 10, y: 2 },
        damage: 16,
        knockbackImpulse: 2.6,
        blastRadius: null,
        lifetimeTicks: 45,
      },
      {
        id: 'grenade-shot',
        kind: 'grenade',
        ownerPlayerId: 'player1',
        position: { x: 1, y: 1 },
        velocity: { x: 4, y: -2 },
        damage: 80,
        knockbackImpulse: 10,
        blastRadius: 3,
        lifetimeTicks: 90,
      },
    ],
    pickups: [
      {
        id: 'health-pickup',
        kind: 'health',
        position: { x: -1, y: -2 },
        amount: 25,
      },
      {
        id: 'ammo-pickup',
        kind: 'ammo',
        position: { x: 1, y: -2 },
        amount: 4,
      },
      {
        id: 'shotgun-pickup',
        kind: 'shotgun',
        position: { x: 3, y: -2 },
        amount: 6,
      },
      {
        id: 'grenades-pickup',
        kind: 'grenades',
        position: { x: 5, y: -2 },
        amount: 3,
      },
      {
        id: 'collected-pickup',
        kind: 'health',
        position: { x: 7, y: -2 },
        amount: 25,
      },
    ],
  }, {
    lifecycle: 'running',
    tick: 110,
  })

  return {
    ...snapshot,
    enemies: snapshot.enemies.map(enemy => enemy.id === 'runner-north'
      ? {
          ...enemy,
          targetPlayerId: null,
          velocity: { x: 0, y: -1 },
        }
      : enemy),
    players: snapshot.players.map(player => player.id === 'player16'
      ? {
          ...player,
          status: 'down',
          health: 0,
          revive: {
            reviverPlayerId: 'player1',
            progressTicks: 30,
            requiredTicks: 60,
            radius: 1.4,
            combatBlockRadius: 3.5,
            blockedByEnemyId: null,
          },
        }
      : player),
    projectiles: snapshot.projectiles.map(projectile => projectile.id === 'grenade-shot'
      ? {
          ...projectile,
          ageTicks: 45,
        }
      : projectile),
    pickups: snapshot.pickups.map(pickup => pickup.id === 'collected-pickup'
      ? {
          ...pickup,
          available: false,
        }
      : pickup),
  }
}

function combatPresentationEvents(): SimulationEvent[] {
  return [
    {
      seq: 1,
      tick: 110,
      kind: 'weapon-fired',
      playerId: 'player1',
      entityId: 'shotgun',
    },
    {
      seq: 2,
      tick: 110,
      kind: 'explosion',
      entityId: 'grenade-shot',
      position: { x: 1, y: 1 },
      radius: 2.4,
      damage: 80,
      knockbackImpulse: 10,
    },
    {
      seq: 3,
      tick: 110,
      kind: 'pickup-collected',
      playerId: 'player1',
      entityId: 'health-pickup',
      position: { x: -1, y: -2 },
    },
    {
      seq: 4,
      tick: 110,
      kind: 'player-downed',
      playerId: 'player16',
    },
    {
      seq: 5,
      tick: 110,
      kind: 'player-revived',
      playerId: 'player16',
      reviverPlayerId: 'player1',
    },
    {
      seq: 6,
      tick: 110,
      kind: 'breakable-destroyed',
      entityId: 'crate-1',
      position: { x: 2, y: 2 },
    },
    ...Array.from({ length: 60 }, (_, index) => ({
      seq: index + 7,
      tick: 110,
      kind: 'enemy-defeated' as const,
      entityId: 'zombie-east',
      position: { x: -10 + index * 0.01, y: -5 },
    })),
  ]
}
