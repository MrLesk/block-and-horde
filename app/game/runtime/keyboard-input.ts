import type {
  MovementIntent,
  RuntimeGamepadLike,
  RuntimeEventTarget,
  RuntimeInputDeviceKind,
  RuntimeInputDeviceState,
  RuntimeInputSource,
  RuntimeInputState,
  RuntimePlayerInputState,
  RuntimePlayerSlot,
  RuntimeWeaponSwitchIntent,
} from './types'
import { simulationPlayerIds } from '../simulation'

const playerSlots = simulationPlayerIds satisfies readonly RuntimePlayerSlot[]
const mousePlayer = 'player3' satisfies RuntimePlayerSlot
const touchPlayer = 'player1' satisfies RuntimePlayerSlot

const movementKeys = playerKeyMap({
  player1: {
    KeyA: { x: -1, y: 0 },
    KeyD: { x: 1, y: 0 },
    KeyS: { x: 0, y: 1 },
    KeyW: { x: 0, y: -1 },
  },
  player2: {
    ArrowDown: { x: 0, y: 1 },
    ArrowLeft: { x: -1, y: 0 },
    ArrowRight: { x: 1, y: 0 },
    ArrowUp: { x: 0, y: -1 },
  },
})

const aimKeys = playerKeyMap({
  player2: {
    KeyI: { x: 0, y: -1 },
    KeyJ: { x: -1, y: 0 },
    KeyK: { x: 0, y: 1 },
    KeyL: { x: 1, y: 0 },
  },
})

const fireKeys: Record<string, RuntimePlayerSlot> = {
  ShiftLeft: 'player1',
  ShiftRight: 'player2',
}

const mouseFireKeys = new Set(['Space'])
const weaponKeys: Record<string, { player: RuntimePlayerSlot, switchWeapon: RuntimeWeaponSwitchIntent }> = {
  KeyE: { player: 'player1', switchWeapon: 'next' },
  KeyQ: { player: 'player1', switchWeapon: 'previous' },
  Comma: { player: 'player2', switchWeapon: 'previous' },
  Period: { player: 'player2', switchWeapon: 'next' },
}

const startKeys = new Set(['Enter'])
const gamepadSlotIndex = Object.fromEntries(playerSlots.map((player, index) => [player, index])) as Record<RuntimePlayerSlot, number>
const GAMEPAD_DEADZONE = 0.28
const GAMEPAD_FIRE_BUTTON = 0
const GAMEPAD_PREVIOUS_WEAPON_BUTTON = 4
const GAMEPAD_NEXT_WEAPON_BUTTON = 5
const GAMEPAD_START_BUTTON = 9
const MOUSE_POINTER_DEADZONE = 0.08
const MOUSE_PRIMARY_BUTTON = 1
const MOUSE_SECONDARY_BUTTON = 2

export class KeyboardInputLayer {
  private readonly pressedAimCodes = playerSetRecord()

  private readonly pressedFireCodes = new Set<string>()
  private readonly pressedMovementCodes = playerSetRecord()
  private readonly pressedMouseFireCodes = new Set<string>()

  private readonly pendingWeaponSwitch = playerWeaponSwitchRecord()

  private readonly previousGamepadButtonsByIndex = new Map<number, Set<number>>()
  private mouseLeftDown = false
  private mouseRightDown = false
  private mousePointer: MovementIntent = { x: 0, y: 0 }
  private mousePointerActive = false
  private pendingMouseWeaponSwitch: RuntimeWeaponSwitchIntent = 'none'
  private pendingStart = false
  private running = false
  private touchAim: MovementIntent = { x: 0, y: 0 }
  private touchFiring = false
  private touchMovement: MovementIntent = { x: 0, y: 0 }
  private pendingTouchWeaponSwitch: RuntimeWeaponSwitchIntent = 'none'

  private readonly handleKeyDown: EventListener = (event) => {
    this.trackKey(event as KeyboardEvent, true)
  }

  private readonly handleKeyUp: EventListener = (event) => {
    this.trackKey(event as KeyboardEvent, false)
  }

  private readonly handlePointerDown: EventListener = (event) => {
    this.trackPointer(event as MouseEvent)
  }

  private readonly handlePointerMove: EventListener = (event) => {
    this.trackPointer(event as MouseEvent)
  }

  private readonly handlePointerUp: EventListener = (event) => {
    this.trackPointer(event as MouseEvent)
  }

