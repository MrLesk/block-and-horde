import type { GuestInputState } from '../../../game/multiplayer/session'
import type { GameRenderCamera } from '../../../game/rendering'
import {
  readPointerAimDirection,
  readPointerMovementIntent,
  type GameRuntimeSnapshot,
  type RuntimeInputDeviceState,
} from '../../../game/runtime'
import type { SimulationSnapshot, SimulationVector } from '../../../game/simulation'

interface OnlineGuestInputOptions {
  runtimeState: GameRuntimeSnapshot
  inputDeviceId: string
  player: SimulationSnapshot['players'][number] | null
  camera: GameRenderCamera | null
  clientTick: number
}

export function buildOnlineGuestInputCommand(options: OnlineGuestInputOptions): GuestInputState {
  const input = selectedOnlineGuestInputDevice(options.runtimeState, options.inputDeviceId)
  const move = readSelectedMovement(input, options.player, options.camera)

  return {
    clientTick: options.clientTick,
    move,
    aim: readSelectedAim(input, move, options.player, options.camera),
    fire: input?.firing ?? false,
    switchWeapon: input?.switchWeapon ?? 'none',
  }
}

export function selectedOnlineGuestInputDevice(
  runtimeState: GameRuntimeSnapshot,
  inputDeviceId: string,
): RuntimeInputDeviceState | null {
  return runtimeState.input.devices.find(device => device.deviceId === inputDeviceId) ?? null
}

function readSelectedMovement(
  input: RuntimeInputDeviceState | null,
  player: SimulationSnapshot['players'][number] | null,
  camera: GameRenderCamera | null,
): SimulationVector {
  if (!input) {
    return zeroVector()
  }

  if (player && camera) {
    return readPointerMovementIntent(input, player.position, camera)
  }

  return input.movement
}

function readSelectedAim(
  input: RuntimeInputDeviceState | null,
  movement: SimulationVector,
  player: SimulationSnapshot['players'][number] | null,
  camera: GameRenderCamera | null,
): SimulationVector {
  if (!input) {
    return zeroVector()
  }

  if (player && camera) {
    return readPointerAimDirection(input, player.aimDirection, player.position, camera)
  }

  if (vectorActive(input.aim)) {
    return input.aim
  }

  return vectorActive(movement) ? movement : zeroVector()
}

function vectorActive(vector: SimulationVector): boolean {
  return vector.x !== 0 || vector.y !== 0
}

function zeroVector(): SimulationVector {
  return { x: 0, y: 0 }
}
