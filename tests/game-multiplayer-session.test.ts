import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  MULTIPLAYER_CONTROL_CHANNEL_LABEL,
  MULTIPLAYER_PROTOCOL_VERSION,
  MULTIPLAYER_STATE_CHANNEL_LABEL,
  type MultiplayerChannelLabel,
  type MultiplayerEnvelope,
  type MultiplayerLobbyControlKind,
  type MultiplayerMessage,
  type MultiplayerMessageBodyByType,
  type MultiplayerMessageType,
  type MultiplayerActivePlayerIds,
  createMultiplayerMessage,
  decodeMultiplayerMessage,
  encodeMultiplayerMessage,
} from '../app/game/multiplayer/protocol'
import {
  type GuestPeerSession,
  type HostPeerSession,
  type MultiplayerDataChannel,
  type MultiplayerDataChannelState,
  type MultiplayerPeerChannels,
  createGuestPeerSession,
  createHostPeerSession,
} from '../app/game/multiplayer/session'
import {
  createBevyLightyearGameSimulation,
  createBevyLightyearGuestSession,
  createBevyLightyearHostPeerSession,
  createWasmBevyGameplay,
} from '../app/game/bevy-core'
import type { GameSimulation } from '../app/game/simulation-core'
import type { GameSimulationConfig } from '../app/game/simulation'

type ListenerMap = Map<string, Set<EventListener>>

const roomId = 'room_1234567890abcdef'
const otherRoomId = 'room_abcdef1234567890'
const hostPeerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const guestPeerId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const matchId = '44444444-4444-4444-8444-444444444444'
const otherMatchId = '55555555-5555-4555-8555-555555555555'
const serverLinkId = 'host-server-link'
const peerLinkId = 'host-peer-link-online-1'
const guestLinkId = 'guest-link-online-1'
const serverPort = 40000
const guestPort = 40001

const hostSender = {
  role: 'host',
  peerId: hostPeerId,
  playerId: null,
} as const

const guestSender = {
  role: 'guest',
  peerId: guestPeerId,
  playerId: 'online-1',
} as const

class FakeDataChannel implements MultiplayerDataChannel {
  readyState: MultiplayerDataChannelState = 'open'
  readonly sent: (string | Uint8Array)[] = []
  private peer: FakeDataChannel | null = null
  private readonly listeners: ListenerMap = new Map()

  constructor(readonly label: MultiplayerChannelLabel) {}

  connect(peer: FakeDataChannel): void {
    this.peer = peer
  }

  send(data: string | Uint8Array): void {
    if (this.readyState !== 'open') {
      throw new Error(`Cannot send on ${this.label} while ${this.readyState}.`)
    }

    this.sent.push(data)
    this.peer?.deliver(data)
  }

  close(): void {
    if (this.readyState === 'closed') {
      return
    }

    this.readyState = 'closed'
    this.dispatch('close', new Event('close'))
  }

  addEventListener(type: 'message' | 'open' | 'close' | 'error', listener: EventListener): void {
    const listeners = this.listeners.get(type) ?? new Set<EventListener>()

    listeners.add(listener)
    this.listeners.set(type, listeners)
  }

  removeEventListener(type: 'message' | 'open' | 'close' | 'error', listener: EventListener): void {
    this.listeners.get(type)?.delete(listener)
  }

  deliver(data: string | Uint8Array): void {
    this.dispatch('message', { data } as MessageEvent)
  }

  private dispatch(type: 'message' | 'open' | 'close' | 'error', event: Event): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event)
    }
  }
}

class FakeLightyearWorker {
  onmessage: ((event: MessageEvent) => void) | null = null

  postMessage(_message: unknown): void {}

  terminate(): void {}
}

function installFakeWorker(): () => void {
  const previousWorker = globalThis.Worker

  globalThis.Worker = FakeLightyearWorker as unknown as typeof Worker

  return () => {
    if (previousWorker) {
      globalThis.Worker = previousWorker
      return
    }

    Reflect.deleteProperty(globalThis, 'Worker')
  }
}

