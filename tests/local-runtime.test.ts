import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

import { describe, expect, it, vi } from 'vitest'

import type {
  BrowserGameRuntime,
  LocalFighter,
  MatchAuthority,
  PlayerInput,
} from '../app/game/runtime/contracts'
import { maximumLocalFighters, weaponIds } from '../app/game/runtime/contracts'
import { retryableAsync } from '../app/game/runtime/browser'
import {
  applyDeadzone,
  BrowserInputHub,
  keyboardWeaponIntent,
  sampleGamepadControls,
  type SampledControls,
} from '../app/game/runtime/input'
import {
  FixedStepAccumulator,
  LocalMatchSession,
} from '../app/game/runtime/local-match'
import { LocalPlayerRoster, type GamepadReading } from '../app/game/runtime/local-roster'

describe('local ready room roster', () => {
  it('keeps one primary fighter and claims at most fifteen gamepads by button press', () => {
    const roster = new LocalPlayerRoster()
    const idlePad = gamepad(20)
    roster.refresh([idlePad])
    expect(roster.fighters()).toHaveLength(1)

    const joiningPads = Array.from({ length: 20 }, (_, index) => gamepad(index, { pressed: true }))
    expect(roster.refresh(joiningPads)).toBe(true)

    const fighters = roster.fighters()
    expect(fighters).toHaveLength(maximumLocalFighters)
    expect(fighters[0]).toMatchObject({
      playerId: 'local-player-1',
      controls: 'keyboard-touch',
      connected: true,
    })
    expect(fighters.slice(1).every(fighter => fighter.controls === 'gamepad')).toBe(true)
  })

  it('retains a claimed slot through disconnect and reconnect', () => {
    const roster = new LocalPlayerRoster()
    roster.refresh([gamepad(4, { pressed: true, id: 'Workshop Pad' })])
    roster.refresh([])
    expect(roster.fighters()[1]).toMatchObject({
      gamepadIndex: 4,
      gamepadName: 'Workshop Pad',
      connected: false,
    })

    roster.refresh([gamepad(4, { id: 'Workshop Pad' })])
    expect(roster.fighters()[1]).toMatchObject({
      gamepadIndex: 4,
      connected: true,
    })
  })

  it('requires a released button before a removed controller can join again', () => {
    const roster = new LocalPlayerRoster()
    const held = gamepad(2, { pressed: true })
    roster.refresh([held])
    expect(roster.removeGamepad('local-player-2')).toBe(true)
    roster.refresh([held])
    expect(roster.fighters()).toHaveLength(1)

    roster.refresh([gamepad(2)])
    roster.refresh([held])
    expect(roster.fighters()).toHaveLength(2)
  })
})

describe('local input sampling', () => {
  it('maps direct weapon keys in canonical arsenal order', () => {
    const codes = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0']
    expect(codes.map(keyboardWeaponIntent)).toEqual(weaponIds)
    expect(keyboardWeaponIntent('KeyQ')).toBe('previous')
    expect(keyboardWeaponIntent('KeyE')).toBe('next')
  })

  it('applies stick deadzones, retains aim, fires on trigger, and edges bumpers', () => {
    expect(applyDeadzone(0.1, 0.1)).toEqual({ x: 0, y: 0 })
    const previousButtons = new Map<number, boolean[]>()
    const first = sampleGamepadControls(gamepad(1, {
      axes: [0.8, 0, 0, 0],
      buttons: { 5: { pressed: true, value: 1 }, 7: { pressed: false, value: 0.8 } },
    }), { x: 0, y: 1 }, previousButtons)
    expect(first.movement.x).toBeGreaterThan(0.7)
    expect(first.aim).toEqual({ x: 0, y: 1 })
    expect(first.fire).toBe(true)
    expect(first.weaponSwitch).toBe('next')

    const held = sampleGamepadControls(gamepad(1, {
      buttons: { 5: { pressed: true, value: 1 } },
    }), first.aim, previousButtons)
    expect(held.weaponSwitch).toBe('none')
  })

  it('samples twin-stick touch input and retains its aim after release', () => {
    const input = new BrowserInputHub()
    const primary = fighter(1, 'keyboard-touch')
    input.setTouch({
      movement: { x: -1, y: 0 },
      aim: { x: 0, y: 1 },
      aiming: true,
    })
    expect(input.sample(primary)).toMatchObject({
      movement: { x: -1, y: 0 },
      aim: { x: 0, y: 1 },
      fire: true,
    })

    input.setTouch({
      movement: { x: 0, y: 0 },
      aim: { x: 0, y: 1 },
      aiming: false,
    })
    expect(input.sample(primary)).toMatchObject({
      aim: { x: 0, y: 1 },
      fire: false,
    })

    input.setTouch({
      movement: { x: 1, y: 0 },
      aim: { x: 0, y: 1 },
      aiming: true,
    })
    input.switchWeapon('next')
    input.releaseHeldControls()
    expect(input.sample(primary)).toMatchObject({
      movement: { x: 0, y: 0 },
      aim: { x: 0, y: 1 },
      fire: false,
      weaponSwitch: 'none',
    })
  })
})

