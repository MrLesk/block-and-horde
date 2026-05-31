import initBevyGameplayWasm, {
  BevyGameplaySimulation as WasmBevyGameplaySimulation,
} from './generated/block_and_horde_bevy.js'

export type BevyGameplayPlayerSource = 'host-local' | 'guest'

export interface BevyGameplayActorSnapshot {
  id: string
  position: [number, number]
}

export interface BevyGameplayPlayerSnapshot extends BevyGameplayActorSnapshot {
  movement_intent: [number, number]
  aim_direction: [number, number]
  firing: boolean
  last_input_seq: number
}

export interface BevyGameplayProjectileSnapshot {
  owner_id: string
  position: [number, number]
  remaining_ticks: number
}

export interface BevyGameplaySnapshot {
  tick: number
  players: BevyGameplayPlayerSnapshot[]
  zombies: BevyGameplayActorSnapshot[]
  projectiles: BevyGameplayProjectileSnapshot[]
}

export interface BevyGameplayInput {
  playerId: string
  inputSeq: number
  movement: [number, number]
  aim: [number, number]
  firing: boolean
}

let bevyGameplayLoadPromise: Promise<unknown> | null = null

export async function createWasmBevyGameplay(): Promise<WasmBevyGameplay> {
  await loadBevyGameplayWasm()

  return new WasmBevyGameplay(new WasmBevyGameplaySimulation())
}

async function loadBevyGameplayWasm(): Promise<unknown> {
  bevyGameplayLoadPromise ??= initializeBevyGameplayWasm()

  return bevyGameplayLoadPromise
}

async function initializeBevyGameplayWasm(): Promise<unknown> {
  if (isNodeRuntime()) {
    const { readFile } = await import('node:fs/promises')
    const wasmBytes = await readFile(new URL('./generated/block_and_horde_bevy_bg.wasm', import.meta.url))

    return initBevyGameplayWasm({ module_or_path: wasmBytes })
  }

  return initBevyGameplayWasm()
}

function isNodeRuntime(): boolean {
  return typeof process !== 'undefined' && Boolean(process.versions?.node)
}

export class WasmBevyGameplay {
  constructor(private readonly core: WasmBevyGameplaySimulation) {}

  registerPlayer(id: string, source: BevyGameplayPlayerSource, position: [number, number]): void {
    this.core.registerPlayer(id, source, position[0], position[1])
  }

  registerZombie(id: string, position: [number, number]): void {
    this.core.registerZombie(id, position[0], position[1])
  }

  removePlayer(id: string): boolean {
    return this.core.removePlayer(id)
  }

  removeZombie(id: string): boolean {
    return this.core.removeZombie(id)
  }

  reset(): void {
    this.core.reset()
  }

  queuePlayerInput(input: BevyGameplayInput): void {
    this.core.queuePlayerInput(
      input.playerId,
      input.inputSeq,
      input.movement[0],
      input.movement[1],
      input.aim[0],
      input.aim[1],
      input.firing,
    )
  }

  stepTicks(tickCount: number): BevyGameplaySnapshot {
    return this.core.stepTicks(tickCount) as BevyGameplaySnapshot
  }

  snapshot(): BevyGameplaySnapshot {
    return this.core.snapshot() as BevyGameplaySnapshot
  }

  dispose(): void {
    this.core.free()
  }
}
