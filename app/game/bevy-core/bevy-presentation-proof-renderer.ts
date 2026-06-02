import {
  createWasmBevyPresentationProof,
  type BevyPresentationArenaObjectSnapshot,
  type BevyPresentationCombatSnapshotOptions,
  type BevyPresentationProofAsset,
  type BevyPresentationProofFrame,
  type BevyPresentationProofSprite,
  type BevyPresentationProofTile,
  type WasmBevyPresentationProof,
} from './wasm-bevy-presentation'
import type { SimulationSnapshot } from '../simulation'
import { GAME_RENDER_WORLD_UNIT_PX } from '../rendering/render-frame'

export interface BevyPresentationProofViewport {
  width: number
  height: number
}

export interface BevyPresentationProofCamera {
  position: {
    x: number
    y: number
  }
  scale: number
  viewport: BevyPresentationProofViewport
}

export interface BevyPresentationSceneSnapshotOptions extends BevyPresentationCombatSnapshotOptions {
  camera?: BevyPresentationProofCamera | null
}

export interface BevyPresentationProofRendererOptions {
  viewport?: BevyPresentationProofViewport
  arenaObjects?: readonly BevyPresentationArenaObjectSnapshot[]
  createCanvas?: () => HTMLCanvasElement
  loadImage?: (asset: BevyPresentationProofAsset) => Promise<CanvasImageSource>
}

export interface BevyPresentationProofRenderer {
  canvas: HTMLCanvasElement
  renderFrame(): BevyPresentationProofFrame
  resize(viewport?: BevyPresentationProofViewport): BevyPresentationProofFrame
  setFocused(focused: boolean): BevyPresentationProofFrame
  setArenaObjects(arenaObjects: readonly BevyPresentationArenaObjectSnapshot[]): BevyPresentationProofFrame
  setCombatSnapshot(
    snapshot: SimulationSnapshot,
    options?: BevyPresentationCombatSnapshotOptions,
  ): BevyPresentationProofFrame
  setSceneSnapshot(
    arenaObjects: readonly BevyPresentationArenaObjectSnapshot[],
    snapshot: SimulationSnapshot,
    options?: BevyPresentationSceneSnapshotOptions,
  ): BevyPresentationProofFrame
  destroy(): void
}

export async function createBevyPresentationProofRenderer(
  container: HTMLElement,
  options: BevyPresentationProofRendererOptions = {},
): Promise<BevyPresentationProofRenderer> {
  const viewport = normalizeViewport(options.viewport ?? readContainerViewport(container))
  const canvas = options.createCanvas?.() ?? document.createElement('canvas')
  const context = canvas.getContext('2d')

  if (!context) {
    throw new Error('Bevy presentation proof canvas context is missing.')
  }

  canvas.className = 'block h-full w-full'
  canvas.dataset.bevyPresentationProof = 'true'
  canvas.width = viewport.width
  canvas.height = viewport.height
  container.appendChild(canvas)

  const proof = await createWasmBevyPresentationProof(viewport)
  proof.setArenaObjects(options.arenaObjects ?? [])
  const firstFrame = proof.renderFrame()
  const imageByAssetId = await loadProofImages(
    firstFrame.assets,
    options.loadImage ?? loadBrowserImage,
  )
  const renderer = new CanvasBevyPresentationProofRenderer(
    container,
    canvas,
    context,
    proof,
    imageByAssetId,
  )

  renderer.paint(firstFrame)

  return renderer
}

class CanvasBevyPresentationProofRenderer implements BevyPresentationProofRenderer {
  private camera: BevyPresentationProofCamera | null = null
  private destroyed = false

  constructor(
    private readonly container: HTMLElement,
    readonly canvas: HTMLCanvasElement,
    private readonly context: CanvasRenderingContext2D,
    private readonly proof: WasmBevyPresentationProof,
    private readonly imageByAssetId: ReadonlyMap<string, CanvasImageSource>,
  ) {}

  renderFrame(): BevyPresentationProofFrame {
    this.assertActive()

    const frame = this.proof.renderFrame()
    this.paint(frame)

    return frame
  }

  resize(viewport: BevyPresentationProofViewport = readContainerViewport(this.container)): BevyPresentationProofFrame {
    this.assertActive()

    const normalizedViewport = normalizeViewport(viewport)
    this.canvas.width = normalizedViewport.width
    this.canvas.height = normalizedViewport.height
    this.proof.resize(normalizedViewport.width, normalizedViewport.height)

    return this.renderFrame()
  }

