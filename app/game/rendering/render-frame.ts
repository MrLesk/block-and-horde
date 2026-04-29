import { GAME_ASSET_ALIASES, type GameAssetAlias } from '../assets/manifest'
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
  SimulationWeaponDefinitionSnapshot,
  SimulationWeaponKind,
} from '../simulation'
import type {
  GameRenderBounds,
  GameRenderEffect,
  GameRenderEntity,
  GameRenderFrame,
  GameRenderFrameOptions,
  GameRenderViewport,
} from './types'

export const GAME_RENDER_WORLD_UNIT_PX = 64

const CAMERA_MAX_SCALE = 0.82
const CAMERA_FIT_MARGIN = 0.92
const CAMERA_SUBJECT_PADDING: SimulationVector = { x: 12, y: 8.4 }

const DEFAULT_BOUNDS: GameRenderBounds = {
  min: { x: -10, y: -6 },
  max: { x: 10, y: 6 },
}

const ENEMY_SPAWN_EMERGENCE_TICKS = 18
const DEBRIS_BURST_EFFECT_COUNT = 4
const EXPLOSION_DEBRIS_EFFECT_COUNT = 4
const EXPLOSION_IMPULSE_EFFECT_LIMIT = 8
const WORLD_DEPTH_BASE = 1000
const WORLD_DEPTH_STEP = 10
const UI_DEPTH_BASE = 3000

const CENTER_ANCHOR: SimulationVector = { x: 0.5, y: 0.5 }
const FOOT_ANCHOR: SimulationVector = { x: 0.5, y: 0.84 }
const PROP_ANCHOR: SimulationVector = { x: 0.5, y: 0.76 }
const PICKUP_ANCHOR: SimulationVector = { x: 0.5, y: 0.74 }
const PLAYER_HEALTH_BAR_HEIGHT = 1.86

