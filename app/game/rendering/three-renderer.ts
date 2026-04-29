import {
  AdditiveBlending,
  AmbientLight,
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  GridHelper,
  Group,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OrthographicCamera,
  PCFSoftShadowMap,
  PlaneGeometry,
  RingGeometry,
  Scene,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
  type Object3D,
} from 'three'

import { GAME_ASSET_ALIASES } from '../assets/manifest'
import type { SimulationEvent, SimulationSnapshot } from '../simulation'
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
  GameSceneRendererOptions,
  GameSceneRenderOptions,
} from './types'

interface SceneEntry {
  group: Group
  signature: string
  materials: TintableMaterial[]
}

interface ThreeCameraPlan {
  left: number
  right: number
  top: number
  bottom: number
  position: Vector3
  target: Vector3
}

type TintableMaterial = MeshBasicMaterial | MeshStandardMaterial

const MAX_ACTIVE_RENDER_EFFECTS = 160
const CAMERA_OFFSET = new Vector3(0, 16, 17)
const FLOOR_Y = 0
const SURFACE_Y = 0.025
const HEALTH_BAR_WIDTH = 0.96

const baseMaterials = {
  concrete: standardMaterial(0x293638, 0.95, 0.05),
  wall: standardMaterial(0x4b585c, 0.82, 0.08),
  wallDark: standardMaterial(0x263136, 0.9, 0.04),
  crate: standardMaterial(0x9b6334, 0.82, 0.06),
  crateTrim: standardMaterial(0xd19350, 0.78, 0.08),
  barrel: standardMaterial(0xa51f2b, 0.55, 0.22),
  barrelBand: standardMaterial(0x262c30, 0.62, 0.32),
  debris: standardMaterial(0x8d633c, 0.86, 0.05),
  playerHost: standardMaterial(0x16333b, 0.72, 0.08),
  playerGuest: standardMaterial(0x261f33, 0.72, 0.08),
  playerAccentHost: standardMaterial(0x34d8c0, 0.42, 0.18),
  playerAccentGuest: standardMaterial(0xf0b64d, 0.48, 0.18),
  skin: standardMaterial(0xe0b995, 0.72, 0.02),
  visorHost: standardMaterial(0x80e8ff, 0.32, 0.12, 0x1fb4d8, 0.8),
  visorGuest: standardMaterial(0xff8faf, 0.32, 0.12, 0xd14672, 0.8),
  weapon: standardMaterial(0x1a2024, 0.58, 0.42),
  weaponLight: standardMaterial(0xdbe7e8, 0.35, 0.2),
  zombie: standardMaterial(0x5f9f4d, 0.88, 0.04),
  zombieDark: standardMaterial(0x2d4427, 0.94, 0.02),
  brute: standardMaterial(0x5c7b61, 0.88, 0.04),
  runner: standardMaterial(0x77b05a, 0.86, 0.04),
  hostileGlow: standardMaterial(0xff675c, 0.38, 0.1, 0xb3302e, 0.65),
  pickupHealth: standardMaterial(0xe7f4ef, 0.58, 0.03),
  pickupAmmo: standardMaterial(0xe6bd5d, 0.62, 0.1),
  pickupShotgun: standardMaterial(0x91a4a8, 0.68, 0.16),
  pickupGrenade: standardMaterial(0x7cac60, 0.7, 0.08),
  projectile: standardMaterial(0xf0ce77, 0.42, 0.26, 0xffca55, 0.2),
  grenade: standardMaterial(0x33473d, 0.82, 0.08),
  markerBlue: basicMaterial(0x67d8ff, 0.78),
  markerOrange: basicMaterial(0xffb45c, 0.72),
  markerRed: basicMaterial(0xff6674, 0.76),
  markerGreen: basicMaterial(0x9fffd0, 0.72),
  healthBarBack: basicMaterial(0x111718, 0.82),
  healthBarEmpty: basicMaterial(0x311b1f, 0.9),
  healthBarFill: basicMaterial(0x44e060, 0.96),
  spark: basicMaterial(0xfff0a4, 0.9),
  explosion: basicMaterial(0xff8f3c, 0.78),
}