  setFocused(focused: boolean): BevyPresentationProofFrame {
    this.assertActive()
    this.proof.setFocused(focused)

    return this.renderFrame()
  }

  setArenaObjects(arenaObjects: readonly BevyPresentationArenaObjectSnapshot[]): BevyPresentationProofFrame {
    this.assertActive()
    this.camera = null
    this.proof.setArenaObjects(arenaObjects)

    return this.renderFrame()
  }

  setCombatSnapshot(
    snapshot: SimulationSnapshot,
    options: BevyPresentationCombatSnapshotOptions = {},
  ): BevyPresentationProofFrame {
    this.assertActive()
    this.camera = null
    this.proof.setCombatSnapshot(snapshot, options)

    return this.renderFrame()
  }

  setSceneSnapshot(
    arenaObjects: readonly BevyPresentationArenaObjectSnapshot[],
    snapshot: SimulationSnapshot,
    options: BevyPresentationSceneSnapshotOptions = {},
  ): BevyPresentationProofFrame {
    this.assertActive()
    this.camera = options.camera ?? null
    this.proof.setArenaObjects(arenaObjects)
    this.proof.setCombatSnapshot(snapshot, options)

    return this.renderFrame()
  }

  destroy(): void {
    if (this.destroyed) {
      return
    }

    this.proof.destroy()
    this.canvas.remove()
    this.destroyed = true
  }

  paint(frame: BevyPresentationProofFrame): void {
    this.context.globalAlpha = 1
    this.context.fillStyle = frame.background_color
    this.context.fillRect(0, 0, frame.canvas_width, frame.canvas_height)

    for (const tile of frame.tiles) {
      this.drawTile(frame, tile)
    }

    for (const sprite of [
      ...frame.floor_decals,
      ...frame.static_props,
      ...frame.arena_objects,
      ...frame.combat_sprites,
    ].sort((left, right) => left.z_index - right.z_index || left.id.localeCompare(right.id))) {
      this.drawSprite(frame, sprite)
    }

    this.context.setTransform(1, 0, 0, 1, 0, 0)

    this.context.globalAlpha = 1
    this.context.fillStyle = frame.focused ? '#67d8ff' : '#f65b4a'
    this.context.fillRect(16, 16, Math.min(112, frame.canvas_width), 4)
  }

  private drawTile(frame: BevyPresentationProofFrame, tile: BevyPresentationProofTile): void {
    const image = this.imageByAssetId.get(tile.asset_id)

    if (!image) {
      return
    }

    this.drawWorldImage(frame, image, {
      x: tile.x,
      y: tile.y,
      width: tile.size,
      height: tile.size,
      anchorX: 0.5,
      anchorY: 0.5,
      rotation: tile.rotation,
      alpha: tile.alpha,
      camera: this.camera,
    })
  }

  private drawSprite(frame: BevyPresentationProofFrame, sprite: BevyPresentationProofSprite): void {
    const image = this.imageByAssetId.get(sprite.asset_id)

    if (!image) {
      return
    }

    this.drawWorldImage(frame, image, {
      x: sprite.x,
      y: sprite.y,
      width: sprite.width,
      height: sprite.height,
      anchorX: sprite.anchor_x,
      anchorY: sprite.anchor_y,
      rotation: sprite.rotation,
      alpha: sprite.alpha,
      camera: this.camera,
    })

    if (typeof sprite.progress === 'number') {
      this.drawProgress(frame, sprite, this.camera)
    }

    const label = sprite.label

    if (label) {
      this.drawLabel(frame, sprite, label, this.camera)
    }
  }

  private drawWorldImage(frame: BevyPresentationProofFrame, image: CanvasImageSource, options: {
    x: number
    y: number
    width: number
    height: number
    anchorX: number
    anchorY: number
    rotation: number
    alpha: number
    camera?: BevyPresentationProofCamera | null
  }): void {
    const scale = worldToCanvasScale(frame, options.camera)
    const point = worldToCanvasPoint(frame, options.x, options.y, options.camera)
    const width = options.width * scale
    const height = options.height * scale

    this.context.setTransform(1, 0, 0, 1, 0, 0)
    this.context.translate(point.x, point.y)
    this.context.rotate(options.rotation)
    this.context.globalAlpha = options.alpha
    this.context.drawImage(
      image,
      -width * options.anchorX,
      -height * options.anchorY,
      width,
      height,
    )
  }

