import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'

import { GAME_ASSET_ALIASES, GAME_ASSET_BUNDLES, GAME_ASSET_MANIFEST_PATH } from '../app/game/assets/manifest'
import {
  buildGameRenderFrame,
  collectRenderEffectsFromEvents,
  collectRenderEffectsFromSnapshots,
  createGameSceneRenderer,
  gameRenderWorldToViewportPoint,
  viewportPointerWorldPoint,
  type GameRenderCamera,
} from '../app/game/rendering'
import type { GameSimulationConfig, SimulationEvent } from '../app/game/simulation'
import { simulationSnapshot } from './helpers/simulation-fixtures'

const pixiMock = vi.hoisted(() => {
  class FakePoint {
    x = 0
    y = 0

    set(x: number, y: number = x): void {
      this.x = x
      this.y = y
    }
  }

  class FakeContainer {
    alpha = 1
    destroyed = false
    destroyOptions: unknown = null
    children: FakeContainer[] = []
    label = ''
    parent: FakeContainer | null = null
    position = new FakePoint()
    rotation = 0
    scale = new FakePoint()
    sortableChildren = false
    zIndex = 0

    constructor(options: { label?: string, sortableChildren?: boolean } = {}) {
      this.label = options.label ?? ''
      this.sortableChildren = options.sortableChildren ?? false
      this.scale.set(1)
    }

    addChild(...children: FakeContainer[]): FakeContainer {
      for (const child of children) {
        child.parent = this
        this.children.push(child)
      }

      return children[0]!
    }

    removeChild(child: FakeContainer): FakeContainer {
      this.children = this.children.filter(candidate => candidate !== child)
      child.parent = null
      return child
    }

    destroy(options?: unknown): void {
      this.destroyed = true
      this.destroyOptions = options
      this.children.forEach(child => child.destroy(options))
      this.children = []
    }
  }

  class FakeSprite extends FakeContainer {
    anchor = new FakePoint()
    height = 0
    texture: unknown
    tint = 0xffffff
    width = 0

    constructor(options: { texture?: unknown, anchor?: number | { x: number, y: number } } = {}) {
      super()
      this.texture = options.texture

      if (typeof options.anchor === 'number') {
        this.anchor.set(options.anchor)
      }
      else if (options.anchor) {
        this.anchor.set(options.anchor.x, options.anchor.y)
      }
    }
  }

  class FakeGraphics extends FakeContainer {
    operations: unknown[] = []

    clear(): this {
      this.operations = []
      return this
    }

    rect(x: number, y: number, width: number, height: number): this {
      this.operations.push({ kind: 'rect', x, y, width, height })
      return this
    }

    fill(style: unknown): this {
      this.operations.push({ kind: 'fill', style })
      return this
    }
  }

  class FakeText extends FakeContainer {
    anchor = new FakePoint()
    style: unknown
    text: string

    constructor(options: { text?: string, style?: unknown } = {}) {
      super()
      this.text = options.text ?? ''
      this.style = options.style
    }
  }

  const applications: FakeApplication[] = []
  const textureProxy = new Proxy({}, {
    get: (_target, property) => ({ alias: String(property) }),
  })
  const Assets = {
    init: vi.fn(async () => {}),
    loadBundle: vi.fn(async () => textureProxy),
  }

  class FakeApplication {
    canvas = { className: '', remove: vi.fn() }
    destroy = vi.fn()
    renderer = {
      resize: vi.fn(),
    }
    render = vi.fn()
    stage = new FakeContainer({ label: 'stage' })

    constructor() {
      applications.push(this)
    }

    async init(): Promise<void> {}
  }

  return {
    applications,
    Assets,
    module: {
      Application: FakeApplication,
      Assets,
      Container: FakeContainer,
      Graphics: FakeGraphics,
      Sprite: FakeSprite,
      Text: FakeText,
      Texture: class FakeTexture {
        readonly fake = true
      },
    },
  }
})

vi.mock('pixi.js', () => pixiMock.module)

const repoRoot = fileURLToPath(new URL('../', import.meta.url))

