import {
  AmbientLight,
  Color,
  DirectionalLight,
  Group,
  Mesh,
  OrthographicCamera,
  PCFSoftShadowMap,
  PlaneGeometry,
  Scene,
  ShadowMaterial,
  WebGLRenderer,
} from 'three'

import type { SimulationEvent, SimulationSnapshot } from '../simulation'
import {
  collectRenderEffectsFromEvents,
  collectRenderEffectsFromSnapshots,
  GameRenderFrameBuffer,
  GAME_RENDER_WORLD_UNIT_PX,
} from './render-frame'
import type {
  GameRenderEffect,
  GameRenderFrame,
  GameSceneRendererOptions,
  GameSceneRenderOptions,
} from './types'

const MAX_ACTIVE_RENDER_EFFECTS = 160
const CAMERA_PITCH_RADIANS = -Math.PI / 3
const CAMERA_YAW_RADIANS = Math.PI / 4

export class GameSceneRenderer {
  private readonly activeEffects: GameRenderEffect[] = []
  private readonly frameBuffer = new GameRenderFrameBuffer()
  private readonly scene = new Scene()
  private readonly root = new Group()
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 200)
  private previousEffectSnapshot: SimulationSnapshot | null = null
  private destroyed = false

  private constructor(
    private readonly renderer: WebGLRenderer,
    private readonly container: HTMLElement,
    private readonly options: GameSceneRendererOptions,
  ) {
    this.scene.background = new Color(0x1f2b2d)
    this.scene.add(this.root)
    this.configureCamera()
    this.configureLights()
    this.configurePlaceholderFloor()
  }

  static async mount(
    container: HTMLElement,
    options: GameSceneRendererOptions = {},
  ): Promise<GameSceneRenderer> {
    const renderer = new WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    })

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
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }

  private renderFrame(frame: GameRenderFrame): void {
    this.resize(frame.camera.viewport.width, frame.camera.viewport.height)
    this.camera.zoom = frame.camera.scale * GAME_RENDER_WORLD_UNIT_PX
    this.camera.position.set(
      frame.camera.position.x + 14,
      20,
      frame.camera.position.y + 14,
    )
    this.camera.lookAt(frame.camera.position.x, 0, frame.camera.position.y)
    this.camera.updateProjectionMatrix()
    this.renderer.render(this.scene, this.camera)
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
    this.camera.rotation.order = 'YXZ'
    this.camera.rotation.y = CAMERA_YAW_RADIANS
    this.camera.rotation.x = CAMERA_PITCH_RADIANS
  }

  private configureLights(): void {
    this.scene.add(new AmbientLight(0xb8c4b1, 1.8))

    const keyLight = new DirectionalLight(0xffffff, 2.6)
    keyLight.position.set(-8, 16, 10)
    keyLight.castShadow = true
    keyLight.shadow.mapSize.set(2048, 2048)
    keyLight.shadow.camera.near = 1
    keyLight.shadow.camera.far = 60
    keyLight.shadow.camera.left = -24
    keyLight.shadow.camera.right = 24
    keyLight.shadow.camera.top = 24
    keyLight.shadow.camera.bottom = -24
    this.scene.add(keyLight)
  }

  private configurePlaceholderFloor(): void {
    const floor = new Group()
    const shadowCatcher = new ShadowMaterial({
      color: 0x000000,
      opacity: 0.2,
    })
    const ground = new PlaneGeometry(40, 28)
    const mesh = new Mesh(ground, shadowCatcher)

    mesh.rotation.x = -Math.PI / 2
    mesh.receiveShadow = true
    floor.add(mesh)
    this.root.add(floor)
  }
}

export async function createGameSceneRenderer(
  container: HTMLElement,
  options: GameSceneRendererOptions = {},
): Promise<GameSceneRenderer> {
  return GameSceneRenderer.mount(container, options)
}