interface LinkedChannels {
  host: MultiplayerPeerChannels
  guest: MultiplayerPeerChannels
  hostControl: FakeDataChannel
  hostState: FakeDataChannel
  guestControl: FakeDataChannel
  guestState: FakeDataChannel
}

interface SessionPair extends LinkedChannels {
  hostSession: HostPeerSession
  guestSession: GuestPeerSession
  simulation: GameSimulation
}

function createLinkedChannels(): LinkedChannels {
  const hostControl = new FakeDataChannel(MULTIPLAYER_CONTROL_CHANNEL_LABEL)
  const hostState = new FakeDataChannel(MULTIPLAYER_STATE_CHANNEL_LABEL)
  const guestControl = new FakeDataChannel(MULTIPLAYER_CONTROL_CHANNEL_LABEL)
  const guestState = new FakeDataChannel(MULTIPLAYER_STATE_CHANNEL_LABEL)

  hostControl.connect(guestControl)
  guestControl.connect(hostControl)
  hostState.connect(guestState)
  guestState.connect(hostState)

  return {
    host: {
      control: hostControl,
      state: hostState,
    },
    guest: {
      control: guestControl,
      state: guestState,
    },
    hostControl,
    hostState,
    guestControl,
    guestState,
  }
}

async function createPair(
  config: GameSimulationConfig = sessionSimulationConfig(),
  nowMs?: () => number,
  setGuestLobbyControl?: (controlKind: MultiplayerLobbyControlKind, deviceLabel: string) => void,
): Promise<SessionPair> {
  const simulation = await createBevyLightyearGameSimulation(config)
  const guestGameplay = await createWasmBevyGameplay({ lightyear: true })
  const channels = createLinkedChannels()
  const hostLightyearSession = createBevyLightyearHostPeerSession({
    gameplay: simulation.bevyLightyearGameplay,
    channel: channels.host.state,
    serverLinkId,
    peerLinkId,
    serverPort,
    peerPort: guestPort,
  })
  const guestLightyearSession = createBevyLightyearGuestSession({
    gameplay: guestGameplay,
    channel: channels.guest.state,
    linkId: guestLinkId,
    localPort: guestPort,
    remotePort: serverPort,
  })
  const guestSession = createGuestPeerSession({
    roomId,
    hostPeerId,
    guestPeerId,
    guestPlayerId: 'online-1',
    channels: channels.guest,
    bevyLightyearSession: guestLightyearSession,
    nowMs,
  })
  const hostSession = createHostPeerSession({
    roomId,
    hostPeerId,
    guestPeerId,
    guestPlayerId: 'online-1',
    channels: channels.host,
    simulation,
    nowMs,
    setGuestLobbyControl,
    bevyLightyearSession: hostLightyearSession,
  })

  return {
    ...channels,
    hostSession,
    guestSession,
    simulation,
  }
}

async function createHostOnly(config: GameSimulationConfig = sessionSimulationConfig(), nowMs?: () => number): Promise<{
  hostSession: HostPeerSession
  simulation: GameSimulation
  control: FakeDataChannel
  state: FakeDataChannel
}> {
  const simulation = await createBevyLightyearGameSimulation(config)
  const control = new FakeDataChannel(MULTIPLAYER_CONTROL_CHANNEL_LABEL)
  const state = new FakeDataChannel(MULTIPLAYER_STATE_CHANNEL_LABEL)
  const bevyLightyearSession = createBevyLightyearHostPeerSession({
    gameplay: simulation.bevyLightyearGameplay,
    channel: state,
    serverLinkId,
    peerLinkId,
    serverPort,
    peerPort: guestPort,
  })
  const hostSession = createHostPeerSession({
    roomId,
    hostPeerId,
    guestPeerId,
    guestPlayerId: 'online-1',
    channels: { control, state },
    simulation,
    nowMs,
    bevyLightyearSession,
  })

  return {
    hostSession,
    simulation,
    control,
    state,
  }
}

