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

  keyDown(code: string): boolean {
    return this.dispatchKeyboard('keydown', code)
  }

  keyUp(code: string): boolean {
    return this.dispatchKeyboard('keyup', code)
  }

  listenerCount(type: string): number {
    return this.listeners.get(type)?.size ?? 0
  }

  private dispatchKeyboard(type: 'keydown' | 'keyup', code: string): boolean {
    let defaultPrevented = false
    const event = {
      code,
      preventDefault: () => {
        defaultPrevented = true
      },
    } as KeyboardEvent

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

    runtime.stop()
    target.keyDown('KeyW')

    expect(runtime.snapshot().shell.status).toBe('stopped')
    expect(runtime.snapshot().input.movementIntent).toEqual({ x: 0, y: 0 })
    expect(target.listenerCount('resize')).toBe(0)
    expect(target.listenerCount('keydown')).toBe(0)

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
    target.dispatch('blur')

    expect(runtime.snapshot().shell.focused).toBe(false)
    expect(runtime.snapshot().input.movementIntent).toEqual({ x: 0, y: 0 })

    target.focused = true
    target.dispatch('focus')

    expect(runtime.snapshot().shell.focused).toBe(true)
  })

  it('captures placeholder movement intent without combat input behavior', () => {
    const target = new FakeRuntimeTarget()
    const runtime = createGameRuntime(target)

    runtime.start()

    expect(target.keyDown('KeyW')).toBe(true)
    expect(target.keyDown('ArrowRight')).toBe(true)
    expect(runtime.snapshot().input).toEqual({
      movementIntent: { x: 1, y: -1 },
      pressedMovementKeys: ['ArrowRight', 'KeyW'],
    })

    expect(target.keyDown('Enter')).toBe(false)
    expect(runtime.snapshot().input).toEqual({
      movementIntent: { x: 1, y: -1 },
      pressedMovementKeys: ['ArrowRight', 'KeyW'],
    })

    expect(target.keyUp('KeyW')).toBe(true)
    expect(runtime.snapshot().input.movementIntent).toEqual({ x: 1, y: 0 })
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
    expect(component).not.toContain('<canvas')
    expect(component).not.toContain('aria-label="Placeholder arena scene"')
  })
})