const renderConfig = {
  matchId: 'render-test',
  players: [
    {
      id: 'player1',
      seat: 'player1',
      position: { x: 0, y: 0 },
      currentWeapon: 'shotgun',
      weapons: {
        shotgun: { available: true, ammo: 6, cooldownTicksRemaining: 0 },
      },
    },
    {
      id: 'player2',
      seat: 'player2',
      position: { x: 2, y: 0 },
      aimDirection: { x: -1, y: 0 },
    },
    {
      id: 'online-1',
      seat: 'online-1',
      position: { x: -2, y: 0 },
    },
  ],
  enemies: [
    {
      id: 'zombie-1',
      kind: 'zombie',
      position: { x: 4, y: -1 },
    },
    {
      id: 'brute-1',
      kind: 'brute',
      position: { x: -4, y: 2 },
    },
    {
      id: 'runner-1',
      kind: 'runner',
      position: { x: 1, y: -3 },
    },
  ],
  arenaObjects: [
    {
      id: 'wall-north',
      kind: 'wall',
      position: { x: 0, y: -5 },
      size: { x: 12, y: 1 },
      solid: true,
    },
    {
      id: 'crate-1',
      kind: 'crate',
      position: { x: 1, y: 2 },
      size: { x: 1, y: 1 },
      solid: true,
    },
  ],
  projectiles: [
    {
      id: 'round-1',
      kind: 'pistol-round',
      ownerPlayerId: 'player1',
      position: { x: 1.5, y: -0.2 },
      velocity: { x: 1, y: 0 },
      damage: 10,
      knockbackImpulse: 0,
      blastRadius: null,
      lifetimeTicks: 30,
    },
  ],
  pickups: [
    {
      id: 'health-1',
      kind: 'health',
      position: { x: 3, y: 3 },
      amount: 25,
    },
  ],
} satisfies GameSimulationConfig

describe('PixiJS game renderer exports', () => {
  it('keeps the caller-facing renderer surface stable without Three.js exports', () => {
    expect(createGameSceneRenderer).toEqual(expect.any(Function))
    expect(viewportPointerWorldPoint).toEqual(expect.any(Function))
    expect(gameRenderWorldToViewportPoint).toEqual(expect.any(Function))
  })

  it('derives transient render effects from events and snapshot changes without mutating snapshots', () => {
    const previousSnapshot = simulationSnapshot(renderConfig)
    const snapshot = structuredClone(previousSnapshot)
    const playerIndex = snapshot.players.findIndex(player => player.id === 'player1')
    const enemyIndex = snapshot.enemies.findIndex(enemy => enemy.id === 'zombie-1')
    const crateIndex = snapshot.arenaObjects.findIndex(arenaObject => arenaObject.id === 'crate-1')
    const events: SimulationEvent[] = [
      {
        seq: 14,
        tick: 4,
        kind: 'explosion',
        entityId: 'barrel-1',
        position: { x: 7, y: 8 },
        radius: 3,
        knockbackImpulse: 120,
        affectedEntityIds: ['barrel-1', 'player1', 'zombie-1'],
      },
      {
        seq: 15,
        tick: 4,
        kind: 'weapon-fired',
        playerId: 'player1',
        entityId: 'shotgun',
        position: { x: 0, y: 0 },
      },
      {
        seq: 16,
        tick: 4,
        kind: 'pickup-collected',
        playerId: 'player1',
        entityId: 'health-1',
        position: { x: 3, y: 3 },
      },
    ]

    snapshot.snapshotSeq = previousSnapshot.snapshotSeq + 1
    snapshot.tick = previousSnapshot.tick + 1
    snapshot.projectiles = []
    snapshot.players[playerIndex] = {
      ...snapshot.players[playerIndex]!,
      health: snapshot.players[playerIndex]!.health - 8,
    }
    snapshot.enemies[enemyIndex] = {
      ...snapshot.enemies[enemyIndex]!,
      health: snapshot.enemies[enemyIndex]!.health - 10,
    }
    snapshot.arenaObjects[crateIndex] = {
      ...snapshot.arenaObjects[crateIndex]!,
      health: snapshot.arenaObjects[crateIndex]!.health - 5,
    }

    const previousSerialized = JSON.stringify(previousSnapshot)
    const serialized = JSON.stringify(snapshot)
    const eventEffects = collectRenderEffectsFromEvents(events, snapshot, 500)
    const snapshotEffects = collectRenderEffectsFromSnapshots(previousSnapshot, snapshot, 500)
    const frame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      effects: [...eventEffects, ...snapshotEffects],
      nowMs: 540,
    })
    const aliasesById = new Map(frame.entities.map(entity => [entity.id, entity.assetAlias]))
    const effectAliases = frame.entities
      .filter(entity => entity.layer === 'effects')
      .map(entity => entity.assetAlias)

    expect(eventEffects.map(effect => effect.kind)).toEqual(expect.arrayContaining([
      'explosion',
      'blast-ring',
      'debris-burst',
      'impulse-streak',
      'muzzle-flash',
      'pickup-pulse',
    ]))
    expect(snapshotEffects.map(effect => effect.kind)).toEqual([
      'impact-spark',
      'damage-spark',
      'damage-spark',
      'damage-spark',
    ])
    expect(aliasesById.get('effect:14:explosion')).toBe(GAME_ASSET_ALIASES.effectExplosionCore)
    expect(aliasesById.get('effect:14:blast-ring')).toBe(GAME_ASSET_ALIASES.effectBlastRing)
    expect(effectAliases).toEqual(expect.arrayContaining([
      GAME_ASSET_ALIASES.effectMuzzleFlash,
      GAME_ASSET_ALIASES.effectHitSpark,
      GAME_ASSET_ALIASES.breakableDebris,
    ]))
    expect(JSON.stringify(previousSnapshot)).toBe(previousSerialized)
    expect(JSON.stringify(snapshot)).toBe(serialized)
  })
})

