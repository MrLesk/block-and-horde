import { describe, expect, it, vi } from 'vitest'

import type {
  BrowserGameRuntime,
  GameplaySnapshot,
  LocalFighter,
  MatchAuthority,
  MatchResult,
  PlayerInput,
  StepOutput,
} from '../app/game/runtime/contracts'
import type { ControlEnvelope, PeerIdentity, RoomIdentity } from '../app/game/online/contracts'
import { OnlineGuestMatch, OnlineHostMatch } from '../app/game/online/online-match'

const roomId = 'abcdefghijklmnopqrstuv'
const hostIdentity: RoomIdentity = { roomId, role: 'host', peerId: 'peer-abcdefghijklmnop', playerId: 'player-1' }
const guestIdentity: RoomIdentity = { roomId, role: 'guest', peerId: 'peer-qrstuvwxyzABCDEF', playerId: 'player-2' }
const hostPeer: PeerIdentity = { role: 'host', peerId: hostIdentity.peerId, playerId: hostIdentity.playerId }
const guestPeer: PeerIdentity = { role: 'guest', peerId: guestIdentity.peerId, playerId: guestIdentity.playerId }
const localFighter: LocalFighter = {
  playerId: 'local-player-1',
  inputSourceId: 'local-input-1',
  playerNumber: 1,
  controls: 'keyboard-1',
  connected: true,
}
const localGamepadFighter: LocalFighter = {
  playerId: 'local-player-2',
  inputSourceId: 'local-input-2',
  playerNumber: 2,
  controls: 'gamepad',
  gamepadIndex: 0,
  connected: true,
}

