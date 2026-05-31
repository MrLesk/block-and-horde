import type { GuestPredictionInput } from '../../../game/multiplayer/session'
import { SIMULATION_TICK_RATE, type SimulationSnapshot, type SimulationVector } from '../../../game/simulation'

const MAX_PRESENTATION_PREDICTION_TICKS = 12

export function applyOnlineGuestPresentationPrediction(
  snapshot: SimulationSnapshot,
  playerId: string,
  pendingInputs: readonly GuestPredictionInput[],
): SimulationSnapshot {
  if (snapshot.lifecycle !== 'running' || pendingInputs.length === 0) {
    return snapshot
  }

  const playerIndex = snapshot.players.findIndex(player => player.id === playerId)

  if (playerIndex === -1) {
    return snapshot
  }

  const predicted = structuredClone(snapshot)
  const player = predicted.players[playerIndex]

  if (!player) {
    return snapshot
  }

  const tickRate = snapshot.tickRate > 0 ? snapshot.tickRate : SIMULATION_TICK_RATE
  const secondsPerTick = 1 / tickRate
  const inputs = pendingInputs.slice(-MAX_PRESENTATION_PREDICTION_TICKS)

  for (const input of inputs) {
    const movement = normalizeVector(input.move)
    const aim = normalizeVector(input.aim)
    const alive = player.status === 'alive'
    const velocity = alive
      ? {
          x: movement.x * player.movementSpeed,
          y: movement.y * player.movementSpeed,
        }
      : { x: 0, y: 0 }

    player.movementIntent = alive ? movement : { x: 0, y: 0 }
    player.velocity = velocity
    player.firing = alive && input.fire

    if (vectorActive(aim)) {
      player.aimDirection = aim
    } else if (vectorActive(movement)) {
      player.aimDirection = movement
    }

    if (alive) {
      player.position = {
        x: player.position.x + velocity.x * secondsPerTick,
        y: player.position.y + velocity.y * secondsPerTick,
      }
    }
  }

  return predicted
}

function normalizeVector(vector: SimulationVector): SimulationVector {
  const length = Math.hypot(vector.x, vector.y)

  if (length <= Number.EPSILON) {
    return { x: 0, y: 0 }
  }

  return {
    x: vector.x / length,
    y: vector.y / length,
  }
}

function vectorActive(vector: SimulationVector): boolean {
  return vector.x !== 0 || vector.y !== 0
}
