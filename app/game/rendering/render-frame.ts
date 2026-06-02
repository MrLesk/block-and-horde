import {
  GAME_ASSET_ALIASES,
  gameDirectionalActorAssetAlias,
  type GameActorBaseAssetAlias,
  type GameActorDirection,
  type GameAssetAlias,
} from '../assets/manifest'
import type {
  SimulationArenaObjectKind,
  SimulationArenaObjectState,
  SimulationEnemyState,
  SimulationEvent,
  SimulationPickupKind,
  SimulationPlayerId,
  SimulationPlayerState,
  SimulationProjectileKind,
  SimulationSnapshot,
  SimulationVector,
  SimulationWeaponKind,
} from '../simulation'
import { simulationPlayerIds } from '../simulation'
import type {
  GameRenderAnimationState,
  GameRenderBounds,
  GameRenderCamera,
  GameRenderEffect,
  GameRenderEntity,
  GameRenderFrame,
  GameRenderFrameOptions,
  GameRenderViewport,
} from './types'
import {
  addVectors,
  clamp,
  cloneBounds,
  cloneVector,
  nonZeroVector,
  normalizeVector,
  scaleVector,
  stableEntityPhase,
  subtractVectors,
  vectorFromAngle,
} from './render-math'

export const GAME_RENDER_WORLD_UNIT_PX = 64

const CAMERA_MAX_SCALE = 0.82
const CAMERA_FIT_MARGIN = 0.92
const CAMERA_SUBJECT_PADDING: SimulationVector = { x: 12, y: 8.4 }

const DEFAULT_BOUNDS: GameRenderBounds = {
  min: { x: -10, y: -6 },
  max: { x: 10, y: 6 },
}
const PLAYABLE_ARENA_HALF_EXTENT = 17.5
const TERRAIN_TILE_SIZE = 2.5
const TERRAIN_TILE_ASSET_ALIASES: readonly GameAssetAlias[] = [
  GAME_ASSET_ALIASES.arenaFloorTile,
  GAME_ASSET_ALIASES.arenaFloorTileCracked,
  GAME_ASSET_ALIASES.arenaFloorTileScorched,
  GAME_ASSET_ALIASES.arenaFloorTileWorn,
]

const ENEMY_SPAWN_EMERGENCE_TICKS = 18
const BREAKABLE_BURST_EFFECT_COUNT = 4
const EXPLOSION_BURST_EFFECT_COUNT = 4
const EXPLOSION_IMPULSE_EFFECT_LIMIT = 8
const ENEMY_ATTACK_ANIMATION_TICKS = 16
const WORLD_DEPTH_BASE = 1000
const WORLD_DEPTH_STEP = 10
const UI_DEPTH_BASE = 3000

const CENTER_ANCHOR: SimulationVector = { x: 0.5, y: 0.5 }
const FOOT_ANCHOR: SimulationVector = { x: 0.5, y: 0.84 }
const PROP_ANCHOR: SimulationVector = { x: 0.5, y: 0.76 }
const PICKUP_ANCHOR: SimulationVector = { x: 0.5, y: 0.74 }
const PLAYER_BASE_SCALE = 1.46
const PLAYER_HEALTH_BAR_HEIGHT = 1.86
const PLAYER_WEAPON_ICON_OFFSET: SimulationVector = { x: 0.76, y: 0 }
const PLAYER_AMMO_PIPS_OFFSET: SimulationVector = { x: -0.76, y: 0 }
const PLAYER_WEAPON_SIDE_OFFSET = 0.31 * PLAYER_BASE_SCALE
const FIREARM_PROJECTILE_MODEL_CENTER_Y = 0.32
const FIREARM_PROJECTILE_MODEL_SCALE = 0.46
const MUZZLE_FLASH_MODEL_CENTER_Y = 0.2
const MUZZLE_FLASH_MODEL_HALF_LENGTH = 0.38
const WEAPON_MUZZLE_FORWARD_OFFSETS: Record<SimulationWeaponKind, number> = {
  pistol: 1.16 * PLAYER_BASE_SCALE,
  shotgun: 1.5 * PLAYER_BASE_SCALE,
  grenade: 0.58,
  wall: 0,
  barrel: 0,
}
const WEAPON_BARREL_CENTER_HEIGHTS: Record<SimulationWeaponKind, number> = {
  pistol: 0.55 * PLAYER_BASE_SCALE,
  shotgun: 0.57 * PLAYER_BASE_SCALE,
  grenade: 0.55 * PLAYER_BASE_SCALE,
  wall: 0.55 * PLAYER_BASE_SCALE,
  barrel: 0.55 * PLAYER_BASE_SCALE,
}
const WEAPON_FULL_AMMO: Record<SimulationWeaponKind, number> = {
  pistol: 1,
  shotgun: 8,
  grenade: 3,
  wall: 6,
  barrel: 2,
}

const arenaObjectAssets: Record<SimulationArenaObjectKind, GameAssetAlias> = {
  barrel: GAME_ASSET_ALIASES.breakableBarrel,
  crate: GAME_ASSET_ALIASES.breakableCrate,
  entrance: GAME_ASSET_ALIASES.arenaEntranceMarker,
  spawn: GAME_ASSET_ALIASES.arenaSpawnMarker,
  wall: GAME_ASSET_ALIASES.arenaWallBlock,
}

const projectileAssets: Record<SimulationProjectileKind, GameAssetAlias> = {
  grenade: GAME_ASSET_ALIASES.projectileGrenade,
  'pistol-round': GAME_ASSET_ALIASES.projectilePistolRound,
  'shotgun-pellet': GAME_ASSET_ALIASES.projectileShotgunPellet,
}

const pickupAssets: Record<SimulationPickupKind, GameAssetAlias> = {
  ammo: GAME_ASSET_ALIASES.pickupAmmo,
  grenades: GAME_ASSET_ALIASES.pickupGrenades,
  health: GAME_ASSET_ALIASES.pickupHealth,
  shotgun: GAME_ASSET_ALIASES.pickupShotgun,
}

const effectAssets: Record<GameRenderEffect['kind'], GameAssetAlias> = {
  'blast-ring': GAME_ASSET_ALIASES.effectBlastRing,
  explosion: GAME_ASSET_ALIASES.effectExplosionCore,
  'damage-spark': GAME_ASSET_ALIASES.effectHitSpark,
  'downed-pulse': GAME_ASSET_ALIASES.uiDownedMarker,
  'impact-spark': GAME_ASSET_ALIASES.effectHitSpark,
  'impulse-streak': GAME_ASSET_ALIASES.effectHitSpark,
  'muzzle-flash': GAME_ASSET_ALIASES.effectMuzzleFlash,
  'pickup-pulse': GAME_ASSET_ALIASES.effectHitSpark,
  'revive-pulse': GAME_ASSET_ALIASES.effectRevivePulse,
  'spark-burst': GAME_ASSET_ALIASES.effectHitSpark,
}

