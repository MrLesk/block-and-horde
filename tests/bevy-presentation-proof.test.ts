import { describe, expect, it, vi } from 'vitest'

import {
  createBevyPresentationProofRenderer,
  createWasmBevyPresentationProof,
} from '../app/game/bevy-core'

describe('Bevy presentation proof', () => {
  it('exposes Bevy-owned frame lifecycle and committed game asset references', async () => {
    const proof = await createWasmBevyPresentationProof({ width: 320, height: 180 })

    try {
      const firstFrame = proof.renderFrame()

      expect(firstFrame).toEqual(expect.objectContaining({
        frame: 1,
        canvas_width: 320,
        canvas_height: 180,
        focused: true,
        destroyed: false,
        background_color: '#080a08',
      }))
      expect(firstFrame.assets.map(asset => asset.path)).toEqual([
        '/assets/game/v1/arena/floor-tile.png',
        '/assets/game/v1/arena/floor-tile-worn.png',
        '/assets/game/v1/arena/floor-tile-scorched.png',
        '/assets/game/v1/arena/entrance-marker.png',
      ])
      expect(firstFrame.tiles.length).toBeGreaterThan(0)

      proof.resize(640, 360)
      proof.setFocused(false)

      const resizedFrame = proof.renderFrame()

      expect(resizedFrame.canvas_width).toBe(640)
      expect(resizedFrame.canvas_height).toBe(360)
      expect(resizedFrame.focused).toBe(false)
      expect(resizedFrame.frame).toBe(2)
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
})
