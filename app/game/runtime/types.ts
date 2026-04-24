export type RuntimeLifecycleStatus = 'idle' | 'running' | 'stopped' | 'disposed'

export interface RuntimeViewport {
  width: number
  height: number
}

export interface MovementIntent {
  x: number
  y: number
}

export type RuntimePlayerSlot = 'player1' | 'player2'
export type RuntimeWeaponSwitchIntent = 'none' | 'next' | 'previous' | 'pistol' | 'shotgun' | 'grenade'

export interface RuntimePointerPosition {
  x: number
  y: number
}

export interface RuntimePlayerInputState {
  movement: MovementIntent
  aim: MovementIntent
  aimPoint: RuntimePointerPosition | null
  firing: boolean
  switchWeapon: RuntimeWeaponSwitchIntent
  pressedAimKeys: string[]
  pressedMovementKeys: string[]
}

export interface RuntimeShellState {
  status: RuntimeLifecycleStatus
  viewport: RuntimeViewport
  focused: boolean
  startedAt: number | null
  stoppedAt: number | null
}

export interface RuntimeInputState {
  players: Record<RuntimePlayerSlot, RuntimePlayerInputState>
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
  addEventListener(type: string, listener: EventListener, options?: AddEventListenerOptions | boolean): void
  removeEventListener(type: string, listener: EventListener, options?: EventListenerOptions | boolean): void
}
