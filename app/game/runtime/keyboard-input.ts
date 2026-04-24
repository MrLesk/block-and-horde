import type { MovementIntent, RuntimeEventTarget, RuntimeInputState } from './types'

const movementKeys: Record<string, MovementIntent> = {
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  KeyA: { x: -1, y: 0 },
  KeyD: { x: 1, y: 0 },
  KeyS: { x: 0, y: 1 },
  KeyW: { x: 0, y: -1 },
}

export class KeyboardInputLayer {
  private readonly pressedCodes = new Set<string>()
  private running = false

  private readonly handleKeyDown: EventListener = (event) => {
    this.trackKey(event as KeyboardEvent)
  }

  private readonly handleKeyUp: EventListener = (event) => {
    this.releaseKey(event as KeyboardEvent)
  }

  constructor(private readonly target: RuntimeEventTarget) {}

  start(): void {
    if (this.running) {
      return
    }

    this.running = true
    this.target.addEventListener('keydown', this.handleKeyDown)
    this.target.addEventListener('keyup', this.handleKeyUp)
  }

  stop(): void {
    if (!this.running) {
      this.releaseAll()
      return
    }

    this.target.removeEventListener('keydown', this.handleKeyDown)
    this.target.removeEventListener('keyup', this.handleKeyUp)
    this.running = false
    this.releaseAll()
  }

  releaseAll(): void {
    this.pressedCodes.clear()
  }

  snapshot(): RuntimeInputState {
    return {
      movementIntent: this.readMovementIntent(),
      pressedMovementKeys: Array.from(this.pressedCodes).sort(),
    }
  }

  private trackKey(event: KeyboardEvent): void {
    if (!movementKeys[event.code]) {
      return
    }

    event.preventDefault()
    this.pressedCodes.add(event.code)
  }

  private releaseKey(event: KeyboardEvent): void {
    if (!movementKeys[event.code]) {
      return
    }

    event.preventDefault()
    this.pressedCodes.delete(event.code)
  }

  private readMovementIntent(): MovementIntent {
    const intent = { x: 0, y: 0 }

    for (const code of this.pressedCodes) {
      const movement = movementKeys[code]

      if (movement) {
        intent.x += movement.x
        intent.y += movement.y
      }
    }

    return {
      x: Math.sign(intent.x),
      y: Math.sign(intent.y),
    }
  }
}