describe('online host authority', () => {
  it('accepts only the assigned guest input and publishes gameplay only through binary state plus reliable events', () => {
    const authority = new FakeAuthority()
    const runtime = fakeRuntime(authority)
    const states: Array<{ peerId: string, packet: ArrayBuffer }> = []
    const controls: Array<{ peerId: string, type: ControlEnvelope['type'], body?: Record<string, unknown> }> = []
    const match = new OnlineHostMatch({
      runtime,
      identity: hostIdentity,
      localFighters: [localFighter, localGamepadFighter],
      peers: [guestPeer],
      input: { sample: () => ({ movement: { x: 0, y: 0 }, aim: { x: 1, y: 0 }, fire: false, weaponSwitch: 'none' }) },
      readGamepads: () => [],
      sendState: (peerId, packet) => states.push({ peerId, packet }),
      sendControl: (peerId, type, body) => controls.push({ peerId, type, body }),
      onSnapshot: vi.fn(),
    }, 9n)

    expect(authority.registrations).toEqual([
      { playerId: 'player-1', inputSourceId: 'online-local-1' },
      { playerId: 'player-3', inputSourceId: 'online-local-2' },
      { playerId: 'player-2', inputSourceId: `online-${guestPeer.peerId}` },
    ])
    const guestInput = input('player-2', '1')
    match.acceptGuestInput(guestPeer, buffer(JSON.stringify(guestInput)))
    expect(authority.inputs.at(-1)).toEqual({ inputSourceId: `online-${guestPeer.peerId}`, input: guestInput })
    match.acceptGuestInput(guestPeer, buffer(JSON.stringify(guestInput)))
    expect(authority.inputs.filter(item => item.input.playerId === 'player-2')).toHaveLength(1)
    expect(() => match.acceptGuestInput(guestPeer, buffer(JSON.stringify(input('player-3', '2'))))).toThrow('not authorized')
    match.acceptGuestInput(guestPeer, buffer(JSON.stringify(input('player-2', '3'))))
    match.acceptGuestInput(guestPeer, buffer(JSON.stringify(input('player-2', '2'))))
    expect(authority.inputs.filter(item => item.input.playerId === 'player-2').map(item => item.input.sequence)).toEqual(['1', '3'])

    states.length = 0
    controls.length = 0
    expect(match.advanceBy(17)).toBe(1)
    expect(states).toHaveLength(1)
    expect(states[0]?.packet).toBeInstanceOf(ArrayBuffer)
    const eventMessage = controls.find(message => message.type === 'control.gameplayEvents')
    expect(eventMessage?.body).toHaveProperty('events')
    expect(eventMessage?.body).not.toHaveProperty('publications')
    expect(eventMessage?.body).not.toHaveProperty('snapshot')
  })

  it('authors pause, results, restart, and guest removal on the same Rust authority', () => {
    const authority = new FakeAuthority()
    const controls: Array<{ type: ControlEnvelope['type'], body?: Record<string, unknown> }> = []
    const match = new OnlineHostMatch({
      runtime: fakeRuntime(authority),
      identity: hostIdentity,
      localFighters: [localFighter],
      peers: [guestPeer],
      input: { sample: () => ({ movement: { x: 0, y: 0 }, aim: { x: 1, y: 0 }, fire: false, weaponSwitch: 'none' }) },
      readGamepads: () => [],
      sendState: vi.fn(),
      sendControl: (_peerId, type, body) => controls.push({ type, body }),
      onSnapshot: vi.fn(),
    }, 11n)

    match.pause()
    match.resume()
    match.finish()
    expect(controls.map(message => message.type)).toEqual(expect.arrayContaining([
      'control.pause', 'control.resume', 'control.gameplayEvents', 'control.results',
    ]))
    match.restart()
    expect(controls.find(message => message.type === 'control.restart')?.body?.matchId).toBe('match-2')
    match.peerLeft(guestPeer.peerId)
    expect(authority.removed).toContain('player-2')
    expect(authority.instanceCount).toBe(1)
  })

  it('drops transient input backpressure without retiring the guest sequence', () => {
    const authority = new FakeAuthority()
    const match = new OnlineHostMatch({
      runtime: fakeRuntime(authority),
      identity: hostIdentity,
      localFighters: [localFighter],
      peers: [guestPeer],
      input: { sample: () => ({ movement: { x: 0, y: 0 }, aim: { x: 1, y: 0 }, fire: false, weaponSwitch: 'none' }) },
      readGamepads: () => [],
      sendState: vi.fn(),
      sendControl: vi.fn(),
      onSnapshot: vi.fn(),
    }, 12n)

    authority.inputError = '{"code":"input-queue-full","message":"catching up"}'
    expect(() => match.acceptGuestInput(guestPeer, buffer(JSON.stringify(input('player-2', '1'))))).not.toThrow()
    expect(authority.inputs).toHaveLength(0)
    authority.inputError = null
    match.acceptGuestInput(guestPeer, buffer(JSON.stringify(input('player-2', '1'))))
    expect(authority.inputs).toHaveLength(1)
  })

  it('carries one hundred fighters through synthetic raw links without a transport seat cap', () => {
    const authority = new FakeAuthority()
    const peers = Array.from({ length: 99 }, (_, index): PeerIdentity => ({
      role: 'guest',
      peerId: `peer-${(index + 1).toString(36).padStart(16, '0')}`,
      playerId: `player-${index + 2}`,
    }))
    const states: Array<{ peerId: string, packet: ArrayBuffer }> = []
    const match = new OnlineHostMatch({
      runtime: fakeRuntime(authority),
      identity: hostIdentity,
      localFighters: [localFighter],
      peers,
      input: { sample: () => ({ movement: { x: 0, y: 0 }, aim: { x: 1, y: 0 }, fire: false, weaponSwitch: 'none' }) },
      readGamepads: () => [],
      sendState: (peerId, packet) => states.push({ peerId, packet }),
      sendControl: vi.fn(),
      onSnapshot: vi.fn(),
    }, 100n)

    expect(authority.registrations).toHaveLength(100)
    for (const peer of peers) match.acceptGuestInput(peer, buffer(JSON.stringify(input(peer.playerId, '1'))))
    expect(authority.inputs.filter(item => item.input.playerId !== 'player-1')).toHaveLength(99)
    states.length = 0
    expect(match.advanceBy(17)).toBe(1)
    expect(states).toHaveLength(99)
    expect(new Set(states.map(state => state.peerId)).size).toBe(99)
  })
})

