import {
  Application,
  Assets,
  Container,
  Graphics,
  Particle,
  ParticleContainer,
  Rectangle,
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

interface RenderPresentationSelection {
  entities: GameRenderEntity[]
  particleEnemies: GameRenderEntity[]
}

interface ParticleLayer {
  container: ParticleContainer<Particle>
  pool: Particle[]
}

type GameTextureMap = Readonly<Record<GameAssetAlias, Texture>>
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

const MAX_ACTIVE_RENDER_EFFECTS = 160
export const GAME_RENDER_PRESENTATION_BUDGETS = {
  players: {
    fullSprites: 384,
    cullMarginPx: 220,
    labels: 96,
    remoteNames: 48,
  },
  enemies: {
    fullSprites: 900,
    particleSprites: 2400,
    cullMarginPx: 260,
    fullDetailRadiusWorld: 18,
  },
  projectiles: {
    fullSprites: 256,
    cullMarginPx: 180,
  },
  pickups: {
    fullSprites: 256,
    cullMarginPx: 180,
  },
  breakables: {
    fullSprites: 640,
    cullMarginPx: 220,
  },
  effects: {
    fullSprites: MAX_ACTIVE_RENDER_EFFECTS,
    cullMarginPx: 200,
  },
} as const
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
  private readonly entryPools = new Map<string, SceneEntry[]>()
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
  private readonly overheadPools = new Map<string, PlayerOverheadEntry[]>()
  private readonly particleLayers = new Map<GameAssetAlias, ParticleLayer>()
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
    recordSmokeRenderFrame(frame, nowMs, focusedPlayerId, localPlayerIds)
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
    this.releaseParticleEnemies()
    for (const entry of this.entries.values()) {
      this.layers[entry.layer].removeChild(entry.container)
      entry.container.destroy({ children: true, texture: false, textureSource: false })
    }
    for (const pool of this.entryPools.values()) {
      pool.forEach(entry => entry.container.destroy({ children: true, texture: false, textureSource: false }))
    }
    for (const entry of this.overheads.values()) {
      this.overheadLayer.removeChild(entry.container)
      entry.container.destroy({ children: true, texture: false, textureSource: false })
    }
    for (const pool of this.overheadPools.values()) {
      pool.forEach(entry => entry.container.destroy({ children: true, texture: false, textureSource: false }))
    }
    this.entries.clear()
    this.entryPools.clear()
    this.overheads.clear()
    this.overheadPools.clear()
    this.particleLayers.clear()
    this.app.destroy(
      { removeView: true },
      { children: true, texture: false, textureSource: false },
    )
  }

  private renderFrame(frame: GameRenderFrame, options: GameSceneRendererOptions): void {
    this.resize(frame.camera.viewport.width, frame.camera.viewport.height)
    this.syncCamera(frame.camera)

    const selection = selectPresentationEntities(frame)
    const visibleEntityIds = new Set<string>()

    for (const entity of selection.entities) {
      visibleEntityIds.add(entity.id)
      this.syncEntity(entity)
    }
    this.syncParticleEnemies(frame, selection.particleEnemies)

    for (const [id, entry] of this.entries) {
      if (!visibleEntityIds.has(id)) {
        this.releaseEntity(id, entry)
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
    entry.container.rotation = entityOwnsRotation(entity) ? entity.rotation : 0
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
      this.releaseEntity(entity.id, existing)
    }

    const entry = this.acquireEntity(entity, signature)

    return entry
  }

  private acquireEntity(entity: GameRenderEntity, signature: string): SceneEntry {
    const pool = this.entryPools.get(signature)
    const entry = pool?.pop() ?? createSceneEntry(entity, this.texture(entity.assetAlias), signature)

    entry.signature = signature
    entry.layer = entity.layer
    entry.container.label = entity.id
    entry.container.visible = true
    entry.sprite.texture = this.texture(entity.assetAlias)
    this.layers[entity.layer].addChild(entry.container)
    this.entries.set(entity.id, entry)

    return entry
  }

  private releaseEntity(id: string, entry: SceneEntry): void {
    this.layers[entry.layer].removeChild(entry.container)
    entry.container.label = id
    entry.container.visible = false
    entry.container.alpha = 1
    entry.container.rotation = 0
    entry.sprite.alpha = 1
    entry.sprite.tint = 0xffffff
    entry.progressBack?.clear()
    entry.progressFill?.clear()

    const pool = this.entryPools.get(entry.signature) ?? []
    pool.push(entry)
    this.entryPools.set(entry.signature, pool)
  }

  private syncParticleEnemies(frame: GameRenderFrame, enemies: readonly GameRenderEntity[]): void {
    this.releaseParticleEnemies()

    for (const enemy of enemies) {
      const texture = this.texture(enemy.assetAlias)
      const layer = this.particleLayer(enemy.assetAlias, texture, frame.bounds)
      const particle = layer.pool.pop() ?? new Particle(texture)
      const size = entitySize(enemy)

      particle.texture = texture
      particle.x = enemy.position.x
      particle.y = enemy.position.y - (enemy.heightOffset ?? 0)
      particle.anchorX = enemy.anchor?.x ?? 0.5
      particle.anchorY = enemy.anchor?.y ?? 0.5
      particle.rotation = 0
      particle.scaleX = size.x / 64
      particle.scaleY = size.y / 64
      particle.alpha = Math.min(enemy.alpha, 0.72)
      particle.tint = enemy.tint ?? 0xffffff
      layer.container.particleChildren.push(particle)
    }

    for (const layer of this.particleLayers.values()) {
      layer.container.update()
    }
  }

  private releaseParticleEnemies(): void {
    for (const layer of this.particleLayers.values()) {
      layer.pool.push(...layer.container.particleChildren)
      layer.container.particleChildren.length = 0
      layer.container.update()
    }
  }

  private particleLayer(alias: GameAssetAlias, texture: Texture, bounds: GameRenderFrame['bounds']): ParticleLayer {
    const existing = this.particleLayers.get(alias)

    if (existing) {
      existing.container.boundsArea = renderBoundsRectangle(bounds)
      return existing
    }

    const container = new ParticleContainer<Particle>({
      label: `particle-enemy-layer:${alias}`,
      texture,
      dynamicProperties: {
        position: true,
        rotation: false,
        vertex: true,
        uvs: false,
        color: true,
      },
      boundsArea: renderBoundsRectangle(bounds),
    })
    const layer = { container, pool: [] }

    container.zIndex = 1900
    this.layers.world.addChild(container)
    this.particleLayers.set(alias, layer)

    return layer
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

    for (const player of selectOverheadPlayers(frame, options)) {
      visiblePlayerIds.add(player.id)
      this.syncPlayerOverhead(player, frame.camera, options)
    }

    for (const [id, entry] of this.overheads) {
      if (!visiblePlayerIds.has(id)) {
        this.releasePlayerOverhead(entry)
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
    const signature = local ? 'local' : 'remote'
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
    if (entry.label.text !== label) {
      entry.label.text = label
    }
  }

  private replacePlayerOverhead(
    id: string,
    signature: string,
    label: string,
    local: boolean,
  ): PlayerOverheadEntry {
    const existing = this.overheads.get(id)

    if (existing) {
      this.releasePlayerOverhead(existing)
    }

    const entry = this.acquirePlayerOverhead(signature, label, local)

    entry.container.label = `${id}:overhead`
    entry.container.visible = true
    this.overheadLayer.addChild(entry.container)
    this.overheads.set(id, entry)

    return entry
  }

  private acquirePlayerOverhead(signature: string, label: string, local: boolean): PlayerOverheadEntry {
    const pool = this.overheadPools.get(signature)
    const entry = pool?.pop() ?? createPlayerOverheadEntry(
      signature,
      label,
      local,
      this.texture(GAME_ASSET_ALIASES.uiPlayerNameplate),
      this.texture(local ? GAME_ASSET_ALIASES.uiLocalPlayerMarker : GAME_ASSET_ALIASES.uiRemotePlayerMarker),
    )

    entry.label.text = label
    entry.signature = signature

    return entry
  }

  private releasePlayerOverhead(entry: PlayerOverheadEntry): void {
    this.overheadLayer.removeChild(entry.container)
    entry.container.visible = false
    entry.container.alpha = 1

    const pool = this.overheadPools.get(entry.signature) ?? []
    pool.push(entry)
    this.overheadPools.set(entry.signature, pool)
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

function createSceneEntry(entity: GameRenderEntity, texture: Texture, signature: string): SceneEntry {
  const container = new Container({ label: entity.id })
  const progressBack = entityProgressColor(entity) === null ? null : new Graphics()
  const progressFill = entityProgressColor(entity) === null ? null : new Graphics()
  const sprite = new Sprite({
    texture,
    anchor: entity.anchor ?? 0.5,
  })

  if (progressBack && progressFill) {
    container.addChild(progressBack, progressFill)
  }

  container.addChild(sprite)

  return {
    container,
    progressBack,
    progressFill,
    sprite,
    signature,
    layer: entity.layer,
  }
}

function createPlayerOverheadEntry(
  signature: string,
  label: string,
  local: boolean,
  plateTexture: Texture,
  markerTexture: Texture,
): PlayerOverheadEntry {
  const container = new Container()
  const plate = new Sprite({
    texture: plateTexture,
    anchor: 0.5,
  })
  const marker = new Sprite({
    texture: markerTexture,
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

  text.anchor.set(0.5)
  container.addChild(plate, marker, text)

  return {
    container,
    marker,
    plate,
    label: text,
    signature,
  }
}

function selectPresentationEntities(frame: GameRenderFrame): RenderPresentationSelection {
  const selectedIds = new Set<string>()
  const visiblePrimaryEntities = frame.entities.filter(entity =>
    !shadowOwnerId(entity)
    && isEntityInsideCullMargin(frame.camera, entity, presentationCullMargin(entity)),
  )

  for (const entity of visiblePrimaryEntities) {
    if (entity.kind === 'arena-floor') {
      selectedIds.add(entity.id)
    }
  }

  selectBudgetedEntities(
    visiblePrimaryEntities.filter(entity => entity.kind === 'player'),
    GAME_RENDER_PRESENTATION_BUDGETS.players.fullSprites,
    frame.camera,
    selectedIds,
  )
  const fullEnemyIds = selectBudgetedEntities(
    visiblePrimaryEntities.filter(entity =>
      entity.kind === 'enemy'
      && (
        entityDistanceToCamera(frame.camera, entity) <= GAME_RENDER_PRESENTATION_BUDGETS.enemies.fullDetailRadiusWorld
        || isEntityInsideViewport(frame.camera, entity)
      ),
    ),
    GAME_RENDER_PRESENTATION_BUDGETS.enemies.fullSprites,
    frame.camera,
    selectedIds,
  )
  selectBudgetedEntities(
    visiblePrimaryEntities.filter(entity => entity.kind === 'projectile'),
    GAME_RENDER_PRESENTATION_BUDGETS.projectiles.fullSprites,
    frame.camera,
    selectedIds,
  )
  selectBudgetedEntities(
    visiblePrimaryEntities.filter(entity => entity.kind === 'pickup'),
    GAME_RENDER_PRESENTATION_BUDGETS.pickups.fullSprites,
    frame.camera,
    selectedIds,
  )
  selectBudgetedEntities(
    visiblePrimaryEntities.filter(entity => entity.kind === 'arena-object'),
    GAME_RENDER_PRESENTATION_BUDGETS.breakables.fullSprites,
    frame.camera,
    selectedIds,
  )
  selectBudgetedEntities(
    visiblePrimaryEntities.filter(entity => entity.kind === 'effect' || entity.kind === 'ui-marker'),
    GAME_RENDER_PRESENTATION_BUDGETS.effects.fullSprites,
    frame.camera,
    selectedIds,
  )

  const particleEnemies = visiblePrimaryEntities
    .filter(entity => entity.kind === 'enemy' && !fullEnemyIds.has(entity.id))
    .sort((left, right) => entityPresentationPriority(frame.camera, right) - entityPresentationPriority(frame.camera, left)
      || left.id.localeCompare(right.id))
    .slice(0, GAME_RENDER_PRESENTATION_BUDGETS.enemies.particleSprites)

  const entities = frame.entities.filter((entity) => {
    const ownerId = shadowOwnerId(entity)

    if (ownerId) {
      return selectedIds.has(ownerId) && isEntityInsideCullMargin(frame.camera, entity, presentationCullMargin(entity))
    }

    const uiOwner = uiMarkerOwnerId(entity)

    if (uiOwner && !selectedIds.has(uiOwner)) {
      return false
    }

    return selectedIds.has(entity.id)
  })

  return { entities, particleEnemies }
}

function selectBudgetedEntities(
  entities: readonly GameRenderEntity[],
  budget: number,
  camera: GameRenderCamera,
  selectedIds: Set<string>,
): Set<string> {
  const selected = new Set<string>()

  for (const entity of [...entities]
    .sort((left, right) => entityPresentationPriority(camera, right) - entityPresentationPriority(camera, left)
      || left.id.localeCompare(right.id))
    .slice(0, budget)) {
    selected.add(entity.id)
    selectedIds.add(entity.id)
  }

  return selected
}

function selectOverheadPlayers(frame: GameRenderFrame, options: GameSceneRendererOptions): GameRenderEntity[] {
  const candidates = frame.entities
    .filter(entity => entity.kind === 'player')
    .filter(entity => isEntityInsideCullMargin(frame.camera, entity, GAME_RENDER_PRESENTATION_BUDGETS.players.cullMarginPx))
    .sort((left, right) => overheadPriority(frame.camera, right, options) - overheadPriority(frame.camera, left, options)
      || left.id.localeCompare(right.id))
  const selected: GameRenderEntity[] = []
  let remoteNames = 0

  for (const entity of candidates) {
    const playerId = entity.id.replace(/^player:/, '')
    const local = isSameComputerPlayer(playerId, options.localPlayerIds)
    const focused = playerId === options.focusedPlayerId

    if (!local && !focused && remoteNames >= GAME_RENDER_PRESENTATION_BUDGETS.players.remoteNames) {
      continue
    }

    selected.push(entity)

    if (!local && !focused) {
      remoteNames += 1
    }

    if (selected.length >= GAME_RENDER_PRESENTATION_BUDGETS.players.labels) {
      break
    }
  }

  return selected
}

function overheadPriority(
  camera: GameRenderCamera,
  entity: GameRenderEntity,
  options: GameSceneRendererOptions,
): number {
  const playerId = entity.id.replace(/^player:/, '')
  const local = isSameComputerPlayer(playerId, options.localPlayerIds)
  const focused = playerId === options.focusedPlayerId

  return (focused ? 1_000_000 : 0)
    + (local ? 900_000 - localPlayerIndex(playerId) : 0)
    + (isEntityInsideViewport(camera, entity) ? 20_000 : 0)
    - entityDistanceToCamera(camera, entity)
}

function entityPresentationPriority(camera: GameRenderCamera, entity: GameRenderEntity): number {
  const kindPriority = entity.kind === 'player'
    ? 60_000
    : entity.kind === 'projectile'
      ? 50_000
      : entity.kind === 'enemy'
        ? 40_000
        : entity.kind === 'pickup'
          ? 30_000
          : entity.kind === 'ui-marker'
            ? 20_000
            : entity.kind === 'arena-object'
              ? 10_000
              : 0

  return kindPriority
    + (isEntityInsideViewport(camera, entity) ? 5_000 : 0)
    - entityDistanceToCamera(camera, entity)
}

function presentationCullMargin(entity: GameRenderEntity): number {
  if (entity.kind === 'player') {
    return GAME_RENDER_PRESENTATION_BUDGETS.players.cullMarginPx
  }

  if (entity.kind === 'enemy') {
    return GAME_RENDER_PRESENTATION_BUDGETS.enemies.cullMarginPx
  }

  if (entity.kind === 'projectile') {
    return GAME_RENDER_PRESENTATION_BUDGETS.projectiles.cullMarginPx
  }

  if (entity.kind === 'pickup') {
    return GAME_RENDER_PRESENTATION_BUDGETS.pickups.cullMarginPx
  }

  if (entity.kind === 'arena-object') {
    return GAME_RENDER_PRESENTATION_BUDGETS.breakables.cullMarginPx
  }

  return GAME_RENDER_PRESENTATION_BUDGETS.effects.cullMarginPx
}

function isEntityInsideViewport(camera: GameRenderCamera, entity: GameRenderEntity): boolean {
  return isEntityInsideCullMargin(camera, entity, 0)
}

function isEntityInsideCullMargin(camera: GameRenderCamera, entity: GameRenderEntity, marginPx: number): boolean {
  const screen = gameRenderWorldToViewportPoint(camera, entity.position, entity.heightOffset ?? 0)
  const size = entitySize(entity)
  const radiusPx = Math.max(size.x, size.y) * pixelsPerWorldUnitForCamera(camera) * 0.5
  const margin = marginPx + radiusPx

  return screen.x >= -margin
    && screen.x <= camera.viewport.width + margin
    && screen.y >= -margin
    && screen.y <= camera.viewport.height + margin
}

function entityDistanceToCamera(camera: GameRenderCamera, entity: GameRenderEntity): number {
  return Math.hypot(entity.position.x - camera.position.x, entity.position.y - camera.position.y)
}

function shadowOwnerId(entity: GameRenderEntity): string | null {
  const match = /^shadow:(.+)$/.exec(entity.id)

  return match?.[1] ?? null
}

function uiMarkerOwnerId(entity: GameRenderEntity): string | null {
  if (entity.kind !== 'ui-marker') {
    return null
  }

  const playerMatch = /^ui:(?:health|weapon|ammo|downed|revive):(.+)$/.exec(entity.id)

  if (playerMatch) {
    return `player:${playerMatch[1]}`
  }

  const projectileMatch = /^ui:grenade-blast:(.+)$/.exec(entity.id)

  if (projectileMatch) {
    return `projectile:${projectileMatch[1]}`
  }

  return null
}

function localPlayerIndex(playerId: string): number {
  const index = simulationPlayerIds.indexOf(playerId as typeof simulationPlayerIds[number])

  return index === -1 ? simulationPlayerIds.length : index
}

function renderBoundsRectangle(bounds: GameRenderFrame['bounds']): Rectangle {
  return new Rectangle(
    bounds.min.x,
    bounds.min.y,
    bounds.max.x - bounds.min.x,
    bounds.max.y - bounds.min.y,
  )
}

function pixelsPerWorldUnitForCamera(camera: GameRenderCamera): number {
  return Math.max(1, camera.scale * GAME_RENDER_WORLD_UNIT_PX)
}

function entitySignature(entity: GameRenderEntity): string {
  return `${entity.layer}:${entity.kind}:${entity.assetAlias}`
}

function entityOwnsRotation(entity: GameRenderEntity): boolean {
  return entity.kind !== 'player'
    && entity.kind !== 'enemy'
    && entity.kind !== 'ui-marker'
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
