import type {
  BrowserGameRuntime,
  GameplaySnapshot,
  LocalFighter,
  MatchAuthority,
  MatchResult,
  PlayerInput,
  RawGameplayLink,
  StepOutput,
  Vector2,
} from '../runtime/contracts'
import type { BrowserInputHub } from '../runtime/input'
import { cameraFrame, FixedStepAccumulator } from '../runtime/local-match'
import type { GamepadReading } from '../runtime/local-roster'
import { presentationAudio } from '../runtime/audio'

import type { ControlEnvelope, ControlMessageType, PeerIdentity, RoomIdentity } from './contracts'

interface MatchTransport {
  sendControl: (peerId: string, type: ControlMessageType, body?: Record<string, unknown>) => void
  sendState: (peerId: string, packet: ArrayBuffer) => void
}

export interface OnlineHostMatchOptions extends MatchTransport {
  runtime: BrowserGameRuntime
  identity: RoomIdentity
  localFighters: readonly LocalFighter[]
  peers: readonly PeerIdentity[]
  input: Pick<BrowserInputHub, 'sample'>
  readGamepads: () => readonly GamepadReading[]
  onSnapshot: (snapshot: GameplaySnapshot) => void
}

export class OnlineHostMatch {
  readonly #options: OnlineHostMatchOptions
  readonly #authority: MatchAuthority
  readonly #localFighters: LocalFighter[]
  readonly #inputSources = new Map<string, string>()
  readonly #peerPlayers = new Map<string, string>()
  readonly #sequences = new Map<string, bigint>()
  readonly #guestInputSequences = new Map<string, bigint>()
  readonly #links = new Map<string, RawGameplayLink>()
  readonly #clock = new FixedStepAccumulator()
  #positions = new Map<string, Vector2>()
  #phase: GameplaySnapshot['phase'] = 'lobby'

