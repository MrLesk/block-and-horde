import { describe, expect, it } from 'vitest'

import {
  MULTIPLAYER_CONTROL_CHANNEL_LABEL,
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
import { createWasmGameSimulation, type GameSimulation } from '../app/game/simulation-core'
import type { GameSimulationConfig } from '../app/game/simulation'

type ListenerMap = Map<string, Set<EventListener>>

const roomId = 'room_1234567890abcdef'
const otherRoomId = 'room_abcdef1234567890'
const hostPeerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const guestPeerId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const matchId = '44444444-4444-4444-8444-444444444444'
const otherMatchId = '55555555-5555-4555-8555-555555555555'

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
  readonly sent: string[] = []
  private peer: FakeDataChannel | null = null
  private readonly listeners: ListenerMap = new Map()

  constructor(readonly label: MultiplayerChannelLabel) {}

  connect(peer: FakeDataChannel): void {
    this.peer = peer
  }

  send(data: string): void {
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

  deliver(data: string): void {
    this.dispatch('message', { data } as MessageEvent)
  }

  private dispatch(type: 'message' | 'open' | 'close' | 'error', event: Event): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event)
    }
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
  const simulation = await createWasmGameSimulation(config)
  const channels = createLinkedChannels()
  const guestSession = createGuestPeerSession({
    roomId,
    hostPeerId,
    guestPeerId,
    guestPlayerId: 'online-1',
    channels: channels.guest,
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
  const simulation = await createWasmGameSimulation(config)
  const control = new FakeDataChannel(MULTIPLAYER_CONTROL_CHANNEL_LABEL)
  const state = new FakeDataChannel(MULTIPLAYER_STATE_CHANNEL_LABEL)
  const hostSession = createHostPeerSession({
    roomId,
    hostPeerId,
    guestPeerId,
    guestPlayerId: 'online-1',
    channels: { control, state },
    simulation,
    nowMs,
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

function hostSnapshotBody(
  snapshotSeq: number,
  hostTick: number,
  lastAppliedInputSeq: Partial<Record<string, number>> = {},
): MultiplayerMessageBodyByType['host.snapshot'] {
  return {
    matchId,
    snapshotSeq,
    hostTick,
    lastAppliedInputSeq,
    phase: 'playing',
    wave: 1,
    score: 0,
    survivalTimeMs: Math.round(hostTick * 1000 / 60),
    weaponDefinitions: {
      pistol: {
        cooldownTicks: 18,
        aimCueDistance: 2.2,
        spreadAngles: [0],
        fuseTicks: null,
        blastRadius: null,
      },
      shotgun: {
        cooldownTicks: 42,
        aimCueDistance: 1.45,
        spreadAngles: [-Math.PI / 12, -Math.PI / 24, 0, Math.PI / 24, Math.PI / 12],
        fuseTicks: null,
        blastRadius: null,
      },
      grenade: {
        cooldownTicks: 60,
        aimCueDistance: 3.2,
        spreadAngles: [0],
        fuseTicks: 90,
        blastRadius: 3,
      },
    },
    entities: {
      players: [],
      enemies: [],
      projectiles: [],
      pickups: [],
      arenaObjects: [],
    },
  }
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
      hostTick: 0,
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

  it('applies only newer valid guest input through the authoritative simulation queue', async () => {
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
    sendToHost(hostState, 'guest.input', {
      matchId,
      inputSeq: 1,
      clientTick: 3,
      playerId: 'online-1',
      move: { x: -1, y: 0 },
      aim: { x: -1, y: 0 },
      fire: false,
      switchWeapon: 'none',
    }, 20)

    expect(simulation.inspect().queuedCommands.map(command => command.inputSeq)).toEqual([1, 2])
    expect(hostSession.snapshot().lastReceivedInputSeq).toBe(2)

    hostSession.stepTicks(1)

    expect(simulation.inspect().state.entities.players['online-1']).toEqual(expect.objectContaining({
      lastInputSeq: 2,
      movementIntent: { x: 1, y: 0 },
      firing: true,
    }))
  })

  it('sends host snapshots at the canonical cadence without burning sequence numbers between publishes', async () => {
    const { hostSession, hostState } = await createPair()

    hostSession.startMatch()
    hostSession.stepTicks(6)

    expect(sentMessages(hostState, 'host.snapshot').map(message => message.body)).toEqual([
      expect.objectContaining({ snapshotSeq: 1, hostTick: 0 }),
      expect.objectContaining({ snapshotSeq: 2, hostTick: 3 }),
      expect.objectContaining({ snapshotSeq: 3, hostTick: 6 }),
    ])
  })

  it('exposes interpolation alpha from the current host snapshot interval', async () => {
    let now = 1_000
    const { hostSession, guestSession } = await createPair(sessionSimulationConfig(), () => now)

    hostSession.startMatch()
    expect(guestSession.snapshot().render.interpolationAlpha).toBe(1)

    now = 1_050
    hostSession.stepTicks(3)
    expect(guestSession.snapshot().render.interpolationAlpha).toBe(0)

    now = 1_075
    expect(guestSession.snapshot().render.interpolationAlpha).toBe(0.5)

    now = 1_100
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
    expect(hostHealth.outboundSnapshotsPerSecond).toBe(20)
    expect(hostHealth.lastSnapshotBytes).toBeGreaterThan(0)
    expect(hostHealth.outboundBytesPerSecond).toBeGreaterThan(hostHealth.lastSnapshotBytes)
    expect(hostHealth.inboundMessagesPerSecond).toBe(1)
    expect(hostHealth.lastMessageReceivedAtMs).toBe(1_025)
    expect(guestHealth.connectionState).toBe('open')
    expect(guestHealth.outboundMessagesPerSecond).toBe(1)
    expect(guestHealth.lastSnapshotBytes).toBeGreaterThan(0)
    expect(simulationHealth.peerCount).toBe(1)
    expect(simulationHealth.outboundSnapshotRate).toBe(20)
    expect(simulationHealth.lastOutboundSnapshotBytes).toBe(hostHealth.lastSnapshotBytes)
    expect(simulation.snapshot().health.issues).not.toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'snapshot-budget-full' }),
    ]))
  })

  it('drops older host snapshots, deduplicates host events, and exposes reconciliation state', async () => {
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

    const initialEventCount = guestSession.snapshot().render.events.length
    sendToGuest(guestState, 'host.snapshot', hostSnapshotBody(2, 3, { 'online-1': 1 }), 30)
    sendToGuest(guestState, 'host.snapshot', hostSnapshotBody(1, 0), 31)
    sendToGuest(guestControl, 'host.event', hostEventBody(2), 32)
    sendToGuest(guestControl, 'host.event', hostEventBody(2), 33)

    const guestStateSnapshot = guestSession.snapshot()

    expect(guestStateSnapshot.lastSnapshotSeq).toBe(2)
    expect(guestStateSnapshot.render.currentSnapshot).toEqual(expect.objectContaining({
      snapshotSeq: 2,
      hostTick: 3,
    }))
    expect(guestStateSnapshot.render.reconciliation).toEqual({
      lastAppliedInputSeq: 1,
      pendingInputs: [
        expect.objectContaining({ inputSeq: 2 }),
      ],
    })
    expect(guestStateSnapshot.render.events).toHaveLength(initialEventCount + 1)
    expect(guestStateSnapshot.lastEventSeq).toBe(2)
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

    const wrongPlayer = await createHostOnly()
    const input = createMultiplayerMessage('guest.input', roomId, guestSender, {
      matchId,
      inputSeq: 1,
      clientTick: 1,
      playerId: 'online-1',
      move: { x: 1, y: 0 },
      aim: { x: 1, y: 0 },
      fire: false,
      switchWeapon: 'none',
    }, messageId(41))

    wrongPlayer.state.deliver(JSON.stringify({
      ...input,
      sender: {
        ...input.sender,
        playerId: 'online-2',
      },
    }))

    expect(wrongPlayer.hostSession.snapshot()).toEqual(expect.objectContaining({
      status: 'closed',
      disconnectReason: 'invalid-message',
    }))

    const wrongRoom = await createHostOnly()

    sendToHost(wrongRoom.state, 'guest.input', {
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

    sendToHost(wrongChannel.control, 'guest.input', {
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
    expect(wrongChannel.simulation.inspect().queuedCommands).toEqual([])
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
