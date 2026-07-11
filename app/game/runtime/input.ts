import {
  keyboardControlIds,
  weaponIds,
  type KeyboardControlId,
  type LocalFighter,
  type Vector2,
  type WeaponSwitchIntent,
} from './contracts'
import type { GamepadReading } from './local-roster'

const stickDeadzone = 0.18
const fireThreshold = 0.5
const defaultAim: Vector2 = { x: 1, y: 0 }
const cursorArriveWorldUnits = 0.25
const cursorAimWorldUnits = 0.05

export interface KeyboardLayout {
  up: string
  down: string
  left: string
  right: string
  fire: string
  previous: string
  next: string
}

export const keyboardLayouts: Record<KeyboardControlId, KeyboardLayout> = {
  'keyboard-1': { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', fire: 'ShiftLeft', previous: 'KeyQ', next: 'KeyE' },
  'keyboard-2': { up: 'KeyI', down: 'KeyK', left: 'KeyJ', right: 'KeyL', fire: 'KeyH', previous: 'KeyU', next: 'KeyO' },
  'keyboard-3': { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', fire: 'ShiftRight', previous: 'Comma', next: 'Period' },
  'keyboard-4': { up: 'Numpad8', down: 'Numpad5', left: 'Numpad4', right: 'Numpad6', fire: 'Numpad0', previous: 'Numpad7', next: 'Numpad9' },
}

const boundMovementAndFireCodes = new Set(Object.values(keyboardLayouts)
  .flatMap(layout => [layout.up, layout.down, layout.left, layout.right, layout.fire]))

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

export interface CursorContext {
  cameraCenter: Vector2
  cameraVerticalWorldSize: number
  fighterPosition: Vector2 | undefined
}

export class BrowserInputHub {
  readonly #keys = new Set<string>()
  readonly #lastAim = new Map<string, Vector2>()
  readonly #previousGamepadButtons = new Map<number, boolean[]>()
  readonly #previousPauseButtons = new Map<number, boolean>()
  readonly #pendingSwitches = new Map<string, WeaponSwitchIntent>()
  #pauseRequested = false
  #cursor?: Vector2
  #mouseFire = false
  #mouseFollow = false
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
    canvas.addEventListener('contextmenu', this.#onContextMenu)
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
    canvas.removeEventListener('contextmenu', this.#onContextMenu)
    canvas.removeEventListener('wheel', this.#onWheel)
    this.#canvas = undefined
    this.#lastAim.clear()
    this.#previousGamepadButtons.clear()
    this.#previousPauseButtons.clear()
    this.#cursor = undefined
    this.releaseHeldControls()
  }

  setTouch(state: TouchControlsState): void {
    this.#touch = {
      movement: normalizeVector(state.movement),
      aim: normalizeVector(state.aim),
      aiming: state.aiming,
    }
  }

  switchTouchWeapon(intent: Exclude<WeaponSwitchIntent, 'none'>): void {
    this.#pendingSwitches.set('touch', intent)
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
    this.#pendingSwitches.clear()
    this.#pauseRequested = false
    this.#mouseFire = false
    this.#mouseFollow = false
    this.#touch = {
      movement: { x: 0, y: 0 },
      aim: this.#touch.aim,
      aiming: false,
    }
  }

  sample(fighter: LocalFighter, gamepad?: GamepadReading, cursor?: CursorContext): SampledControls {
    if (fighter.controls === 'gamepad') {
      const sampled = sampleGamepadControls(
        gamepad,
        this.#lastAim.get(fighter.inputSourceId) ?? defaultAim,
        this.#previousGamepadButtons,
      )
      this.#lastAim.set(fighter.inputSourceId, sampled.aim)
      return sampled
    }
    if (fighter.controls === 'mouse') {
      return this.#sampleMouse(fighter.inputSourceId, cursor)
    }
    if (fighter.controls === 'touch') {
      return this.#sampleTouch(fighter.inputSourceId)
    }
    if (fighter.controls === 'combined') {
      return this.#sampleCombined(fighter.inputSourceId, cursor)
    }
    return this.#sampleKeyboard(fighter.controls, fighter.inputSourceId)
  }

  #sampleKeyboard(controls: KeyboardControlId, inputSourceId: string): SampledControls {
    const movement = keyboardMovement(controls, this.#keys)
    return {
      movement,
      aim: this.#retainAim(inputSourceId, movement),
      fire: this.#keys.has(keyboardLayouts[controls].fire),
      weaponSwitch: this.#takeSwitch(controls),
    }
  }

  #sampleMouse(inputSourceId: string, cursor?: CursorContext): SampledControls {
    const offset = this.#cursorOffset(cursor)
    const controls = cursorControls(offset, this.#mouseFollow)
    return {
      movement: controls.movement,
      aim: this.#retainAim(inputSourceId, controls.aimCandidate),
      fire: this.#mouseFire,
      weaponSwitch: this.#takeSwitch('mouse'),
    }
  }

  #sampleTouch(inputSourceId: string): SampledControls {
    return {
      movement: this.#touch.movement,
      aim: this.#retainAim(inputSourceId, this.#touch.aiming ? this.#touch.aim : { x: 0, y: 0 }),
      fire: this.#touch.aiming,
      weaponSwitch: this.#takeSwitch('touch'),
    }
  }

  #sampleCombined(inputSourceId: string, cursor?: CursorContext): SampledControls {
    const offset = this.#cursorOffset(cursor)
    const mouse = cursorControls(offset, this.#mouseFollow)
    const keyboard = keyboardMovement('keyboard-1', this.#keys)
    const movement = vectorLength(this.#touch.movement) > 0
      ? this.#touch.movement
      : vectorLength(keyboard) > 0 ? keyboard : mouse.movement
    const aimCandidate = this.#touch.aiming ? this.#touch.aim : mouse.aimCandidate
    return {
      movement,
      aim: this.#retainAim(inputSourceId, aimCandidate),
      fire: this.#touch.aiming || this.#mouseFire || this.#keys.has(keyboardLayouts['keyboard-1'].fire),
      weaponSwitch: this.#takeSwitch('touch', 'mouse', 'keyboard-1'),
    }
  }

  #takeSwitch(...sources: string[]): WeaponSwitchIntent {
    for (const source of sources) {
      const intent = this.#pendingSwitches.get(source)
      if (intent) {
        this.#pendingSwitches.delete(source)
        return intent
      }
    }
    return 'none'
  }

  #retainAim(inputSourceId: string, candidate: Vector2): Vector2 {
    const aim = retainAim(candidate, this.#lastAim.get(inputSourceId) ?? defaultAim)
    this.#lastAim.set(inputSourceId, aim)
    return aim
  }

  #cursorOffset(cursor?: CursorContext): Vector2 | undefined {
    if (!cursor?.fighterPosition || !this.#cursor || !this.#canvas) {
      return undefined
    }
    return cursorFighterOffset(this.#cursor, this.#canvas.getBoundingClientRect(), cursor)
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
    if (boundMovementAndFireCodes.has(event.code)) {
      event.preventDefault()
      this.#keys.add(event.code)
      return
    }
    const switchIntent = keyboardSwitchIntent(event.code)
    if (switchIntent) {
      event.preventDefault()
      this.#pendingSwitches.set(switchIntent[0], switchIntent[1])
    }
  }

  readonly #onKeyUp = (event: KeyboardEvent): void => {
    this.#keys.delete(event.code)
  }

  readonly #onPointerMove = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') {
      return
    }
    this.#cursor = { x: event.clientX, y: event.clientY }
  }

  readonly #onPointerDown = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') {
      return
    }
    this.#cursor = { x: event.clientX, y: event.clientY }
    if (event.button === 0) {
      this.#mouseFire = true
    } else if (event.button === 2) {
      event.preventDefault()
      this.#mouseFollow = true
    }
  }

  readonly #onMouseUp = (event: MouseEvent): void => {
    if (event.button === 0) {
      this.#mouseFire = false
    } else if (event.button === 2) {
      this.#mouseFollow = false
    }
  }

  readonly #onContextMenu = (event: Event): void => {
    event.preventDefault()
  }

  readonly #onWheel = (event: WheelEvent): void => {
    event.preventDefault()
    this.#pendingSwitches.set('mouse', event.deltaY < 0 ? 'previous' : 'next')
  }

  readonly #releaseHeldControls = (): void => this.releaseHeldControls()

  readonly #onVisibilityChange = (): void => {
    if (document.visibilityState === 'hidden') {
      this.releaseHeldControls()
    }
  }
}

