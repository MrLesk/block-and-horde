import { describe, expect, it } from 'vitest'
import { Box3, Mesh, OrthographicCamera, Vector3, type Object3D } from 'three'

import { GAME_ASSET_ALIASES } from '../app/game/assets/manifest'
import {
  buildGameRenderFrame,
  collectRenderEffectsFromEvents,
  collectRenderEffectsFromSnapshots,
  GameRenderFrameBuffer,
  normalizeGameRenderViewport,
  type GameRenderEntity,
} from '../app/game/rendering'
import {
  applyEntityPresentationState,
  createEntityGroup,
  resolveThreeCameraPlan,
  sceneObjectSignature,
  simulationAngleToThreeYaw,
} from '../app/game/rendering/three-renderer'
import { createLocalPlayableSimulationConfig, localCoopCameraTarget } from '../app/game/runtime'
import {
  createGameSimulation,
  SIMULATION_FIXED_DELTA_MS,
  type GameSimulationConfig,
  type SimulationEvent,
  type SimulationVector,
  type SimulationWeaponKind,
} from '../app/game/simulation'

const renderConfig = {
  matchId: 'render-test',
  players: [
    {
      id: 'player1',
      seat: 'player1',
      position: { x: 0, y: 0 },
      movementSpeed: 60,
    },
    {
      id: 'player2',
      seat: 'player2',
      position: { x: 2, y: 0 },
      aimDirection: { x: -1, y: 0 },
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
    {
      id: 'barrel-1',
      kind: 'barrel',
      position: { x: -2, y: -1 },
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

describe('game render frame mapping', () => {
  it('maps simulation snapshots to renderable asset-backed entities', async () => {
    const snapshot = (await createGameSimulation(renderConfig)).snapshot()
    const frame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'],
    })
    const aliasesById = new Map(frame.entities.map(entity => [entity.id, entity.assetAlias]))
    const scalesById = new Map(frame.entities.map(entity => [entity.id, entity.scale]))

    expect(aliasesById.get('arena-floor')).toBe(GAME_ASSET_ALIASES.arenaFloorTile)
    expect(aliasesById.get('player:player1')).toBe(GAME_ASSET_ALIASES.playerHost)
    expect(aliasesById.get('player:player2')).toBe(GAME_ASSET_ALIASES.playerGuest)
    expect(aliasesById.get('enemy:zombie-1')).toBe(GAME_ASSET_ALIASES.enemyZombie)
    expect(aliasesById.get('enemy:brute-1')).toBe(GAME_ASSET_ALIASES.enemyBrute)
    expect(aliasesById.get('enemy:runner-1')).toBe(GAME_ASSET_ALIASES.enemyZombie)
    expect(aliasesById.get('projectile:round-1')).toBe(GAME_ASSET_ALIASES.projectilePistolRound)
    expect(aliasesById.get('pickup:health-1')).toBe(GAME_ASSET_ALIASES.pickupHealth)
    expect(aliasesById.get('ui:health:player1')).toBe(GAME_ASSET_ALIASES.uiInteractMarker)
    expect(aliasesById.get('arena-object:wall-north')).toBe(GAME_ASSET_ALIASES.arenaWallBlock)
    expect(aliasesById.get('arena-object:crate-1')).toBe(GAME_ASSET_ALIASES.breakableCrate)
    expect(aliasesById.get('arena-object:barrel-1')).toBe(GAME_ASSET_ALIASES.breakableBarrel)
    expect(aliasesById.get('effect:projectile-trail:round-1')).toBeUndefined()
    expect(aliasesById.get('ui:weapon:player1')).toBe(GAME_ASSET_ALIASES.projectilePistolRound)
    expect(scalesById.get('player:player1')).toBeCloseTo(1.46)
    expect(scalesById.get('enemy:zombie-1')).toBeCloseTo(1.28)
    expect(scalesById.get('enemy:brute-1')).toBeCloseTo(1.5)
    expect(scalesById.get('enemy:runner-1')).toBeCloseTo(1.16)

    const runner = frame.entities.find(entity => entity.id === 'enemy:runner-1')

    expect(runner?.tint).toBeUndefined()
  })

  it('keeps player spawn markers out of the rendered arena', async () => {
    const snapshot = (await createGameSimulation({
      ...renderConfig,
      arenaObjects: [
        ...renderConfig.arenaObjects,
        {
          id: 'spawn-center',
          kind: 'spawn',
          position: { x: 0, y: 0 },
          size: { x: 3.2, y: 3 },
          solid: false,
        },
      ],
    })).snapshot()
    const frame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'],
    })

    expect(snapshot.arenaObjects.some(arenaObject => arenaObject.id === 'spawn-center')).toBe(true)
    expect(frame.entities.find(entity => entity.id === 'arena-object:spawn-center')).toBeUndefined()
  })

  it('builds standard zombies from lightweight procedural Three.js parts', async () => {
    const snapshot = (await createGameSimulation(renderConfig)).snapshot()
    const frame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'],
    })
    const zombie = frame.entities.find(entity => entity.id === 'enemy:zombie-1')

    expect(zombie).toBeDefined()

    if (!zombie) {
      throw new Error('Expected zombie render entity')
    }

    const group = createEntityGroup(zombie)
    const bounds = new Box3().setFromObject(group)
    const partNames = group.children.map(child => child.name).sort()
    const head = group.getObjectByName('zombie:head')!
    const headBounds = new Box3().setFromObject(head)
    const jawBounds = new Box3().setFromObject(group.getObjectByName('zombie:jaw')!)
    const torso = group.getObjectByName('zombie:torso')!
    const torsoBounds = new Box3().setFromObject(torso)
    const leftArm = group.getObjectByName('zombie:left-arm')!
    const armBounds = new Box3().setFromObject(leftArm)
    const rightArmBounds = new Box3().setFromObject(group.getObjectByName('zombie:right-arm')!)
    const leftLegBounds = new Box3().setFromObject(group.getObjectByName('zombie:left-leg')!)
    const rightLegBounds = new Box3().setFromObject(group.getObjectByName('zombie:right-leg')!)
    const leftFootBounds = new Box3().setFromObject(group.getObjectByName('zombie:left-foot')!)
    const rightFootBounds = new Box3().setFromObject(group.getObjectByName('zombie:right-foot')!)
    const torsoMeshBounds = torso.children
      .filter((child): child is Mesh => child instanceof Mesh)
      .map(mesh => new Box3().setFromObject(mesh))
    const headMeshBounds = head.children
      .filter((child): child is Mesh => child instanceof Mesh)
      .map(mesh => new Box3().setFromObject(mesh))
    const torsoCoreBounds = torsoMeshBounds[0]!
    const armMeshBounds = leftArm.children
      .filter((child): child is Mesh => child instanceof Mesh)
      .map(mesh => new Box3().setFromObject(mesh))
    const baseHeadBounds = headMeshBounds[0]!
    const headAccentBounds = headMeshBounds.slice(1)
    const forearmBounds = armMeshBounds[1]!
    const handBounds = armMeshBounds[2]!
    const clawBounds = armMeshBounds[3]!
    const materialColors = new Set(collectMeshColors(group))

    expect(countMeshes(group)).toBeLessThanOrEqual(48)
    expect(countMeshes(group)).toBeGreaterThanOrEqual(36)
    expect(partNames).toEqual([
      'zombie:head',
      'zombie:jaw',
      'zombie:left-arm',
      'zombie:left-foot',
      'zombie:left-leg',
      'zombie:right-arm',
      'zombie:right-foot',
      'zombie:right-leg',
      'zombie:torso',
    ])
    expect(headBounds.max.y - headBounds.min.y).toBeGreaterThan(0.55)
    expect(headBounds.max.z - headBounds.min.z).toBeGreaterThan(0.6)
    expect(torsoCoreBounds.max.x - torsoCoreBounds.min.x).toBeLessThan(headBounds.max.x - headBounds.min.x)
    expect(torsoCoreBounds.max.z - torsoCoreBounds.min.z).toBeLessThan(headBounds.max.z - headBounds.min.z)
    expect(torsoCoreBounds.max.z - torsoCoreBounds.min.z).toBeLessThan(0.5)
    expect(Math.abs(
      ((baseHeadBounds.min.x + baseHeadBounds.max.x) / 2)
      - ((torsoCoreBounds.min.x + torsoCoreBounds.max.x) / 2),
    )).toBeLessThan(0.001)
    expect(Math.abs(
      ((baseHeadBounds.min.z + baseHeadBounds.max.z) / 2)
      - ((torsoCoreBounds.min.z + torsoCoreBounds.max.z) / 2),
    )).toBeLessThan(0.001)
    expect(jawBounds.min.x).toBeLessThanOrEqual(baseHeadBounds.max.x + 0.001)
    expect(jawBounds.max.x).toBeGreaterThan(baseHeadBounds.max.x)
    expect(jawBounds.min.z).toBeGreaterThanOrEqual(baseHeadBounds.min.z - 0.001)
    expect(jawBounds.max.z).toBeLessThanOrEqual(baseHeadBounds.max.z + 0.001)
    expect(headAccentBounds.some(bounds => bounds.min.y > baseHeadBounds.max.y)).toBe(true)
    expect(headAccentBounds.some(bounds => bounds.max.x > baseHeadBounds.max.x)).toBe(true)
    expect(armBounds.max.x).toBeGreaterThan(headBounds.max.x)
    expect(overlapLength(torsoBounds.min.z, torsoBounds.max.z, armBounds.min.z, armBounds.max.z))
      .toBeGreaterThan(0.02)
    expect(overlapLength(torsoBounds.min.z, torsoBounds.max.z, rightArmBounds.min.z, rightArmBounds.max.z))
      .toBeGreaterThan(0.02)
    expect(handBounds.min.z).toBeGreaterThanOrEqual(forearmBounds.min.z - 0.001)
    expect(handBounds.max.z).toBeLessThanOrEqual(forearmBounds.max.z + 0.001)
    expect(clawBounds.min.z).toBeGreaterThanOrEqual(handBounds.min.z - 0.001)
    expect(clawBounds.max.z).toBeLessThanOrEqual(handBounds.max.z + 0.001)
    expect(handBounds.max.x).toBeGreaterThan(forearmBounds.max.x)
    expect(clawBounds.max.x).toBeGreaterThan(handBounds.max.x)
    for (const lowerBodyBounds of [leftLegBounds, rightLegBounds, leftFootBounds, rightFootBounds]) {
      expect(lowerBodyBounds.min.x).toBeGreaterThanOrEqual(torsoCoreBounds.min.x - 0.001)
      expect(lowerBodyBounds.max.x).toBeLessThanOrEqual(torsoCoreBounds.max.x + 0.001)
      expect(lowerBodyBounds.min.z).toBeGreaterThanOrEqual(torsoCoreBounds.min.z - 0.001)
      expect(lowerBodyBounds.max.z).toBeLessThanOrEqual(torsoCoreBounds.max.z + 0.001)
    }
    expect(overlapLength(leftLegBounds.min.x, leftLegBounds.max.x, leftFootBounds.min.x, leftFootBounds.max.x))
      .toBeGreaterThan(0.16)
    expect(overlapLength(rightLegBounds.min.x, rightLegBounds.max.x, rightFootBounds.min.x, rightFootBounds.max.x))
      .toBeGreaterThan(0.16)
    expect(overlapLength(leftLegBounds.min.z, leftLegBounds.max.z, leftFootBounds.min.z, leftFootBounds.max.z))
      .toBeGreaterThan(0.13)
    expect(overlapLength(rightLegBounds.min.z, rightLegBounds.max.z, rightFootBounds.min.z, rightFootBounds.max.z))
      .toBeGreaterThan(0.13)
    expect(leftFootBounds.max.y).toBeGreaterThan(leftLegBounds.min.y)
    expect(rightFootBounds.max.y).toBeGreaterThan(rightLegBounds.min.y)
    expect(leftFootBounds.min.y).toBeLessThanOrEqual(leftLegBounds.min.y)
    expect(rightFootBounds.min.y).toBeLessThanOrEqual(rightLegBounds.min.y)
    expect(materialColors.has(0xb7c49b)).toBe(true)
    expect(materialColors.has(0x2c3138)).toBe(true)
    expect(materialColors.has(0x5b332c)).toBe(true)
    expect(materialColors.has(0x27262c)).toBe(true)
    expect(materialColors.has(0xff675c)).toBe(true)
    expect(bounds.min.y).toBeGreaterThanOrEqual(-0.001)
    expect(bounds.max.y).toBeGreaterThan(1.63)
    expect(bounds.max.x - bounds.min.x).toBeGreaterThan(1.1)
    expect(bounds.max.z - bounds.min.z).toBeGreaterThan(0.85)
  })

  it('builds polished brute and runner zombie variants from aligned parts', async () => {
    const snapshot = (await createGameSimulation(renderConfig)).snapshot()
    const frame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'],
    })
    const brute = frame.entities.find(entity => entity.id === 'enemy:brute-1')
    const runner = frame.entities.find(entity => entity.id === 'enemy:runner-1')

    if (!brute || !runner) {
      throw new Error('Expected brute and runner render entities')
    }

    const bruteGroup = createEntityGroup(brute)
    const runnerGroup = createEntityGroup(runner)
    const bruteBounds = new Box3().setFromObject(bruteGroup)
    const runnerBounds = new Box3().setFromObject(runnerGroup)
    const bruteColors = new Set(collectMeshColors(bruteGroup))
    const runnerColors = new Set(collectMeshColors(runnerGroup))

    expectVariantZombieAlignment(bruteGroup, 'brute', 38)
    expectVariantZombieAlignment(runnerGroup, 'runner', 37)
    expect(bruteColors.has(0x5c7b61)).toBe(true)
    expect(runnerColors.has(0xff9b35)).toBe(true)
    expect(bruteColors.has(0xff675c)).toBe(true)
    expect(runnerColors.has(0xff675c)).toBe(true)
    expect(bruteBounds.max.y).toBeGreaterThan(runnerBounds.max.y)
    expect(bruteBounds.max.x - bruteBounds.min.x).toBeGreaterThan(runnerBounds.max.x - runnerBounds.min.x)
    expect(bruteBounds.max.z - bruteBounds.min.z).toBeGreaterThan(runnerBounds.max.z - runnerBounds.min.z)
    expect(runnerBounds.max.x - runnerBounds.min.x).toBeGreaterThan(0.9)
    expect(runnerBounds.max.z - runnerBounds.min.z).toBeGreaterThan(0.65)
  })

  it('builds cohesive procedural players, enemy variants, props, and pickups', async () => {
    const snapshot = (await createGameSimulation(renderConfig)).snapshot()
    const frame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'],
    })
    const entityById = new Map(frame.entities.map(entity => [entity.id, entity]))
    const player = entityById.get('player:player1')
    const brute = entityById.get('enemy:brute-1')
    const runner = entityById.get('enemy:runner-1')
    const wall = entityById.get('arena-object:wall-north')
    const crate = entityById.get('arena-object:crate-1')
    const barrel = entityById.get('arena-object:barrel-1')
    const health = entityById.get('pickup:health-1')

    if (!player || !brute || !runner || !wall || !crate || !barrel || !health) {
      throw new Error('Expected representative render entities')
    }

    const playerGroup = createEntityGroup(player)
    const playerColors = new Set(collectMeshColors(playerGroup))
    const playerBounds = new Box3().setFromObject(playerGroup)
    const playerMeshes = playerGroup.children.filter((child): child is Mesh => child instanceof Mesh)
    const playerBodyBounds = new Box3().setFromObject(playerMeshes[0]!)
    const playerHeadBounds = new Box3().setFromObject(playerMeshes[3]!)
    const playerHelmetBounds = new Box3().setFromObject(playerMeshes[4]!)
    const playerVisorBounds = new Box3().setFromObject(playerMeshes[5]!)
    const playerWeaponArmBounds = new Box3().setFromObject(playerMeshes[7]!)
    const playerWeaponHandBounds = new Box3().setFromObject(playerMeshes[8]!)
    const playerGunBounds = namedBounds(playerGroup, 'player:weapon:pistol-slide')
    const bruteGroup = createEntityGroup(brute)
    const runnerGroup = createEntityGroup(runner)
    const wallGroup = createEntityGroup(wall)
    const crateGroup = createEntityGroup(crate)
    const barrelGroup = createEntityGroup(barrel)
    const bruteBounds = new Box3().setFromObject(bruteGroup)
    const runnerBounds = new Box3().setFromObject(runnerGroup)
    const crateColors = new Set(collectMeshColors(crateGroup))
    const barrelColors = new Set(collectMeshColors(barrelGroup))
    const healthGroup = createEntityGroup(health)
    const ammoGroup = createEntityGroup({ ...health, id: 'pickup:ammo-test', assetAlias: GAME_ASSET_ALIASES.pickupAmmo } satisfies GameRenderEntity)
    const shotgunGroup = createEntityGroup({ ...health, id: 'pickup:shotgun-test', assetAlias: GAME_ASSET_ALIASES.pickupShotgun } satisfies GameRenderEntity)
    const grenadesGroup = createEntityGroup({ ...health, id: 'pickup:grenades-test', assetAlias: GAME_ASSET_ALIASES.pickupGrenades } satisfies GameRenderEntity)
    const ammoColors = new Set(collectMeshColors(ammoGroup))
    const shotgunColors = new Set(collectMeshColors(shotgunGroup))
    const grenadeColors = new Set(collectMeshColors(grenadesGroup))
    const ammoRoundNames = ['pickup:ammo-round-0', 'pickup:ammo-round-1', 'pickup:ammo-round-2']
    const shotgunTopBarrelBounds = namedBounds(shotgunGroup, 'pickup:shotgun-barrel-top')
    const shotgunBottomBarrelBounds = namedBounds(shotgunGroup, 'pickup:shotgun-barrel-bottom')
    const shotgunStockBounds = namedBounds(shotgunGroup, 'pickup:shotgun-stock')
    const shotgunReceiverBounds = namedBounds(shotgunGroup, 'pickup:shotgun-receiver')
    const leftGrenadeBodyBounds = namedBounds(grenadesGroup, 'pickup:grenade-left:body')
    const rightGrenadeBodyBounds = namedBounds(grenadesGroup, 'pickup:grenade-right:body')
    const pickupBounds = [healthGroup, ammoGroup, shotgunGroup, grenadesGroup]
      .map(group => new Box3().setFromObject(group))

    expect(countMeshes(playerGroup)).toBeGreaterThanOrEqual(12)
    expect(playerColors.has(0x34d8c0)).toBe(true)
    expect(playerColors.has(0x1a2024)).toBe(true)
    expect(playerBounds.max.y).toBeGreaterThan(1.15)
    expect(Math.abs(
      ((playerHeadBounds.min.x + playerHeadBounds.max.x) / 2)
      - ((playerBodyBounds.min.x + playerBodyBounds.max.x) / 2),
    )).toBeLessThan(0.001)
    expect(playerHeadBounds.min.x).toBeGreaterThanOrEqual(playerBodyBounds.min.x - 0.001)
    expect(playerHeadBounds.max.x).toBeLessThanOrEqual(playerBodyBounds.max.x + 0.001)
    expect(playerHelmetBounds.min.x).toBeGreaterThanOrEqual(playerBodyBounds.min.x - 0.001)
    expect(playerHelmetBounds.max.x).toBeLessThanOrEqual(playerBodyBounds.max.x + 0.001)
    expect(playerVisorBounds.max.x).toBeLessThanOrEqual(playerBodyBounds.max.x + 0.001)
    expect(playerWeaponArmBounds.min.z).toBeGreaterThan(playerBodyBounds.max.z)
    expect(playerWeaponHandBounds.min.z).toBeGreaterThan(playerBodyBounds.max.z)
    expect(playerGunBounds.min.z).toBeGreaterThan(playerBodyBounds.max.z)
    expect(playerGunBounds.max.x).toBeGreaterThan(playerBodyBounds.max.x)
    expect(overlapLength(playerWeaponHandBounds.min.x, playerWeaponHandBounds.max.x, playerGunBounds.min.x, playerGunBounds.max.x))
      .toBeGreaterThan(0.04)
    expect(overlapLength(playerWeaponHandBounds.min.z, playerWeaponHandBounds.max.z, playerGunBounds.min.z, playerGunBounds.max.z))
      .toBeGreaterThan(0.08)
    expect(countMeshes(bruteGroup)).toBeGreaterThanOrEqual(11)
    expect(countMeshes(runnerGroup)).toBeGreaterThanOrEqual(10)
    expect(bruteBounds.max.z - bruteBounds.min.z).toBeGreaterThan(runnerBounds.max.z - runnerBounds.min.z)
    expect(bruteBounds.max.y).toBeGreaterThan(runnerBounds.max.y)
    expect(countMeshes(wallGroup)).toBeGreaterThanOrEqual(5)
    expect(countMeshes(crateGroup)).toBeGreaterThanOrEqual(8)
    expect(countMeshes(barrelGroup)).toBeGreaterThanOrEqual(5)
    expect(crateColors.has(0xf4c95d)).toBe(true)
    expect(barrelColors.has(0xf4c95d)).toBe(true)
    expect(countMeshes(healthGroup)).toBeGreaterThanOrEqual(4)
    expect(countMeshes(ammoGroup)).toBeGreaterThanOrEqual(10)
    expect(countMeshes(shotgunGroup)).toBeGreaterThanOrEqual(8)
    expect(countMeshes(grenadesGroup)).toBeGreaterThanOrEqual(10)
    expect(ammoGroup.getObjectByName('pickup:ammo-case')).toBeDefined()
    expect(ammoGroup.getObjectByName('pickup:ammo-left-latch')).toBeDefined()
    expect(ammoRoundNames.every(name => ammoGroup.getObjectByName(name))).toBe(true)
    expect(ammoGroup.getObjectByName('pickup:ammo-label-stripe')).toBeDefined()
    expect(ammoColors.has(0xf0ce77)).toBe(true)
    expect(ammoColors.has(0x1a2024)).toBe(true)
    expect(shotgunTopBarrelBounds.max.x - shotgunTopBarrelBounds.min.x).toBeGreaterThan(0.55)
    expect(shotgunBottomBarrelBounds.max.x - shotgunBottomBarrelBounds.min.x).toBeGreaterThan(0.55)
    expect(shotgunStockBounds.max.x).toBeLessThan(shotgunReceiverBounds.min.x + 0.05)
    expect(shotgunColors.has(0xd19350)).toBe(true)
    expect(shotgunGroup.getObjectByName('pickup:shotgun-muzzle')).toBeDefined()
    expect(grenadesGroup.getObjectByName('pickup:grenade-left:band')).toBeDefined()
    expect(grenadesGroup.getObjectByName('pickup:grenade-left:pin')).toBeDefined()
    expect(grenadesGroup.getObjectByName('pickup:grenade-right:lever')).toBeDefined()
    expect((leftGrenadeBodyBounds.min.z + leftGrenadeBodyBounds.max.z) / 2)
      .toBeLessThan((rightGrenadeBodyBounds.min.z + rightGrenadeBodyBounds.max.z) / 2)
    expect(grenadeColors.has(0xdbe7e8)).toBe(true)
    for (const bounds of pickupBounds) {
      expect(bounds.max.y).toBeGreaterThan(0.65)
      expect(bounds.max.x - bounds.min.x).toBeGreaterThan(0.65)
      expect(bounds.max.z - bounds.min.z).toBeGreaterThan(0.65)
    }
  })

  it('renders selected weapons as readable player-held props', async () => {
    const snapshot = (await createGameSimulation(renderConfig)).snapshot()
    const playerIndex = snapshot.players.findIndex(player => player.id === 'player1')
    const playerModel = (weaponKind: SimulationWeaponKind) => {
      snapshot.players[playerIndex] = {
        ...snapshot.players[playerIndex]!,
        currentWeapon: weaponKind,
      }

      const frame = buildGameRenderFrame(snapshot, {
        viewport: { width: 1280, height: 720 },
        localPlayerIds: ['player1'],
      })
      const player = frame.entities.find(entity => entity.id === 'player:player1')

      if (!player) {
        throw new Error('Expected player render entity')
      }

      expect(player.weaponKind).toBe(weaponKind)

      return {
        player,
        group: createEntityGroup(player),
      }
    }

    const pistol = playerModel('pistol')
    const shotgun = playerModel('shotgun')
    const grenade = playerModel('grenade')
    const pistolSlideBounds = namedBounds(pistol.group, 'player:weapon:pistol-slide')
    const pistolGripBounds = namedBounds(pistol.group, 'player:weapon:pistol-grip')
    const shotgunBarrelBounds = namedBounds(shotgun.group, 'player:weapon:shotgun-barrel')
    const shotgunPumpBounds = namedBounds(shotgun.group, 'player:weapon:shotgun-pump')
    const heldGrenadeBounds = namedBounds(grenade.group, 'player:weapon:held-grenade')
    const grenadeHandBounds = namedBounds(grenade.group, 'player:weapon-hand')
    const grenadePinBounds = namedBounds(grenade.group, 'player:weapon:grenade-pin')
    const grenadeLeverBounds = namedBounds(grenade.group, 'player:weapon:grenade-lever')
    const grenadeHighlightBounds = namedBounds(grenade.group, 'player:weapon:grenade-highlight')
    const grenadeBandBounds = namedBounds(grenade.group, 'player:weapon:grenade-band')

    expect(sceneObjectSignature(pistol.player)).toBe('player:player:player1:pistol')
    expect(sceneObjectSignature(shotgun.player)).toBe('player:player:player1:shotgun')
    expect(sceneObjectSignature(grenade.player)).toBe('player:player:player1:grenade')
    expect(pistolSlideBounds.max.x - pistolSlideBounds.min.x).toBeGreaterThan(0.42)
    expect(pistolGripBounds.max.y - pistolGripBounds.min.y).toBeGreaterThan(0.2)
    expect(shotgunBarrelBounds.max.x - shotgunBarrelBounds.min.x)
      .toBeGreaterThan((pistolSlideBounds.max.x - pistolSlideBounds.min.x) - 0.04)
    expect(shotgunBarrelBounds.max.x - shotgunBarrelBounds.min.x).toBeLessThan(0.62)
    expect(shotgunBarrelBounds.max.x).toBeGreaterThan(pistolSlideBounds.max.x + 0.25)
    expect(shotgunPumpBounds.min.x).toBeGreaterThan(pistolGripBounds.max.x)
    expect(heldGrenadeBounds.max.x - heldGrenadeBounds.min.x).toBeGreaterThan(0.4)
    expect(grenadePinBounds.min.y).toBeGreaterThan(heldGrenadeBounds.max.y - 0.08)
    expect(grenadeLeverBounds.min.x).toBeGreaterThan(heldGrenadeBounds.getCenter(new Vector3()).x)
    expect(grenadeHighlightBounds.max.z - grenadeHighlightBounds.min.z).toBeGreaterThan(0.3)
    expect(grenadeBandBounds.max.x - grenadeBandBounds.min.x).toBeGreaterThan(heldGrenadeBounds.max.x - heldGrenadeBounds.min.x)
    expect(overlapLength(grenadeHandBounds.min.x, grenadeHandBounds.max.x, heldGrenadeBounds.min.x, heldGrenadeBounds.max.x))
      .toBeGreaterThan(0.02)
    expect(grenade.group.getObjectByName('player:weapon:pistol-slide')).toBeUndefined()
    expect(grenade.group.getObjectByName('player:weapon:shotgun-barrel')).toBeUndefined()
  })

  it('selects visual-only idle, walk, and attack animation states for standard zombies', async () => {
    const idleSnapshot = (await createGameSimulation(renderConfig)).snapshot()
    const walkSnapshot = structuredClone(idleSnapshot)
    const attackSnapshot = structuredClone(idleSnapshot)
    const zombieIndex = idleSnapshot.enemies.findIndex(enemy => enemy.id === 'zombie-1')

    walkSnapshot.enemies[zombieIndex] = {
      ...walkSnapshot.enemies[zombieIndex]!,
      status: 'active',
      velocity: { x: 1, y: 0 },
      targetPlayerId: null,
      attackCooldownTicksRemaining: 0,
    }
    attackSnapshot.enemies[zombieIndex] = {
      ...attackSnapshot.enemies[zombieIndex]!,
      status: 'active',
      velocity: { x: 0, y: 0 },
      targetPlayerId: 'player1',
      attackCooldownTicksRemaining: attackSnapshot.enemies[zombieIndex]!.attackCooldownTicks - 4,
    }

    const frameOptions = {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'] as const,
      nowMs: 1000,
    }
    const idle = buildGameRenderFrame(idleSnapshot, frameOptions)
      .entities.find(entity => entity.id === 'enemy:zombie-1')
    const walk = buildGameRenderFrame(walkSnapshot, frameOptions)
      .entities.find(entity => entity.id === 'enemy:zombie-1')
    const attack = buildGameRenderFrame(attackSnapshot, frameOptions)
      .entities.find(entity => entity.id === 'enemy:zombie-1')
    const brute = buildGameRenderFrame(idleSnapshot, frameOptions)
      .entities.find(entity => entity.id === 'enemy:brute-1')
    const runner = buildGameRenderFrame(idleSnapshot, frameOptions)
      .entities.find(entity => entity.id === 'enemy:runner-1')

    expect(idle).toEqual(expect.objectContaining({
      animationState: 'idle',
      presentationVariant: 'zombie',
    }))
    expect(walk).toEqual(expect.objectContaining({
      animationState: 'walk',
      presentationVariant: 'zombie',
    }))
    expect(attack).toEqual(expect.objectContaining({
      animationState: 'attack',
      animationPhase: 0.25,
      presentationVariant: 'zombie',
    }))
    expect(brute?.animationState).toBeUndefined()
    expect(brute?.presentationVariant).toBe('brute')
    expect(runner?.animationState).toBeUndefined()
    expect(runner?.presentationVariant).toBe('runner')
  })

  it('poses procedural zombie parts for idle, walk, and attack animation frames', async () => {
    const snapshot = (await createGameSimulation(renderConfig)).snapshot()
    const frame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'],
    })
    const zombie = frame.entities.find(entity => entity.id === 'enemy:zombie-1')

    expect(zombie).toBeDefined()

    if (!zombie) {
      throw new Error('Expected zombie render entity')
    }

    const group = createEntityGroup(zombie)
    const leftArm = group.getObjectByName('zombie:left-arm')
    const rightArm = group.getObjectByName('zombie:right-arm')
    const leftFoot = group.getObjectByName('zombie:left-foot')
    const jaw = group.getObjectByName('zombie:jaw')

    applyEntityPresentationState(group, {
      ...zombie,
      animationState: 'walk',
      animationPhase: 0.25,
    })

    expect(leftArm?.rotation.z).not.toBe(rightArm?.rotation.z)
    expect(leftFoot?.position.y).toBeGreaterThan(0.07)

    applyEntityPresentationState(group, {
      ...zombie,
      animationState: 'attack',
      animationPhase: 0.5,
    })

    expect(leftArm?.position.x).toBeGreaterThan(0.2)
    expect(jaw?.scale.y).toBeGreaterThan(1.4)
  })

  it('uses foot anchors, ground shadows, fake height, and y-depth for oblique presentation', async () => {
    const snapshot = (await createGameSimulation(renderConfig)).snapshot()
    const playerIndex = snapshot.players.findIndex(player => player.id === 'player1')
    const crateIndex = snapshot.arenaObjects.findIndex(arenaObject => arenaObject.id === 'crate-1')

    snapshot.players[playerIndex] = {
      ...snapshot.players[playerIndex]!,
      position: { x: 0, y: -2 },
    }
    snapshot.arenaObjects[crateIndex] = {
      ...snapshot.arenaObjects[crateIndex]!,
      position: { x: 0, y: 2 },
    }
    snapshot.projectiles.push({
      id: 'grenade-shadow-test',
      kind: 'grenade',
      ownerPlayerId: 'player1',
      position: { x: 2, y: -1 },
      velocity: { x: 1, y: 0 },
      damage: 80,
      knockbackImpulse: 120,
      blastRadius: 3,
      ageTicks: 0,
      lifetimeTicks: 90,
    })

    const frame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'],
    })
    const entityById = new Map(frame.entities.map(entity => [entity.id, entity]))
    const player = entityById.get('player:player1')
    const playerShadow = entityById.get('shadow:player:player1')
    const crate = entityById.get('arena-object:crate-1')
    const crateShadow = entityById.get('shadow:arena-object:crate-1')
    const pickup = entityById.get('pickup:health-1')
    const projectile = entityById.get('projectile:round-1')
    const projectileShadow = entityById.get('shadow:projectile:round-1')
    const grenadeShadow = entityById.get('shadow:projectile:grenade-shadow-test')
    const projectileTrail = entityById.get('effect:projectile-trail:round-1')

    expect(player).toEqual(expect.objectContaining({
      anchor: { x: 0.5, y: 0.84 },
    }))
    expect(crate).toEqual(expect.objectContaining({
      anchor: { x: 0.5, y: 0.76 },
    }))
    expect(pickup).toEqual(expect.objectContaining({
      anchor: { x: 0.5, y: 0.74 },
    }))
    expect(pickup?.scale).toBeGreaterThan(1)
    expect(projectile?.heightOffset).toBeGreaterThan(0.4)
    expect(projectileTrail).toBeUndefined()
    expect(playerShadow).toEqual(expect.objectContaining({
      assetAlias: GAME_ASSET_ALIASES.effectGroundShadow,
    }))
    expect(crateShadow).toEqual(expect.objectContaining({
      assetAlias: GAME_ASSET_ALIASES.effectGroundShadow,
    }))
    expect(projectileShadow).toBeUndefined()
    expect(grenadeShadow).toEqual(expect.objectContaining({
      assetAlias: GAME_ASSET_ALIASES.effectGroundShadow,
    }))
    expect(playerShadow?.zIndex).toBeLessThan(player?.zIndex ?? 0)
    expect(frame.entities.findIndex(entity => entity.id === 'arena-object:crate-1'))
      .toBeGreaterThan(frame.entities.findIndex(entity => entity.id === 'player:player1'))
  })

  it('maps gameplay debris as readable simulation-owned arena objects without mutating snapshots', async () => {
    const snapshot = (await createGameSimulation(renderConfig)).snapshot()

    snapshot.arenaObjects.push({
      id: 'crate-1-debris-99',
      kind: 'debris',
      status: 'intact',
      position: { x: 1.4, y: 2.2 },
      size: { x: 0.28, y: 0.18 },
      velocity: { x: 3, y: 1 },
      knockbackVelocity: { x: 0, y: 0 },
      solid: true,
      bodyMode: 'dynamic',
      gameplayRelevant: true,
      damage: 15,
      health: 20,
      maxHealth: 20,
    })

    const serializedSnapshot = JSON.stringify(snapshot)
    const frame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'],
    })
    const debris = frame.entities.find(entity => entity.id === 'arena-object:crate-1-debris-99')

    expect(debris).toEqual(expect.objectContaining({
      assetAlias: GAME_ASSET_ALIASES.breakableDebris,
      alpha: 0.92,
      tint: 0xd9c097,
    }))
    expect(debris?.rotation).not.toBe(0)
    expect(JSON.stringify(snapshot)).toBe(serializedSnapshot)
  })

  it('derives camera framing from viewport size without mutating snapshots', async () => {
    const snapshot = (await createGameSimulation(renderConfig)).snapshot()
    const serializedSnapshot = JSON.stringify(snapshot)
    const desktopFrame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player2'],
    })
    const mobileFrame = buildGameRenderFrame(snapshot, {
      viewport: { width: 390, height: 620 },
      localPlayerIds: ['player2'],
    })
    const targetFrame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      cameraTarget: { x: 3, y: -2 },
    })

    expect(desktopFrame.camera.position).toEqual({ x: 2, y: 0 })
    expect(mobileFrame.camera.position).toEqual({ x: 2, y: 0 })
    expect(mobileFrame.camera.scale).toBeLessThan(desktopFrame.camera.scale)
    expect(mobileFrame.camera.viewport).toEqual({ width: 390, height: 620 })
    expect(targetFrame.camera.position).toEqual({ x: 3, y: -2 })
    expect(JSON.stringify(snapshot)).toBe(serializedSnapshot)
  })

  it('frames the enlarged local arena on desktop and mobile viewports', async () => {
    const snapshot = (await createGameSimulation(createLocalPlayableSimulationConfig())).snapshot()
    const desktopFrame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'],
    })
    const mobileFrame = buildGameRenderFrame(snapshot, {
      viewport: { width: 390, height: 620 },
      localPlayerIds: ['player1'],
    })
    const floor = desktopFrame.entities.find(entity => entity.id === 'arena-floor')

    expect(floor?.size).toEqual({ x: 40.2, y: 40.2 })
    expect(desktopFrame.camera.scale).toBeLessThan(0.7)
    expect(mobileFrame.camera.scale).toBeLessThan(desktopFrame.camera.scale)
    expect(mobileFrame.camera.viewport).toEqual({ width: 390, height: 620 })
  })

  it('zooms the local co-op camera from active player spread', async () => {
    const closeSnapshot = (await createGameSimulation(createLocalPlayableSimulationConfig())).snapshot()
    const closeFrame = buildGameRenderFrame(closeSnapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1', 'player2'],
      cameraTarget: localCoopCameraTarget(closeSnapshot),
      cameraSubjects: closeSnapshot.players.map(player => player.position),
    })
    const farSnapshot = structuredClone(closeSnapshot)

    farSnapshot.players = farSnapshot.players.map(player => ({
      ...player,
      position: player.id === 'player1' ? { x: -10, y: 0 } : { x: 10, y: 0 },
    }))

    const farFrame = buildGameRenderFrame(farSnapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1', 'player2'],
      cameraTarget: localCoopCameraTarget(farSnapshot),
      cameraSubjects: farSnapshot.players.map(player => player.position),
    })
    const soloSnapshot = (await createGameSimulation(createLocalPlayableSimulationConfig(['player1']))).snapshot()
    const soloFrame = buildGameRenderFrame(soloSnapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'],
      cameraTarget: localCoopCameraTarget(soloSnapshot),
      cameraSubjects: soloSnapshot.players.map(player => player.position),
    })

    expect(closeFrame.camera.scale).toBeCloseTo(0.82)
    expect(soloFrame.camera.scale).toBeCloseTo(0.82)
    expect(farFrame.camera.scale).toBeLessThan(closeFrame.camera.scale)
    expect(farFrame.camera.scale).toBeGreaterThan(0.5)
    expect(farFrame.camera.position).toEqual({ x: 0, y: 0 })
  })

  it('normalizes invalid render viewport sizes before camera and resize use', async () => {
    const snapshot = (await createGameSimulation(renderConfig)).snapshot()
    const frame = buildGameRenderFrame(snapshot, {
      viewport: { width: 0, height: 480.6 },
      localPlayerIds: ['player1'],
    })

    expect(normalizeGameRenderViewport({ width: -20, height: 320.4 })).toEqual({ width: 1, height: 320 })
    expect(frame.camera.viewport).toEqual({ width: 1, height: 481 })
  })

  it('rotates player art toward authoritative aim direction', async () => {
    const snapshot = (await createGameSimulation(renderConfig)).snapshot()
    const playerIndex = snapshot.players.findIndex(player => player.id === 'player1')

    snapshot.players[playerIndex] = {
      ...snapshot.players[playerIndex]!,
      aimDirection: { x: 0, y: -1 },
    }

    const frame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'],
    })
    const player = frame.entities.find(entity => entity.id === 'player:player1')

    expect(player?.rotation).toBeCloseTo(-Math.PI / 2)
  })

  it('maps simulation facing to Three.js vertical-axis yaw', () => {
    expect(simulationAngleToThreeYaw(0)).toBeCloseTo(0)
    expect(simulationAngleToThreeYaw(Math.PI / 2)).toBeCloseTo(-Math.PI / 2)
    expect(simulationAngleToThreeYaw(-Math.PI / 2)).toBeCloseTo(Math.PI / 2)
  })

  it('maps player health to an in-world bar above the active character', async () => {
    const snapshot = (await createGameSimulation(renderConfig)).snapshot()
    const playerIndex = snapshot.players.findIndex(player => player.id === 'player1')

    snapshot.players[playerIndex] = {
      ...snapshot.players[playerIndex]!,
      health: 42,
      maxHealth: 100,
    }

    const frame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'],
    })
    const player = frame.entities.find(entity => entity.id === 'player:player1')
    const health = frame.entities.find(entity => entity.id === 'ui:health:player1')

    expect(health).toEqual(expect.objectContaining({
      kind: 'ui-marker',
      assetAlias: GAME_ASSET_ALIASES.uiInteractMarker,
      position: player?.position,
      progress: 0.42,
    }))
    expect(health?.heightOffset).toBeGreaterThan(1.6)
    expect(health && sceneObjectSignature(health)).toBe('ui-marker:health-bar')
    expect(health?.zIndex).toBeGreaterThan(player?.zIndex ?? 0)
  })

  it('derives Three.js scene object signatures from render entities', async () => {
    const snapshot = (await createGameSimulation(renderConfig)).snapshot()
    const frame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'],
    })
    const player = frame.entities.find(entity => entity.id === 'player:player1')
    const enemy = frame.entities.find(entity => entity.id === 'enemy:brute-1')
    const runner = frame.entities.find(entity => entity.id === 'enemy:runner-1')
    const crate = frame.entities.find(entity => entity.id === 'arena-object:crate-1')
    const projectile = frame.entities.find(entity => entity.id === 'projectile:round-1')

    expect(player && sceneObjectSignature(player)).toBe('player:player:player1:pistol')
    expect(enemy && sceneObjectSignature(enemy)).toBe('enemy:brute')
    expect(runner && sceneObjectSignature(runner)).toBe('enemy:runner')
    expect(crate && sceneObjectSignature(crate)).toBe(`arena-object:${GAME_ASSET_ALIASES.breakableCrate}`)
    expect(projectile && sceneObjectSignature(projectile)).toBe(`projectile:${GAME_ASSET_ALIASES.projectilePistolRound}`)
  })

  it('derives a Three.js orthographic camera plan from render camera output', async () => {
    const snapshot = (await createGameSimulation(renderConfig)).snapshot()
    const frame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'],
    })
    const plan = resolveThreeCameraPlan(frame.camera)

    expect(plan.left).toBeLessThan(0)
    expect(plan.right).toBeGreaterThan(0)
    expect(plan.top).toBeGreaterThan(0)
    expect(plan.bottom).toBeLessThan(0)
    expect(plan.target.x).toBe(frame.camera.position.x)
    expect(plan.target.z).toBe(frame.camera.position.y)
    expect(plan.position.x).toBe(plan.target.x)
    expect(plan.position.y).toBeGreaterThan(plan.target.y)
    expect(plan.position.z).toBeGreaterThan(plan.target.z)
  })

  it('maps downed-player revive progress from authoritative snapshots', async () => {
    const snapshot = (await createGameSimulation(renderConfig)).snapshot()
    const playerIndex = snapshot.players.findIndex(player => player.id === 'player2')

    snapshot.players[playerIndex] = {
      ...snapshot.players[playerIndex]!,
      status: 'down',
      health: 0,
      revive: {
        reviverPlayerId: 'player1',
        progressTicks: 90,
        requiredTicks: 180,
        radius: 1.25,
        combatBlockRadius: 2.25,
        blockedByEnemyId: null,
      },
    }

    const frame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'],
    })
    const downedMarker = frame.entities.find(entity => entity.id === 'ui:downed:player2')
    const reviveMarker = frame.entities.find(entity => entity.id === 'ui:revive:player2')

    expect(downedMarker).toEqual(expect.objectContaining({
      assetAlias: GAME_ASSET_ALIASES.uiDownedMarker,
    }))
    expect(reviveMarker).toEqual(expect.objectContaining({
      assetAlias: GAME_ASSET_ALIASES.uiWaveMarker,
      tint: 0xf4c95d,
    }))
    expect(reviveMarker?.scale).toBeCloseTo(1.43)
  })

  it('maps blocked revives to danger-colored revive markers', async () => {
    const snapshot = (await createGameSimulation(renderConfig)).snapshot()
    const playerIndex = snapshot.players.findIndex(player => player.id === 'player2')

    snapshot.players[playerIndex] = {
      ...snapshot.players[playerIndex]!,
      status: 'down',
      health: 0,
      revive: {
        reviverPlayerId: null,
        progressTicks: 0,
        requiredTicks: 180,
        radius: 1.25,
        combatBlockRadius: 2.25,
        blockedByEnemyId: 'zombie-1',
      },
    }

    const frame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'],
    })
    const reviveMarker = frame.entities.find(entity => entity.id === 'ui:revive:player2')

    expect(reviveMarker).toEqual(expect.objectContaining({
      tint: 0xff7a68,
      alpha: 0.24,
    }))
  })

  it('rotates enemy art toward its active target while pushback moves it away', async () => {
    const snapshot = (await createGameSimulation(renderConfig)).snapshot()
    const playerIndex = snapshot.players.findIndex(player => player.id === 'player1')
    const zombieIndex = snapshot.enemies.findIndex(enemy => enemy.id === 'zombie-1')

    snapshot.players[playerIndex] = {
      ...snapshot.players[playerIndex]!,
      position: { x: 0, y: 0 },
    }
    snapshot.enemies[zombieIndex] = {
      ...snapshot.enemies[zombieIndex]!,
      status: 'active',
      position: { x: 4, y: 0 },
      velocity: { x: 1, y: 0 },
      knockbackVelocity: { x: 1, y: 0 },
      targetPlayerId: 'player1',
    }

    const frame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'],
    })
    const enemy = frame.entities.find(entity => entity.id === 'enemy:zombie-1')

    expect(enemy?.rotation).toBeCloseTo(Math.PI)
  })

  it('maps spawning enemies to warning and emergence presentation', async () => {
    const snapshot = (await createGameSimulation(renderConfig)).snapshot()
    const zombieIndex = snapshot.enemies.findIndex(enemy => enemy.id === 'zombie-1')

    snapshot.tick = 25
    snapshot.enemies[zombieIndex] = {
      ...snapshot.enemies[zombieIndex]!,
      status: 'spawning',
      spawnStartedTick: 10,
      spawnActivationTick: 40,
    }

    const warningFrame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'],
      nowMs: 500,
    })
    const warning = warningFrame.entities.find(entity => entity.id === 'effect:spawn-warning:zombie-1')
    const spawningEnemy = warningFrame.entities.find(entity => entity.id === 'enemy:zombie-1')

    expect(warning).toEqual(expect.objectContaining({
      kind: 'effect',
      assetAlias: GAME_ASSET_ALIASES.uiWaveMarker,
      tint: 0xff6674,
    }))
    expect(spawningEnemy?.alpha).toBeLessThan(1)
    expect(spawningEnemy?.tint).toBe(0xff7a86)

    snapshot.tick = 45
    snapshot.enemies[zombieIndex] = {
      ...snapshot.enemies[zombieIndex]!,
      status: 'active',
    }

    const emergenceFrame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'],
      nowMs: 650,
    })
    const emergence = emergenceFrame.entities.find(entity => entity.id === 'effect:spawn-emergence:zombie-1')

    expect(emergence).toEqual(expect.objectContaining({
      kind: 'effect',
      assetAlias: GAME_ASSET_ALIASES.uiWaveMarker,
      tint: 0xffd982,
    }))
  })

  it('maps selected local weapons to overhead weapon and ammo indicators without aim crosshairs', async () => {
    const snapshot = (await createGameSimulation(renderConfig)).snapshot()
    const playerIndex = snapshot.players.findIndex(player => player.id === 'player1')
    const pistolFrame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'],
    })
    const pistolWeapon = pistolFrame.entities.find(entity => entity.id === 'ui:weapon:player1')
    const pistolAmmo = pistolFrame.entities.find(entity => entity.id === 'ui:ammo:player1')
    const pistolHealth = pistolFrame.entities.find(entity => entity.id === 'ui:health:player1')

    expect(pistolFrame.entities.some(entity => entity.id.startsWith('ui:aim'))).toBe(false)
    expect(pistolWeapon).toEqual(expect.objectContaining({
      kind: 'ui-marker',
      assetAlias: GAME_ASSET_ALIASES.projectilePistolRound,
      position: { x: 0.76, y: 0 },
    }))
    expect(pistolWeapon?.heightOffset).toBe(pistolHealth?.heightOffset)
    expect(pistolWeapon && sceneObjectSignature(pistolWeapon)).toBe('ui-marker:weapon-indicator')
    expect(pistolAmmo).toEqual(expect.objectContaining({
      kind: 'ui-marker',
      progress: 1,
      position: { x: -0.76, y: 0 },
    }))
    expect(pistolAmmo && sceneObjectSignature(pistolAmmo)).toBe('ui-marker:ammo-pips')

    snapshot.players[playerIndex] = {
      ...snapshot.players[playerIndex]!,
      currentWeapon: 'shotgun',
      weapons: {
        ...snapshot.players[playerIndex]!.weapons,
        shotgun: {
          available: true,
          ammo: 4,
          cooldownTicksRemaining: 0,
        },
      },
    }

    const shotgunFrame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'],
    })
    const shotgunWeapon = shotgunFrame.entities.find(entity => entity.id === 'ui:weapon:player1')
    const shotgunAmmo = shotgunFrame.entities.find(entity => entity.id === 'ui:ammo:player1')

    expect(shotgunFrame.entities.some(entity => entity.id.startsWith('ui:aim'))).toBe(false)
    expect(shotgunWeapon).toEqual(expect.objectContaining({
      assetAlias: GAME_ASSET_ALIASES.pickupShotgun,
    }))
    expect(shotgunAmmo?.progress).toBe(0.5)

    snapshot.players[playerIndex] = {
      ...snapshot.players[playerIndex]!,
      currentWeapon: 'grenade',
      weapons: {
        ...snapshot.players[playerIndex]!.weapons,
        grenade: {
          available: true,
          ammo: 2,
          cooldownTicksRemaining: 0,
        },
      },
    }

    const grenadeFrame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'],
    })
    const grenadeWeapon = grenadeFrame.entities.find(entity => entity.id === 'ui:weapon:player1')
    const grenadeAmmo = grenadeFrame.entities.find(entity => entity.id === 'ui:ammo:player1')

    expect(grenadeFrame.entities.some(entity => entity.id.startsWith('ui:aim'))).toBe(false)
    expect(grenadeWeapon).toEqual(expect.objectContaining({
      assetAlias: GAME_ASSET_ALIASES.projectileGrenade,
    }))
    expect(grenadeAmmo?.progress).toBeCloseTo(2 / 3)

    if (!grenadeWeapon) {
      throw new Error('Expected grenade weapon indicator render entity')
    }

    const grenadeIndicatorGroup = createEntityGroup(grenadeWeapon)

    expect(grenadeIndicatorGroup.getObjectByName('ui:weapon-indicator:grenade-band')).toBeDefined()
    expect(grenadeIndicatorGroup.getObjectByName('ui:weapon-indicator:grenade-highlight')).toBeDefined()
    expect(grenadeIndicatorGroup.getObjectByName('ui:weapon-indicator:grenade-pin')).toBeDefined()
    expect(grenadeIndicatorGroup.getObjectByName('ui:weapon-indicator:grenade-lever')).toBeDefined()
  })

  it('renders both same-device players with overhead weapon indicators and no crosshairs', async () => {
    const snapshot = (await createGameSimulation(renderConfig)).snapshot()
    const frame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1', 'player2'],
    })
    const weaponIds = frame.entities
      .filter(entity => entity.id.startsWith('ui:weapon:player'))
      .map(entity => entity.id)
      .sort()

    expect(weaponIds).toEqual(['ui:weapon:player1', 'ui:weapon:player2'])
    expect(frame.entities.some(entity => entity.id.startsWith('ui:aim'))).toBe(false)
  })

  it('maps in-flight grenade fuse and blast-radius cues from projectile state', async () => {
    const snapshot = (await createGameSimulation(renderConfig)).snapshot()

    snapshot.projectiles.push({
      id: 'grenade-1',
      kind: 'grenade',
      ownerPlayerId: 'player1',
      position: { x: 2, y: 1 },
      velocity: { x: 1, y: 0 },
      damage: 80,
      knockbackImpulse: 120,
      blastRadius: 3,
      ageTicks: 72,
      lifetimeTicks: 90,
    })
    snapshot.projectiles.push({
      id: 'grenade-low-hop',
      kind: 'grenade',
      ownerPlayerId: 'player1',
      position: { x: 1.4, y: 1 },
      velocity: { x: 1, y: 0 },
      damage: 80,
      knockbackImpulse: 120,
      blastRadius: 3,
      ageTicks: 0,
      lifetimeTicks: 90,
    })
    snapshot.projectiles.push({
      id: 'grenade-high-hop',
      kind: 'grenade',
      ownerPlayerId: 'player1',
      position: { x: 1.7, y: 1 },
      velocity: { x: 1, y: 0 },
      damage: 80,
      knockbackImpulse: 120,
      blastRadius: 3,
      ageTicks: 8,
      lifetimeTicks: 90,
    })

    const frame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'],
    })
    const blast = frame.entities.find(entity => entity.id === 'ui:grenade-blast:grenade-1')
    const fuse = frame.entities.find(entity => entity.id === 'effect:grenade-fuse:grenade-1')
    const lowHop = frame.entities.find(entity => entity.id === 'projectile:grenade-low-hop')
    const highHop = frame.entities.find(entity => entity.id === 'projectile:grenade-high-hop')

    expect(blast).toEqual(expect.objectContaining({
      scale: 6,
      tint: 0xff7a68,
    }))
    expect(fuse).toEqual(expect.objectContaining({
      assetAlias: GAME_ASSET_ALIASES.effectHitSpark,
      tint: 0xfff0a4,
    }))
    expect((highHop?.heightOffset ?? 0) - (lowHop?.heightOffset ?? 0)).toBeGreaterThan(0.25)

    if (!lowHop) {
      throw new Error('Expected low-hop grenade render entity')
    }

    const grenadeProjectileGroup = createEntityGroup(lowHop)
    const grenadeBodyBounds = namedBounds(grenadeProjectileGroup, 'projectile:grenade-body')
    const grenadeFuseBounds = namedBounds(grenadeProjectileGroup, 'projectile:grenade-fuse')

    expect(grenadeProjectileGroup.getObjectByName('projectile:grenade-highlight')).toBeDefined()
    expect(grenadeProjectileGroup.getObjectByName('projectile:grenade-band')).toBeDefined()
    expect(grenadeProjectileGroup.getObjectByName('projectile:grenade-pin')).toBeDefined()
    expect(grenadeProjectileGroup.getObjectByName('projectile:grenade-lever')).toBeDefined()
    expect(grenadeFuseBounds.min.x).toBeGreaterThan(grenadeBodyBounds.max.x - 0.04)
  })
})