describe('online guest projection', () => {
  it('predicts owned movement and fire feedback without creating guest authority state', () => {
    authorityCreations = 0
    const runtime = fakeRuntime()
    const match = new OnlineGuestMatch({
      runtime,
      identity: guestIdentity,
      host: hostPeer,
      fighter: { ...localFighter, playerId: 'player-2', controls: 'combined' },
      input: { sample: () => ({ movement: { x: 1, y: 0 }, aim: { x: 0, y: 1 }, fire: true, weaponSwitch: 'none' }) },
      readGamepads: () => [],
      sendState: vi.fn(),
      sendControl: vi.fn(),
      onSnapshot: vi.fn(),
    })
    const prediction = runtime.presentLocalInputPrediction as ReturnType<typeof vi.fn>

    match.advanceBy(17)
    expect(JSON.parse(prediction.mock.calls[0]![0])).toMatchObject({ playerId: 'player-2', sequence: '1', fire: true })
    const firstAck = snapshot('running', '1')
    firstAck.lastAppliedInputs = [{ playerId: 'player-2', sequence: '1' }]
    match.acceptSnapshot(buffer(JSON.stringify(firstAck)))
    expect(prediction).toHaveBeenCalledTimes(1)

    match.advanceBy(17)
    const delayedAck = snapshot('running', '2')
    delayedAck.lastAppliedInputs = [{ playerId: 'player-2', sequence: '1' }]
    match.acceptSnapshot(buffer(JSON.stringify(delayedAck)))
    expect(prediction).toHaveBeenCalledTimes(3)
    expect(JSON.parse(prediction.mock.calls[2]![0]).sequence).toBe('2')

    const caughtUp = snapshot('running', '3')
    caughtUp.lastAppliedInputs = [{ playerId: 'player-2', sequence: '2' }]
    match.acceptSnapshot(buffer(JSON.stringify(caughtUp)))
    expect(prediction).toHaveBeenCalledTimes(3)
    expect(authorityCreations).toBe(0)
  })

  it('tolerates dropped and reordered state while keeping reliable lifecycle ahead of delayed snapshots', () => {
    authorityCreations = 0
    const runtime = fakeRuntime()
    const sent: ArrayBuffer[] = []
    const snapshots: GameplaySnapshot[] = []
    const match = new OnlineGuestMatch({
      runtime,
      identity: guestIdentity,
      host: hostPeer,
      fighter: { ...localFighter, playerId: 'player-2', controls: 'combined' },
      input: { sample: () => ({ movement: { x: 1, y: 0 }, aim: { x: 1, y: 0 }, fire: true, weaponSwitch: 'sidearm' }) },
      readGamepads: () => [],
      sendState: (_peerId, packet) => sent.push(packet),
      sendControl: vi.fn(),
      onSnapshot: snapshot => snapshots.push(snapshot),
    })

    expect(match.advanceBy(17)).toBe(1)
    expect(JSON.parse(new TextDecoder().decode(sent[0]))).toMatchObject({ playerId: 'player-2', sequence: '1' })
    match.acceptSnapshot(buffer(JSON.stringify(snapshot('running', '2'))))
    match.acceptSnapshot(buffer(JSON.stringify(snapshot('running', '1'))))
    expect(snapshots).toHaveLength(1)
    match.acceptSnapshot(buffer(JSON.stringify(snapshot('running', '5'))))
    match.acceptSnapshot(buffer(JSON.stringify(snapshot('running', '4'))))
    expect(snapshots.map(value => value.snapshotSequence)).toEqual(['2', '5'])

    match.acceptControl(control('control.pause', '1'))
    match.acceptSnapshot(buffer(JSON.stringify(snapshot('running', '6'))))
    expect(snapshots.at(-1)?.phase).toBe('paused')
    match.acceptSnapshot(buffer(JSON.stringify(snapshot('running', '1', 'match-2'))))
    expect(snapshots.at(-1)?.matchId).toBe('match-1')
    match.acceptControl(control('control.restart', '2', { matchId: 'match-2' }))
    expect(snapshots.at(-1)?.matchId).toBe('match-2')
    match.acceptSnapshot(buffer(JSON.stringify(snapshot('results', '4'))))
    expect(snapshots.at(-1)?.matchId).toBe('match-2')
    match.acceptSnapshot(buffer(JSON.stringify(snapshot('running', '2', 'match-2'))))
    expect(snapshots.at(-1)?.phase).toBe('running')
    expect(JSON.parse((runtime.presentSnapshot as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[0] as string).phase).toBe('running')
    match.advanceBy(17)
    expect(JSON.parse(new TextDecoder().decode(sent.at(-1))).sequence).toBe('2')
    expect(authorityCreations).toBe(0)
  })
})

let authorityCreations = 0

function fakeRuntime(authority?: FakeAuthority): BrowserGameRuntime {
  return {
    createMatchAuthority: () => {
      authorityCreations += 1
      if (!authority) throw new Error('Guest created an authority.')
      authority.instanceCount += 1
      return authority
    },
    createRawLink: () => {
      let inbound: Uint8Array | null = null
      let outbound: Uint8Array | null = null
      return {
        pushInbound: packet => { inbound = packet.slice() },
        takeInbound: () => { const packet = inbound!; inbound = null; return packet },
        pushOutbound: packet => { outbound = packet.slice() },
        takeOutbound: () => { const packet = outbound!; outbound = null; return packet },
      }
    },
    encodePlayerInput: value => new TextEncoder().encode(value),
    decodePlayerInput: packet => new TextDecoder().decode(packet),
    encodeGameplaySnapshot: value => new TextEncoder().encode(value),
    decodeGameplaySnapshot: packet => new TextDecoder().decode(packet),
    default: async () => {},
    presentSnapshot: vi.fn(),
    presentStepOutput: vi.fn(),
    presentLocalInputPrediction: vi.fn(),
    presentationActive: () => true,
    presentationDiagnostics: () => '{"cameraCenter":{"x":0,"y":0},"cameraVerticalWorldSize":20}',
    setPresentationActive: vi.fn(),
    setPresentationFocus: vi.fn(),
    startPresentation: vi.fn(),
  }
}

class FakeAuthority implements MatchAuthority {
  registrations: Array<{ playerId: string, inputSourceId: string }> = []
  inputs: Array<{ inputSourceId: string, input: PlayerInput }> = []
  removed: string[] = []
  phase: GameplaySnapshot['phase'] = 'lobby'
  matchId = 'match-1'
  sequence = 0
  instanceCount = 0
  inputError: string | null = null

  registerPlayer(value: string): string {
    this.registrations.push(JSON.parse(value))
    return '"1"'
  }

  removePlayer(playerId: string): void {
    this.removed.push(playerId)
    this.registrations = this.registrations.filter(item => item.playerId !== playerId)
  }

  start(): void { this.phase = 'running' }
  pause(): void { this.phase = 'paused' }
  resume(): void { this.phase = 'running' }
  end(): void { this.phase = 'results' }
  restart(): string { this.phase = 'lobby'; this.matchId = 'match-2'; this.sequence = 0; return this.snapshot() }

  queueInput(inputSourceId: string, value: string): void {
    if (this.inputError) throw this.inputError
    this.inputs.push({ inputSourceId, input: JSON.parse(value) })
  }

  step(): string {
    this.sequence += 1
    return JSON.stringify({
      publications: [snapshot(this.phase, String(this.sequence), this.matchId, this.result())],
      events: [{ eventId: String(this.sequence), hostTick: String(this.sequence), kind: { type: 'waveTransition', data: { wave: 1, status: 'active' } } }],
    } satisfies StepOutput)
  }

  drainOutput(): string {
    const events = this.phase === 'results'
      ? [{ eventId: '99', hostTick: '0', kind: { type: 'matchEnd', data: { result: this.result() } } }]
      : []
    return JSON.stringify({ publications: [], events } satisfies StepOutput)
  }

  snapshot(): string {
    this.sequence += 1
    return JSON.stringify(snapshot(this.phase, String(this.sequence), this.matchId, this.result()))
  }

  private result(): MatchResult | null {
    return this.phase === 'results'
      ? { reason: 'hostEnded', score: '0', waveReached: 1, survivalTimeTicks: '0', enemyDefeats: 0 }
      : null
  }
}

function snapshot(
  phase: GameplaySnapshot['phase'],
  snapshotSequence: string,
  matchId = 'match-1',
  result: MatchResult | null = null,
): GameplaySnapshot {
  return {
    matchId,
    runSeed: '1',
    hostTick: snapshotSequence,
    snapshotSequence,
    phase,
    lastAppliedInputs: [],
    wave: { number: 1, status: 'active', remainingToSpawn: 0, activeEnemies: 0 },
    score: '0',
    survivalTimeTicks: '0',
    runProgress: { momentumCredits: 0, chainCount: 0, lastDefeatTick: null, unlockedMilestoneIds: [] },
    weaponDefinitions: [],
    players: [player('player-1', '1'), player('player-2', '2')],
    enemies: [],
    projectiles: [],
    pickups: [],
    arenaObjects: [],
    result,
  }
}

function player(playerId: string, id: string): GameplaySnapshot['players'][number] {
  return {
    id,
    playerId,
    position: { x: 0, y: 0 },
    aim: { x: 1, y: 0 },
    health: 100,
    maximumHealth: 100,
    status: 'alive',
    selectedWeaponId: 'sidearm',
    inventory: [],
    revive: null,
  }
}

function input(playerId: string, sequence: string): PlayerInput {
  return { playerId, sequence, movement: { x: 0, y: 0 }, aim: { x: 1, y: 0 }, fire: false, weaponSwitch: 'none' }
}

function control(type: ControlEnvelope['type'], sequence: string, body: Record<string, unknown> = {}): ControlEnvelope {
  return {
    protocolVersion: 1,
    type,
    messageId: crypto.randomUUID(),
    roomId,
    sender: hostPeer,
    body: { sequence, ...body },
  }
}

function buffer(value: string): ArrayBuffer {
  const bytes = new TextEncoder().encode(value)
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}