export class GameSceneRenderer {
  private readonly activeEffects: GameRenderEffect[] = []
  private readonly entries = new Map<string, SceneEntry>()
  private readonly frameBuffer = new GameRenderFrameBuffer()
  private readonly scene = new Scene()
  private readonly world = new Group()
  private readonly dynamicLayer = new Group()
  private readonly floorGroup = new Group()
  private readonly floorMesh = new Mesh(new PlaneGeometry(1, 1), baseMaterials.concrete.clone())
  private readonly grid = new GridHelper(1, 1, 0x516064, 0x384549)
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 200)
  private previousEffectSnapshot: SimulationSnapshot | null = null
  private destroyed = false

  private constructor(
    private readonly renderer: WebGLRenderer,
    private readonly container: HTMLElement,
    private readonly options: GameSceneRendererOptions,
  ) {
    this.scene.background = new Color(0x1f2b2d)
    this.scene.add(this.world)
    this.world.add(this.floorGroup, this.dynamicLayer)
    this.configureCamera()
    this.configureLights()
    this.configureFloor()
  }

  static async mount(
    container: HTMLElement,
    options: GameSceneRendererOptions = {},
  ): Promise<GameSceneRenderer> {
    const renderer = new WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    })

    renderer.setClearColor(0x1f2b2d, 1)
    renderer.setPixelRatio(window.devicePixelRatio)
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = PCFSoftShadowMap
    renderer.domElement.className = 'block h-full w-full'
    container.appendChild(renderer.domElement)

    return new GameSceneRenderer(renderer, container, options)
  }

  renderSnapshot(snapshot: SimulationSnapshot, options: GameSceneRenderOptions): GameRenderFrame {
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

    this.renderer.setSize(width, height, false)
  }

  destroy(): void {
    if (this.destroyed) {
      return
    }

    this.destroyed = true
    this.previousEffectSnapshot = null
    this.entries.forEach(entry => disposeObject(entry.group))
    this.entries.clear()
    disposeObject(this.floorGroup)
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }

  private renderFrame(frame: GameRenderFrame): void {
    this.resize(frame.camera.viewport.width, frame.camera.viewport.height)
    this.syncCamera(frame.camera)
    this.syncFloor(frame)

    const visibleEntityIds = new Set<string>()

    for (const entity of frame.entities) {
      if (!shouldRenderEntity(entity)) {
        continue
      }

      visibleEntityIds.add(entity.id)
      this.syncEntity(entity)
    }

    for (const [id, entry] of this.entries) {
      if (!visibleEntityIds.has(id)) {
        this.dynamicLayer.remove(entry.group)
        disposeObject(entry.group)
        this.entries.delete(id)
      }
    }

    this.renderer.render(this.scene, this.camera)
  }

  private syncCamera(camera: GameRenderCamera): void {
    const plan = resolveThreeCameraPlan(camera)

    this.camera.left = plan.left
    this.camera.right = plan.right
    this.camera.top = plan.top
    this.camera.bottom = plan.bottom
    this.camera.position.copy(plan.position)
    this.camera.lookAt(plan.target)
    this.camera.updateProjectionMatrix()
  }

  private syncFloor(frame: GameRenderFrame): void {
    const width = frame.bounds.max.x - frame.bounds.min.x
    const depth = frame.bounds.max.y - frame.bounds.min.y
    const centerX = (frame.bounds.min.x + frame.bounds.max.x) / 2
    const centerZ = (frame.bounds.min.y + frame.bounds.max.y) / 2

    this.floorMesh.scale.set(width, depth, 1)
    this.floorMesh.position.set(centerX, FLOOR_Y, centerZ)
    this.grid.scale.set(width, 1, depth)
    this.grid.position.set(centerX, SURFACE_Y, centerZ)
  }

  private syncEntity(entity: GameRenderEntity): void {
    const signature = sceneObjectSignature(entity)
    const existing = this.entries.get(entity.id)
    const entry = existing?.signature === signature
      ? existing
      : this.replaceEntity(entity, signature, existing)

    entry.group.position.set(entity.position.x, entity.heightOffset ?? 0, entity.position.y)
    entry.group.rotation.y = entity.kind === 'ui-marker' ? 0 : simulationAngleToThreeYaw(entity.rotation)
    applyEntityScale(entry.group, entity)
    applyEntityMaterialState(entry.materials, entity)
    applyEntityPresentationState(entry.group, entity)
  }

  private replaceEntity(
    entity: GameRenderEntity,
    signature: string,
    existing: SceneEntry | undefined,
  ): SceneEntry {
    if (existing) {
      this.dynamicLayer.remove(existing.group)
      disposeObject(existing.group)
    }

    const group = createEntityGroup(entity)
    const entry = {
      group,
      signature,
      materials: collectTintableMaterials(group),
    }

    this.dynamicLayer.add(group)
    this.entries.set(entity.id, entry)

    return entry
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

  private configureCamera(): void {
    this.camera.up.set(0, 1, 0)
  }

  private configureLights(): void {
    this.scene.add(new AmbientLight(0xb8c4b1, 1.8))

    const keyLight = new DirectionalLight(0xffffff, 2.8)
    keyLight.position.set(-9, 16, 10)
    keyLight.castShadow = true
    keyLight.shadow.mapSize.set(2048, 2048)
    keyLight.shadow.camera.near = 1
    keyLight.shadow.camera.far = 60
    keyLight.shadow.camera.left = -28
    keyLight.shadow.camera.right = 28
    keyLight.shadow.camera.top = 28
    keyLight.shadow.camera.bottom = -28
    this.scene.add(keyLight)
  }

  private configureFloor(): void {
    this.floorMesh.rotation.x = -Math.PI / 2
    this.floorMesh.receiveShadow = true
    this.floorGroup.add(this.floorMesh)

    this.grid.material = new LineBasicMaterial({
      color: 0x566468,
      opacity: 0.28,
      transparent: true,
    })
    this.grid.position.y = SURFACE_Y
    this.floorGroup.add(this.grid)
  }
}