function countMeshes(object: Object3D): number {
  let count = 0

  object.traverse((child) => {
    if (child instanceof Mesh) {
      count += 1
    }
  })

  return count
}

function namedBounds(object: Object3D, name: string): Box3 {
  const child = object.getObjectByName(name)

  if (!child) {
    throw new Error(`Expected object named ${name}`)
  }

  return new Box3().setFromObject(child)
}

function expectVariantZombieAlignment(group: Object3D, prefix: 'brute' | 'runner', minMeshCount: number): void {
  const partNames = group.children.map(child => child.name).sort()
  const torso = group.getObjectByName(`${prefix}:torso`)!
  const head = group.getObjectByName(`${prefix}:head`)!
  const leftArm = group.getObjectByName(`${prefix}:left-arm`)!
  const rightArm = group.getObjectByName(`${prefix}:right-arm`)!
  const leftLeg = group.getObjectByName(`${prefix}:left-leg`)!
  const rightLeg = group.getObjectByName(`${prefix}:right-leg`)!
  const leftFoot = group.getObjectByName(`${prefix}:left-foot`)!
  const rightFoot = group.getObjectByName(`${prefix}:right-foot`)!
  const torsoBounds = new Box3().setFromObject(torso)
  const headBounds = new Box3().setFromObject(head)
  const leftArmBounds = new Box3().setFromObject(leftArm)
  const rightArmBounds = new Box3().setFromObject(rightArm)
  const leftLegBounds = new Box3().setFromObject(leftLeg)
  const rightLegBounds = new Box3().setFromObject(rightLeg)
  const leftFootBounds = new Box3().setFromObject(leftFoot)
  const rightFootBounds = new Box3().setFromObject(rightFoot)
  const torsoCoreBounds = firstMeshBounds(torso)
  const headCoreBounds = firstMeshBounds(head)
  const leftArmMeshes = leftArm.children
    .filter((child): child is Mesh => child instanceof Mesh)
    .map(mesh => new Box3().setFromObject(mesh))
  const forearmBounds = leftArmMeshes[1]!
  const handBounds = leftArmMeshes[2]!
  const clawBounds = leftArmMeshes[3]!

  expect(countMeshes(group)).toBeGreaterThanOrEqual(minMeshCount)
  expect(partNames).toEqual([
    `${prefix}:head`,
    `${prefix}:jaw`,
    `${prefix}:left-arm`,
    `${prefix}:left-foot`,
    `${prefix}:left-leg`,
    `${prefix}:right-arm`,
    `${prefix}:right-foot`,
    `${prefix}:right-leg`,
    `${prefix}:torso`,
  ])
  expect(Math.abs(
    ((headCoreBounds.min.x + headCoreBounds.max.x) / 2)
    - ((torsoCoreBounds.min.x + torsoCoreBounds.max.x) / 2),
  )).toBeLessThan(0.001)
  expect(Math.abs(
    ((headCoreBounds.min.z + headCoreBounds.max.z) / 2)
    - ((torsoCoreBounds.min.z + torsoCoreBounds.max.z) / 2),
  )).toBeLessThan(0.001)
  expect(overlapLength(torsoBounds.min.z, torsoBounds.max.z, leftArmBounds.min.z, leftArmBounds.max.z))
    .toBeGreaterThan(0.01)
  expect(overlapLength(torsoBounds.min.z, torsoBounds.max.z, rightArmBounds.min.z, rightArmBounds.max.z))
    .toBeGreaterThan(0.01)
  expect(handBounds.max.x).toBeGreaterThan(forearmBounds.max.x)
  expect(clawBounds.max.x).toBeGreaterThan(handBounds.max.x)
  for (const lowerBodyBounds of [leftLegBounds, rightLegBounds, leftFootBounds, rightFootBounds]) {
    expect(lowerBodyBounds.min.x).toBeGreaterThanOrEqual(torsoCoreBounds.min.x - 0.001)
    expect(lowerBodyBounds.max.x).toBeLessThanOrEqual(torsoCoreBounds.max.x + 0.001)
    expect(lowerBodyBounds.min.z).toBeGreaterThanOrEqual(torsoCoreBounds.min.z - 0.001)
    expect(lowerBodyBounds.max.z).toBeLessThanOrEqual(torsoCoreBounds.max.z + 0.001)
  }
  expect(overlapLength(leftLegBounds.min.x, leftLegBounds.max.x, leftFootBounds.min.x, leftFootBounds.max.x))
    .toBeGreaterThan(0.1)
  expect(overlapLength(rightLegBounds.min.x, rightLegBounds.max.x, rightFootBounds.min.x, rightFootBounds.max.x))
    .toBeGreaterThan(0.1)
  expect(leftFootBounds.max.y).toBeGreaterThan(leftLegBounds.min.y)
  expect(rightFootBounds.max.y).toBeGreaterThan(rightLegBounds.min.y)
  expect(headBounds.max.y).toBeGreaterThan(torsoBounds.max.y)
}

