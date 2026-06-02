import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'

import { buildOnlineGuestInputCommand } from '../app/components/game/runtime/online-guest-input'
import { applyOnlineHostPresentationSmoothing } from '../app/components/game/runtime/online-host-presentation'
import {
  applyOnlineGuestPresentationPrediction,
  interpolateOnlineGuestPresentationSnapshot,
  resolveOnlineGuestPresentationSnapshots,
} from '../app/components/game/runtime/online-guest-prediction'
import type { GuestPeerSessionSnapshot } from '../app/game/multiplayer/session'
import {
  canInputDeviceJoinLocalSeat,
  createGameRuntime,
  isTouchControlCapable,
  readPointerAimDirection,
  readPointerMovementIntent,
  touchIntentFromNippleVector,
  type GameRuntimeSnapshot,
  type RuntimeEventTarget,
  type RuntimeGamepadLike,
  type RuntimeInputDeviceKind,
  type RuntimeInputDeviceState,
  type RuntimePlayerInputState,
} from '../app/game/runtime'
import type { GameRenderCamera } from '../app/game/rendering'
import { simulationPlayerIds, type SimulationSnapshot } from '../app/game/simulation'
import { simulationSnapshot } from './helpers/simulation-fixtures'

type ListenerMap = Map<string, Set<EventListener>>

class FakeRuntimeTarget implements RuntimeEventTarget {
  innerWidth = 1280
  innerHeight = 720
  focused = true
  gamepads: Array<RuntimeGamepadLike | null> = []
  readonly listeners: ListenerMap = new Map()
  readonly document = {
    hasFocus: () => this.focused,
  }
  readonly navigator = {
    getGamepads: () => this.gamepads,
  }

  addEventListener(type: string, listener: EventListener): void {
    const listeners = this.listeners.get(type) ?? new Set<EventListener>()
    listeners.add(listener)
    this.listeners.set(type, listeners)
  }

  removeEventListener(type: string, listener: EventListener): void {
    this.listeners.get(type)?.delete(listener)
  }

  dispatch(type: string, event: Event = new Event(type)): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event)
    }
  }

  keyDown(code: string, repeat = false): boolean {
    return this.dispatchKeyboard('keydown', code, repeat)
  }

  keyUp(code: string): boolean {
    return this.dispatchKeyboard('keyup', code, false)
  }

  pointer(type: 'pointerdown' | 'pointermove' | 'pointerup', options: {
    button?: number
    buttons?: number
    clientX?: number
    clientY?: number
    pointerType?: string
  }): boolean {
    let defaultPrevented = false
    const event = {
      type,
      button: options.button ?? -1,
      buttons: options.buttons ?? 0,
      clientX: options.clientX ?? this.innerWidth / 2,
      clientY: options.clientY ?? this.innerHeight / 2,
      pointerType: options.pointerType,
      preventDefault: () => {
        defaultPrevented = true
      },
    } as MouseEvent

    this.dispatch(type, event)

    return defaultPrevented
  }

  wheel(deltaY: number): boolean {
    let defaultPrevented = false
    const event = {
      deltaY,
      preventDefault: () => {
        defaultPrevented = true
      },
    } as WheelEvent

    this.dispatch('wheel', event)

    return defaultPrevented
  }

  setGamepad(
    index: number,
    options: {
      axes?: readonly number[]
      pressedButtons?: readonly number[]
    },
  ): void {
    this.gamepads[index] = {
      index,
      id: `Fake Gamepad ${index + 1}`,
      connected: true,
      axes: options.axes ?? [0, 0, 0, 0],
      buttons: Array.from({ length: 16 }, (_, buttonIndex) => ({
        pressed: options.pressedButtons?.includes(buttonIndex) ?? false,
        value: options.pressedButtons?.includes(buttonIndex) ? 1 : 0,
      })),
    }
  }

  listenerCount(type: string): number {
    return this.listeners.get(type)?.size ?? 0
  }

  private dispatchKeyboard(type: 'keydown' | 'keyup', code: string, repeat: boolean): boolean {
    let defaultPrevented = false
    const event = {
      code,
      repeat,
      preventDefault: () => {
        defaultPrevented = true
      },
    } as KeyboardEvent

    this.dispatch(type, event)

    return defaultPrevented
  }
}

function runtimeSnapshotWithDevices(devices: RuntimeInputDeviceState[]): GameRuntimeSnapshot {
  return {
    shell: {
      status: 'running',
      viewport: { width: 1280, height: 720 },
      focused: true,
      startedAt: 0,
      stoppedAt: null,
    },
    input: {
      players: Object.fromEntries(simulationPlayerIds.map(playerId => [
        playerId,
        runtimePlayerInput(),
      ])) as GameRuntimeSnapshot['input']['players'],
      devices,
      startRequested: false,
    },
  }
}

function runtimeDevice(
  deviceId: string,
  deviceKind: RuntimeInputDeviceKind,
  input: Partial<RuntimePlayerInputState>,
): RuntimeInputDeviceState {
  return {
    ...runtimePlayerInput(input),
    deviceId,
    deviceKind,
    deviceLabel: deviceId,
  }
}

function runtimePlayerInput(input: Partial<RuntimePlayerInputState> = {}): RuntimePlayerInputState {
  return {
    movement: { x: 0, y: 0 },
    aim: { x: 0, y: 0 },
    pointer: null,
    pointerMovementActive: false,
    firing: false,
    switchWeapon: 'none',
    active: false,
    source: 'none',
    assignedGamepadIndex: null,
    pressedAimKeys: [],
    pressedMovementKeys: [],
    ...input,
  }
}