export async function createGameSceneRenderer(
  container: HTMLElement,
  options: GameSceneRendererOptions = {},
): Promise<GameSceneRenderer> {
  return GameSceneRenderer.mount(container, options)
}

export function simulationAngleToThreeYaw(angle: number): number {
  return -angle
}

export function resolveThreeCameraPlan(camera: GameRenderCamera): ThreeCameraPlan {
  const pixelsPerWorldUnit = Math.max(1, camera.scale * GAME_RENDER_WORLD_UNIT_PX)
  const halfWidth = camera.viewport.width / pixelsPerWorldUnit / 2
  const halfHeight = camera.viewport.height / pixelsPerWorldUnit / 2
  const target = new Vector3(camera.position.x, 0, camera.position.y)

  return {
    left: -halfWidth,
    right: halfWidth,
    top: halfHeight,
    bottom: -halfHeight,
    position: target.clone().add(CAMERA_OFFSET),
    target,
  }
}

export function sceneObjectSignature(entity: GameRenderEntity): string {
  if (entity.kind === 'arena-object') {
    return `${entity.kind}:${entity.assetAlias}`
  }

  if (entity.kind === 'pickup' || entity.kind === 'projectile') {
    return `${entity.kind}:${entity.assetAlias}`
  }

  if (entity.kind === 'effect') {
    return `${entity.kind}:${effectPresentationKind(entity)}`
  }

  if (entity.kind === 'ui-marker') {
    return `${entity.kind}:${uiMarkerPresentationKind(entity)}`
  }

  if (entity.kind === 'player') {
    return `${entity.kind}:${entity.id}`
  }

  if (entity.kind === 'enemy') {
    return `${entity.kind}:${entity.assetAlias}`
  }

  return entity.kind
}

function shouldRenderEntity(entity: GameRenderEntity): boolean {
  return entity.kind !== 'arena-floor'
    && entity.assetAlias !== GAME_ASSET_ALIASES.effectGroundShadow
}

