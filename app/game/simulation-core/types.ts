import type {
  GameSimulationConfig,
  SimulationArenaObjectRegistration,
  SimulationArenaObjectState,
  SimulationEnemyRegistration,
  SimulationEnemyState,
  SimulationEvent,
  SimulationEntityType,
  SimulationInputCommand,
  SimulationPickupRegistration,
  SimulationPickupState,
  SimulationInspection,
  SimulationPlayerRegistration,
  SimulationPlayerState,
  SimulationProjectileRegistration,
  SimulationProjectileState,
  SimulationSnapshot,
  SimulationStepResult,
} from '../simulation'

export type GameSimulationInspection = SimulationInspection

export interface GameSimulation {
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
  registerEnemy(registration: SimulationEnemyRegistration): SimulationEnemyState
  registerArenaObject(registration: SimulationArenaObjectRegistration): SimulationArenaObjectState
  registerProjectile(registration: SimulationProjectileRegistration): SimulationProjectileState
  registerPickup(registration: SimulationPickupRegistration): SimulationPickupState
  removeEntity(entityType: SimulationEntityType, entityId: string): void
  step(elapsedMs: number): SimulationStepResult
  stepTicks(tickCount: number): SimulationStepResult
  inspect(): GameSimulationInspection
  snapshot(): SimulationSnapshot
  drainEvents(): SimulationEvent[]
  dispose(): void
}