describe('game runtime shell lifecycle', () => {
  it('starts, stops, and cleans up runtime-owned listeners', () => {
    const target = new FakeRuntimeTarget()
    const runtime = createGameRuntime(target)

    expect(runtime.snapshot().shell.status).toBe('idle')

    runtime.start()

    expect(runtime.snapshot().shell.status).toBe('running')
    expect(target.listenerCount('resize')).toBe(1)
    expect(target.listenerCount('focus')).toBe(1)
    expect(target.listenerCount('blur')).toBe(1)
    expect(target.listenerCount('keydown')).toBe(1)
    expect(target.listenerCount('keyup')).toBe(1)
    expect(target.listenerCount('pointerdown')).toBe(1)
    expect(target.listenerCount('pointermove')).toBe(1)
    expect(target.listenerCount('pointerup')).toBe(1)
    expect(target.listenerCount('wheel')).toBe(1)
    expect(target.listenerCount('contextmenu')).toBe(1)

    runtime.stop()
    target.keyDown('KeyW')

    expect(runtime.snapshot().shell.status).toBe('stopped')
    expect(runtime.snapshot().input.players.player1.movement).toEqual({ x: 0, y: 0 })
    expect(target.listenerCount('resize')).toBe(0)
    expect(target.listenerCount('keydown')).toBe(0)
    expect(target.listenerCount('pointermove')).toBe(0)
    expect(target.listenerCount('wheel')).toBe(0)

    runtime.cleanup()

    expect(runtime.snapshot().shell.status).toBe('disposed')
    expect(target.listenerCount('blur')).toBe(0)
    expect(target.listenerCount('keyup')).toBe(0)
  })

  it('handles resize, focus, and blur explicitly', () => {
    const target = new FakeRuntimeTarget()
    const runtime = createGameRuntime(target)

    runtime.start()
    target.innerWidth = 900
    target.innerHeight = 600
    target.dispatch('resize')

    expect(runtime.snapshot().shell.viewport).toEqual({ width: 900, height: 600 })

    target.focused = false
    target.keyDown('KeyW')
    target.keyDown('ShiftLeft')
    target.dispatch('blur')

    expect(runtime.snapshot().shell.focused).toBe(false)
    expect(runtime.snapshot().input.players.player1.movement).toEqual({ x: 0, y: 0 })
    expect(runtime.snapshot().input.players.player1.firing).toBe(false)

    target.focused = true
    target.dispatch('focus')

    expect(runtime.snapshot().shell.focused).toBe(true)
  })

  it('detects touch-capable targets and maps nipple vectors into game intent', () => {
    expect(isTouchControlCapable({ navigator: { maxTouchPoints: 1 } })).toBe(true)
    expect(isTouchControlCapable({ matchMedia: () => ({ matches: true }) })).toBe(true)
    expect(isTouchControlCapable({
      navigator: { maxTouchPoints: 0 },
      matchMedia: () => ({ matches: false }),
    })).toBe(false)
    expect(touchIntentFromNippleVector({ x: 0.5, y: 0.75 })).toEqual({ x: 0.5, y: -0.75 })
    expect(touchIntentFromNippleVector({ x: 0.02, y: 0.01 })).toEqual({ x: 0, y: 0 })
    expect(touchIntentFromNippleVector({ x: 2, y: -2 })).toEqual({ x: 1, y: 1 })
  })

  it('captures touch movement, aim, firing, and weapon switching without custom pointer mouse input', () => {
    const target = new FakeRuntimeTarget()
    const runtime = createGameRuntime(target)

    runtime.start()
    runtime.setTouchMovement({ x: 0.5, y: -0.75 })
    runtime.setTouchAim({ x: 1, y: 0 }, true)
    runtime.switchTouchWeapon('next')

    const snapshot = runtime.snapshot()
    const touchDevice = snapshot.input.devices.find(device => device.deviceId === 'touchscreen')

    expect(snapshot.input.players.player1).toEqual(expect.objectContaining({
      movement: { x: 0.5, y: -0.75 },
      aim: { x: 1, y: 0 },
      firing: true,
      switchWeapon: 'next',
      active: true,
      source: 'touch',
    }))
    expect(touchDevice).toEqual(expect.objectContaining({
      deviceKind: 'touch',
      deviceLabel: 'Touchscreen',
      movement: { x: 0.5, y: -0.75 },
      aim: { x: 1, y: 0 },
      firing: true,
      active: true,
      source: 'touch',
    }))
    expect(canInputDeviceJoinLocalSeat(touchDevice!)).toBe(true)
    expect(runtime.snapshot().input.players.player1.switchWeapon).toBe('none')

    target.pointer('pointermove', {
      clientX: target.innerWidth,
      clientY: target.innerHeight / 2,
      pointerType: 'touch',
    })

    expect(runtime.snapshot().input.devices.find(device => device.deviceId === 'mouse')).toEqual(expect.objectContaining({
      active: false,
      source: 'none',
    }))
  })

  it('clears touch input on release, blur, stop, and cleanup', () => {
    const target = new FakeRuntimeTarget()
    const runtime = createGameRuntime(target)

    runtime.start()
    runtime.setTouchMovement({ x: 1, y: 0 })
    runtime.setTouchAim({ x: 0, y: -1 }, true)
    runtime.releaseTouchInput()

    expect(runtime.snapshot().input.players.player1).toEqual(expect.objectContaining({
      movement: { x: 0, y: 0 },
      aim: { x: 0, y: 0 },
      firing: false,
      active: false,
      source: 'none',
    }))

    runtime.setTouchMovement({ x: 1, y: 0 })
    target.focused = false
    target.dispatch('blur')

    expect(runtime.snapshot().input.players.player1.active).toBe(false)

    runtime.setTouchAim({ x: 1, y: 0 }, true)
    runtime.stop()

    expect(runtime.snapshot().input.players.player1.active).toBe(false)

    runtime.start()
    runtime.setTouchMovement({ x: 1, y: 0 })
    runtime.cleanup()

    expect(runtime.snapshot().input.players.player1.active).toBe(false)
  })

  it('keeps touch input coexisting with keyboard, mouse, and gamepad paths', () => {
    const target = new FakeRuntimeTarget()
    const runtime = createGameRuntime(target)

    runtime.start()
    target.keyDown('KeyW')
    runtime.setTouchMovement({ x: 1, y: 0 })

    expect(runtime.snapshot().input.players.player1).toEqual(expect.objectContaining({
      movement: { x: 1, y: -1 },
      source: 'mixed',
    }))

    runtime.releaseTouchInput()
    target.keyUp('KeyW')
    target.pointer('pointermove', {
      clientX: target.innerWidth,
      clientY: target.innerHeight / 2,
    })
    runtime.setTouchAim({ x: -1, y: 0 }, true)

    expect(runtime.snapshot().input.players.player1).toEqual(expect.objectContaining({
      aim: { x: -1, y: 0 },
      firing: true,
      source: 'touch',
    }))
    expect(runtime.snapshot().input.players.player3).toEqual(expect.objectContaining({
      aim: { x: 1, y: 0 },
      source: 'mouse',
    }))

    runtime.releaseTouchInput()
    target.setGamepad(0, {
      axes: [0.4, 0, 0, 0],
      pressedButtons: [],
    })
    runtime.setTouchMovement({ x: 0.5, y: 0 })

    expect(runtime.snapshot().input.players.player1).toEqual(expect.objectContaining({
      movement: { x: 0.9, y: 0 },
      source: 'mixed',
    }))
  })

  it('captures player 1 keyboard movement, fire, and weapon switching without mouse aim', () => {
    const target = new FakeRuntimeTarget()
    const runtime = createGameRuntime(target)

    runtime.start()

    expect(target.keyDown('KeyW')).toBe(true)
    expect(target.keyDown('ShiftLeft')).toBe(true)
    expect(target.keyDown('KeyE')).toBe(true)
    const firstSnapshot = runtime.snapshot()

    expect(firstSnapshot.input.players.player1).toEqual(
      expect.objectContaining({
        movement: { x: 0, y: -1 },
        aim: { x: 0, y: 0 },
        firing: true,
        switchWeapon: 'next',
        pressedMovementKeys: ['KeyW'],
      }),
    )
    expect(firstSnapshot.input.devices.find(device => device.deviceId === 'keyboard-left')).toEqual(
      expect.objectContaining({
        deviceKind: 'keyboard',
        deviceLabel: 'Keyboard left side',
        movement: { x: 0, y: -1 },
        firing: true,
        active: true,
      }),
    )
    expect(runtime.snapshot().input.players.player1.switchWeapon).toBe('none')
    expect(target.keyDown('KeyQ')).toBe(true)
    expect(runtime.snapshot().input.players.player1.switchWeapon).toBe('previous')
    expect(target.keyDown('Enter')).toBe(true)
    expect(runtime.snapshot().input.startRequested).toBe(true)
    expect(runtime.snapshot().input.startRequested).toBe(false)

    expect(target.keyUp('ShiftLeft')).toBe(true)
    expect(target.keyUp('KeyW')).toBe(true)
    expect(runtime.snapshot().input.players.player1).toEqual(
      expect.objectContaining({
        movement: { x: 0, y: 0 },
        firing: false,
      }),
    )
  })

  it('captures same-browser player 2 keyboard movement, aim, fire, and switching', () => {
    const target = new FakeRuntimeTarget()
    const runtime = createGameRuntime(target)

    runtime.start()

    expect(target.keyDown('ArrowRight')).toBe(true)
    expect(target.keyDown('KeyI')).toBe(true)
    expect(target.keyDown('ShiftRight')).toBe(true)
    expect(target.keyDown('Period')).toBe(true)

    const snapshot = runtime.snapshot()

    expect(snapshot.input.players.player2).toEqual(
      expect.objectContaining({
        movement: { x: 1, y: 0 },
        aim: { x: 0, y: -1 },
        firing: true,
        switchWeapon: 'next',
        pressedAimKeys: ['KeyI'],
        pressedMovementKeys: ['ArrowRight'],
      }),
    )

    expect(target.keyUp('ShiftRight')).toBe(true)
    expect(target.keyDown('Comma')).toBe(true)
    expect(runtime.snapshot().input.players.player2).toEqual(
      expect.objectContaining({
        firing: false,
        switchWeapon: 'previous',
      }),
    )
  })

  it('captures player 3 mouse movement, fire, aim, and weapon switching', () => {
    const target = new FakeRuntimeTarget()
    const runtime = createGameRuntime(target)

    runtime.start()

    target.pointer('pointerdown', {
      button: 0,
      buttons: 1,
      clientX: target.innerWidth,
      clientY: target.innerHeight / 2,
    })
    expect(target.pointer('pointerdown', {
      button: 2,
      buttons: 3,
      clientX: target.innerWidth,
      clientY: target.innerHeight / 2,
    })).toBe(true)
    expect(target.wheel(1)).toBe(true)

    const snapshot = runtime.snapshot()

    expect(snapshot.input.players.player3).toEqual(expect.objectContaining({
      movement: { x: 1, y: 0 },
      aim: { x: 1, y: 0 },
      firing: true,
      switchWeapon: 'next',
      active: true,
      source: 'mouse',
    }))
    expect(snapshot.input.devices.find(device => device.deviceId === 'mouse')).toEqual(expect.objectContaining({
      deviceKind: 'mouse',
      deviceLabel: 'Mouse',
      movement: { x: 1, y: 0 },
      firing: true,
      active: true,
    }))

    target.pointer('pointerup', {
      button: 2,
      buttons: 1,
      clientX: target.innerWidth,
      clientY: target.innerHeight / 2,
    })
    target.pointer('pointerup', {
      button: 0,
      buttons: 0,
      clientX: target.innerWidth,
      clientY: target.innerHeight / 2,
    })

    expect(runtime.snapshot().input.players.player3).toEqual(expect.objectContaining({
      movement: { x: 0, y: 0 },
      aim: { x: 1, y: 0 },
      pointer: { x: 1, y: 0 },
      pointerMovementActive: false,
      firing: false,
      switchWeapon: 'none',
      active: true,
    }))
  })

  it('captures player 3 mouse aim from cursor direction without moving', () => {
    const target = new FakeRuntimeTarget()
    const runtime = createGameRuntime(target)

    runtime.start()

    target.pointer('pointermove', {
      buttons: 0,
      clientX: target.innerWidth,
      clientY: target.innerHeight / 2,
    })

    const snapshot = runtime.snapshot()

    expect(snapshot.input.players.player3).toEqual(expect.objectContaining({
      movement: { x: 0, y: 0 },
      aim: { x: 1, y: 0 },
      pointer: { x: 1, y: 0 },
      pointerMovementActive: false,
      firing: false,
      active: true,
      source: 'mouse',
    }))
    expect(snapshot.input.devices.find(device => device.deviceId === 'mouse')).toEqual(expect.objectContaining({
      movement: { x: 0, y: 0 },
      aim: { x: 1, y: 0 },
      firing: false,
      active: true,
      source: 'mouse',
    }))
  })

  it('captures player 3 mouse fire from keyboard for touchpads', () => {
    const target = new FakeRuntimeTarget()
    const runtime = createGameRuntime(target)

    runtime.start()

    target.pointer('pointermove', {
      buttons: 0,
      clientX: target.innerWidth,
      clientY: target.innerHeight / 2,
    })
    expect(target.keyDown('Space')).toBe(true)

    const snapshot = runtime.snapshot()

    expect(snapshot.input.players.player3).toEqual(expect.objectContaining({
      movement: { x: 0, y: 0 },
      aim: { x: 1, y: 0 },
      pointer: { x: 1, y: 0 },
      pointerMovementActive: false,
      firing: true,
      active: true,
      source: 'mouse',
    }))
    expect(snapshot.input.startRequested).toBe(false)

    expect(target.keyUp('Space')).toBe(true)
    expect(runtime.snapshot().input.players.player3.firing).toBe(false)
  })

  it('requires mouse fire before the mouse device can join a local seat', () => {
    const target = new FakeRuntimeTarget()
    const runtime = createGameRuntime(target)

    runtime.start()

    target.pointer('pointerdown', {
      button: 0,
      buttons: 1,
      clientX: target.innerWidth,
      clientY: target.innerHeight / 2,
    })

    const movingMouse = runtime.snapshot().input.devices.find(device => device.deviceId === 'mouse')

    expect(movingMouse).toEqual(expect.objectContaining({
      movement: { x: 1, y: 0 },
      firing: false,
      active: true,
    }))
    expect(canInputDeviceJoinLocalSeat(movingMouse!)).toBe(false)

    target.pointer('pointerdown', {
      button: 2,
      buttons: 3,
      clientX: target.innerWidth,
      clientY: target.innerHeight / 2,
    })

    const firingMouse = runtime.snapshot().input.devices.find(device => device.deviceId === 'mouse')

    expect(firingMouse).toEqual(expect.objectContaining({
      firing: true,
      active: true,
    }))
    expect(canInputDeviceJoinLocalSeat(firingMouse!)).toBe(true)

    target.pointer('pointerup', {
      button: 2,
      buttons: 0,
      clientX: target.innerWidth,
      clientY: target.innerHeight / 2,
    })
    expect(target.keyDown('Space')).toBe(true)

    const keyboardFiringMouse = runtime.snapshot().input.devices.find(device => device.deviceId === 'mouse')

    expect(keyboardFiringMouse).toEqual(expect.objectContaining({
      firing: true,
      active: true,
    }))
    expect(canInputDeviceJoinLocalSeat(keyboardFiringMouse!)).toBe(true)
  })

  it('does not activate the mouse device from scroll alone before the cursor moves', () => {
    const target = new FakeRuntimeTarget()
    const runtime = createGameRuntime(target)

    runtime.start()

    expect(target.wheel(1)).toBe(true)

    const snapshot = runtime.snapshot()

    expect(snapshot.input.players.player3).toEqual(expect.objectContaining({
      movement: { x: 0, y: 0 },
      aim: { x: 0, y: 0 },
      firing: false,
      switchWeapon: 'next',
      active: false,
      source: 'none',
    }))
    expect(snapshot.input.devices.find(device => device.deviceId === 'mouse')).toEqual(expect.objectContaining({
      firing: false,
      switchWeapon: 'next',
      active: false,
      source: 'none',
    }))
  })

  it('resolves mouse movement from the player to the current cursor world point', () => {
    const camera: GameRenderCamera = {
      position: { x: 0, y: 0 },
      scale: 1,
      viewport: { width: 1280, height: 720 },
    }
    const input: RuntimePlayerInputState = {
      movement: { x: 0, y: 0 },
      aim: { x: 0, y: 0 },
      pointer: { x: 0, y: 0 },
      pointerMovementActive: true,
      firing: false,
      switchWeapon: 'none',
      active: true,
      source: 'mouse',
      assignedGamepadIndex: null,
      pressedAimKeys: [],
      pressedMovementKeys: [],
    }

    expect(readPointerMovementIntent(input, { x: -2, y: 0 }, camera)).toEqual({ x: 1, y: 0 })
    expect(readPointerAimDirection(input, { x: -1, y: 0 }, { x: -2, y: 0 }, camera)).toEqual({ x: 1, y: 0 })
    expect(readPointerMovementIntent({
      ...input,
      pointerMovementActive: false,
      movement: { x: -1, y: 0 },
    }, { x: -2, y: 0 }, camera)).toEqual({ x: -1, y: 0 })
  })

  it('polls assigned gamepads into the same local player input snapshot', () => {
    const target = new FakeRuntimeTarget()
    const runtime = createGameRuntime(target)

    runtime.start()
    target.setGamepad(0, {
      axes: [0.7, 0, 0, -0.8],
      pressedButtons: [0, 5],
    })
    target.setGamepad(1, {
      axes: [0, 1, -0.9, 0],
      pressedButtons: [0, 4, 9],
    })
    target.setGamepad(2, {
      axes: [-0.6, 0, 0.8, 0],
      pressedButtons: [0, 5],
    })
    target.setGamepad(3, {
      axes: [0, -0.7, 0, 0.9],
      pressedButtons: [4],
    })
    target.setGamepad(15, {
      axes: [1, 0, 0, 1],
      pressedButtons: [0, 5],
    })

    const snapshot = runtime.snapshot()

    expect(snapshot.input.players.player1).toEqual(expect.objectContaining({
      movement: { x: 0.7, y: 0 },
      aim: { x: 0, y: -0.8 },
      firing: true,
      switchWeapon: 'next',
      active: true,
      source: 'gamepad',
      assignedGamepadIndex: 0,
    }))
    expect(snapshot.input.players.player2).toEqual(expect.objectContaining({
      movement: { x: 0, y: 1 },
      aim: { x: -0.9, y: 0 },
      firing: true,
      switchWeapon: 'previous',
      active: true,
      source: 'gamepad',
      assignedGamepadIndex: 1,
    }))
    expect(snapshot.input.players.player3).toEqual(expect.objectContaining({
      movement: { x: -0.6, y: 0 },
      aim: { x: 0.8, y: 0 },
      firing: true,
      switchWeapon: 'next',
      active: true,
      source: 'gamepad',
      assignedGamepadIndex: 2,
    }))
    expect(snapshot.input.players.player4).toEqual(expect.objectContaining({
      movement: { x: 0, y: -0.7 },
      aim: { x: 0, y: 0.9 },
      firing: false,
      switchWeapon: 'previous',
      active: true,
      source: 'gamepad',
      assignedGamepadIndex: 3,
    }))
    expect(snapshot.input.players.player16).toEqual(expect.objectContaining({
      movement: { x: 1, y: 0 },
      aim: { x: 0, y: 1 },
      firing: true,
      switchWeapon: 'next',
      active: true,
      source: 'gamepad',
      assignedGamepadIndex: 15,
    }))
    expect(snapshot.input.devices.find(device => device.deviceId === 'gamepad-15')).toEqual(expect.objectContaining({
      deviceKind: 'gamepad',
      deviceLabel: 'Gamepad 16',
      movement: { x: 1, y: 0 },
      firing: true,
      active: true,
      assignedGamepadIndex: 15,
    }))
    expect(snapshot.input.startRequested).toBe(true)

    expect(runtime.snapshot().input.players.player1.switchWeapon).toBe('none')
    expect(runtime.snapshot().input.startRequested).toBe(false)
  })
})

