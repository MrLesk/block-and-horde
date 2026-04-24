import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'

import { createGameRuntime, type RuntimeEventTarget } from '../app/game/runtime'

type ListenerMap = Map<string, Set<EventListener>>

class FakeRuntimeTarget implements RuntimeEventTarget {
  innerWidth = 1280
  innerHeight = 720
  focused = true
  readonly listeners: ListenerMap = new Map()
  readonly document = {
    hasFocus: () => this.focused,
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

  mouseDown(button = 0): boolean {
    return this.dispatchMouse('mousedown', button)
  }

  mouseMove(clientX: number, clientY: number): void {
    const event = {
      clientX,
      clientY,
    } as MouseEvent

    this.dispatch('mousemove', event)
  }

  mouseUp(button = 0): boolean {
    return this.dispatchMouse('mouseup', button)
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

  private dispatchMouse(type: 'mousedown' | 'mouseup', button: number): boolean {
    let defaultPrevented = false
    const event = {
      button,
      preventDefault: () => {
        defaultPrevented = true
      },
    } as MouseEvent

    this.dispatch(type, event)

    return defaultPrevented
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
    expect(target.listenerCount('mousedown')).toBe(1)
    expect(target.listenerCount('mousemove')).toBe(1)
    expect(target.listenerCount('mouseup')).toBe(1)
    expect(target.listenerCount('wheel')).toBe(1)

    runtime.stop()
    target.keyDown('KeyW')

    expect(runtime.snapshot().shell.status).toBe('stopped')
    expect(runtime.snapshot().input.players.player1.movement).toEqual({ x: 0, y: 0 })
    expect(target.listenerCount('resize')).toBe(0)
    expect(target.listenerCount('keydown')).toBe(0)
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
    target.mouseDown()
    target.dispatch('blur')

    expect(runtime.snapshot().shell.focused).toBe(false)
    expect(runtime.snapshot().input.players.player1.movement).toEqual({ x: 0, y: 0 })
    expect(runtime.snapshot().input.players.player1.firing).toBe(false)

    target.focused = true
    target.dispatch('focus')

    expect(runtime.snapshot().shell.focused).toBe(true)
  })

  it('captures player 1 movement, mouse aim, fire, and weapon switching', () => {
    const target = new FakeRuntimeTarget()
    const runtime = createGameRuntime(target)

    runtime.start()

    expect(target.keyDown('KeyW')).toBe(true)
    target.mouseMove(640, 360)
    expect(target.mouseDown()).toBe(true)
    expect(target.keyDown('Digit2')).toBe(true)
    const firstSnapshot = runtime.snapshot()

    expect(firstSnapshot.input.players.player1).toEqual(
      expect.objectContaining({
        movement: { x: 0, y: -1 },
        aim: { x: 0, y: 0 },
        aimPoint: { x: 640, y: 360 },
        firing: true,
        switchWeapon: 'shotgun',
        pressedMovementKeys: ['KeyW'],
      }),
    )
    expect(runtime.snapshot().input.players.player1.switchWeapon).toBe('none')
    expect(target.wheel(1)).toBe(true)
    expect(runtime.snapshot().input.players.player1.switchWeapon).toBe('next')
    expect(target.mouseUp()).toBe(true)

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
    expect(target.keyDown('Enter')).toBe(true)
    expect(target.keyDown('KeyP')).toBe(true)

    const snapshot = runtime.snapshot()

    expect(snapshot.input.players.player2).toEqual(
      expect.objectContaining({
        movement: { x: 1, y: 0 },
        aim: { x: 0, y: -1 },
        aimPoint: null,
        firing: true,
        switchWeapon: 'next',
        pressedAimKeys: ['KeyI'],
        pressedMovementKeys: ['ArrowRight'],
      }),
    )

    expect(target.keyUp('Enter')).toBe(true)
    expect(target.keyDown('KeyO')).toBe(true)
    expect(runtime.snapshot().input.players.player2).toEqual(
      expect.objectContaining({
        firing: false,
        switchWeapon: 'previous',
      }),
    )
  })
})

describe('game route runtime mount', () => {
  it('mounts the Pixi renderer through the client-only runtime shell', async () => {
    const page = await readFile(new URL('../app/pages/game.vue', import.meta.url), 'utf8')
    const component = await readFile(
      new URL('../app/components/game/runtime/GameRuntimeShell.vue', import.meta.url),
      'utf8',
    )

    expect(page).toContain('<ClientOnly>')
    expect(page).toContain('<GameRuntimeShell />')
    expect(component).toContain("import('~/game/rendering/pixi-renderer')")
    expect(component).toContain('ref="rendererHost"')
    expect(component).toContain('renderer?.destroy()')
    expect(component).toContain('createGameSimulation')
    expect(component).toContain('GameHudOverlay')
    expect(component).toContain('@pause="pauseMatch"')
    expect(component).toContain('@resume="resumeMatch"')
    expect(component).toContain('@restart="restartMatch"')
    expect(component).toContain('@end="endMatch"')
    expect(component).toContain("event.code !== 'Escape'")
    expect(component).toContain("previousSnapshot?.lifecycle !== 'running'")
    expect(component).not.toContain('<canvas')
    expect(component).not.toContain('aria-label="Placeholder arena scene"')
  })
})
