import type { MovementIntent } from './types'

const TOUCH_DEADZONE = 0.08

export interface RuntimeTouchCapabilityTarget {
  matchMedia?: (query: string) => { matches: boolean }
  navigator?: {
    maxTouchPoints?: number
  }
}

export function isTouchControlCapable(target: RuntimeTouchCapabilityTarget): boolean {
  return (target.navigator?.maxTouchPoints ?? 0) > 0
    || target.matchMedia?.('(pointer: coarse)').matches === true
}

export function touchIntentFromNippleVector(vector: MovementIntent | null | undefined): MovementIntent {
  if (!vector) {
    return { x: 0, y: 0 }
  }

  const x = clampIntent(vector.x)
  const y = clampIntent(-vector.y)

  if (Math.hypot(x, y) < TOUCH_DEADZONE) {
    return { x: 0, y: 0 }
  }

  return { x, y }
}

function clampIntent(value: number): number {
  return Math.max(-1, Math.min(1, value))
}