  private readonly handleContextMenu: EventListener = (event) => {
    event.preventDefault()
  }

  private readonly handleWheel: EventListener = (event) => {
    const wheelEvent = event as WheelEvent

    if (wheelEvent.deltaY === 0) {
      return
    }

    wheelEvent.preventDefault()
    this.pendingMouseWeaponSwitch = wheelEvent.deltaY > 0 ? 'next' : 'previous'
  }

  constructor(private readonly target: RuntimeEventTarget) {}

  start(): void {
    if (this.running) {
      return
    }

    this.running = true
    this.target.addEventListener('keydown', this.handleKeyDown)
    this.target.addEventListener('keyup', this.handleKeyUp)
    this.target.addEventListener('pointerdown', this.handlePointerDown)
    this.target.addEventListener('pointermove', this.handlePointerMove)
    this.target.addEventListener('pointerup', this.handlePointerUp)
    this.target.addEventListener('contextmenu', this.handleContextMenu)
    this.target.addEventListener('wheel', this.handleWheel, { passive: false })
  }

  stop(): void {
    if (!this.running) {
      this.releaseAll()
      return
    }

    this.target.removeEventListener('keydown', this.handleKeyDown)
    this.target.removeEventListener('keyup', this.handleKeyUp)
    this.target.removeEventListener('pointerdown', this.handlePointerDown)
    this.target.removeEventListener('pointermove', this.handlePointerMove)
    this.target.removeEventListener('pointerup', this.handlePointerUp)
    this.target.removeEventListener('contextmenu', this.handleContextMenu)
    this.target.removeEventListener('wheel', this.handleWheel)
    this.running = false
    this.releaseAll()
  }

  releaseAll(): void {
    for (const player of playerSlots) {
      this.pressedAimCodes[player].clear()
      this.pressedMovementCodes[player].clear()
      this.pendingWeaponSwitch[player] = 'none'
    }

    this.pressedFireCodes.clear()
    this.pressedMouseFireCodes.clear()
    this.previousGamepadButtonsByIndex.clear()
    this.mouseLeftDown = false
    this.mouseRightDown = false
    this.mousePointerActive = false
    this.pendingMouseWeaponSwitch = 'none'
    this.pendingStart = false
    this.releaseTouchInput()
  }

  snapshot(): RuntimeInputState {
    const gamepadInputs = this.readGamepadInputs()
    const mouseInput = this.readMouseInput()
    const touchInput = this.readTouchInput()
    const players = {} as Record<RuntimePlayerSlot, RuntimePlayerInputState>

    for (const player of playerSlots) {
      players[player] = this.readPlayerInput(
        player,
        gamepadInputs.players[player],
        player === mousePlayer ? mouseInput : emptyMouseInput(),
        player === touchPlayer ? touchInput : emptyTouchInput(),
      )
    }

    const input = {
      players,
      devices: [
        this.readKeyboardDeviceInput('keyboard-left', 'Keyboard left side', 'player1'),
        this.readKeyboardDeviceInput('keyboard-right', 'Keyboard right side', 'player2'),
        inputDeviceFromState('mouse', 'mouse', 'Mouse', playerInputFromMouse(mouseInput)),
        inputDeviceFromState('touchscreen', 'touch', 'Touchscreen', playerInputFromTouch(touchInput)),
        ...gamepadInputs.devices,
      ],
      startRequested: this.pendingStart || gamepadInputs.startRequested,
    }

    for (const player of playerSlots) {
      this.pendingWeaponSwitch[player] = 'none'
    }
    this.pendingStart = false
    this.pendingMouseWeaponSwitch = 'none'
    this.pendingTouchWeaponSwitch = 'none'

    return input
  }

  setTouchMovement(movement: MovementIntent): void {
    this.touchMovement = clampMovementIntent(movement)
  }

  setTouchAim(aim: MovementIntent, firing: boolean): void {
    this.touchAim = clampMovementIntent(aim)
    this.touchFiring = firing
  }

  switchTouchWeapon(switchWeapon: RuntimeWeaponSwitchIntent): void {
    if (switchWeapon === 'next' || switchWeapon === 'previous') {
      this.pendingTouchWeaponSwitch = switchWeapon
    }
  }

  releaseTouchInput(): void {
    this.touchMovement = { x: 0, y: 0 }
    this.touchAim = { x: 0, y: 0 }
    this.touchFiring = false
    this.pendingTouchWeaponSwitch = 'none'
  }

