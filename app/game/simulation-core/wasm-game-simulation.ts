import initGameCoreWasm, {
  GameCoreSimulation as WasmGameCoreSimulation,
} from '../core/generated/block_and_horde_core.js'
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
  SimulationPlayerRegistration,
  SimulationPlayerState,
  SimulationProjectileRegistration,
  SimulationProjectileState,
  SimulationSnapshot,
  SimulationStepResult,
} from '../simulation'
import type {
  GameSimulation,
  GameSimulationInspection,
} from './types'

let gameCoreLoadPromise: Promise<unknown> | null = null

export async function createWasmGameSimulation(config: GameSimulationConfig): Promise<GameSimulation> {
  await loadGameCoreWasm()

  return new WasmGameSimulation(new WasmGameCoreSimulation(config))
}

async function loadGameCoreWasm(): Promise<unknown> {
  gameCoreLoadPromise ??= initializeGameCoreWasm()

  return gameCoreLoadPromise
}

async function initializeGameCoreWasm(): Promise<unknown> {
  if (isNodeRuntime()) {
    const { readFile } = await import('node:fs/promises')
    const wasmBytes = await readFile(new URL('../core/generated/block_and_horde_core_bg.wasm', import.meta.url))

    return initGameCoreWasm({ module_or_path: wasmBytes })
  }

  return initGameCoreWasm()
}

function isNodeRuntime(): boolean {
  return typeof process !== 'undefined' && Boolean(process.versions?.node)
}

class WasmGameSimulation implements GameSimulation {
  constructor(private readonly core: WasmGameCoreSimulation) {}

  start(): void {
    this.core.start()
  }

  pause(): void {
    this.core.pause()
  }

  resume(): void {
    this.core.resume()
  }

  end(): void {
    this.core.end()
  }

  reset(config: GameSimulationConfig): void {
    this.core.reset(config)
  }

  queueCommand(command: SimulationInputCommand): void {
    this.core.queueCommand(command)
  }

  recordRenderFrame(elapsedMs: number): void {
    this.core.recordRenderFrame(elapsedMs)
  }

  recordPeerCount(peerCount: number): void {
    this.core.recordPeerCount(peerCount)
  }

  recordOutboundSnapshot(snapshotBytes: number, publishedAtMs?: number, countTowardRate?: boolean): void {
    this.core.recordOutboundSnapshot(snapshotBytes, publishedAtMs, countTowardRate)
  }

  registerPlayer(registration: SimulationPlayerRegistration): SimulationPlayerState {
    return this.core.registerPlayer(registration) as SimulationPlayerState
  }

  registerEnemy(registration: SimulationEnemyRegistration): SimulationEnemyState {
    return this.core.registerEnemy(registration) as SimulationEnemyState
  }

  registerArenaObject(registration: SimulationArenaObjectRegistration): SimulationArenaObjectState {
    return this.core.registerArenaObject(registration) as SimulationArenaObjectState
  }

  registerProjectile(registration: SimulationProjectileRegistration): SimulationProjectileState {
    return this.core.registerProjectile(registration) as SimulationProjectileState
  }

  registerPickup(registration: SimulationPickupRegistration): SimulationPickupState {
    return this.core.registerPickup(registration) as SimulationPickupState
  }

  removeEntity(entityType: SimulationEntityType, entityId: string): void {
    this.core.removeEntity(entityType, entityId)
  }

  step(elapsedMs: number): SimulationStepResult {
    return this.core.step(elapsedMs) as SimulationStepResult
  }

  stepTicks(tickCount: number): SimulationStepResult {
    return this.core.stepTicks(tickCount) as SimulationStepResult
  }

  inspect(): GameSimulationInspection {
    return this.core.inspect() as GameSimulationInspection
  }

  snapshot(): SimulationSnapshot {
    return this.core.snapshot() as SimulationSnapshot
  }

  drainEvents(): SimulationEvent[] {
    return this.core.drainEvents() as SimulationEvent[]
  }

  dispose(): void {
    this.core.free()
  }
}
