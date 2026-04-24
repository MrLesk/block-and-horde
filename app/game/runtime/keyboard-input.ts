import type {
  MovementIntent,
  RuntimeEventTarget,
  RuntimeInputState,
  RuntimePlayerInputState,
  RuntimePlayerSlot,
  RuntimePointerPosition,
  RuntimeWeaponSwitchIntent,
} from './types'

const playerSlots = ['player1', 'player2'] as const satisfies readonly RuntimePlayerSlot[]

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
}

const aimKeys: Record<RuntimePlayerSlot, Record<string, MovementIntent>> = {
  player1: {},
  player2: {
    KeyI: { x: 0, y: -1 },
    KeyJ: { x: -1, y: 0 },
    KeyK: { x: 0, y: 1 },
    KeyL: { x: 1, y: 0 },
  },
}

const fireKeys: Record<string, RuntimePlayerSlot> = {
  ControlRight: 'player2',
  Enter: 'player2',
}

const weaponKeys: Record<string, { player: RuntimePlayerSlot, switchWeapon: RuntimeWeaponSwitchIntent }> = {
  Digit1: { player: 'player1', switchWeapon: 'pistol' },
  Digit2: { player: 'player1', switchWeapon: 'shotgun' },
  Digit3: { player: 'player1', switchWeapon: 'grenade' },
  KeyO: { player: 'player2', switchWeapon: 'previous' },
  KeyP: { player: 'player2', switchWeapon: 'next' },
}

export class KeyboardInputLayer {
  private readonly pressedAimCodes: Record<RuntimePlayerSlot, Set<string>> = {
    player1: new Set(),
    player2: new Set(),
  }

  private readonly pressedFireCodes = new Set<string>()
  private readonly pressedMovementCodes: Record<RuntimePlayerSlot, Set<string>> = {
    player1: new Set(),
    player2: new Set(),
  }

  private mouseAimPoint: RuntimePointerPosition | null = null
  private player1Firing = false
  private readonly pendingWeaponSwitch: Record<RuntimePlayerSlot, RuntimeWeaponSwitchIntent> = {
    player1: 'none',
    player2: 'none',
  }

  private running = false

  private readonly handleKeyDown: EventListener = (event) => {
    this.trackKey(event as KeyboardEvent, true)
  }

  private readonly handleKeyUp: EventListener = (event) => {
    this.trackKey(event as KeyboardEvent, false)
  }

  private readonly handleMouseDown: EventListener = (event) => {
    const mouseEvent = event as MouseEvent

    if (mouseEvent.button !== 0) {
      return
    }

    mouseEvent.preventDefault()
    this.player1Firing = true
  }

  private readonly handleMouseMove: EventListener = (event) => {
    const mouseEvent = event as MouseEvent

    this.mouseAimPoint = {
      x: mouseEvent.clientX,
      y: mouseEvent.clientY,
    }
  }

  private readonly handleMouseUp: EventListener = (event) => {
    const mouseEvent = event as MouseEvent

    if (mouseEvent.button !== 0) {
      return
    }

    mouseEvent.preventDefault()
    this.player1Firing = false
  }

  private readonly handleWheel: EventListener = (event) => {
    const wheelEvent = event as WheelEvent

    if (wheelEvent.deltaY === 0) {
      return
    }

    wheelEvent.preventDefault()
    this.pendingWeaponSwitch.player1 = wheelEvent.deltaY > 0 ? 'next' : 'previous'
  }

  constructor(private readonly target: RuntimeEventTarget) {}

  start(): void {
    if (this.running) {
      return
    }

    this.running = true
    this.target.addEventListener('keydown', this.handleKeyDown)
    this.target.addEventListener('keyup', this.handleKeyUp)
    this.target.addEventListener('mousedown', this.handleMouseDown)
    this.target.addEventListener('mousemove', this.handleMouseMove)
    this.target.addEventListener('mouseup', this.handleMouseUp)
    this.target.addEventListener('wheel', this.handleWheel, { passive: false })
  }

  stop(): void {
    if (!this.running) {
      this.releaseAll()
      return
    }

    this.target.removeEventListener('keydown', this.handleKeyDown)
    this.target.removeEventListener('keyup', this.handleKeyUp)
    this.target.removeEventListener('mousedown', this.handleMouseDown)
    this.target.removeEventListener('mousemove', this.handleMouseMove)
    this.target.removeEventListener('mouseup', this.handleMouseUp)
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
    this.player1Firing = false
  }

  snapshot(): RuntimeInputState {
    const input = {
      players: {
        player1: this.readPlayerInput('player1'),
        player2: this.readPlayerInput('player2'),
      },
    }

    this.pendingWeaponSwitch.player1 = 'none'
    this.pendingWeaponSwitch.player2 = 'none'

    return input
  }

  private trackKey(event: KeyboardEvent, pressed: boolean): void {
    const playerWithMovement = playerSlots.find(player => movementKeys[player][event.code])
    const playerWithAim = playerSlots.find(player => aimKeys[player][event.code])
    const firePlayer = fireKeys[event.code]
    const weaponKey = weaponKeys[event.code]

    if (!playerWithMovement && !playerWithAim && !firePlayer && !weaponKey) {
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
  }

  private readPlayerInput(player: RuntimePlayerSlot): RuntimePlayerInputState {
    return {
      movement: this.readIntent(this.pressedMovementCodes[player], movementKeys[player]),
      aim: this.readIntent(this.pressedAimCodes[player], aimKeys[player]),
      aimPoint: player === 'player1' && this.mouseAimPoint ? { ...this.mouseAimPoint } : null,
      firing: player === 'player1' ? this.player1Firing : this.isPlayer2Firing(),
      switchWeapon: this.pendingWeaponSwitch[player],
      pressedAimKeys: Array.from(this.pressedAimCodes[player]).sort(),
      pressedMovementKeys: Array.from(this.pressedMovementCodes[player]).sort(),
    }
  }

  private isPlayer2Firing(): boolean {
    for (const code of this.pressedFireCodes) {
      if (fireKeys[code] === 'player2') {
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
}

function updatePressedCode(codes: Set<string>, code: string, pressed: boolean): void {
  if (pressed) {
    codes.add(code)
    return
  }

  codes.delete(code)
}
