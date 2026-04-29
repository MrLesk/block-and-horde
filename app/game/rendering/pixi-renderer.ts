import { Application, Assets, Container, Sprite, type Texture } from 'pixi.js'

import { GAME_ASSET_BUNDLES, GAME_ASSET_MANIFEST_PATH, type GameAssetAlias } from '../assets/manifest'
import type { SimulationEvent, SimulationSnapshot } from '../simulation'
import {
  collectRenderEffectsFromEvents,
  collectRenderEffectsFromSnapshots,
  GameRenderFrameBuffer,
  GAME_RENDER_WORLD_UNIT_PX,
} from './render-frame'
import type {
  GameRenderEffect,
  GameRenderEntity,
  GameRenderFrame,
  GameRenderLayer,
  PixiGameRendererOptions,
  PixiGameRenderOptions,
} from './types'

interface SpriteEntry {
  sprite: Sprite
  layer: GameRenderLayer
  assetAlias: GameAssetAlias
}

let gameAssetsReady: Promise<void> | null = null
const MAX_ACTIVE_RENDER_EFFECTS = 160

export class GamePixiRenderer {
  private readonly activeEffects: GameRenderEffect[] = []
  private readonly frameBuffer = new GameRenderFrameBuffer()
  private readonly groundLayer = new Container({ label: 'ground-layer', sortableChildren: true })
  private readonly world = new Container({ label: 'simulation-world' })
  private readonly worldLayer = new Container({ label: 'world-layer', sortableChildren: true })
  private readonly effectsLayer = new Container({ label: 'effects-layer', sortableChildren: true })
  private readonly uiLayer = new Container({ label: 'ui-layer', sortableChildren: true })
  private readonly sprites = new Map<string, SpriteEntry>()
  private previousEffectSnapshot: SimulationSnapshot | null = null
  private destroyed = false

  private constructor(
    private readonly app: Application,
    private readonly container: HTMLElement,
    private readonly options: PixiGameRendererOptions,
  ) {
    this.world.addChild(this.groundLayer, this.worldLayer, this.effectsLayer, this.uiLayer)
    this.app.stage.addChild(this.world)
  }

  static async mount(
    container: HTMLElement,
    options: PixiGameRendererOptions = {},
  ): Promise<GamePixiRenderer> {
    await loadGameAssets()

    const app = new Application()
    await app.init({
      width: container.clientWidth,
      height: container.clientHeight,
      background: 0x10130f,
      antialias: true,
      autoDensity: true,
      resolution: window.devicePixelRatio,
      preference: 'webgl',
    })
    app.canvas.className = 'block h-full w-full'
    container.appendChild(app.canvas)

    return new GamePixiRenderer(app, container, options)
  }

  renderSnapshot(snapshot: SimulationSnapshot, options: PixiGameRenderOptions): GameRenderFrame {
    const nowMs = options.nowMs ?? performance.now()
    this.addEffects(options.events ?? [], this.previousEffectSnapshot, snapshot, nowMs)
    this.frameBuffer.updateSnapshot(snapshot, nowMs)

    const frame = this.frameBuffer.readFrame({
      viewport: options.viewport,
      localPlayerIds: options.localPlayerIds ?? this.options.localPlayerIds,
      cameraTarget: options.cameraTarget,
      cameraSubjects: options.cameraSubjects,
      effects: this.activeEffects,
      nowMs,
    })

    this.renderFrame(frame)
    this.previousEffectSnapshot = structuredClone(snapshot)

    return frame
  }

  resize(width: number = this.container.clientWidth, height: number = this.container.clientHeight): void {
    if (this.destroyed) {
      return
    }

    this.app.renderer.resize(width, height)
  }

  destroy(): void {
    if (this.destroyed) {
      return
    }

    this.destroyed = true
    this.sprites.clear()
    this.previousEffectSnapshot = null
    this.app.destroy(
      { removeView: true, releaseGlobalResources: true },
      { children: true, texture: false, textureSource: false },
    )
  }