function sessionSimulationConfig(configMatchId = matchId): GameSimulationConfig {
  return {
    matchId: configMatchId,
    players: [
      {
        id: 'player1',
        seat: 'player1',
        position: { x: 0, y: 0 },
        movementSpeed: 30,
      },
      {
        id: 'online-1',
        seat: 'online-1',
        position: { x: 2, y: 0 },
        movementSpeed: 30,
      },
    ],
  }
}

function messageId(seq: number): string {
  return `10000000-0000-4000-8000-${String(seq).padStart(12, '0')}`
}

function decodeSent(channel: FakeDataChannel): MultiplayerMessage[] {
  return channel.sent.map((raw) => {
    if (typeof raw !== 'string') {
      throw new Error('Expected sent message to be a JSON string.')
    }

    const decoded = decodeMultiplayerMessage(raw)

    if (!decoded.ok) {
      throw new Error(`Failed to decode sent message: ${decoded.reason}`)
    }

    return decoded.message
  })
}

function sentMessages<Type extends MultiplayerMessageType>(
  channel: FakeDataChannel,
  type: Type,
): MultiplayerEnvelope<Type>[] {
  return decodeSent(channel).filter((message): message is MultiplayerEnvelope<Type> => message.type === type)
}

function sendToHost<Type extends MultiplayerMessageType>(
  channel: FakeDataChannel,
  type: Type,
  body: MultiplayerMessageBodyByType[Type],
  seq: number,
  overrides: Partial<MultiplayerEnvelope<Type>> = {},
): void {
  const message = {
    ...createMultiplayerMessage(type, roomId, guestSender, body, messageId(seq)),
    ...overrides,
  } satisfies MultiplayerEnvelope<Type>

  channel.deliver(encodeMultiplayerMessage(message as MultiplayerMessage))
}

function sendUnknownToHost(
  channel: FakeDataChannel,
  type: string,
  body: unknown,
  seq: number,
  overrides: Partial<Record<'roomId', string>> = {},
): void {
  channel.deliver(JSON.stringify({
    protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
    type,
    messageId: messageId(seq),
    roomId,
    sender: guestSender,
    body,
    ...overrides,
  }))
}

function sendToGuest<Type extends MultiplayerMessageType>(
  channel: FakeDataChannel,
  type: Type,
  body: MultiplayerMessageBodyByType[Type],
  seq: number,
  overrides: Partial<MultiplayerEnvelope<Type>> = {},
): void {
  const message = {
    ...createMultiplayerMessage(type, roomId, hostSender, body, messageId(seq)),
    ...overrides,
  } satisfies MultiplayerEnvelope<Type>

  channel.deliver(encodeMultiplayerMessage(message as MultiplayerMessage))
}

function hostEventBody(eventSeq: number): MultiplayerMessageBodyByType['host.event'] {
  return {
    matchId,
    eventSeq,
    hostTick: 12,
    kind: 'weapon-fired',
    data: {
      playerId: 'player1',
    },
  }
}

