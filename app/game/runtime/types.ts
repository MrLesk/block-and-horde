export type RuntimeLifecycleStatus = 'idle' | 'running' | 'stopped' | 'disposed'

export interface RuntimeViewport {
  width: number
  height: number
}

export interface MovementIntent {
  x: number
  y: number
}

export interface RuntimeShellState {
  status: RuntimeLifecycleStatus
  viewport: RuntimeViewport
  focused: boolean
  startedAt: number | null
  stoppedAt: number | null
}

export interface RuntimeInputState {
  movementIntent: MovementIntent
  pressedMovementKeys: string[]
}

export interface GameRuntimeSnapshot {
  shell: RuntimeShellState
  input: RuntimeInputState
}

export interface RuntimeDocumentState {
  hasFocus(): boolean
}

export interface RuntimeEventTarget {
  innerWidth: number
  innerHeight: number
  document: RuntimeDocumentState
  addEventListener(type: string, listener: EventListener): void
  removeEventListener(type: string, listener: EventListener): void
}
