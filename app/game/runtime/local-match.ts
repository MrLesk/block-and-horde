import type {
  BrowserGameRuntime,
  GameplaySnapshot,
  LocalFighter,
  MatchAuthority,
  PlayerInput,
  StepOutput,
  Vector2,
} from './contracts'
import { simulationTicksPerSecond } from './contracts'
import type { BrowserInputHub, CursorContext } from './input'
import type { GamepadReading } from './local-roster'
import { presentationAudio } from './audio'

const millisecondsPerTick = 1000 / simulationTicksPerSecond
const maximumCatchUpTicks = 5

export class FixedStepAccumulator {
  #accumulatedMilliseconds = 0

  advance(elapsedMilliseconds: number): number {
    if (!Number.isFinite(elapsedMilliseconds) || elapsedMilliseconds <= 0) {
      return 0
    }
    this.#accumulatedMilliseconds = Math.min(
      this.#accumulatedMilliseconds + elapsedMilliseconds,
      millisecondsPerTick * maximumCatchUpTicks,
    )
    const ticks = Math.floor(this.#accumulatedMilliseconds / millisecondsPerTick)
    this.#accumulatedMilliseconds -= ticks * millisecondsPerTick
    return ticks
  }

  reset(): void {
    this.#accumulatedMilliseconds = 0
  }
}

export interface LocalMatchOptions {
  runtime: BrowserGameRuntime
  fighters: readonly LocalFighter[]
  input: Pick<BrowserInputHub, 'sample'>
  readGamepads: () => readonly GamepadReading[]
  onSnapshot?: (snapshot: GameplaySnapshot) => void
}

export class LocalMatchSession {
  readonly #runtime: BrowserGameRuntime
  readonly #fighters: LocalFighter[]
  readonly #input: Pick<BrowserInputHub, 'sample'>
  readonly #readGamepads: () => readonly GamepadReading[]
  readonly #onSnapshot?: (snapshot: GameplaySnapshot) => void
  readonly #sequences = new Map<string, bigint>()
  readonly #clock = new FixedStepAccumulator()
  #positions = new Map<string, Vector2>()
  #authority?: MatchAuthority
  #phase: GameplaySnapshot['phase'] = 'lobby'

  constructor(options: LocalMatchOptions) {
    this.#runtime = options.runtime
    this.#fighters = options.fighters.map(fighter => ({ ...fighter }))
    this.#input = options.input
    this.#readGamepads = options.readGamepads
    this.#onSnapshot = options.onSnapshot
  }

