import {
  maximumGamepadFighters,
  type LocalFighter,
} from './contracts'

export interface GamepadReading {
  index: number
  id: string
  connected: boolean
  axes: readonly number[]
  buttons: readonly { pressed: boolean, value: number }[]
}

export class LocalPlayerRoster {
  readonly #fighters: LocalFighter[] = [localFighter(1)]
  readonly #joinButtonsDown = new Map<number, boolean>()

  fighters(): LocalFighter[] {
    return this.#fighters.map(fighter => ({ ...fighter }))
  }

  refresh(gamepads: readonly GamepadReading[]): boolean {
    let changed = false
    const connected = new Map(
      gamepads.filter(gamepad => gamepad.connected).map(gamepad => [gamepad.index, gamepad]),
    )

    for (const fighter of this.#fighters.slice(1)) {
      const gamepad = connected.get(fighter.gamepadIndex!)
      const nextConnected = Boolean(gamepad)
      const nextName = gamepad?.id || fighter.gamepadName
      if (fighter.connected !== nextConnected || fighter.gamepadName !== nextName) {
        fighter.connected = nextConnected
        fighter.gamepadName = nextName
        changed = true
      }
    }

    for (const gamepad of connected.values()) {
      const joinButtonDown = gamepad.buttons.some(button => button.pressed)
      const joinButtonPressed = joinButtonDown && !this.#joinButtonsDown.get(gamepad.index)
      this.#joinButtonsDown.set(gamepad.index, joinButtonDown)
      if (!joinButtonPressed) {
        continue
      }
      if (this.#fighters.some(fighter => fighter.gamepadIndex === gamepad.index)) {
        continue
      }
      if (this.#fighters.length > maximumGamepadFighters) {
        break
      }
      this.#fighters.push(localFighter(this.#fighters.length + 1, gamepad))
      changed = true
    }

    return changed
  }

  removeGamepad(playerId: string): boolean {
    const index = this.#fighters.findIndex(fighter => (
      fighter.playerId === playerId && fighter.controls === 'gamepad'
    ))
    if (index < 0) {
      return false
    }
    this.#fighters.splice(index, 1)
    this.#fighters.forEach((fighter, fighterIndex) => {
      const playerNumber = fighterIndex + 1
      fighter.playerNumber = playerNumber
      fighter.playerId = `local-player-${playerNumber}`
      fighter.inputSourceId = `local-input-${playerNumber}`
    })
    return true
  }
}

export function browserGamepads(): GamepadReading[] {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
    return []
  }
  return Array.from(navigator.getGamepads())
    .filter((gamepad): gamepad is Gamepad => gamepad !== null)
    .map(gamepad => ({
      index: gamepad.index,
      id: gamepad.id,
      connected: gamepad.connected,
      axes: Array.from(gamepad.axes),
      buttons: Array.from(gamepad.buttons, button => ({
        pressed: button.pressed,
        value: button.value,
      })),
    }))
}

function localFighter(playerNumber: number, gamepad?: GamepadReading): LocalFighter {
  return {
    playerId: `local-player-${playerNumber}`,
    inputSourceId: `local-input-${playerNumber}`,
    playerNumber,
    controls: gamepad ? 'gamepad' : 'keyboard-touch',
    gamepadIndex: gamepad?.index,
    connected: gamepad ? gamepad.connected : true,
    gamepadName: gamepad?.id,
  }
}
