import {
  Application,
  Assets,
  Container,
  Graphics,
  Sprite,
  Text,
  type Texture,
} from 'pixi.js'

import {
  GAME_ASSET_ALIASES,
  GAME_ASSET_BUNDLES,
  GAME_ASSET_MANIFEST_PATH,
  type GameAssetAlias,
} from '../assets/manifest'
import {
  simulationPlayerIds,
  type SimulationEvent,
  type SimulationPlayerId,
  type SimulationSnapshot,
  type SimulationVector,
} from '../simulation'
import {
  collectRenderEffectsFromEvents,
  collectRenderEffectsFromSnapshots,
  GameRenderFrameBuffer,
  GAME_RENDER_WORLD_UNIT_PX,
} from './render-frame'
import type {
  GameRenderCamera,
  GameRenderEffect,
  GameRenderEntity,
  GameRenderFrame,
  GameRenderLayer,
  GameSceneRendererOptions,
  GameSceneRenderOptions,
} from './types'

interface SceneEntry {
  container: Container
  progressBack: Graphics | null
  progressFill: Graphics | null
  sprite: Sprite
  signature: string
  layer: GameRenderLayer
}

interface PlayerOverheadEntry {
  container: Container
  marker: Sprite
  plate: Sprite
  label: Text
  signature: string
}

type GameTextureMap = Readonly<Record<GameAssetAlias, Texture>>

const MAX_ACTIVE_RENDER_EFFECTS = 160
const DEFAULT_BACKGROUND = 0x10130f
const PLAYER_LABEL_HEIGHT_OFFSET = 2.3
const PLAYER_LABEL_MIN_WIDTH = 48
const PLAYER_LABEL_HEIGHT = 20
const PLAYER_MARKER_SIZE = 21
const HEALTH_PROGRESS_COLOR = 0x44e060
const AMMO_PROGRESS_COLOR = 0xf4c95d

let gameAssetsPromise: Promise<GameTextureMap> | null = null

export class GameSceneRenderer {
  private readonly activeEffects: GameRenderEffect[] = []
  private readonly entries = new Map<string, SceneEntry>()
  private readonly frameBuffer = new GameRenderFrameBuffer()
  private readonly root = new Container({ label: 'game-scene-root' })
  private readonly layers: Record<GameRenderLayer, Container> = {
    ground: new Container({ label: 'game-ground-layer', sortableChildren: true }),
    world: new Container({ label: 'game-world-layer', sortableChildren: true }),
    effects: new Container({ label: 'game-effects-layer', sortableChildren: true }),
    ui: new Container({ label: 'game-world-ui-layer', sortableChildren: true }),
  }
  private readonly overheadLayer = new Container({ label: 'game-overhead-ui-layer', sortableChildren: true })
  private readonly overheads = new Map<string, PlayerOverheadEntry>()
  private previousEffectSnapshot: SimulationSnapshot | null = null
  private destroyed = false

  private constructor(
    private readonly app: Application,
    private readonly container: HTMLElement,
    private readonly textures: GameTextureMap,
    private readonly options: GameSceneRendererOptions,
  ) {
    this.root.addChild(this.layers.ground, this.layers.world, this.layers.effects, this.layers.ui)
    this.app.stage.addChild(this.root, this.overheadLayer)
  }

  static async mount(
    container: HTMLElement,
    options: GameSceneRendererOptions = {},
  ): Promise<GameSceneRenderer> {
    const app = new Application()
    const width = Math.max(1, container.clientWidth)
    const height = Math.max(1, container.clientHeight)

    await app.init({
      width,
      height,
      background: DEFAULT_BACKGROUND,
      antialias: true,
      autoDensity: true,
      autoStart: false,
      resolution: rendererDevicePixelRatio(),
      preference: 'webgl',
      powerPreference: 'high-performance',
    })

    app.canvas.className = 'block h-full w-full'
    container.appendChild(app.canvas)

    return new GameSceneRenderer(app, container, await loadGameTextures(), options)
  }

