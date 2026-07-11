export const simulationTicksPerSecond = 60
export const maximumLocalFighters = 16
export const maximumGamepadFighters = maximumLocalFighters - 1

export const weaponIds = [
  'sidearm',
  'scattergun',
  'grenade',
  'repeater',
  'barricade',
  'volatileDrum',
  'tripCharge',
  'boltDriver',
  'remoteCharge',
  'breachLauncher',
] as const

export type WeaponId = typeof weaponIds[number]
export type WeaponSwitchIntent = 'none' | 'next' | 'previous' | WeaponId

export interface Vector2 {
  x: number
  y: number
}

export interface PlayerInput {
  playerId: string
  sequence: string
  movement: Vector2
  aim: Vector2
  fire: boolean
  weaponSwitch: WeaponSwitchIntent
}

export interface LocalFighter {
  playerId: string
  inputSourceId: string
  playerNumber: number
  controls: 'keyboard-touch' | 'gamepad'
  gamepadIndex?: number
  connected: boolean
  gamepadName?: string
}

export interface PlayerSnapshot {
  playerId: string
  position: Vector2
  aim: Vector2
  health: number
  maximumHealth: number
  status: 'alive' | 'downed'
  selectedWeaponId: WeaponId
}

export interface GameplaySnapshot {
  matchId: string
  hostTick: string
  snapshotSequence: string
  phase: 'lobby' | 'running' | 'paused' | 'results'
  players: PlayerSnapshot[]
}

export interface GameplayEvent {
  eventId: string
  hostTick: string
  kind: {
    type: string
    data: unknown
  }
}

export interface StepOutput {
  publications: GameplaySnapshot[]
  events: GameplayEvent[]
}

export interface MatchAuthority {
  registerPlayer: (registration: string) => string
  removePlayer: (playerId: string) => void
  start: () => void
  pause: () => void
  resume: () => void
  end: () => void
  restart: () => string
  queueInput: (inputSourceId: string, input: string) => void
  step: (ticks: number) => string
  drainOutput: () => string
  snapshot: () => string
}

export interface BrowserGameRuntime {
  createMatchAuthority: (seed: bigint) => MatchAuthority
  default: () => Promise<unknown>
  presentSnapshot: (snapshot: string) => void
  presentStepOutput: (output: string) => void
  presentationActive: () => boolean
  setPresentationActive: (active: boolean) => void
  setPresentationFocus: (playerIds: string) => void
  startPresentation: () => void
}
