import {
  BevyPresentationProof as WasmBevyPresentationProofCore,
} from './generated/block_and_horde_bevy.js'
import { loadBevyCoreWasm } from './wasm-bevy-gameplay'

export interface BevyPresentationProofAsset {
  id: string
  path: string
}

export interface BevyPresentationProofTile {
  id: string
  x: number
  y: number
  size: number
  asset_id: string
  rotation: number
  alpha: number
  z_index: number
}

export interface BevyPresentationProofSprite {
  id: string
  kind: string
  asset_id: string
  x: number
  y: number
  width: number
  height: number
  anchor_x: number
  anchor_y: number
  rotation: number
  alpha: number
  z_index: number
}

export interface BevyPresentationVector {
  x: number
  y: number
}

export interface BevyPresentationArenaObjectSnapshot {
  id: string
  kind: string
  status?: string
  position: BevyPresentationVector
  size: BevyPresentationVector
  solid: boolean
}

export interface BevyPresentationProofFrame {
  frame: number
  canvas_width: number
  canvas_height: number
  focused: boolean
  destroyed: boolean
  background_color: string
  world_half_extent: number
  tile_size: number
  assets: BevyPresentationProofAsset[]
  tiles: BevyPresentationProofTile[]
  floor_decals: BevyPresentationProofSprite[]
  static_props: BevyPresentationProofSprite[]
  arena_objects: BevyPresentationProofSprite[]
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

  setArenaObjects(arenaObjects: readonly BevyPresentationArenaObjectSnapshot[]): void {
    this.assertActive()
    this.core.setArenaObjects(JSON.stringify(arenaObjects.map(wasmArenaObjectSnapshot)))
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

function wasmArenaObjectSnapshot(arenaObject: BevyPresentationArenaObjectSnapshot) {
  return {
    id: arenaObject.id,
    kind: arenaObject.kind,
    status: arenaObject.status ?? 'intact',
    position: [arenaObject.position.x, arenaObject.position.y],
    size: [arenaObject.size.x, arenaObject.size.y],
    solid: arenaObject.solid,
  }
}

function parseJsonPayload<T>(payload: string): T {
  return JSON.parse(payload) as T
}