  renderSnapshot(snapshot: SimulationSnapshot, options: GameSceneRenderOptions): GameRenderFrame {
    const nowMs = options.nowMs ?? performance.now()
    const localPlayerIds = options.localPlayerIds ?? this.options.localPlayerIds
    const focusedPlayerId = options.focusedPlayerId ?? this.options.focusedPlayerId ?? localPlayerIds?.[0] ?? null

    this.addEffects(options.events ?? [], this.previousEffectSnapshot, snapshot, nowMs)
    this.frameBuffer.updateSnapshot(snapshot, nowMs)

    const frame = this.frameBuffer.readFrame({
      viewport: options.viewport,
      localPlayerIds,
      focusedPlayerId,
      cameraTarget: options.cameraTarget,
      cameraSubjects: options.cameraSubjects,
      effects: this.activeEffects,
      nowMs,
    })

    this.renderFrame(frame, {
      localPlayerIds,
      focusedPlayerId,
      playerLabels: options.playerLabels ?? this.options.playerLabels,
    })
    this.previousEffectSnapshot = structuredClone(snapshot)

    return frame
  }

  resize(width: number = this.container.clientWidth, height: number = this.container.clientHeight): void {
    if (this.destroyed) {
      return
    }

    this.app.renderer.resize(Math.max(1, width), Math.max(1, height))
  }

  destroy(): void {
    if (this.destroyed) {
      return
    }

    this.destroyed = true
    this.previousEffectSnapshot = null
    this.entries.clear()
    this.overheads.clear()
    this.app.destroy(
      { removeView: true },
      { children: true, texture: false, textureSource: false },
    )
  }

  private renderFrame(frame: GameRenderFrame, options: GameSceneRendererOptions): void {
    this.resize(frame.camera.viewport.width, frame.camera.viewport.height)
    this.syncCamera(frame.camera)

    const visibleEntityIds = new Set<string>()

    for (const entity of frame.entities) {
      visibleEntityIds.add(entity.id)
      this.syncEntity(entity)
    }

    for (const [id, entry] of this.entries) {
      if (!visibleEntityIds.has(id)) {
        this.layers[entry.layer].removeChild(entry.container)
        entry.container.destroy({ children: true, texture: false, textureSource: false })
        this.entries.delete(id)
      }
    }

    this.syncPlayerOverheads(frame, options)
    this.app.render()
  }

  private syncCamera(camera: GameRenderCamera): void {
    const pixelsPerWorldUnit = pixelsPerWorldUnitForCamera(camera)

    this.root.scale.set(pixelsPerWorldUnit)
    this.root.position.set(
      camera.viewport.width / 2 - camera.position.x * pixelsPerWorldUnit,
      camera.viewport.height / 2 - camera.position.y * pixelsPerWorldUnit,
    )
  }

  private syncEntity(entity: GameRenderEntity): void {
    const signature = entitySignature(entity)
    const existing = this.entries.get(entity.id)
    const entry = existing?.signature === signature
      ? existing
      : this.replaceEntity(entity, signature, existing)
    const size = entitySize(entity)

    entry.container.position.set(entity.position.x, entity.position.y - (entity.heightOffset ?? 0))
    entry.container.rotation = entity.kind === 'ui-marker' ? 0 : entity.rotation
    entry.container.alpha = entity.alpha
    entry.container.zIndex = entity.zIndex
    entry.sprite.anchor.set(entity.anchor?.x ?? 0.5, entity.anchor?.y ?? 0.5)
    entry.sprite.width = size.x
    entry.sprite.height = size.y
    entry.sprite.alpha = progressValue(entity) === null ? 1 : 0.58
    entry.sprite.tint = entity.tint ?? 0xffffff
    this.syncProgress(entity, entry, size)
  }

  private replaceEntity(
    entity: GameRenderEntity,
    signature: string,
    existing: SceneEntry | undefined,
  ): SceneEntry {
    if (existing) {
      this.layers[existing.layer].removeChild(existing.container)
      existing.container.destroy({ children: true, texture: false, textureSource: false })
    }

    const container = new Container({ label: entity.id })
    const progressBack = entityProgressColor(entity) === null ? null : new Graphics()
    const progressFill = entityProgressColor(entity) === null ? null : new Graphics()
    const sprite = new Sprite({
      texture: this.texture(entity.assetAlias),
      anchor: entity.anchor ?? 0.5,
    })
    const entry = {
      container,
      progressBack,
      progressFill,
      sprite,
      signature,
      layer: entity.layer,
    }

    if (progressBack && progressFill) {
      container.addChild(progressBack, progressFill)
    }

    container.addChild(sprite)
    this.layers[entity.layer].addChild(container)
    this.entries.set(entity.id, entry)

    return entry
  }

