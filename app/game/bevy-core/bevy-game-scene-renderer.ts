import {
  createBevyPresentationProofRenderer,
  type BevyPresentationProofRendererOptions,
  type BevyPresentationProofRenderer,
} from './bevy-presentation-proof-renderer'
import type { BevyPresentationArenaObjectSnapshot } from './wasm-bevy-presentation'
import {
  GameRenderFrameBuffer,
  type GameRenderFrame,
  type GameSceneRendererOptions,
  type GameSceneRenderOptions,
} from '../rendering'
import type { SimulationPlayerId, SimulationSnapshot } from '../simulation'

export interface BevyGameSceneRendererOptions extends GameSceneRendererOptions {
  createCanvas?: BevyPresentationProofRendererOptions['createCanvas']
  loadImage?: BevyPresentationProofRendererOptions['loadImage']
}

type SmokeRenderFrameHook = (sample: {
  atMs: number
  snapshotSeq: number
  tick: number
  lifecycle: SimulationSnapshot['lifecycle']
  focusedPlayerId: SimulationPlayerId | null
  localPlayerIds: SimulationPlayerId[]
  players: { id: SimulationPlayerId, x: number, y: number }[]
  enemyCount: number
  projectileCount: number
}) => void

export class BevyGameSceneRenderer {
  private readonly frameBuffer = new GameRenderFrameBuffer()
  private destroyed = false

  private constructor(
    private readonly renderer: BevyPresentationProofRenderer,
    private readonly options: BevyGameSceneRendererOptions,
  ) {}

  static async mount(
    container: HTMLElement,
    options: BevyGameSceneRendererOptions = {},
  ): Promise<BevyGameSceneRenderer> {
    return new BevyGameSceneRenderer(
      await createBevyPresentationProofRenderer(container, {
        createCanvas: options.createCanvas,
        loadImage: options.loadImage,
      }),
      options,
    )
  }

  renderSnapshot(snapshot: SimulationSnapshot, options: GameSceneRenderOptions): GameRenderFrame {
    this.assertActive()

    const nowMs = options.nowMs ?? performance.now()
    const localPlayerIds = options.localPlayerIds ?? this.options.localPlayerIds
    const focusedPlayerId = options.focusedPlayerId ?? this.options.focusedPlayerId ?? localPlayerIds?.[0] ?? null

    this.frameBuffer.updateSnapshot(snapshot, nowMs)
    const frame = this.frameBuffer.readFrame({
      viewport: options.viewport,
      localPlayerIds,
      focusedPlayerId,
      cameraTarget: options.cameraTarget,
      cameraSubjects: options.cameraSubjects,
      nowMs,
    })

    this.renderer.setSceneSnapshot(bevyArenaObjects(snapshot), snapshot, {
      events: options.events ?? [],
      localPlayerIds,
      nowMs,
      playerLabels: options.playerLabels ?? this.options.playerLabels,
      camera: frame.camera,
    })
    recordSmokeRenderFrame(frame, nowMs, focusedPlayerId, localPlayerIds)

    return frame
  }

  resize(width?: number, height?: number): void {
    if (this.destroyed) {
      return
    }

    this.renderer.resize(width !== undefined && height !== undefined ? { width, height } : undefined)
  }

  destroy(): void {
    if (this.destroyed) {
      return
    }

    this.destroyed = true
    this.renderer.destroy()
  }

  private assertActive(): void {
    if (this.destroyed) {
      throw new Error('Bevy game scene renderer is destroyed.')
    }
  }
}

export async function createBevyGameSceneRenderer(
  container: HTMLElement,
  options: BevyGameSceneRendererOptions = {},
): Promise<BevyGameSceneRenderer> {
  return BevyGameSceneRenderer.mount(container, options)
}

function bevyArenaObjects(snapshot: SimulationSnapshot): BevyPresentationArenaObjectSnapshot[] {
  return snapshot.arenaObjects.map(arenaObject => ({
    id: arenaObject.id,
    kind: arenaObject.kind,
    status: arenaObject.status,
    position: arenaObject.position,
    size: arenaObject.size,
    solid: arenaObject.solid,
  }))
}

function recordSmokeRenderFrame(
  frame: GameRenderFrame,
  atMs: number,
  focusedPlayerId: SimulationPlayerId | null,
  localPlayerIds: readonly SimulationPlayerId[] | undefined,
): void {
  const hook = (globalThis as typeof globalThis & {
    __blockAndHordeSmokeRenderFrame?: SmokeRenderFrameHook
  }).__blockAndHordeSmokeRenderFrame

  if (!hook) {
    return
  }

  hook({
    atMs: Math.round(atMs),
    snapshotSeq: frame.snapshotSeq,
    tick: frame.tick,
    lifecycle: frame.lifecycle,
    focusedPlayerId,
    localPlayerIds: [...(localPlayerIds ?? [])],
    players: frame.entities
      .filter(entity => entity.kind === 'player')
      .map(entity => ({
        id: entity.id.replace(/^player:/, '') as SimulationPlayerId,
        x: entity.position.x,
        y: entity.position.y,
      })),
    enemyCount: frame.entities.filter(entity => entity.kind === 'enemy').length,
    projectileCount: frame.entities.filter(entity => entity.kind === 'projectile').length,
  })
}
