import {
  weaponIds,
  type LocalFighter,
  type Vector2,
  type WeaponSwitchIntent,
} from './contracts'
import type { GamepadReading } from './local-roster'

const stickDeadzone = 0.18
const fireThreshold = 0.5
const defaultAim: Vector2 = { x: 1, y: 0 }

export interface SampledControls {
  movement: Vector2
  aim: Vector2
  fire: boolean
  weaponSwitch: WeaponSwitchIntent
}

export interface TouchControlsState {
  movement: Vector2
  aim: Vector2
  aiming: boolean
}

export class BrowserInputHub {
  readonly #keys = new Set<string>()
  readonly #lastAim = new Map<string, Vector2>()
  readonly #previousGamepadButtons = new Map<number, boolean[]>()
  readonly #previousPauseButtons = new Map<number, boolean>()
  #primarySwitch: WeaponSwitchIntent = 'none'
  #pauseRequested = false
  #mouseAim?: Vector2
  #mouseFire = false
  #touch: TouchControlsState = {
    movement: { x: 0, y: 0 },
    aim: defaultAim,
    aiming: false,
  }
  #canvas?: HTMLCanvasElement

  attach(canvas: HTMLCanvasElement): void {
    if (this.#canvas) {
      return
    }
    this.#canvas = canvas
    window.addEventListener('keydown', this.#onKeyDown)
    window.addEventListener('keyup', this.#onKeyUp)
    window.addEventListener('mouseup', this.#onMouseUp)
    window.addEventListener('blur', this.#releaseHeldControls)
    document.addEventListener('visibilitychange', this.#onVisibilityChange)
    canvas.addEventListener('pointermove', this.#onPointerMove)
    canvas.addEventListener('pointerdown', this.#onPointerDown)
    canvas.addEventListener('wheel', this.#onWheel, { passive: false })
  }

  detach(): void {
    const canvas = this.#canvas
    if (!canvas) {
      return
    }
    window.removeEventListener('keydown', this.#onKeyDown)
    window.removeEventListener('keyup', this.#onKeyUp)
    window.removeEventListener('mouseup', this.#onMouseUp)
    window.removeEventListener('blur', this.#releaseHeldControls)
    document.removeEventListener('visibilitychange', this.#onVisibilityChange)
    canvas.removeEventListener('pointermove', this.#onPointerMove)
    canvas.removeEventListener('pointerdown', this.#onPointerDown)
    canvas.removeEventListener('wheel', this.#onWheel)
    this.#canvas = undefined
    this.#lastAim.clear()
    this.#previousGamepadButtons.clear()
    this.#previousPauseButtons.clear()
    this.#pauseRequested = false
    this.#mouseAim = undefined
    this.releaseHeldControls()
  }

  setTouch(state: TouchControlsState): void {
    this.#touch = {
      movement: normalizeVector(state.movement),
      aim: normalizeVector(state.aim),
      aiming: state.aiming,
    }
  }

  switchWeapon(intent: Exclude<WeaponSwitchIntent, 'none'>): void {
    this.#primarySwitch = intent
  }

  requestPause(): void {
    this.#pauseRequested = true
  }

  consumePauseRequest(gamepads: readonly GamepadReading[]): boolean {
    let requested = this.#pauseRequested
    this.#pauseRequested = false
    const connectedIndices = new Set<number>()
    for (const gamepad of gamepads) {
      if (!gamepad.connected) {
        continue
      }
      connectedIndices.add(gamepad.index)
      const startPressed = Boolean(gamepad.buttons[9]?.pressed)
      if (startPressed && !this.#previousPauseButtons.get(gamepad.index)) {
        requested = true
      }
      this.#previousPauseButtons.set(gamepad.index, startPressed)
    }
    for (const index of this.#previousPauseButtons.keys()) {
      if (!connectedIndices.has(index)) {
        this.#previousPauseButtons.delete(index)
      }
    }
    return requested
  }

  releaseHeldControls(): void {
    this.#keys.clear()
    this.#primarySwitch = 'none'
    this.#pauseRequested = false
    this.#mouseFire = false
    this.#touch = {
      movement: { x: 0, y: 0 },
      aim: this.#touch.aim,
      aiming: false,
    }
  }

  sample(fighter: LocalFighter, gamepad?: GamepadReading): SampledControls {
    if (fighter.controls === 'gamepad') {
      const sampled = sampleGamepadControls(
        gamepad,
        this.#lastAim.get(fighter.inputSourceId) ?? defaultAim,
        this.#previousGamepadButtons,
      )
      this.#lastAim.set(fighter.inputSourceId, sampled.aim)
      return sampled
    }

    const keyboardMovement = normalizeVector({
      x: Number(this.#keys.has('KeyD')) - Number(this.#keys.has('KeyA')),
      y: Number(this.#keys.has('KeyW')) - Number(this.#keys.has('KeyS')),
    })
    const touchMovement = this.#touch.movement
    const movement = vectorLength(touchMovement) > 0 ? touchMovement : keyboardMovement
    const currentAim = this.#touch.aiming
      ? this.#touch.aim
      : (this.#mouseAim ?? { x: 0, y: 0 })
    const aim = retainAim(currentAim, this.#lastAim.get(fighter.inputSourceId) ?? defaultAim)
    this.#lastAim.set(fighter.inputSourceId, aim)
    const weaponSwitch = this.#primarySwitch
    this.#primarySwitch = 'none'
    return {
      movement,
      aim,
      fire: this.#touch.aiming || this.#mouseFire,
      weaponSwitch,
    }
  }

  readonly #onKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat || isTextEntry(event.target)) {
      return
    }
    if (event.code === 'Escape') {
      event.preventDefault()
      this.#pauseRequested = true
      return
    }
    this.#keys.add(event.code)
    const switchIntent = keyboardWeaponIntent(event.code)
    if (switchIntent !== 'none') {
      event.preventDefault()
      this.#primarySwitch = switchIntent
    }
  }

  readonly #onKeyUp = (event: KeyboardEvent): void => {
    this.#keys.delete(event.code)
  }

  readonly #onPointerMove = (event: PointerEvent): void => {
    if (event.pointerType === 'touch' || !this.#canvas) {
      return
    }
    const bounds = this.#canvas.getBoundingClientRect()
    this.#mouseAim = normalizeVector({
      x: event.clientX - (bounds.left + bounds.width / 2),
      y: (bounds.top + bounds.height / 2) - event.clientY,
    })
  }

  readonly #onPointerDown = (event: PointerEvent): void => {
    if (event.pointerType !== 'touch' && event.button === 0) {
      this.#mouseFire = true
    }
  }

  readonly #onMouseUp = (event: MouseEvent): void => {
    if (event.button === 0) {
      this.#mouseFire = false
    }
  }

  readonly #onWheel = (event: WheelEvent): void => {
    event.preventDefault()
    this.#primarySwitch = event.deltaY < 0 ? 'previous' : 'next'
  }

  readonly #releaseHeldControls = (): void => this.releaseHeldControls()

  readonly #onVisibilityChange = (): void => {
    if (document.visibilityState === 'hidden') {
      this.releaseHeldControls()
    }
  }
}

export function sampleGamepadControls(
  gamepad: GamepadReading | undefined,
  lastAim: Vector2,
  previousButtons: Map<number, boolean[]> = new Map(),
): SampledControls {
  if (!gamepad?.connected) {
    return {
      movement: { x: 0, y: 0 },
      aim: lastAim,
      fire: false,
      weaponSwitch: 'none',
    }
  }
  const movement = applyDeadzone(gamepad.axes[0] ?? 0, -(gamepad.axes[1] ?? 0))
  const sampledAim = applyDeadzone(gamepad.axes[2] ?? 0, -(gamepad.axes[3] ?? 0))
  const aim = retainAim(sampledAim, lastAim)
  const currentButtons = gamepad.buttons.map(button => button.pressed)
  const previous = previousButtons.get(gamepad.index) ?? []
  let weaponSwitch: WeaponSwitchIntent = 'none'
  if (currentButtons[4] && !previous[4]) {
    weaponSwitch = 'previous'
  } else if (currentButtons[5] && !previous[5]) {
    weaponSwitch = 'next'
  }
  previousButtons.set(gamepad.index, currentButtons)
  const trigger = gamepad.buttons[7]
  return {
    movement,
    aim,
    fire: Boolean(trigger && (trigger.pressed || trigger.value >= fireThreshold)),
    weaponSwitch,
  }
}

export function applyDeadzone(x: number, y: number): Vector2 {
  const magnitude = Math.hypot(x, y)
  if (!Number.isFinite(magnitude) || magnitude <= stickDeadzone) {
    return { x: 0, y: 0 }
  }
  const normalizedMagnitude = Math.min(1, (magnitude - stickDeadzone) / (1 - stickDeadzone))
  return {
    x: x / magnitude * normalizedMagnitude,
    y: y / magnitude * normalizedMagnitude,
  }
}

export function keyboardWeaponIntent(code: string): WeaponSwitchIntent {
  if (code === 'KeyQ') {
    return 'previous'
  }
  if (code === 'KeyE') {
    return 'next'
  }
  const digit = code === 'Digit0' ? 10 : Number(code.slice(5))
  return code.startsWith('Digit') && digit >= 1 && digit <= 10
    ? weaponIds[digit - 1]!
    : 'none'
}

function normalizeVector(vector: Vector2): Vector2 {
  const magnitude = vectorLength(vector)
  if (!Number.isFinite(magnitude) || magnitude === 0) {
    return { x: 0, y: 0 }
  }
  if (magnitude <= 1) {
    return { ...vector }
  }
  return { x: vector.x / magnitude, y: vector.y / magnitude }
}

function retainAim(candidate: Vector2, previous: Vector2): Vector2 {
  return vectorLength(candidate) > 0 ? normalizeVector(candidate) : previous
}

function vectorLength(vector: Vector2): number {
  return Math.hypot(vector.x, vector.y)
}

function isTextEntry(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement
    || target instanceof HTMLTextAreaElement
    || (target instanceof HTMLElement && target.isContentEditable)
}