  private syncProgress(
    entity: GameRenderEntity,
    entry: SceneEntry,
    size: SimulationVector,
  ): void {
    const color = entityProgressColor(entity)
    const progress = progressValue(entity)

    if (color === null || progress === null || !entry.progressBack || !entry.progressFill) {
      return
    }

    const anchorX = entity.anchor?.x ?? 0.5
    const anchorY = entity.anchor?.y ?? 0.5
    const x = -size.x * anchorX
    const y = -size.y * anchorY
    const fillWidth = Math.max(0, size.x * progress)

    entry.progressBack
      .clear()
      .rect(x, y, size.x, size.y)
      .fill({ color: 0x090c09, alpha: 0.78 })
    entry.progressFill
      .clear()
      .rect(x, y, fillWidth, size.y)
      .fill({ color, alpha: 0.92 })
  }

  private syncPlayerOverheads(frame: GameRenderFrame, options: GameSceneRendererOptions): void {
    const visiblePlayerIds = new Set<string>()

    for (const player of frame.entities.filter(entity => entity.kind === 'player')) {
      visiblePlayerIds.add(player.id)
      this.syncPlayerOverhead(player, frame.camera, options)
    }

    for (const [id, entry] of this.overheads) {
      if (!visiblePlayerIds.has(id)) {
        this.overheadLayer.removeChild(entry.container)
        entry.container.destroy({ children: true, texture: false, textureSource: false })
        this.overheads.delete(id)
      }
    }
  }

  private syncPlayerOverhead(
    entity: GameRenderEntity,
    camera: GameRenderCamera,
    options: GameSceneRendererOptions,
  ): void {
    const playerId = entity.id.replace(/^player:/, '')
    const label = playerOverheadLabel(playerId, options)
    const local = isSameComputerPlayer(playerId, options.localPlayerIds)
    const focused = playerId === options.focusedPlayerId
    const signature = `${local ? 'local' : 'remote'}:${focused ? 'focused' : 'unfocused'}:${label}`
    const existing = this.overheads.get(entity.id)
    const entry = existing?.signature === signature
      ? existing
      : this.replacePlayerOverhead(entity.id, signature, label, local)
    const screen = gameRenderWorldToViewportPoint(camera, entity.position, PLAYER_LABEL_HEIGHT_OFFSET)
    const plateWidth = Math.max(PLAYER_LABEL_MIN_WIDTH, label.length * 7 + 26)

    entry.container.position.set(screen.x, screen.y)
    entry.container.alpha = focused || local ? 1 : 0.82
    entry.container.zIndex = entity.zIndex + 1000
    entry.plate.width = plateWidth
    entry.plate.height = PLAYER_LABEL_HEIGHT
    entry.marker.x = -plateWidth / 2 + PLAYER_MARKER_SIZE / 2
    entry.marker.width = PLAYER_MARKER_SIZE
    entry.marker.height = PLAYER_MARKER_SIZE
    entry.label.x = local ? 4 : PLAYER_MARKER_SIZE / 2
  }

  private replacePlayerOverhead(
    id: string,
    signature: string,
    label: string,
    local: boolean,
  ): PlayerOverheadEntry {
    const existing = this.overheads.get(id)

    if (existing) {
      this.overheadLayer.removeChild(existing.container)
      existing.container.destroy({ children: true, texture: false, textureSource: false })
    }

    const container = new Container({ label: `${id}:overhead` })
    const plate = new Sprite({
      texture: this.texture(GAME_ASSET_ALIASES.uiPlayerNameplate),
      anchor: 0.5,
    })
    const marker = new Sprite({
      texture: this.texture(local ? GAME_ASSET_ALIASES.uiLocalPlayerMarker : GAME_ASSET_ALIASES.uiRemotePlayerMarker),
      anchor: 0.5,
    })
    const text = new Text({
      text: label,
      style: {
        fontFamily: 'Arial, sans-serif',
        fontSize: 12,
        fontWeight: '800',
        fill: local ? 0x10130f : 0xf4f0df,
        stroke: { color: local ? 0xf4f0df : 0x10130f, width: 2 },
      },
    })
    const entry = { container, marker, plate, label: text, signature }

    text.anchor.set(0.5)
    container.addChild(plate, marker, text)
    this.overheadLayer.addChild(container)
    this.overheads.set(id, entry)

    return entry
  }

  private texture(alias: GameAssetAlias): Texture {
    const texture = this.textures[alias]

    if (!texture) {
      throw new Error(`Game renderer asset is missing: ${alias}`)
    }

    return texture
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

      if (effect && nowMs - effect.startedAtMs > effect.durationMs) {
        this.activeEffects.splice(index, 1)
      }
    }
  }
}

