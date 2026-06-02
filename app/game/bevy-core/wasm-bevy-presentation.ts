import {
  BevyPresentationProof as WasmBevyPresentationProofCore,
} from './generated/block_and_horde_bevy.js'
import { loadBevyCoreWasm } from './wasm-bevy-gameplay'
import type { SimulationEvent, SimulationPlayerId, SimulationSnapshot } from '../simulation'

export interface BevyPresentationProofAsset {
  id: string
  path: string
}

export interface BevyPresentationProofTile {
  id: string
  x: number
  y: number
  size: number
  asset_id: string
  rotation: number
  alpha: number
  z_index: number
}

export interface BevyPresentationProofSprite {
  id: string
  kind: string
  asset_id: string
  x: number
  y: number
  width: number
  height: number
  anchor_x: number
  anchor_y: number
  rotation: number
  alpha: number
  z_index: number
  label?: string | null
  progress?: number | null
  tint?: number | null
}

export interface BevyPresentationVector {
  x: number
  y: number
}

export interface BevyPresentationArenaObjectSnapshot {
  id: string
  kind: string
  status?: string
  position: BevyPresentationVector
  size: BevyPresentationVector
  solid: boolean
}

export interface BevyPresentationProofFrame {
  frame: number
  canvas_width: number
  canvas_height: number
  focused: boolean
  destroyed: boolean
  background_color: string
  world_half_extent: number
  tile_size: number
  assets: BevyPresentationProofAsset[]
  tiles: BevyPresentationProofTile[]
  floor_decals: BevyPresentationProofSprite[]
  static_props: BevyPresentationProofSprite[]
  arena_objects: BevyPresentationProofSprite[]
  combat_sprites: BevyPresentationProofSprite[]
}

export interface BevyPresentationCombatSnapshotOptions {
  events?: readonly SimulationEvent[]
  localPlayerIds?: readonly SimulationPlayerId[]
  nowMs?: number
  playerLabels?: Readonly<Record<SimulationPlayerId, string>>
}

export interface WasmBevyPresentationProofOptions {
  width?: number
  height?: number
}

export async function createWasmBevyPresentationProof(
  options: WasmBevyPresentationProofOptions = {},
): Promise<WasmBevyPresentationProof> {
  await loadBevyCoreWasm()

  return new WasmBevyPresentationProof(new WasmBevyPresentationProofCore(
    normalizePresentationDimension(options.width ?? 1),
    normalizePresentationDimension(options.height ?? 1),
  ))
}

export class WasmBevyPresentationProof {
  private destroyed = false

  constructor(private readonly core: WasmBevyPresentationProofCore) {}

  resize(width: number, height: number): void {
    this.assertActive()
    this.core.resize(
      normalizePresentationDimension(width),
      normalizePresentationDimension(height),
    )
  }

  setFocused(focused: boolean): void {
    this.assertActive()
    this.core.setFocused(focused)
  }

  setArenaObjects(arenaObjects: readonly BevyPresentationArenaObjectSnapshot[]): void {
    this.assertActive()
    this.core.setArenaObjects(JSON.stringify(arenaObjects.map(wasmArenaObjectSnapshot)))
  }

  setCombatSnapshot(
    snapshot: SimulationSnapshot,
    options: BevyPresentationCombatSnapshotOptions = {},
  ): void {
    this.assertActive()
    this.core.setCombatSnapshot(JSON.stringify(wasmCombatSnapshot(snapshot, options)))
  }

  renderFrame(): BevyPresentationProofFrame {
    this.assertActive()

    return parseJsonPayload<BevyPresentationProofFrame>(this.core.renderFrame())
  }

  destroy(): void {
    if (this.destroyed) {
      return
    }

    this.core.destroy()
    this.core.free()
    this.destroyed = true
  }

  private assertActive(): void {
    if (this.destroyed) {
      throw new Error('Bevy presentation proof is destroyed.')
    }
  }
}

function wasmCombatSnapshot(
  snapshot: SimulationSnapshot,
  options: BevyPresentationCombatSnapshotOptions,
) {
  const playersById = new Map(snapshot.players.map(player => [player.id, player]))

  return {
    tick: snapshot.tick,
    now_ms: options.nowMs ?? 0,
    local_player_ids: [...(options.localPlayerIds ?? [])],
    player_labels: options.playerLabels ?? {},
    players: snapshot.players.map(player => ({
      id: player.id,
      position: vectorTuple(player.position),
      movement_intent: vectorTuple(player.movementIntent),
      aim_direction: vectorTuple(player.aimDirection),
      status: player.status,
      current_weapon: player.currentWeapon,
      health: player.health,
      max_health: player.maxHealth,
      weapons: Object.fromEntries(Object.entries(player.weapons).map(([kind, weapon]) => [kind, {
        available: weapon.available,
        ammo: weapon.ammo,
        cooldown_ticks_remaining: weapon.cooldownTicksRemaining,
      }])),
      revive_progress: player.revive
        ? player.revive.progressTicks / Math.max(1, player.revive.requiredTicks)
        : null,
      revive_blocked: Boolean(player.revive?.blockedByEnemyId),
    })),
    enemies: snapshot.enemies.map(enemy => ({
      id: enemy.id,
      kind: enemy.kind,
      status: enemy.status,
      position: vectorTuple(enemy.position),
      velocity: vectorTuple(enemy.velocity),
      knockback_velocity: vectorTuple(enemy.knockbackVelocity),
      target_position: enemy.targetPlayerId
        ? nullableVectorTuple(playersById.get(enemy.targetPlayerId)?.position)
        : null,
      spawn_started_tick: enemy.spawnStartedTick,
      spawn_activation_tick: enemy.spawnActivationTick,
    })),
    projectiles: snapshot.projectiles.map(projectile => ({
      id: projectile.id,
      kind: projectile.kind,
      position: vectorTuple(projectile.position),
      velocity: vectorTuple(projectile.velocity),
      blast_radius: projectile.blastRadius,
      age_ticks: projectile.ageTicks,
      lifetime_ticks: projectile.lifetimeTicks,
    })),
    pickups: snapshot.pickups.map(pickup => ({
      id: pickup.id,
      kind: pickup.kind,
      position: vectorTuple(pickup.position),
      available: pickup.available,
    })),
    events: (options.events ?? []).map(event => ({
      seq: event.seq,
      kind: event.kind,
      entity_id: 'entityId' in event ? event.entityId : undefined,
      player_id: 'playerId' in event ? event.playerId : undefined,
      position: 'position' in event ? nullableVectorTuple(event.position) : null,
      radius: 'radius' in event ? event.radius : undefined,
      knockback_impulse: 'knockbackImpulse' in event ? event.knockbackImpulse : undefined,
    })),
  }
}

function nullableVectorTuple(vector: BevyPresentationVector | null | undefined): [number, number] | null {
  return vector ? vectorTuple(vector) : null
}

function normalizePresentationDimension(value: number): number {
  return Math.max(1, Math.floor(value))
}

function vectorTuple(vector: BevyPresentationVector): [number, number] {
  return [vector.x, vector.y]
}

function wasmArenaObjectSnapshot(arenaObject: BevyPresentationArenaObjectSnapshot) {
  return {
    id: arenaObject.id,
    kind: arenaObject.kind,
    status: arenaObject.status ?? 'intact',
    position: [arenaObject.position.x, arenaObject.position.y],
    size: [arenaObject.size.x, arenaObject.size.y],
    solid: arenaObject.solid,
  }
}

function parseJsonPayload<T>(payload: string): T {
  return JSON.parse(payload) as T
}
