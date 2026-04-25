import type { GameAssetAlias } from '../assets/manifest'
import type {
  SimulationEvent,
  SimulationLifecycle,
  SimulationPlayerId,
  SimulationSnapshot,
  SimulationVector,
} from '../simulation'

export interface GameRenderViewport {
  width: number
  height: number
}

export interface GameRenderBounds {
  min: SimulationVector
  max: SimulationVector
}

export interface GameRenderCamera {
  position: SimulationVector
  scale: number
  viewport: GameRenderViewport
}

export type GameRenderLayer = 'ground' | 'world' | 'effects' | 'ui'

export type GameRenderEntityKind =
  | 'arena-floor'
  | 'arena-object'
  | 'player'
  | 'enemy'
  | 'projectile'
  | 'pickup'
  | 'effect'
  | 'ui-marker'

export interface GameRenderEntity {
  id: string
  kind: GameRenderEntityKind
  layer: GameRenderLayer
  assetAlias: GameAssetAlias
  position: SimulationVector
  rotation: number
  scale: number
  size?: SimulationVector
  alpha: number
  tint?: number
  zIndex: number
}

export type GameRenderEffectKind =
  | 'blast-ring'
  | 'damage-spark'
  | 'debris-burst'
  | 'downed-pulse'
  | 'explosion'
  | 'impact-spark'
  | 'impulse-streak'
  | 'muzzle-flash'
  | 'pickup-pulse'
  | 'revive-pulse'

export interface GameRenderEffect {
  id: string
  kind: GameRenderEffectKind
  position: SimulationVector
  startedAtMs: number
  durationMs: number
  rotation?: number
  scale?: number
  intensity?: number
  sourceEntityId?: string
}

export interface GameRenderFrame {
  snapshotSeq: number
  tick: number
  lifecycle: SimulationLifecycle
  bounds: GameRenderBounds
  camera: GameRenderCamera
  entities: GameRenderEntity[]
}

export interface GameRenderFrameOptions {
  viewport: GameRenderViewport
  localPlayerId?: SimulationPlayerId
  cameraTarget?: SimulationVector
  previousSnapshot?: SimulationSnapshot | null
  interpolationAlpha?: number
  effects?: GameRenderEffect[]
  nowMs?: number
}

export interface PixiGameRendererOptions {
  localPlayerId?: SimulationPlayerId
}

export interface PixiGameRenderOptions {
  viewport: GameRenderViewport
  localPlayerId?: SimulationPlayerId
  cameraTarget?: SimulationVector
  events?: SimulationEvent[]
  nowMs?: number
}
