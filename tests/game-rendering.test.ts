import { describe, expect, it } from 'vitest'

import { GAME_ASSET_ALIASES } from '../app/game/assets/manifest'
import {
  buildGameRenderFrame,
  collectRenderEffectsFromEvents,
  collectRenderEffectsFromSnapshots,
  GameRenderFrameBuffer,
  normalizeGameRenderViewport,
} from '../app/game/rendering'
import {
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
    expect(aliasesById.get('effect:projectile-trail:round-1')).toBe(GAME_ASSET_ALIASES.effectHitSpark)
    expect(aliasesById.get('ui:aim-pistol:player1')).toBe(GAME_ASSET_ALIASES.uiAimReticle)
    expect(scalesById.get('player:player1')).toBeCloseTo(1.46)
    expect(scalesById.get('enemy:zombie-1')).toBeCloseTo(1.28)
    expect(scalesById.get('enemy:brute-1')).toBeCloseTo(1.5)
    expect(scalesById.get('enemy:runner-1')).toBeCloseTo(1.16)

    const runner = frame.entities.find(entity => entity.id === 'enemy:runner-1')

    expect(runner?.tint).toBe(0xffb45c)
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

    expect(player).toEqual(expect.objectContaining({
      anchor: { x: 0.5, y: 0.84 },
    }))
    expect(crate).toEqual(expect.objectContaining({
      anchor: { x: 0.5, y: 0.76 },
    }))
    expect(pickup).toEqual(expect.objectContaining({
      anchor: { x: 0.5, y: 0.74 },
    }))
    expect(projectile?.heightOffset).toBeGreaterThan(0)
    expect(playerShadow).toEqual(expect.objectContaining({
      assetAlias: GAME_ASSET_ALIASES.effectGroundShadow,
    }))
    expect(crateShadow).toEqual(expect.objectContaining({
      assetAlias: GAME_ASSET_ALIASES.effectGroundShadow,
    }))
    expect(projectileShadow).toEqual(expect.objectContaining({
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

    expect(floor?.size).toEqual({ x: 30.2, y: 30.2 })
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
    const crate = frame.entities.find(entity => entity.id === 'arena-object:crate-1')
    const projectile = frame.entities.find(entity => entity.id === 'projectile:round-1')

    expect(player && sceneObjectSignature(player)).toBe('player:player:player1')
    expect(enemy && sceneObjectSignature(enemy)).toBe(`enemy:${GAME_ASSET_ALIASES.enemyBrute}`)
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

  it('maps selected local weapons to one primary reticle plus supplemental weapon affordances', async () => {
    const snapshot = (await createGameSimulation(renderConfig)).snapshot()
    const playerIndex = snapshot.players.findIndex(player => player.id === 'player1')
    const pistolFrame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'],
    })
    const pistolReticles = pistolFrame.entities.filter(entity =>
      entity.assetAlias === GAME_ASSET_ALIASES.uiAimReticle && entity.id.includes('player1'),
    )

    expect(pistolReticles).toHaveLength(1)
    expect(pistolReticles[0]).toEqual(expect.objectContaining({
      id: 'ui:aim-pistol:player1',
      assetAlias: GAME_ASSET_ALIASES.uiAimReticle,
      tint: 0x67d8ff,
      position: { x: 2.2, y: 0 },
    }))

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
    const shotgunCueIds = shotgunFrame.entities
      .filter(entity => entity.id.startsWith('ui:aim-spread:player1:'))
      .map(entity => entity.id)
    const reticle = shotgunFrame.entities.find(entity => entity.id === 'ui:aim:player1')
    const spreadAnchor = shotgunFrame.entities.find(entity => entity.id === 'ui:aim-spread-anchor:player1')

    expect(shotgunCueIds).toEqual([
      'ui:aim-spread:player1:0',
      'ui:aim-spread:player1:1',
      'ui:aim-spread:player1:3',
      'ui:aim-spread:player1:4',
    ])
    expect(reticle).toBeUndefined()
    expect(spreadAnchor).toEqual(expect.objectContaining({
      assetAlias: GAME_ASSET_ALIASES.uiWaveMarker,
      tint: 0xf4c95d,
    }))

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
    const grenadeCueIds = grenadeFrame.entities
      .filter(entity => entity.id.startsWith('ui:aim-arc:player1:'))
      .map(entity => entity.id)
    const blastCue = grenadeFrame.entities.find(entity => entity.id === 'ui:aim-blast:player1')
    const landingCue = grenadeFrame.entities.find(entity => entity.id === 'ui:aim-landing:player1')

    expect(grenadeCueIds).toEqual([
      'ui:aim-arc:player1:1',
      'ui:aim-arc:player1:2',
      'ui:aim-arc:player1:3',
    ])
    expect(blastCue).toEqual(expect.objectContaining({
      assetAlias: GAME_ASSET_ALIASES.uiWaveMarker,
      scale: 6,
      tint: 0xffb45c,
    }))
    expect(landingCue).toEqual(expect.objectContaining({
      assetAlias: GAME_ASSET_ALIASES.effectExplosionCore,
      tint: 0xffb45c,
    }))
  })

  it('renders both same-device players as local without duplicate primary reticles', async () => {
    const snapshot = (await createGameSimulation(renderConfig)).snapshot()
    const frame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1', 'player2'],
    })
    const reticleIds = frame.entities
      .filter(entity => entity.assetAlias === GAME_ASSET_ALIASES.uiAimReticle && entity.id.startsWith('ui:aim-pistol:player'))
      .map(entity => entity.id)
      .sort()
    const player2Reticle = frame.entities.find(entity => entity.id === 'ui:aim-pistol:player2')

    expect(reticleIds).toEqual(['ui:aim-pistol:player1', 'ui:aim-pistol:player2'])
    expect(frame.entities.some(entity => entity.id === 'ui:aim:player1' || entity.id === 'ui:aim:player2')).toBe(false)
    expect(player2Reticle?.tint).toBe(0x67d8ff)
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

    const frame = buildGameRenderFrame(snapshot, {
      viewport: { width: 1280, height: 720 },
      localPlayerIds: ['player1'],
    })
    const blast = frame.entities.find(entity => entity.id === 'ui:grenade-blast:grenade-1')
    const fuse = frame.entities.find(entity => entity.id === 'effect:grenade-fuse:grenade-1')

    expect(blast).toEqual(expect.objectContaining({
      scale: 6,
      tint: 0xff7a68,
    }))
    expect(fuse).toEqual(expect.objectContaining({
      assetAlias: GAME_ASSET_ALIASES.effectHitSpark,
      tint: 0xfff0a4,
    }))
  })
})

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
    expect(effectsById.get('effect:15:muzzle-flash')).toEqual(
      expect.objectContaining({
        assetAlias: GAME_ASSET_ALIASES.effectHitSpark,
        position: { x: 0.72, y: 0 },
      }),
    )
    expect(effectsById.get('effect:16:pickup-collected')).toEqual(expect.objectContaining({ tint: 0x9fffd0 }))
    expect(effectsById.get('effect:17:player-downed')).toEqual(expect.objectContaining({ tint: 0xffebe6 }))
    expect(effectsById.get('effect:18:player-revived')).toEqual(expect.objectContaining({ tint: 0x9fffd0 }))
    expect(effectsById.get('effect:20:debris-burst:0')).toEqual(expect.objectContaining({
      assetAlias: GAME_ASSET_ALIASES.breakableDebris,
      tint: 0xe3c08e,
    }))
    expect(player?.position.x).toBeLessThan(0)
    expect(JSON.stringify(snapshot)).toBe(JSON.stringify((await createGameSimulation(renderConfig)).snapshot()))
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
