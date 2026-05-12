import type { GameAssetAlias } from '../assets/manifest'
import type {
  SimulationEvent,
  SimulationLifecycle,
  SimulationPlayerId,
  SimulationSnapshot,
  SimulationVector,
  SimulationWeaponKind,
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

export type GameRenderAnimationState = 'idle' | 'walk' | 'attack'
export type GameRenderPresentationVariant = 'zombie' | 'brute' | 'runner'

export interface GameRenderEntity {
  id: string
  kind: GameRenderEntityKind
  layer: GameRenderLayer
  assetAlias: GameAssetAlias
  position: SimulationVector
  anchor?: SimulationVector
  heightOffset?: number
  rotation: number
  scale: number
  size?: SimulationVector
  progress?: number
  animationState?: GameRenderAnimationState
  animationPhase?: number
  presentationVariant?: GameRenderPresentationVariant
  playerColorIndex?: number
  weaponKind?: SimulationWeaponKind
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
  heightOffset?: number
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
  localPlayerIds?: readonly SimulationPlayerId[]
  focusedPlayerId?: SimulationPlayerId | null
  cameraTarget?: SimulationVector
  cameraSubjects?: readonly SimulationVector[]
  previousSnapshot?: SimulationSnapshot | null
  interpolationAlpha?: number
  effects?: GameRenderEffect[]
  nowMs?: number
}

export interface GameSceneRendererOptions {
  localPlayerIds?: readonly SimulationPlayerId[]
  focusedPlayerId?: SimulationPlayerId | null
  playerLabels?: Readonly<Record<SimulationPlayerId, string>>
}

export interface GameSceneRenderOptions {
  viewport: GameRenderViewport
  localPlayerIds?: readonly SimulationPlayerId[]
  focusedPlayerId?: SimulationPlayerId | null
  playerLabels?: Readonly<Record<SimulationPlayerId, string>>
  cameraTarget?: SimulationVector
  cameraSubjects?: readonly SimulationVector[]
  events?: SimulationEvent[]
  nowMs?: number
}