const arenaObjectAssets: Record<SimulationArenaObjectKind, GameAssetAlias> = {
  barrel: GAME_ASSET_ALIASES.breakableBarrel,
  crate: GAME_ASSET_ALIASES.breakableCrate,
  debris: GAME_ASSET_ALIASES.breakableDebris,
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
  'blast-ring': GAME_ASSET_ALIASES.uiWaveMarker,
  explosion: GAME_ASSET_ALIASES.effectExplosionCore,
  'damage-spark': GAME_ASSET_ALIASES.effectHitSpark,
  'debris-burst': GAME_ASSET_ALIASES.breakableDebris,
  'downed-pulse': GAME_ASSET_ALIASES.effectHitSpark,
  'impact-spark': GAME_ASSET_ALIASES.effectHitSpark,
  'impulse-streak': GAME_ASSET_ALIASES.effectHitSpark,
  'muzzle-flash': GAME_ASSET_ALIASES.effectHitSpark,
  'pickup-pulse': GAME_ASSET_ALIASES.effectHitSpark,
  'revive-pulse': GAME_ASSET_ALIASES.uiWaveMarker,
}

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
  const kickByEntityId = buildPlayerKickIndex(activeEffects, nowMs)
  const entities: GameRenderEntity[] = []
  const interpolate = (key: string, position: SimulationVector) =>
    interpolatePosition(previousByKey.get(key), position, alpha)
  const localPlayerIds = new Set<SimulationPlayerId>(options.localPlayerIds ?? ['player1'])
  const playerPositionsById = new Map(snapshot.players.map(player => [
    player.id,
    interpolate(`player:${player.id}`, player.position),
  ]))

  const bounds = computeGameRenderBounds(snapshot)

  entities.push({
    id: 'arena-floor',
    kind: 'arena-floor',
    layer: 'ground',
      assetAlias: GAME_ASSET_ALIASES.arenaFloorTile,
      position: boundsCenter(bounds),
      anchor: CENTER_ANCHOR,
      rotation: 0,
      scale: 1,
    size: boundsSize(bounds),
    alpha: 1,
    zIndex: 0,
  })

  for (const arenaObject of snapshot.arenaObjects) {
    if (arenaObject.status === 'destroyed') {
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
        arenaObject.kind === 'debris' ? 0.18 : 0.28,
        zIndex - 2,
      ))
    }

    entities.push({
      id: entityId,
      kind: 'arena-object',
      layer: 'world',
      assetAlias: arenaObjectAssets[arenaObject.kind],
      position: objectPosition,
      anchor: arenaObjectAnchor(arenaObject),
      rotation: arenaObjectRotation(arenaObject),
      scale: 1,
      size: objectSize,
      alpha: arenaObject.kind === 'debris' ? 0.92 : arenaObject.solid ? 1 : 0.88,
      tint: damageFeedback > 0 ? 0xffef9f : arenaObject.kind === 'debris' ? 0xd9c097 : undefined,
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
      { x: 0.62, y: 0.32 },
      0.18,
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
      scale: 0.8,
      alpha: 1,
      zIndex,
    })
  }

  for (const projectile of snapshot.projectiles) {
    const projectilePosition = interpolate(`projectile:${projectile.id}`, projectile.position)
    const projectileHeight = projectileHeightOffset(projectile)
    const projectileZIndex = worldDepth(projectilePosition, 18)

    entities.push(groundShadowEntity(
      `shadow:projectile:${projectile.id}`,
      projectilePosition,
      projectile.kind === 'grenade' ? { x: 0.34, y: 0.2 } : { x: 0.22, y: 0.12 },
      projectile.kind === 'grenade' ? 0.2 : 0.12,
      projectileZIndex - 3,
    ))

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

    entities.push({
      id: `effect:projectile-trail:${projectile.id}`,
      kind: 'effect',
      layer: 'effects',
      assetAlias: GAME_ASSET_ALIASES.effectHitSpark,
      position: {
        x: projectilePosition.x - normalizeVector(projectile.velocity).x * 0.32,
        y: projectilePosition.y - normalizeVector(projectile.velocity).y * 0.32,
      },
      anchor: CENTER_ANCHOR,
      heightOffset: projectileHeight * 0.82,
      rotation: vectorAngle(projectile.velocity),
      scale: 0.34,
      alpha: 0.72,
      zIndex: projectileZIndex + 1,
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
      assetAlias: enemyAssetAlias(enemy),
      position: enemyPosition,
      anchor: FOOT_ANCHOR,
      rotation: enemyRotation(enemy, enemyPosition, targetPosition),
      scale: enemyVisualScale,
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

  for (const player of snapshot.players) {
    const entityId = `player:${player.id}`
    const playerPosition = interpolate(`player:${player.id}`, player.position)
    const playerVisualPosition = addVectors(playerPosition, kickByEntityId.get(entityId) ?? { x: 0, y: 0 })
    const damageFeedback = feedbackByEntityId.get(entityId) ?? 0
    const markerOffset = normalizeVector(player.aimDirection)
    const isLocalPlayer = localPlayerIds.has(player.id)
    const weaponDefinition = snapshot.weaponDefinitions[player.currentWeapon]
    const reticleDistance = isLocalPlayer ? weaponDefinition.aimCueDistance : 0.88
    const playerScale = 1.46 + damageFeedback * 0.05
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
      assetAlias: player.id === 'player1' ? GAME_ASSET_ALIASES.playerHost : GAME_ASSET_ALIASES.playerGuest,
      position: playerVisualPosition,
      anchor: FOOT_ANCHOR,
      rotation: vectorAngle(player.aimDirection),
      scale: playerScale,
      alpha: player.status === 'down' ? 0.62 : 1,
      tint: damageFeedback > 0 ? 0xfff4d8 : undefined,
      zIndex: playerZIndex,
    })

    if (player.status === 'alive') {
      entities.push({
        id: `ui:health:${player.id}`,
        kind: 'ui-marker',
        layer: 'ui',
        assetAlias: GAME_ASSET_ALIASES.uiInteractMarker,
        position: playerVisualPosition,
        anchor: CENTER_ANCHOR,
        heightOffset: PLAYER_HEALTH_BAR_HEIGHT,
        rotation: 0,
        scale: 1,
        progress: playerHealthRatio(player),
        alpha: 0.96,
        zIndex: uiDepth(playerVisualPosition, 34),
      })
    }

    if (isLocalPlayer && player.status === 'alive') {
      entities.push(...weaponAimCueEntities(player, playerPosition, markerOffset, weaponDefinition))
    }
    else {
      entities.push({
        id: `ui:aim:${player.id}`,
        kind: 'ui-marker',
        layer: 'ui',
        assetAlias: GAME_ASSET_ALIASES.uiAimReticle,
        position: {
          x: playerPosition.x + markerOffset.x * reticleDistance,
          y: playerPosition.y + markerOffset.y * reticleDistance,
        },
        anchor: CENTER_ANCHOR,
        rotation: 0,
        scale: 0.46,
        alpha: player.status === 'alive' ? 1 : 0.35,
        zIndex: uiDepth(playerPosition, 22),
      })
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
      effects.push(...explosionDebrisEffects(event, position, radius, nowMs))
      effects.push(...explosionImpulseEffects(event, snapshot, position, radius, nowMs))
    }

    if (event.kind === 'weapon-fired') {
      const player = event.playerId
        ? snapshot.players.find(candidate => candidate.id === event.playerId)
        : undefined
      const direction = normalizeVector(player?.aimDirection ?? { x: 1, y: 0 })
      const feedback = weaponFireFeedback(event.entityId)
      const origin = eventPosition(event, snapshot)

      effects.push({
        id: `${event.seq}:muzzle-flash`,
        kind: 'muzzle-flash',
        position: {
          x: origin.x + direction.x * 0.72,
          y: origin.y + direction.y * 0.72,
        },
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
      effects.push(...breakableDebrisBurstEffects(event, snapshot, position, nowMs))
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

  for (const projectile of snapshot.projectiles) {
    includeSizedPoint(bounds, projectile.position, { x: 0.6, y: 0.6 })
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

function weaponAimCueEntities(
  player: SimulationPlayerState,
  position: SimulationVector,
  direction: SimulationVector,
  definition: SimulationWeaponDefinitionSnapshot,
): GameRenderEntity[] {
  switch (player.currentWeapon) {
    case 'pistol':
      return pistolAimCueEntities(player, position, direction, definition)
    case 'shotgun':
      return shotgunSpreadCueEntities(player, position, direction, definition)
    case 'grenade':
      return grenadeArcCueEntities(player, position, direction, definition)
  }
}

function pistolAimCueEntities(
  player: SimulationPlayerState,
  position: SimulationVector,
  direction: SimulationVector,
  definition: SimulationWeaponDefinitionSnapshot,
): GameRenderEntity[] {
  return [
    {
      id: `ui:aim-pistol:${player.id}`,
      kind: 'ui-marker',
      layer: 'ui',
      assetAlias: GAME_ASSET_ALIASES.uiAimReticle,
      position: addVectors(position, scaleVector(direction, definition.aimCueDistance)),
      anchor: CENTER_ANCHOR,
      rotation: 0,
      scale: weaponReticleScale(player.currentWeapon),
      alpha: 1,
      tint: weaponReticleTint(player.currentWeapon),
      zIndex: uiDepth(position, 22),
    },
  ]
}

function shotgunSpreadCueEntities(
  player: SimulationPlayerState,
  position: SimulationVector,
  direction: SimulationVector,
  definition: SimulationWeaponDefinitionSnapshot,
): GameRenderEntity[] {
  const spreadMarkers: GameRenderEntity[] = definition.spreadAngles.flatMap((angle, index) => {
    const spreadDirection = rotateVector(direction, angle)
    const centerPellet = Math.abs(angle) < 0.001

    if (centerPellet) {
      return []
    }

    return {
      id: `ui:aim-spread:${player.id}:${index}`,
      kind: 'ui-marker',
      layer: 'ui',
      assetAlias: GAME_ASSET_ALIASES.uiWaveMarker,
      position: addVectors(position, scaleVector(spreadDirection, definition.aimCueDistance)),
      anchor: CENTER_ANCHOR,
      rotation: 0,
      scale: 0.2,
      alpha: 0.5,
      tint: weaponReticleTint(player.currentWeapon),
      zIndex: uiDepth(position, 22 + index * 0.001),
    }
  })

  return [
    {
      id: `ui:aim-spread-anchor:${player.id}`,
      kind: 'ui-marker',
      layer: 'ui',
      assetAlias: GAME_ASSET_ALIASES.uiWaveMarker,
      position: addVectors(position, scaleVector(direction, definition.aimCueDistance * 0.5)),
      anchor: CENTER_ANCHOR,
      rotation: 0,
      scale: 0.24,
      alpha: 0.22,
      tint: weaponReticleTint(player.currentWeapon),
      zIndex: uiDepth(position, 21.5),
    },
    ...spreadMarkers,
  ]
}

function grenadeArcCueEntities(
  player: SimulationPlayerState,
  position: SimulationVector,
  direction: SimulationVector,
  definition: SimulationWeaponDefinitionSnapshot,
): GameRenderEntity[] {
  const perpendicular = { x: -direction.y, y: direction.x }
  const markers: GameRenderEntity[] = []

  for (let index = 1; index <= 3; index += 1) {
    const progress = index / 4
    const forward = scaleVector(direction, definition.aimCueDistance * progress)
    const lift = scaleVector(perpendicular, Math.sin(progress * Math.PI) * 0.34)
    markers.push({
      id: `ui:aim-arc:${player.id}:${index}`,
      kind: 'ui-marker',
      layer: 'ui',
      assetAlias: GAME_ASSET_ALIASES.uiWaveMarker,
      position: addVectors(position, addVectors(forward, lift)),
      anchor: CENTER_ANCHOR,
      rotation: 0,
      scale: 0.18 + progress * 0.1,
      alpha: 0.66 - progress * 0.14,
      tint: weaponReticleTint(player.currentWeapon),
      zIndex: uiDepth(position, 22 + index * 0.001),
    })
  }

  if (definition.blastRadius !== null) {
    const landingPosition = addVectors(position, scaleVector(direction, definition.aimCueDistance))

    markers.push({
      id: `ui:aim-blast:${player.id}`,
      kind: 'ui-marker',
      layer: 'ui',
      assetAlias: GAME_ASSET_ALIASES.uiWaveMarker,
      position: landingPosition,
      anchor: CENTER_ANCHOR,
      rotation: 0,
      scale: definition.blastRadius * 2,
      alpha: 0.14,
      tint: weaponReticleTint(player.currentWeapon),
      zIndex: uiDepth(position, 21),
    })
    markers.push({
      id: `ui:aim-landing:${player.id}`,
      kind: 'ui-marker',
      layer: 'ui',
      assetAlias: GAME_ASSET_ALIASES.effectExplosionCore,
      position: landingPosition,
      anchor: CENTER_ANCHOR,
      rotation: 0,
      scale: 0.36,
      alpha: 0.42,
      tint: weaponReticleTint(player.currentWeapon),
      zIndex: uiDepth(position, 22.5),
    })
  }

  return markers
}

function weaponReticleScale(weapon: SimulationWeaponKind): number {
  switch (weapon) {
    case 'pistol':
      return 0.42
    case 'shotgun':
      return 0.48
    case 'grenade':
      return 0.5
  }
}

function weaponReticleTint(weapon: SimulationWeaponKind): number {
  switch (weapon) {
    case 'pistol':
      return 0x67d8ff
    case 'shotgun':
      return 0xf4c95d
    case 'grenade':
      return 0xffb45c
  }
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

function explosionDebrisEffects(
  event: { seq: number },
  origin: SimulationVector,
  radius: number,
  nowMs: number,
): GameRenderEffect[] {
  const safeRadius = Math.max(0.1, radius)

  return Array.from({ length: EXPLOSION_DEBRIS_EFFECT_COUNT }, (_, index) => {
    const angle = stableEntityPhase(`${event.seq}:explosion-debris`) + index * Math.PI * 2 / EXPLOSION_DEBRIS_EFFECT_COUNT
    const direction = vectorFromAngle(angle)

    return {
      id: `${event.seq}:explosion-debris:${index}`,
      kind: 'debris-burst',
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

function breakableDebrisBurstEffects(
  event: { seq: number, entityId?: string, spawnedEntityIds?: string[] },
  snapshot: SimulationSnapshot,
  origin: SimulationVector,
  nowMs: number,
): GameRenderEffect[] {
  const debris = (event.spawnedEntityIds ?? [])
    .map(entityId => snapshot.arenaObjects.find(arenaObject =>
      arenaObject.id === entityId && arenaObject.kind === 'debris',
    ))
    .filter((arenaObject): arenaObject is SimulationArenaObjectState => Boolean(arenaObject))
    .slice(0, DEBRIS_BURST_EFFECT_COUNT)

  if (debris.length > 0) {
    return debris.map((arenaObject, index) => {
      const offset = subtractVectors(arenaObject.position, origin)
      const fallback = vectorFromAngle(stableEntityPhase(`${event.seq}:${arenaObject.id}`))
      const direction = nonZeroVector(offset) ? normalizeVector(offset) : fallback

      return debrisBurstEffect(event.seq, index, origin, direction, nowMs)
    })
  }

  return Array.from({ length: DEBRIS_BURST_EFFECT_COUNT }, (_, index) => {
    const angle = stableEntityPhase(`${event.seq}:${event.entityId ?? 'breakable'}`) + index * Math.PI * 2 / DEBRIS_BURST_EFFECT_COUNT

    return debrisBurstEffect(event.seq, index, origin, vectorFromAngle(angle), nowMs)
  })
}

function debrisBurstEffect(
  eventSeq: number,
  index: number,
  origin: SimulationVector,
  direction: SimulationVector,
  nowMs: number,
): GameRenderEffect {
  return {
    id: `${eventSeq}:debris-burst:${index}`,
    kind: 'debris-burst',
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

function buildPlayerKickIndex(effects: GameRenderEffect[], nowMs: number): Map<string, SimulationVector> {
  const kickByEntityId = new Map<string, SimulationVector>()

  for (const effect of effects) {
    if (!effect.sourceEntityId || effect.kind !== 'muzzle-flash') {
      continue
    }

    const progress = effectProgress(effect, nowMs)

    if (progress === null) {
      continue
    }

    const direction = vectorFromAngle(effect.rotation ?? 0)
    const distance = clamp(0.12 * (effect.intensity ?? 1) * (1 - progress), 0, 0.16)
    const currentKick = kickByEntityId.get(effect.sourceEntityId) ?? { x: 0, y: 0 }

    kickByEntityId.set(effect.sourceEntityId, {
      x: currentKick.x - direction.x * distance,
      y: currentKick.y - direction.y * distance,
    })
  }

  return kickByEntityId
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
    case 'debris-burst':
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
    case 'debris-burst':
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
    case 'debris-burst':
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
    case 'debris-burst':
      return 0.12 + Math.sin(progress * Math.PI) * 0.34
    case 'muzzle-flash':
      return 0.22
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
    case 'debris-burst':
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

    return 0.24 + Math.sin(progress * Math.PI) * 0.46
  }

  return projectile.kind === 'shotgun-pellet' ? 0.1 : 0.14
}

function arenaObjectAnchor(arenaObject: SimulationArenaObjectState): SimulationVector {
  return arenaObject.kind === 'entrance' || arenaObject.kind === 'spawn'
    ? CENTER_ANCHOR
    : PROP_ANCHOR
}

function arenaObjectCastsShadow(arenaObject: SimulationArenaObjectState): boolean {
  return arenaObject.kind === 'barrel'
    || arenaObject.kind === 'crate'
    || arenaObject.kind === 'debris'
    || arenaObject.kind === 'wall'
}

function arenaObjectShadowSize(arenaObject: SimulationArenaObjectState): SimulationVector {
  if (arenaObject.kind === 'wall') {
    return {
      x: Math.max(0.6, arenaObject.size.x * 0.94),
      y: Math.max(0.28, arenaObject.size.y * 0.46),
    }
  }

  if (arenaObject.kind === 'debris') {
    return {
      x: Math.max(0.16, arenaObject.size.x * 0.9),
      y: Math.max(0.1, arenaObject.size.y * 0.6),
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
  }, arenaObject.kind === 'debris' ? 4 : 8)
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
    case 'debris-burst':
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
      return { durationMs: 190, scale: 0.68, intensity: 1.25 }
    case 'grenade':
      return { durationMs: 210, scale: 0.6, intensity: 0.95 }
    case 'pistol':
    default:
      return { durationMs: 140, scale: 0.5, intensity: 0.65 }
  }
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

function arenaObjectRotation(arenaObject: SimulationArenaObjectState): number {
  if (arenaObject.kind !== 'debris') {
    return 0
  }

  const velocity = nonZeroVector(arenaObject.velocity)

  return (velocity ? vectorAngle(velocity) : stableEntityPhase(arenaObject.id))
    + (arenaObject.position.x + arenaObject.position.y) * 0.12
}

function enemyRotation(
  enemy: SimulationEnemyState,
  enemyPosition: SimulationVector,
  targetPosition: SimulationVector | undefined,
): number {
  const pursuit = nonZeroVector(enemy.velocity)

  if (pursuit) {
    return vectorAngle(pursuit)
  }

  if (targetPosition) {
    return vectorAngle({
      x: targetPosition.x - enemyPosition.x,
      y: targetPosition.y - enemyPosition.y,
    })
  }

  return vectorAngle(enemy.knockbackVelocity)
}

function enemyScale(enemy: SimulationEnemyState, nowMs: number): number {
  const baseScale = enemy.kind === 'brute' ? 1.5 : enemy.kind === 'runner' ? 1.16 : 1.28

  if (enemy.status !== 'active' || !nonZeroVector(enemy.velocity)) {
    return baseScale
  }

  const step = Math.sin(nowMs / 120 + stableEntityPhase(enemy.id)) * (enemy.kind === 'brute' ? 0.02 : 0.03)

  return baseScale + step
}

function enemyAssetAlias(enemy: SimulationEnemyState): GameAssetAlias {
  return enemy.kind === 'brute' ? GAME_ASSET_ALIASES.enemyBrute : GAME_ASSET_ALIASES.enemyZombie
}

function enemyTint(
  enemy: SimulationEnemyState,
  spawnProgress: number | null,
  damageFeedback: number,
): number | undefined {
  if (damageFeedback > 0) {
    return 0xffe0a3
  }

  return spawningEnemyTint(spawnProgress) ?? (enemy.kind === 'runner' ? 0xffb45c : undefined)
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

function nonZeroVector(vector: SimulationVector): SimulationVector | null {
  return Math.hypot(vector.x, vector.y) > 0.001 ? vector : null
}

function stableEntityPhase(id: string): number {
  let hash = 0

  for (let index = 0; index < id.length; index += 1) {
    hash += id.charCodeAt(index)
  }

  return hash
}

function normalizeVector(vector: SimulationVector): SimulationVector {
  const length = Math.hypot(vector.x, vector.y)

  if (length === 0) {
    return { x: 0, y: 0 }
  }

  return {
    x: vector.x / length,
    y: vector.y / length,
  }
}

function vectorFromAngle(angle: number): SimulationVector {
  return {
    x: Math.cos(angle),
    y: Math.sin(angle),
  }
}

function rotateVector(vector: SimulationVector, radians: number): SimulationVector {
  const sin = Math.sin(radians)
  const cos = Math.cos(radians)

  return {
    x: vector.x * cos - vector.y * sin,
    y: vector.x * sin + vector.y * cos,
  }
}

function addVectors(left: SimulationVector, right: SimulationVector): SimulationVector {
  return {
    x: left.x + right.x,
    y: left.y + right.y,
  }
}

function subtractVectors(left: SimulationVector, right: SimulationVector): SimulationVector {
  return {
    x: left.x - right.x,
    y: left.y - right.y,
  }
}

function scaleVector(vector: SimulationVector, scale: number): SimulationVector {
  return {
    x: vector.x * scale,
    y: vector.y * scale,
  }
}

function cloneVector(vector: SimulationVector): SimulationVector {
  return {
    x: vector.x,
    y: vector.y,
  }
}

function cloneBounds(bounds: GameRenderBounds): GameRenderBounds {
  return {
    min: cloneVector(bounds.min),
    max: cloneVector(bounds.max),
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