describe('multiplayer peer sessions', () => {
  let restoreWorker: (() => void) | null = null

  beforeEach(() => {
    restoreWorker = installFakeWorker()
  })

  afterEach(() => {
    restoreWorker?.()
    restoreWorker = null
  })

  it('tracks lobby connection, start, pause, resume, and match end across host and guest sessions', async () => {
    const { hostSession, guestSession } = await createPair()

    expect(hostSession.snapshot()).toEqual(expect.objectContaining({
      status: 'lobby',
      matchId: null,
      playerId: 'online-1',
    }))
    expect(guestSession.snapshot()).toEqual(expect.objectContaining({
      status: 'lobby',
      matchId: null,
      playerId: 'online-1',
    }))

    hostSession.startMatch()
    hostSession.stepTicks(3)

    expect(hostSession.snapshot()).toEqual(expect.objectContaining({
      status: 'running',
      matchId,
    }))
    expect(guestSession.snapshot()).toEqual(expect.objectContaining({
      status: 'running',
      matchId,
    }))
    expect(guestSession.snapshot().render.currentSnapshot).toEqual(expect.objectContaining({
      matchId,
      hostTick: expect.any(Number),
    }))

    guestSession.requestPause(true)

    expect(hostSession.snapshot().status).toBe('paused')
    expect(guestSession.snapshot()).toEqual(expect.objectContaining({
      status: 'paused',
      pauseRequested: false,
    }))

    guestSession.requestPause(false)

    expect(hostSession.snapshot().status).toBe('running')
    expect(guestSession.snapshot().status).toBe('running')

    hostSession.endMatch()

    expect(hostSession.snapshot().status).toBe('ended')
    expect(guestSession.snapshot()).toEqual(expect.objectContaining({
      status: 'ended',
      matchResult: expect.objectContaining({
        score: 0,
        waveReached: 1,
      }),
    }))
  })

  it('sends guest lobby control selection on the reliable control channel', async () => {
    const selectedControls: [MultiplayerLobbyControlKind, string][] = []
    const { guestSession, guestControl, hostSession } = await createPair(
      sessionSimulationConfig(),
      undefined,
      (controlKind, deviceLabel) => {
        selectedControls.push([controlKind, deviceLabel])
      },
    )

    guestSession.setLobbyControl('mouse', 'Mouse + Space')

    expect(sentMessages(guestControl, 'guest.lobby-control').map(message => message.body)).toEqual([
      {
        playerId: 'online-1',
        controlKind: 'mouse',
        deviceLabel: 'Mouse + Space',
      },
    ])
    expect(selectedControls).toEqual([['mouse', 'Mouse + Space']])

    hostSession.startMatch()
    guestSession.setLobbyControl('wasd', 'WASD + L Shift')

    expect(selectedControls).toEqual([['mouse', 'Mouse + Space']])
  })

  it('applies guest input through the Lightyear raw-link gameplay path', async () => {
    const { hostSession, guestSession, simulation, hostState } = await createPair()

    hostSession.startMatch()

    guestSession.sendInput({
      clientTick: 1,
      move: { x: 0, y: -1 },
      aim: { x: 1, y: 0 },
      fire: false,
      switchWeapon: 'none',
    })
    guestSession.sendInput({
      clientTick: 2,
      move: { x: 1, y: 0 },
      aim: { x: 1, y: 0 },
      fire: true,
      switchWeapon: 'pistol',
    })

    hostSession.stepTicks(1)

    expect(simulation.inspect().state.entities.players['online-1']).toEqual(expect.objectContaining({
      lastInputSeq: 2,
      movementIntent: { x: 1, y: 0 },
      firing: true,
    }))
    expect(hostState.sent.filter(raw => typeof raw === 'string')).toEqual([])
  })

  it('sends gameplay state as binary Lightyear packets', async () => {
    const { hostSession, hostState } = await createPair()

    hostSession.startMatch()
    hostSession.stepTicks(6)

    expect(hostState.sent.filter(raw => typeof raw === 'string')).toEqual([])
    expect(hostState.sent.filter(raw => typeof raw !== 'string').length).toBeGreaterThan(0)
    expect(hostSession.snapshot().health.outboundSnapshotsPerSecond).toBeGreaterThan(0)
  })

  it('exposes interpolation alpha from the current host snapshot interval', async () => {
    let now = 1_000
    const { hostSession, guestSession } = await createPair(sessionSimulationConfig(), () => now)

    hostSession.startMatch()
    hostSession.stepTicks(3)
    expect(guestSession.snapshot().render.interpolationAlpha).toBe(0)

    now = 1_050
    hostSession.stepTicks(3)
    expect(guestSession.snapshot().render.interpolationAlpha).toBe(0)

    now = 1_050 + (1000 / 60 / 2)
    expect(guestSession.snapshot().render.interpolationAlpha).toBeCloseTo(0.5)

    now = 1_050 + (1000 / 60)
    expect(guestSession.snapshot().render.interpolationAlpha).toBe(1)
  })

  it('tracks peer latency, connection state, send volume, and message cadence', async () => {
    let now = 1_000
    const { hostSession, guestSession, simulation } = await createPair(sessionSimulationConfig(), () => now)

    hostSession.startMatch()
    now += 25
    hostSession.stepTicks(60)

    const hostHealth = hostSession.snapshot().health
    const guestHealth = guestSession.snapshot().health
    const simulationHealth = simulation.snapshot().health.metrics

    expect(hostHealth.connectionState).toBe('open')
    expect(hostHealth.peerLatencyMs).toBe(0)
    expect(hostHealth.outboundSnapshotsPerSecond).toBeGreaterThan(0)
    expect(hostHealth.lastSnapshotBytes).toBeGreaterThan(0)
    expect(hostHealth.outboundBytesPerSecond).toBeGreaterThan(hostHealth.lastSnapshotBytes)
    expect(hostHealth.inboundMessagesPerSecond).toBe(1)
    expect(hostHealth.lastMessageReceivedAtMs).toBe(1_025)
    expect(guestHealth.connectionState).toBe('open')
    expect(guestHealth.outboundMessagesPerSecond).toBe(1)
    expect(guestHealth.lastSnapshotBytes).toBeGreaterThan(0)
    expect(simulationHealth.peerCount).toBe(1)
    expect(simulationHealth.outboundSnapshotRate).toBeGreaterThan(0)
    expect(simulationHealth.lastOutboundSnapshotBytes).toBe(hostHealth.lastSnapshotBytes)
    expect(simulation.snapshot().health.issues).not.toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'snapshot-budget-full' }),
    ]))
  })

  it('drains Lightyear snapshots, deduplicates host events, and exposes reconciliation state', async () => {
    const { hostSession, guestSession, guestControl, guestState } = await createPair()

    hostSession.startMatch()
    guestSession.sendInput({
      clientTick: 1,
      move: { x: 0, y: 1 },
      aim: { x: 0, y: 1 },
      fire: false,
      switchWeapon: 'none',
    })
    guestSession.sendInput({
      clientTick: 2,
      move: { x: 1, y: 0 },
      aim: { x: 1, y: 0 },
      fire: false,
      switchWeapon: 'none',
    })

    hostSession.stepTicks(1)
    const initialEventCount = guestSession.snapshot().render.events.length
    sendToGuest(guestControl, 'host.event', hostEventBody(2), 32)
    sendToGuest(guestControl, 'host.event', hostEventBody(2), 33)

    const guestStateSnapshot = guestSession.snapshot()

    expect(guestStateSnapshot.lastSnapshotSeq).toBeGreaterThan(0)
    expect(guestStateSnapshot.render.currentSnapshot).toEqual(expect.objectContaining({
      matchId,
      hostTick: expect.any(Number),
    }))
    expect(guestStateSnapshot.render.reconciliation.lastAppliedInputSeq).toBe(2)
    expect(guestStateSnapshot.render.reconciliation.pendingInputs).toEqual([])
    expect(guestStateSnapshot.render.events).toHaveLength(initialEventCount + 1)
    expect(guestStateSnapshot.lastEventSeq).toBe(2)
    expect(guestState.sent.filter(raw => typeof raw === 'string')).toEqual([])
  })

  it('rejects wrong role, player id, room, channel, and match identifiers before gameplay side effects', async () => {
    const wrongRole = await createHostOnly()

    sendToHost(wrongRole.control, 'match.start', {
      matchId,
      startTick: 0,
      simulationTickRate: 60,
      snapshotRate: 20,
      activePlayerIds: ['online-1'],
    }, 40)

    expect(wrongRole.hostSession.snapshot()).toEqual(expect.objectContaining({
      status: 'closed',
      disconnectReason: 'invalid-message',
    }))
    expect(wrongRole.simulation.inspect().state.match.lifecycle).toBe('lobby')

    const jsonStatePacket = await createHostOnly()
    sendUnknownToHost(jsonStatePacket.state, 'guest.input', {
      matchId,
      inputSeq: 1,
      clientTick: 1,
      playerId: 'online-1',
      move: { x: 1, y: 0 },
      aim: { x: 1, y: 0 },
      fire: false,
      switchWeapon: 'none',
    }, 41)

    expect(jsonStatePacket.hostSession.snapshot()).toEqual(expect.objectContaining({
      status: 'closed',
      disconnectReason: 'invalid-message',
    }))

    const wrongRoom = await createHostOnly()

    sendUnknownToHost(wrongRoom.state, 'guest.input', {
      matchId,
      inputSeq: 1,
      clientTick: 1,
      playerId: 'online-1',
      move: { x: 1, y: 0 },
      aim: { x: 1, y: 0 },
      fire: false,
      switchWeapon: 'none',
    }, 42, { roomId: otherRoomId })

    expect(wrongRoom.hostSession.snapshot()).toEqual(expect.objectContaining({
      status: 'closed',
      disconnectReason: 'invalid-message',
    }))

    const wrongChannel = await createHostOnly()

    sendUnknownToHost(wrongChannel.control, 'guest.input', {
      matchId,
      inputSeq: 1,
      clientTick: 1,
      playerId: 'online-1',
      move: { x: 1, y: 0 },
      aim: { x: 1, y: 0 },
      fire: true,
      switchWeapon: 'pistol',
    }, 43)

    expect(wrongChannel.hostSession.snapshot()).toEqual(expect.objectContaining({
      status: 'closed',
      lastReceivedInputSeq: 0,
      disconnectReason: 'invalid-message',
    }))
    expect(wrongChannel.simulation.inspect().state.entities.players['online-1']).toBeDefined()

    const wrongMatch = await createPair()

    wrongMatch.hostSession.startMatch()
    sendToHost(wrongMatch.hostState, 'match.pause-request', {
      matchId: otherMatchId,
      paused: true,
    }, 44)

    expect(wrongMatch.hostSession.snapshot()).toEqual(expect.objectContaining({
      status: 'closed',
      disconnectReason: 'invalid-message',
    }))
    expect(wrongMatch.simulation.inspect().state.match.lifecycle).toBe('running')
  })

  it('requires the simulation-owned protocol matchId to already be a UUID', async () => {
    const { hostSession, simulation, control } = await createHostOnly(sessionSimulationConfig('local-playable'))

    expect(() => hostSession.startMatch()).toThrow('Multiplayer peer sessions require simulation match ids to be UUIDs.')
    expect(simulation.inspect().state.match.lifecycle).toBe('lobby')
    expect(sentMessages(control, 'match.start')).toEqual([])
  })

  it('rejects duplicate outbound active player ids before starting or publishing match state', async () => {
    const { hostSession, simulation, control } = await createHostOnly()

    expect(() => hostSession.startMatch([] as unknown as MultiplayerActivePlayerIds))
      .toThrow('Multiplayer host sessions require at least one active player id.')
    expect(() => hostSession.startMatch(['online-1', 'online-2', 'online-2'] as unknown as MultiplayerActivePlayerIds))
      .toThrow('Multiplayer host sessions require unique active player ids.')
    expect(simulation.inspect().state.match.lifecycle).toBe('lobby')
    expect(sentMessages(control, 'match.start')).toEqual([])
  })
})