describe('game render frame mapping', () => {
  it('maps simulation snapshots to generated PixiJS asset aliases', () => {
    const snapshot = simulationSnapshot(renderConfig)
    const frame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'],
      focusedPlayerId: 'player1',
    })
    const aliasesById = new Map(frame.entities.map(entity => [entity.id, entity.assetAlias]))

    expect(aliasesById.get('arena-floor')).toBe(GAME_ASSET_ALIASES.arenaFloorTile)
    expect(aliasesById.get('player:player1')).toBe(GAME_ASSET_ALIASES.playerP01)
    expect(aliasesById.get('player:player2')).toBe(GAME_ASSET_ALIASES.playerP02)
    expect(aliasesById.get('player:online-1')).toBe(GAME_ASSET_ALIASES.playerGuest)
    expect(aliasesById.get('enemy:zombie-1')).toBe(GAME_ASSET_ALIASES.enemyZombie)
    expect(aliasesById.get('enemy:brute-1')).toBe(GAME_ASSET_ALIASES.enemyBrute)
    expect(aliasesById.get('enemy:runner-1')).toBe(GAME_ASSET_ALIASES.enemyRunner)
    expect(aliasesById.get('projectile:round-1')).toBe(GAME_ASSET_ALIASES.projectilePistolRound)
    expect(aliasesById.get('pickup:health-1')).toBe(GAME_ASSET_ALIASES.pickupHealth)
    expect(aliasesById.get('ui:health:player1')).toBe(GAME_ASSET_ALIASES.uiHealthBar)
    expect(aliasesById.get('ui:weapon:player1')).toBe(GAME_ASSET_ALIASES.weaponShotgun)
    expect(aliasesById.get('ui:ammo:player1')).toBe(GAME_ASSET_ALIASES.uiAmmoPips)
    expect(aliasesById.get('ui:weapon:player2')).toBeUndefined()
    expect(aliasesById.get('arena-object:wall-north')).toBe(GAME_ASSET_ALIASES.arenaWallBlock)
    expect(aliasesById.get('arena-object:crate-1')).toBe(GAME_ASSET_ALIASES.breakableCrate)
  })

  it('keeps focused-player weapon UI compact instead of rendering every player weapon', () => {
    const snapshot = simulationSnapshot(renderConfig)
    const frame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1', 'player2'],
      focusedPlayerId: 'player2',
    })
    const weaponIds = frame.entities
      .filter(entity => entity.id.startsWith('ui:weapon:'))
      .map(entity => entity.id)

    expect(weaponIds).toEqual(['ui:weapon:player2'])
  })

  it('uses direct 2D camera math for pointer and overhead viewport positions', () => {
    const camera: GameRenderCamera = {
      position: { x: 0, y: 0 },
      scale: 1,
      viewport: { width: 1280, height: 720 },
    }

    expect(viewportPointerWorldPoint(camera, { x: 0, y: 0 })).toEqual({ x: 0, y: 0 })
    expect(viewportPointerWorldPoint(camera, { x: 1, y: 0 })).toEqual({ x: 10, y: 0 })
    expect(gameRenderWorldToViewportPoint(camera, { x: 2, y: 1 }, 0.5)).toEqual({ x: 768, y: 392 })
  })
})