function firstMeshBounds(object: Object3D): Box3 {
  return new Box3().setFromObject(firstMesh(object))
}

function firstMesh(object: Object3D): Mesh {
  const mesh = object.children.find((child): child is Mesh => child instanceof Mesh)

  if (!mesh) {
    throw new Error('Expected at least one mesh child')
  }

  return mesh
}

function overlapLength(aMin: number, aMax: number, bMin: number, bMax: number): number {
  return Math.max(0, Math.min(aMax, bMax) - Math.max(aMin, bMin))
}

function collectMeshColors(object: Object3D): number[] {
  const colors: number[] = []

  object.traverse((child) => {
    if (!(child instanceof Mesh)) {
      return
    }

    const materials = Array.isArray(child.material) ? child.material : [child.material]

    for (const material of materials) {
      const color = (material as { color?: { getHex(): number } }).color

      if (color) {
        colors.push(color.getHex())
      }
    }
  })

  return colors
}

async function renderedFirearmAlignment(
  weaponKind: Extract<SimulationWeaponKind, 'pistol' | 'shotgun'>,
  aimDirection: SimulationVector,
): Promise<{
  projectileRearFromBarrelPx: number
  projectileCenterLinePx: number
  muzzleFlashRearFromBarrelPx: number
  muzzleFlashCenterLinePx: number
}> {
  const simulation = await createGameSimulation({
    matchId: `rendered-${weaponKind}-alignment`,
    players: [
      {
        id: 'player1',
        seat: 'player1',
        position: { x: 0, y: 0 },
        aimDirection,
        currentWeapon: weaponKind,
        weapons: {
          shotgun: {
            available: true,
            ammo: 6,
          },
        },
      },
    ],
  })

  simulation.start()
  simulation.queueCommand({
    kind: 'player-input',
    playerId: 'player1',
    inputSeq: 1,
    movement: { x: 0, y: 0 },
    aim: aimDirection,
    firing: true,
    switchWeapon: 'none',
  })
  const step = simulation.stepTicks(1)
  const snapshot = simulation.snapshot()
  const effects = collectRenderEffectsFromEvents(step.events, snapshot, 1000)
  const frame = buildGameRenderFrame(snapshot, {
    viewport: { width: 1280, height: 720 },
    localPlayerIds: ['player1'],
    effects,
    nowMs: 1000,
  })
  const projectileKind = weaponKind === 'pistol' ? 'pistol-round' : 'shotgun-pellet'
  const projectileState = snapshot.projectiles
    .filter(projectile => projectile.kind === projectileKind)
    .toSorted((left, right) => (
      vectorDot(right.velocity, aimDirection) - vectorDot(left.velocity, aimDirection)
    ))[0]
  const playerEntity = requireEntity(frame.entities, 'player:player1')
  const projectileEntity = projectileState
    ? requireEntity(frame.entities, `projectile:${projectileState.id}`)
    : undefined
  const muzzleFlashEntity = frame.entities.find(entity => entity.id.endsWith(':muzzle-flash'))

  if (!projectileEntity || !muzzleFlashEntity) {
    throw new Error(`Expected ${weaponKind} projectile and muzzle flash render entities.`)
  }

  const camera = cameraForFrame(frame.camera)
  const playerGroup = transformedEntityGroup(playerEntity)
  const barrel = playerGroup.getObjectByName(
    weaponKind === 'pistol' ? 'player:weapon:pistol-barrel' : 'player:weapon:shotgun-muzzle',
  )

  if (!barrel) {
    throw new Error(`Expected ${weaponKind} barrel mesh.`)
  }

  const barrelCenter = new Box3().setFromObject(barrel).getCenter(new Vector3())
  const forward = projectedDirection(camera, frame.camera.viewport, barrelCenter, aimDirection)
  const side = { x: -forward.y, y: forward.x }
  const barrelFront = projectedMeshEdgeCenter(barrel, 'max', camera, frame.camera.viewport)
  const projectileRear = projectedMeshEdgeCenter(
    transformedEntityGroup(projectileEntity),
    'min',
    camera,
    frame.camera.viewport,
  )
  const muzzleFlashRear = projectedMeshEdgeCenter(
    transformedEntityGroup(muzzleFlashEntity),
    'min',
    camera,
    frame.camera.viewport,
  )

  return {
    projectileRearFromBarrelPx: projection(projectileRear, forward) - projection(barrelFront, forward),
    projectileCenterLinePx: projection(projectileRear, side) - projection(barrelFront, side),
    muzzleFlashRearFromBarrelPx: projection(muzzleFlashRear, forward) - projection(barrelFront, forward),
    muzzleFlashCenterLinePx: projection(muzzleFlashRear, side) - projection(barrelFront, side),
  }
}

