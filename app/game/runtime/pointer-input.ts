import type { GameRenderCamera } from '../rendering'
import { viewportPointerWorldPoint } from '../rendering'
import type { SimulationVector } from '../simulation'
import type { RuntimePlayerInputState } from './types'

export function readPointerMovementIntent(
  input: RuntimePlayerInputState,
  playerPosition: SimulationVector,
  camera: GameRenderCamera,
): SimulationVector {
  if (!input.pointerMovementActive || !input.pointer) {
    return input.movement
  }

  return pointerDirection(input.pointer, playerPosition, camera)
}

export function readPointerAimDirection(
  input: RuntimePlayerInputState,
  currentAim: SimulationVector,
  playerPosition: SimulationVector,
  camera: GameRenderCamera,
): SimulationVector {
  if (input.pointer) {
    const direction = pointerDirection(input.pointer, playerPosition, camera)

    if (direction.x !== 0 || direction.y !== 0) {
      return direction
    }
  }

  if (input.aim.x !== 0 || input.aim.y !== 0) {
    return input.aim
  }

  if (input.movement.x !== 0 || input.movement.y !== 0) {
    return input.movement
  }

  return currentAim
}

function pointerDirection(
  pointer: SimulationVector,
  playerPosition: SimulationVector,
  camera: GameRenderCamera,
): SimulationVector {
  const target = viewportPointerWorldPoint(camera, pointer)
  const x = target.x - playerPosition.x
  const y = target.y - playerPosition.y
  const length = Math.hypot(x, y)

  if (length <= Number.EPSILON) {
    return { x: 0, y: 0 }
  }

  return {
    x: x / length,
    y: y / length,
  }
}