  constructor(options: OnlineHostMatchOptions, seed: bigint) {
    this.#options = options
    this.#authority = options.runtime.createMatchAuthority(seed)
    this.#localFighters = onlineLocalFighters(options.localFighters, options.identity.playerId, options.peers)
    for (const fighter of this.#localFighters) {
      this.#register(fighter.playerId, fighter.inputSourceId)
    }
    for (const peer of options.peers) {
      const inputSourceId = `online-${peer.peerId}`
      this.#register(peer.playerId, inputSourceId)
      this.#peerPlayers.set(peer.peerId, peer.playerId)
      this.#guestInputSequences.set(peer.peerId, 0n)
      this.#links.set(peer.peerId, options.runtime.createRawLink())
    }
    options.runtime.setPresentationFocus(JSON.stringify(this.#localFighters.map(fighter => fighter.playerId)))
    this.#authority.start()
    this.#publishCurrentSnapshot()
    this.#forwardOutput(this.#authority.drainOutput())
  }

  fighters(): LocalFighter[] {
    return this.#localFighters.map(fighter => ({ ...fighter }))
  }

  active(): boolean {
    return this.#phase === 'running' || this.#phase === 'paused'
  }

  running(): boolean {
    return this.#phase === 'running'
  }

  advanceBy(elapsedMilliseconds: number): number {
    if (!this.running()) return 0
    const ticks = this.#clock.advance(elapsedMilliseconds)
    const camera = this.#localFighters.some(fighter => fighter.controls === 'mouse')
      ? cameraFrame(this.#options.runtime)
      : undefined
    let advanced = 0
    for (let index = 0; index < ticks; index += 1) {
      const gamepads = new Map(this.#options.readGamepads().map(gamepad => [gamepad.index, gamepad]))
      for (const fighter of this.#localFighters) {
        const sampled = this.#options.input.sample(
          fighter,
          fighter.gamepadIndex === undefined ? undefined : gamepads.get(fighter.gamepadIndex),
          camera && fighter.controls === 'mouse'
            ? { ...camera, fighterPosition: this.#positions.get(fighter.playerId) }
            : undefined,
        )
        this.#authority.queueInput(fighter.inputSourceId, JSON.stringify(this.#input(fighter.playerId, sampled)))
      }
      this.#forwardOutput(this.#authority.step(1))
      advanced += 1
      if (!this.running()) break
    }
    return advanced
  }

  acceptGuestInput(peer: PeerIdentity, packet: ArrayBuffer): void {
    if (!this.running()) return
    const playerId = this.#peerPlayers.get(peer.peerId)
    if (!playerId || playerId !== peer.playerId) return
    const link = this.#links.get(peer.peerId)
    if (!link) return
    link.pushInbound(new Uint8Array(packet))
    const inputJson = this.#options.runtime.decodePlayerInput(link.takeInbound())
    const input = JSON.parse(inputJson) as PlayerInput
    if (input.playerId !== playerId) throw new Error('Guest input is not authorized.')
    const sequence = BigInt(input.sequence)
    if (sequence <= (this.#guestInputSequences.get(peer.peerId) ?? 0n)) return
    try {
      this.#authority.queueInput(this.#inputSources.get(playerId)!, inputJson)
    } catch (error) {
      if (runtimeErrorCode(error) === 'input-queue-full') return
      throw error
    }
    this.#guestInputSequences.set(peer.peerId, sequence)
  }

  peerLeft(peerId: string): void {
    const playerId = this.#peerPlayers.get(peerId)
    if (!playerId) return
    this.#peerPlayers.delete(peerId)
    this.#guestInputSequences.delete(peerId)
    this.#links.delete(peerId)
    this.#authority.removePlayer(playerId)
    this.#forwardOutput(this.#authority.drainOutput())
    if (this.#phase !== 'results') this.#publishCurrentSnapshot()
  }

  pause(): void {
    if (this.#phase !== 'running') return
    this.#authority.pause()
    this.#clock.reset()
    this.#broadcastControl('control.pause')
    this.#publishCurrentSnapshot()
  }

  resume(): void {
    if (this.#phase !== 'paused') return
    this.#authority.resume()
    this.#clock.reset()
    this.#broadcastControl('control.resume')
    this.#publishCurrentSnapshot()
  }

  finish(): void {
    if (!this.active()) return
    this.#authority.end()
    this.#forwardOutput(this.#authority.drainOutput())
  }

  restart(): void {
    if (this.#phase !== 'results') return
    const restartSnapshot = JSON.parse(this.#authority.restart()) as GameplaySnapshot
    this.#authority.start()
    this.#clock.reset()
    this.#broadcastControl('control.restart', { matchId: restartSnapshot.matchId })
    this.#publishCurrentSnapshot()
    this.#forwardOutput(this.#authority.drainOutput())
  }

  resetClock(): void {
    this.#clock.reset()
  }

  dispose(): void {
    if (this.active()) this.#authority.end()
    this.#clock.reset()
    this.#phase = 'lobby'
  }

  #register(playerId: string, inputSourceId: string): void {
    this.#authority.registerPlayer(JSON.stringify({ playerId, inputSourceId }))
    this.#inputSources.set(playerId, inputSourceId)
    this.#sequences.set(playerId, 0n)
  }

  #input(playerId: string, sampled: ReturnType<BrowserInputHub['sample']>): PlayerInput {
    const sequence = (this.#sequences.get(playerId) ?? 0n) + 1n
    this.#sequences.set(playerId, sequence)
    return { playerId, sequence: sequence.toString(), ...sampled }
  }

  #publishCurrentSnapshot(): void {
    const json = this.#authority.snapshot()
    const snapshot = JSON.parse(json) as GameplaySnapshot
    this.#acceptSnapshot(snapshot)
    this.#options.runtime.presentSnapshot(json)
    this.#broadcastSnapshot(json)
    if (snapshot.result) this.#broadcastResult(snapshot.result)
  }

  #forwardOutput(json: string): void {
    const output = JSON.parse(json) as StepOutput
    this.#options.runtime.presentStepOutput(json)
    presentationAudio.present(json)
    let snapshot = output.publications.at(-1)
    let snapshotJson = snapshot ? JSON.stringify(snapshot) : ''
    if (!snapshot && output.events.some(event => event.kind.type === 'matchEnd')) {
      snapshotJson = this.#authority.snapshot()
      snapshot = JSON.parse(snapshotJson) as GameplaySnapshot
      this.#options.runtime.presentSnapshot(snapshotJson)
    }
    if (snapshot) {
      this.#acceptSnapshot(snapshot)
      this.#broadcastSnapshot(snapshotJson)
      if (snapshot.result) this.#broadcastResult(snapshot.result)
    }
    for (const event of output.events) {
      this.#broadcastControl('control.gameplayEvents', { events: [event] })
    }
  }

  #broadcastSnapshot(json: string): void {
    const bytes = this.#options.runtime.encodeGameplaySnapshot(json)
    for (const peerId of this.#peerPlayers.keys()) {
      const link = this.#links.get(peerId)!
      link.pushOutbound(bytes)
      this.#options.sendState(peerId, ownedBuffer(link.takeOutbound()))
    }
  }

  #broadcastResult(result: MatchResult): void {
    this.#broadcastControl('control.results', { result })
  }

  #broadcastControl(type: 'control.pause' | 'control.resume' | 'control.restart' | 'control.results' | 'control.gameplayEvents', body: Record<string, unknown> = {}): void {
    for (const peerId of this.#peerPlayers.keys()) {
      this.#options.sendControl(peerId, type, body)
    }
  }

  #acceptSnapshot(snapshot: GameplaySnapshot): void {
    this.#phase = snapshot.phase
    this.#positions = new Map(snapshot.players.map(player => [player.playerId, player.position]))
    this.#options.onSnapshot(snapshot)
  }
}

export interface OnlineGuestMatchOptions extends MatchTransport {
  runtime: BrowserGameRuntime
  identity: RoomIdentity
  host: PeerIdentity
  fighter: LocalFighter
  input: Pick<BrowserInputHub, 'sample'>
  readGamepads: () => readonly GamepadReading[]
  onSnapshot: (snapshot: GameplaySnapshot) => void
}

export class OnlineGuestMatch {
  readonly #options: OnlineGuestMatchOptions
  readonly #clock = new FixedStepAccumulator()
  readonly #link: RawGameplayLink
  #sequence = 0n
  #snapshot: GameplaySnapshot | null = null
  #lastSnapshotSequence = -1n
  #forcedPhase: GameplaySnapshot['phase'] | null = null
  readonly #retiredMatchIds = new Set<string>()
  #expectedMatchId: string | null = null
  #pendingSnapshot: GameplaySnapshot | null = null
  #pendingResult: MatchResult | null = null
  readonly #pendingInputs: PlayerInput[] = []

  constructor(options: OnlineGuestMatchOptions) {
    this.#options = options
    this.#link = options.runtime.createRawLink()
    options.runtime.setPresentationFocus(JSON.stringify([options.identity.playerId]))
  }

  active(): boolean {
    if (this.#forcedPhase === 'results') return false
    return this.#snapshot?.phase === 'running' || this.#snapshot?.phase === 'paused' || this.#snapshot === null
  }

  advanceBy(elapsedMilliseconds: number): number {
    if ((this.#forcedPhase && this.#forcedPhase !== 'running')
      || (this.#snapshot && this.#snapshot.phase !== 'running')) return 0
    const ticks = this.#clock.advance(elapsedMilliseconds)
    const camera = cameraFrame(this.#options.runtime)
    const fighterPosition = this.#snapshot?.players
      .find(player => player.playerId === this.#options.identity.playerId)?.position
    for (let index = 0; index < ticks; index += 1) {
      const gamepad = this.#options.fighter.gamepadIndex === undefined
        ? undefined
        : this.#options.readGamepads().find(candidate => candidate.index === this.#options.fighter.gamepadIndex)
      const sampled = this.#options.input.sample(this.#options.fighter, gamepad, { ...camera, fighterPosition })
      this.#sequence += 1n
      const input: PlayerInput = {
        playerId: this.#options.identity.playerId,
        sequence: this.#sequence.toString(),
        ...sampled,
      }
      const bytes = this.#options.runtime.encodePlayerInput(JSON.stringify(input))
      this.#link.pushOutbound(bytes)
      this.#options.sendState(this.#options.host.peerId, ownedBuffer(this.#link.takeOutbound()))
      this.#pendingInputs.push(input)
      if (this.#pendingInputs.length > 64) this.#pendingInputs.shift()
      this.#options.runtime.presentLocalInputPrediction(JSON.stringify(input))
    }
    return ticks
  }

  acceptSnapshot(packet: ArrayBuffer): void {
    this.#link.pushInbound(new Uint8Array(packet))
    const json = this.#options.runtime.decodeGameplaySnapshot(this.#link.takeInbound())
    const snapshot = JSON.parse(json) as GameplaySnapshot
    if (this.#retiredMatchIds.has(snapshot.matchId)) return
    if (this.#snapshot && this.#snapshot.matchId !== snapshot.matchId && this.#expectedMatchId !== snapshot.matchId) {
      if (!this.#pendingSnapshot || BigInt(snapshot.snapshotSequence) > BigInt(this.#pendingSnapshot.snapshotSequence)) {
        this.#pendingSnapshot = snapshot
      }
      return
    }
    this.#applySnapshot(snapshot)
  }

  #applySnapshot(candidate: GameplaySnapshot): void {
    let snapshot = candidate
    if (this.#snapshot?.matchId !== snapshot.matchId) {
      if (this.#snapshot) this.#retiredMatchIds.add(this.#snapshot.matchId)
      this.#lastSnapshotSequence = -1n
      this.#expectedMatchId = null
      this.#pendingSnapshot = null
    }
    const sequence = BigInt(snapshot.snapshotSequence)
    if (sequence <= this.#lastSnapshotSequence) return
    this.#lastSnapshotSequence = sequence
    if (!snapshot.players.some(player => player.playerId === this.#options.identity.playerId)) {
      throw new Error('The host snapshot does not contain this fighter.')
    }
    if (this.#forcedPhase) {
      snapshot = {
        ...snapshot,
        phase: this.#forcedPhase,
        result: this.#forcedPhase === 'results'
          ? (this.#pendingResult ?? this.#snapshot?.result ?? snapshot.result)
          : null,
      }
    }
    this.#snapshot = snapshot
    this.#options.runtime.presentSnapshot(JSON.stringify(snapshot))
    const acknowledged = snapshot.lastAppliedInputs.find(item => (
      item.playerId === this.#options.identity.playerId
    ))
    if (acknowledged) {
      const sequence = BigInt(acknowledged.sequence)
      while (this.#pendingInputs[0] && BigInt(this.#pendingInputs[0].sequence) <= sequence) {
        this.#pendingInputs.shift()
      }
    }
    if (snapshot.phase === 'running') {
      for (const input of this.#pendingInputs) {
        this.#options.runtime.presentLocalInputPrediction(JSON.stringify(input))
      }
    } else {
      this.#pendingInputs.length = 0
    }
    this.#options.onSnapshot(snapshot)
  }

  acceptControl(message: ControlEnvelope): void {
    if (message.type === 'control.gameplayEvents') {
      const output = JSON.stringify({ publications: [], events: message.body.events })
      this.#options.runtime.presentStepOutput(output)
      presentationAudio.present(output)
      return
    }
    if (message.type === 'control.results') {
      this.#pendingInputs.length = 0
      this.#forcedPhase = 'results'
      this.#pendingResult = message.body.result as MatchResult
      if (this.#snapshot) this.#snapshot = { ...this.#snapshot, phase: 'results', result: this.#pendingResult }
    } else if (message.type === 'control.pause') {
      this.#pendingInputs.length = 0
      this.#forcedPhase = 'paused'
      if (this.#snapshot) this.#snapshot = { ...this.#snapshot, phase: 'paused' }
    } else if (message.type === 'control.resume' || message.type === 'control.restart') {
      this.#forcedPhase = 'running'
      this.#pendingResult = null
      if (message.type === 'control.restart') {
        this.#pendingInputs.length = 0
        const matchId = message.body.matchId as string
        if (this.#snapshot?.matchId !== matchId) {
          if (this.#snapshot) this.#retiredMatchIds.add(this.#snapshot.matchId)
          this.#expectedMatchId = matchId
          this.#lastSnapshotSequence = -1n
        }
        if (this.#pendingSnapshot?.matchId === matchId) {
          const pending = this.#pendingSnapshot
          this.#pendingSnapshot = null
          this.#applySnapshot(pending)
          return
        }
      }
      if (this.#snapshot) this.#snapshot = { ...this.#snapshot, phase: 'running', result: null }
    }
    if (this.#snapshot) {
      const json = JSON.stringify(this.#snapshot)
      this.#options.runtime.presentSnapshot(json)
      this.#options.onSnapshot(this.#snapshot)
    }
  }

  resetClock(): void {
    this.#clock.reset()
  }

  dispose(): void {
    this.#snapshot = null
    this.#forcedPhase = null
    this.#retiredMatchIds.clear()
    this.#expectedMatchId = null
    this.#pendingSnapshot = null
    this.#pendingResult = null
    this.#pendingInputs.length = 0
    this.#lastSnapshotSequence = -1n
    this.#clock.reset()
  }
}

export interface OnlineTickingMatch {
  active: () => boolean
  advanceBy: (milliseconds: number) => number
  resetClock: () => void
}

export class OnlineMatchRunner {
  readonly #match: OnlineTickingMatch
  #frameRequest?: number
  #previousFrameTime?: number

  constructor(match: OnlineTickingMatch) {
    this.#match = match
  }

  start(): void {
    if (this.#frameRequest !== undefined) return
    document.addEventListener('visibilitychange', this.#visibility)
    this.#frameRequest = requestAnimationFrame(this.#frame)
  }

  stop(): void {
    document.removeEventListener('visibilitychange', this.#visibility)
    if (this.#frameRequest !== undefined) cancelAnimationFrame(this.#frameRequest)
    this.#frameRequest = undefined
    this.#previousFrameTime = undefined
    this.#match.resetClock()
  }

  readonly #frame = (time: number): void => {
    if (document.visibilityState === 'visible' && this.#previousFrameTime !== undefined) {
      this.#match.advanceBy(time - this.#previousFrameTime)
    }
    this.#previousFrameTime = time
    if (this.#match.active()) this.#frameRequest = requestAnimationFrame(this.#frame)
    else this.stop()
  }

  readonly #visibility = (): void => {
    this.#previousFrameTime = undefined
    this.#match.resetClock()
  }
}

function onlineLocalFighters(
  fighters: readonly LocalFighter[],
  hostPlayerId: string,
  peers: readonly PeerIdentity[],
): LocalFighter[] {
  let nextPlayerNumber = Math.max(
    Number(hostPlayerId.split('-').at(-1)),
    ...peers.map(peer => Number(peer.playerId.split('-').at(-1))),
  ) + 1
  return fighters.map((fighter, index) => ({
    ...fighter,
    playerId: index === 0 ? hostPlayerId : `player-${nextPlayerNumber++}`,
    inputSourceId: `online-local-${index + 1}`,
  }))
}

function ownedBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}

function runtimeErrorCode(error: unknown): string | null {
  const encoded = typeof error === 'string' ? error : error instanceof Error ? error.message : null
  if (!encoded) return null
  try {
    const payload = JSON.parse(encoded) as Record<string, unknown>
    return typeof payload.code === 'string' ? payload.code : null
  } catch {
    return null
  }
}