function requireEntity(entities: readonly GameRenderEntity[], id: string): GameRenderEntity {
  const entity = entities.find(candidate => candidate.id === id)

  if (!entity) {
    throw new Error(`Expected render entity ${id}.`)
  }

  return entity
}

function transformedEntityGroup(entity: GameRenderEntity): Object3D {
  const group = createEntityGroup(entity)

  group.position.set(entity.position.x, entity.heightOffset ?? 0, entity.position.y)
  group.rotation.y = simulationAngleToThreeYaw(entity.rotation)
  group.scale.setScalar(entity.scale)
  applyEntityPresentationState(group, entity)
  group.updateWorldMatrix(true, true)

  return group
}

function cameraForFrame(camera: ReturnType<typeof buildGameRenderFrame>['camera']): OrthographicCamera {
  const plan = resolveThreeCameraPlan(camera)
  const threeCamera = new OrthographicCamera(plan.left, plan.right, plan.top, plan.bottom, 0.1, 200)

  threeCamera.position.copy(plan.position)
  threeCamera.lookAt(plan.target)
  threeCamera.updateProjectionMatrix()
  threeCamera.updateWorldMatrix(true, false)

  return threeCamera
}

function projectedDirection(
  camera: OrthographicCamera,
  viewport: { width: number, height: number },
  origin: Vector3,
  aimDirection: SimulationVector,
): { x: number, y: number } {
  const from = projectScreenPoint(origin, camera, viewport)
  const to = projectScreenPoint(
    origin.clone().add(new Vector3(aimDirection.x, 0, aimDirection.y)),
    camera,
    viewport,
  )
  const x = to.x - from.x
  const y = to.y - from.y
  const length = Math.hypot(x, y)

  if (length === 0) {
    throw new Error('Expected non-zero projected aim direction.')
  }

  return {
    x: x / length,
    y: y / length,
  }
}