describe('local fixed-step authority', () => {
  it('bounds catch-up work and drops reset backlog', () => {
    const accumulator = new FixedStepAccumulator()
    expect(accumulator.advance(1000)).toBe(5)
    accumulator.reset()
    expect(accumulator.advance(1000 / 60)).toBe(1)
  })

  it('registers sources, sends string sequences, and forwards every output', () => {
    const queued: Array<{ source: string, input: PlayerInput }> = []
    let steps = 0
    let ended = false
    let drains = 0
    const authority: MatchAuthority = {
      registerPlayer: vi.fn(() => '"11"'),
      removePlayer: vi.fn(),
      start: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
      end: vi.fn(() => { ended = true }),
      restart: vi.fn(() => snapshotJson()),
      queueInput: (source, input) => queued.push({ source, input: JSON.parse(input) as PlayerInput }),
      step: () => {
        steps += 1
        return JSON.stringify({ publications: [], events: [] })
      },
      drainOutput: () => JSON.stringify({
        publications: [],
        events: [{
          eventId: String(++drains),
          hostTick: '0',
          kind: ended ? { type: 'matchEnd', data: {} } : { type: 'waveTransition', data: {} },
        }],
      }),
      snapshot: () => snapshotJson(ended ? 'results' : 'running'),
    }
    const presentedOutputs: string[] = []
    const runtime = {
      createMatchAuthority: vi.fn(() => authority),
      presentSnapshot: vi.fn(),
      presentStepOutput: (output: string) => presentedOutputs.push(output),
      setPresentationFocus: vi.fn(),
    } as unknown as BrowserGameRuntime
    const fighters: LocalFighter[] = [
      fighter(1, 'keyboard-touch'),
      { ...fighter(2, 'gamepad'), gamepadIndex: 3, gamepadName: 'Pad' },
    ]
    let samples = 0
    const sampled: SampledControls = {
      movement: { x: 1, y: 0 },
      aim: { x: 0, y: 1 },
      fire: true,
      weaponSwitch: 'next',
    }
    const session = new LocalMatchSession({
      runtime,
      fighters,
      input: { sample: () => (samples += 1, sampled) },
      readGamepads: () => [gamepad(3)],
    })

    session.start(99n)
    expect(runtime.setPresentationFocus).toHaveBeenCalledWith(
      JSON.stringify(['local-player-1', 'local-player-2']),
    )
    expect(runtime.presentSnapshot).toHaveBeenCalledOnce()
    expect(presentedOutputs).toHaveLength(1)

    expect(session.advanceBy(100)).toBe(5)
    expect(steps).toBe(5)
    expect(samples).toBe(10)
    expect(presentedOutputs).toHaveLength(6)
    expect(queued.map(entry => entry.input.sequence)).toEqual([
      '1', '1', '2', '2', '3', '3', '4', '4', '5', '5',
    ])
    expect(queued.map(entry => entry.source).slice(0, 2)).toEqual([
      'local-input-1', 'local-input-2',
    ])
    expect(queued.every(entry => entry.input.weaponSwitch === 'next')).toBe(true)

    session.end()
    expect(authority.end).toHaveBeenCalledOnce()
    expect(runtime.presentSnapshot).toHaveBeenCalledTimes(2)
    expect(presentedOutputs).toHaveLength(7)
  })

  it('publishes the terminal snapshot and stops stepping after a match-end event', () => {
    let finished = false
    const authority: MatchAuthority = {
      registerPlayer: () => '"11"',
      removePlayer: vi.fn(),
      start: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
      end: vi.fn(),
      restart: () => snapshotJson('running'),
      queueInput: vi.fn(),
      step: () => {
        finished = true
        return JSON.stringify({
          publications: [],
          events: [{ eventId: '2', hostTick: '1', kind: { type: 'matchEnd', data: {} } }],
        })
      },
      drainOutput: () => JSON.stringify({ publications: [], events: [] }),
      snapshot: () => snapshotJson(finished ? 'results' : 'running'),
    }
    const runtime = {
      createMatchAuthority: () => authority,
      presentSnapshot: vi.fn(),
      presentStepOutput: vi.fn(),
      setPresentationFocus: vi.fn(),
    } as unknown as BrowserGameRuntime
    const session = new LocalMatchSession({
      runtime,
      fighters: [fighter(1, 'keyboard-touch')],
      input: {
        sample: () => ({
          movement: { x: 0, y: 0 },
          aim: { x: 1, y: 0 },
          fire: false,
          weaponSwitch: 'none',
        }),
      },
      readGamepads: () => [],
    })

    session.start(7n)
    expect(session.advanceBy(100)).toBe(1)
    expect(session.running()).toBe(false)
    expect(session.advanceBy(100)).toBe(0)
    expect(runtime.presentSnapshot).toHaveBeenCalledTimes(2)
    expect(runtime.presentStepOutput).toHaveBeenCalledTimes(2)
  })
})

