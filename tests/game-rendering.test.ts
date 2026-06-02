import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'

import {
  GAME_ACTOR_DIRECTIONS,
  GAME_ASSET_ALIASES,
  GAME_ASSET_BUNDLES,
  GAME_ASSET_MANIFEST_PATH,
  gameDirectionalActorAssetAlias,
  type GameActorBaseAssetAlias,
} from '../app/game/assets/manifest'
import {
  buildGameRenderFrame,
  collectRenderEffectsFromEvents,
  collectRenderEffectsFromSnapshots,
  createGameSceneRenderer,
  GAME_RENDER_PRESENTATION_BUDGETS,
  gameRenderWorldToViewportPoint,
  viewportPointerWorldPoint,
  type GameRenderCamera,
} from '../app/game/rendering'
import type { GameSimulationConfig, SimulationEvent } from '../app/game/simulation'
import { simulationPlayerIds } from '../app/game/simulation'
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
    visible = true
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

  class FakeParticle {
    alpha = 1
    anchorX = 0
    anchorY = 0
    rotation = 0
    scaleX = 1
    scaleY = 1
    texture: unknown
    tint = 0xffffff
    x = 0
    y = 0

    constructor(textureOrOptions: unknown = {}) {
      if (textureOrOptions && typeof textureOrOptions === 'object' && 'texture' in textureOrOptions) {
        this.texture = textureOrOptions.texture
      }
      else {
        this.texture = textureOrOptions
      }
    }
  }

  class FakeParticleContainer extends FakeContainer {
    boundsArea: unknown
    dynamicProperties: unknown
    particleChildren: FakeParticle[] = []
    texture: unknown
    update = vi.fn()

    constructor(options: {
      boundsArea?: unknown
      dynamicProperties?: unknown
      label?: string
      texture?: unknown
    } = {}) {
      super({ label: options.label })
      this.boundsArea = options.boundsArea
      this.dynamicProperties = options.dynamicProperties
      this.texture = options.texture
    }
  }

  class FakeRectangle {
    constructor(
      readonly x: number,
      readonly y: number,
      readonly width: number,
      readonly height: number,
    ) {}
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
      Particle: FakeParticle,
      ParticleContainer: FakeParticleContainer,
      Rectangle: FakeRectangle,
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

const playerActorAliases: readonly GameActorBaseAssetAlias[] = [
  GAME_ASSET_ALIASES.playerP01,
  GAME_ASSET_ALIASES.playerP02,
  GAME_ASSET_ALIASES.playerP03,
  GAME_ASSET_ALIASES.playerP04,
  GAME_ASSET_ALIASES.playerP05,
  GAME_ASSET_ALIASES.playerP06,
  GAME_ASSET_ALIASES.playerP07,
  GAME_ASSET_ALIASES.playerP08,
  GAME_ASSET_ALIASES.playerP09,
  GAME_ASSET_ALIASES.playerP10,
  GAME_ASSET_ALIASES.playerP11,
  GAME_ASSET_ALIASES.playerP12,
  GAME_ASSET_ALIASES.playerP13,
  GAME_ASSET_ALIASES.playerP14,
  GAME_ASSET_ALIASES.playerP15,
  GAME_ASSET_ALIASES.playerP16,
]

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
      targetPlayerId: 'player1',
    },
    {
      id: 'brute-1',
      kind: 'brute',
      position: { x: -4, y: 2 },
      targetPlayerId: 'player1',
    },
    {
      id: 'runner-1',
      kind: 'runner',
      position: { x: 1, y: -3 },
      targetPlayerId: 'player2',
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
    {
      id: 'online-1-wall-build-1-1',
      kind: 'wall',
      position: { x: -1, y: 3 },
      size: { x: 0.9, y: 0.9 },
      solid: true,
    },
    {
      id: 'online-1-barrel-build-2-2',
      kind: 'barrel',
      position: { x: -2, y: 3 },
      size: { x: 0.8, y: 0.8 },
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

  it('interpolates display positions from snapshots without mutating authoritative snapshots', () => {
    const previousSnapshot = simulationSnapshot({
      matchId: 'render-interpolation',
      players: [
        { id: 'player1', seat: 'player1', position: { x: 0, y: 0 } },
      ],
      enemies: [
        { id: 'zombie-1', kind: 'zombie', position: { x: 4, y: 0 } },
      ],
      projectiles: [
        {
          id: 'round-1',
          kind: 'pistol-round',
          ownerPlayerId: 'player1',
          position: { x: 1, y: 1 },
          velocity: { x: 10, y: 0 },
          damage: 20,
          knockbackImpulse: 22,
          blastRadius: null,
          lifetimeTicks: 45,
        },
      ],
      arenaObjects: [
        {
          id: 'crate-1',
          kind: 'crate',
          position: { x: 8, y: 0 },
          size: { x: 1, y: 1 },
          solid: true,
          bodyMode: 'dynamic',
        },
      ],
    }, { lifecycle: 'running', tick: 10 })
    const currentSnapshot = simulationSnapshot({
      matchId: 'render-interpolation',
      players: [
        { id: 'player1', seat: 'player1', position: { x: 4, y: 0 } },
      ],
      enemies: [
        { id: 'zombie-1', kind: 'zombie', position: { x: 4, y: 6 } },
      ],
      projectiles: [
        {
          id: 'round-1',
          kind: 'pistol-round',
          ownerPlayerId: 'player1',
          position: { x: 7, y: 1 },
          velocity: { x: 10, y: 0 },
          damage: 20,
          knockbackImpulse: 22,
          blastRadius: null,
          lifetimeTicks: 45,
        },
      ],
      arenaObjects: [
        {
          id: 'crate-1',
          kind: 'crate',
          position: { x: 10, y: 2 },
          size: { x: 1, y: 1 },
          solid: true,
          bodyMode: 'dynamic',
        },
      ],
    }, { lifecycle: 'running', tick: 11 })
    const previousSerialized = JSON.stringify(previousSnapshot)
    const currentSerialized = JSON.stringify(currentSnapshot)
    const frame = buildGameRenderFrame(currentSnapshot, {
      viewport: { width: 1280, height: 720 },
      previousSnapshot,
      interpolationAlpha: 0.5,
    })
    const entitiesById = new Map(frame.entities.map(entity => [entity.id, entity]))

    expect(entitiesById.get('player:player1')?.position).toEqual({ x: 2, y: 0 })
    expect(entitiesById.get('enemy:zombie-1')?.position).toEqual({ x: 4, y: 3 })
    expect(entitiesById.get('projectile:round-1')?.position).toEqual({ x: 4, y: 1 })
    expect(entitiesById.get('arena-object:crate-1')?.position).toEqual({ x: 9, y: 1 })
    expect(JSON.stringify(previousSnapshot)).toBe(previousSerialized)
    expect(JSON.stringify(currentSnapshot)).toBe(currentSerialized)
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
      'spark-burst',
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
    const terrainTiles = frame.entities.filter(entity => entity.kind === 'arena-floor')
    const terrainAliases = new Set(terrainTiles.map(entity => entity.assetAlias))

    expect(terrainTiles).toHaveLength(196)
    expect(terrainAliases).toEqual(new Set([
      GAME_ASSET_ALIASES.arenaFloorTile,
      GAME_ASSET_ALIASES.arenaFloorTileCracked,
      GAME_ASSET_ALIASES.arenaFloorTileScorched,
      GAME_ASSET_ALIASES.arenaFloorTileWorn,
    ]))
    expect(Math.max(...terrainTiles.map(entity => entity.zIndex))).toBeLessThan(
      frame.entities.find(entity => entity.id === 'arena-object:wall-north')!.zIndex,
    )
    expect(aliasesById.get('player:player1')).toBe(gameDirectionalActorAssetAlias(GAME_ASSET_ALIASES.playerP01, 'east'))
    expect(aliasesById.get('player:player2')).toBe(gameDirectionalActorAssetAlias(GAME_ASSET_ALIASES.playerP02, 'west'))
    expect(aliasesById.get('player:online-1')).toBe(gameDirectionalActorAssetAlias(GAME_ASSET_ALIASES.playerGuest, 'east'))
    expect(aliasesById.get('enemy:zombie-1')).toBe(gameDirectionalActorAssetAlias(GAME_ASSET_ALIASES.enemyZombie, 'west'))
    expect(aliasesById.get('enemy:brute-1')).toBe(gameDirectionalActorAssetAlias(GAME_ASSET_ALIASES.enemyBrute, 'northeast'))
    expect(aliasesById.get('enemy:runner-1')).toBe(gameDirectionalActorAssetAlias(GAME_ASSET_ALIASES.enemyRunner, 'south'))
    expect(aliasesById.get('projectile:round-1')).toBe(GAME_ASSET_ALIASES.projectilePistolRound)
    expect(aliasesById.get('pickup:health-1')).toBe(GAME_ASSET_ALIASES.pickupHealth)
    expect(aliasesById.get('ui:health:player1')).toBe(GAME_ASSET_ALIASES.uiHealthBar)
    expect(aliasesById.get('ui:weapon:player1')).toBe(GAME_ASSET_ALIASES.weaponShotgun)
    expect(aliasesById.get('ui:ammo:player1')).toBe(GAME_ASSET_ALIASES.uiAmmoPips)
    expect(aliasesById.get('ui:weapon:player2')).toBeUndefined()
    expect(aliasesById.get('arena-object:wall-north')).toBe(GAME_ASSET_ALIASES.arenaWallBlock)
    expect(aliasesById.get('arena-object:crate-1')).toBe(GAME_ASSET_ALIASES.breakableCrate)
    expect(aliasesById.get('arena-object:online-1-wall-build-1-1')).toBe(GAME_ASSET_ALIASES.arenaBuildableWall)
    expect(aliasesById.get('arena-object:online-1-barrel-build-2-2')).toBe(GAME_ASSET_ALIASES.breakablePlacedBarrel)
  })

  it('keeps terrain tile variation deterministic across render frames', () => {
    const snapshot = simulationSnapshot(renderConfig)
    const frame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'],
      focusedPlayerId: 'player1',
    })
    const nextFrame = buildGameRenderFrame({
      ...snapshot,
      snapshotSeq: snapshot.snapshotSeq + 1,
      tick: snapshot.tick + 1,
    }, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'],
      focusedPlayerId: 'player1',
    })
    const terrainSignature = (entity: { id: string, assetAlias: string, rotation: number }) =>
      `${entity.id}:${entity.assetAlias}:${entity.rotation}`

    expect(frame.entities
      .filter(entity => entity.kind === 'arena-floor')
      .map(terrainSignature)).toEqual(nextFrame.entities
        .filter(entity => entity.kind === 'arena-floor')
        .map(terrainSignature))
  })

  it('selects all eight player directional frames from aim vectors without rotating actors', () => {
    const directionVectors = [
      { direction: 'east', vector: { x: 1, y: 0 } },
      { direction: 'southeast', vector: { x: 1, y: 1 } },
      { direction: 'south', vector: { x: 0, y: 1 } },
      { direction: 'southwest', vector: { x: -1, y: 1 } },
      { direction: 'west', vector: { x: -1, y: 0 } },
      { direction: 'northwest', vector: { x: -1, y: -1 } },
      { direction: 'north', vector: { x: 0, y: -1 } },
      { direction: 'northeast', vector: { x: 1, y: -1 } },
    ] as const
    const snapshot = simulationSnapshot({
      matchId: 'directional-player-render-test',
      players: directionVectors.map(({ vector }, index) => ({
        id: simulationPlayerIds[index]!,
        seat: simulationPlayerIds[index]!,
        position: { x: index * 1.4, y: 0 },
        aimDirection: vector,
      })),
    })
    const frame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'],
      focusedPlayerId: 'player1',
    })
    const byId = new Map(frame.entities.map(entity => [entity.id, entity]))

    for (const [index, { direction }] of directionVectors.entries()) {
      const playerId = simulationPlayerIds[index]!

      expect(byId.get(`player:${playerId}`)).toMatchObject({
        assetAlias: gameDirectionalActorAssetAlias(playerActorAliases[index]!, direction),
        rotation: 0,
      })
    }
    expect(directionVectors.map(({ direction }) => direction)).toEqual(GAME_ACTOR_DIRECTIONS)
  })

  it('selects enemy directional frames from target, movement, and knockback without rotating actors', () => {
    const baseSnapshot = simulationSnapshot({
      matchId: 'directional-enemy-render-test',
      players: [
        {
          id: 'player1',
          seat: 'player1',
          position: { x: -2, y: 0 },
        },
        {
          id: 'player2',
          seat: 'player2',
          position: { x: 2, y: 2 },
        },
      ],
      enemies: [
        {
          id: 'target-west-zombie',
          kind: 'zombie',
          position: { x: 0, y: 0 },
          targetPlayerId: 'player1',
        },
        {
          id: 'target-south-brute',
          kind: 'brute',
          position: { x: 2, y: 0 },
          targetPlayerId: 'player2',
        },
        {
          id: 'moving-north-runner',
          kind: 'runner',
          position: { x: 4, y: 0 },
          targetPlayerId: null,
        },
        {
          id: 'knockback-southwest-zombie',
          kind: 'zombie',
          position: { x: 6, y: 0 },
          targetPlayerId: null,
        },
      ],
      projectiles: [
        {
          id: 'direction-round',
          kind: 'pistol-round',
          ownerPlayerId: 'player1',
          position: { x: 0.5, y: 0.5 },
          velocity: { x: 0, y: 1 },
          damage: 10,
          knockbackImpulse: 0,
          blastRadius: null,
          lifetimeTicks: 30,
        },
      ],
    })
    const snapshot = {
      ...baseSnapshot,
      enemies: baseSnapshot.enemies.map((enemy) => {
        switch (enemy.id) {
          case 'target-west-zombie':
            return {
              ...enemy,
              velocity: { x: 1, y: 0 },
              knockbackVelocity: { x: 1, y: 0 },
            }
          case 'moving-north-runner':
            return {
              ...enemy,
              velocity: { x: 0, y: -2 },
            }
          case 'knockback-southwest-zombie':
            return {
              ...enemy,
              knockbackVelocity: { x: -1, y: 1 },
            }
          default:
            return enemy
        }
      }),
    }
    const frame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'],
      focusedPlayerId: 'player1',
    })
    const byId = new Map(frame.entities.map(entity => [entity.id, entity]))

    expect(byId.get('enemy:target-west-zombie')).toMatchObject({
      assetAlias: gameDirectionalActorAssetAlias(GAME_ASSET_ALIASES.enemyZombie, 'west'),
      rotation: 0,
    })
    expect(byId.get('enemy:target-south-brute')).toMatchObject({
      assetAlias: gameDirectionalActorAssetAlias(GAME_ASSET_ALIASES.enemyBrute, 'south'),
      rotation: 0,
    })
    expect(byId.get('enemy:moving-north-runner')).toMatchObject({
      assetAlias: gameDirectionalActorAssetAlias(GAME_ASSET_ALIASES.enemyRunner, 'north'),
      rotation: 0,
    })
    expect(byId.get('enemy:knockback-southwest-zombie')).toMatchObject({
      assetAlias: gameDirectionalActorAssetAlias(GAME_ASSET_ALIASES.enemyZombie, 'southwest'),
      rotation: 0,
    })
    expect(byId.get('projectile:direction-round')?.rotation).toBeCloseTo(Math.PI / 2)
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
    expect(frame.entities.some(entity =>
      entity.assetAlias === gameDirectionalActorAssetAlias(GAME_ASSET_ALIASES.playerP01, 'east'),
    )).toBe(true)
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

    expect(removedPlayer?.destroyed).toBe(false)
    expect(removedPlayer?.visible).toBe(false)
    expect(worldLayer.children.some(child => child.label === 'player:player2')).toBe(false)

    renderer.renderSnapshot(firstSnapshot, {
      viewport: { width: 1280, height: 720 },
      nowMs: 300,
    })

    expect(worldLayer.children.find(child => child.label === 'player:player2')).toBe(removedPlayer)

    renderer.destroy()
  })

  it('keeps dense renderer output budgeted, pooled, layered, and label-prioritized', async () => {
    const container = {
      appendChild: vi.fn(),
      clientHeight: 720,
      clientWidth: 1280,
    } as unknown as HTMLElement
    const renderer = await createGameSceneRenderer(container, {
      localPlayerIds: simulationPlayerIds,
      focusedPlayerId: 'player1',
      playerLabels: densePlayerLabels(140),
    })
    const snapshot = simulationSnapshot(denseRenderConfig(140, 3200), { lifecycle: 'running', tick: 42 })
    const localSubjects = snapshot.players
      .filter(player => simulationPlayerIds.includes(player.id as typeof simulationPlayerIds[number]))
      .map(player => player.position)

    renderer.renderSnapshot(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: simulationPlayerIds,
      focusedPlayerId: 'player1',
      playerLabels: densePlayerLabels(140),
      cameraTarget: { x: 0, y: 0 },
      cameraSubjects: localSubjects,
      nowMs: 1000,
    })

    const app = pixiMock.applications.at(-1)!
    const root = app.stage.children.find(child => child.label === 'game-scene-root')!
    const overhead = app.stage.children.find(child => child.label === 'game-overhead-ui-layer')!
    const worldLayer = root.children.find(child => child.label === 'game-world-layer')!
    const fullEnemyCount = worldLayer.children.filter(child => child.label.startsWith('enemy:')).length
    const particleLayers = worldLayer.children.filter(child => child.label.startsWith('particle-enemy-layer:'))
    const particleCount = particleLayers.reduce((count, layer) =>
      count + ('particleChildren' in layer ? layer.particleChildren.length : 0), 0)
    const particleRotations = particleLayers.flatMap(layer =>
      'particleChildren' in layer ? layer.particleChildren.map(particle => particle.rotation) : [])
    const particleDynamicProperties = particleLayers.map(layer =>
      'dynamicProperties' in layer ? layer.dynamicProperties as { rotation?: unknown } : null)
    const labelTexts = overhead.children
      .flatMap(child => child.children)
      .filter((child): child is typeof child & { text: string } => 'text' in child)
      .map(child => child.text)
    const remoteLabelTexts = labelTexts.filter(label => label.startsWith('Remote '))

    expect(root.children.map(child => child.label)).toEqual([
      'game-ground-layer',
      'game-world-layer',
      'game-effects-layer',
      'game-world-ui-layer',
    ])
    expect(fullEnemyCount).toBeLessThanOrEqual(GAME_RENDER_PRESENTATION_BUDGETS.enemies.fullSprites)
    expect(particleLayers.length).toBeGreaterThan(0)
    expect(particleLayers.every(layer => layer.label.startsWith('particle-enemy-layer:enemy.zombie.'))).toBe(true)
    expect(particleDynamicProperties.every(properties => properties?.rotation === false)).toBe(true)
    expect(particleRotations.every(rotation => rotation === 0)).toBe(true)
    expect(particleCount).toBeGreaterThan(0)
    expect(particleCount).toBeLessThanOrEqual(GAME_RENDER_PRESENTATION_BUDGETS.enemies.particleSprites)
    expect(labelTexts).toEqual(expect.arrayContaining(simulationPlayerIds.map((_playerId, index) => `P${index + 1}`)))
    expect(remoteLabelTexts.length).toBe(GAME_RENDER_PRESENTATION_BUDGETS.players.remoteNames)
    expect(remoteLabelTexts.length).toBeGreaterThan(0)

    const previousParticleCount = particleCount

    renderer.renderSnapshot(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: simulationPlayerIds,
      focusedPlayerId: 'player1',
      playerLabels: densePlayerLabels(140),
      cameraTarget: { x: 0, y: 0 },
      cameraSubjects: localSubjects,
      nowMs: 1016,
    })

    const nextParticleCount = particleLayers.reduce((count, layer) =>
      count + ('particleChildren' in layer ? layer.particleChildren.length : 0), 0)

    expect(nextParticleCount).toBe(previousParticleCount)

    renderer.destroy()
  })

  it('applies deterministic renderer-owned culling at viewport boundaries', async () => {
    const container = {
      appendChild: vi.fn(),
      clientHeight: 720,
      clientWidth: 1280,
    } as unknown as HTMLElement
    const renderer = await createGameSceneRenderer(container)
    const snapshot = simulationSnapshot({
      matchId: 'render-culling-test',
      players: [
        {
          id: 'player1',
          seat: 'player1',
          position: { x: 0, y: 0 },
        },
      ],
      enemies: [
        {
          id: 'near-boundary',
          kind: 'zombie',
          position: { x: 16, y: 0 },
        },
        {
          id: 'far-offscreen',
          kind: 'zombie',
          position: { x: 80, y: 0 },
        },
      ],
    }, { lifecycle: 'running', tick: 1 })

    renderer.renderSnapshot(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'],
      focusedPlayerId: 'player1',
      cameraTarget: { x: 0, y: 0 },
      cameraSubjects: [{ x: 0, y: 0 }],
      nowMs: 100,
    })

    const app = pixiMock.applications.at(-1)!
    const root = app.stage.children.find(child => child.label === 'game-scene-root')!
    const worldLayer = root.children.find(child => child.label === 'game-world-layer')!

    expect(worldLayer.children.some(child => child.label === 'enemy:near-boundary')).toBe(true)
    expect(worldLayer.children.some(child => child.label === 'enemy:far-offscreen')).toBe(false)

    renderer.destroy()
  })
})