function createEntityGroup(entity: GameRenderEntity): Group {
  switch (entity.kind) {
    case 'player':
      return createPlayerModel(entity.id)
    case 'enemy':
      return createEnemyModel(entity)
    case 'arena-object':
      return createArenaObjectModel(entity)
    case 'pickup':
      return createPickupModel(entity)
    case 'projectile':
      return createProjectileModel(entity)
    case 'effect':
      return createEffectModel(entity)
    case 'ui-marker':
      return createUiMarkerModel(entity)
    case 'arena-floor':
      return new Group()
  }
}

function createPlayerModel(id: string): Group {
  const playerIndex = Number(id.replace('player:player', '')) || 1
  const host = playerIndex === 1
  const group = new Group()
  const bodyMaterial = cloneMaterial(host ? baseMaterials.playerHost : baseMaterials.playerGuest)
  const accentMaterial = cloneMaterial(host ? baseMaterials.playerAccentHost : baseMaterials.playerAccentGuest)
  const visorMaterial = cloneMaterial(host ? baseMaterials.visorHost : baseMaterials.visorGuest)

  addBox(group, { x: 0, y: 0.38, z: 0 }, { x: 0.72, y: 0.72, z: 0.46 }, bodyMaterial)
  addBox(group, { x: 0.17, y: 0.88, z: 0 }, { x: 0.42, y: 0.34, z: 0.38 }, baseMaterials.skin)
  addBox(group, { x: 0.25, y: 1.04, z: 0 }, { x: 0.48, y: 0.18, z: 0.42 }, baseMaterials.weapon)
  addBox(group, { x: 0.42, y: 0.9, z: 0 }, { x: 0.08, y: 0.1, z: 0.34 }, visorMaterial)
  addBox(group, { x: 0.12, y: 0.48, z: -0.35 }, { x: 0.18, y: 0.46, z: 0.16 }, accentMaterial)
  addBox(group, { x: 0.12, y: 0.48, z: 0.35 }, { x: 0.18, y: 0.46, z: 0.16 }, accentMaterial)
  addBox(group, { x: -0.16, y: 0.1, z: -0.16 }, { x: 0.18, y: 0.2, z: 0.16 }, baseMaterials.weapon)
  addBox(group, { x: -0.16, y: 0.1, z: 0.16 }, { x: 0.18, y: 0.2, z: 0.16 }, baseMaterials.weapon)
  addBox(group, { x: 0.62, y: 0.48, z: 0 }, { x: 0.7, y: 0.16, z: 0.18 }, baseMaterials.weapon)
  addBox(group, { x: 1.01, y: 0.48, z: 0 }, { x: 0.18, y: 0.2, z: 0.2 }, baseMaterials.weaponLight)

  return group
}

function createEnemyModel(entity: GameRenderEntity): Group {
  const brute = entity.assetAlias === GAME_ASSET_ALIASES.enemyBrute
  const runner = entity.tint === 0xffb45c
  const group = new Group()
  const bodyMaterial = cloneMaterial(brute ? baseMaterials.brute : runner ? baseMaterials.runner : baseMaterials.zombie)

  addBox(group, { x: -0.03, y: 0.35, z: 0 }, { x: brute ? 0.82 : 0.68, y: brute ? 0.72 : 0.58, z: brute ? 0.55 : 0.46 }, bodyMaterial)
  addBox(group, { x: 0.18, y: brute ? 0.85 : 0.75, z: 0 }, { x: brute ? 0.48 : 0.38, y: brute ? 0.36 : 0.3, z: brute ? 0.48 : 0.38 }, bodyMaterial)
  addBox(group, { x: 0.4, y: brute ? 0.86 : 0.76, z: 0 }, { x: 0.08, y: 0.1, z: brute ? 0.38 : 0.3 }, baseMaterials.hostileGlow)
  addBox(group, { x: 0.14, y: 0.3, z: -0.42 }, { x: brute ? 0.58 : 0.48, y: 0.16, z: 0.14 }, bodyMaterial)
  addBox(group, { x: 0.14, y: 0.3, z: 0.42 }, { x: brute ? 0.58 : 0.48, y: 0.16, z: 0.14 }, bodyMaterial)
  addBox(group, { x: -0.14, y: 0.08, z: -0.16 }, { x: 0.2, y: 0.16, z: 0.16 }, baseMaterials.zombieDark)
  addBox(group, { x: -0.14, y: 0.08, z: 0.16 }, { x: 0.2, y: 0.16, z: 0.16 }, baseMaterials.zombieDark)

  return group
}

