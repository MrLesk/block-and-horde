import type { simulationPlayerIds } from '../simulation'

export type RuntimeLifecycleStatus = 'idle' | 'running' | 'stopped' | 'disposed'

export interface RuntimeViewport {
  width: number
  height: number
}

export interface MovementIntent {
  x: number
  y: number
}

export type RuntimePlayerSlot = typeof simulationPlayerIds[number]
export type RuntimeWeaponSwitchIntent = 'none' | 'next' | 'previous' | 'pistol' | 'shotgun' | 'grenade' | 'wall' | 'barrel'
export type RuntimeInputSource = 'none' | 'keyboard' | 'mouse' | 'gamepad' | 'touch' | 'mixed'
export type RuntimeInputDeviceKind = 'keyboard' | 'mouse' | 'gamepad' | 'touch'

export interface RuntimePlayerInputState {
  movement: MovementIntent
  aim: MovementIntent
  pointer: MovementIntent | null
  pointerMovementActive: boolean
  firing: boolean
  switchWeapon: RuntimeWeaponSwitchIntent
  active: boolean
  source: RuntimeInputSource
  assignedGamepadIndex: number | null
  pressedAimKeys: string[]
  pressedMovementKeys: string[]
}

export interface RuntimeInputDeviceState extends RuntimePlayerInputState {
  deviceId: string
  deviceKind: RuntimeInputDeviceKind
  deviceLabel: string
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
  devices: RuntimeInputDeviceState[]
  startRequested: boolean
}

export interface RuntimeGamepadButtonLike {
  pressed: boolean
  value: number
}

export interface RuntimeGamepadLike {
  index: number
  id: string
  connected: boolean
  axes: readonly number[]
  buttons: readonly RuntimeGamepadButtonLike[]
}

export interface RuntimeNavigatorState {
  getGamepads(): readonly (RuntimeGamepadLike | null)[]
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
  navigator?: RuntimeNavigatorState
  addEventListener(type: string, listener: EventListener, options?: AddEventListenerOptions | boolean): void
  removeEventListener(type: string, listener: EventListener, options?: EventListenerOptions | boolean): void
}