describe('PixiJS renderer lifecycle', () => {
  it('loads the generated bundle, mounts a Pixi canvas, renders sprites and overhead labels, and destroys cleanly', async () => {
    const container = {
      appendChild: vi.fn(),
      clientHeight: 720,
      clientWidth: 1280,
    } as unknown as HTMLElement
    const renderer = await createGameSceneRenderer(container, {
      localPlayerIds: ['player1', 'player2'],
      focusedPlayerId: 'player1',
      playerLabels: {
        'online-1': 'Alex',
      },
    })
    const snapshot = simulationSnapshot(renderConfig, { lifecycle: 'running', tick: 12 })

    const frame = renderer.renderSnapshot(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1', 'player2'],
      focusedPlayerId: 'player1',
      playerLabels: {
        'online-1': 'Alex',
      },
      nowMs: 100,
    })
    const app = pixiMock.applications.at(-1)!
    const root = app.stage.children.find(child => child.label === 'game-scene-root')!
    const overhead = app.stage.children.find(child => child.label === 'game-overhead-ui-layer')!
    const worldLayer = root.children.find(child => child.label === 'game-world-layer')!
    const uiLayer = root.children.find(child => child.label === 'game-world-ui-layer')!
    const healthMarker = uiLayer.children.find(child => child.label === 'ui:health:player1')!
    const ammoMarker = uiLayer.children.find(child => child.label === 'ui:ammo:player1')!
    const labelTexts = overhead.children
      .flatMap(child => child.children)
      .filter((child): child is typeof child & { text: string } => 'text' in child)
      .map(child => child.text)
    const healthProgress = healthMarker.children.find(child => 'operations' in child && child.operations.length > 0)
    const ammoProgress = ammoMarker.children.find(child => 'operations' in child && child.operations.length > 0)

    expect(pixiMock.Assets.init).toHaveBeenCalledWith(expect.objectContaining({
      manifest: GAME_ASSET_MANIFEST_PATH,
    }))
    expect(pixiMock.Assets.loadBundle).toHaveBeenCalledWith(GAME_ASSET_BUNDLES.firstPlayable)
    expect(container.appendChild).toHaveBeenCalledWith(app.canvas)
    expect(app.renderer.resize).toHaveBeenCalledWith(1280, 720)
    expect(app.render).toHaveBeenCalled()
    expect(frame.entities.some(entity => entity.assetAlias === GAME_ASSET_ALIASES.playerP01)).toBe(true)
    expect(worldLayer.children.some(child => child.label === 'player:player1')).toBe(true)
    expect(healthProgress).toBeDefined()
    expect(ammoProgress).toBeDefined()
    expect(labelTexts).toEqual(expect.arrayContaining(['P1', 'P2', 'Alex']))

    renderer.destroy()

    expect(app.destroy).toHaveBeenCalledWith(
      { removeView: true },
      { children: true, texture: false, textureSource: false },
    )
  })

  it('removes stale display objects on the next rendered snapshot', async () => {
    const container = {
      appendChild: vi.fn(),
      clientHeight: 720,
      clientWidth: 1280,
    } as unknown as HTMLElement
    const renderer = await createGameSceneRenderer(container)
    const app = pixiMock.applications.at(-1)!
    const root = app.stage.children.find(child => child.label === 'game-scene-root')!
    const worldLayer = root.children.find(child => child.label === 'game-world-layer')!
    const firstSnapshot = simulationSnapshot(renderConfig)
    const secondSnapshot = simulationSnapshot({
      ...renderConfig,
      players: renderConfig.players.slice(0, 1),
      enemies: [],
      projectiles: [],
    })

    renderer.renderSnapshot(firstSnapshot, {
      viewport: { width: 1280, height: 720 },
      nowMs: 100,
    })

    const removedPlayer = worldLayer.children.find(child => child.label === 'player:player2')
    expect(removedPlayer).toBeDefined()

    renderer.renderSnapshot(secondSnapshot, {
      viewport: { width: 1280, height: 720 },
      nowMs: 200,
    })

    expect(removedPlayer?.destroyed).toBe(true)
    expect(worldLayer.children.some(child => child.label === 'player:player2')).toBe(false)

    renderer.destroy()
  })
})

describe('active Three.js runtime import removal', () => {
  it('has no active runtime imports or package dependencies for Three.js', async () => {
    const files = await projectFiles([
      join(repoRoot, 'app/game/rendering'),
      join(repoRoot, 'app/game/runtime'),
      join(repoRoot, 'app/components/game/runtime'),
    ])
    const contents = await Promise.all(files.map(async file => [file, await readFile(file, 'utf8')] as const))
    const packageJson = JSON.parse(await readFile(join(repoRoot, 'package.json'), 'utf8'))

    for (const [file, content] of contents) {
      expect(content, file).not.toMatch(/from ['"]three['"]/)
      expect(content, file).not.toMatch(/three-renderer|three-materials/)
    }

    expect(packageJson.dependencies.three).toBeUndefined()
    expect(packageJson.devDependencies['@types/three']).toBeUndefined()
    expect(packageJson.dependencies['pixi.js']).toBe('^8')
  })
})

async function projectFiles(paths: readonly string[]): Promise<string[]> {
  const files: string[] = []

  for (const path of paths) {
    const entries = await readdir(path, { withFileTypes: true })

    for (const entry of entries) {
      const entryPath = join(path, entry.name)

      if (entry.isDirectory()) {
        files.push(...await projectFiles([entryPath]))
      }
      else if (entry.name.endsWith('.ts') || entry.name.endsWith('.vue')) {
        files.push(entryPath)
      }
    }
  }

  return files
}