export async function createGameSceneRenderer(
  container: HTMLElement,
  options: GameSceneRendererOptions = {},
): Promise<GameSceneRenderer> {
  return GameSceneRenderer.mount(container, options)
}

export function viewportPointerWorldPoint(
  camera: GameRenderCamera,
  pointer: SimulationVector,
): SimulationVector {
  const pixelsPerWorldUnit = pixelsPerWorldUnitForCamera(camera)

  return {
    x: camera.position.x + pointer.x * camera.viewport.width / pixelsPerWorldUnit / 2,
    y: camera.position.y + pointer.y * camera.viewport.height / pixelsPerWorldUnit / 2,
  }
}

export function gameRenderWorldToViewportPoint(
  camera: GameRenderCamera,
  position: SimulationVector,
  heightOffset = 0,
): SimulationVector {
  const pixelsPerWorldUnit = pixelsPerWorldUnitForCamera(camera)

  return {
    x: camera.viewport.width / 2 + (position.x - camera.position.x) * pixelsPerWorldUnit,
    y: camera.viewport.height / 2 + (position.y - heightOffset - camera.position.y) * pixelsPerWorldUnit,
  }
}

function loadGameTextures(): Promise<GameTextureMap> {
  gameAssetsPromise ??= (async () => {
    await Assets.init({
      manifest: GAME_ASSET_MANIFEST_PATH,
      texturePreference: {
        resolution: rendererDevicePixelRatio(),
        format: ['png'],
      },
    })

    return await Assets.loadBundle(GAME_ASSET_BUNDLES.firstPlayable) as GameTextureMap
  })()

  return gameAssetsPromise
}

function pixelsPerWorldUnitForCamera(camera: GameRenderCamera): number {
  return Math.max(1, camera.scale * GAME_RENDER_WORLD_UNIT_PX)
}

function entitySignature(entity: GameRenderEntity): string {
  return `${entity.layer}:${entity.kind}:${entity.assetAlias}`
}

function entitySize(entity: GameRenderEntity): SimulationVector {
  if (entity.size) {
    return entity.size
  }

  if (entity.assetAlias === GAME_ASSET_ALIASES.uiHealthBar) {
    return { x: 0.88, y: 0.16 }
  }

  if (entity.assetAlias === GAME_ASSET_ALIASES.uiAmmoPips) {
    return { x: 0.54, y: 0.18 }
  }

  if (
    entity.assetAlias === GAME_ASSET_ALIASES.weaponPistol
    || entity.assetAlias === GAME_ASSET_ALIASES.weaponShotgun
    || entity.assetAlias === GAME_ASSET_ALIASES.weaponGrenade
  ) {
    return { x: 0.42, y: 0.42 }
  }

  return { x: entity.scale, y: entity.scale }
}

function entityProgressColor(entity: GameRenderEntity): number | null {
  if (entity.assetAlias === GAME_ASSET_ALIASES.uiHealthBar) {
    return HEALTH_PROGRESS_COLOR
  }

  if (entity.assetAlias === GAME_ASSET_ALIASES.uiAmmoPips) {
    return AMMO_PROGRESS_COLOR
  }

  return null
}

function progressValue(entity: GameRenderEntity): number | null {
  if (entity.progress === undefined || entityProgressColor(entity) === null) {
    return null
  }

  return Math.min(1, Math.max(0, entity.progress))
}

function playerOverheadLabel(playerId: string, options: GameSceneRendererOptions): string {
  if (isSameComputerPlayer(playerId, options.localPlayerIds)) {
    return `P${simulationPlayerIds.indexOf(playerId as typeof simulationPlayerIds[number]) + 1}`
  }

  return options.playerLabels?.[playerId] ?? remotePlayerLabel(playerId)
}

function isSameComputerPlayer(
  playerId: string,
  localPlayerIds: readonly SimulationPlayerId[] | undefined,
): boolean {
  return Boolean(localPlayerIds?.includes(playerId))
    && simulationPlayerIds.includes(playerId as typeof simulationPlayerIds[number])
}

function remotePlayerLabel(playerId: string): string {
  const onlineMatch = /^online-(\d+)$/.exec(playerId)

  if (onlineMatch) {
    return `Online ${onlineMatch[1]}`
  }

  return playerId
}

function rendererDevicePixelRatio(): number {
  if (typeof window === 'undefined') {
    return 1
  }

  return window.devicePixelRatio || 1
}