function createArenaObjectModel(entity: GameRenderEntity): Group {
  if (entity.assetAlias === GAME_ASSET_ALIASES.breakableCrate) {
    return createCrateModel()
  }

  if (entity.assetAlias === GAME_ASSET_ALIASES.breakableBarrel) {
    return createBarrelModel()
  }

  if (entity.assetAlias === GAME_ASSET_ALIASES.breakableDebris) {
    return createDebrisModel()
  }

  if (entity.assetAlias === GAME_ASSET_ALIASES.arenaEntranceMarker) {
    return createEntranceMarkerModel()
  }

  if (entity.assetAlias === GAME_ASSET_ALIASES.arenaSpawnMarker) {
    return createSpawnMarkerModel()
  }

  const group = new Group()

  addBox(group, { x: 0, y: 0.45, z: 0 }, { x: 1, y: 0.9, z: 1 }, baseMaterials.wall)
  addBox(group, { x: 0, y: 0.96, z: 0 }, { x: 1.04, y: 0.12, z: 1.04 }, baseMaterials.wallDark)

  return group
}

function createCrateModel(): Group {
  const group = new Group()

  addBox(group, { x: 0, y: 0.36, z: 0 }, { x: 0.78, y: 0.72, z: 0.78 }, baseMaterials.crate)
  addBox(group, { x: 0, y: 0.76, z: 0 }, { x: 0.86, y: 0.08, z: 0.86 }, baseMaterials.crateTrim)
  addBox(group, { x: 0, y: 0.38, z: 0 }, { x: 0.9, y: 0.1, z: 0.14 }, baseMaterials.crateTrim)
  addBox(group, { x: 0, y: 0.38, z: 0 }, { x: 0.14, y: 0.1, z: 0.9 }, baseMaterials.crateTrim)

  return group
}

function createBarrelModel(): Group {
  const group = new Group()
  const barrel = new Mesh(new CylinderGeometry(0.34, 0.36, 0.82, 18), cloneMaterial(baseMaterials.barrel))
  const top = new Mesh(new CylinderGeometry(0.36, 0.36, 0.08, 18), cloneMaterial(baseMaterials.barrelBand))
  const band = new Mesh(new CylinderGeometry(0.365, 0.365, 0.08, 18), cloneMaterial(baseMaterials.barrelBand))
  const warning = new Mesh(new ConeGeometry(0.16, 0.04, 3), cloneMaterial(baseMaterials.pickupAmmo))

  barrel.position.y = 0.41
  top.position.y = 0.86
  band.position.y = 0.46
  warning.position.set(0.02, 0.93, 0)
  warning.rotation.y = Math.PI / 2
  group.add(barrel, top, band, warning)
  configureShadow(group)

  return group
}

function createDebrisModel(): Group {
  const group = new Group()

  addBox(group, { x: 0, y: 0.11, z: 0 }, { x: 0.44, y: 0.16, z: 0.22 }, baseMaterials.debris)
  group.rotation.y = Math.PI / 5

  return group
}

function createEntranceMarkerModel(): Group {
  const group = new Group()

  addBox(group, { x: 0, y: SURFACE_Y, z: 0 }, { x: 1.1, y: 0.03, z: 0.3 }, baseMaterials.markerRed)
  addBox(group, { x: 0.42, y: SURFACE_Y + 0.02, z: 0 }, { x: 0.34, y: 0.04, z: 0.52 }, baseMaterials.markerRed)

  return group
}

function createSpawnMarkerModel(): Group {
  const group = new Group()
  const ring = new Mesh(new RingGeometry(0.34, 0.46, 6), cloneMaterial(baseMaterials.markerGreen))

  ring.rotation.x = -Math.PI / 2
  ring.position.y = SURFACE_Y
  group.add(ring)

  return group
}

