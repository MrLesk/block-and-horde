import { describe, expect, it, vi } from 'vitest'

import {
  createBevyGameSimulation,
  createBevyPresentationProofRenderer,
  createWasmBevyPresentationProof,
  type BevyPresentationArenaObjectSnapshot,
} from '../app/game/bevy-core'
import { createLocalPlayableSimulationConfig } from '../app/game/runtime'

describe('Bevy presentation proof', () => {
  it('exposes Bevy-owned frame lifecycle and committed game asset references', async () => {
    const proof = await createWasmBevyPresentationProof({ width: 320, height: 180 })

    try {
      proof.setArenaObjects(localArenaPresentationObjects())
      const firstFrame = proof.renderFrame()
      const assetPaths = firstFrame.assets.map(asset => asset.path)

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
      expect(assetPaths).toEqual([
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
      ])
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
    const context = {
      fillStyle: '',
      globalAlpha: 1,
      fillRect,
      drawImage,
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
    expect(fillRect).toHaveBeenCalledWith(0, 0, 320, 180)
    expect(drawImage).toHaveBeenCalled()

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
      const frame = proof.renderFrame()
      const afterSnapshot = simulation.snapshot()
      const arenaSprites = new Map(frame.arena_objects.map(sprite => [sprite.id, sprite]))

      expect(afterSnapshot.arenaObjects).toEqual(beforeSnapshot.arenaObjects)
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