  private trackKey(event: KeyboardEvent, pressed: boolean): void {
    const playerWithMovement = playerSlots.find(player => movementKeys[player][event.code])
    const playerWithAim = playerSlots.find(player => aimKeys[player][event.code])
    const firePlayer = fireKeys[event.code]
    const mouseFire = mouseFireKeys.has(event.code)
    const weaponKey = weaponKeys[event.code]

    if (!playerWithMovement && !playerWithAim && !firePlayer && !mouseFire && !weaponKey && !startKeys.has(event.code)) {
      return
    }

    event.preventDefault()

    if (playerWithMovement) {
      updatePressedCode(this.pressedMovementCodes[playerWithMovement], event.code, pressed)
    }

    if (playerWithAim) {
      updatePressedCode(this.pressedAimCodes[playerWithAim], event.code, pressed)
    }

    if (firePlayer) {
      updatePressedCode(this.pressedFireCodes, event.code, pressed)
    }

    if (mouseFire) {
      updatePressedCode(this.pressedMouseFireCodes, event.code, pressed)
    }

    if (pressed && !event.repeat && weaponKey) {
      this.pendingWeaponSwitch[weaponKey.player] = weaponKey.switchWeapon
    }

    if (pressed && !event.repeat && startKeys.has(event.code)) {
      this.pendingStart = true
    }
  }

  private trackPointer(event: MouseEvent): void {
    const pointerType = (event as PointerEvent).pointerType

    if (pointerType && pointerType !== 'mouse') {
      return
    }

    if (!Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) {
      return
    }

    const halfWidth = Math.max(1, this.target.innerWidth / 2)
    const halfHeight = Math.max(1, this.target.innerHeight / 2)
    this.mousePointer = {
      x: (event.clientX - halfWidth) / halfWidth,
      y: (event.clientY - halfHeight) / halfHeight,
    }
    this.mousePointerActive = true

    if (typeof event.buttons === 'number') {
      this.mouseLeftDown = (event.buttons & MOUSE_PRIMARY_BUTTON) !== 0
      this.mouseRightDown = (event.buttons & MOUSE_SECONDARY_BUTTON) !== 0
    }

    if (event.button === 0) {
      this.mouseLeftDown = event.type !== 'pointerup'
    }

    if (event.button === 2) {
      this.mouseRightDown = event.type !== 'pointerup'
      event.preventDefault()
    }
  }

  private readMouseInput(): RuntimeMouseInput {
    const pointerIntent = this.mousePointerActive ? directionalIntent(this.mousePointer) : { x: 0, y: 0 }
    const keyboardFiring = this.pressedMouseFireCodes.size > 0
    const movement = this.mouseLeftDown ? pointerIntent : { x: 0, y: 0 }
    const aim = this.mousePointerActive ? pointerIntent : { x: 0, y: 0 }
    const active = this.mousePointerActive || this.mouseLeftDown || this.mouseRightDown || keyboardFiring

    return {
      movement,
      aim,
      pointer: this.mousePointerActive ? this.mousePointer : null,
      pointerMovementActive: this.mouseLeftDown,
      firing: this.mouseRightDown || keyboardFiring,
      switchWeapon: this.pendingMouseWeaponSwitch,
      active,
    }
  }

  private readTouchInput(): RuntimeTouchInput {
    const active = vectorIsActive(this.touchMovement)
      || vectorIsActive(this.touchAim)
      || this.touchFiring
      || this.pendingTouchWeaponSwitch !== 'none'

    return {
      movement: this.touchMovement,
      aim: this.touchAim,
      firing: this.touchFiring,
      switchWeapon: this.pendingTouchWeaponSwitch,
      active,
    }
  }

