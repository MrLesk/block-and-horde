import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

import { describe, expect, it, vi } from 'vitest'

import type {
  BrowserGameRuntime,
  LocalFighter,
  MatchAuthority,
  PlayerInput,
} from '../app/game/runtime/contracts'
import { keyboardControlIds, maximumLocalFighters, weaponIds } from '../app/game/runtime/contracts'
import { retryableAsync } from '../app/game/runtime/browser'
import {
  applyDeadzone,
  BrowserInputHub,
  cursorControls,
  cursorFighterOffset,
  keyboardFireControl,
  keyboardMovement,
  keyboardSwitchIntent,
  sampleGamepadControls,
  type SampledControls,
} from '../app/game/runtime/input'
import {
  FixedStepAccumulator,
  LocalMatchSession,
} from '../app/game/runtime/local-match'
import { LocalPlayerRoster, type GamepadReading } from '../app/game/runtime/local-roster'
import {
  cooldownLabel,
  formatElapsedTicks,
  formatScore,
  percentage,
  resultHeading,
  supplyLabel,
} from '../app/game/runtime/hud'

describe('local ready room roster', () => {
  it('starts empty and claims each keyboard, mouse, and touch control once', () => {
    const roster = new LocalPlayerRoster()
    expect(roster.fighters()).toHaveLength(0)

    expect(roster.claim('keyboard-1')).toBe(true)
    expect(roster.claim('keyboard-1')).toBe(false)
    expect(roster.claim('mouse')).toBe(true)
    expect(roster.claim('touch')).toBe(true)
    expect(roster.claim('keyboard-4')).toBe(true)

    expect(roster.fighters()).toMatchObject([
      { playerId: 'local-player-1', controls: 'keyboard-1', connected: true },
      { playerId: 'local-player-2', controls: 'mouse', connected: true },
      { playerId: 'local-player-3', controls: 'touch', connected: true },
      { playerId: 'local-player-4', controls: 'keyboard-4', connected: true },
    ])
  })

  it('seats at most sixteen fighters across claims and gamepad button presses', () => {
    const roster = new LocalPlayerRoster()
    roster.claim('keyboard-1')
    roster.claim('mouse')

    const joiningPads = Array.from({ length: 20 }, (_, index) => gamepad(index, { pressed: true }))
    expect(roster.refresh(joiningPads)).toBe(true)

    const fighters = roster.fighters()
    expect(fighters).toHaveLength(maximumLocalFighters)
    expect(fighters.filter(fighter => fighter.controls === 'gamepad')).toHaveLength(14)
    expect(roster.claim('keyboard-2')).toBe(false)
  })

  it('retains a claimed slot through disconnect and reconnect', () => {
    const roster = new LocalPlayerRoster()
    roster.claim('keyboard-1')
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

  it('renumbers remaining fighters and requires a released button before a removed controller can join again', () => {
    const roster = new LocalPlayerRoster()
    const held = gamepad(2, { pressed: true })
    roster.refresh([held])
    roster.claim('mouse')
    expect(roster.remove('local-player-1')).toBe(true)
    expect(roster.fighters()).toMatchObject([
      { playerId: 'local-player-1', playerNumber: 1, controls: 'mouse' },
    ])
    roster.refresh([held])
    expect(roster.fighters()).toHaveLength(1)

    roster.refresh([gamepad(2)])
    roster.refresh([held])
    expect(roster.fighters()).toHaveLength(2)
  })
})

describe('local input sampling', () => {
  it('maps each keyboard layout to its own movement, fire, and switch keys', () => {
    expect(keyboardFireControl('ShiftLeft')).toBe('keyboard-1')
    expect(keyboardFireControl('KeyH')).toBe('keyboard-2')
    expect(keyboardFireControl('ShiftRight')).toBe('keyboard-3')
    expect(keyboardFireControl('Numpad0')).toBe('keyboard-4')
    expect(keyboardFireControl('Space')).toBeUndefined()

    const codes = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0']
    expect(codes.map(code => keyboardSwitchIntent(code))).toEqual(
      weaponIds.map(weaponId => ['keyboard-1', weaponId]),
    )
    expect(keyboardSwitchIntent('KeyQ')).toEqual(['keyboard-1', 'previous'])
    expect(keyboardSwitchIntent('KeyO')).toEqual(['keyboard-2', 'next'])
    expect(keyboardSwitchIntent('Comma')).toEqual(['keyboard-3', 'previous'])
    expect(keyboardSwitchIntent('Numpad9')).toEqual(['keyboard-4', 'next'])
    expect(keyboardSwitchIntent('KeyZ')).toBeUndefined()
  })

  it('moves each keyboard layout on 45-degree key combinations', () => {
    expect(keyboardMovement('keyboard-1', new Set(['KeyD']))).toEqual({ x: 1, y: 0 })
    const diagonal = keyboardMovement('keyboard-1', new Set(['KeyW', 'KeyD']))
    expect(diagonal.x).toBeCloseTo(Math.SQRT1_2)
    expect(diagonal.y).toBeCloseTo(Math.SQRT1_2)
    expect(keyboardMovement('keyboard-2', new Set(['KeyJ', 'KeyK'])).x).toBeCloseTo(-Math.SQRT1_2)
    expect(keyboardMovement('keyboard-3', new Set(['ArrowUp']))).toEqual({ x: 0, y: 1 })
    expect(keyboardMovement('keyboard-4', new Set(['Numpad5']))).toEqual({ x: 0, y: -1 })
    for (const controls of keyboardControlIds) {
      expect(keyboardMovement(controls, new Set())).toEqual({ x: 0, y: 0 })
    }
  })

  it('resolves the cursor against the camera frame and follows it while the right button is held', () => {
    const bounds = { left: 0, top: 0, width: 800, height: 600 }
    const context = {
      cameraCenter: { x: 3, y: 2 },
      cameraVerticalWorldSize: 12,
      fighterPosition: { x: 3, y: 2 },
    }
    expect(cursorFighterOffset({ x: 400, y: 300 }, bounds, context)).toEqual({ x: 0, y: 0 })
    const offset = cursorFighterOffset({ x: 600, y: 150 }, bounds, context)!
    expect(offset.x).toBeCloseTo(4)
    expect(offset.y).toBeCloseTo(3)

    const following = cursorControls(offset, true)
    expect(following.movement.x).toBeCloseTo(0.8)
    expect(following.movement.y).toBeCloseTo(0.6)
    expect(following.aimCandidate).toEqual(offset)

    const idle = cursorControls(offset, false)
    expect(idle.movement).toEqual({ x: 0, y: 0 })

    const arrived = cursorControls({ x: 0.1, y: 0 }, true)
    expect(arrived.movement).toEqual({ x: 0, y: 0 })
    expect(arrived.aimCandidate).toEqual({ x: 0.1, y: 0 })

    const onTop = cursorControls({ x: 0.01, y: 0 }, true)
    expect(onTop.aimCandidate).toEqual({ x: 0, y: 0 })
    expect(cursorControls(undefined, true).movement).toEqual({ x: 0, y: 0 })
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
    const touchFighter = fighter(1, 'touch')
    input.setTouch({
      movement: { x: -1, y: 0 },
      aim: { x: 0, y: 1 },
      aiming: true,
    })
    expect(input.sample(touchFighter)).toMatchObject({
      movement: { x: -1, y: 0 },
      aim: { x: 0, y: 1 },
      fire: true,
    })

    input.setTouch({
      movement: { x: 0, y: 0 },
      aim: { x: 0, y: 1 },
      aiming: false,
    })
    expect(input.sample(touchFighter)).toMatchObject({
      aim: { x: 0, y: 1 },
      fire: false,
    })

    input.setTouch({
      movement: { x: 1, y: 0 },
      aim: { x: 0, y: 1 },
      aiming: true,
    })
    input.switchTouchWeapon('next')
    input.releaseHeldControls()
    expect(input.sample(touchFighter)).toMatchObject({
      movement: { x: 0, y: 0 },
      aim: { x: 0, y: 1 },
      fire: false,
      weaponSwitch: 'none',
    })
  })

  it('routes touch weapon switches to the touch fighter once', () => {
    const input = new BrowserInputHub()
    const touchFighter = fighter(1, 'touch')
    const keyboardFighter = fighter(2, 'keyboard-1')
    input.switchTouchWeapon('next')
    expect(input.sample(keyboardFighter).weaponSwitch).toBe('none')
    expect(input.sample(touchFighter).weaponSwitch).toBe('next')
    expect(input.sample(touchFighter).weaponSwitch).toBe('none')
  })

  it('edges Escape and controller Start as pause requests', () => {
    const input = new BrowserInputHub()
    input.requestPause()
    expect(input.consumePauseRequest([])).toBe(true)
    expect(input.consumePauseRequest([])).toBe(false)

    input.requestPause()
    input.releaseHeldControls()
    expect(input.consumePauseRequest([])).toBe(false)

    const startHeld = gamepad(2, {
      buttons: { 9: { pressed: true, value: 1 } },
    })
    expect(input.consumePauseRequest([startHeld])).toBe(true)
    expect(input.consumePauseRequest([startHeld])).toBe(false)
    expect(input.consumePauseRequest([gamepad(2)])).toBe(false)
    expect(input.consumePauseRequest([startHeld])).toBe(true)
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
      presentLocalInputPrediction: vi.fn(),
      setPresentationFocus: vi.fn(),
    } as unknown as BrowserGameRuntime
    const fighters: LocalFighter[] = [
      fighter(1, 'keyboard-1'),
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

    session.finish()
    expect(authority.end).toHaveBeenCalledOnce()
    expect(runtime.presentSnapshot).toHaveBeenCalledTimes(2)
    expect(presentedOutputs).toHaveLength(7)
    session.dispose()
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
      presentLocalInputPrediction: vi.fn(),
      setPresentationFocus: vi.fn(),
    } as unknown as BrowserGameRuntime
    const session = new LocalMatchSession({
      runtime,
      fighters: [fighter(1, 'keyboard-1')],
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

  it('publishes authoritative lifecycle snapshots and resets sequences on restart', () => {
    let phase: 'lobby' | 'running' | 'paused' | 'results' = 'lobby'
    const queuedSequences: string[] = []
    const authority: MatchAuthority = {
      registerPlayer: () => '"11"',
      removePlayer: vi.fn(),
      start: vi.fn(() => { phase = 'running' }),
      pause: vi.fn(() => { phase = 'paused' }),
      resume: vi.fn(() => { phase = 'running' }),
      end: vi.fn(() => { phase = 'results' }),
      restart: vi.fn(() => {
        phase = 'lobby'
        return snapshotJson(phase)
      }),
      queueInput: (_source, input) => queuedSequences.push((JSON.parse(input) as PlayerInput).sequence),
      step: () => JSON.stringify({ publications: [], events: [] }),
      drainOutput: () => JSON.stringify({
        publications: [],
        events: phase === 'results'
          ? [{ eventId: '2', hostTick: '0', kind: { type: 'matchEnd', data: {} } }]
          : [],
      }),
      snapshot: () => snapshotJson(phase),
    }
    const accepted: string[] = []
    const runtime = {
      createMatchAuthority: () => authority,
      presentSnapshot: vi.fn(),
      presentStepOutput: vi.fn(),
      presentLocalInputPrediction: vi.fn(),
      setPresentationFocus: vi.fn(),
    } as unknown as BrowserGameRuntime
    const session = new LocalMatchSession({
      runtime,
      fighters: [fighter(1, 'keyboard-1')],
      input: {
        sample: () => ({
          movement: { x: 0, y: 0 },
          aim: { x: 1, y: 0 },
          fire: false,
          weaponSwitch: 'none',
        }),
      },
      readGamepads: () => [],
      onSnapshot: snapshot => accepted.push(snapshot.phase),
    })

    session.start(12n)
    session.advanceBy(1000 / 60)
    session.pause()
    expect(session.phase()).toBe('paused')
    expect(session.advanceBy(1000)).toBe(0)
    session.resume()
    session.finish()
    expect(session.phase()).toBe('results')
    session.restart()
    session.advanceBy(1000 / 60)

    expect(accepted).toEqual(['running', 'paused', 'running', 'results', 'lobby', 'running'])
    expect(queuedSequences).toEqual(['1', '1'])
    expect(authority.restart).toHaveBeenCalledOnce()
    expect(authority.start).toHaveBeenCalledTimes(2)
  })
})

describe('arena HUD formatting', () => {
  it('formats authoritative values and equipment supplies for compact display', () => {
    expect(formatElapsedTicks('3660')).toBe('1:01')
    expect(formatElapsedTicks(String(60 * 3661))).toBe('1:01:01')
    expect(formatScore('1234567')).toBe('1,234,567')
    expect(resultHeading('allPlayersDown')).toBe('The horde broke through')
    expect(percentage(35, 100)).toBe(35)
    expect(cooldownLabel({
      weaponId: 'sidearm',
      unlocked: true,
      ammoOrUses: null,
      capacity: null,
      cooldownTicksRemaining: 30,
    })).toBe('0.5s')
    expect(cooldownLabel({
      weaponId: 'sidearm',
      unlocked: true,
      ammoOrUses: null,
      capacity: null,
      cooldownTicksRemaining: 1,
    })).toBe('0.1s')
    expect(supplyLabel({
      id: 'barricade',
      playerName: 'Barricade',
      actionKind: 'placement',
      startingUnlocked: true,
      unlimitedAmmo: false,
      startingAmmoOrUses: 6,
      capacity: 6,
      cooldownTicks: 20,
      damage: 0,
      projectileSpeedPerSecond: 0,
      projectilesPerAction: 0,
      projectileLifetimeTicks: null,
      explosionRadius: null,
      explosionKnockback: null,
      triggerRadius: null,
      penetratesEnemies: false,
    }, {
      weaponId: 'barricade',
      unlocked: true,
      ammoOrUses: 4,
      capacity: 6,
      cooldownTicksRemaining: 0,
    })).toBe('4/6 uses')
    expect(supplyLabel({
      id: 'remoteCharge',
      playerName: 'Remote Charge',
      actionKind: 'triggered',
      startingUnlocked: false,
      unlimitedAmmo: false,
      startingAmmoOrUses: 3,
      capacity: 3,
      cooldownTicks: 45,
      damage: 70,
      projectileSpeedPerSecond: 0,
      projectilesPerAction: 0,
      projectileLifetimeTicks: null,
      explosionRadius: 2.5,
      explosionKnockback: 0.18,
      triggerRadius: null,
      penetratesEnemies: false,
    }, {
      weaponId: 'remoteCharge',
      unlocked: true,
      ammoOrUses: 2,
      capacity: 3,
      cooldownTicksRemaining: 0,
    })).toBe('2/3 uses')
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
    const [readyRoom, slots, lifecycle] = await Promise.all([
      readFile(resolve(import.meta.dirname, '../app/components/game/LocalReadyRoom.vue'), 'utf8'),
      readFile(resolve(import.meta.dirname, '../app/components/game/LocalFighterSlots.vue'), 'utf8'),
      readFile(resolve(import.meta.dirname, '../app/composables/useLocalGame.ts'), 'utf8'),
    ])
    expect(slots).toContain('Press Left Shift to join')
    expect(slots).toContain('Press H to join')
    expect(slots).toContain('Press Right Shift to join')
    expect(slots).toContain('Press Numpad 0 to join')
    expect(slots).toContain('Click to join')
    expect(slots).toContain('Tap to join')
    expect(slots).toContain('Press any button on a controller to join')
    expect(slots).toContain('Reconnect controller')
    expect(slots).toContain('Remove Player')
    expect(readyRoom).toContain('Claim a control to add the first fighter.')
    expect(readyRoom).toContain('Start Fight')
    expect(lifecycle).toContain('if (disposed)')
    expect(lifecycle).toContain('session?.dispose()')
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
    runSeed: '1',
    hostTick: '0',
    snapshotSequence: '0',
    phase,
    lastAppliedInputs: [],
    wave: { number: 1, status: 'spawning', remainingToSpawn: 4, activeEnemies: 0 },
    score: '0',
    survivalTimeTicks: '0',
    runProgress: {
      momentumCredits: 0,
      chainCount: 0,
      lastDefeatTick: null,
      unlockedMilestoneIds: [],
    },
    weaponDefinitions: [],
    players: [],
    enemies: [],
    projectiles: [],
    pickups: [],
    arenaObjects: [],
    result: phase === 'results'
      ? { reason: 'hostEnded', score: '0', waveReached: 1, survivalTimeTicks: '0', enemyDefeats: 0 }
      : null,
  })
}
