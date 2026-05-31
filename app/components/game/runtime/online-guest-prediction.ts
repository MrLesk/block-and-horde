import type { GuestPredictionInput } from '../../../game/multiplayer/session'
import type { SimulationSnapshot, SimulationVector } from '../../../game/simulation'

const MAX_PRESENTATION_PREDICTION_MS = 75

export function applyOnlineGuestPresentationPrediction(
  snapshot: SimulationSnapshot,
  playerId: string,
  pendingInputs: readonly GuestPredictionInput[],
  elapsedSinceSnapshotMs: number,
): SimulationSnapshot {
  if (snapshot.lifecycle !== 'running' || pendingInputs.length === 0) {
    return snapshot
  }

  const playerIndex = snapshot.players.findIndex(player => player.id === playerId)

  if (playerIndex === -1) {
    return snapshot
  }

  const latestInput = pendingInputs[pendingInputs.length - 1]

  if (!latestInput) {
    return snapshot
  }

  const players = snapshot.players.slice()
  const basePlayer = players[playerIndex]

  if (!basePlayer) {
    return snapshot
  }

  const predictedSeconds = Math.min(
    Math.max(0, elapsedSinceSnapshotMs),
    MAX_PRESENTATION_PREDICTION_MS,
  ) / 1000
  const player: SimulationSnapshot['players'][number] = { ...basePlayer }

  players[playerIndex] = player

  const movement = normalizeVector(latestInput.move)
  const aim = normalizeVector(latestInput.aim)
  const alive = player.status === 'alive'
  const velocity = alive
    ? {
        x: movement.x * player.movementSpeed,
        y: movement.y * player.movementSpeed,
      }
    : { x: 0, y: 0 }

  player.movementIntent = alive ? movement : { x: 0, y: 0 }
  player.velocity = velocity
  player.firing = alive && latestInput.fire

  if (vectorActive(aim)) {
    player.aimDirection = aim
  } else if (vectorActive(movement)) {
    player.aimDirection = movement
  }

  if (alive) {
    player.position = {
      x: player.position.x + velocity.x * predictedSeconds,
      y: player.position.y + velocity.y * predictedSeconds,
    }
  }

  return {
    ...snapshot,
    players,
  }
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
