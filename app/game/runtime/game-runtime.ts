import { KeyboardInputLayer } from './keyboard-input'
import type {
  GameRuntimeSnapshot,
  MovementIntent,
  RuntimeEventTarget,
  RuntimeShellState,
  RuntimeViewport,
  RuntimeWeaponSwitchIntent,
} from './types'

export class GameRuntimeController {
  private readonly input: KeyboardInputLayer
  private listenersAttached = false
  private shell: RuntimeShellState

  private readonly handleResize: EventListener = () => {
    this.resize()
  }

  private readonly handleFocus: EventListener = () => {
    this.focus()
  }

  private readonly handleBlur: EventListener = () => {
    this.blur()
  }

  constructor(private readonly target: RuntimeEventTarget) {
    this.input = new KeyboardInputLayer(target)
    this.shell = {
      status: 'idle',
      viewport: this.readViewport(),
      focused: this.target.document.hasFocus(),
      startedAt: null,
      stoppedAt: null,
    }
  }

  start(): void {
    if (this.shell.status === 'disposed') {
      throw new Error('Cannot start a disposed game runtime.')
    }

    if (this.shell.status === 'running') {
      return
    }

    this.attachLifecycleListeners()
    this.input.start()
    this.shell = {
      ...this.shell,
      status: 'running',
      viewport: this.readViewport(),
      focused: this.target.document.hasFocus(),
      startedAt: Date.now(),
      stoppedAt: null,
    }
  }

  stop(): void {
    if (this.shell.status !== 'running') {
      this.input.stop()
      return
    }

    this.detachLifecycleListeners()
    this.input.stop()
    this.shell = {
      ...this.shell,
      status: 'stopped',
      stoppedAt: Date.now(),
    }
  }

  resize(viewport: RuntimeViewport = this.readViewport()): void {
    this.shell = {
      ...this.shell,
      viewport,
    }
  }

  focus(): void {
    this.shell = {
      ...this.shell,
      focused: true,
    }
  }

  blur(): void {
    this.input.releaseAll()
    this.shell = {
      ...this.shell,
      focused: false,
    }
  }

  cleanup(): void {
    if (this.shell.status === 'disposed') {
      return
    }

    this.stop()
    this.detachLifecycleListeners()
    this.shell = {
      ...this.shell,
      status: 'disposed',
    }
  }

  snapshot(): GameRuntimeSnapshot {
    return {
      shell: { ...this.shell },
      input: this.input.snapshot(),
    }
  }

  setTouchMovement(movement: MovementIntent): void {
    this.input.setTouchMovement(movement)
  }

  setTouchAim(aim: MovementIntent, firing: boolean): void {
    this.input.setTouchAim(aim, firing)
  }

  switchTouchWeapon(switchWeapon: RuntimeWeaponSwitchIntent): void {
    this.input.switchTouchWeapon(switchWeapon)
  }

  releaseTouchInput(): void {
    this.input.releaseTouchInput()
  }

  private attachLifecycleListeners(): void {
    if (this.listenersAttached) {
      return
    }

    this.target.addEventListener('resize', this.handleResize)
    this.target.addEventListener('focus', this.handleFocus)
    this.target.addEventListener('blur', this.handleBlur)
    this.listenersAttached = true
  }

  private detachLifecycleListeners(): void {
    if (!this.listenersAttached) {
      return
    }

    this.target.removeEventListener('resize', this.handleResize)
    this.target.removeEventListener('focus', this.handleFocus)
    this.target.removeEventListener('blur', this.handleBlur)
    this.listenersAttached = false
  }

  private readViewport(): RuntimeViewport {
    return {
      width: this.target.innerWidth,
      height: this.target.innerHeight,
    }
  }
}

export function createGameRuntime(target: RuntimeEventTarget): GameRuntimeController {
  return new GameRuntimeController(target)
}