describe('online guest input mapping', () => {
  const player = {
    id: 'online-1',
    position: { x: 0, y: 0 },
    aimDirection: { x: 0, y: 1 },
  } as SimulationSnapshot['players'][number]
  const camera: GameRenderCamera = {
    position: { x: 0, y: 0 },
    scale: 1,
    viewport: { width: 1280, height: 720 },
  }

  it('reads WASD guests from the selected keyboard device only', () => {
    const input = buildOnlineGuestInputCommand({
      runtimeState: runtimeSnapshotWithDevices([
        runtimeDevice('keyboard-left', 'keyboard', {
          movement: { x: 0, y: -1 },
          firing: true,
          switchWeapon: 'next',
        }),
        runtimeDevice('mouse', 'mouse', {
          movement: { x: 1, y: 0 },
          aim: { x: 1, y: 0 },
          firing: true,
          switchWeapon: 'previous',
        }),
      ]),
      inputDeviceId: 'keyboard-left',
      player: null,
      camera: null,
      clientTick: 7,
    })

    expect(input).toEqual({
      clientTick: 7,
      move: { x: 0, y: -1 },
      aim: { x: 0, y: -1 },
      fire: true,
      switchWeapon: 'next',
    })
  })

  it('reads mouse guests from the selected mouse device only', () => {
    const input = buildOnlineGuestInputCommand({
      runtimeState: runtimeSnapshotWithDevices([
        runtimeDevice('keyboard-left', 'keyboard', {
          movement: { x: 0, y: -1 },
          firing: true,
          switchWeapon: 'next',
        }),
        runtimeDevice('mouse', 'mouse', {
          movement: { x: 1, y: 0 },
          aim: { x: 1, y: 0 },
          firing: true,
          switchWeapon: 'previous',
        }),
      ]),
      inputDeviceId: 'mouse',
      player: null,
      camera: null,
      clientTick: 8,
    })

    expect(input).toEqual({
      clientTick: 8,
      move: { x: 1, y: 0 },
      aim: { x: 1, y: 0 },
      fire: true,
      switchWeapon: 'previous',
    })
  })

  it('reads pointer movement and aim from the selected mouse device', () => {
    const input = buildOnlineGuestInputCommand({
      runtimeState: runtimeSnapshotWithDevices([
        runtimeDevice('mouse', 'mouse', {
          movement: { x: 0, y: -1 },
          pointer: { x: 1, y: 0 },
          pointerMovementActive: true,
        }),
      ]),
      inputDeviceId: 'mouse',
      player,
      camera,
      clientTick: 9,
    })

    expect(input.move.x).toBeCloseTo(1)
    expect(input.move.y).toBeCloseTo(0)
    expect(input.aim.x).toBeCloseTo(1)
    expect(input.aim.y).toBeCloseTo(0)
  })

  it('uses the selected gamepad device instead of the first gamepad', () => {
    const input = buildOnlineGuestInputCommand({
      runtimeState: runtimeSnapshotWithDevices([
        runtimeDevice('gamepad-0', 'gamepad', {
          movement: { x: -1, y: 0 },
          aim: { x: -1, y: 0 },
          assignedGamepadIndex: 0,
        }),
        runtimeDevice('gamepad-1', 'gamepad', {
          movement: { x: 0, y: 1 },
          aim: { x: 0, y: 1 },
          firing: true,
          assignedGamepadIndex: 1,
        }),
      ]),
      inputDeviceId: 'gamepad-1',
      player: null,
      camera: null,
      clientTick: 10,
    })

    expect(input).toEqual({
      clientTick: 10,
      move: { x: 0, y: 1 },
      aim: { x: 0, y: 1 },
      fire: true,
      switchWeapon: 'none',
    })
  })
})

