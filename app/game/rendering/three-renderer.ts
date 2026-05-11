import {
  AdditiveBlending,
  AmbientLight,
  BoxGeometry,
  Color,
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
import type { SimulationEvent, SimulationSnapshot, SimulationVector, SimulationWeaponKind } from '../simulation'
import {
  collectRenderEffectsFromEvents,
  collectRenderEffectsFromSnapshots,
  GameRenderFrameBuffer,
  GAME_RENDER_WORLD_UNIT_PX,
} from './render-frame'
import { playerPresentationColors } from './player-colors'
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
const TAU = Math.PI * 2
const ZOMBIE_PARTS = {
  torso: 'zombie:torso',
  head: 'zombie:head',
  jaw: 'zombie:jaw',
  leftArm: 'zombie:left-arm',
  rightArm: 'zombie:right-arm',
  leftLeg: 'zombie:left-leg',
  rightLeg: 'zombie:right-leg',
  leftFoot: 'zombie:left-foot',
  rightFoot: 'zombie:right-foot',
} as const

const baseMaterials = {
  concrete: standardMaterial(0x293638, 0.95, 0.05),
  wall: standardMaterial(0x4b585c, 0.82, 0.08),
  wallDark: standardMaterial(0x263136, 0.9, 0.04),
  crate: standardMaterial(0x9b6334, 0.82, 0.06),
  crateTrim: standardMaterial(0xd19350, 0.78, 0.08),
  barrel: standardMaterial(0xa51f2b, 0.55, 0.22),
  barrelBand: standardMaterial(0x262c30, 0.62, 0.32),
  debris: standardMaterial(0x8d633c, 0.86, 0.05),
  pickupBase: standardMaterial(0x20272a, 0.74, 0.16),
  pickupBaseTrim: standardMaterial(0x526066, 0.66, 0.14),
  weaponWood: standardMaterial(0xb56533, 0.76, 0.08),
  hazardYellow: standardMaterial(0xf4c95d, 0.48, 0.18, 0xc58a22, 0.1),
  grenadeBand: standardMaterial(0x1d2924, 0.78, 0.12),
  skin: standardMaterial(0xe0b995, 0.72, 0.02),
  weapon: standardMaterial(0x1a2024, 0.58, 0.42),
  weaponLight: standardMaterial(0xdbe7e8, 0.35, 0.2),
  zombie: standardMaterial(0x5f9f4d, 0.88, 0.04),
  zombieDark: standardMaterial(0x2d4427, 0.94, 0.02),
  zombieSkin: standardMaterial(0xb7c49b, 0.88, 0.03),
  zombieSkinDark: standardMaterial(0x6f805d, 0.92, 0.03),
  zombieCloth: standardMaterial(0x2c3138, 0.82, 0.08),
  zombiePants: standardMaterial(0x5b332c, 0.86, 0.04),
  zombieBoot: standardMaterial(0x27262c, 0.72, 0.12),
  zombiePatch: standardMaterial(0x7c352d, 0.86, 0.04),
  zombieBone: standardMaterial(0xd8d4aa, 0.72, 0.02),
  brute: standardMaterial(0x5c7b61, 0.88, 0.04),
  runner: standardMaterial(0xff9b35, 0.62, 0.08),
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

export function viewportPointerWorldPoint(
  camera: GameRenderCamera,
  pointer: SimulationVector,
): SimulationVector {
  const plan = resolveThreeCameraPlan(camera)
  const pointerCamera = new OrthographicCamera(plan.left, plan.right, plan.top, plan.bottom, 0.1, 200)

  pointerCamera.up.set(0, 1, 0)
  pointerCamera.position.copy(plan.position)
  pointerCamera.lookAt(plan.target)
  pointerCamera.updateProjectionMatrix()
  pointerCamera.updateMatrixWorld(true)

  const origin = new Vector3(pointer.x, -pointer.y, -1).unproject(pointerCamera)
  const direction = new Vector3(0, 0, -1).transformDirection(pointerCamera.matrixWorld)
  const distance = (FLOOR_Y - origin.y) / direction.y
  const point = origin.add(direction.multiplyScalar(distance))

  return {
    x: point.x,
    y: point.z,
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
    return `${entity.kind}:${entity.id}:${entity.weaponKind ?? 'pistol'}:${entity.playerColorIndex ?? 0}`
  }

  if (entity.kind === 'enemy') {
    return `${entity.kind}:${entity.presentationVariant ?? entity.assetAlias}`
  }

  return entity.kind
}

function shouldRenderEntity(entity: GameRenderEntity): boolean {
  return entity.kind !== 'arena-floor'
    && entity.assetAlias !== GAME_ASSET_ALIASES.effectGroundShadow
}

export function createEntityGroup(entity: GameRenderEntity): Group {
  switch (entity.kind) {
    case 'player':
      return createPlayerModel(entity)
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

function createPlayerModel(entity: GameRenderEntity): Group {
  const colors = playerPresentationColors(entity.playerColorIndex ?? 0)
  const group = new Group()
  const bodyMaterial = standardMaterial(colors.body, 0.72, 0.08)
  const accentMaterial = standardMaterial(colors.accent, 0.42, 0.18)
  const visorMaterial = standardMaterial(colors.visor, 0.32, 0.12, colors.visorGlow, 0.8)

  addBox(group, { x: -0.02, y: 0.48, z: 0 }, { x: 0.66, y: 0.7, z: 0.44 }, bodyMaterial, 'player:body')
  addBox(group, { x: 0.08, y: 0.66, z: 0 }, { x: 0.48, y: 0.16, z: 0.48 }, accentMaterial, 'player:chest-accent')
  addBox(group, { x: -0.18, y: 0.72, z: 0 }, { x: 0.12, y: 0.32, z: 0.36 }, baseMaterials.weapon, 'player:pack')
  addBox(group, { x: -0.02, y: 0.96, z: 0 }, { x: 0.42, y: 0.36, z: 0.38 }, baseMaterials.skin, 'player:head')
  addBox(group, { x: -0.01, y: 1.13, z: 0 }, { x: 0.5, y: 0.12, z: 0.44 }, bodyMaterial, 'player:helmet')
  addBox(group, { x: 0.23, y: 0.98, z: 0 }, { x: 0.08, y: 0.1, z: 0.34 }, visorMaterial, 'player:visor')
  addBox(group, { x: 0.04, y: 0.5, z: -0.31 }, { x: 0.24, y: 0.48, z: 0.14 }, accentMaterial, 'player:off-arm')
  addBox(group, { x: 0.24, y: 0.53, z: 0.31 }, { x: 0.34, y: 0.16, z: 0.14 }, accentMaterial, 'player:weapon-arm')
  addBox(group, { x: 0.48, y: 0.51, z: 0.31 }, { x: 0.18, y: 0.14, z: 0.14 }, baseMaterials.skin, 'player:weapon-hand')
  addBox(group, { x: -0.14, y: 0.1, z: -0.16 }, { x: 0.22, y: 0.2, z: 0.16 }, baseMaterials.weapon, 'player:left-boot')
  addBox(group, { x: -0.14, y: 0.1, z: 0.16 }, { x: 0.22, y: 0.2, z: 0.16 }, baseMaterials.weapon, 'player:right-boot')
  addPlayerHeldWeapon(group, entity.weaponKind ?? 'pistol')

  return group
}

function addPlayerHeldWeapon(group: Group, weaponKind: SimulationWeaponKind): void {
  const z = 0.31

  if (weaponKind === 'shotgun') {
    addBox(group, { x: 0.56, y: 0.5, z }, { x: 0.26, y: 0.2, z: 0.2 }, baseMaterials.weaponWood, 'player:weapon:shotgun-stock')
    addBox(group, { x: 0.76, y: 0.54, z }, { x: 0.34, y: 0.18, z: 0.22 }, baseMaterials.weapon, 'player:weapon:shotgun-receiver')
    addBox(group, { x: 0.97, y: 0.48, z }, { x: 0.3, y: 0.12, z: 0.22 }, baseMaterials.weaponWood, 'player:weapon:shotgun-pump')
    addBox(group, { x: 1.16, y: 0.6, z: z - 0.045 }, { x: 0.5, y: 0.07, z: 0.06 }, baseMaterials.weaponLight, 'player:weapon:shotgun-barrel')
    addBox(group, { x: 1.16, y: 0.51, z: z + 0.045 }, { x: 0.48, y: 0.07, z: 0.06 }, baseMaterials.weaponLight, 'player:weapon:shotgun-barrel-lower')
    addBox(group, { x: 1.45, y: 0.57, z }, { x: 0.1, y: 0.13, z: 0.15 }, baseMaterials.weaponLight, 'player:weapon:shotgun-muzzle')
    addBox(group, { x: 0.73, y: 0.41, z }, { x: 0.12, y: 0.2, z: 0.12 }, baseMaterials.weapon, 'player:weapon:shotgun-grip')
    return
  }

  if (weaponKind === 'grenade') {
    const grenade = new Mesh(new SphereGeometry(0.25, 10, 8), cloneMaterial(baseMaterials.grenade))

    grenade.name = 'player:weapon:held-grenade'
    grenade.position.set(0.66, 0.57, z)
    grenade.castShadow = true
    grenade.receiveShadow = true
    group.add(grenade)
    addBox(group, { x: 0.66, y: 0.57, z }, { x: 0.52, y: 0.08, z: 0.5 }, baseMaterials.grenadeBand, 'player:weapon:grenade-band')
    addBox(group, { x: 0.55, y: 0.58, z }, { x: 0.045, y: 0.26, z: 0.36 }, baseMaterials.weaponLight, 'player:weapon:grenade-highlight')
    addBox(group, { x: 0.67, y: 0.83, z }, { x: 0.19, y: 0.05, z: 0.15 }, baseMaterials.weaponLight, 'player:weapon:grenade-pin')
    addBox(group, { x: 0.84, y: 0.61, z }, { x: 0.06, y: 0.26, z: 0.13 }, baseMaterials.weapon, 'player:weapon:grenade-lever')
    return
  }

  addBox(group, { x: 0.58, y: 0.41, z }, { x: 0.14, y: 0.28, z: 0.14 }, baseMaterials.weapon, 'player:weapon:pistol-grip')
  addBox(group, { x: 0.74, y: 0.54, z }, { x: 0.52, y: 0.16, z: 0.16 }, baseMaterials.weapon, 'player:weapon:pistol-slide')
  addBox(group, { x: 0.75, y: 0.63, z }, { x: 0.4, y: 0.04, z: 0.16 }, baseMaterials.weaponLight, 'player:weapon:pistol-sight-rib')
  addBox(group, { x: 1.06, y: 0.55, z }, { x: 0.2, y: 0.09, z: 0.1 }, baseMaterials.weaponLight, 'player:weapon:pistol-barrel')
  addBox(group, { x: 0.66, y: 0.45, z }, { x: 0.16, y: 0.06, z: 0.12 }, baseMaterials.weaponLight, 'player:weapon:pistol-trigger-guard')
}

function createEnemyModel(entity: GameRenderEntity): Group {
  const brute = entity.presentationVariant === 'brute'
  const runner = entity.presentationVariant === 'runner'

  if (!brute && !runner) {
    return createStandardZombieModel()
  }

  return brute ? createBruteZombieModel() : createRunnerZombieModel()
}

function createBruteZombieModel(): Group {
  const group = new Group()
  const torso = zombiePart('brute:torso', { x: -0.1, y: 0.78, z: 0 })
  const head = zombiePart('brute:head', { x: -0.1, y: 1.38, z: 0 })
  const jaw = zombiePart('brute:jaw', { x: 0.35, y: 1.23, z: 0 })
  const leftArm = zombiePart('brute:left-arm', { x: 0.02, y: 0.94, z: -0.39 })
  const rightArm = zombiePart('brute:right-arm', { x: 0.02, y: 0.94, z: 0.39 })
  const leftLeg = zombiePart('brute:left-leg', { x: -0.11, y: 0.43, z: -0.15 })
  const rightLeg = zombiePart('brute:right-leg', { x: -0.11, y: 0.43, z: 0.15 })
  const leftFoot = zombiePart('brute:left-foot', { x: -0.11, y: 0.08, z: -0.15 })
  const rightFoot = zombiePart('brute:right-foot', { x: -0.11, y: 0.08, z: 0.15 })

  addBox(torso, { x: 0, y: 0, z: 0 }, { x: 0.68, y: 0.78, z: 0.56 }, baseMaterials.brute)
  addBox(torso, { x: -0.02, y: 0.42, z: 0 }, { x: 0.72, y: 0.08, z: 0.6 }, baseMaterials.zombieDark)
  addBox(torso, { x: 0.22, y: 0.03, z: 0.17 }, { x: 0.18, y: 0.42, z: 0.15 }, baseMaterials.zombiePatch)
  addBox(torso, { x: 0.21, y: -0.07, z: -0.17 }, { x: 0.17, y: 0.3, z: 0.15 }, baseMaterials.zombieSkinDark)
  addBox(torso, { x: -0.22, y: 0.16, z: -0.22 }, { x: 0.2, y: 0.18, z: 0.1 }, baseMaterials.zombieBone)
  addBox(torso, { x: -0.2, y: 0.2, z: 0.22 }, { x: 0.24, y: 0.16, z: 0.1 }, baseMaterials.zombieBone)
  addBox(torso, { x: -0.02, y: -0.4, z: 0 }, { x: 0.48, y: 0.12, z: 0.44 }, baseMaterials.zombiePants)

  addBox(head, { x: 0, y: 0, z: 0 }, { x: 0.68, y: 0.62, z: 0.68 }, baseMaterials.zombieSkin)
  addBox(head, { x: -0.02, y: 0.34, z: 0 }, { x: 0.7, y: 0.06, z: 0.7 }, baseMaterials.zombieSkinDark)
  addBox(head, { x: -0.18, y: 0.08, z: -0.34 }, { x: 0.22, y: 0.24, z: 0.04 }, baseMaterials.zombieSkinDark)
  addBox(head, { x: 0.38, y: 0.02, z: -0.13 }, { x: 0.05, y: 0.11, z: 0.14 }, baseMaterials.hostileGlow)
  addBox(head, { x: 0.38, y: 0.02, z: 0.13 }, { x: 0.05, y: 0.11, z: 0.14 }, baseMaterials.hostileGlow)
  addBox(head, { x: 0.42, y: 0.02, z: -0.13 }, { x: 0.03, y: 0.05, z: 0.08 }, baseMaterials.zombieBone)
  addBox(head, { x: 0.42, y: 0.02, z: 0.13 }, { x: 0.03, y: 0.05, z: 0.08 }, baseMaterials.zombieBone)
  addBox(head, { x: 0.14, y: 0.18, z: 0.27 }, { x: 0.18, y: 0.14, z: 0.14 }, baseMaterials.zombiePatch)

  addBox(jaw, { x: 0, y: 0, z: 0 }, { x: 0.22, y: 0.14, z: 0.36 }, baseMaterials.zombieDark)
  addBox(jaw, { x: 0.12, y: 0.04, z: -0.1 }, { x: 0.05, y: 0.09, z: 0.06 }, baseMaterials.zombieBone)
  addBox(jaw, { x: 0.12, y: 0.04, z: 0.1 }, { x: 0.05, y: 0.09, z: 0.06 }, baseMaterials.zombieBone)

  addVariantZombieArm(leftArm, baseMaterials.brute, { upper: 0.44, forearm: 0.34, hand: 0.24, depth: 0.26 })
  addVariantZombieArm(rightArm, baseMaterials.brute, { upper: 0.44, forearm: 0.34, hand: 0.24, depth: 0.26 })
  addVariantZombieLeg(leftLeg, { width: 0.26, height: 0.62, depth: 0.18 })
  addVariantZombieLeg(rightLeg, { width: 0.26, height: 0.62, depth: 0.18 })
  addVariantZombieFoot(leftFoot, { width: 0.26, height: 0.18, depth: 0.19 })
  addVariantZombieFoot(rightFoot, { width: 0.26, height: 0.18, depth: 0.19 })

  group.add(torso, head, jaw, leftArm, rightArm, leftLeg, rightLeg, leftFoot, rightFoot)

  return group
}

function createRunnerZombieModel(): Group {
  const group = new Group()
  const torso = zombiePart('runner:torso', { x: -0.06, y: 0.66, z: 0 })
  const head = zombiePart('runner:head', { x: -0.06, y: 1.18, z: 0 })
  const jaw = zombiePart('runner:jaw', { x: 0.23, y: 1.07, z: 0 })
  const leftArm = zombiePart('runner:left-arm', { x: 0.12, y: 0.77, z: -0.25 })
  const rightArm = zombiePart('runner:right-arm', { x: 0.12, y: 0.77, z: 0.25 })
  const leftLeg = zombiePart('runner:left-leg', { x: -0.06, y: 0.38, z: -0.09 })
  const rightLeg = zombiePart('runner:right-leg', { x: -0.06, y: 0.38, z: 0.09 })
  const leftFoot = zombiePart('runner:left-foot', { x: -0.06, y: 0.07, z: -0.09 })
  const rightFoot = zombiePart('runner:right-foot', { x: -0.06, y: 0.07, z: 0.09 })

  addBox(torso, { x: 0, y: 0, z: 0 }, { x: 0.42, y: 0.66, z: 0.34 }, baseMaterials.runner)
  addBox(torso, { x: 0.15, y: 0.04, z: 0.11 }, { x: 0.12, y: 0.36, z: 0.1 }, baseMaterials.zombiePatch)
  addBox(torso, { x: 0.13, y: -0.1, z: -0.11 }, { x: 0.1, y: 0.22, z: 0.09 }, baseMaterials.zombieSkinDark)
  addBox(torso, { x: -0.13, y: 0.22, z: -0.14 }, { x: 0.15, y: 0.08, z: 0.07 }, baseMaterials.zombieBone)
  addBox(torso, { x: -0.12, y: 0.22, z: 0.14 }, { x: 0.14, y: 0.08, z: 0.07 }, baseMaterials.zombieBone)
  addBox(torso, { x: 0, y: -0.35, z: 0 }, { x: 0.32, y: 0.1, z: 0.28 }, baseMaterials.zombiePants)

  addBox(head, { x: 0, y: 0, z: 0 }, { x: 0.5, y: 0.46, z: 0.5 }, baseMaterials.runner)
  addBox(head, { x: -0.02, y: 0.26, z: 0 }, { x: 0.52, y: 0.05, z: 0.52 }, baseMaterials.zombieDark)
  addBox(head, { x: -0.12, y: 0.04, z: -0.25 }, { x: 0.16, y: 0.2, z: 0.035 }, baseMaterials.zombieSkinDark)
  addBox(head, { x: 0.28, y: 0.01, z: -0.1 }, { x: 0.045, y: 0.09, z: 0.11 }, baseMaterials.hostileGlow)
  addBox(head, { x: 0.28, y: 0.01, z: 0.1 }, { x: 0.045, y: 0.09, z: 0.11 }, baseMaterials.hostileGlow)
  addBox(head, { x: 0.31, y: 0.01, z: -0.1 }, { x: 0.025, y: 0.04, z: 0.07 }, baseMaterials.zombieBone)
  addBox(head, { x: 0.31, y: 0.01, z: 0.1 }, { x: 0.025, y: 0.04, z: 0.07 }, baseMaterials.zombieBone)
  addBox(head, { x: 0.09, y: 0.13, z: 0.2 }, { x: 0.12, y: 0.1, z: 0.1 }, baseMaterials.zombiePatch)

  addBox(jaw, { x: 0, y: 0, z: 0 }, { x: 0.16, y: 0.1, z: 0.26 }, baseMaterials.zombieDark)
  addBox(jaw, { x: 0.08, y: 0.03, z: -0.08 }, { x: 0.035, y: 0.07, z: 0.045 }, baseMaterials.zombieBone)
  addBox(jaw, { x: 0.08, y: 0.03, z: 0.08 }, { x: 0.035, y: 0.07, z: 0.045 }, baseMaterials.zombieBone)

  addVariantZombieArm(leftArm, baseMaterials.runner, { upper: 0.36, forearm: 0.28, hand: 0.18, depth: 0.18 })
  addVariantZombieArm(rightArm, baseMaterials.runner, { upper: 0.36, forearm: 0.28, hand: 0.18, depth: 0.18 })
  addVariantZombieLeg(leftLeg, { width: 0.16, height: 0.56, depth: 0.13 })
  addVariantZombieLeg(rightLeg, { width: 0.16, height: 0.56, depth: 0.13 })
  addVariantZombieFoot(leftFoot, { width: 0.16, height: 0.15, depth: 0.13 })
  addVariantZombieFoot(rightFoot, { width: 0.16, height: 0.15, depth: 0.13 })

  group.add(torso, head, jaw, leftArm, rightArm, leftLeg, rightLeg, leftFoot, rightFoot)

  return group
}

function createStandardZombieModel(): Group {
  const group = new Group()
  const torso = zombiePart(ZOMBIE_PARTS.torso, { x: -0.05, y: 0.76, z: 0 })
  const head = zombiePart(ZOMBIE_PARTS.head, { x: -0.12, y: 1.34, z: 0 })
  const jaw = zombiePart(ZOMBIE_PARTS.jaw, { x: 0.28, y: 1.21, z: 0 })
  const leftArm = zombiePart(ZOMBIE_PARTS.leftArm, { x: 0.08, y: 0.92, z: -0.31 })
  const rightArm = zombiePart(ZOMBIE_PARTS.rightArm, { x: 0.08, y: 0.92, z: 0.31 })
  const leftLeg = zombiePart(ZOMBIE_PARTS.leftLeg, { x: -0.12, y: 0.45, z: -0.11 })
  const rightLeg = zombiePart(ZOMBIE_PARTS.rightLeg, { x: -0.12, y: 0.45, z: 0.11 })
  const leftFoot = zombiePart(ZOMBIE_PARTS.leftFoot, { x: -0.12, y: 0.08, z: -0.11 })
  const rightFoot = zombiePart(ZOMBIE_PARTS.rightFoot, { x: -0.12, y: 0.08, z: 0.11 })

  addBox(torso, { x: -0.07, y: 0, z: 0 }, { x: 0.48, y: 0.64, z: 0.44 }, baseMaterials.zombieCloth)
  addBox(torso, { x: 0.17, y: -0.04, z: 0.16 }, { x: 0.14, y: 0.32, z: 0.14 }, baseMaterials.zombiePatch)
  addBox(torso, { x: 0.16, y: -0.1, z: -0.16 }, { x: 0.14, y: 0.22, z: 0.14 }, baseMaterials.zombieSkinDark)
  addBox(torso, { x: -0.06, y: -0.34, z: -0.12 }, { x: 0.16, y: 0.12, z: 0.14 }, baseMaterials.zombieSkinDark)
  addBox(torso, { x: -0.03, y: -0.34, z: 0.12 }, { x: 0.14, y: 0.12, z: 0.14 }, baseMaterials.zombiePatch)
  addBox(torso, { x: -0.08, y: 0.34, z: -0.19 }, { x: 0.26, y: 0.07, z: 0.07 }, baseMaterials.zombieBone)
  addBox(torso, { x: -0.1, y: 0.34, z: 0.19 }, { x: 0.2, y: 0.07, z: 0.07 }, baseMaterials.zombieBone)

  addBox(head, { x: 0, y: 0, z: 0 }, { x: 0.62, y: 0.58, z: 0.62 }, baseMaterials.zombieSkin)
  addBox(head, { x: -0.02, y: 0.32, z: 0 }, { x: 0.64, y: 0.05, z: 0.64 }, baseMaterials.zombieSkinDark)
  addBox(head, { x: 0.1, y: 0.05, z: -0.33 }, { x: 0.28, y: 0.28, z: 0.03 }, baseMaterials.zombieSkinDark)
  addBox(head, { x: 0.34, y: 0.02, z: -0.12 }, { x: 0.045, y: 0.1, z: 0.14 }, baseMaterials.hostileGlow)
  addBox(head, { x: 0.34, y: 0.02, z: 0.12 }, { x: 0.045, y: 0.1, z: 0.14 }, baseMaterials.hostileGlow)
  addBox(head, { x: 0.37, y: 0.02, z: -0.12 }, { x: 0.03, y: 0.045, z: 0.08 }, baseMaterials.zombieBone)
  addBox(head, { x: 0.37, y: 0.02, z: 0.12 }, { x: 0.03, y: 0.045, z: 0.08 }, baseMaterials.zombieBone)
  addBox(head, { x: 0.12, y: 0.17, z: 0.23 }, { x: 0.16, y: 0.12, z: 0.13 }, baseMaterials.zombiePatch)
  addBox(jaw, { x: 0, y: 0, z: 0 }, { x: 0.18, y: 0.13, z: 0.32 }, baseMaterials.zombieDark)
  addBox(jaw, { x: 0.1, y: 0.04, z: -0.09 }, { x: 0.04, y: 0.08, z: 0.05 }, baseMaterials.zombieBone)
  addBox(jaw, { x: 0.1, y: 0.04, z: 0.09 }, { x: 0.04, y: 0.08, z: 0.05 }, baseMaterials.zombieBone)

  addZombieArm(leftArm)
  addZombieArm(rightArm)
  addZombieLeg(leftLeg)
  addZombieLeg(rightLeg)
  addZombieFoot(leftFoot)
  addZombieFoot(rightFoot)

  group.add(torso, head, jaw, leftArm, rightArm, leftLeg, rightLeg, leftFoot, rightFoot)

  return group
}

function zombiePart(name: string, position: { x: number, y: number, z: number }): Group {
  const part = new Group()

  part.name = name
  part.position.set(position.x, position.y, position.z)

  return part
}

function addZombieArm(group: Group): void {
  addBox(group, { x: 0.14, y: -0.01, z: 0 }, { x: 0.42, y: 0.2, z: 0.26 }, baseMaterials.zombieCloth)
  addBox(group, { x: 0.43, y: -0.05, z: 0 }, { x: 0.32, y: 0.16, z: 0.18 }, baseMaterials.zombieSkinDark)
  addBox(group, { x: 0.64, y: -0.07, z: 0 }, { x: 0.2, y: 0.2, z: 0.18 }, baseMaterials.zombieSkin)
  addBox(group, { x: 0.78, y: -0.03, z: 0 }, { x: 0.16, y: 0.07, z: 0.14 }, baseMaterials.zombieSkin)
  addBox(group, { x: 0.12, y: 0.08, z: 0 }, { x: 0.22, y: 0.06, z: 0.15 }, baseMaterials.zombieBone)
}

function addVariantZombieArm(
  group: Group,
  sleeveMaterial: TintableMaterial,
  size: { upper: number, forearm: number, hand: number, depth: number },
): void {
  addBox(group, { x: size.upper / 2 - 0.06, y: 0, z: 0 }, { x: size.upper, y: 0.2, z: size.depth }, sleeveMaterial)
  addBox(group, { x: size.upper + size.forearm / 2 - 0.08, y: -0.04, z: 0 }, { x: size.forearm, y: 0.16, z: size.depth * 0.78 }, baseMaterials.zombieSkinDark)
  addBox(group, { x: size.upper + size.forearm + size.hand / 2 - 0.1, y: -0.06, z: 0 }, { x: size.hand, y: 0.18, z: size.depth * 0.82 }, baseMaterials.zombieSkin)
  addBox(group, { x: size.upper + size.forearm + size.hand - 0.04, y: -0.02, z: 0 }, { x: size.hand * 0.74, y: 0.06, z: size.depth * 0.62 }, baseMaterials.zombieBone)
  addBox(group, { x: 0.03, y: 0.08, z: 0 }, { x: size.upper * 0.52, y: 0.06, z: size.depth * 0.55 }, baseMaterials.zombieBone)
}

function addZombieLeg(group: Group): void {
  addBox(group, { x: 0, y: -0.03, z: 0 }, { x: 0.22, y: 0.58, z: 0.16 }, baseMaterials.zombiePants)
  addBox(group, { x: 0.02, y: -0.05, z: 0.04 }, { x: 0.12, y: 0.2, z: 0.07 }, baseMaterials.zombieSkinDark)
  addBox(group, { x: 0.01, y: -0.31, z: -0.02 }, { x: 0.13, y: 0.12, z: 0.07 }, baseMaterials.zombiePatch)
}

function addVariantZombieLeg(group: Group, size: { width: number, height: number, depth: number }): void {
  addBox(group, { x: 0, y: -0.03, z: 0 }, { x: size.width, y: size.height, z: size.depth }, baseMaterials.zombiePants)
  addBox(group, { x: 0.02, y: -0.05, z: size.depth * 0.22 }, { x: size.width * 0.56, y: size.height * 0.34, z: size.depth * 0.44 }, baseMaterials.zombieSkinDark)
  addBox(group, { x: 0.01, y: -size.height / 2 - 0.03, z: -size.depth * 0.12 }, { x: size.width * 0.62, y: 0.1, z: size.depth * 0.48 }, baseMaterials.zombiePatch)
}

function addZombieFoot(group: Group): void {
  addBox(group, { x: 0, y: 0.06, z: 0 }, { x: 0.22, y: 0.16, z: 0.16 }, baseMaterials.zombieBoot)
  addBox(group, { x: 0, y: 0.17, z: 0 }, { x: 0.2, y: 0.1, z: 0.15 }, baseMaterials.zombiePants)
}

function addVariantZombieFoot(group: Group, size: { width: number, height: number, depth: number }): void {
  addBox(group, { x: 0, y: size.height / 2 - 0.02, z: 0 }, { x: size.width, y: size.height, z: size.depth }, baseMaterials.zombieBoot)
  addBox(group, { x: 0, y: size.height + 0.04, z: 0 }, { x: size.width * 0.88, y: 0.08, z: size.depth * 0.9 }, baseMaterials.zombiePants)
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

  addBox(group, { x: 0, y: 0.36, z: 0 }, { x: 1, y: 0.72, z: 0.9 }, baseMaterials.wall)
  addBox(group, { x: 0, y: 0.76, z: 0 }, { x: 1.08, y: 0.12, z: 1 }, baseMaterials.wallDark)
  addBox(group, { x: 0, y: 0.12, z: 0 }, { x: 1.06, y: 0.14, z: 1 }, baseMaterials.wallDark)
  addBox(group, { x: -0.34, y: 0.43, z: -0.34 }, { x: 0.2, y: 0.46, z: 0.18 }, baseMaterials.wallDark)
  addBox(group, { x: 0.34, y: 0.43, z: 0.34 }, { x: 0.2, y: 0.46, z: 0.18 }, baseMaterials.wallDark)
  addBox(group, { x: 0, y: 0.48, z: 0.39 }, { x: 0.48, y: 0.08, z: 0.08 }, baseMaterials.wallDark)
  addBox(group, { x: 0.02, y: 0.55, z: -0.4 }, { x: 0.34, y: 0.07, z: 0.07 }, baseMaterials.wallDark)

  return group
}

function createCrateModel(): Group {
  const group = new Group()

  addBox(group, { x: 0, y: 0.28, z: 0 }, { x: 0.86, y: 0.56, z: 0.72 }, baseMaterials.crate)
  addBox(group, { x: 0, y: 0.63, z: 0 }, { x: 0.96, y: 0.16, z: 0.82 }, baseMaterials.weaponWood)
  addBox(group, { x: 0, y: 0.08, z: 0 }, { x: 0.96, y: 0.14, z: 0.82 }, baseMaterials.weaponWood)
  addBox(group, { x: 0, y: 0.36, z: -0.39 }, { x: 1.02, y: 0.16, z: 0.1 }, baseMaterials.crateTrim)
  addBox(group, { x: 0, y: 0.36, z: 0.39 }, { x: 1.02, y: 0.16, z: 0.1 }, baseMaterials.crateTrim)
  addBox(group, { x: -0.45, y: 0.36, z: 0 }, { x: 0.1, y: 0.16, z: 0.86 }, baseMaterials.crateTrim)
  addBox(group, { x: 0.45, y: 0.36, z: 0 }, { x: 0.1, y: 0.16, z: 0.86 }, baseMaterials.crateTrim)
  const frontBrace = addBox(group, { x: -0.18, y: 0.43, z: 0.45 }, { x: 0.62, y: 0.13, z: 0.07 }, baseMaterials.hazardYellow)
  const backBrace = addBox(group, { x: 0.18, y: 0.43, z: -0.45 }, { x: 0.62, y: 0.13, z: 0.07 }, baseMaterials.hazardYellow)
  frontBrace.rotation.y = -Math.PI / 6
  backBrace.rotation.y = Math.PI / 6
  addBox(group, { x: -0.24, y: 0.76, z: 0 }, { x: 0.1, y: 0.07, z: 0.58 }, baseMaterials.crateTrim)
  addBox(group, { x: 0.24, y: 0.76, z: 0 }, { x: 0.1, y: 0.07, z: 0.58 }, baseMaterials.crateTrim)
  addBox(group, { x: 0, y: 0.79, z: 0 }, { x: 0.34, y: 0.06, z: 0.14 }, baseMaterials.weapon)
  addBox(group, { x: 0, y: 0.84, z: 0 }, { x: 0.18, y: 0.05, z: 0.08 }, baseMaterials.hazardYellow)

  return group
}

function createBarrelModel(): Group {
  const group = new Group()
  const body = new Mesh(new CylinderGeometry(0.48, 0.52, 0.78, 10), cloneMaterial(baseMaterials.barrel))
  const waist = new Mesh(new CylinderGeometry(0.53, 0.53, 0.14, 10), cloneMaterial(baseMaterials.barrelBand))
  const topRing = new Mesh(new CylinderGeometry(0.56, 0.5, 0.12, 10), cloneMaterial(baseMaterials.barrelBand))
  const baseRing = new Mesh(new CylinderGeometry(0.5, 0.56, 0.12, 10), cloneMaterial(baseMaterials.barrelBand))
  const topPlate = new Mesh(new CylinderGeometry(0.32, 0.38, 0.08, 10), cloneMaterial(baseMaterials.hazardYellow))
  const fuseCap = new Mesh(new CylinderGeometry(0.09, 0.12, 0.1, 8), cloneMaterial(baseMaterials.weapon))

  body.position.y = 0.45
  waist.position.y = 0.45
  topRing.position.y = 0.82
  baseRing.position.y = 0.11
  topPlate.position.y = 0.95
  fuseCap.position.y = 1.05
  group.add(body, waist, topRing, baseRing, topPlate, fuseCap)
  addBox(group, { x: -0.32, y: 0.46, z: 0.4 }, { x: 0.08, y: 0.62, z: 0.07 }, baseMaterials.barrelBand)
  addBox(group, { x: 0.32, y: 0.46, z: 0.4 }, { x: 0.08, y: 0.62, z: 0.07 }, baseMaterials.barrelBand)
  addBox(group, { x: 0, y: 0.5, z: 0.53 }, { x: 0.2, y: 0.48, z: 0.06 }, baseMaterials.hazardYellow)
  addBox(group, { x: 0, y: 0.5, z: 0.58 }, { x: 0.07, y: 0.54, z: 0.045 }, baseMaterials.weapon)
  addBox(group, { x: 0, y: 1.02, z: -0.16 }, { x: 0.4, y: 0.05, z: 0.07 }, baseMaterials.barrelBand)
  addBox(group, { x: 0, y: 1.02, z: 0.16 }, { x: 0.4, y: 0.05, z: 0.07 }, baseMaterials.barrelBand)
  configureShadow(group)

  return group
}

function createDebrisModel(): Group {
  const group = new Group()

  const plank = addBox(group, { x: -0.07, y: 0.11, z: 0 }, { x: 0.58, y: 0.13, z: 0.18 }, baseMaterials.debris)
  const beam = addBox(group, { x: 0.18, y: 0.15, z: 0.08 }, { x: 0.36, y: 0.15, z: 0.16 }, baseMaterials.weaponWood)
  const chip = addBox(group, { x: 0.2, y: 0.08, z: -0.2 }, { x: 0.28, y: 0.1, z: 0.15 }, baseMaterials.crateTrim)
  const splinter = addBox(group, { x: -0.24, y: 0.08, z: 0.17 }, { x: 0.3, y: 0.08, z: 0.08 }, baseMaterials.wallDark)
  const wedge = addBox(group, { x: 0.02, y: 0.2, z: -0.08 }, { x: 0.18, y: 0.2, z: 0.12 }, baseMaterials.hazardYellow)

  plank.rotation.y = Math.PI / 6
  beam.rotation.y = -Math.PI / 5
  chip.rotation.y = -Math.PI / 8
  splinter.rotation.y = Math.PI / 3
  wedge.rotation.y = Math.PI / 4

  return group
}

function createEntranceMarkerModel(): Group {
  const group = new Group()

  addBox(group, { x: 0, y: SURFACE_Y, z: 0 }, { x: 1.22, y: 0.03, z: 0.36 }, baseMaterials.markerRed)
  addBox(group, { x: -0.46, y: SURFACE_Y + 0.02, z: 0 }, { x: 0.12, y: 0.04, z: 0.62 }, baseMaterials.markerRed)
  addBox(group, { x: 0.46, y: SURFACE_Y + 0.02, z: 0 }, { x: 0.12, y: 0.04, z: 0.62 }, baseMaterials.markerRed)
  const leftChevron = addBox(group, { x: -0.12, y: SURFACE_Y + 0.03, z: 0.1 }, { x: 0.42, y: 0.04, z: 0.08 }, baseMaterials.markerOrange)
  const rightChevron = addBox(group, { x: -0.12, y: SURFACE_Y + 0.03, z: -0.1 }, { x: 0.42, y: 0.04, z: 0.08 }, baseMaterials.markerOrange)

  leftChevron.rotation.y = Math.PI / 6
  rightChevron.rotation.y = -Math.PI / 6

  return group
}

function createSpawnMarkerModel(): Group {
  const group = new Group()
  const ring = new Mesh(new RingGeometry(0.34, 0.46, 6), cloneMaterial(baseMaterials.markerGreen))

  ring.rotation.x = -Math.PI / 2
  ring.position.y = SURFACE_Y + 0.025
  group.add(ring)
  addBox(group, { x: 0, y: SURFACE_Y - 0.01, z: 0 }, { x: 0.82, y: 0.02, z: 0.82 }, baseMaterials.markerBlue)
  addBox(group, { x: -0.36, y: SURFACE_Y + 0.02, z: -0.36 }, { x: 0.14, y: 0.04, z: 0.14 }, baseMaterials.markerGreen)
  addBox(group, { x: 0.36, y: SURFACE_Y + 0.02, z: -0.36 }, { x: 0.14, y: 0.04, z: 0.14 }, baseMaterials.markerGreen)
  addBox(group, { x: -0.36, y: SURFACE_Y + 0.02, z: 0.36 }, { x: 0.14, y: 0.04, z: 0.14 }, baseMaterials.markerGreen)
  addBox(group, { x: 0.36, y: SURFACE_Y + 0.02, z: 0.36 }, { x: 0.14, y: 0.04, z: 0.14 }, baseMaterials.markerGreen)

  return group
}

function createPickupModel(entity: GameRenderEntity): Group {
  const group = new Group()
  const material = pickupMaterial(entity)

  addBox(group, { x: 0, y: 0.08, z: 0 }, { x: 0.78, y: 0.14, z: 0.78 }, baseMaterials.pickupBase)
  addBox(group, { x: 0, y: 0.18, z: 0 }, { x: 0.66, y: 0.08, z: 0.66 }, baseMaterials.pickupBaseTrim)
  addBox(group, { x: -0.33, y: 0.24, z: -0.33 }, { x: 0.14, y: 0.08, z: 0.14 }, material)
  addBox(group, { x: 0.33, y: 0.24, z: -0.33 }, { x: 0.14, y: 0.08, z: 0.14 }, material)
  addBox(group, { x: -0.33, y: 0.24, z: 0.33 }, { x: 0.14, y: 0.08, z: 0.14 }, material)
  addBox(group, { x: 0.33, y: 0.24, z: 0.33 }, { x: 0.14, y: 0.08, z: 0.14 }, material)

  if (entity.assetAlias === GAME_ASSET_ALIASES.pickupHealth) {
    addBox(group, { x: 0, y: 0.42, z: 0 }, { x: 0.5, y: 0.34, z: 0.42 }, material)
    addBox(group, { x: 0, y: 0.63, z: 0 }, { x: 0.28, y: 0.08, z: 0.18 }, baseMaterials.pickupBaseTrim, 'pickup:health-handle')
    addBox(group, { x: 0.01, y: 0.67, z: 0 }, { x: 0.1, y: 0.08, z: 0.36 }, baseMaterials.markerRed)
    addBox(group, { x: 0.01, y: 0.67, z: 0 }, { x: 0.36, y: 0.08, z: 0.1 }, baseMaterials.markerRed)
  }
  else if (entity.assetAlias === GAME_ASSET_ALIASES.pickupAmmo) {
    addAmmoPickupDetails(group)
  }
  else if (entity.assetAlias === GAME_ASSET_ALIASES.pickupShotgun) {
    addShotgunPickupDetails(group)
  }
  else if (entity.assetAlias === GAME_ASSET_ALIASES.pickupGrenades) {
    addGrenadePickupDetails(group)
  }

  return group
}

function addAmmoPickupDetails(group: Group): void {
  addBox(group, { x: 0, y: 0.39, z: 0 }, { x: 0.68, y: 0.32, z: 0.48 }, baseMaterials.weapon, 'pickup:ammo-case')
  addBox(group, { x: 0, y: 0.58, z: 0 }, { x: 0.74, y: 0.12, z: 0.54 }, baseMaterials.pickupAmmo, 'pickup:ammo-lid')
  addBox(group, { x: 0, y: 0.63, z: -0.29 }, { x: 0.52, y: 0.09, z: 0.08 }, baseMaterials.weapon, 'pickup:ammo-label-stripe')
  addBox(group, { x: 0, y: 0.64, z: 0.29 }, { x: 0.52, y: 0.09, z: 0.08 }, baseMaterials.weapon, 'pickup:ammo-lid-stripe')
  addBox(group, { x: -0.32, y: 0.4, z: 0 }, { x: 0.08, y: 0.3, z: 0.42 }, baseMaterials.hazardYellow, 'pickup:ammo-left-latch')
  addBox(group, { x: 0.32, y: 0.4, z: 0 }, { x: 0.08, y: 0.3, z: 0.42 }, baseMaterials.hazardYellow, 'pickup:ammo-right-latch')

  for (let index = 0; index < 3; index += 1) {
    const round = new Mesh(new CylinderGeometry(0.065, 0.065, 0.52, 8), cloneMaterial(baseMaterials.projectile))

    round.name = `pickup:ammo-round-${index}`
    round.rotation.z = Math.PI / 2
    round.position.set(0.03, 0.77, -0.18 + index * 0.18)
    round.castShadow = true
    round.receiveShadow = true
    group.add(round)

    addBox(
      group,
      { x: 0.32, y: 0.77, z: -0.18 + index * 0.18 },
      { x: 0.08, y: 0.09, z: 0.09 },
      baseMaterials.weaponLight,
      `pickup:ammo-round-tip-${index}`,
    )
  }
}

function addShotgunPickupDetails(group: Group): void {
  addBox(group, { x: -0.43, y: 0.52, z: 0 }, { x: 0.26, y: 0.16, z: 0.3 }, baseMaterials.weaponWood, 'pickup:shotgun-stock')
  addBox(group, { x: -0.18, y: 0.55, z: 0 }, { x: 0.3, y: 0.18, z: 0.24 }, baseMaterials.weapon, 'pickup:shotgun-receiver')
  addBox(group, { x: 0.14, y: 0.64, z: -0.065 }, { x: 0.78, y: 0.07, z: 0.06 }, baseMaterials.weaponLight, 'pickup:shotgun-barrel-top')
  addBox(group, { x: 0.14, y: 0.52, z: 0.065 }, { x: 0.76, y: 0.07, z: 0.06 }, baseMaterials.weaponLight, 'pickup:shotgun-barrel-bottom')
  addBox(group, { x: 0.02, y: 0.45, z: 0 }, { x: 0.3, y: 0.1, z: 0.22 }, baseMaterials.crateTrim, 'pickup:shotgun-pump')
  addBox(group, { x: -0.15, y: 0.37, z: 0 }, { x: 0.11, y: 0.22, z: 0.13 }, baseMaterials.weapon, 'pickup:shotgun-grip')
  addBox(group, { x: 0.57, y: 0.57, z: 0 }, { x: 0.12, y: 0.13, z: 0.16 }, baseMaterials.weaponLight, 'pickup:shotgun-muzzle')
}

function addGrenadePickupDetails(group: Group): void {
  addPickupGrenade(group, 'left', -0.15)
  addPickupGrenade(group, 'right', 0.15)
}

function addPickupGrenade(group: Group, name: string, z: number): void {
  const body = new Mesh(new SphereGeometry(0.21, 10, 8), cloneMaterial(baseMaterials.grenade))
  const cap = new Mesh(new CylinderGeometry(0.07, 0.085, 0.08, 8), cloneMaterial(baseMaterials.weapon))

  body.name = `pickup:grenade-${name}:body`
  body.position.set(0.02, 0.62, z)
  body.castShadow = true
  body.receiveShadow = true
  cap.name = `pickup:grenade-${name}:cap`
  cap.position.set(0.02, 0.84, z)
  cap.castShadow = true
  cap.receiveShadow = true
  group.add(body, cap)
  addBox(group, { x: 0.02, y: 0.62, z }, { x: 0.42, y: 0.07, z: 0.42 }, baseMaterials.grenadeBand, `pickup:grenade-${name}:band`)
  addBox(group, { x: 0.16, y: 0.64, z }, { x: 0.045, y: 0.25, z: 0.09 }, baseMaterials.weaponLight, `pickup:grenade-${name}:lever`)
  addBox(group, { x: -0.07, y: 0.86, z }, { x: 0.18, y: 0.03, z: 0.05 }, baseMaterials.weaponLight, `pickup:grenade-${name}:pin`)
}

function createProjectileModel(entity: GameRenderEntity): Group {
  const group = new Group()

  if (entity.assetAlias === GAME_ASSET_ALIASES.projectileGrenade) {
    const grenade = new Mesh(new SphereGeometry(0.21, 10, 8), cloneMaterial(baseMaterials.grenade))

    grenade.name = 'projectile:grenade-body'
    grenade.position.y = 0.42
    grenade.castShadow = true
    group.add(grenade)
    addBox(group, { x: 0, y: 0.42, z: 0 }, { x: 0.43, y: 0.07, z: 0.43 }, baseMaterials.grenadeBand, 'projectile:grenade-band')
    addBox(group, { x: -0.09, y: 0.48, z: 0 }, { x: 0.045, y: 0.2, z: 0.34 }, baseMaterials.weaponLight, 'projectile:grenade-highlight')
    addBox(group, { x: 0, y: 0.66, z: 0 }, { x: 0.16, y: 0.045, z: 0.13 }, baseMaterials.weaponLight, 'projectile:grenade-pin')
    addBox(group, { x: 0.15, y: 0.46, z: 0 }, { x: 0.055, y: 0.2, z: 0.11 }, baseMaterials.weapon, 'projectile:grenade-lever')
    addBox(group, { x: 0.29, y: 0.68, z: 0 }, { x: 0.22, y: 0.045, z: 0.045 }, baseMaterials.spark, 'projectile:grenade-fuse')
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

  if (uiMarkerPresentationKind(entity) === 'ammo-pips') {
    return createAmmoPipsModel()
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

  addBox(group, { x: 0, y: 0, z: 0 }, { x: 0.5, y: 0.3, z: 0.04 }, baseMaterials.healthBarBack)
  addBox(group, { x: -0.22, y: 0.12, z: 0.055 }, { x: 0.08, y: 0.05, z: 0.05 }, baseMaterials.pickupBaseTrim)
  addBox(group, { x: 0.22, y: -0.12, z: 0.055 }, { x: 0.08, y: 0.05, z: 0.05 }, baseMaterials.pickupBaseTrim)

  if (entity.assetAlias === GAME_ASSET_ALIASES.projectileGrenade) {
    const grenade = new Mesh(new SphereGeometry(0.13, 10, 8), cloneMaterial(baseMaterials.grenade))

    grenade.name = 'ui:weapon-indicator:grenade-body'
    grenade.position.z = 0.05
    group.add(grenade)
    addBox(group, { x: 0, y: 0, z: 0.105 }, { x: 0.26, y: 0.04, z: 0.04 }, baseMaterials.grenadeBand, 'ui:weapon-indicator:grenade-band')
    addBox(group, { x: -0.05, y: 0.02, z: 0.13 }, { x: 0.035, y: 0.15, z: 0.045 }, baseMaterials.weaponLight, 'ui:weapon-indicator:grenade-highlight')
    addBox(group, { x: 0.01, y: 0.16, z: 0.13 }, { x: 0.12, y: 0.03, z: 0.045 }, baseMaterials.weaponLight, 'ui:weapon-indicator:grenade-pin')
    addBox(group, { x: 0.13, y: 0.04, z: 0.13 }, { x: 0.035, y: 0.13, z: 0.045 }, baseMaterials.weapon, 'ui:weapon-indicator:grenade-lever')
    return group
  }

  if (entity.assetAlias === GAME_ASSET_ALIASES.pickupShotgun) {
    addBox(group, { x: 0.05, y: 0.055, z: 0.07 }, { x: 0.4, y: 0.045, z: 0.05 }, baseMaterials.weaponLight)
    addBox(group, { x: 0.05, y: -0.015, z: 0.07 }, { x: 0.38, y: 0.045, z: 0.05 }, baseMaterials.weaponLight)
    addBox(group, { x: -0.17, y: 0.02, z: 0.075 }, { x: 0.12, y: 0.16, z: 0.055 }, baseMaterials.weapon)
    addBox(group, { x: -0.24, y: -0.05, z: 0.075 }, { x: 0.1, y: 0.11, z: 0.055 }, baseMaterials.weaponWood)
    return group
  }

  addBox(group, { x: 0.05, y: 0.035, z: 0.07 }, { x: 0.36, y: 0.07, z: 0.05 }, baseMaterials.weaponLight)
  addBox(group, { x: -0.11, y: -0.07, z: 0.075 }, { x: 0.12, y: 0.15, z: 0.055 }, baseMaterials.weapon)
  addBox(group, { x: 0.23, y: 0.035, z: 0.08 }, { x: 0.08, y: 0.05, z: 0.06 }, baseMaterials.projectile)

  return group
}

function createAmmoPipsModel(): Group {
  const group = new Group()

  addBox(group, { x: 0, y: 0, z: 0 }, { x: 0.5, y: 0.3, z: 0.04 }, baseMaterials.healthBarBack)
  for (let index = 0; index < 3; index += 1) {
    addBox(
      group,
      { x: -0.14 + index * 0.14, y: 0, z: 0.06 },
      { x: 0.08, y: 0.2, z: 0.05 },
      baseMaterials.healthBarEmpty,
      `ammo-pip-${index}`,
    )
    addBox(
      group,
      { x: -0.14 + index * 0.14, y: 0.12, z: 0.07 },
      { x: 0.08, y: 0.04, z: 0.055 },
      baseMaterials.weaponLight,
      `ammo-pip-tip-${index}`,
    )
  }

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

function uiMarkerPresentationKind(entity: GameRenderEntity): 'ammo-pips' | 'downed' | 'health-bar' | 'ring' | 'weapon-indicator' {
  if (entity.id.startsWith('ui:health:')) {
    return 'health-bar'
  }

  if (entity.id.startsWith('ui:weapon:')) {
    return 'weapon-indicator'
  }

  if (entity.id.startsWith('ui:ammo:')) {
    return 'ammo-pips'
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
  name?: string,
): Mesh {
  const mesh = new Mesh(new BoxGeometry(size.x, size.y, size.z), cloneMaterial(material))

  if (name) {
    mesh.name = name
  }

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

export function applyEntityPresentationState(group: Group, entity: GameRenderEntity): void {
  if (uiMarkerPresentationKind(entity) === 'health-bar') {
    applyHealthBarPresentationState(group, entity)
    return
  }

  if (uiMarkerPresentationKind(entity) === 'ammo-pips') {
    applyAmmoPipsPresentationState(group, entity)
    return
  }

  if (entity.presentationVariant === 'zombie' && entity.animationState) {
    applyStandardZombiePresentationState(group, entity)
  }
}

function applyHealthBarPresentationState(group: Group, entity: GameRenderEntity): void {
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

function applyAmmoPipsPresentationState(group: Group, entity: GameRenderEntity): void {
  const progress = clamp(entity.progress ?? 0, 0, 1)
  const filledPips = Math.ceil(progress * 3)

  for (let index = 0; index < 3; index += 1) {
    const pip = group.getObjectByName(`ammo-pip-${index}`)

    if (!(pip instanceof Mesh)) {
      continue
    }

    const material = Array.isArray(pip.material) ? pip.material[0] : pip.material

    if (material instanceof MeshBasicMaterial || material instanceof MeshStandardMaterial) {
      material.color.setHex(index < filledPips ? 0xf4c95d : 0x3b2a30)
      material.opacity = index < filledPips ? entity.alpha : entity.alpha * 0.58
      material.transparent = material.opacity < 1
    }
  }
}

function applyStandardZombiePresentationState(group: Group, entity: GameRenderEntity): void {
  const phase = entity.animationPhase ?? 0
  const torso = group.getObjectByName(ZOMBIE_PARTS.torso)
  const head = group.getObjectByName(ZOMBIE_PARTS.head)
  const jaw = group.getObjectByName(ZOMBIE_PARTS.jaw)
  const leftArm = group.getObjectByName(ZOMBIE_PARTS.leftArm)
  const rightArm = group.getObjectByName(ZOMBIE_PARTS.rightArm)
  const leftLeg = group.getObjectByName(ZOMBIE_PARTS.leftLeg)
  const rightLeg = group.getObjectByName(ZOMBIE_PARTS.rightLeg)
  const leftFoot = group.getObjectByName(ZOMBIE_PARTS.leftFoot)
  const rightFoot = group.getObjectByName(ZOMBIE_PARTS.rightFoot)

  resetStandardZombiePose(group)

  if (
    !torso
    || !head
    || !jaw
    || !leftArm
    || !rightArm
    || !leftLeg
    || !rightLeg
    || !leftFoot
    || !rightFoot
  ) {
    return
  }

  if (entity.animationState === 'attack') {
    const lunge = Math.sin(clamp(phase, 0, 1) * Math.PI)

    torso.position.x += 0.1 * lunge
    torso.position.y -= 0.03 * lunge
    torso.rotation.z = -0.06 * lunge
    head.position.x += 0.12 * lunge
    head.position.y -= 0.03 * lunge
    head.rotation.z = -0.12 * lunge
    jaw.position.x += 0.14 * lunge
    jaw.scale.y = 1 + 0.42 * lunge
    leftArm.position.x += 0.28 * lunge
    rightArm.position.x += 0.28 * lunge
    leftArm.position.z -= 0.015 * lunge
    rightArm.position.z += 0.015 * lunge
    leftArm.rotation.z = -0.42 * lunge
    rightArm.rotation.z = -0.36 * lunge
    leftLeg.rotation.z = 0.08 * lunge
    rightLeg.rotation.z = -0.08 * lunge
    leftFoot.position.x -= 0.04 * lunge
    rightFoot.position.x -= 0.02 * lunge
    return
  }

  if (entity.animationState === 'walk') {
    const stride = Math.sin(phase * TAU)
    const lift = Math.max(0, Math.sin(phase * TAU))
    const counterLift = Math.max(0, Math.sin(phase * TAU + Math.PI))

    torso.position.y += Math.abs(stride) * 0.035
    torso.rotation.z = stride * 0.035
    head.position.y += Math.abs(stride) * 0.025
    head.rotation.z = stride * 0.045
    jaw.position.y += Math.abs(stride) * 0.025
    leftArm.rotation.z = -0.08 - stride * 0.18
    rightArm.rotation.z = -0.08 + stride * 0.18
    leftArm.position.x += 0.04 + stride * 0.03
    rightArm.position.x += 0.04 - stride * 0.03
    leftLeg.rotation.z = stride * 0.26
    rightLeg.rotation.z = -stride * 0.26
    leftFoot.position.x += stride * 0.08
    rightFoot.position.x -= stride * 0.08
    leftFoot.position.y += lift * 0.035
    rightFoot.position.y += counterLift * 0.035
    return
  }

  const sway = Math.sin(phase * TAU)

  torso.position.y += sway * 0.018
  torso.rotation.z = sway * 0.025
  head.position.y += Math.sin(phase * TAU + 0.7) * 0.018
  head.rotation.z = sway * 0.035
  jaw.scale.y = 1 + Math.max(0, sway) * 0.12
  leftArm.position.x += 0.03
  rightArm.position.x += 0.03
  leftArm.rotation.z = -0.08 + sway * 0.04
  rightArm.rotation.z = -0.08 - sway * 0.04
}

function resetStandardZombiePose(group: Group): void {
  setPartPose(group, ZOMBIE_PARTS.torso, { x: -0.05, y: 0.76, z: 0 })
  setPartPose(group, ZOMBIE_PARTS.head, { x: -0.12, y: 1.34, z: 0 })
  setPartPose(group, ZOMBIE_PARTS.jaw, { x: 0.28, y: 1.21, z: 0 })
  setPartPose(group, ZOMBIE_PARTS.leftArm, { x: 0.08, y: 0.92, z: -0.31 })
  setPartPose(group, ZOMBIE_PARTS.rightArm, { x: 0.08, y: 0.92, z: 0.31 })
  setPartPose(group, ZOMBIE_PARTS.leftLeg, { x: -0.12, y: 0.45, z: -0.11 })
  setPartPose(group, ZOMBIE_PARTS.rightLeg, { x: -0.12, y: 0.45, z: 0.11 })
  setPartPose(group, ZOMBIE_PARTS.leftFoot, { x: -0.12, y: 0.08, z: -0.11 })
  setPartPose(group, ZOMBIE_PARTS.rightFoot, { x: -0.12, y: 0.08, z: 0.11 })
}

function setPartPose(
  root: Group,
  name: string,
  position: { x: number, y: number, z: number },
): void {
  const part = root.getObjectByName(name)

  if (!part) {
    return
  }

  part.position.set(position.x, position.y, position.z)
  part.rotation.set(0, 0, 0)
  part.scale.set(1, 1, 1)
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