function projectedMeshEdgeCenter(
  object: Object3D,
  xEdge: 'min' | 'max',
  camera: OrthographicCamera,
  viewport: { width: number, height: number },
): { x: number, y: number } {
  const mesh = object instanceof Mesh ? object : firstMesh(object)

  mesh.geometry.computeBoundingBox()

  const bounds = mesh.geometry.boundingBox

  if (!bounds) {
    throw new Error('Expected mesh geometry bounds.')
  }

  return projectScreenPoint(
    mesh.localToWorld(new Vector3(
      xEdge === 'min' ? bounds.min.x : bounds.max.x,
      (bounds.min.y + bounds.max.y) / 2,
      (bounds.min.z + bounds.max.z) / 2,
    )),
    camera,
    viewport,
  )
}

function projectScreenPoint(
  point: Vector3,
  camera: OrthographicCamera,
  viewport: { width: number, height: number },
): { x: number, y: number } {
  const projected = point.clone().project(camera)

  return {
    x: ((projected.x + 1) / 2) * viewport.width,
    y: ((1 - projected.y) / 2) * viewport.height,
  }
}

function vectorDot(left: SimulationVector, right: SimulationVector): number {
  return left.x * right.x + left.y * right.y
}

function projection(point: { x: number, y: number }, axis: { x: number, y: number }): number {
  return point.x * axis.x + point.y * axis.y
}