describe('online host presentation smoothing', () => {
  it('advances host-visible moving entities from accumulator time without mutating authority', () => {
    const snapshot = simulationSnapshot({
      matchId: 'host-presentation-match',
      players: [
        {
          id: 'player1',
          seat: 'player1',
          position: { x: 1, y: 1 },
        },
      ],
      enemies: [
        {
          id: 'enemy-1',
          kind: 'zombie',
          position: { x: 3, y: 4 },
        },
      ],
      projectiles: [
        {
          id: 'projectile-1',
          kind: 'pistol-round',
          ownerPlayerId: 'player1',
          position: { x: 5, y: 6 },
          velocity: { x: 18, y: 0 },
          damage: 20,
          knockbackImpulse: 22,
          blastRadius: null,
          lifetimeTicks: 45,
        },
      ],
      arenaObjects: [
        {
          id: 'barrel-1',
          kind: 'barrel',
          position: { x: 7, y: 8 },
          size: { x: 0.4, y: 0.4 },
          solid: false,
          bodyMode: 'dynamic',
        },
      ],
      pickups: [
        {
          id: 'ammo-1',
          kind: 'ammo',
          position: { x: 9, y: 10 },
          amount: 12,
        },
      ],
    }, {
      lifecycle: 'running',
    })

    snapshot.players[0] = {
      ...snapshot.players[0]!,
      velocity: { x: 10, y: 0 },
    }
    snapshot.enemies[0] = {
      ...snapshot.enemies[0]!,
      velocity: { x: 0, y: 6 },
    }
    snapshot.arenaObjects[0] = {
      ...snapshot.arenaObjects[0]!,
      velocity: { x: -2, y: 4 },
    }
    const authoritativeJson = JSON.stringify(snapshot)

    const presentation = applyOnlineHostPresentationSmoothing(snapshot, 50)

    expect(presentation).not.toBe(snapshot)
    expect(presentation.players[0]?.position).toEqual({ x: 1.5, y: 1 })
    expect(presentation.enemies[0]?.position).toEqual({ x: 3, y: 4.3 })
    expect(presentation.projectiles[0]?.position).toEqual({ x: 5.9, y: 6 })
    expect(presentation.arenaObjects[0]?.position).toEqual({ x: 6.9, y: 8.2 })
    expect(presentation.pickups).toBe(snapshot.pickups)
    expect(JSON.stringify(snapshot)).toBe(authoritativeJson)
  })

  it('bounds host presentation smoothing and leaves inactive entities anchored', () => {
    const snapshot = simulationSnapshot({
      matchId: 'host-presentation-match',
      players: [
        {
          id: 'player1',
          seat: 'player1',
          position: { x: 0, y: 0 },
          health: 0,
        },
      ],
      enemies: [
        {
          id: 'enemy-1',
          kind: 'zombie',
          status: 'spawning',
          position: { x: 1, y: 1 },
        },
      ],
      projectiles: [
        {
          id: 'projectile-1',
          kind: 'pistol-round',
          ownerPlayerId: 'player1',
          position: { x: 2, y: 2 },
          velocity: { x: 18, y: 0 },
          damage: 20,
          knockbackImpulse: 22,
          blastRadius: null,
          lifetimeTicks: 45,
        },
      ],
      arenaObjects: [
        {
          id: 'crate-1',
          kind: 'crate',
          position: { x: 3, y: 3 },
          size: { x: 1, y: 1 },
          solid: true,
          bodyMode: 'dynamic',
        },
      ],
      pickups: [
        {
          id: 'ammo-1',
          kind: 'ammo',
          position: { x: 4, y: 4 },
          amount: 12,
        },
      ],
    }, {
      lifecycle: 'running',
    })

    snapshot.players[0] = {
      ...snapshot.players[0]!,
      velocity: { x: 10, y: 0 },
    }
    snapshot.enemies[0] = {
      ...snapshot.enemies[0]!,
      velocity: { x: 0, y: 10 },
    }
    snapshot.projectiles[0] = {
      ...snapshot.projectiles[0]!,
      ageTicks: 45,
    }
    snapshot.arenaObjects[0] = {
      ...snapshot.arenaObjects[0]!,
      status: 'destroyed',
      velocity: { x: 10, y: 0 },
    }
    snapshot.pickups[0] = {
      ...snapshot.pickups[0]!,
      available: false,
    }

    expect(applyOnlineHostPresentationSmoothing(snapshot, 0)).toBe(snapshot)
    expect(applyOnlineHostPresentationSmoothing(snapshot, 1000)).toBe(snapshot)

    const movingProjectileSnapshot = {
      ...snapshot,
      projectiles: [
        {
          ...snapshot.projectiles[0]!,
          ageTicks: 0,
        },
      ],
    }
    const clampedPresentation = applyOnlineHostPresentationSmoothing(movingProjectileSnapshot, 1000)

    expect(clampedPresentation.projectiles[0]?.position.x).toBeCloseTo(3.35)
  })

  it('does not smooth non-running host snapshots', () => {
    const snapshot = simulationSnapshot({
      matchId: 'host-presentation-match',
      players: [
        {
          id: 'player1',
          seat: 'player1',
          position: { x: 0, y: 0 },
        },
      ],
    }, {
      lifecycle: 'paused',
    })

    snapshot.players[0] = {
      ...snapshot.players[0]!,
      velocity: { x: 10, y: 0 },
    }

    expect(applyOnlineHostPresentationSmoothing(snapshot, 50)).toBe(snapshot)
  })
})