describe('presentation runtime boundaries', () => {
  it('keeps presentation modules out of gameplay authority APIs', async () => {
    const files = [
      ...await projectFiles([
        join(repoRoot, 'app/game/rendering'),
        join(repoRoot, 'app/game/hud'),
        join(repoRoot, 'app/components/game/hud'),
      ]),
      join(repoRoot, 'app/components/game/runtime/OnlineGuestRuntimeShell.vue'),
      join(repoRoot, 'app/components/game/runtime/OnlineHostRuntimeShell.vue'),
      join(repoRoot, 'app/components/game/runtime/TouchControlsOverlay.vue'),
      join(repoRoot, 'app/components/game/runtime/online-guest-input.ts'),
      join(repoRoot, 'app/components/game/runtime/online-guest-prediction.ts'),
      join(repoRoot, 'app/components/game/runtime/online-host-presentation.ts'),
    ]
    const contents = await Promise.all(files.map(async file => [file, await readFile(file, 'utf8')] as const))
    const forbiddenAuthorityImports = [
      /from ['"][^'"]*(?:simulation-core|game-core|local-playable-match)[^'"]*['"]/,
      /import\([^)]*(?:simulation-core|game-core|local-playable-match)/,
      /import\s*\{[^}]*\b(?:createBevyGameSimulation|createBevyLightyearGameSimulation|createBevyLightyearHostPeerSession|createBevyLightyearGuestSession)\b[^}]*\}\s*from ['"][^'"]*bevy-core[^'"]*['"]/,
    ]
    const forbiddenAuthorityCalls = /\b(?:createBevyGameSimulation|createLocalPlayableSimulationConfig|queueCommand|stepTicks|registerPlayer|removeEntity)\b/

    for (const [file, content] of contents) {
      expect(forbiddenAuthorityImports.some(pattern => pattern.test(content)), file).toBe(false)
      expect(content, file).not.toMatch(forbiddenAuthorityCalls)
    }
  })

  it('keeps canonical docs on the Bevy presentation target and Bevy authority', async () => {
    const canonicalDocs = [
      'docs/stack.md',
      'docs/simulation.md',
      'docs/protocol.md',
      'docs/bevy-lightyear-runtime.md',
      'docs/visual-language.md',
    ]
    const docs = await Promise.all(canonicalDocs.map(async file => [file, await readFile(join(repoRoot, file), 'utf8')] as const))
    const stackDoc = docs.find(([file]) => file === 'docs/stack.md')?.[1] ?? ''
    const simulationDoc = docs.find(([file]) => file === 'docs/simulation.md')?.[1] ?? ''

    for (const [file, content] of docs) {
      expect(content, file).not.toMatch(/\bThree\.js\b|\bRapier\b/)
    }

    expect(stackDoc).toContain('Bevy is the canonical game-scene runtime and presentation owner')
    expect(stackDoc).toContain('Remaining PixiJS game-scene code is migration residue')
    expect(stackDoc).toContain('The active Rust/WASM authority owns gameplay')
    expect(simulationDoc).toContain('gameplay state separate from presentation entities')
  })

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

function denseRenderConfig(remotePlayerCount: number, enemyCount: number): GameSimulationConfig {
  return {
    matchId: 'dense-render-test',
    players: [
      ...simulationPlayerIds.map((id, index) => ({
        id,
        seat: id,
        position: {
          x: (index % 8) * 0.9 - 3.2,
          y: Math.floor(index / 8) * 1.1 - 0.8,
        },
      })),
      ...Array.from({ length: remotePlayerCount }, (_value, index) => ({
        id: `online-${index + 1}`,
        seat: `online-${index + 1}`,
        position: {
          x: (index % 20) * 0.82 - 8,
          y: Math.floor(index / 20) * 0.72 + 2.4,
        },
      })),
    ],
    enemies: Array.from({ length: enemyCount }, (_value, index) => ({
      id: `dense-zombie-${index + 1}`,
      kind: 'zombie',
      position: {
        x: (index % 80) * 0.46 - 18.2,
        y: Math.floor(index / 80) * 0.42 - 8.2,
      },
      targetPlayerId: simulationPlayerIds[index % simulationPlayerIds.length],
    })),
    arenaObjects: [
      {
        id: 'dense-wall-north',
        kind: 'wall',
        position: { x: 0, y: -10 },
        size: { x: 42, y: 1 },
        solid: true,
      },
      {
        id: 'dense-crate-1',
        kind: 'crate',
        position: { x: 4, y: 2 },
        size: { x: 1, y: 1 },
        solid: true,
      },
      {
        id: 'dense-barrel-1',
        kind: 'barrel',
        position: { x: -4, y: 2 },
        size: { x: 1, y: 1 },
        solid: true,
      },
    ],
    projectiles: Array.from({ length: 48 }, (_value, index) => ({
      id: `dense-round-${index + 1}`,
      kind: 'pistol-round',
      ownerPlayerId: simulationPlayerIds[index % simulationPlayerIds.length],
      position: { x: (index % 12) - 6, y: Math.floor(index / 12) - 1 },
      velocity: { x: 1, y: 0 },
      damage: 10,
      knockbackImpulse: 0,
      blastRadius: null,
      lifetimeTicks: 30,
    })),
    pickups: [
      {
        id: 'dense-health-1',
        kind: 'health',
        position: { x: 6, y: 1 },
        amount: 25,
      },
      {
        id: 'dense-ammo-1',
        kind: 'ammo',
        position: { x: -6, y: 1 },
        amount: 12,
      },
    ],
  }
}

function densePlayerLabels(remotePlayerCount: number): Record<string, string> {
  return Object.fromEntries(Array.from({ length: remotePlayerCount }, (_value, index) => [
    `online-${index + 1}`,
    `Remote ${index + 1}`,
  ]))
}