  private drawProgress(
    frame: BevyPresentationProofFrame,
    sprite: BevyPresentationProofSprite,
    camera: BevyPresentationProofCamera | null,
  ): void {
    const point = worldToCanvasPoint(frame, sprite.x, sprite.y, camera)
    const width = Math.max(14, sprite.width * worldToCanvasScale(frame, camera) * 0.92)
    const height = Math.max(3, Math.min(8, sprite.height * worldToCanvasScale(frame, camera) * 0.26))
    const progress = Math.max(0, Math.min(1, sprite.progress ?? 0))

    this.context.setTransform(1, 0, 0, 1, 0, 0)
    this.context.globalAlpha = Math.min(1, sprite.alpha + 0.08)
    this.context.fillStyle = '#10130f'
    this.context.fillRect(point.x - width / 2, point.y - height / 2, width, height)
    this.context.fillStyle = progress > 0.28 ? '#67d8ff' : '#f65b4a'
    this.context.fillRect(point.x - width / 2, point.y - height / 2, width * progress, height)
  }

  private drawLabel(
    frame: BevyPresentationProofFrame,
    sprite: BevyPresentationProofSprite,
    label: string,
    camera: BevyPresentationProofCamera | null,
  ): void {
    const point = worldToCanvasPoint(frame, sprite.x, sprite.y, camera)

    this.context.setTransform(1, 0, 0, 1, 0, 0)
    this.context.globalAlpha = Math.min(1, sprite.alpha + 0.1)
    this.context.fillStyle = '#f4f0df'
    this.context.font = '700 11px system-ui, sans-serif'
    this.context.textAlign = 'center'
    this.context.textBaseline = 'middle'
    this.context.fillText(label, point.x, point.y)
  }

  private assertActive(): void {
    if (this.destroyed) {
      throw new Error('Bevy presentation proof renderer is destroyed.')
    }
  }
}

function worldToCanvasScale(
  frame: BevyPresentationProofFrame,
  camera: BevyPresentationProofCamera | null = null,
): number {
  if (camera) {
    return Math.max(1, camera.scale * GAME_RENDER_WORLD_UNIT_PX)
  }

  return Math.min(frame.canvas_width, frame.canvas_height) / (frame.world_half_extent * 2)
}

function worldToCanvasPoint(
  frame: BevyPresentationProofFrame,
  x: number,
  y: number,
  camera: BevyPresentationProofCamera | null = null,
): { x: number, y: number } {
  const scale = worldToCanvasScale(frame, camera)

  if (camera) {
    return {
      x: frame.canvas_width / 2 + (x - camera.position.x) * scale,
      y: frame.canvas_height / 2 + (y - camera.position.y) * scale,
    }
  }

  return {
    x: frame.canvas_width / 2 + x * scale,
    y: frame.canvas_height / 2 + y * scale,
  }
}

async function loadProofImages(
  assets: readonly BevyPresentationProofAsset[],
  loadImage: (asset: BevyPresentationProofAsset) => Promise<CanvasImageSource>,
): Promise<ReadonlyMap<string, CanvasImageSource>> {
  const entries = await Promise.all(assets.map(async asset => [
    asset.id,
    await loadImage(asset),
  ] as const))

  return new Map(entries)
}

function loadBrowserImage(asset: BevyPresentationProofAsset): Promise<HTMLImageElement> {
  const image = new Image()
  image.alt = asset.id
  image.src = asset.path

  if (typeof image.decode === 'function') {
    return image.decode().then(() => image)
  }

  return new Promise((resolve, reject) => {
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error(`Could not load Bevy presentation asset: ${asset.path}`))
  })
}

function readContainerViewport(container: HTMLElement): BevyPresentationProofViewport {
  return {
    width: container.clientWidth,
    height: container.clientHeight,
  }
}

function normalizeViewport(viewport: BevyPresentationProofViewport): BevyPresentationProofViewport {
  return {
    width: Math.max(1, Math.floor(viewport.width)),
    height: Math.max(1, Math.floor(viewport.height)),
  }
}