  private addEffects(
    events: SimulationEvent[],
    previousSnapshot: SimulationSnapshot | null,
    snapshot: SimulationSnapshot,
    nowMs: number,
  ): void {
    this.activeEffects.push(
      ...collectRenderEffectsFromEvents(events, snapshot, nowMs),
      ...collectRenderEffectsFromSnapshots(previousSnapshot, snapshot, nowMs),
    )

    if (this.activeEffects.length > MAX_ACTIVE_RENDER_EFFECTS) {
      this.activeEffects.splice(0, this.activeEffects.length - MAX_ACTIVE_RENDER_EFFECTS)
    }

    for (let index = this.activeEffects.length - 1; index >= 0; index -= 1) {
      const effect = this.activeEffects[index]

      if (!effect) {
        continue
      }

      if (nowMs - effect.startedAtMs > effect.durationMs) {
        this.activeEffects.splice(index, 1)
      }
    }
  }

  private renderFrame(frame: GameRenderFrame): void {
    this.resize(frame.camera.viewport.width, frame.camera.viewport.height)

    const worldScale = frame.camera.scale * GAME_RENDER_WORLD_UNIT_PX
    this.world.scale.set(frame.camera.scale)
    this.world.position.set(
      frame.camera.viewport.width / 2 - frame.camera.position.x * worldScale,
      frame.camera.viewport.height / 2 - frame.camera.position.y * worldScale,
    )

    const visibleEntityIds = new Set<string>()

    for (const entity of frame.entities) {
      visibleEntityIds.add(entity.id)
      this.syncSprite(entity)
    }

    for (const [id, entry] of this.sprites) {
      if (!visibleEntityIds.has(id)) {
        entry.sprite.destroy()
        this.sprites.delete(id)
      }
    }
  }

  private syncSprite(entity: GameRenderEntity): void {
    const entry = this.readSpriteEntry(entity)
    const sprite = entry.sprite

    sprite.position.set(
      entity.position.x * GAME_RENDER_WORLD_UNIT_PX,
      (entity.position.y - (entity.heightOffset ?? 0)) * GAME_RENDER_WORLD_UNIT_PX,
    )
    sprite.anchor.set(entity.anchor?.x ?? 0.5, entity.anchor?.y ?? 0.5)
    sprite.rotation = entity.rotation
    sprite.alpha = entity.alpha
    sprite.tint = entity.tint ?? 0xffffff
    sprite.zIndex = entity.zIndex

    if (entity.size) {
      sprite.setSize(
        entity.size.x * GAME_RENDER_WORLD_UNIT_PX,
        entity.size.y * GAME_RENDER_WORLD_UNIT_PX,
      )
    }
    else {
      sprite.scale.set(entity.scale)
    }
  }

  private readSpriteEntry(entity: GameRenderEntity): SpriteEntry {
    const existing = this.sprites.get(entity.id)

    if (existing && existing.assetAlias === entity.assetAlias) {
      if (existing.layer !== entity.layer) {
        this.layerContainer(existing.layer).removeChild(existing.sprite)
        this.layerContainer(entity.layer).addChild(existing.sprite)
        existing.layer = entity.layer
      }

      return existing
    }

    existing?.sprite.destroy()

    const sprite = new Sprite({
      texture: Assets.get(entity.assetAlias) as Texture,
      anchor: 0.5,
      label: entity.id,
    })
    const entry = {
      sprite,
      layer: entity.layer,
      assetAlias: entity.assetAlias,
    }

    this.layerContainer(entity.layer).addChild(sprite)
    this.sprites.set(entity.id, entry)

    return entry
  }

  private layerContainer(layer: GameRenderLayer): Container {
    switch (layer) {
      case 'effects':
        return this.effectsLayer
      case 'ground':
        return this.groundLayer
      case 'ui':
        return this.uiLayer
      case 'world':
        return this.worldLayer
    }
  }
}

export async function createPixiGameRenderer(
  container: HTMLElement,
  options: PixiGameRendererOptions = {},
): Promise<GamePixiRenderer> {
  return GamePixiRenderer.mount(container, options)
}

async function loadGameAssets(): Promise<void> {
  gameAssetsReady ??= (async () => {
    await Assets.init({ manifest: GAME_ASSET_MANIFEST_PATH })
    await Assets.loadBundle(GAME_ASSET_BUNDLES.firstPlayable)
  })()

  await gameAssetsReady
}
