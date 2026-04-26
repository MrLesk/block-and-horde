import type {
  MovementIntent,
  RuntimeGamepadLike,
  RuntimeEventTarget,
  RuntimeInputSource,
  RuntimeInputState,
  RuntimePlayerInputState,
  RuntimePlayerSlot,
  RuntimeWeaponSwitchIntent,
} from './types'

const playerSlots = ['player1', 'player2', 'player3', 'player4'] as const satisfies readonly RuntimePlayerSlot[]

const movementKeys: Record<RuntimePlayerSlot, Record<string, MovementIntent>> = {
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
  player3: {},
  player4: {},
}

const aimKeys: Record<RuntimePlayerSlot, Record<string, MovementIntent>> = {
  player1: {},
  player2: {
    KeyI: { x: 0, y: -1 },
    KeyJ: { x: -1, y: 0 },
    KeyK: { x: 0, y: 1 },
    KeyL: { x: 1, y: 0 },
  },
  player3: {},
  player4: {},
}

const fireKeys: Record<string, RuntimePlayerSlot> = {
  ShiftLeft: 'player1',
  ShiftRight: 'player2',
}

const weaponKeys: Record<string, { player: RuntimePlayerSlot, switchWeapon: RuntimeWeaponSwitchIntent }> = {
  KeyE: { player: 'player1', switchWeapon: 'next' },
  KeyQ: { player: 'player1', switchWeapon: 'previous' },
  Comma: { player: 'player2', switchWeapon: 'previous' },
  Period: { player: 'player2', switchWeapon: 'next' },
}

const startKeys = new Set(['Enter', 'Space'])
const gamepadSlotIndex = {
  player1: 0,
  player2: 1,
  player3: 2,
  player4: 3,
} satisfies Record<RuntimePlayerSlot, number>
const GAMEPAD_DEADZONE = 0.28
const GAMEPAD_FIRE_BUTTON = 0
const GAMEPAD_PREVIOUS_WEAPON_BUTTON = 4
const GAMEPAD_NEXT_WEAPON_BUTTON = 5
const GAMEPAD_START_BUTTON = 9

export class KeyboardInputLayer {
  private readonly pressedAimCodes: Record<RuntimePlayerSlot, Set<string>> = {
    player1: new Set(),
    player2: new Set(),
    player3: new Set(),
    player4: new Set(),
  }

  private readonly pressedFireCodes = new Set<string>()
  private readonly pressedMovementCodes: Record<RuntimePlayerSlot, Set<string>> = {
    player1: new Set(),
    player2: new Set(),
    player3: new Set(),
    player4: new Set(),
  }

  private readonly pendingWeaponSwitch: Record<RuntimePlayerSlot, RuntimeWeaponSwitchIntent> = {
    player1: 'none',
    player2: 'none',
    player3: 'none',
    player4: 'none',
  }

  private readonly previousGamepadButtonsByIndex = new Map<number, Set<number>>()
  private pendingStart = false
  private running = false

  private readonly handleKeyDown: EventListener = (event) => {
    this.trackKey(event as KeyboardEvent, true)
  }

  private readonly handleKeyUp: EventListener = (event) => {
    this.trackKey(event as KeyboardEvent, false)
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
    for (const player of playerSlots) {
      this.pressedAimCodes[player].clear()
      this.pressedMovementCodes[player].clear()
      this.pendingWeaponSwitch[player] = 'none'
    }

    this.pressedFireCodes.clear()
    this.previousGamepadButtonsByIndex.clear()
    this.pendingStart = false
  }

  snapshot(): RuntimeInputState {
    const gamepadInputs = this.readGamepadInputs()
    const input = {
      players: {
        player1: this.readPlayerInput('player1', gamepadInputs.player1),
        player2: this.readPlayerInput('player2', gamepadInputs.player2),
        player3: this.readPlayerInput('player3', gamepadInputs.player3),
        player4: this.readPlayerInput('player4', gamepadInputs.player4),
      },
      startRequested: this.pendingStart || gamepadInputs.startRequested,
    }

    for (const player of playerSlots) {
      this.pendingWeaponSwitch[player] = 'none'
    }
    this.pendingStart = false

    return input
  }

