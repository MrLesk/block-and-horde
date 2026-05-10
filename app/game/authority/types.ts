import type {
  GameSimulationConfig,
  SimulationEvent,
  SimulationEntityType,
  SimulationInputCommand,
  SimulationInspection,
  SimulationPlayerRegistration,
  SimulationPlayerState,
  SimulationSnapshot,
  SimulationStepResult,
} from '../simulation'

export type GameAuthorityInspection = SimulationInspection

export interface GameAuthority {
  start(): void
  pause(): void
  resume(): void
  end(): void
  reset(config: GameSimulationConfig): void
  queueCommand(command: SimulationInputCommand): void
  recordRenderFrame(elapsedMs: number): void
  recordPeerCount(peerCount: number): void
  recordOutboundSnapshot(snapshotBytes: number, publishedAtMs?: number, countTowardRate?: boolean): void
  registerPlayer(registration: SimulationPlayerRegistration): SimulationPlayerState
  removeEntity(entityType: SimulationEntityType, entityId: string): void
  step(elapsedMs: number): SimulationStepResult
  stepTicks(tickCount: number): SimulationStepResult
  inspect(): GameAuthorityInspection
  snapshot(): SimulationSnapshot
  drainEvents(): SimulationEvent[]
  dispose(): void
}