describe('online guest presentation prediction', () => {
  it('interpolates host-authored remote entity positions before prediction is applied', () => {
    const previous = simulationSnapshot({
      matchId: 'prediction-match',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 0, y: 0 },
          movementSpeed: 30,
        },
        {
          id: 'online-2',
          seat: 'online-2',
          position: { x: 10, y: 0 },
        },
      ],
      enemies: [
        {
          id: 'enemy-1',
          kind: 'zombie',
          position: { x: 4, y: 0 },
        },
      ],
      projectiles: [
        {
          id: 'projectile-1',
          kind: 'pistol-round',
          ownerPlayerId: 'online-2',
          position: { x: 2, y: 2 },
          velocity: { x: 8, y: 0 },
          damage: 20,
          knockbackImpulse: 1,
          blastRadius: null,
          lifetimeTicks: 60,
        },
      ],
      arenaObjects: [
        {
          id: 'crate-1',
          kind: 'crate',
          position: { x: 6, y: 0 },
          size: { x: 1, y: 1 },
          solid: true,
          bodyMode: 'dynamic',
        },
      ],
    }, {
      lifecycle: 'running',
      tick: 3,
    })
    const current = simulationSnapshot({
      matchId: 'prediction-match',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 3, y: 0 },
          movementSpeed: 30,
        },
        {
          id: 'online-2',
          seat: 'online-2',
          position: { x: 16, y: 0 },
        },
      ],
      enemies: [
        {
          id: 'enemy-1',
          kind: 'zombie',
          position: { x: 4, y: 6 },
        },
      ],
      projectiles: [
        {
          id: 'projectile-1',
          kind: 'pistol-round',
          ownerPlayerId: 'online-2',
          position: { x: 10, y: 2 },
          velocity: { x: 8, y: 0 },
          damage: 20,
          knockbackImpulse: 1,
          blastRadius: null,
          lifetimeTicks: 60,
        },
      ],
      arenaObjects: [
        {
          id: 'crate-1',
          kind: 'crate',
          position: { x: 8, y: 2 },
          size: { x: 1, y: 1 },
          solid: true,
          bodyMode: 'dynamic',
        },
      ],
    }, {
      lifecycle: 'running',
      tick: 6,
    })

    const interpolated = interpolateOnlineGuestPresentationSnapshot(previous, current, 0.5)
    const predicted = applyOnlineGuestPresentationPrediction(interpolated, 'online-1', [
      {
        inputSeq: 1,
        clientTick: 1,
        move: { x: 1, y: 0 },
        aim: { x: 1, y: 0 },
        fire: true,
        switchWeapon: 'none',
      },
    ], 50)

    expect(interpolated.players[0]?.position).toEqual({ x: 1.5, y: 0 })
    expect(interpolated.players[1]?.position).toEqual({ x: 13, y: 0 })
    expect(interpolated.enemies[0]?.position).toEqual({ x: 4, y: 3 })
    expect(interpolated.projectiles[0]?.position).toEqual({ x: 6, y: 2 })
    expect(interpolated.arenaObjects[0]?.position).toEqual({ x: 7, y: 1 })
    expect(predicted.players[0]?.position).toEqual({ x: 3, y: 0 })
    expect(predicted.players[0]).toEqual(expect.objectContaining({
      firing: true,
      movementIntent: { x: 1, y: 0 },
    }))
    expect(current.players[0]?.position).toEqual({ x: 3, y: 0 })
    expect(previous.enemies[0]?.position).toEqual({ x: 4, y: 0 })
  })

  it('predicts only the current guest fighter from the latest unacknowledged input', () => {
    const snapshot = simulationSnapshot({
      matchId: 'prediction-match',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 2, y: 0 },
          movementSpeed: 30,
        },
        {
          id: 'online-2',
          seat: 'online-2',
          position: { x: 10, y: 0 },
          movementSpeed: 30,
        },
      ],
      enemies: [
        {
          id: 'enemy-1',
          kind: 'zombie',
          position: { x: 4, y: 0 },
        },
      ],
    }, {
      lifecycle: 'running',
    })

    const predicted = applyOnlineGuestPresentationPrediction(snapshot, 'online-1', [
      {
        inputSeq: 1,
        clientTick: 1,
        move: { x: 1, y: 0 },
        aim: { x: 1, y: 0 },
        fire: false,
        switchWeapon: 'none',
      },
      {
        inputSeq: 2,
        clientTick: 2,
        move: { x: 0, y: 1 },
        aim: { x: 0, y: 1 },
        fire: false,
        switchWeapon: 'none',
      },
    ], 50)

    expect(predicted).not.toBe(snapshot)
    expect(predicted.players[0]?.position).toEqual({ x: 2.5, y: 1 })
    expect(predicted.players[0]).toEqual(expect.objectContaining({
      velocity: { x: 0, y: 30 },
      movementIntent: { x: 0, y: 1 },
      aimDirection: { x: 0, y: 1 },
      firing: false,
    }))
    expect(predicted.players[1]?.position).toEqual({ x: 10, y: 0 })
    expect(predicted.enemies).toBe(snapshot.enemies)
    expect(predicted.projectiles).toBe(snapshot.projectiles)
    expect(predicted.pickups).toBe(snapshot.pickups)
    expect(predicted.arenaObjects).toBe(snapshot.arenaObjects)
    expect(predicted.inputSeqByPlayer).toBe(snapshot.inputSeqByPlayer)
    expect(snapshot.players[0]?.position).toEqual({ x: 2, y: 0 })
  })

  it('does not create a prediction snapshot when there are no pending inputs', () => {
    const snapshot = simulationSnapshot({
      matchId: 'prediction-match',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 2, y: 0 },
        },
      ],
    }, {
      lifecycle: 'running',
    })

    expect(applyOnlineGuestPresentationPrediction(snapshot, 'online-1', [], 50)).toBe(snapshot)
  })

  it('adds presentation-only pistol projectiles for unacknowledged guest fire', () => {
    const snapshot = simulationSnapshot({
      matchId: 'prediction-match',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 1, y: 2 },
        },
      ],
      projectiles: [
        {
          id: 'online-2-pistol-3-1',
          kind: 'pistol-round',
          ownerPlayerId: 'online-2',
          position: { x: 8, y: 2 },
          velocity: { x: 18, y: 0 },
          damage: 20,
          knockbackImpulse: 22,
          blastRadius: null,
          lifetimeTicks: 45,
        },
      ],
    }, {
      lifecycle: 'running',
    })

    const predicted = applyOnlineGuestPresentationPrediction(snapshot, 'online-1', [
      {
        inputSeq: 1,
        clientTick: 1,
        move: { x: 0, y: 0 },
        aim: { x: 1, y: 0 },
        fire: true,
        switchWeapon: 'none',
      },
    ], 0)
    const projectile = predicted.projectiles.find(entity => entity.id.startsWith('prediction:online-1:1'))

    expect(predicted.projectiles[0]).toBe(snapshot.projectiles[0])
    expect(projectile).toEqual(expect.objectContaining({
      id: 'prediction:online-1:1:pistol:1',
      kind: 'pistol-round',
      ownerPlayerId: 'online-1',
      velocity: { x: 18, y: 0 },
      damage: 20,
      knockbackImpulse: 22,
      blastRadius: null,
      ageTicks: 1,
      lifetimeTicks: 45,
    }))
    expect(projectile?.position.x).toBeCloseTo(1.75)
    expect(projectile?.position.y).toBeCloseTo(2)
  })

  it('predicts shotgun pellet spread from the guest selected weapon', () => {
    const snapshot = simulationSnapshot({
      matchId: 'prediction-match',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 0, y: 0 },
          currentWeapon: 'shotgun',
        },
      ],
    }, {
      lifecycle: 'running',
    })

    const predicted = applyOnlineGuestPresentationPrediction(snapshot, 'online-1', [
      {
        inputSeq: 1,
        clientTick: 1,
        move: { x: 0, y: 0 },
        aim: { x: 1, y: 0 },
        fire: true,
        switchWeapon: 'none',
      },
    ], 0)
    const pellets = predicted.projectiles.filter(entity => entity.id.startsWith('prediction:online-1:1:shotgun'))

    expect(pellets).toHaveLength(5)
    expect(pellets.every(projectile => projectile.kind === 'shotgun-pellet')).toBe(true)
    expect(pellets.every(projectile => projectile.damage === 16)).toBe(true)
    expect(pellets.every(projectile => projectile.knockbackImpulse === 42)).toBe(true)
    expect(pellets.every(projectile => projectile.lifetimeTicks === 18)).toBe(true)
    expect(new Set(pellets.map(projectile => projectile.velocity.y.toFixed(3))).size).toBeGreaterThan(1)
  })

  it('updates guest weapon and ammo presentation while inputs are unacknowledged', () => {
    const snapshot = simulationSnapshot({
      matchId: 'prediction-match',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 0, y: 0 },
          currentWeapon: 'pistol',
          weapons: {
            shotgun: {
              available: true,
              ammo: 2,
              cooldownTicksRemaining: 0,
            },
          },
        },
      ],
    }, {
      lifecycle: 'running',
    })

    const predicted = applyOnlineGuestPresentationPrediction(snapshot, 'online-1', [
      {
        inputSeq: 1,
        clientTick: 1,
        move: { x: 0, y: 0 },
        aim: { x: 1, y: 0 },
        fire: true,
        switchWeapon: 'shotgun',
      },
    ], 0)
    const player = predicted.players[0]!

    expect(player.currentWeapon).toBe('shotgun')
    expect(player.weapons.shotgun).toEqual({
      available: true,
      ammo: 1,
      cooldownTicksRemaining: 42,
    })
    expect(predicted.projectiles.filter(entity => entity.id.startsWith('prediction:online-1:1:shotgun'))).toHaveLength(5)
    expect(snapshot.players[0]?.currentWeapon).toBe('pistol')
    expect(snapshot.players[0]?.weapons.shotgun).toEqual({
      available: true,
      ammo: 2,
      cooldownTicksRemaining: 0,
    })
  })

  it('predicts buildable selection without creating guest-authored projectiles', () => {
    const snapshot = simulationSnapshot({
      matchId: 'prediction-match',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 0, y: 0 },
          currentWeapon: 'pistol',
        },
      ],
    }, {
      lifecycle: 'running',
    })

    const predicted = applyOnlineGuestPresentationPrediction(snapshot, 'online-1', [
      {
        inputSeq: 1,
        clientTick: 1,
        move: { x: 0, y: 0 },
        aim: { x: 1, y: 0 },
        fire: true,
        switchWeapon: 'wall',
      },
    ], 0)
    const player = predicted.players[0]!

    expect(player.currentWeapon).toBe('wall')
    expect(player.weapons.wall).toEqual({
      available: true,
      ammo: 6,
      cooldownTicksRemaining: 0,
    })
    expect(predicted.projectiles).toBe(snapshot.projectiles)
    expect(predicted.arenaObjects).toBe(snapshot.arenaObjects)
  })

  it('predicts grenade presentation metadata without creating authoritative projectiles', () => {
    const snapshot = simulationSnapshot({
      matchId: 'prediction-match',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 0, y: 0 },
          currentWeapon: 'grenade',
        },
      ],
    }, {
      lifecycle: 'running',
    })

    const predicted = applyOnlineGuestPresentationPrediction(snapshot, 'online-1', [
      {
        inputSeq: 1,
        clientTick: 1,
        move: { x: 0, y: 0 },
        aim: { x: 0, y: 1 },
        fire: true,
        switchWeapon: 'none',
      },
    ], 0)

    expect(predicted.projectiles).toEqual([
      expect.objectContaining({
        id: 'prediction:online-1:1:grenade:1',
        kind: 'grenade',
        ownerPlayerId: 'online-1',
        velocity: { x: 0, y: 8 },
        damage: 80,
        knockbackImpulse: 120,
        blastRadius: 3,
        ageTicks: 1,
        lifetimeTicks: 90,
      }),
    ])
  })

  it('removes predicted projectiles once the host has acknowledged the input', () => {
    const snapshot = simulationSnapshot({
      matchId: 'prediction-match',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 0, y: 0 },
        },
      ],
    }, {
      lifecycle: 'running',
      inputSeqByPlayer: {
        'online-1': 1,
      },
    })

    expect(applyOnlineGuestPresentationPrediction(snapshot, 'online-1', [
      {
        inputSeq: 1,
        clientTick: 1,
        move: { x: 0, y: 0 },
        aim: { x: 1, y: 0 },
        fire: true,
        switchWeapon: 'none',
      },
    ], 0)).toBe(snapshot)
  })

  it('does not predict projectiles without an eligible guest fire', () => {
    const noFireSnapshot = simulationSnapshot({
      matchId: 'prediction-match',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 0, y: 0 },
        },
      ],
    }, {
      lifecycle: 'running',
    })
    const coolingDownSnapshot = simulationSnapshot({
      matchId: 'prediction-match',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 0, y: 0 },
          weapons: {
            pistol: {
              cooldownTicksRemaining: 3,
            },
          },
        },
      ],
    }, {
      lifecycle: 'running',
    })
    const noAmmoSnapshot = simulationSnapshot({
      matchId: 'prediction-match',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 0, y: 0 },
          currentWeapon: 'grenade',
          weapons: {
            grenade: {
              ammo: 0,
            },
          },
        },
      ],
    }, {
      lifecycle: 'running',
    })

    expect(applyOnlineGuestPresentationPrediction(noFireSnapshot, 'online-1', [
      {
        inputSeq: 1,
        clientTick: 1,
        move: { x: 0, y: 0 },
        aim: { x: 1, y: 0 },
        fire: false,
        switchWeapon: 'none',
      },
    ], 0).projectiles).toBe(noFireSnapshot.projectiles)
    expect(applyOnlineGuestPresentationPrediction(coolingDownSnapshot, 'online-1', [
      {
        inputSeq: 1,
        clientTick: 1,
        move: { x: 0, y: 0 },
        aim: { x: 1, y: 0 },
        fire: true,
        switchWeapon: 'none',
      },
    ], 0).projectiles).toBe(coolingDownSnapshot.projectiles)
    expect(applyOnlineGuestPresentationPrediction(noAmmoSnapshot, 'online-1', [
      {
        inputSeq: 1,
        clientTick: 1,
        move: { x: 0, y: 0 },
        aim: { x: 0, y: 1 },
        fire: true,
        switchWeapon: 'none',
      },
    ], 0).projectiles).toBe(noAmmoSnapshot.projectiles)
  })

  it('resolves the freshest peer snapshot before interpolating and predicting a guest frame', () => {
    const previous = simulationSnapshot({
      matchId: 'prediction-match',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 0, y: 0 },
          movementSpeed: 30,
        },
        {
          id: 'online-2',
          seat: 'online-2',
          position: { x: 10, y: 0 },
        },
      ],
    }, {
      lifecycle: 'running',
      snapshotSeq: 3,
      tick: 3,
    })
    const current = simulationSnapshot({
      matchId: 'prediction-match',
      players: [
        {
          id: 'online-1',
          seat: 'online-1',
          position: { x: 3, y: 0 },
          movementSpeed: 30,
        },
        {
          id: 'online-2',
          seat: 'online-2',
          position: { x: 16, y: 0 },
        },
      ],
    }, {
      lifecycle: 'running',
      snapshotSeq: 4,
      tick: 6,
    })
    const peer = guestPeerSnapshot({
      previousSnapshot: hostSnapshotFromSimulation(previous),
      currentSnapshot: hostSnapshotFromSimulation(current),
      interpolationAlpha: 0.5,
      pendingInputs: [
        {
          inputSeq: 2,
          clientTick: 2,
          move: { x: 0, y: 1 },
          aim: { x: 0, y: 1 },
          fire: true,
          switchWeapon: 'none',
        },
      ],
      lastAppliedInputSeq: 1,
    })

    const snapshots = resolveOnlineGuestPresentationSnapshots(peer, previous, 3, 100, 116)
    const interpolated = interpolateOnlineGuestPresentationSnapshot(
      snapshots.previousSnapshot,
      snapshots.authoritativeSnapshot!,
      peer.render.interpolationAlpha,
    )
    const predicted = applyOnlineGuestPresentationPrediction(
      interpolated,
      peer.playerId,
      peer.render.reconciliation.pendingInputs,
      116 - snapshots.lastHostSnapshotReceivedAtMs,
    )

    expect(snapshots.authoritativeSnapshot?.tick).toBe(6)
    expect(snapshots.previousSnapshot?.tick).toBe(3)
    expect(snapshots.lastHostSnapshotSeq).toBe(4)
    expect(snapshots.lastHostSnapshotReceivedAtMs).toBe(116)
    expect(interpolated.players[0]?.position).toEqual({ x: 1.5, y: 0 })
    expect(predicted.players[0]).toEqual(expect.objectContaining({
      firing: true,
      movementIntent: { x: 0, y: 1 },
      position: { x: 1.5, y: 0.5 },
    }))
    expect(predicted.players[1]?.position).toEqual({ x: 13, y: 0 })
  })
})