describe('game render interpolation and effects', () => {
  it('interpolates between simulation snapshots without changing authoritative state', async () => {
    const firstSnapshot = (await createGameSimulation(renderConfig)).snapshot()
    const secondSnapshot = structuredClone(firstSnapshot)
    secondSnapshot.snapshotSeq = 2
    secondSnapshot.tick = 1
    secondSnapshot.players[0] = {
      ...secondSnapshot.players[0]!,
      position: { x: 10, y: 0 },
    }

    const serializedSecondSnapshot = JSON.stringify(secondSnapshot)
    const buffer = new GameRenderFrameBuffer()

    buffer.updateSnapshot(firstSnapshot, 0)
    buffer.updateSnapshot(secondSnapshot, 100)

    const frame = buffer.readFrame({
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'],
      nowMs: 100 + SIMULATION_FIXED_DELTA_MS / 2,
    })
    const player = frame.entities.find(entity => entity.id === 'player:player1')

    expect(player?.position.x).toBeCloseTo(5)
    expect(JSON.stringify(secondSnapshot)).toBe(serializedSecondSnapshot)
  })

  it('turns simulation gameplay events into transient render effects', async () => {
    const snapshot = (await createGameSimulation(renderConfig)).snapshot()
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
      {
        seq: 17,
        tick: 4,
        kind: 'player-downed',
        playerId: 'player2',
      },
      {
        seq: 18,
        tick: 4,
        kind: 'player-revived',
        playerId: 'player2',
        reviverPlayerId: 'player1',
      },
      {
        seq: 19,
        tick: 4,
        kind: 'enemy-defeated',
        entityId: 'zombie-1',
        position: { x: 4, y: -1 },
      },
      {
        seq: 20,
        tick: 4,
        kind: 'breakable-destroyed',
        entityId: 'crate-1',
      },
    ]
    const effects = collectRenderEffectsFromEvents(events, snapshot, 500)
    const frame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      effects,
      nowMs: 620,
    })
    const effectsById = new Map(frame.entities.map(entity => [entity.id, entity]))
    const player = frame.entities.find(entity => entity.id === 'player:player1')

    expect(effects.map(effect => effect.kind)).toEqual([
      'explosion',
      'blast-ring',
      'debris-burst',
      'debris-burst',
      'debris-burst',
      'debris-burst',
      'impulse-streak',
      'impulse-streak',
      'impulse-streak',
      'muzzle-flash',
      'pickup-pulse',
      'downed-pulse',
      'revive-pulse',
      'damage-spark',
      'damage-spark',
      'debris-burst',
      'debris-burst',
      'debris-burst',
      'debris-burst',
    ])
    expect(effectsById.get('effect:14:explosion')).toEqual(
      expect.objectContaining({
        assetAlias: GAME_ASSET_ALIASES.effectExplosionCore,
        position: { x: 7, y: 8 },
      }),
    )
    expect(effectsById.get('effect:14:blast-ring')).toEqual(
      expect.objectContaining({
        assetAlias: GAME_ASSET_ALIASES.uiWaveMarker,
        scale: expect.any(Number),
        tint: 0xffb45c,
      }),
    )
    expect(effectsById.get('effect:14:explosion-debris:0')).toEqual(expect.objectContaining({
      assetAlias: GAME_ASSET_ALIASES.breakableDebris,
      tint: 0xe3c08e,
    }))
    expect(effectsById.get('effect:14:impulse:barrel-1')).toEqual(
      expect.objectContaining({
        assetAlias: GAME_ASSET_ALIASES.effectHitSpark,
        tint: 0xffd59a,
      }),
    )
    const shotgunMuzzleFlash = effectsById.get('effect:15:muzzle-flash')

    expect(shotgunMuzzleFlash).toEqual(
      expect.objectContaining({
        assetAlias: GAME_ASSET_ALIASES.effectHitSpark,
        heightOffset: expect.any(Number),
      }),
    )
    expect(shotgunMuzzleFlash?.position.x).toBeCloseTo(2.3724)
    expect(shotgunMuzzleFlash?.position.y).toBeCloseTo(0.4526)
    expect(shotgunMuzzleFlash?.heightOffset).toBeGreaterThan(0.4)
    expect(effectsById.get('effect:16:pickup-collected')).toEqual(expect.objectContaining({ tint: 0x9fffd0 }))
    expect(effectsById.get('effect:17:player-downed')).toEqual(expect.objectContaining({ tint: 0xffebe6 }))
    expect(effectsById.get('effect:18:player-revived')).toEqual(expect.objectContaining({ tint: 0x9fffd0 }))
    expect(effectsById.get('effect:20:debris-burst:0')).toEqual(expect.objectContaining({
      assetAlias: GAME_ASSET_ALIASES.breakableDebris,
      tint: 0xe3c08e,
    }))
    expect(player?.position.x).toBeCloseTo(0)
    expect(JSON.stringify(snapshot)).toBe(JSON.stringify((await createGameSimulation(renderConfig)).snapshot()))
  })

  it('starts pistol fire effects at the barrel edge instead of beside the gun', async () => {
    const snapshot = (await createGameSimulation(renderConfig)).snapshot()
    const effects = collectRenderEffectsFromEvents([
      {
        seq: 21,
        tick: 4,
        kind: 'weapon-fired',
        playerId: 'player1',
        entityId: 'pistol',
        position: { x: 0, y: 0 },
      },
    ], snapshot, 500)
    const frame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      effects,
      nowMs: 520,
    })
    const muzzleFlash = frame.entities.find(entity => entity.id === 'effect:21:muzzle-flash')

    expect(muzzleFlash).toEqual(expect.objectContaining({
      heightOffset: expect.any(Number),
    }))
    expect(muzzleFlash?.position.x).toBeCloseTo(1.7772)
    expect(muzzleFlash?.position.y).toBeCloseTo(0.4526)
    expect(muzzleFlash?.heightOffset).toBeGreaterThan(0.4)
  })

  it('keeps first visible firearm projectiles and muzzle flashes locked to rendered barrel edges', async () => {
    const aimDirections = [
      { x: 1, y: 0 },
      { x: -1, y: 0 },
      { x: 0, y: 1 },
      { x: 0, y: -1 },
    ] satisfies SimulationVector[]

    for (const weaponKind of ['pistol', 'shotgun'] as const satisfies readonly SimulationWeaponKind[]) {
      for (const aimDirection of aimDirections) {
        const alignment = await renderedFirearmAlignment(weaponKind, aimDirection)

        expect(alignment.projectileRearFromBarrelPx).toBeGreaterThanOrEqual(-0.75)
        expect(alignment.projectileRearFromBarrelPx).toBeLessThanOrEqual(0.75)
        expect(Math.abs(alignment.projectileCenterLinePx)).toBeLessThanOrEqual(0.75)
        expect(alignment.muzzleFlashRearFromBarrelPx).toBeGreaterThanOrEqual(-0.75)
        expect(alignment.muzzleFlashRearFromBarrelPx).toBeLessThanOrEqual(0.75)
        expect(Math.abs(alignment.muzzleFlashCenterLinePx)).toBeLessThanOrEqual(0.75)
      }
    }
  })

  it('derives impact and damage feedback from snapshot changes without mutating snapshots', async () => {
    const previousSnapshot = (await createGameSimulation(renderConfig)).snapshot()
    const snapshot = structuredClone(previousSnapshot)
    const playerIndex = snapshot.players.findIndex(player => player.id === 'player1')
    const enemyIndex = snapshot.enemies.findIndex(enemy => enemy.id === 'zombie-1')
    const crateIndex = snapshot.arenaObjects.findIndex(arenaObject => arenaObject.id === 'crate-1')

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
    const effects = collectRenderEffectsFromSnapshots(previousSnapshot, snapshot, 1000)
    const frame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      effects,
      nowMs: 1040,
    })
    const effectKinds = effects.map(effect => effect.kind)
    const impact = frame.entities.find(entity => entity.id === 'effect:2:impact:round-1')
    const player = frame.entities.find(entity => entity.id === 'player:player1')
    const enemy = frame.entities.find(entity => entity.id === 'enemy:zombie-1')
    const crate = frame.entities.find(entity => entity.id === 'arena-object:crate-1')

    expect(effectKinds).toEqual(['impact-spark', 'damage-spark', 'damage-spark', 'damage-spark'])
    expect(impact).toEqual(
      expect.objectContaining({
        assetAlias: GAME_ASSET_ALIASES.effectHitSpark,
        position: { x: 1.5, y: -0.2 },
      }),
    )
    expect(player?.tint).toBe(0xfff4d8)
    expect(enemy?.tint).toBe(0xffe0a3)
    expect(crate?.tint).toBe(0xffef9f)
    expect(JSON.stringify(previousSnapshot)).toBe(previousSerialized)
    expect(JSON.stringify(snapshot)).toBe(serialized)
  })

  it('does not derive snapshot feedback across reset or stale snapshots', async () => {
    const previousSnapshot = (await createGameSimulation(renderConfig)).snapshot()
    const snapshot = structuredClone(previousSnapshot)
    const enemyIndex = snapshot.enemies.findIndex(enemy => enemy.id === 'zombie-1')

    snapshot.snapshotSeq = previousSnapshot.snapshotSeq + 1
    snapshot.projectiles = []
    snapshot.enemies[enemyIndex] = {
      ...snapshot.enemies[enemyIndex]!,
      health: snapshot.enemies[enemyIndex]!.health - 10,
    }

    const resetSnapshot = {
      ...snapshot,
      matchId: 'render-test-reset',
    }
    const repeatedSnapshot = {
      ...snapshot,
      snapshotSeq: previousSnapshot.snapshotSeq,
    }
    const staleSnapshot = {
      ...snapshot,
      snapshotSeq: previousSnapshot.snapshotSeq - 1,
    }

    expect(collectRenderEffectsFromSnapshots(previousSnapshot, resetSnapshot, 1000)).toEqual([])
    expect(collectRenderEffectsFromSnapshots(previousSnapshot, repeatedSnapshot, 1000)).toEqual([])
    expect(collectRenderEffectsFromSnapshots(previousSnapshot, staleSnapshot, 1000)).toEqual([])
  })

  it('expires transient effects and keeps camera feedback bounded', async () => {
    const snapshot = (await createGameSimulation(renderConfig)).snapshot()
    const effects = collectRenderEffectsFromEvents([
      {
        seq: 20,
        tick: 5,
        kind: 'explosion',
        entityId: 'barrel-1',
        position: { x: 0, y: 0 },
        radius: 4,
      },
      {
        seq: 21,
        tick: 5,
        kind: 'player-downed',
        playerId: 'player1',
      },
    ], snapshot, 2000)
    const shakingFrame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'],
      effects,
      nowMs: 2050,
    })
    const expiredFrame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'],
      effects,
      nowMs: 2500,
    })

    expect(Math.abs(shakingFrame.camera.position.x)).toBeLessThanOrEqual(0.22)
    expect(Math.abs(shakingFrame.camera.position.y)).toBeLessThanOrEqual(0.22)
    expect(shakingFrame.camera.position).not.toEqual({ x: 0, y: 0 })
    expect(expiredFrame.camera.position).toEqual({ x: 0, y: 0 })
    expect(expiredFrame.entities.some(entity => entity.id === 'effect:20:explosion')).toBe(false)
  })
})