const playerSlotAssets: readonly GameActorBaseAssetAlias[] = [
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

export class GameRenderFrameBuffer {
  private currentSnapshot: SimulationSnapshot | null = null
  private previousSnapshot: SimulationSnapshot | null = null
  private updatedAtMs = 0

  updateSnapshot(snapshot: SimulationSnapshot, nowMs: number): void {
    this.previousSnapshot = this.currentSnapshot
    this.currentSnapshot = structuredClone(snapshot)
    this.updatedAtMs = nowMs
  }

  readFrame(options: Omit<GameRenderFrameOptions, 'previousSnapshot' | 'interpolationAlpha'>): GameRenderFrame {
    if (!this.currentSnapshot) {
      throw new Error('Cannot render before a simulation snapshot is available.')
    }

    return buildGameRenderFrame(this.currentSnapshot, {
      ...options,
      interpolationAlpha: this.interpolationAlpha(options.nowMs ?? this.updatedAtMs),
      previousSnapshot: this.previousSnapshot,
    })
  }

  private interpolationAlpha(nowMs: number): number {
    if (!this.currentSnapshot || !this.previousSnapshot) {
      return 1
    }

    if (this.currentSnapshot.tick === this.previousSnapshot.tick) {
      return 1
    }

    return clamp(
      (nowMs - this.updatedAtMs) / (1000 / this.currentSnapshot.tickRate),
      0,
      1,
    )
  }
}

export function buildGameRenderFrame(
  snapshot: SimulationSnapshot,
  options: GameRenderFrameOptions,
): GameRenderFrame {
  const alpha = clamp(options.interpolationAlpha ?? 1, 0, 1)
  const nowMs = options.nowMs ?? 0
  const viewport = normalizeGameRenderViewport(options.viewport)
  const previousByKey = options.previousSnapshot
    ? buildPreviousPositionIndex(options.previousSnapshot)
    : new Map<string, SimulationVector>()
  const activeEffects = options.effects ?? []
  const feedbackByEntityId = buildEntityFeedbackIndex(activeEffects, nowMs)
  const entities: GameRenderEntity[] = []
  const interpolate = (key: string, position: SimulationVector) =>
    interpolatePosition(previousByKey.get(key), position, alpha)
  const playerPositionsById = new Map(snapshot.players.map(player => [
    player.id,
    interpolate(`player:${player.id}`, player.position),
  ]))
  const focusedPlayerId = options.focusedPlayerId
    ?? options.localPlayerIds?.[0]
    ?? snapshot.players[0]?.id
    ?? null

  const bounds = computeGameRenderBounds(snapshot)

  entities.push(...terrainTileEntities())

  for (const arenaObject of snapshot.arenaObjects) {
    if (arenaObject.status === 'destroyed' || arenaObject.kind === 'spawn') {
      continue
    }

    const entityId = `arena-object:${arenaObject.id}`
    const damageFeedback = feedbackByEntityId.get(entityId) ?? 0
    const objectPosition = interpolate(`arena-object:${arenaObject.id}`, arenaObject.position)
    const objectSize = damageFeedback > 0
      ? scaleVector(arenaObject.size, 1 + damageFeedback * 0.08)
      : arenaObject.size
    const zIndex = arenaObjectZIndex(arenaObject, objectPosition)

    if (arenaObjectCastsShadow(arenaObject)) {
      entities.push(groundShadowEntity(
        `shadow:${entityId}`,
        objectPosition,
        arenaObjectShadowSize(arenaObject),
        0.28,
        zIndex - 2,
      ))
    }

    entities.push({
      id: entityId,
      kind: 'arena-object',
      layer: 'world',
      assetAlias: arenaObjectAsset(arenaObject),
      position: objectPosition,
      anchor: arenaObjectAnchor(arenaObject),
      rotation: 0,
      scale: 1,
      size: objectSize,
      alpha: arenaObject.solid ? 1 : 0.88,
      tint: damageFeedback > 0 ? 0xffef9f : undefined,
      zIndex,
    })
  }

  for (const pickup of snapshot.pickups) {
    if (!pickup.available) {
      continue
    }

    const pickupPosition = interpolate(`pickup:${pickup.id}`, pickup.position)
    const zIndex = worldDepth(pickupPosition, 6)

    entities.push(groundShadowEntity(
      `shadow:pickup:${pickup.id}`,
      pickupPosition,
      { x: 0.86, y: 0.46 },
      0.22,
      zIndex - 2,
    ))

    entities.push({
      id: `pickup:${pickup.id}`,
      kind: 'pickup',
      layer: 'world',
      assetAlias: pickupAssets[pickup.kind],
      position: pickupPosition,
      anchor: PICKUP_ANCHOR,
      rotation: 0,
      scale: 1.12,
      alpha: 1,
      zIndex,
    })
  }

  for (const projectile of snapshot.projectiles) {
    const projectilePosition = interpolate(`projectile:${projectile.id}`, projectile.position)
    const projectileHeight = projectileHeightOffset(projectile)
    const projectileZIndex = worldDepth(projectilePosition, 18)

    if (projectile.kind === 'grenade') {
      entities.push(groundShadowEntity(
        `shadow:projectile:${projectile.id}`,
        projectilePosition,
        { x: 0.34, y: 0.2 },
        0.2,
        projectileZIndex - 3,
      ))
    }

    entities.push({
      id: `projectile:${projectile.id}`,
      kind: 'projectile',
      layer: 'world',
      assetAlias: projectileAssets[projectile.kind],
      position: projectilePosition,
      anchor: CENTER_ANCHOR,
      heightOffset: projectileHeight,
      rotation: vectorAngle(projectile.velocity),
      scale: projectile.kind === 'grenade' ? 0.72 : 0.46,
      alpha: 1,
      zIndex: projectileZIndex,
    })

    if (projectile.blastRadius !== null) {
      const fuseProgress = projectileFuseProgress(projectile.ageTicks, projectile.lifetimeTicks)
      const urgentFuse = fuseProgress > 0.72

      entities.push({
        id: `ui:grenade-blast:${projectile.id}`,
        kind: 'ui-marker',
        layer: 'ui',
        assetAlias: GAME_ASSET_ALIASES.uiWaveMarker,
        position: projectilePosition,
        anchor: CENTER_ANCHOR,
        rotation: 0,
        scale: projectile.blastRadius * 2,
        alpha: 0.16 + fuseProgress * 0.18,
        tint: urgentFuse ? 0xff7a68 : 0xffb45c,
        zIndex: uiDepth(projectilePosition, 8),
      })
      entities.push({
        id: `effect:grenade-fuse:${projectile.id}`,
        kind: 'effect',
        layer: 'effects',
        assetAlias: GAME_ASSET_ALIASES.effectHitSpark,
        position: projectilePosition,
        anchor: CENTER_ANCHOR,
        heightOffset: projectileHeight + 0.1,
        rotation: vectorAngle(projectile.velocity),
        scale: 0.22 + fuseProgress * 0.18,
        alpha: 0.48 + fuseProgress * 0.34,
        tint: urgentFuse ? 0xfff0a4 : 0xffd59a,
        zIndex: projectileZIndex + 2,
      })
    }
  }

  for (const enemy of snapshot.enemies) {
    if (enemy.status === 'defeated') {
      continue
    }

    const enemyPosition = interpolate(`enemy:${enemy.id}`, enemy.position)
    const targetPosition = enemy.targetPlayerId
      ? playerPositionsById.get(enemy.targetPlayerId)
      : undefined

    const entityId = `enemy:${enemy.id}`
    const damageFeedback = feedbackByEntityId.get(entityId) ?? 0
    const spawnProgress = spawningEnemyProgress(enemy, snapshot.tick)
    const emergenceProgress = emergedEnemyProgress(enemy, snapshot.tick)
    const enemyVisualScale = enemyScale(enemy, nowMs) * spawningEnemyScale(spawnProgress) + damageFeedback * 0.08
    const enemyZIndex = worldDepth(enemyPosition, 12)
    const enemyAnimation = enemy.kind === 'zombie' ? enemyAnimationState(enemy, nowMs) : null

    if (spawnProgress !== null) {
      const pulse = spawnPulse(enemy.id, nowMs)

      entities.push({
        id: `effect:spawn-warning:${enemy.id}`,
        kind: 'effect',
        layer: 'effects',
        assetAlias: GAME_ASSET_ALIASES.uiWaveMarker,
        position: enemyPosition,
        anchor: CENTER_ANCHOR,
        rotation: 0,
        scale: 0.9 + spawnProgress * 0.55 + pulse * 0.1,
        alpha: 0.34 + spawnProgress * 0.32 + pulse * 0.18,
        tint: 0xff6674,
        zIndex: worldDepth(enemyPosition, 2),
      })
    }

    entities.push(groundShadowEntity(
      `shadow:${entityId}`,
      enemyPosition,
      enemyShadowSize(enemy, enemyVisualScale),
      0.2 * spawningEnemyAlpha(spawnProgress),
      enemyZIndex - 2,
    ))

    entities.push({
      id: entityId,
      kind: 'enemy',
      layer: 'world',
      assetAlias: enemyAssetAlias(enemy, enemyPosition, targetPosition),
      position: enemyPosition,
      anchor: FOOT_ANCHOR,
      rotation: 0,
      scale: enemyVisualScale,
      animationState: enemyAnimation?.state,
      animationPhase: enemyAnimation?.phase,
      presentationVariant: enemy.kind,
      alpha: spawningEnemyAlpha(spawnProgress),
      tint: enemyTint(enemy, spawnProgress, damageFeedback),
      zIndex: enemyZIndex,
    })

    if (emergenceProgress !== null) {
      entities.push({
        id: `effect:spawn-emergence:${enemy.id}`,
        kind: 'effect',
        layer: 'effects',
        assetAlias: GAME_ASSET_ALIASES.uiWaveMarker,
        position: enemyPosition,
        anchor: CENTER_ANCHOR,
        rotation: 0,
        scale: 1.2 + emergenceProgress * 0.5,
        alpha: 0.54 * (1 - emergenceProgress),
        tint: 0xffd982,
        zIndex: worldDepth(enemyPosition, 4),
      })
    }
  }

  for (const [playerColorIndex, player] of snapshot.players.entries()) {
    const entityId = `player:${player.id}`
    const playerPosition = interpolate(`player:${player.id}`, player.position)
    const playerVisualPosition = playerPosition
    const damageFeedback = feedbackByEntityId.get(entityId) ?? 0
    const playerScale = PLAYER_BASE_SCALE + damageFeedback * 0.05
    const playerZIndex = worldDepth(playerVisualPosition, 14)

    entities.push(groundShadowEntity(
      `shadow:${entityId}`,
      playerVisualPosition,
      { x: 0.78 * playerScale, y: 0.36 * playerScale },
      player.status === 'down' ? 0.12 : 0.24,
      playerZIndex - 2,
    ))

    entities.push({
      id: entityId,
      kind: 'player',
      layer: 'world',
      assetAlias: playerAssetAlias(player.id, player.aimDirection),
      position: playerVisualPosition,
      anchor: FOOT_ANCHOR,
      rotation: 0,
      scale: playerScale,
      playerColorIndex,
      weaponKind: player.currentWeapon,
      alpha: player.status === 'down' ? 0.62 : 1,
      tint: damageFeedback > 0 ? 0xfff4d8 : undefined,
      zIndex: playerZIndex,
    })

    if (player.status === 'alive') {
      entities.push({
        id: `ui:health:${player.id}`,
        kind: 'ui-marker',
        layer: 'ui',
        assetAlias: GAME_ASSET_ALIASES.uiHealthBar,
        position: playerVisualPosition,
        anchor: CENTER_ANCHOR,
        heightOffset: PLAYER_HEALTH_BAR_HEIGHT,
        rotation: 0,
        scale: 1,
        progress: playerHealthRatio(player),
        alpha: 0.96,
        zIndex: uiDepth(playerVisualPosition, 34),
      })

      if (player.id === focusedPlayerId) {
        entities.push({
          id: `ui:weapon:${player.id}`,
          kind: 'ui-marker',
          layer: 'ui',
          assetAlias: playerWeaponIndicatorAsset(player.currentWeapon),
          position: addVectors(playerVisualPosition, PLAYER_WEAPON_ICON_OFFSET),
          anchor: CENTER_ANCHOR,
          heightOffset: PLAYER_HEALTH_BAR_HEIGHT,
          rotation: 0,
          scale: 0.9,
          alpha: 0.98,
          zIndex: uiDepth(playerVisualPosition, 35),
        })

        entities.push({
          id: `ui:ammo:${player.id}`,
          kind: 'ui-marker',
          layer: 'ui',
          assetAlias: GAME_ASSET_ALIASES.uiAmmoPips,
          position: addVectors(playerVisualPosition, PLAYER_AMMO_PIPS_OFFSET),
          anchor: CENTER_ANCHOR,
          heightOffset: PLAYER_HEALTH_BAR_HEIGHT,
          rotation: 0,
          scale: 0.9,
          progress: playerAmmoRatio(player),
          alpha: 0.98,
          zIndex: uiDepth(playerVisualPosition, 35),
        })
      }
    }

    if (player.status === 'down') {
      entities.push({
        id: `ui:downed:${player.id}`,
        kind: 'ui-marker',
        layer: 'ui',
        assetAlias: GAME_ASSET_ALIASES.uiDownedMarker,
        position: {
          x: playerPosition.x,
          y: playerPosition.y - 1,
        },
        anchor: CENTER_ANCHOR,
        rotation: 0,
        scale: 0.48,
        alpha: 1,
        zIndex: uiDepth(playerPosition, 30),
      })

      if (player.revive) {
        const reviveProgress = reviveProgressRatio(player)

        entities.push({
          id: `ui:revive:${player.id}`,
          kind: 'ui-marker',
          layer: 'ui',
          assetAlias: GAME_ASSET_ALIASES.uiWaveMarker,
          position: playerPosition,
          anchor: CENTER_ANCHOR,
          rotation: 0,
          scale: 1.08 + reviveProgress * 0.7,
          alpha: player.revive.blockedByEnemyId ? 0.24 : 0.18 + reviveProgress * 0.26,
          tint: reviveMarkerTint(player),
          zIndex: uiDepth(playerPosition, 26),
        })
      }
    }
  }

  for (const effect of activeEffects) {
    const progress = effectProgress(effect, nowMs)

    if (progress === null) {
      continue
    }

    entities.push({
      id: `effect:${effect.id}`,
      kind: 'effect',
      layer: 'effects',
      assetAlias: effectAssets[effect.kind],
      position: cloneVector(effect.position),
      anchor: CENTER_ANCHOR,
      heightOffset: effectHeightOffset(effect, progress),
      rotation: effect.rotation ?? 0,
      scale: effectScale(effect, progress),
      alpha: effectAlpha(effect, progress),
      tint: effectTint(effect),
      zIndex: effectZIndex(effect, progress),
    })
  }

  const cameraShake = cameraFeedbackOffset(activeEffects, nowMs)

  return {
    snapshotSeq: snapshot.snapshotSeq,
    tick: snapshot.tick,
    lifecycle: snapshot.lifecycle,
    bounds,
    camera: resolveGameRenderCamera(
      entities,
      bounds,
      viewport,
      options.localPlayerIds,
      options.cameraTarget,
      options.cameraSubjects,
      cameraShake,
    ),
    entities: entities.sort((left, right) => left.zIndex - right.zIndex || left.id.localeCompare(right.id)),
  }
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

function pixelsPerWorldUnitForCamera(camera: GameRenderCamera): number {
  return Math.max(1, camera.scale * GAME_RENDER_WORLD_UNIT_PX)
}

export function collectRenderEffectsFromEvents(
  events: SimulationEvent[],
  snapshot: SimulationSnapshot,
  nowMs: number,
): GameRenderEffect[] {
  const effects: GameRenderEffect[] = []

  for (const event of events) {
    if (event.kind === 'explosion') {
      const radius = event.radius ?? 1
      const position = eventPosition(event, snapshot)

      effects.push({
        id: `${event.seq}:explosion`,
        kind: 'explosion',
        position,
        startedAtMs: nowMs,
        durationMs: 420,
        scale: clamp(radius * 0.9, 0.9, 2.4),
        intensity: clamp(radius / 3, 0.5, 1.35),
      })
      effects.push({
        id: `${event.seq}:blast-ring`,
        kind: 'blast-ring',
        position,
        startedAtMs: nowMs,
        durationMs: 360,
        scale: clamp(radius * 2, 1.2, 7),
        intensity: clamp((event.knockbackImpulse ?? 0) / 120, 0.45, 1.25),
      })
      effects.push(...explosionBurstEffects(event, position, radius, nowMs))
      effects.push(...explosionImpulseEffects(event, snapshot, position, radius, nowMs))
    }

    if (event.kind === 'weapon-fired') {
      const player = event.playerId
        ? snapshot.players.find(candidate => candidate.id === event.playerId)
        : undefined
      const direction = normalizeVector(player?.aimDirection ?? { x: 1, y: 0 })
      const feedback = weaponFireFeedback(event.entityId)
      const origin = eventPosition(event, snapshot)
      const forwardOffset = weaponMuzzleForwardOffset(event.entityId)
      const effectCenterOffset = event.entityId === 'grenade'
        ? forwardOffset
        : forwardOffset + MUZZLE_FLASH_MODEL_HALF_LENGTH * feedback.scale
      const sideOffset = event.entityId === 'grenade' ? 0 : PLAYER_WEAPON_SIDE_OFFSET

      effects.push({
        id: `${event.seq}:muzzle-flash`,
        kind: 'muzzle-flash',
        position: {
          x: origin.x + direction.x * effectCenterOffset - direction.y * sideOffset,
          y: origin.y + direction.y * effectCenterOffset + direction.x * sideOffset,
        },
        heightOffset: weaponMuzzleFlashHeightOffset(event.entityId, feedback.scale),
        startedAtMs: nowMs,
        durationMs: feedback.durationMs,
        rotation: vectorAngle(direction),
        scale: feedback.scale,
        intensity: feedback.intensity,
        sourceEntityId: event.playerId ? `player:${event.playerId}` : undefined,
      })
    }

    if (event.kind === 'enemy-defeated') {
      effects.push({
        id: `${event.seq}:enemy-defeated`,
        kind: 'damage-spark',
        position: eventPosition(event, snapshot),
        startedAtMs: nowMs,
        durationMs: 280,
        scale: 0.82,
        intensity: 1,
        sourceEntityId: event.entityId ? `enemy:${event.entityId}` : undefined,
      })
    }

    if (event.kind === 'pickup-collected') {
      effects.push({
        id: `${event.seq}:pickup-collected`,
        kind: 'pickup-pulse',
        position: eventPosition(event, snapshot),
        startedAtMs: nowMs,
        durationMs: 260,
        scale: 0.7,
        intensity: 0.85,
        sourceEntityId: event.entityId ? `pickup:${event.entityId}` : undefined,
      })
    }

    if (event.kind === 'player-downed') {
      effects.push({
        id: `${event.seq}:player-downed`,
        kind: 'downed-pulse',
        position: eventPosition(event, snapshot),
        startedAtMs: nowMs,
        durationMs: 360,
        scale: 0.9,
        intensity: 1,
        sourceEntityId: event.playerId ? `player:${event.playerId}` : undefined,
      })
    }

    if (event.kind === 'player-revived') {
      effects.push({
        id: `${event.seq}:player-revived`,
        kind: 'revive-pulse',
        position: eventPosition(event, snapshot),
        startedAtMs: nowMs,
        durationMs: 380,
        scale: 1.35,
        intensity: 1,
      })
    }

    if (event.kind === 'breakable-destroyed') {
      const position = eventPosition(event, snapshot)

      effects.push({
        id: `${event.seq}:breakable-destroyed`,
        kind: 'damage-spark',
        position,
        startedAtMs: nowMs,
        durationMs: 300,
        scale: 0.76,
        intensity: 0.9,
        sourceEntityId: event.entityId ? `arena-object:${event.entityId}` : undefined,
      })
      effects.push(...breakableBurstEffects(event, position, nowMs))
    }
  }

  return effects
}

export function collectRenderEffectsFromSnapshots(
  previousSnapshot: SimulationSnapshot | null | undefined,
  snapshot: SimulationSnapshot,
  nowMs: number,
): GameRenderEffect[] {
  if (
    !previousSnapshot
    || snapshot.matchId !== previousSnapshot.matchId
    || snapshot.snapshotSeq <= previousSnapshot.snapshotSeq
  ) {
    return []
  }

  return [
    ...collectProjectileImpactEffects(previousSnapshot, snapshot, nowMs),
    ...collectDamageFeedbackEffects(previousSnapshot, snapshot, nowMs),
  ]
}

export function computeGameRenderBounds(snapshot: SimulationSnapshot): GameRenderBounds {
  const bounds = cloneBounds(DEFAULT_BOUNDS)

  includeSizedPoint(bounds, { x: 0, y: 0 }, {
    x: PLAYABLE_ARENA_HALF_EXTENT * 2,
    y: PLAYABLE_ARENA_HALF_EXTENT * 2,
  })

  for (const arenaObject of snapshot.arenaObjects) {
    includeSizedPoint(bounds, arenaObject.position, arenaObject.size)
  }

  for (const player of snapshot.players) {
    includeSizedPoint(bounds, player.position, { x: 1.4, y: 1.4 })
  }

  for (const enemy of snapshot.enemies) {
    includeSizedPoint(bounds, enemy.position, { x: 1.2, y: 1.2 })
  }

  for (const pickup of snapshot.pickups) {
    includeSizedPoint(bounds, pickup.position, { x: 0.8, y: 0.8 })
  }

  bounds.min.x -= 1.6
  bounds.min.y -= 1.6
  bounds.max.x += 1.6
  bounds.max.y += 1.6

  return bounds
}

export function resolveGameRenderCamera(
  entities: GameRenderEntity[],
  bounds: GameRenderBounds,
  viewport: GameRenderViewport,
  localPlayerIds: readonly SimulationPlayerId[] = ['player1'],
  cameraTarget?: SimulationVector,
  cameraSubjects?: readonly SimulationVector[],
  feedbackOffset: SimulationVector = { x: 0, y: 0 },
): GameRenderFrame['camera'] {
  const normalizedViewport = normalizeGameRenderViewport(viewport)
  const target = cameraTarget
    ? cloneVector(cameraTarget)
    : localPlayerIds
        .map(playerId => entities.find(entity => entity.id === `player:${playerId}`)?.position)
        .find(position => position !== undefined)
      ?? entities.find(entity => entity.kind === 'player')?.position
      ?? boundsCenter(bounds)
  const boundsDimensions = boundsSize(bounds)
  const fitScale = cameraScaleForWorldSize(boundsDimensions, normalizedViewport)
  const minimumScale = Math.min(CAMERA_MAX_SCALE, fitScale)
  const subjectScale = cameraSubjects && cameraSubjects.length > 0
    ? cameraScaleForSubjects(cameraSubjects, normalizedViewport)
    : fitScale
  const scale = clamp(subjectScale, minimumScale, CAMERA_MAX_SCALE)
  const position = addVectors(target, feedbackOffset)

  return {
    position: cameraSubjects && cameraSubjects.length > 0
      ? clampCameraPosition(position, bounds, normalizedViewport, scale)
      : position,
    scale,
    viewport: normalizedViewport,
  }
}

export function normalizeGameRenderViewport(viewport: GameRenderViewport): GameRenderViewport {
  return {
    width: Math.max(1, Math.round(viewport.width)),
    height: Math.max(1, Math.round(viewport.height)),
  }
}

function cameraScaleForSubjects(
  subjects: readonly SimulationVector[],
  viewport: GameRenderViewport,
): number {
  const subjectBounds = subjects.reduce<GameRenderBounds>((bounds, subject) => {
    includeSizedPoint(bounds, subject, { x: 0, y: 0 })
    return bounds
  }, {
    min: cloneVector(subjects[0]!),
    max: cloneVector(subjects[0]!),
  })
  const subjectSize = boundsSize(subjectBounds)

  return cameraScaleForWorldSize({
    x: subjectSize.x + CAMERA_SUBJECT_PADDING.x,
    y: subjectSize.y + CAMERA_SUBJECT_PADDING.y,
  }, viewport)
}

function cameraScaleForWorldSize(
  size: SimulationVector,
  viewport: GameRenderViewport,
): number {
  return Math.min(
    viewport.width / (Math.max(0.1, size.x) * GAME_RENDER_WORLD_UNIT_PX),
    viewport.height / (Math.max(0.1, size.y) * GAME_RENDER_WORLD_UNIT_PX),
  ) * CAMERA_FIT_MARGIN
}

function clampCameraPosition(
  position: SimulationVector,
  bounds: GameRenderBounds,
  viewport: GameRenderViewport,
  scale: number,
): SimulationVector {
  const halfWidth = viewport.width / (GAME_RENDER_WORLD_UNIT_PX * scale) / 2
  const halfHeight = viewport.height / (GAME_RENDER_WORLD_UNIT_PX * scale) / 2

  return {
    x: clampCameraAxis(position.x, bounds.min.x, bounds.max.x, halfWidth),
    y: clampCameraAxis(position.y, bounds.min.y, bounds.max.y, halfHeight),
  }
}

function clampCameraAxis(value: number, min: number, max: number, halfSize: number): number {
  if (max - min <= halfSize * 2) {
    return (min + max) / 2
  }

  return clamp(value, min + halfSize, max - halfSize)
}

function playerWeaponIndicatorAsset(weapon: SimulationWeaponKind): GameAssetAlias {
  switch (weapon) {
    case 'pistol':
      return GAME_ASSET_ALIASES.weaponPistol
    case 'shotgun':
      return GAME_ASSET_ALIASES.weaponShotgun
    case 'grenade':
      return GAME_ASSET_ALIASES.weaponGrenade
    case 'wall':
      return GAME_ASSET_ALIASES.arenaBuildableWall
    case 'barrel':
      return GAME_ASSET_ALIASES.breakablePlacedBarrel
  }
}

function arenaObjectAsset(arenaObject: SimulationArenaObjectState): GameAssetAlias {
  if (arenaObject.kind === 'wall' && arenaObject.id.includes('-wall-build-')) {
    return GAME_ASSET_ALIASES.arenaBuildableWall
  }

  if (arenaObject.kind === 'barrel' && arenaObject.id.includes('-barrel-build-')) {
    return GAME_ASSET_ALIASES.breakablePlacedBarrel
  }

  return arenaObjectAssets[arenaObject.kind]
}

function terrainTileEntities(): GameRenderEntity[] {
  const tileCount = Math.ceil(PLAYABLE_ARENA_HALF_EXTENT * 2 / TERRAIN_TILE_SIZE)
  const start = -PLAYABLE_ARENA_HALF_EXTENT + TERRAIN_TILE_SIZE / 2
  const entities: GameRenderEntity[] = []

  for (let y = 0; y < tileCount; y += 1) {
    for (let x = 0; x < tileCount; x += 1) {
      const hash = terrainTileHash(x, y)

      entities.push({
        id: `arena-floor:${x}:${y}`,
        kind: 'arena-floor',
        layer: 'ground',
        assetAlias: TERRAIN_TILE_ASSET_ALIASES[hash % TERRAIN_TILE_ASSET_ALIASES.length]!,
        position: {
          x: start + x * TERRAIN_TILE_SIZE,
          y: start + y * TERRAIN_TILE_SIZE,
        },
        anchor: CENTER_ANCHOR,
        rotation: ((hash >> 3) % 4) * Math.PI / 2,
        scale: 1,
        size: { x: TERRAIN_TILE_SIZE, y: TERRAIN_TILE_SIZE },
        alpha: 1,
        zIndex: -1000,
      })
    }
  }

  return entities
}

function terrainTileHash(x: number, y: number): number {
  let hash = 2166136261

  hash ^= x + 0x9e3779b9
  hash = Math.imul(hash, 16777619)
  hash ^= y + 0x85ebca6b
  hash = Math.imul(hash, 16777619)

  return hash >>> 0
}

function playerAssetAlias(playerId: SimulationPlayerId, facing: SimulationVector): GameAssetAlias {
  const localIndex = simulationPlayerIds.indexOf(playerId as typeof simulationPlayerIds[number])
  const baseAlias = playerSlotAssets[localIndex] ?? GAME_ASSET_ALIASES.playerGuest

  return gameDirectionalActorAssetAlias(baseAlias, actorDirection(facing))
}

function collectProjectileImpactEffects(
  previousSnapshot: SimulationSnapshot,
  snapshot: SimulationSnapshot,
  nowMs: number,
): GameRenderEffect[] {
  const currentProjectileIds = new Set(snapshot.projectiles.map(projectile => projectile.id))

  return previousSnapshot.projectiles
    .filter(projectile => !currentProjectileIds.has(projectile.id))
    .map(projectile => ({
      id: `${snapshot.snapshotSeq}:impact:${projectile.id}`,
      kind: 'impact-spark',
      position: cloneVector(projectile.position),
      startedAtMs: nowMs,
      durationMs: projectile.kind === 'grenade' ? 220 : 180,
      rotation: vectorAngle(projectile.velocity),
      scale: projectile.kind === 'grenade' ? 0.74 : 0.52,
      intensity: projectile.kind === 'grenade' ? 0.9 : 0.65,
      sourceEntityId: `projectile:${projectile.id}`,
    }))
}

function collectDamageFeedbackEffects(
  previousSnapshot: SimulationSnapshot,
  snapshot: SimulationSnapshot,
  nowMs: number,
): GameRenderEffect[] {
  const effects: GameRenderEffect[] = []
  const previousPlayers = new Map(previousSnapshot.players.map(player => [player.id, player]))
  const previousEnemies = new Map(previousSnapshot.enemies.map(enemy => [enemy.id, enemy]))
  const previousArenaObjects = new Map(previousSnapshot.arenaObjects.map(arenaObject => [arenaObject.id, arenaObject]))

  for (const player of snapshot.players) {
    const previous = previousPlayers.get(player.id)

    if (previous && player.health < previous.health) {
      effects.push(damageFeedbackEffect(
        `${snapshot.snapshotSeq}:damage:player:${player.id}`,
        `player:${player.id}`,
        player.position,
        nowMs,
        0.72,
      ))
    }
  }

  for (const enemy of snapshot.enemies) {
    const previous = previousEnemies.get(enemy.id)

    if (previous && enemy.health < previous.health) {
      effects.push(damageFeedbackEffect(
        `${snapshot.snapshotSeq}:damage:enemy:${enemy.id}`,
        `enemy:${enemy.id}`,
        enemy.position,
        nowMs,
        enemy.kind === 'brute' ? 0.95 : enemy.kind === 'runner' ? 0.68 : 0.76,
      ))
    }
  }

  for (const arenaObject of snapshot.arenaObjects) {
    const previous = previousArenaObjects.get(arenaObject.id)

    if (previous && arenaObject.health < previous.health) {
      effects.push(damageFeedbackEffect(
        `${snapshot.snapshotSeq}:damage:arena-object:${arenaObject.id}`,
        `arena-object:${arenaObject.id}`,
        arenaObject.position,
        nowMs,
        0.7,
      ))
    }
  }

  return effects
}

function explosionImpulseEffects(
  event: { seq: number, affectedEntityIds?: string[], knockbackImpulse?: number },
  snapshot: SimulationSnapshot,
  origin: SimulationVector,
  radius: number,
  nowMs: number,
): GameRenderEffect[] {
  const effects: GameRenderEffect[] = []
  const safeRadius = Math.max(0.1, radius)

  for (const entityId of (event.affectedEntityIds ?? []).slice(0, EXPLOSION_IMPULSE_EFFECT_LIMIT)) {
    const targetPosition = entityPositionById(snapshot, entityId)

    if (!targetPosition) {
      continue
    }

    const offset = subtractVectors(targetPosition, origin)
    const distance = Math.hypot(offset.x, offset.y)

    if (distance <= 0.001) {
      continue
    }

    const direction = scaleVector(offset, 1 / distance)
    const reach = Math.min(distance, safeRadius)

    effects.push({
      id: `${event.seq}:impulse:${entityId}`,
      kind: 'impulse-streak',
      position: {
        x: origin.x + direction.x * reach * 0.58,
        y: origin.y + direction.y * reach * 0.58,
      },
      startedAtMs: nowMs,
      durationMs: 260,
      rotation: vectorAngle(direction),
      scale: clamp(0.32 + reach / safeRadius * 0.5, 0.36, 0.9),
      intensity: clamp((event.knockbackImpulse ?? 0) / 120, 0.45, 1.15),
    })
  }

  return effects
}

function explosionBurstEffects(
  event: { seq: number },
  origin: SimulationVector,
  radius: number,
  nowMs: number,
): GameRenderEffect[] {
  const safeRadius = Math.max(0.1, radius)

  return Array.from({ length: EXPLOSION_BURST_EFFECT_COUNT }, (_, index) => {
    const angle = stableEntityPhase(`${event.seq}:explosion-burst`) + index * Math.PI * 2 / EXPLOSION_BURST_EFFECT_COUNT
    const direction = vectorFromAngle(angle)

    return {
      id: `${event.seq}:explosion-burst:${index}`,
      kind: 'spark-burst',
      position: {
        x: origin.x + direction.x * safeRadius * 0.32,
        y: origin.y + direction.y * safeRadius * 0.32,
      },
      startedAtMs: nowMs,
      durationMs: 340 + index * 20,
      rotation: angle,
      scale: clamp(0.28 + safeRadius * 0.05 + index * 0.03, 0.32, 0.58),
      intensity: 0.9,
    }
  })
}

function breakableBurstEffects(
  event: { seq: number, entityId?: string },
  origin: SimulationVector,
  nowMs: number,
): GameRenderEffect[] {
  return Array.from({ length: BREAKABLE_BURST_EFFECT_COUNT }, (_, index) => {
    const angle = stableEntityPhase(`${event.seq}:${event.entityId ?? 'breakable'}`) + index * Math.PI * 2 / BREAKABLE_BURST_EFFECT_COUNT

    return breakableBurstEffect(event.seq, index, origin, vectorFromAngle(angle), nowMs)
  })
}

function breakableBurstEffect(
  eventSeq: number,
  index: number,
  origin: SimulationVector,
  direction: SimulationVector,
  nowMs: number,
): GameRenderEffect {
  return {
    id: `${eventSeq}:spark-burst:${index}`,
    kind: 'spark-burst',
    position: {
      x: origin.x + direction.x * (0.32 + index * 0.05),
      y: origin.y + direction.y * (0.32 + index * 0.05),
    },
    startedAtMs: nowMs,
    durationMs: 320 + index * 24,
    rotation: vectorAngle(direction),
    scale: 0.24 + index * 0.04,
    intensity: 0.75,
  }
}

function damageFeedbackEffect(
  id: string,
  sourceEntityId: string,
  position: SimulationVector,
  nowMs: number,
  scale: number,
): GameRenderEffect {
  return {
    id,
    kind: 'damage-spark',
    position: cloneVector(position),
    startedAtMs: nowMs,
    durationMs: 180,
    scale,
    intensity: 0.8,
    sourceEntityId,
  }
}

function buildEntityFeedbackIndex(effects: GameRenderEffect[], nowMs: number): Map<string, number> {
  const feedbackByEntityId = new Map<string, number>()

  for (const effect of effects) {
    if (
      !effect.sourceEntityId
      || (effect.kind !== 'damage-spark' && effect.kind !== 'downed-pulse')
    ) {
      continue
    }

    const progress = effectProgress(effect, nowMs)

    if (progress === null) {
      continue
    }

    const strength = (1 - progress) * (effect.intensity ?? 1)
    feedbackByEntityId.set(
      effect.sourceEntityId,
      clamp((feedbackByEntityId.get(effect.sourceEntityId) ?? 0) + strength, 0, 1),
    )
  }

  return feedbackByEntityId
}

function effectProgress(effect: GameRenderEffect, nowMs: number): number | null {
  if (effect.durationMs <= 0) {
    return null
  }

  const ageMs = Math.max(0, nowMs - effect.startedAtMs)

  if (ageMs >= effect.durationMs) {
    return null
  }

  return clamp(ageMs / effect.durationMs, 0, 1)
}

function effectAlpha(effect: GameRenderEffect, progress: number): number {
  const fade = 1 - progress

  switch (effect.kind) {
    case 'blast-ring':
      return 0.46 * fade
    case 'spark-burst':
      return 0.82 * fade
    case 'impulse-streak':
      return 0.68 * fade
    case 'pickup-pulse':
      return 0.76 * fade
    case 'downed-pulse':
      return 0.88 * fade
    case 'revive-pulse':
      return 0.62 * fade
    case 'muzzle-flash':
      return fade
    case 'damage-spark':
    case 'explosion':
    case 'impact-spark':
      return fade
  }
}

function effectScale(effect: GameRenderEffect, progress: number): number {
  const baseScale = effect.scale ?? 0.58

  switch (effect.kind) {
    case 'blast-ring':
      return baseScale * (0.92 + progress * 0.12)
    case 'spark-burst':
      return baseScale * (1 - progress * 0.18)
    case 'explosion':
      return baseScale * (1 + progress * 0.28)
    case 'impulse-streak':
      return baseScale * (1 - progress * 0.25)
    case 'pickup-pulse':
    case 'downed-pulse':
    case 'revive-pulse':
      return baseScale * (1 + progress * 0.5)
    case 'muzzle-flash':
      return baseScale * (1 - progress * 0.25)
    case 'damage-spark':
    case 'impact-spark':
      return baseScale * (1 + progress * 0.18)
  }
}

function effectTint(effect: GameRenderEffect): number | undefined {
  switch (effect.kind) {
    case 'blast-ring':
      return 0xffb45c
    case 'damage-spark':
    case 'impact-spark':
      return 0xfff0a4
    case 'spark-burst':
      return 0xe3c08e
    case 'downed-pulse':
      return 0xffebe6
    case 'revive-pulse':
      return 0x9fffd0
    case 'impulse-streak':
      return 0xffd59a
    case 'muzzle-flash':
      return 0xfff2a8
    case 'pickup-pulse':
      return 0x9fffd0
    case 'explosion':
      return undefined
  }
}

function effectHeightOffset(effect: GameRenderEffect, progress: number): number {
  switch (effect.kind) {
    case 'spark-burst':
      return 0.12 + Math.sin(progress * Math.PI) * 0.34
    case 'muzzle-flash':
      return effect.heightOffset ?? weaponMuzzleFlashHeightOffset(undefined, effect.scale ?? 1)
    case 'damage-spark':
    case 'impact-spark':
    case 'impulse-streak':
      return 0.16
    case 'blast-ring':
    case 'downed-pulse':
    case 'explosion':
    case 'pickup-pulse':
    case 'revive-pulse':
      return 0
  }
}

function effectZIndex(effect: GameRenderEffect, progress: number): number {
  switch (effect.kind) {
    case 'blast-ring':
    case 'downed-pulse':
    case 'pickup-pulse':
    case 'revive-pulse':
      return uiDepth(effect.position, 8)
    case 'spark-burst':
      return worldDepth(effect.position, 16 + progress)
    case 'explosion':
      return worldDepth(effect.position, 24)
    case 'damage-spark':
    case 'impact-spark':
    case 'impulse-streak':
    case 'muzzle-flash':
      return worldDepth(effect.position, 28)
  }
}

function projectileHeightOffset(projectile: { kind: SimulationProjectileKind, ageTicks: number, lifetimeTicks: number }): number {
  if (projectile.kind === 'grenade') {
    const progress = projectileFuseProgress(projectile.ageTicks, projectile.lifetimeTicks)
    const bounce = Math.abs(Math.sin(progress * Math.PI * 5.5))
    const envelope = Math.max(0, 1 - progress)

    return 0.12 + bounce * envelope * 0.46
  }

  const barrelCenterHeight = projectile.kind === 'shotgun-pellet'
    ? WEAPON_BARREL_CENTER_HEIGHTS.shotgun
    : WEAPON_BARREL_CENTER_HEIGHTS.pistol

  return barrelCenterHeight - FIREARM_PROJECTILE_MODEL_CENTER_Y * FIREARM_PROJECTILE_MODEL_SCALE
}

function arenaObjectAnchor(arenaObject: SimulationArenaObjectState): SimulationVector {
  return arenaObject.kind === 'entrance' || arenaObject.kind === 'spawn'
    ? CENTER_ANCHOR
    : PROP_ANCHOR
}

function arenaObjectCastsShadow(arenaObject: SimulationArenaObjectState): boolean {
  return arenaObject.kind === 'barrel'
    || arenaObject.kind === 'crate'
    || arenaObject.kind === 'wall'
}

function arenaObjectShadowSize(arenaObject: SimulationArenaObjectState): SimulationVector {
  if (arenaObject.kind === 'wall') {
    return {
      x: Math.max(0.6, arenaObject.size.x * 0.94),
      y: Math.max(0.28, arenaObject.size.y * 0.46),
    }
  }

  return {
    x: Math.max(0.5, arenaObject.size.x * 0.82),
    y: Math.max(0.3, arenaObject.size.y * 0.44),
  }
}

function arenaObjectZIndex(
  arenaObject: SimulationArenaObjectState,
  position: SimulationVector,
): number {
  if (arenaObject.kind === 'entrance' || arenaObject.kind === 'spawn') {
    return worldDepth(position, 1)
  }

  return worldDepth({
    x: position.x,
    y: position.y + arenaObject.size.y * 0.5,
  }, 8)
}

function enemyShadowSize(enemy: SimulationEnemyState, scale: number): SimulationVector {
  switch (enemy.kind) {
    case 'brute':
      return { x: 0.82 * scale, y: 0.34 * scale }
    case 'runner':
      return { x: 0.56 * scale, y: 0.26 * scale }
    case 'zombie':
      return { x: 0.66 * scale, y: 0.3 * scale }
  }
}

function groundShadowEntity(
  id: string,
  position: SimulationVector,
  size: SimulationVector,
  alpha: number,
  zIndex: number,
): GameRenderEntity {
  return {
    id,
    kind: 'effect',
    layer: 'world',
    assetAlias: GAME_ASSET_ALIASES.effectGroundShadow,
    position,
    anchor: CENTER_ANCHOR,
    rotation: 0,
    scale: 1,
    size,
    alpha,
    tint: 0x000000,
    zIndex,
  }
}

function worldDepth(position: SimulationVector, offset = 0): number {
  return WORLD_DEPTH_BASE + position.y * WORLD_DEPTH_STEP + offset
}

function uiDepth(position: SimulationVector, offset = 0): number {
  return UI_DEPTH_BASE + position.y * WORLD_DEPTH_STEP + offset
}

function cameraFeedbackOffset(effects: GameRenderEffect[], nowMs: number): SimulationVector {
  let x = 0
  let y = 0

  for (const effect of effects) {
    const progress = effectProgress(effect, nowMs)

    if (progress === null) {
      continue
    }

    const amplitude = cameraFeedbackAmplitude(effect)

    if (amplitude === 0) {
      continue
    }

    const decay = 1 - progress
    const phase = stableEntityPhase(effect.id)

    x += Math.cos(phase + progress * 22) * amplitude * decay
    y += Math.sin(phase * 0.7 + progress * 26) * amplitude * decay
  }

  return {
    x: clamp(x, -0.22, 0.22),
    y: clamp(y, -0.22, 0.22),
  }
}

function cameraFeedbackAmplitude(effect: GameRenderEffect): number {
  switch (effect.kind) {
    case 'explosion':
      return 0.16 * (effect.intensity ?? 1)
    case 'downed-pulse':
      return 0.08 * (effect.intensity ?? 1)
    case 'damage-spark':
    case 'blast-ring':
    case 'spark-burst':
    case 'impact-spark':
    case 'impulse-streak':
    case 'muzzle-flash':
    case 'pickup-pulse':
    case 'revive-pulse':
      return 0
  }
}

function reviveProgressRatio(player: SimulationPlayerState): number {
  if (!player.revive) {
    return 0
  }

  return clamp(player.revive.progressTicks / Math.max(1, player.revive.requiredTicks), 0, 1)
}

function playerHealthRatio(player: SimulationPlayerState): number {
  return clamp(player.health / Math.max(1, player.maxHealth), 0, 1)
}

function playerAmmoRatio(player: SimulationPlayerState): number {
  const ammo = player.weapons[player.currentWeapon].ammo

  if (ammo === null) {
    return 1
  }

  return clamp(ammo / WEAPON_FULL_AMMO[player.currentWeapon], 0, 1)
}

function reviveMarkerTint(player: SimulationPlayerState): number {
  if (player.revive?.blockedByEnemyId) {
    return 0xff7a68
  }

  if (player.revive && player.revive.progressTicks > 0) {
    return 0xf4c95d
  }

  return 0xb9c7a7
}

function weaponFireFeedback(weapon: string | undefined): { durationMs: number, scale: number, intensity: number } {
  switch (weapon) {
    case 'shotgun':
      return { durationMs: 160, scale: 0.48, intensity: 1.15 }
    case 'grenade':
      return { durationMs: 210, scale: 0.6, intensity: 0.95 }
    case 'pistol':
    default:
      return { durationMs: 90, scale: 0.22, intensity: 0.45 }
  }
}

function weaponMuzzleForwardOffset(weapon: string | undefined): number {
  if (weapon && weapon in WEAPON_MUZZLE_FORWARD_OFFSETS) {
    return WEAPON_MUZZLE_FORWARD_OFFSETS[weapon as SimulationWeaponKind]
  }

  return WEAPON_MUZZLE_FORWARD_OFFSETS.pistol
}

function weaponMuzzleFlashHeightOffset(weapon: string | undefined, scale: number): number {
  const barrelCenterHeight =
    weapon && weapon in WEAPON_BARREL_CENTER_HEIGHTS
      ? WEAPON_BARREL_CENTER_HEIGHTS[weapon as SimulationWeaponKind]
      : WEAPON_BARREL_CENTER_HEIGHTS.pistol

  return barrelCenterHeight - MUZZLE_FLASH_MODEL_CENTER_Y * scale
}

function buildPreviousPositionIndex(snapshot: SimulationSnapshot): Map<string, SimulationVector> {
  const positions = new Map<string, SimulationVector>()

  for (const player of snapshot.players) {
    positions.set(`player:${player.id}`, player.position)
  }

  for (const enemy of snapshot.enemies) {
    positions.set(`enemy:${enemy.id}`, enemy.position)
  }

  for (const arenaObject of snapshot.arenaObjects) {
    positions.set(`arena-object:${arenaObject.id}`, arenaObject.position)
  }

  for (const projectile of snapshot.projectiles) {
    positions.set(`projectile:${projectile.id}`, projectile.position)
  }

  for (const pickup of snapshot.pickups) {
    positions.set(`pickup:${pickup.id}`, pickup.position)
  }

  return positions
}

function eventPosition(event: SimulationEvent, snapshot: SimulationSnapshot): SimulationVector {
  if ('position' in event && event.position) {
    return cloneVector(event.position)
  }

  if ('entityId' in event && event.entityId) {
    const entity =
      snapshot.enemies.find(candidate => candidate.id === event.entityId)
      ?? snapshot.arenaObjects.find(candidate => candidate.id === event.entityId)
      ?? snapshot.projectiles.find(candidate => candidate.id === event.entityId)
      ?? snapshot.pickups.find(candidate => candidate.id === event.entityId)

    if (entity) {
      return cloneVector(entity.position)
    }
  }

  if ('playerId' in event && event.playerId) {
    const player = snapshot.players.find(candidate => candidate.id === event.playerId)

    if (player) {
      return cloneVector(player.position)
    }
  }

  return boundsCenter(computeGameRenderBounds(snapshot))
}

function entityPositionById(snapshot: SimulationSnapshot, entityId: string): SimulationVector | null {
  const entity =
    snapshot.players.find(candidate => candidate.id === entityId)
    ?? snapshot.enemies.find(candidate => candidate.id === entityId)
    ?? snapshot.arenaObjects.find(candidate => candidate.id === entityId)
    ?? snapshot.projectiles.find(candidate => candidate.id === entityId)
    ?? snapshot.pickups.find(candidate => candidate.id === entityId)

  return entity ? cloneVector(entity.position) : null
}

function interpolatePosition(
  previousPosition: SimulationVector | undefined,
  position: SimulationVector,
  alpha: number,
): SimulationVector {
  if (!previousPosition) {
    return cloneVector(position)
  }

  return {
    x: previousPosition.x + (position.x - previousPosition.x) * alpha,
    y: previousPosition.y + (position.y - previousPosition.y) * alpha,
  }
}

function boundsCenter(bounds: GameRenderBounds): SimulationVector {
  return {
    x: (bounds.min.x + bounds.max.x) / 2,
    y: (bounds.min.y + bounds.max.y) / 2,
  }
}

function boundsSize(bounds: GameRenderBounds): SimulationVector {
  return {
    x: bounds.max.x - bounds.min.x,
    y: bounds.max.y - bounds.min.y,
  }
}

function includeSizedPoint(
  bounds: GameRenderBounds,
  position: SimulationVector,
  size: SimulationVector,
): void {
  bounds.min.x = Math.min(bounds.min.x, position.x - size.x / 2)
  bounds.min.y = Math.min(bounds.min.y, position.y - size.y / 2)
  bounds.max.x = Math.max(bounds.max.x, position.x + size.x / 2)
  bounds.max.y = Math.max(bounds.max.y, position.y + size.y / 2)
}

function vectorAngle(vector: SimulationVector): number {
  if (vector.x === 0 && vector.y === 0) {
    return 0
  }

  return Math.atan2(vector.y, vector.x)
}

function enemyFacingVector(
  enemy: SimulationEnemyState,
  enemyPosition: SimulationVector,
  targetPosition: SimulationVector | undefined,
): SimulationVector {
  if (targetPosition) {
    return {
      x: targetPosition.x - enemyPosition.x,
      y: targetPosition.y - enemyPosition.y,
    }
  }

  return nonZeroVector(enemy.velocity) ?? enemy.knockbackVelocity
}

function enemyScale(enemy: SimulationEnemyState, nowMs: number): number {
  const baseScale = enemy.kind === 'brute' ? 1.5 : enemy.kind === 'runner' ? 1.16 : 1.28

  if (enemy.status !== 'active' || !nonZeroVector(enemy.velocity)) {
    return baseScale
  }

  const step = Math.sin(nowMs / 120 + stableEntityPhase(enemy.id)) * (enemy.kind === 'brute' ? 0.02 : 0.03)

  return baseScale + step
}

function enemyAnimationState(
  enemy: SimulationEnemyState,
  nowMs: number,
): { state: GameRenderAnimationState, phase: number } {
  const attackPhase = enemyAttackAnimationPhase(enemy)

  if (attackPhase !== null) {
    return { state: 'attack', phase: attackPhase }
  }

  if (enemy.status === 'active' && nonZeroVector(enemy.velocity)) {
    return { state: 'walk', phase: cyclePhase(nowMs / 420 + stableEntityPhase(enemy.id)) }
  }

  return { state: 'idle', phase: cyclePhase(nowMs / 1300 + stableEntityPhase(enemy.id)) }
}

function enemyAttackAnimationPhase(enemy: SimulationEnemyState): number | null {
  if (
    enemy.status !== 'active'
    || !enemy.targetPlayerId
    || enemy.attackCooldownTicks <= 0
  ) {
    return null
  }

  const elapsedTicks = enemy.attackCooldownTicks - enemy.attackCooldownTicksRemaining

  if (elapsedTicks < 0 || elapsedTicks > ENEMY_ATTACK_ANIMATION_TICKS) {
    return null
  }

  return clamp(elapsedTicks / ENEMY_ATTACK_ANIMATION_TICKS, 0, 1)
}

function cyclePhase(value: number): number {
  return value - Math.floor(value)
}

function enemyAssetAlias(
  enemy: SimulationEnemyState,
  enemyPosition: SimulationVector,
  targetPosition: SimulationVector | undefined,
): GameAssetAlias {
  const direction = actorDirection(enemyFacingVector(enemy, enemyPosition, targetPosition))

  switch (enemy.kind) {
    case 'brute':
      return gameDirectionalActorAssetAlias(GAME_ASSET_ALIASES.enemyBrute, direction)
    case 'runner':
      return gameDirectionalActorAssetAlias(GAME_ASSET_ALIASES.enemyRunner, direction)
    case 'zombie':
      return gameDirectionalActorAssetAlias(GAME_ASSET_ALIASES.enemyZombie, direction)
  }
}

function actorDirection(vector: SimulationVector): GameActorDirection {
  if (vector.x === 0 && vector.y === 0) {
    return 'east'
  }

  const directions: readonly GameActorDirection[] = [
    'east',
    'southeast',
    'south',
    'southwest',
    'west',
    'northwest',
    'north',
    'northeast',
  ]
  const degrees = (Math.atan2(vector.y, vector.x) * 180 / Math.PI + 360) % 360

  return directions[Math.round(degrees / 45) % directions.length]!
}

function enemyTint(
  enemy: SimulationEnemyState,
  spawnProgress: number | null,
  damageFeedback: number,
): number | undefined {
  if (damageFeedback > 0) {
    return 0xffe0a3
  }

  return spawningEnemyTint(spawnProgress)
}

function spawningEnemyProgress(enemy: SimulationEnemyState, tick: number): number | null {
  if (
    enemy.status !== 'spawning'
    || enemy.spawnStartedTick === null
    || enemy.spawnActivationTick === null
  ) {
    return null
  }

  return clamp(
    (tick - enemy.spawnStartedTick) / Math.max(1, enemy.spawnActivationTick - enemy.spawnStartedTick),
    0,
    1,
  )
}

function emergedEnemyProgress(enemy: SimulationEnemyState, tick: number): number | null {
  if (enemy.status !== 'active' || enemy.spawnActivationTick === null) {
    return null
  }

  const activeTicks = tick - enemy.spawnActivationTick

  if (activeTicks < 0 || activeTicks >= ENEMY_SPAWN_EMERGENCE_TICKS) {
    return null
  }

  return clamp(activeTicks / ENEMY_SPAWN_EMERGENCE_TICKS, 0, 1)
}

function spawningEnemyScale(progress: number | null): number {
  return progress === null ? 1 : 0.72 + progress * 0.28
}

function spawningEnemyAlpha(progress: number | null): number {
  return progress === null ? 1 : 0.38 + progress * 0.42
}

function spawningEnemyTint(progress: number | null): number | undefined {
  return progress === null ? undefined : 0xff7a86
}

function spawnPulse(id: string, nowMs: number): number {
  return (Math.sin(nowMs / 95 + stableEntityPhase(id)) + 1) / 2
}

function projectileFuseProgress(ageTicks: number, lifetimeTicks: number): number {
  return clamp(ageTicks / Math.max(1, lifetimeTicks), 0, 1)
}
