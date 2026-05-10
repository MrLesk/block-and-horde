import type {
  GameSimulationConfig,
  SimulationEvent,
  SimulationInputCommand,
  SimulationSnapshot,
  SimulationStepResult,
} from '../simulation'

export interface GameAuthorityInspection {
  state: unknown
  queuedCommands: SimulationInputCommand[]
  events: SimulationEvent[]
}

export interface GameAuthority {
  start(): void
  pause(): void
  resume(): void
  end(): void
  reset(config: GameSimulationConfig): void
  queueCommand(command: SimulationInputCommand): void
  step(elapsedMs: number): SimulationStepResult
  stepTicks(tickCount: number): SimulationStepResult
  inspect(): GameAuthorityInspection
  snapshot(): SimulationSnapshot
  drainEvents(): SimulationEvent[]
  dispose(): void
}