type GuestHostSnapshot = NonNullable<GuestPeerSessionSnapshot['render']['currentSnapshot']>

function guestPeerSnapshot(options: {
  previousSnapshot: GuestHostSnapshot | null
  currentSnapshot: GuestHostSnapshot | null
  interpolationAlpha: number
  pendingInputs: GuestPeerSessionSnapshot['render']['reconciliation']['pendingInputs']
  lastAppliedInputSeq: number
}): GuestPeerSessionSnapshot {
  return {
    role: 'guest',
    playerId: 'online-1',
    status: 'running',
    matchId: 'prediction-match',
    inputSeq: 2,
    lastSnapshotSeq: options.currentSnapshot?.snapshotSeq ?? 0,
    lastEventSeq: 0,
    pauseRequested: false,
    disconnectReason: null,
    health: {
      connectionState: 'open',
      peerLatencyMs: null,
      lastMessageReceivedAtMs: null,
      inboundMessagesPerSecond: 0,
      outboundMessagesPerSecond: 0,
      inboundBytesPerSecond: 0,
      outboundBytesPerSecond: 0,
      outboundSnapshotsPerSecond: 0,
      lastSnapshotBytes: 0,
    },
    lobbyFighters: [],
    render: {
      previousSnapshot: options.previousSnapshot,
      currentSnapshot: options.currentSnapshot,
      interpolationAlpha: options.interpolationAlpha,
      reconciliation: {
        lastAppliedInputSeq: options.lastAppliedInputSeq,
        pendingInputs: options.pendingInputs,
      },
      events: [],
    },
    bevyLightyear: {
      receivedSnapshotCount: options.currentSnapshot?.snapshotSeq ?? 0,
      lastSnapshotTick: options.currentSnapshot?.hostTick ?? null,
    },
    matchResult: null,
  }
}