  private readPlayerInput(
    player: RuntimePlayerSlot,
    gamepadInput: RuntimeGamepadInput,
    mouseInput: RuntimeMouseInput,
    touchInput: RuntimeTouchInput,
  ): RuntimePlayerInputState {
    const keyboardMovement = this.readIntent(this.pressedMovementCodes[player], movementKeys[player])
    const keyboardAim = this.readIntent(this.pressedAimCodes[player], aimKeys[player])
    const keyboardFiring = this.isPlayerFiring(player)
    const keyboardActive = vectorIsActive(keyboardMovement)
      || vectorIsActive(keyboardAim)
      || keyboardFiring
      || this.pendingWeaponSwitch[player] !== 'none'
    const gamepadActive = gamepadInput.active
    const mouseActive = mouseInput.active
    const touchActive = touchInput.active
    const source = inputSource(keyboardActive, gamepadActive, mouseActive, touchActive)
    const switchWeapon = this.pendingWeaponSwitch[player] !== 'none'
      ? this.pendingWeaponSwitch[player]
      : touchInput.switchWeapon !== 'none'
        ? touchInput.switchWeapon
        : mouseInput.switchWeapon !== 'none' ? mouseInput.switchWeapon : gamepadInput.switchWeapon

    return {
      movement: combineIntent(combineIntent(combineIntent(keyboardMovement, mouseInput.movement), gamepadInput.movement), touchInput.movement),
      aim: combineIntent(combineIntent(combineIntent(keyboardAim, mouseInput.aim), gamepadInput.aim), touchInput.aim),
      pointer: mouseInput.pointer,
      pointerMovementActive: mouseInput.pointerMovementActive,
      firing: keyboardFiring || mouseInput.firing || gamepadInput.firing || touchInput.firing,
      switchWeapon,
      active: keyboardActive || mouseActive || gamepadActive || touchActive,
      source,
      assignedGamepadIndex: gamepadInput.assignedGamepadIndex,
      pressedAimKeys: Array.from(this.pressedAimCodes[player]).sort(),
      pressedMovementKeys: Array.from(this.pressedMovementCodes[player]).sort(),
    }
  }

  private readKeyboardDeviceInput(
    deviceId: string,
    deviceLabel: string,
    player: RuntimePlayerSlot,
  ): RuntimeInputDeviceState {
    const movement = this.readIntent(this.pressedMovementCodes[player], movementKeys[player])
    const aim = this.readIntent(this.pressedAimCodes[player], aimKeys[player])
    const firing = this.isPlayerFiring(player)
    const switchWeapon = this.pendingWeaponSwitch[player]
    const active = vectorIsActive(movement)
      || vectorIsActive(aim)
      || firing
      || switchWeapon !== 'none'

    return inputDeviceFromState(deviceId, 'keyboard', deviceLabel, {
      movement,
      aim,
      pointer: null,
      pointerMovementActive: false,
      firing,
      switchWeapon,
      active,
      source: active ? 'keyboard' : 'none',
      assignedGamepadIndex: null,
      pressedAimKeys: Array.from(this.pressedAimCodes[player]).sort(),
      pressedMovementKeys: Array.from(this.pressedMovementCodes[player]).sort(),
    })
  }

  private isPlayerFiring(player: RuntimePlayerSlot): boolean {
    for (const code of this.pressedFireCodes) {
      if (fireKeys[code] === player) {
        return true
      }
    }

    return false
  }

