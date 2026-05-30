import type { MultiplayerRoomLocalControlKind } from '../../game/multiplayer/room'
import { simulationPlayerIds, type LocalSimulationPlayerId } from '../../game/simulation'

export interface LocalLobbySeatState {
  active: boolean
  controlKind: MultiplayerRoomLocalControlKind | null
  deviceLabel: string
  inputDeviceId: string | null
}

const localPlayerIds: readonly LocalSimulationPlayerId[] = simulationPlayerIds
const firstGamepadSeatIndex = 3
const primaryControlSeatIndex = {
  wasd: 0,
  arrows: 1,
  mouse: 2,
} satisfies Record<Exclude<MultiplayerRoomLocalControlKind, 'joystick'>, number>

export function createInitialLocalLobbySeatState(): Record<LocalSimulationPlayerId, LocalLobbySeatState> {
  return Object.fromEntries(localPlayerIds.map(playerId => [playerId, createOpenLocalLobbySeatState()])) as Record<LocalSimulationPlayerId, LocalLobbySeatState>
}

export function createOpenLocalLobbySeatState(): LocalLobbySeatState {
  return {
    active: false,
    controlKind: null,
    deviceLabel: 'Open',
    inputDeviceId: null,
  }
}

export function nextLocalLobbyPlayerId(
  seatState: Record<LocalSimulationPlayerId, LocalLobbySeatState>,
  controlKind: MultiplayerRoomLocalControlKind,
): LocalSimulationPlayerId | null {
  if (controlKind === 'joystick') {
    return firstOpenLocalPlayerId(seatState, firstGamepadSeatIndex)
      ?? firstOpenLocalPlayerId(seatState, 0, firstGamepadSeatIndex)
  }

  const playerId = localPlayerIds[primaryControlSeatIndex[controlKind]]

  return playerId && !seatState[playerId].active ? playerId : null
}

function firstOpenLocalPlayerId(
  seatState: Record<LocalSimulationPlayerId, LocalLobbySeatState>,
  startIndex: number,
  endIndex = localPlayerIds.length,
): LocalSimulationPlayerId | null {
  return localPlayerIds.slice(startIndex, endIndex).find(playerId => !seatState[playerId].active) ?? null
}
