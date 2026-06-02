import {
  BevyPresentationProof as WasmBevyPresentationProofCore,
} from './generated/block_and_horde_bevy.js'
import { loadBevyCoreWasm } from './wasm-bevy-gameplay'

export interface BevyPresentationProofAsset {
  id: string
  path: string
}

export interface BevyPresentationProofTile {
  x: number
  y: number
  size: number
  asset_id: string
  alpha: number
}

export interface BevyPresentationProofFrame {
  frame: number
  canvas_width: number
  canvas_height: number
  focused: boolean
  destroyed: boolean
  background_color: string
  tile_size: number
  assets: BevyPresentationProofAsset[]
  tiles: BevyPresentationProofTile[]
}

export interface WasmBevyPresentationProofOptions {
  width?: number
  height?: number
}

export async function createWasmBevyPresentationProof(
  options: WasmBevyPresentationProofOptions = {},
): Promise<WasmBevyPresentationProof> {
  await loadBevyCoreWasm()

  return new WasmBevyPresentationProof(new WasmBevyPresentationProofCore(
    normalizePresentationDimension(options.width ?? 1),
    normalizePresentationDimension(options.height ?? 1),
  ))
}

export class WasmBevyPresentationProof {
  private destroyed = false

  constructor(private readonly core: WasmBevyPresentationProofCore) {}

  resize(width: number, height: number): void {
    this.assertActive()
    this.core.resize(
      normalizePresentationDimension(width),
      normalizePresentationDimension(height),
    )
  }

  setFocused(focused: boolean): void {
    this.assertActive()
    this.core.setFocused(focused)
  }

  renderFrame(): BevyPresentationProofFrame {
    this.assertActive()

    return parseJsonPayload<BevyPresentationProofFrame>(this.core.renderFrame())
  }

  destroy(): void {
    if (this.destroyed) {
      return
    }

    this.core.destroy()
    this.core.free()
    this.destroyed = true
  }

  private assertActive(): void {
    if (this.destroyed) {
      throw new Error('Bevy presentation proof is destroyed.')
    }
  }
}

function normalizePresentationDimension(value: number): number {
  return Math.max(1, Math.floor(value))
}

function parseJsonPayload<T>(payload: string): T {
  return JSON.parse(payload) as T
}