  private trackKey(event: KeyboardEvent, pressed: boolean): void {
    const playerWithMovement = playerSlots.find(player => movementKeys[player][event.code])
    const playerWithAim = playerSlots.find(player => aimKeys[player][event.code])
    const firePlayer = fireKeys[event.code]
    const weaponKey = weaponKeys[event.code]

    if (!playerWithMovement && !playerWithAim && !firePlayer && !weaponKey && !startKeys.has(event.code)) {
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

    if (pressed && !event.repeat && weaponKey) {
      this.pendingWeaponSwitch[weaponKey.player] = weaponKey.switchWeapon
    }

    if (pressed && !event.repeat && startKeys.has(event.code)) {
      this.pendingStart = true
    }
  }

  private readPlayerInput(player: RuntimePlayerSlot, gamepadInput: RuntimeGamepadInput): RuntimePlayerInputState {
    const keyboardMovement = this.readIntent(this.pressedMovementCodes[player], movementKeys[player])
    const keyboardAim = this.readIntent(this.pressedAimCodes[player], aimKeys[player])
    const keyboardFiring = this.isPlayerFiring(player)
    const keyboardActive = vectorIsActive(keyboardMovement)
      || vectorIsActive(keyboardAim)
      || keyboardFiring
      || this.pendingWeaponSwitch[player] !== 'none'
    const gamepadActive = gamepadInput.active
    const source = inputSource(keyboardActive, gamepadActive)

    return {
      movement: combineIntent(keyboardMovement, gamepadInput.movement),
      aim: combineIntent(keyboardAim, gamepadInput.aim),
      firing: keyboardFiring || gamepadInput.firing,
      switchWeapon: this.pendingWeaponSwitch[player] !== 'none'
        ? this.pendingWeaponSwitch[player]
        : gamepadInput.switchWeapon,
      active: keyboardActive || gamepadActive,
      source,
      assignedGamepadIndex: gamepadInput.assignedGamepadIndex,
      pressedAimKeys: Array.from(this.pressedAimCodes[player]).sort(),
      pressedMovementKeys: Array.from(this.pressedMovementCodes[player]).sort(),
    }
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
    const inputs: RuntimeGamepadInputs = {
      player1: emptyGamepadInput(gamepadSlotIndex.player1),
      player2: emptyGamepadInput(gamepadSlotIndex.player2),
      player3: emptyGamepadInput(gamepadSlotIndex.player3),
      player4: emptyGamepadInput(gamepadSlotIndex.player4),
      startRequested: false,
    }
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
      inputs.startRequested ||= edgePressed(pressedButtons, previousButtons, GAMEPAD_START_BUTTON)
    }

    this.previousGamepadButtonsByIndex.clear()
    for (const [index, buttons] of currentButtonsByIndex) {
      this.previousGamepadButtonsByIndex.set(index, buttons)
    }

    return inputs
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

interface RuntimeGamepadInputs {
  player1: RuntimeGamepadInput
  player2: RuntimeGamepadInput
  player3: RuntimeGamepadInput
  player4: RuntimeGamepadInput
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

function clampIntent(value: number): number {
  return Math.max(-1, Math.min(1, value))
}

function vectorIsActive(intent: MovementIntent): boolean {
  return intent.x !== 0 || intent.y !== 0
}

function edgePressed(current: Set<number>, previous: Set<number>, button: number): boolean {
  return current.has(button) && !previous.has(button)
}

function inputSource(keyboardActive: boolean, gamepadActive: boolean): RuntimeInputSource {
  if (keyboardActive && gamepadActive) {
    return 'mixed'
  }

  if (keyboardActive) {
    return 'keyboard'
  }

  return gamepadActive ? 'gamepad' : 'none'
}
