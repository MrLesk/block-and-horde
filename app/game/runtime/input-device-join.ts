import type { RuntimeInputDeviceState } from './types'

export function canInputDeviceJoinLocalSeat(inputDevice: RuntimeInputDeviceState): boolean {
  return inputDevice.active && (inputDevice.deviceId !== 'mouse' || inputDevice.firing)
}
