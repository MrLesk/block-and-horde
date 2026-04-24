import { GAME_ASSET_ALIASES, type GameAssetAlias } from '../assets/manifest'
import type {
  SimulationArenaObjectKind,
  SimulationEvent,
  SimulationPickupKind,
  SimulationPlayerId,
  SimulationProjectileKind,
  SimulationSnapshot,
  SimulationVector,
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

const DEFAULT_BOUNDS: GameRenderBounds = {
  min: { x: -10, y: -6 },
  max: { x: 10, y: 6 },
}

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
  explosion: GAME_ASSET_ALIASES.effectExplosionCore,
  'hit-spark': GAME_ASSET_ALIASES.effectHitSpark,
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
  const viewport = normalizeGameRenderViewport(options.viewport)
  const previousByKey = options.previousSnapshot
    ? buildPreviousPositionIndex(options.previousSnapshot)
    : new Map<string, SimulationVector>()
  const entities: GameRenderEntity[] = []
  const interpolate = (key: string, position: SimulationVector) =>
    interpolatePosition(previousByKey.get(key), position, alpha)

  const bounds = computeGameRenderBounds(snapshot)

  entities.push({
    id: 'arena-floor',
    kind: 'arena-floor',
    layer: 'ground',
    assetAlias: GAME_ASSET_ALIASES.arenaFloorTile,
    position: boundsCenter(bounds),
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

    entities.push({
      id: `arena-object:${arenaObject.id}`,
      kind: 'arena-object',
      layer: 'world',
      assetAlias: arenaObjectAssets[arenaObject.kind],
      position: interpolate(`arena-object:${arenaObject.id}`, arenaObject.position),
      rotation: 0,
      scale: 1,
      size: arenaObject.size,
      alpha: arenaObject.solid ? 1 : 0.88,
      zIndex: 20 + arenaObject.position.y,
    })
  }

  for (const pickup of snapshot.pickups) {
    if (!pickup.available) {
      continue
    }

    entities.push({
      id: `pickup:${pickup.id}`,
      kind: 'pickup',
      layer: 'world',
      assetAlias: pickupAssets[pickup.kind],
      position: interpolate(`pickup:${pickup.id}`, pickup.position),
      rotation: 0,
      scale: 0.72,
      alpha: 1,
      zIndex: 70 + pickup.position.y,
    })
  }

  for (const projectile of snapshot.projectiles) {
    const projectilePosition = interpolate(`projectile:${projectile.id}`, projectile.position)

    entities.push({
      id: `projectile:${projectile.id}`,
      kind: 'projectile',
      layer: 'world',
      assetAlias: projectileAssets[projectile.kind],
      position: projectilePosition,
      rotation: vectorAngle(projectile.velocity),
      scale: projectile.kind === 'grenade' ? 0.62 : 0.38,
      alpha: 1,
      zIndex: 120 + projectile.position.y,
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
      rotation: vectorAngle(projectile.velocity),
      scale: 0.34,
      alpha: 0.72,
      zIndex: 180 + projectile.position.y,
    })
  }

  for (const enemy of snapshot.enemies) {
    if (enemy.status === 'defeated') {
      continue
    }

    entities.push({
      id: `enemy:${enemy.id}`,
      kind: 'enemy',
      layer: 'world',
      assetAlias: enemy.kind === 'brute' ? GAME_ASSET_ALIASES.enemyBrute : GAME_ASSET_ALIASES.enemyZombie,
      position: interpolate(`enemy:${enemy.id}`, enemy.position),
      rotation: vectorAngle(enemy.velocity),
      scale: enemy.kind === 'brute' ? 1.18 : 0.92,
      alpha: enemy.status === 'spawning' ? 0.62 : 1,
      zIndex: 140 + enemy.position.y,
    })
  }

  for (const player of snapshot.players) {
    const playerPosition = interpolate(`player:${player.id}`, player.position)
    const markerOffset = normalizeVector(player.aimDirection)

    entities.push({
      id: `player:${player.id}`,
      kind: 'player',
      layer: 'world',
      assetAlias: player.id === 'player1' ? GAME_ASSET_ALIASES.playerHost : GAME_ASSET_ALIASES.playerGuest,
      position: playerPosition,
      rotation: vectorAngle(player.aimDirection),
      scale: 1,
      alpha: player.status === 'down' ? 0.62 : 1,
      zIndex: 160 + player.position.y,
    })

    entities.push({
      id: `ui:aim:${player.id}`,
      kind: 'ui-marker',
      layer: 'ui',
      assetAlias: GAME_ASSET_ALIASES.uiAimReticle,
      position: {
        x: playerPosition.x + markerOffset.x * 0.88,
        y: playerPosition.y + markerOffset.y * 0.88,
      },
      rotation: 0,
      scale: 0.46,
      alpha: player.status === 'alive' ? 1 : 0.35,
      zIndex: 260 + player.position.y,
    })

    if (player.status === 'down') {
      entities.push({
        id: `ui:downed:${player.id}`,
        kind: 'ui-marker',
        layer: 'ui',
        assetAlias: GAME_ASSET_ALIASES.uiDownedMarker,
        position: {
          x: playerPosition.x,
          y: playerPosition.y - 0.74,
        },
        rotation: 0,
        scale: 0.48,
        alpha: 1,
        zIndex: 270 + player.position.y,
      })
    }
  }

  for (const effect of options.effects ?? []) {
    const ageMs = Math.max(0, (options.nowMs ?? effect.startedAtMs) - effect.startedAtMs)

    if (ageMs > effect.durationMs) {
      continue
    }

    entities.push({
      id: `effect:${effect.id}`,
      kind: 'effect',
      layer: 'effects',
      assetAlias: effectAssets[effect.kind],
      position: cloneVector(effect.position),
      rotation: 0,
      scale: effect.kind === 'explosion' ? 1.2 : 0.58,
      alpha: 1 - ageMs / effect.durationMs,
      zIndex: 220 + effect.position.y,
    })
  }

  return {
    snapshotSeq: snapshot.snapshotSeq,
    tick: snapshot.tick,
    lifecycle: snapshot.lifecycle,
    bounds,
    camera: resolveGameRenderCamera(
      entities,
      bounds,
      viewport,
      options.localPlayerId,
      options.cameraTarget,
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
      effects.push({
        id: `${event.seq}:explosion`,
        kind: 'explosion',
        position: eventPosition(event, snapshot),
        startedAtMs: nowMs,
        durationMs: 420,
      })
    }

    if (
      event.kind === 'weapon-fired'
      || event.kind === 'enemy-defeated'
      || event.kind === 'pickup-collected'
      || event.kind === 'player-downed'
    ) {
      effects.push({
        id: `${event.seq}:${event.kind}`,
        kind: 'hit-spark',
        position: eventPosition(event, snapshot),
        startedAtMs: nowMs,
        durationMs: 240,
      })
    }
  }

  return effects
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
  localPlayerId: SimulationPlayerId = 'player1',
  cameraTarget?: SimulationVector,
): GameRenderFrame['camera'] {
  const normalizedViewport = normalizeGameRenderViewport(viewport)
  const target = cameraTarget
    ? cloneVector(cameraTarget)
    : entities.find(entity => entity.id === `player:${localPlayerId}`)?.position
      ?? entities.find(entity => entity.kind === 'player')?.position
      ?? boundsCenter(bounds)
  const boundsDimensions = boundsSize(bounds)
  const fitScale = Math.min(
    normalizedViewport.width / (boundsDimensions.x * GAME_RENDER_WORLD_UNIT_PX),
    normalizedViewport.height / (boundsDimensions.y * GAME_RENDER_WORLD_UNIT_PX),
  ) * 0.92

  return {
    position: cloneVector(target),
    scale: Math.min(1.25, fitScale),
    viewport: normalizedViewport,
  }
}

export function normalizeGameRenderViewport(viewport: GameRenderViewport): GameRenderViewport {
  return {
    width: Math.max(1, Math.round(viewport.width)),
    height: Math.max(1, Math.round(viewport.height)),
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
