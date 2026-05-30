import { describe, expect, it } from 'vitest'

import {
  type LocalLobbySeatState,
  createInitialLocalLobbySeatState,
  createOpenLocalLobbySeatState,
  nextLocalLobbyPlayerId,
} from '../app/components/lobby/local-seat-assignment'
import type { MultiplayerRoomLocalControlKind } from '../app/game/multiplayer/room'
import { simulationPlayerIds, type LocalSimulationPlayerId } from '../app/game/simulation'

describe('lobby local seat assignment', () => {
  it('maps primary local controls to the first three fixed slots', () => {
    const seats = createInitialLocalLobbySeatState()

    expect(nextLocalLobbyPlayerId(seats, 'wasd')).toBe('player1')
    expect(nextLocalLobbyPlayerId(seats, 'arrows')).toBe('player2')
    expect(nextLocalLobbyPlayerId(seats, 'mouse')).toBe('player3')
  })

  it('assigns gamepads to gamepad slots before primary-control slots', () => {
    const seats = createInitialLocalLobbySeatState()

    expect(nextLocalLobbyPlayerId(seats, 'joystick')).toBe('player4')
    claimSeat(seats, 'player4', 'joystick', 'gamepad-0')
    expect(nextLocalLobbyPlayerId(seats, 'joystick')).toBe('player5')

    for (const playerId of simulationPlayerIds.slice(4)) {
      claimSeat(seats, playerId, 'joystick', `gamepad-${Number(playerId.replace('player', '')) - 1}`)
    }

    expect(nextLocalLobbyPlayerId(seats, 'joystick')).toBe('player1')
  })

  it('reopens the same primary-control placeholder after removal', () => {
    const seats = createInitialLocalLobbySeatState()

    claimSeat(seats, 'player1', 'wasd', 'keyboard-left')
    expect(nextLocalLobbyPlayerId(seats, 'wasd')).toBeNull()

    seats.player1 = createOpenLocalLobbySeatState()

    expect(nextLocalLobbyPlayerId(seats, 'wasd')).toBe('player1')
  })
})

function claimSeat(
  seats: Record<LocalSimulationPlayerId, LocalLobbySeatState>,
  playerId: LocalSimulationPlayerId,
  controlKind: MultiplayerRoomLocalControlKind,
  inputDeviceId: string,
): void {
  seats[playerId] = {
    active: true,
    controlKind,
    deviceLabel: inputDeviceId,
    inputDeviceId,
  }
}