function hostSnapshotFromSimulation(snapshot: SimulationSnapshot): GuestHostSnapshot {
  return {
    matchId: snapshot.matchId,
    snapshotSeq: snapshot.snapshotSeq,
    hostTick: snapshot.tick,
    lastAppliedInputSeq: snapshot.inputSeqByPlayer,
    phase: 'playing',
    wave: snapshot.match.wave,
    score: snapshot.match.score,
    survivalTimeMs: Math.round(snapshot.tick * 1000 / snapshot.tickRate),
    weaponDefinitions: snapshot.weaponDefinitions,
    entities: {
      players: snapshot.players,
      enemies: snapshot.enemies,
      projectiles: snapshot.projectiles,
      pickups: snapshot.pickups,
      arenaObjects: snapshot.arenaObjects,
    },
  }
}

describe('game route runtime mount', () => {
  it('mounts the game scene renderer and Bevy proof harness through the client-only runtime shell', async () => {
    const page = await readFile(new URL('../app/pages/game.vue', import.meta.url), 'utf8')
    const component = await readFile(
      new URL('../app/components/game/runtime/GameRuntimeShell.vue', import.meta.url),
      'utf8',
    )
    const bevyProofHarness = await readFile(
      new URL('../app/components/game/runtime/BevyPresentationProofHarness.vue', import.meta.url),
      'utf8',
    )
    const touchControls = await readFile(
      new URL('../app/components/game/runtime/TouchControlsOverlay.vue', import.meta.url),
      'utf8',
    )
    const onlineHostShell = await readFile(
      new URL('../app/components/game/runtime/OnlineHostRuntimeShell.vue', import.meta.url),
      'utf8',
    )
    const onlineGuestShell = await readFile(
      new URL('../app/components/game/runtime/OnlineGuestRuntimeShell.vue', import.meta.url),
      'utf8',
    )

    expect(page).toContain('<ClientOnly>')
    expect(page).toContain('<GameRuntimeShell />')
    expect(component).toContain("import('~/game/rendering')")
    expect(component).toContain('BevyPresentationProofHarness')
    expect(component).toContain("route.query.bevyRendererProof === '1'")
    expect(component).toContain('bevyRendererProofVisible')
    expect(component).toContain('v-if="bevyRendererProofVisible"')
    expect(component).toContain('ref="rendererHost"')
    expect(component).toContain('renderer?.destroy()')
    expect(component).toContain('createBevyGameSimulation')
    expect(component).toContain('createGameAudioRuntime')
    expect(component).toContain('collectGameAudioCues')
    expect(component).toContain('resumeFromUserGesture')
    expect(component).toContain('audioRuntime?.destroy()')
    expect(component).toContain("window.addEventListener('pointerdown', handleAudioGesture")
    expect(component).toContain("window.removeEventListener('pointerdown', handleAudioGesture)")
    expect(component).toContain('GameHudOverlay')
    expect(component).toContain('TouchControlsOverlay')
    expect(component).toContain('runtimeController')
    expect(component).toContain("inputDeviceId === 'touchscreen'")
    expect(component).toContain('buildTouchWeaponState')
    expect(component).toContain('localPlayerIds: activeLocalPlayerIds()')
    expect(component).toContain('focusedPlayerId: focusedLocalPlayerId()')
    expect(component).toContain('playerLabels: rendererPlayerLabels()')
    expect(component).toContain('simulationPlayerIds')
    expect(component).toContain('localCoopCameraTarget(nextSnapshot)')
    expect(component).toContain('cameraSubjects: nextSnapshot.players.map(player => player.position)')
    expect(component).toContain('syncReadyRoomPlayers')
    expect(component).toContain('runtimeState.input.devices')
    expect(component).toContain('canInputDeviceJoinLocalSeat(inputDevice)')
    expect(component).toContain('assignedInputDeviceIds')
    expect(component).toContain('simulationInstance.reset(createActiveLocalSimulationConfig())')
    expect(component).toContain('runtimeState.input.startRequested')
    expect(component).toContain('readyRoomVisible')
    expect(component).toContain('readyRoomSeats')
    expect(component).toContain('removeReadyRoomPlayer')
    expect(component).toContain('<Trash2')
    expect(component).toContain(':aria-label="`Remove ${seat.label}`"')
    expect(component).toContain('Enter Arena')
    expect(component).toContain('Local players')
    expect(component).toContain('touch stick')
    expect(component).not.toContain('localLobbyVisible')
    expect(component).not.toContain('localLobbySeats')
    expect(component).not.toContain('Choose a seat')
    expect(component).not.toContain('Start run')
    expect(component).not.toContain('arenaPointerActive')
    expect(component).not.toContain('aimCursor')
    expect(component).not.toContain('cursor-none')
    expect(component).not.toContain('@pointermove')
    expect(component).not.toContain('readWorldPoint')
    expect(component).toContain('readPointerMovementIntent')
    expect(component).toContain('readPointerAimDirection')
    expect(component).toContain('@pause="pauseMatch"')
    expect(component).toContain('@resume="resumeMatch"')
    expect(component).toContain('@restart="restartMatch"')
    expect(component).toContain('@end="endMatch"')
    expect(component).toContain("event.code !== 'Escape'")
    expect(component).toContain("previousSnapshot?.lifecycle !== 'running'")
    expect(component).not.toContain('<canvas')
    expect(component).not.toContain('aria-label="Placeholder arena scene"')
    expect(bevyProofHarness).toContain('createBevyPresentationProofRenderer')
    expect(bevyProofHarness).toContain('new ResizeObserver')
    expect(bevyProofHarness).toContain("window.addEventListener('focus', handleFocus)")
    expect(bevyProofHarness).toContain("window.addEventListener('blur', handleBlur)")
    expect(bevyProofHarness).toContain('window.cancelAnimationFrame(animationFrameId)')
    expect(bevyProofHarness).toContain('renderer?.destroy()')
    expect(bevyProofHarness).toContain('aria-label="Bevy arena proof"')
    expect(touchControls).toContain("import('nipplejs')")
    expect(touchControls).toContain('isTouchControlCapable(window)')
    expect(touchControls).toContain('touchIntentFromNippleVector(data?.vector)')
    expect(touchControls).toContain("props.runtime?.switchTouchWeapon(switchWeapon)")
    expect(touchControls).toContain('onUnmounted(() =>')
    expect(touchControls).toContain('destroyNippleControls()')
    expect(touchControls).toContain('props.runtime?.releaseTouchInput()')
    expect(touchControls).toContain('previousRuntime?.releaseTouchInput()')
    expect(touchControls).toContain("aria-label=\"Next weapon\"")
    expect(touchControls).toContain("aria-label=\"Previous weapon\"")
    expect(touchControls).toContain('weaponName')
    expect(touchControls).not.toContain('WebRTC')
    expect(touchControls).not.toContain('authority')
    expect(touchControls).not.toContain('protocol')
    expect(onlineHostShell).toContain("player.inputDeviceId === 'touchscreen'")
    expect(onlineHostShell).toContain('applyOnlineHostPresentationSmoothing')
    expect(onlineHostShell).toContain('frame.accumulatorMs')
    expect(onlineHostShell).toContain('focusedPlayerId: focusedLocalPlayerId()')
    expect(onlineHostShell).toContain('playerLabels: rendererPlayerLabels()')
    expect(onlineHostShell).toContain('cameraTarget: localCoopCameraTarget(snapshot, cameraPlayerIds)')
    expect(onlineHostShell).toContain('cameraSubjects: localCoopCameraSubjects(snapshot, cameraPlayerIds)')
    expect(onlineHostShell).not.toContain('cameraSubjects: snapshot.players.map(player => player.position)')
    expect(onlineHostShell).toContain('v-if="touchPlayerId"')
    expect(onlineGuestShell).toContain('inputDeviceId: string')
    expect(onlineGuestShell).toContain('buildOnlineGuestInputCommand')
    expect(onlineGuestShell).toContain('applyOnlineGuestPresentationPrediction')
    expect(onlineGuestShell).toContain('focusedPlayerId: peer.playerId')
    expect(onlineGuestShell).toContain('playerLabels: rendererPlayerLabels()')
    expect(onlineGuestShell).toContain('cameraTarget: localCoopCameraTarget(renderSnapshot, cameraPlayerIds)')
    expect(onlineGuestShell).toContain('cameraSubjects: localCoopCameraSubjects(renderSnapshot, cameraPlayerIds)')
    expect(onlineGuestShell).toContain('cameraTarget: localCoopCameraTarget(snapshot, cameraPlayerIds)')
    expect(onlineGuestShell).toContain('cameraSubjects: localCoopCameraSubjects(snapshot, cameraPlayerIds)')
    expect(onlineGuestShell).not.toContain('cameraSubjects: renderSnapshot.players.map(player => player.position)')
    expect(onlineGuestShell).not.toContain('cameraSubjects: snapshot.players.map(player => player.position)')
    expect(onlineGuestShell).not.toContain('runtimeState.input.players.player1')
    expect(onlineGuestShell).not.toContain("device.deviceId === 'mouse'")
    expect(onlineHostShell).toContain('props.client.restartMatch()')
  })
})
