import initGameCoreWasm, {
  GameCoreAuthority as WasmGameCoreAuthority,
} from '../core/generated/block_and_horde_core.js'
import type {
  GameSimulationConfig,
  SimulationEvent,
  SimulationEntityType,
  SimulationInputCommand,
  SimulationPlayerRegistration,
  SimulationPlayerState,
  SimulationSnapshot,
  SimulationStepResult,
} from '../simulation'
import type {
  GameAuthority,
  GameAuthorityInspection,
} from './types'

let gameCoreLoadPromise: Promise<unknown> | null = null

export async function createWasmGameAuthority(config: GameSimulationConfig): Promise<GameAuthority> {
  await loadGameCoreWasm()

  return new WasmGameAuthority(new WasmGameCoreAuthority(config))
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

class WasmGameAuthority implements GameAuthority {
  constructor(private readonly core: WasmGameCoreAuthority) {}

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

  removeEntity(entityType: SimulationEntityType, entityId: string): void {
    this.core.removeEntity(entityType, entityId)
  }

  step(elapsedMs: number): SimulationStepResult {
    return this.core.step(elapsedMs) as SimulationStepResult
  }

  stepTicks(tickCount: number): SimulationStepResult {
    return this.core.stepTicks(tickCount) as SimulationStepResult
  }

  inspect(): GameAuthorityInspection {
    return this.core.inspect() as GameAuthorityInspection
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