export function keyboardFireControl(code: string): KeyboardControlId | undefined {
  return keyboardControlIds.find(controls => keyboardLayouts[controls].fire === code)
}

export function keyboardSwitchIntent(code: string): [KeyboardControlId, WeaponSwitchIntent] | undefined {
  for (const controls of keyboardControlIds) {
    const layout = keyboardLayouts[controls]
    if (layout.previous === code) {
      return [controls, 'previous']
    }
    if (layout.next === code) {
      return [controls, 'next']
    }
  }
  const digit = code === 'Digit0' ? 10 : Number(code.slice(5))
  return code.startsWith('Digit') && digit >= 1 && digit <= 10
    ? ['keyboard-1', weaponIds[digit - 1]!]
    : undefined
}

export function keyboardMovement(controls: KeyboardControlId, keys: ReadonlySet<string>): Vector2 {
  const layout = keyboardLayouts[controls]
  return normalizeVector({
    x: Number(keys.has(layout.right)) - Number(keys.has(layout.left)),
    y: Number(keys.has(layout.up)) - Number(keys.has(layout.down)),
  })
}

export function cursorFighterOffset(
  cursor: Vector2,
  bounds: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
  context: CursorContext,
): Vector2 | undefined {
  if (!context.fighterPosition || bounds.width <= 0 || bounds.height <= 0) {
    return undefined
  }
  const worldPerPixel = context.cameraVerticalWorldSize / bounds.height
  return {
    x: context.cameraCenter.x + (cursor.x - bounds.left - bounds.width / 2) * worldPerPixel - context.fighterPosition.x,
    y: context.cameraCenter.y + (bounds.top + bounds.height / 2 - cursor.y) * worldPerPixel - context.fighterPosition.y,
  }
}

export function cursorControls(
  offset: Vector2 | undefined,
  follow: boolean,
): { movement: Vector2, aimCandidate: Vector2 } {
  if (!offset) {
    return { movement: { x: 0, y: 0 }, aimCandidate: { x: 0, y: 0 } }
  }
  const distance = vectorLength(offset)
  return {
    movement: follow && distance > cursorArriveWorldUnits
      ? { x: offset.x / distance, y: offset.y / distance }
      : { x: 0, y: 0 },
    aimCandidate: distance > cursorAimWorldUnits ? offset : { x: 0, y: 0 },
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