describe('shared WASM loader', () => {
  it('shares an in-flight load and retries after initialization failure', async () => {
    const load = vi.fn()
      .mockRejectedValueOnce(new Error('load failed'))
      .mockResolvedValueOnce('runtime')
    const loader = retryableAsync(load)
    const first = loader.load()
    expect(loader.current()).toBe(first)
    await expect(first).rejects.toThrow('load failed')
    expect(loader.current()).toBeUndefined()
    await expect(loader.load()).resolves.toBe('runtime')
    expect(load).toHaveBeenCalledTimes(2)
  })
})

describe('ready room player experience', () => {
  it('exposes join, reconnect, removal, and start states in player language', async () => {
    const [source, lifecycle] = await Promise.all([
      readFile(resolve(import.meta.dirname, '../app/components/game/LocalReadyRoom.vue'), 'utf8'),
      readFile(resolve(import.meta.dirname, '../app/composables/useLocalGame.ts'), 'utf8'),
    ])
    expect(source).toContain('Press any button on another controller to add a fighter.')
    expect(source).toContain('Reconnect controller')
    expect(source).toContain('Start Fight')
    expect(source).toContain('Remove Player')
    expect(lifecycle).toContain('if (disposed)')
    expect(lifecycle).toContain('cleanupMatch(true)')
  })
})

function fighter(number: number, controls: LocalFighter['controls']): LocalFighter {
  return {
    playerId: `local-player-${number}`,
    inputSourceId: `local-input-${number}`,
    playerNumber: number,
    controls,
    connected: true,
  }
}

function gamepad(
  index: number,
  options: {
    pressed?: boolean
    id?: string
    axes?: number[]
    buttons?: Record<number, { pressed: boolean, value: number }>
  } = {},
): GamepadReading {
  const buttons = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }))
  if (options.pressed) {
    buttons[0] = { pressed: true, value: 1 }
  }
  for (const [buttonIndex, button] of Object.entries(options.buttons ?? {})) {
    buttons[Number(buttonIndex)] = button
  }
  return {
    index,
    id: options.id ?? `Pad ${index}`,
    connected: true,
    axes: options.axes ?? [0, 0, 0, 0],
    buttons,
  }
}

function snapshotJson(phase = 'running'): string {
  return JSON.stringify({
    matchId: 'match-1',
    hostTick: '0',
    snapshotSequence: '0',
    phase,
    players: [],
  })
}