  private readIntent(codes: Set<string>, mapping: Record<string, MovementIntent>): MovementIntent {
    const intent = { x: 0, y: 0 }

    for (const code of codes) {
      const movement = mapping[code]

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

  private readGamepadInputs(): RuntimeGamepadInputs {
    const inputs = Object.fromEntries(playerSlots.map(player => [player, emptyGamepadInput(gamepadSlotIndex[player])])) as Record<RuntimePlayerSlot, RuntimeGamepadInput>
    const devices: RuntimeInputDeviceState[] = []
    let startRequested = false
    const gamepads = this.target.navigator?.getGamepads() ?? []
    const currentButtonsByIndex = new Map<number, Set<number>>()

    for (const player of playerSlots) {
      const gamepadIndex = gamepadSlotIndex[player]
      const gamepad = gamepads[gamepadIndex]

      if (!gamepad?.connected) {
        continue
      }

      const pressedButtons = pressedGamepadButtons(gamepad)
      const previousButtons = this.previousGamepadButtonsByIndex.get(gamepad.index) ?? new Set<number>()

      currentButtonsByIndex.set(gamepad.index, pressedButtons)
      inputs[player] = gamepadInputFromState(gamepad, pressedButtons, previousButtons)
      devices.push(inputDeviceFromState(
        `gamepad-${gamepad.index}`,
        'gamepad',
        `Gamepad ${gamepad.index + 1}`,
        playerInputFromGamepad(inputs[player]),
      ))
      startRequested ||= edgePressed(pressedButtons, previousButtons, GAMEPAD_START_BUTTON)
    }

    this.previousGamepadButtonsByIndex.clear()
    for (const [index, buttons] of currentButtonsByIndex) {
      this.previousGamepadButtonsByIndex.set(index, buttons)
    }

    return {
      players: inputs,
      devices,
      startRequested,
    }
  }
}

interface RuntimeGamepadInput {
  movement: MovementIntent
  aim: MovementIntent
  firing: boolean
  switchWeapon: RuntimeWeaponSwitchIntent
  active: boolean
  assignedGamepadIndex: number
}

interface RuntimeMouseInput {
  movement: MovementIntent
  aim: MovementIntent
  pointer: MovementIntent | null
  pointerMovementActive: boolean
  firing: boolean
  switchWeapon: RuntimeWeaponSwitchIntent
  active: boolean
}

interface RuntimeTouchInput {
  movement: MovementIntent
  aim: MovementIntent
  firing: boolean
  switchWeapon: RuntimeWeaponSwitchIntent
  active: boolean
}

interface RuntimeGamepadInputs {
  players: Record<RuntimePlayerSlot, RuntimeGamepadInput>
  devices: RuntimeInputDeviceState[]
  startRequested: boolean
}

function updatePressedCode(codes: Set<string>, code: string, pressed: boolean): void {
  if (pressed) {
    codes.add(code)
    return
  }

  codes.delete(code)
}

function emptyGamepadInput(assignedGamepadIndex: number): RuntimeGamepadInput {
  return {
    movement: { x: 0, y: 0 },
    aim: { x: 0, y: 0 },
    firing: false,
    switchWeapon: 'none',
    active: false,
    assignedGamepadIndex,
  }
}

function emptyMouseInput(): RuntimeMouseInput {
  return {
    movement: { x: 0, y: 0 },
    aim: { x: 0, y: 0 },
    pointer: null,
    pointerMovementActive: false,
    firing: false,
    switchWeapon: 'none',
    active: false,
  }
}

function emptyTouchInput(): RuntimeTouchInput {
  return {
    movement: { x: 0, y: 0 },
    aim: { x: 0, y: 0 },
    firing: false,
    switchWeapon: 'none',
    active: false,
  }
}

function playerInputFromMouse(mouseInput: RuntimeMouseInput): RuntimePlayerInputState {
  return {
    movement: mouseInput.movement,
    aim: mouseInput.aim,
    pointer: mouseInput.pointer,
    pointerMovementActive: mouseInput.pointerMovementActive,
    firing: mouseInput.firing,
    switchWeapon: mouseInput.switchWeapon,
    active: mouseInput.active,
    source: mouseInput.active ? 'mouse' : 'none',
    assignedGamepadIndex: null,
    pressedAimKeys: [],
    pressedMovementKeys: [],
  }
}

function playerInputFromGamepad(gamepadInput: RuntimeGamepadInput): RuntimePlayerInputState {
  return {
    movement: gamepadInput.movement,
    aim: gamepadInput.aim,
    pointer: null,
    pointerMovementActive: false,
    firing: gamepadInput.firing,
    switchWeapon: gamepadInput.switchWeapon,
    active: gamepadInput.active,
    source: gamepadInput.active ? 'gamepad' : 'none',
    assignedGamepadIndex: gamepadInput.assignedGamepadIndex,
    pressedAimKeys: [],
    pressedMovementKeys: [],
  }
}

function playerInputFromTouch(touchInput: RuntimeTouchInput): RuntimePlayerInputState {
  return {
    movement: touchInput.movement,
    aim: touchInput.aim,
    pointer: null,
    pointerMovementActive: false,
    firing: touchInput.firing,
    switchWeapon: touchInput.switchWeapon,
    active: touchInput.active,
    source: touchInput.active ? 'touch' : 'none',
    assignedGamepadIndex: null,
    pressedAimKeys: [],
    pressedMovementKeys: [],
  }
}

function inputDeviceFromState(
  deviceId: string,
  deviceKind: RuntimeInputDeviceKind,
  deviceLabel: string,
  input: RuntimePlayerInputState,
): RuntimeInputDeviceState {
  return {
    ...input,
    deviceId,
    deviceKind,
    deviceLabel,
  }
}

function gamepadInputFromState(
  gamepad: RuntimeGamepadLike,
  pressedButtons: Set<number>,
  previousButtons: Set<number>,
): RuntimeGamepadInput {
  const movement = combineIntent(
    analogIntent(gamepad.axes[0] ?? 0, gamepad.axes[1] ?? 0),
    dpadMovement(pressedButtons),
  )
  const aim = analogIntent(gamepad.axes[2] ?? 0, gamepad.axes[3] ?? 0)
  const switchWeapon = edgePressed(pressedButtons, previousButtons, GAMEPAD_NEXT_WEAPON_BUTTON)
    ? 'next'
    : edgePressed(pressedButtons, previousButtons, GAMEPAD_PREVIOUS_WEAPON_BUTTON) ? 'previous' : 'none'
  const firing = pressedButtons.has(GAMEPAD_FIRE_BUTTON)
  const active = vectorIsActive(movement)
    || vectorIsActive(aim)
    || firing
    || switchWeapon !== 'none'
    || edgePressed(pressedButtons, previousButtons, GAMEPAD_START_BUTTON)

  return {
    movement,
    aim,
    firing,
    switchWeapon,
    active,
    assignedGamepadIndex: gamepad.index,
  }
}

function pressedGamepadButtons(gamepad: RuntimeGamepadLike): Set<number> {
  const pressed = new Set<number>()

  gamepad.buttons.forEach((button, index) => {
    if (button.pressed || button.value >= 0.5) {
      pressed.add(index)
    }
  })

  return pressed
}

function analogIntent(x: number, y: number): MovementIntent {
  return {
    x: Math.abs(x) >= GAMEPAD_DEADZONE ? x : 0,
    y: Math.abs(y) >= GAMEPAD_DEADZONE ? y : 0,
  }
}

function directionalIntent(intent: MovementIntent): MovementIntent {
  const length = Math.hypot(intent.x, intent.y)

  if (length < MOUSE_POINTER_DEADZONE) {
    return { x: 0, y: 0 }
  }

  return {
    x: clampIntent(intent.x / length),
    y: clampIntent(intent.y / length),
  }
}

function dpadMovement(pressedButtons: Set<number>): MovementIntent {
  return {
    x: (pressedButtons.has(15) ? 1 : 0) + (pressedButtons.has(14) ? -1 : 0),
    y: (pressedButtons.has(13) ? 1 : 0) + (pressedButtons.has(12) ? -1 : 0),
  }
}

function combineIntent(left: MovementIntent, right: MovementIntent): MovementIntent {
  return {
    x: clampIntent(left.x + right.x),
    y: clampIntent(left.y + right.y),
  }
}

function clampMovementIntent(intent: MovementIntent): MovementIntent {
  return {
    x: clampIntent(intent.x),
    y: clampIntent(intent.y),
  }
}

function clampIntent(value: number): number {
  return Math.max(-1, Math.min(1, value))
}

function vectorIsActive(intent: MovementIntent): boolean {
  return intent.x !== 0 || intent.y !== 0
}

function edgePressed(current: Set<number>, previous: Set<number>, button: number): boolean {
  return current.has(button) && !previous.has(button)
}

function inputSource(keyboardActive: boolean, gamepadActive: boolean, mouseActive: boolean, touchActive: boolean): RuntimeInputSource {
  const activeSourceCount = Number(keyboardActive) + Number(gamepadActive) + Number(mouseActive) + Number(touchActive)

  if (activeSourceCount > 1) {
    return 'mixed'
  }

  if (keyboardActive) {
    return 'keyboard'
  }

  if (mouseActive) {
    return 'mouse'
  }

  if (touchActive) {
    return 'touch'
  }

  return gamepadActive ? 'gamepad' : 'none'
}

function playerKeyMap(
  values: Partial<Record<RuntimePlayerSlot, Record<string, MovementIntent>>>,
): Record<RuntimePlayerSlot, Record<string, MovementIntent>> {
  return Object.fromEntries(playerSlots.map(player => [player, values[player] ?? {}])) as Record<RuntimePlayerSlot, Record<string, MovementIntent>>
}

function playerSetRecord(): Record<RuntimePlayerSlot, Set<string>> {
  return Object.fromEntries(playerSlots.map(player => [player, new Set<string>()])) as Record<RuntimePlayerSlot, Set<string>>
}

function playerWeaponSwitchRecord(): Record<RuntimePlayerSlot, RuntimeWeaponSwitchIntent> {
  return Object.fromEntries(playerSlots.map(player => [player, 'none'])) as Record<RuntimePlayerSlot, RuntimeWeaponSwitchIntent>
}
