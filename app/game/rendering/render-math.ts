import type { SimulationVector } from '../simulation'
import type { GameRenderBounds } from './types'

export function nonZeroVector(vector: SimulationVector): SimulationVector | null {
  return Math.hypot(vector.x, vector.y) > 0.001 ? vector : null
}

export function stableEntityPhase(id: string): number {
  let hash = 0

  for (let index = 0; index < id.length; index += 1) {
    hash += id.charCodeAt(index)
  }

  return hash
}

export function normalizeVector(vector: SimulationVector): SimulationVector {
  const length = Math.hypot(vector.x, vector.y)

  if (length === 0) {
    return { x: 0, y: 0 }
  }

  return {
    x: vector.x / length,
    y: vector.y / length,
  }
}

export function vectorFromAngle(angle: number): SimulationVector {
  return {
    x: Math.cos(angle),
    y: Math.sin(angle),
  }
}

export function addVectors(left: SimulationVector, right: SimulationVector): SimulationVector {
  return {
    x: left.x + right.x,
    y: left.y + right.y,
  }
}

export function subtractVectors(left: SimulationVector, right: SimulationVector): SimulationVector {
  return {
    x: left.x - right.x,
    y: left.y - right.y,
  }
}

export function scaleVector(vector: SimulationVector, scale: number): SimulationVector {
  return {
    x: vector.x * scale,
    y: vector.y * scale,
  }
}

export function cloneVector(vector: SimulationVector): SimulationVector {
  return {
    x: vector.x,
    y: vector.y,
  }
}

export function cloneBounds(bounds: GameRenderBounds): GameRenderBounds {
  return {
    min: cloneVector(bounds.min),
    max: cloneVector(bounds.max),
  }
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
