import {
  createWasmBevyPresentationProof,
  type BevyPresentationProofAsset,
  type BevyPresentationProofFrame,
  type WasmBevyPresentationProof,
} from './wasm-bevy-presentation'

export interface BevyPresentationProofViewport {
  width: number
  height: number
}

export interface BevyPresentationProofRendererOptions {
  viewport?: BevyPresentationProofViewport
  createCanvas?: () => HTMLCanvasElement
  loadImage?: (asset: BevyPresentationProofAsset) => Promise<CanvasImageSource>
}

export interface BevyPresentationProofRenderer {
  canvas: HTMLCanvasElement
  renderFrame(): BevyPresentationProofFrame
  resize(viewport?: BevyPresentationProofViewport): BevyPresentationProofFrame
  setFocused(focused: boolean): BevyPresentationProofFrame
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
      const image = this.imageByAssetId.get(tile.asset_id)

      if (!image) {
        continue
      }

      this.context.globalAlpha = tile.alpha
      this.context.drawImage(image, tile.x, tile.y, tile.size, tile.size)
    }

    this.context.globalAlpha = 1
    this.context.fillStyle = frame.focused ? '#67d8ff' : '#f65b4a'
    this.context.fillRect(16, 16, Math.min(112, frame.canvas_width), 4)
  }

  private assertActive(): void {
    if (this.destroyed) {
      throw new Error('Bevy presentation proof renderer is destroyed.')
    }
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