function createPickupModel(entity: GameRenderEntity): Group {
  const group = new Group()
  const material = pickupMaterial(entity)

  addBox(group, { x: 0, y: 0.18, z: 0 }, { x: 0.46, y: 0.36, z: 0.46 }, material)

  if (entity.assetAlias === GAME_ASSET_ALIASES.pickupHealth) {
    addBox(group, { x: 0.01, y: 0.42, z: 0 }, { x: 0.08, y: 0.06, z: 0.3 }, baseMaterials.markerRed)
    addBox(group, { x: 0.01, y: 0.42, z: 0 }, { x: 0.3, y: 0.06, z: 0.08 }, baseMaterials.markerRed)
  }
  else if (entity.assetAlias === GAME_ASSET_ALIASES.pickupGrenades) {
    const sphere = new Mesh(new SphereGeometry(0.18, 12, 8), cloneMaterial(baseMaterials.grenade))
    sphere.position.y = 0.48
    sphere.castShadow = true
    group.add(sphere)
  }
  else {
    addBox(group, { x: 0.05, y: 0.45, z: 0 }, { x: 0.44, y: 0.08, z: 0.1 }, baseMaterials.weapon)
  }

  return group
}

function createProjectileModel(entity: GameRenderEntity): Group {
  const group = new Group()

  if (entity.assetAlias === GAME_ASSET_ALIASES.projectileGrenade) {
    const grenade = new Mesh(new SphereGeometry(0.18, 12, 8), cloneMaterial(baseMaterials.grenade))
    grenade.position.y = 0.42
    grenade.castShadow = true
    group.add(grenade)
    return group
  }

  addBox(
    group,
    { x: 0, y: 0.32, z: 0 },
    entity.assetAlias === GAME_ASSET_ALIASES.projectileShotgunPellet
      ? { x: 0.26, y: 0.08, z: 0.08 }
      : { x: 0.44, y: 0.08, z: 0.08 },
    baseMaterials.projectile,
  )

  return group
}

function createEffectModel(entity: GameRenderEntity): Group {
  const group = new Group()

  switch (effectPresentationKind(entity)) {
    case 'explosion':
      group.add(glowSphere(0.42, baseMaterials.explosion))
      group.add(glowSphere(0.22, baseMaterials.spark))
      return group
    case 'ring':
      return createGroundRing(baseMaterials.markerOrange, 0.46, 0.54)
    case 'debris':
      return createDebrisModel()
    case 'streak':
      addBox(group, { x: 0, y: 0.2, z: 0 }, { x: 0.76, y: 0.05, z: 0.05 }, baseMaterials.spark)
      return group
    case 'spark':
    default:
      group.add(glowSphere(0.16, baseMaterials.spark))
      return group
  }
}

function createUiMarkerModel(entity: GameRenderEntity): Group {
  if (uiMarkerPresentationKind(entity) === 'health-bar') {
    return createHealthBarModel()
  }

  if (uiMarkerPresentationKind(entity) === 'weapon-indicator') {
    return createWeaponIndicatorModel(entity)
  }

  if (entity.assetAlias === GAME_ASSET_ALIASES.uiDownedMarker) {
    const group = new Group()

    addBox(group, { x: 0, y: 0.08, z: 0 }, { x: 0.62, y: 0.05, z: 0.08 }, baseMaterials.markerRed).rotation.y = Math.PI / 4
    addBox(group, { x: 0, y: 0.08, z: 0 }, { x: 0.62, y: 0.05, z: 0.08 }, baseMaterials.markerRed).rotation.y = -Math.PI / 4

    return group
  }

  return createGroundRing(
    entity.tint === 0xff7a68 ? baseMaterials.markerRed : baseMaterials.markerBlue,
    0.42,
    0.5,
  )
}

function createGroundRing(material: TintableMaterial, innerRadius: number, outerRadius: number): Group {
  const group = new Group()
  const ring = new Mesh(new RingGeometry(innerRadius, outerRadius, 36), cloneMaterial(material))

  ring.rotation.x = -Math.PI / 2
  ring.position.y = SURFACE_Y
  group.add(ring)

  return group
}