  start(seed: bigint): void {
    if (this.#authority) {
      throw new Error('The local match is already running.')
    }
    const authority = this.#runtime.createMatchAuthority(seed)
    for (const fighter of this.#fighters) {
      authority.registerPlayer(JSON.stringify({
        playerId: fighter.playerId,
        inputSourceId: fighter.inputSourceId,
      }))
    }
    this.#resetSequences()
    this.#runtime.setPresentationFocus(JSON.stringify(
      this.#fighters.map(fighter => fighter.playerId),
    ))
    authority.start()
    this.#authority = authority
    this.#publishCurrentSnapshot()
    this.#forwardOutput(authority.drainOutput())
  }

  advanceBy(elapsedMilliseconds: number): number {
    const authority = this.#authority
    if (!authority || !this.running()) {
      return 0
    }
    const ticks = this.#clock.advance(elapsedMilliseconds)
    const camera = this.#fighters.some(fighter => fighter.controls === 'mouse')
      ? cameraFrame(this.#runtime)
      : undefined
    let advancedTicks = 0
    for (let tick = 0; tick < ticks; tick += 1) {
      const gamepads = new Map(this.#readGamepads().map(gamepad => [gamepad.index, gamepad]))
      for (const fighter of this.#fighters) {
        const sampled = this.#input.sample(
          fighter,
          fighter.gamepadIndex === undefined ? undefined : gamepads.get(fighter.gamepadIndex),
          camera && fighter.controls === 'mouse'
            ? { ...camera, fighterPosition: this.#positions.get(fighter.playerId) }
            : undefined,
        )
        const sequence = (this.#sequences.get(fighter.playerId) ?? 0n) + 1n
        this.#sequences.set(fighter.playerId, sequence)
        const input: PlayerInput = {
          playerId: fighter.playerId,
          sequence: sequence.toString(),
          movement: sampled.movement,
          aim: sampled.aim,
          fire: sampled.fire,
          weaponSwitch: sampled.weaponSwitch,
        }
        authority.queueInput(fighter.inputSourceId, JSON.stringify(input))
      }
      this.#forwardOutput(authority.step(1))
      advancedTicks += 1
      if (!this.running()) {
        break
      }
    }
    return advancedTicks
  }

  running(): boolean {
    return this.#authority !== undefined && this.#phase === 'running'
  }

  active(): boolean {
    return this.#authority !== undefined
      && (this.#phase === 'running' || this.#phase === 'paused')
  }

  phase(): GameplaySnapshot['phase'] {
    return this.#phase
  }

  resetClock(): void {
    this.#clock.reset()
  }

  pause(): void {
    if (!this.#authority || this.#phase !== 'running') {
      return
    }
    this.#authority.pause()
    this.#clock.reset()
    this.#publishCurrentSnapshot()
  }

  resume(): void {
    if (!this.#authority || this.#phase !== 'paused') {
      return
    }
    this.#authority.resume()
    this.#clock.reset()
    this.#publishCurrentSnapshot()
  }

  finish(): void {
    if (!this.#authority || !this.active()) {
      return
    }
    this.#authority.end()
    this.#forwardOutput(this.#authority.drainOutput())
  }

  restart(): void {
    if (!this.#authority || this.#phase !== 'results') {
      return
    }
    const lobbySnapshot = this.#authority.restart()
    this.#runtime.presentSnapshot(lobbySnapshot)
    this.#acceptSnapshot(JSON.parse(lobbySnapshot) as GameplaySnapshot)
    this.#resetSequences()
    this.#authority.start()
    this.#clock.reset()
    this.#publishCurrentSnapshot()
    this.#forwardOutput(this.#authority.drainOutput())
  }

  dispose(): void {
    const authority = this.#authority
    if (authority && this.active()) {
      authority.end()
    }
    this.#authority = undefined
    this.#phase = 'lobby'
    this.#clock.reset()
  }

  #resetSequences(): void {
    this.#sequences.clear()
    for (const fighter of this.#fighters) {
      this.#sequences.set(fighter.playerId, 0n)
    }
  }

  #publishCurrentSnapshot(): void {
    const snapshotJson = this.#authority!.snapshot()
    this.#runtime.presentSnapshot(snapshotJson)
    this.#acceptSnapshot(JSON.parse(snapshotJson) as GameplaySnapshot)
  }

  #forwardOutput(outputJson: string): void {
    const output = JSON.parse(outputJson) as StepOutput
    let snapshot = output.publications.at(-1)
    if (!snapshot && output.events.some(event => event.kind.type === 'matchEnd')) {
      const snapshotJson = this.#authority?.snapshot()
      if (snapshotJson) {
        this.#runtime.presentSnapshot(snapshotJson)
        snapshot = JSON.parse(snapshotJson) as GameplaySnapshot
      }
    }
    this.#runtime.presentStepOutput(outputJson)
    presentationAudio.present(outputJson)
    if (snapshot) {
      this.#acceptSnapshot(snapshot)
    }
  }

  #acceptSnapshot(snapshot: GameplaySnapshot): void {
    this.#phase = snapshot.phase
    this.#positions = new Map(snapshot.players.map(player => [player.playerId, player.position]))
    this.#onSnapshot?.(snapshot)
  }
}

export function cameraFrame(
  runtime: Pick<BrowserGameRuntime, 'presentationDiagnostics'>,
): Omit<CursorContext, 'fighterPosition'> {
  const diagnostics = JSON.parse(runtime.presentationDiagnostics()) as {
    cameraCenter: Vector2
    cameraVerticalWorldSize: number
  }
  return {
    cameraCenter: diagnostics.cameraCenter,
    cameraVerticalWorldSize: diagnostics.cameraVerticalWorldSize,
  }
}

export class LocalMatchRunner {
  readonly #session: LocalMatchSession
  #frameRequest?: number
  #previousFrameTime?: number

  constructor(session: LocalMatchSession) {
    this.#session = session
  }

  start(): void {
    if (this.#frameRequest !== undefined) {
      return
    }
    document.addEventListener('visibilitychange', this.#onVisibilityChange)
    this.#frameRequest = requestAnimationFrame(this.#frame)
  }

  stop(): void {
    document.removeEventListener('visibilitychange', this.#onVisibilityChange)
    if (this.#frameRequest !== undefined) {
      cancelAnimationFrame(this.#frameRequest)
    }
    this.#frameRequest = undefined
    this.#previousFrameTime = undefined
    this.#session.resetClock()
  }

  readonly #frame = (time: number): void => {
    try {
      if (document.visibilityState === 'visible' && this.#previousFrameTime !== undefined) {
        this.#session.advanceBy(time - this.#previousFrameTime)
      }
    } catch (error) {
      this.stop()
      queueMicrotask(() => { throw error })
      return
    }
    this.#previousFrameTime = time
    if (this.#session.active()) {
      this.#frameRequest = requestAnimationFrame(this.#frame)
    } else {
      this.stop()
    }
  }

  readonly #onVisibilityChange = (): void => {
    this.#previousFrameTime = undefined
    this.#session.resetClock()
  }
}