function createHealthBarModel(): Group {
  const group = new Group()
  const back = new Mesh(new BoxGeometry(1.08, 0.2, 0.035), cloneMaterial(baseMaterials.healthBarBack))
  const empty = new Mesh(new BoxGeometry(HEALTH_BAR_WIDTH, 0.1, 0.04), cloneMaterial(baseMaterials.healthBarEmpty))
  const fill = new Mesh(new BoxGeometry(HEALTH_BAR_WIDTH, 0.1, 0.045), cloneMaterial(baseMaterials.healthBarFill))

  empty.position.z = 0.025
  fill.name = 'health-fill'
  fill.position.z = 0.055
  group.add(back, empty, fill)

  return group
}

function createWeaponIndicatorModel(entity: GameRenderEntity): Group {
  const group = new Group()

  addBox(group, { x: 0, y: 0, z: 0 }, { x: 0.46, y: 0.28, z: 0.04 }, baseMaterials.healthBarBack)

  if (entity.assetAlias === GAME_ASSET_ALIASES.projectileGrenade) {
    const grenade = new Mesh(new SphereGeometry(0.12, 10, 8), cloneMaterial(baseMaterials.grenade))

    grenade.position.z = 0.05
    group.add(grenade)
    return group
  }

  if (entity.assetAlias === GAME_ASSET_ALIASES.pickupShotgun) {
    addBox(group, { x: 0.02, y: 0.04, z: 0.06 }, { x: 0.38, y: 0.05, z: 0.05 }, baseMaterials.weaponLight)
    addBox(group, { x: 0.02, y: -0.04, z: 0.06 }, { x: 0.38, y: 0.05, z: 0.05 }, baseMaterials.weaponLight)
    addBox(group, { x: -0.17, y: 0, z: 0.065 }, { x: 0.1, y: 0.16, z: 0.05 }, baseMaterials.weapon)
    return group
  }

  addBox(group, { x: 0.02, y: 0.02, z: 0.06 }, { x: 0.36, y: 0.07, z: 0.05 }, baseMaterials.projectile)
  addBox(group, { x: -0.12, y: -0.06, z: 0.065 }, { x: 0.12, y: 0.12, z: 0.05 }, baseMaterials.weapon)

  return group
}

function glowSphere(radius: number, material: TintableMaterial): Mesh {
  const mesh = new Mesh(new SphereGeometry(radius, 12, 8), cloneMaterial(material))

  mesh.position.y = radius

  return mesh
}

function pickupMaterial(entity: GameRenderEntity): TintableMaterial {
  if (entity.assetAlias === GAME_ASSET_ALIASES.pickupAmmo) {
    return baseMaterials.pickupAmmo
  }

  if (entity.assetAlias === GAME_ASSET_ALIASES.pickupShotgun) {
    return baseMaterials.pickupShotgun
  }

  if (entity.assetAlias === GAME_ASSET_ALIASES.pickupGrenades) {
    return baseMaterials.pickupGrenade
  }

  return baseMaterials.pickupHealth
}

function effectPresentationKind(entity: GameRenderEntity): 'debris' | 'explosion' | 'ring' | 'spark' | 'streak' {
  if (entity.assetAlias === GAME_ASSET_ALIASES.effectExplosionCore) {
    return 'explosion'
  }

  if (entity.assetAlias === GAME_ASSET_ALIASES.uiWaveMarker) {
    return 'ring'
  }

  if (entity.assetAlias === GAME_ASSET_ALIASES.breakableDebris) {
    return 'debris'
  }

  if (entity.id.includes('impulse') || entity.id.includes('muzzle') || entity.id.includes('trail')) {
    return 'streak'
  }

  return 'spark'
}

function uiMarkerPresentationKind(entity: GameRenderEntity): 'downed' | 'health-bar' | 'ring' | 'weapon-indicator' {
  if (entity.id.startsWith('ui:health:')) {
    return 'health-bar'
  }

  if (entity.id.startsWith('ui:weapon:')) {
    return 'weapon-indicator'
  }

  if (entity.assetAlias === GAME_ASSET_ALIASES.uiDownedMarker) {
    return 'downed'
  }

  return 'ring'
}

function addBox(
  group: Group,
  position: { x: number, y: number, z: number },
  size: { x: number, y: number, z: number },
  material: TintableMaterial,
): Mesh {
  const mesh = new Mesh(new BoxGeometry(size.x, size.y, size.z), cloneMaterial(material))

  mesh.position.set(position.x, position.y, position.z)
  mesh.castShadow = true
  mesh.receiveShadow = true
  group.add(mesh)

  return mesh
}

function applyEntityScale(group: Group, entity: GameRenderEntity): void {
  if (entity.size) {
    group.scale.set(entity.size.x, 1, entity.size.y)
    return
  }

  group.scale.setScalar(entity.scale)
}

function applyEntityMaterialState(materials: TintableMaterial[], entity: GameRenderEntity): void {
  for (const material of materials) {
    const baseColor = material.userData.baseColor as number | undefined
    const baseOpacity = material.userData.baseOpacity as number | undefined

    if (typeof baseColor === 'number') {
      material.color.setHex(entity.tint ?? baseColor)
    }

    material.opacity = (baseOpacity ?? 1) * entity.alpha
    material.transparent = material.opacity < 1
    material.depthWrite = material.opacity >= 1
  }
}

function applyEntityPresentationState(group: Group, entity: GameRenderEntity): void {
  if (uiMarkerPresentationKind(entity) !== 'health-bar') {
    return
  }

  const fill = group.getObjectByName('health-fill')
  const progress = clamp(entity.progress ?? 0, 0, 1)

  if (!(fill instanceof Mesh)) {
    return
  }

  fill.scale.x = progress
  fill.position.x = -HEALTH_BAR_WIDTH * (1 - progress) / 2

  const material = Array.isArray(fill.material) ? fill.material[0] : fill.material

  if (material instanceof MeshBasicMaterial || material instanceof MeshStandardMaterial) {
    material.color.setHex(healthBarColor(progress))
  }
}

function healthBarColor(progress: number): number {
  if (progress <= 0.28) {
    return 0xff5e55
  }

  if (progress <= 0.55) {
    return 0xf2c94c
  }

  return 0x44e060
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function collectTintableMaterials(object: Object3D): TintableMaterial[] {
  const materials: TintableMaterial[] = []

  object.traverse((child) => {
    if (!(child instanceof Mesh)) {
      return
    }

    const materialList = Array.isArray(child.material) ? child.material : [child.material]

    for (const material of materialList) {
      if (material instanceof MeshStandardMaterial || material instanceof MeshBasicMaterial) {
        materials.push(material)
      }
    }
  })

  return materials
}

function disposeObject(object: Object3D): void {
  object.traverse((child) => {
    if (!(child instanceof Mesh)) {
      return
    }

    child.geometry.dispose()

    const materials = Array.isArray(child.material) ? child.material : [child.material]
    materials.forEach(material => material.dispose())
  })
}

function configureShadow(object: Object3D): void {
  object.traverse((child) => {
    if (child instanceof Mesh) {
      child.castShadow = true
      child.receiveShadow = true
    }
  })
}

function standardMaterial(
  color: number,
  roughness: number,
  metalness: number,
  emissive = 0x000000,
  emissiveIntensity = 0,
): MeshStandardMaterial {
  const material = new MeshStandardMaterial({
    color,
    emissive,
    emissiveIntensity,
    flatShading: true,
    metalness,
    roughness,
  })

  material.userData.baseColor = color
  material.userData.baseOpacity = 1

  return material
}

function basicMaterial(color: number, opacity: number): MeshBasicMaterial {
  const material = new MeshBasicMaterial({
    blending: opacity < 1 ? AdditiveBlending : undefined,
    color,
    depthWrite: opacity >= 1,
    opacity,
    side: DoubleSide,
    transparent: opacity < 1,
  })

  material.userData.baseColor = color
  material.userData.baseOpacity = opacity

  return material
}

function cloneMaterial(material: TintableMaterial): TintableMaterial {
  const clone = material.clone()

  clone.userData.baseColor = material.userData.baseColor
  clone.userData.baseOpacity = material.userData.baseOpacity

  return clone
}
