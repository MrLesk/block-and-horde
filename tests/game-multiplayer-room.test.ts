import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  applyOnlineGuestPresentationPrediction,
  simulationSnapshotFromHostSnapshot,
} from '../app/components/game/runtime/online-guest-prediction'
import { applyOnlineHostPresentationSmoothing } from '../app/components/game/runtime/online-host-presentation'
import {
  createBevyLightyearGameSimulation,
  createWasmBevyGameplay,
  isBevyLightyearGameSimulation,
} from '../app/game/bevy-core'
import {
  type MultiplayerRoomSnapshot,
  clearCurrentHostRoomId,
  createBrowserRoomEnvironment,
  createGuestRoomClient,
  createHostRoomClient,
  readCurrentHostRoomId,
  readBrowserSessionId,
  saveCurrentHostRoomId,
} from '../app/game/multiplayer/room'
import { decodeMultiplayerMessage } from '../app/game/multiplayer/protocol'
import { createSignalingWebSocketUrl, parseClientSignalingMessage } from '../app/game/multiplayer/signaling'
import {
  type ConnectionIntent,
  type PeerAttachment,
  type RoomMetadata,
  type RoomSocketRecord,
  RoomSignalingCoordinator,
} from '../server/cloudflare/signaling/room'
import {
  type SignalingEnvelope,
  createSignalingMessage,
} from '../server/cloudflare/signaling/protocol'
import { SIMULATION_FIXED_DELTA_MS, type GameSimulationConfig } from '../app/game/simulation'
import type { GameSimulation } from '../app/game/simulation-core'
import type { WasmBevyGameplay } from '../app/game/bevy-core'

type ListenerMap = Map<string, Set<EventListener>>

const roomId = 'room_1234567890abcdef'
const hostPeerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const guestPeerId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const hostBrowserSessionId = '11111111-1111-4111-8111-111111111111'
const guestBrowserSessionId = '22222222-2222-4222-8222-222222222222'
const otherBrowserSessionId = '33333333-3333-4333-8333-333333333333'
const matchId = '44444444-4444-4444-8444-444444444444'
const iceServers: RTCIceServer[] = []

class FakeStorage {
  private readonly values = new Map<string, string>()

  getItem(key: string): string | null {
    return this.values.get(key) ?? null
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value)
  }

  removeItem(key: string): void {
    this.values.delete(key)
  }
}

class FakeWebSocket {
  private readonly listeners: ListenerMap = new Map()
  serverSocket: FakeServerSocket
  closed = false

  constructor(
    readonly url: string,
    private readonly server: FakeSignalingServer,
  ) {
    this.serverSocket = server.accept(this, url)
    queueMicrotask(() => this.dispatch('open', new Event('open')))
  }

  send(data: string): void {
    void this.server.receive(this.serverSocket, data)
  }

  close(code?: number, reason?: string): void {
    if (this.closed) {
      return
    }

    this.closed = true
    this.server.close(this.serverSocket)
    this.dispatch('close', { code, reason } as CloseEvent)
  }

  addEventListener(type: string, listener: EventListener): void {
    const listeners = this.listeners.get(type) ?? new Set<EventListener>()

    listeners.add(listener)
    this.listeners.set(type, listeners)
  }

  removeEventListener(type: string, listener: EventListener): void {
    this.listeners.get(type)?.delete(listener)
  }

  deliver(data: string): void {
    this.dispatch('message', { data } as MessageEvent)
  }

  closeFromServer(code?: number, reason?: string): void {
    if (this.closed) {
      return
    }

    this.closed = true
    this.dispatch('close', { code, reason } as CloseEvent)
  }

  private dispatch(type: string, event: Event): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event)
    }
  }
}

class FakeServerSocket {
  constructor(
    readonly client: FakeWebSocket,
    public attachment: PeerAttachment,
  ) {}

  send(data: string): void {
    this.client.deliver(data)
  }

  close(code?: number, reason?: string): void {
    this.client.closeFromServer(code, reason)
  }
}

class FakeSignalingServer {
  metadata: RoomMetadata | null = null
  readonly sockets: FakeServerSocket[] = []
  private peerIdIndex = 0

  accept(client: FakeWebSocket, rawUrl: string): FakeServerSocket {
    const url = new URL(rawUrl)
    const intent = url.searchParams.get('intent') as ConnectionIntent | null
    const requestedRoomId = url.searchParams.get('roomId')

    if (intent !== 'create' && intent !== 'join') {
      throw new Error('Tests must open room sockets with an explicit intent.')
    }

    const socket = new FakeServerSocket(client, {
      roomId: requestedRoomId ?? roomId,
      peerId: this.nextPeerId(),
      accepted: false,
      intent,
      role: null,
      playerId: null,
      browserSessionId: null,
    })

    this.sockets.push(socket)
    return socket
  }

  async receive(socket: FakeServerSocket, data: string): Promise<void> {
    const coordinator = new RoomSignalingCoordinator(
      socket.attachment.roomId,
      this.metadata,
      this.records(),
    )
    const result = await coordinator.handleMessage(socket, data)
    this.metadata = result.metadata
  }

  close(socket: FakeServerSocket): void {
    const coordinator = new RoomSignalingCoordinator(
      socket.attachment.roomId,
      this.metadata,
      this.records(),
    )
    const result = coordinator.handleSocketClose(socket)
    this.metadata = result.metadata
  }

  private records(): RoomSocketRecord[] {
    return this.sockets.map(socket => ({
      socket,
      attachment: socket.attachment,
      persistAttachment: attachment => {
        socket.attachment = attachment
      },
    }))
  }

  private nextPeerId(): string {
    this.peerIdIndex += 1

    if (this.peerIdIndex === 1) {
      return hostPeerId
    }
    if (this.peerIdIndex === 2) {
      return guestPeerId
    }

    return `cccccccc-cccc-4ccc-8ccc-${String(this.peerIdIndex).padStart(12, '0')}`
  }
}

class FakeDataChannel {
  readyState: RTCDataChannelState = 'open'
  readonly sent: (string | Uint8Array)[] = []
  private peer: FakeDataChannel | null = null
  private readonly listeners: ListenerMap = new Map()

  constructor(readonly label: string) {}

  connect(peer: FakeDataChannel): void {
    this.peer = peer
  }

  send(data: string | Uint8Array): void {
    this.sent.push(data)
    const peer = this.peer

    if (peer) {
      queueMicrotask(() => peer.deliver(data))
    }
  }

  close(): void {
    if (this.readyState === 'closed') {
      return
    }

    this.readyState = 'closed'
    this.dispatch('close', new Event('close'))
  }

  addEventListener(type: string, listener: EventListener): void {
    const listeners = this.listeners.get(type) ?? new Set<EventListener>()

    listeners.add(listener)
    this.listeners.set(type, listeners)
  }

  removeEventListener(type: string, listener: EventListener): void {
    this.listeners.get(type)?.delete(listener)
  }

  private deliver(data: string | Uint8Array): void {
    this.dispatch('message', { data } as MessageEvent)
  }

  private dispatch(type: string, event: Event): void {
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

class FakePeerNetwork {
  readonly connections: FakePeerConnection[] = []

  register(connection: FakePeerConnection): void {
    this.connections.push(connection)

    if (this.connections.length % 2 === 0) {
      const guest = this.connections[this.connections.length - 2]
      const host = this.connections[this.connections.length - 1]
      guest?.pair(host)
      host?.pair(guest)
    }
  }
}

class FakePeerConnection {
  localDescription: RTCSessionDescriptionInit | null = null
  remoteDescription: RTCSessionDescriptionInit | null = null
  readonly candidates: (RTCIceCandidateInit | null)[] = []
  readonly dataChannels: FakeDataChannel[] = []
  private configuration: RTCConfiguration
  private peer: FakePeerConnection | null = null
  private readonly listeners: ListenerMap = new Map()

  constructor(private readonly network: FakePeerNetwork, configuration: RTCConfiguration = {}) {
    this.configuration = configuration
    network.register(this)
  }

  pair(peer: FakePeerConnection): void {
    this.peer = peer
  }

  createDataChannel(label: string): RTCDataChannel {
    const local = new FakeDataChannel(label)
    const remote = new FakeDataChannel(label)

    this.dataChannels.push(local)
    local.connect(remote)
    remote.connect(local)
    this.peer?.dispatch('datachannel', { channel: remote } as RTCDataChannelEvent)
    return local as unknown as RTCDataChannel
  }

  async createOffer(): Promise<RTCSessionDescriptionInit> {
    return { type: 'offer', sdp: 'host-offer' }
  }

  async createAnswer(): Promise<RTCSessionDescriptionInit> {
    return { type: 'answer', sdp: 'guest-answer' }
  }

  async setLocalDescription(description: RTCSessionDescriptionInit): Promise<void> {
    this.localDescription = description
  }

  async setRemoteDescription(description: RTCSessionDescriptionInit): Promise<void> {
    this.remoteDescription = description
  }

  async addIceCandidate(candidate: RTCIceCandidateInit | null): Promise<void> {
    this.candidates.push(candidate)
  }

  setConfiguration(configuration: RTCConfiguration): void {
    this.configuration = configuration
  }

  getConfiguration(): RTCConfiguration {
    return this.configuration
  }

  close(): void {}

  addEventListener(type: string, listener: EventListener): void {
    const listeners = this.listeners.get(type) ?? new Set<EventListener>()

    listeners.add(listener)
    this.listeners.set(type, listeners)
  }

  removeEventListener(type: string, listener: EventListener): void {
    this.listeners.get(type)?.delete(listener)
  }

  private dispatch(type: string, event: Event): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event)
    }
  }
}

function hostControlMessages(network: FakePeerNetwork) {
  const channel = network.connections
    .flatMap(connection => connection.dataChannels)
    .find(candidate => candidate.label === 'bh-control-v1')

  if (!channel) {
    throw new Error('Expected host control channel.')
  }

  return channel.sent.map((raw) => {
    if (typeof raw !== 'string') {
      throw new Error('Expected host control messages to be JSON strings.')
    }

    const decoded = decodeMultiplayerMessage(raw)

    if (!decoded.ok) {
      throw new Error(`Failed to decode host control message: ${decoded.reason}`)
    }

    return decoded.message
  })
}

function hostStateChannels(network: FakePeerNetwork): FakeDataChannel[] {
  return network.connections
    .flatMap(connection => connection.dataChannels)
    .filter(candidate => candidate.label === 'bh-state-v1')
}

function hostStateSnapshotMessages(network: FakePeerNetwork) {
  return hostStateChannels(network).flatMap(channel => channel.sent).flatMap((raw) => {
    if (typeof raw !== 'string') {
      return []
    }

    const decoded = decodeMultiplayerMessage(raw)

    if (!decoded.ok || decoded.message.type !== 'host.snapshot') {
      return []
    }

    return [decoded.message]
  })
}

function denseEnemyRegistrations(): NonNullable<GameSimulationConfig['enemies']> {
  return Array.from({ length: 24 }, (_, index) => {
    const column = index % 6
    const row = Math.floor(index / 6)

    return {
      id: `dense-zombie-${index + 1}`,
      kind: 'zombie',
      status: 'active',
      position: {
        x: -7.5 + column * 3,
        y: -8 + row * 2.6,
      },
    }
  })
}

function scaleBrowserSessionId(index: number): string {
  return `55555555-5555-4555-8555-${String(index + 1).padStart(12, '0')}`
}

function scaleControlKind(index: number): 'wasd' | 'arrows' {
  return index % 2 === 0 ? 'wasd' : 'arrows'
}

function scaleControlLabel(index: number): string {
  return scaleControlKind(index) === 'wasd' ? 'WASD + L Shift' : 'Arrows + R Shift'
}

function scaleInputVector(index: number): { x: number, y: number } {
  const angle = index * Math.PI * 2 / 100

  return {
    x: Math.round(Math.cos(angle) * 1000) / 1000,
    y: Math.round(Math.sin(angle) * 1000) / 1000,
  }
}

function average(values: readonly number[]): number {
  return values.length === 0
    ? 0
    : values.reduce((total, value) => total + value, 0) / values.length
}

function environment(
  server: FakeSignalingServer,
  network: FakePeerNetwork,
  browserSessionId: string,
  onChange: (snapshot: MultiplayerRoomSnapshot) => void,
  options: {
    currentHostRoomId?: string | null
    saveCurrentHostRoomId?: (roomId: string) => void
    clearCurrentHostRoomId?: () => void
    createSimulation?: (config: GameSimulationConfig) => Promise<GameSimulation>
    createBevyLightyearGameplay?: () => Promise<WasmBevyGameplay>
  } = {},
) {
  const sockets: FakeWebSocket[] = []
  const WebSocketCtor = class extends FakeWebSocket {
    constructor(url: string) {
      super(url, server)
      sockets.push(this)
    }
  }
  const PeerConnectionCtor = class extends FakePeerConnection {
    constructor(configuration?: RTCConfiguration) {
      super(network, configuration)
    }
  }

  return {
    environment: {
      href: 'http://localhost/lobby/host',
      browserSessionId,
      currentHostRoomId: options.currentHostRoomId ?? null,
      crypto: { randomUUID: () => matchId },
      WebSocket: WebSocketCtor as unknown as new (url: string) => WebSocket,
      RTCPeerConnection: PeerConnectionCtor as unknown as new (configuration?: RTCConfiguration) => RTCPeerConnection,
      saveCurrentHostRoomId: options.saveCurrentHostRoomId,
      clearCurrentHostRoomId: options.clearCurrentHostRoomId,
      createSimulation: options.createSimulation ?? createBevyLightyearGameSimulation,
      createBevyLightyearGameplay: options.createBevyLightyearGameplay ?? (() => createWasmBevyGameplay({ lightyear: true })),
      onChange,
    },
    sockets,
  }
}

async function waitFor(assertion: () => void): Promise<void> {
  let lastError: unknown

  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      assertion()
      return
    } catch (error) {
      lastError = error
      await new Promise(resolve => setTimeout(resolve, 0))
    }
  }

  throw lastError
}

async function flushFakeDataChannelDelivery(): Promise<void> {
  await new Promise<void>(resolve => queueMicrotask(resolve))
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

describe('multiplayer room orchestration', () => {
  let restoreWorker: (() => void) | null = null

  beforeEach(() => {
    restoreWorker = installFakeWorker()
  })

  afterEach(() => {
    restoreWorker?.()
    restoreWorker = null
  })

  it('opens room sockets with explicit canonical connection intent', () => {
    expect(createSignalingWebSocketUrl('http://localhost/lobby/host', 'create', null))
      .toBe('ws://localhost/api/signaling?intent=create')
    expect(createSignalingWebSocketUrl('http://localhost/lobby/host', 'create', roomId))
      .toBe(`ws://localhost/api/signaling?intent=create&roomId=${roomId}`)
    expect(createSignalingWebSocketUrl('https://play.example/invite/room_1234567890abcdef', 'join', roomId))
      .toBe(`wss://play.example/api/signaling?intent=join&roomId=${roomId}`)
    expect(() => createSignalingWebSocketUrl('http://localhost/lobby/host', 'join', null))
      .toThrow('Room joins require a room id.')
  })

  it('stores browser session and current hosted room ids per browser storage partition', () => {
    const storage = new FakeStorage()
    const first = readBrowserSessionId(storage, { randomUUID: () => hostBrowserSessionId })
    const second = readBrowserSessionId(storage, { randomUUID: () => guestBrowserSessionId })

    expect(first).toBe(hostBrowserSessionId)
    expect(second).toBe(hostBrowserSessionId)
    expect(readCurrentHostRoomId(storage)).toBeNull()

    saveCurrentHostRoomId(storage, roomId)
    expect(readCurrentHostRoomId(storage)).toBe(roomId)

    clearCurrentHostRoomId(storage)
    expect(readCurrentHostRoomId(storage)).toBeNull()
  })

  it('creates Bevy Lightyear gameplay factories for browser room environments', async () => {
    const restoreWorker = installFakeWorker()
    const storage = new FakeStorage()
    const server = new FakeSignalingServer()
    const network = new FakePeerNetwork()
    const WebSocketCtor = class extends FakeWebSocket {
      constructor(url: string) {
        super(url, server)
      }
    }
    const PeerConnectionCtor = class extends FakePeerConnection {
      constructor(configuration?: RTCConfiguration) {
        super(network, configuration)
      }
    }

    try {
      const roomEnvironment = createBrowserRoomEnvironment({
        location: { href: 'http://localhost/lobby/host' },
        localStorage: storage,
        crypto: { randomUUID: () => hostBrowserSessionId },
        WebSocket: WebSocketCtor as unknown as new (url: string) => WebSocket,
        RTCPeerConnection: PeerConnectionCtor as unknown as new (configuration?: RTCConfiguration) => RTCPeerConnection,
      }, () => {})

      const simulation = await roomEnvironment.createSimulation({ matchId })
      const gameplay = await roomEnvironment.createBevyLightyearGameplay()

      expect(simulation).toBeDefined()
      expect(gameplay).toBeDefined()
      expect(isBevyLightyearGameSimulation(simulation!)).toBe(true)
      expect(gameplay?.snapshot().tick).toBe(0)

      simulation?.dispose()
      gameplay?.dispose()
    } finally {
      restoreWorker()
    }
  })

  it('connects host and guest through room signaling and match start', async () => {
    const server = new FakeSignalingServer()
    const network = new FakePeerNetwork()
    const hostSnapshots: MultiplayerRoomSnapshot[] = []
    const guestSnapshots: MultiplayerRoomSnapshot[] = []
    const startEvents: string[] = []
    const hostEnvironment = environment(server, network, hostBrowserSessionId, (snapshot) => {
      hostSnapshots.push(snapshot)
      if (snapshot.status === 'started') {
        startEvents.push('host')
      }
    })
    const guestEnvironment = environment(server, network, guestBrowserSessionId, (snapshot) => {
      guestSnapshots.push(snapshot)
      if (snapshot.status === 'started') {
        startEvents.push('guest')
      }
    })
    const host = createHostRoomClient(hostEnvironment.environment)

    host.connect()
    await waitFor(() => expect(host.snapshot()).toEqual(expect.objectContaining({
      status: 'waiting',
      roomId,
      inviteUrl: `http://localhost/invite/${roomId}`,
      canStart: false,
    })))

    const guest = createGuestRoomClient(roomId, guestEnvironment.environment)
    guest.connect()

    await waitFor(() => {
      expect(host.snapshot()).toEqual(expect.objectContaining({
        status: 'waiting',
        canStart: false,
        fighters: [],
        message: '1 guest is choosing controls.',
      }))
      expect(guest.snapshot()).toEqual(expect.objectContaining({
        status: 'connected',
        message: 'Choose an input to join as a fighter.',
        fighters: [],
      }))
    })

    await host.startMatch()
    expect(host.snapshot().status).toBe('waiting')

    guest.setLobbyControl('wasd', 'WASD + L Shift')

    await waitFor(() => {
      expect(host.snapshot()).toEqual(expect.objectContaining({
        status: 'connected',
        canStart: true,
      }))
      expect(guest.snapshot()).toEqual(expect.objectContaining({
        status: 'connected',
      }))
      expect(host.snapshot().fighters).toHaveLength(1)
      expect(host.snapshot().fighters[0]).toEqual(expect.objectContaining({
        playerId: 'online-1',
        title: 'Player 1',
        badge: 'Online',
        controlKind: null,
      }))
      expect(guest.snapshot().fighters[0]).toEqual(expect.objectContaining({
        playerId: 'online-1',
        title: 'Player 1',
        badge: 'You',
        detail: 'WASD + L Shift',
        controlKind: 'wasd',
      }))
    })

    await host.startMatch()

    await waitFor(() => {
      expect(host.snapshot()).toEqual(expect.objectContaining({
        status: 'started',
      }))
      expect(guest.snapshot()).toEqual(expect.objectContaining({
        status: 'started',
      }))
    })

    expect(hostSnapshots.map(snapshot => snapshot.message)).toContain('1 fighter is in.')
    expect(guestSnapshots.map(snapshot => snapshot.message)).toContain('The game is running.')
    expect(startEvents[0]).toBe('host')
    expect(server.metadata).toEqual(expect.objectContaining({
      phase: 'locked',
      hostPeerId,
      guests: [
        { peerId: guestPeerId, browserSessionId: guestBrowserSessionId, playerId: 'online-1' },
      ],
    }))
    expect(hostControlMessages(network).find(message => message.type === 'match.start')?.body)
      .toEqual(expect.objectContaining({
        activePlayerIds: ['online-1'],
      }))
    expect(network.connections.map(connection => connection.getConfiguration().iceServers)).toEqual([
      iceServers,
      iceServers,
    ])
  })

  it('keeps fighter positions stable until a player leaves', async () => {
    const server = new FakeSignalingServer()
    const network = new FakePeerNetwork()
    const hostEnvironment = environment(server, network, hostBrowserSessionId, () => {})
    const guestEnvironment = environment(server, network, guestBrowserSessionId, () => {})
    const host = createHostRoomClient(hostEnvironment.environment)

    host.connect()
    await waitFor(() => expect(host.snapshot().status).toBe('waiting'))

    const guest = createGuestRoomClient(roomId, guestEnvironment.environment)
    guest.connect()
    guest.setLobbyControl('wasd', 'WASD + L Shift')

    await waitFor(() => {
      expect(host.snapshot().fighters.map(fighter => [fighter.playerId, fighter.title, fighter.rosterIndex])).toEqual([
        ['online-1', 'Player 1', 0],
      ])
    })

    host.setLocalPlayers([
      { playerId: 'player1', deviceLabel: 'WASD + L Shift', controlKind: 'wasd' },
    ])

    await waitFor(() => {
      expect(host.snapshot().fighters.map(fighter => [fighter.playerId, fighter.title, fighter.rosterIndex, fighter.badge])).toEqual([
        ['online-1', 'Player 1', 0, 'Online'],
        ['player1', 'Player 2', 1, 'Local'],
      ])
      expect(guest.snapshot().fighters.map(fighter => [fighter.playerId, fighter.title, fighter.rosterIndex, fighter.badge])).toEqual([
        ['online-1', 'Player 1', 0, 'You'],
        ['player1', 'Player 2', 1, 'Host'],
      ])
    })

    host.setLocalPlayers([])

    await waitFor(() => {
      expect(host.snapshot().fighters.map(fighter => [fighter.playerId, fighter.title, fighter.rosterIndex])).toEqual([
        ['online-1', 'Player 1', 0],
      ])
      expect(guest.snapshot().fighters.map(fighter => [fighter.playerId, fighter.title, fighter.rosterIndex])).toEqual([
        ['online-1', 'Player 1', 0],
      ])
    })

    host.setLocalPlayers([
      { playerId: 'player2', deviceLabel: 'Arrows + R Shift', controlKind: 'arrows' },
    ])

    await waitFor(() => {
      expect(host.snapshot().fighters.map(fighter => [fighter.playerId, fighter.title, fighter.rosterIndex])).toEqual([
        ['online-1', 'Player 1', 0],
        ['player2', 'Player 2', 1],
      ])
    })

    await host.startMatch()

    await waitFor(() => expect(guest.snapshot().status).toBe('started'))
    expect(hostControlMessages(network).find(message => message.type === 'match.start')?.body)
      .toEqual(expect.objectContaining({
        activePlayerIds: ['online-1', 'player2'],
      }))
  })

  it('shifts later fighters forward after a fighter leaves', async () => {
    const server = new FakeSignalingServer()
    const network = new FakePeerNetwork()
    const hostEnvironment = environment(server, network, hostBrowserSessionId, () => {})
    const guestEnvironment = environment(server, network, guestBrowserSessionId, () => {})
    const host = createHostRoomClient(hostEnvironment.environment)

    host.connect()
    await waitFor(() => expect(host.snapshot().status).toBe('waiting'))

    const guest = createGuestRoomClient(roomId, guestEnvironment.environment)
    guest.connect()
    guest.setLobbyControl('wasd', 'WASD + L Shift')

    await waitFor(() => expect(host.snapshot().fighters.map(fighter => fighter.playerId)).toEqual(['online-1']))

    host.setLocalPlayers([
      { playerId: 'player1', deviceLabel: 'WASD + L Shift', controlKind: 'wasd' },
      { playerId: 'player2', deviceLabel: 'Arrows + R Shift', controlKind: 'arrows' },
    ])

    await waitFor(() => {
      expect(host.snapshot().fighters.map(fighter => [fighter.playerId, fighter.title, fighter.rosterIndex])).toEqual([
        ['online-1', 'Player 1', 0],
        ['player1', 'Player 2', 1],
        ['player2', 'Player 3', 2],
      ])
    })

    guest.leave('left')

    await waitFor(() => {
      expect(host.snapshot().fighters.map(fighter => [fighter.playerId, fighter.title, fighter.rosterIndex])).toEqual([
        ['player1', 'Player 1', 0],
        ['player2', 'Player 2', 1],
      ])
    })
  })

  it('keeps a guest input selected before the peer reaches lobby state', async () => {
    const server = new FakeSignalingServer()
    const network = new FakePeerNetwork()
    const hostEnvironment = environment(server, network, hostBrowserSessionId, () => {})
    const guestEnvironment = environment(server, network, guestBrowserSessionId, () => {})
    const host = createHostRoomClient(hostEnvironment.environment)

    host.connect()
    await waitFor(() => expect(host.snapshot().status).toBe('waiting'))

    const guest = createGuestRoomClient(roomId, guestEnvironment.environment)

    guest.connect()
    guest.setLobbyControl('mouse', 'Mouse + Space')

    await waitFor(() => {
      expect(host.snapshot().fighters.map(player => [player.playerId, player.title, player.badge])).toEqual([
        ['online-1', 'Player 1', 'Online'],
      ])
      expect(guest.snapshot().fighters.map(player => [player.playerId, player.title, player.badge, player.controlKind])).toEqual([
        ['online-1', 'Player 1', 'You', 'mouse'],
      ])
    })
  })

  it('reopens the current hosted room for the original host browser session', async () => {
    const server = new FakeSignalingServer()
    const network = new FakePeerNetwork()
    const hostSnapshots: MultiplayerRoomSnapshot[] = []
    let savedHostRoomId: string | null = null
    const hostEnvironment = environment(server, network, hostBrowserSessionId, snapshot => hostSnapshots.push(snapshot), {
      saveCurrentHostRoomId: roomId => {
        savedHostRoomId = roomId
      },
    })
    const host = createHostRoomClient(hostEnvironment.environment)

    host.connect()
    await waitFor(() => expect(host.snapshot()).toEqual(expect.objectContaining({
      status: 'waiting',
      roomId,
    })))
    expect(savedHostRoomId).toBe(roomId)

    host.leave('closed-page')
    await waitFor(() => expect(server.metadata).toMatchObject({
      phase: 'closing',
      hostBrowserSessionId,
    }))

    const resumedSnapshots: MultiplayerRoomSnapshot[] = []
    const resumedEnvironment = environment(server, network, hostBrowserSessionId, snapshot => resumedSnapshots.push(snapshot), {
      currentHostRoomId: savedHostRoomId,
      saveCurrentHostRoomId: roomId => {
        savedHostRoomId = roomId
      },
    })
    const resumedHost = createHostRoomClient(resumedEnvironment.environment)

    resumedHost.connect()
    await waitFor(() => expect(resumedHost.snapshot()).toEqual(expect.objectContaining({
      status: 'waiting',
      roomId,
    })))
    expect(resumedEnvironment.sockets[0]?.url).toBe(`ws://localhost/api/signaling?intent=create&roomId=${roomId}`)
  })

  it('does not promote an invited client when the host refreshes or closes the page', async () => {
    const server = new FakeSignalingServer()
    const network = new FakePeerNetwork()
    const hostSnapshots: MultiplayerRoomSnapshot[] = []
    const guestSnapshots: MultiplayerRoomSnapshot[] = []
    const hostEnvironment = environment(server, network, hostBrowserSessionId, snapshot => hostSnapshots.push(snapshot))
    const guestEnvironment = environment(server, network, guestBrowserSessionId, snapshot => guestSnapshots.push(snapshot))
    const host = createHostRoomClient(hostEnvironment.environment)

    host.connect()
    await waitFor(() => expect(host.snapshot().status).toBe('waiting'))

    const guest = createGuestRoomClient(roomId, guestEnvironment.environment)
    guest.connect()
    await waitFor(() => expect(guest.snapshot().status).toBe('connected'))

    host.leave('closed-page')
    await waitFor(() => expect(server.metadata).toEqual(expect.objectContaining({
      phase: 'closing',
      hostBrowserSessionId,
    })))
    expect(guestSnapshots.every(snapshot => snapshot.actor === 'guest')).toBe(true)
  })

  it('promotes the first invited client when the lobby host intentionally leaves', async () => {
    const server = new FakeSignalingServer()
    const network = new FakePeerNetwork()
    const hostSnapshots: MultiplayerRoomSnapshot[] = []
    const guestSnapshots: MultiplayerRoomSnapshot[] = []
    let promotedHostRoomId: string | null = null
    const hostEnvironment = environment(server, network, hostBrowserSessionId, snapshot => hostSnapshots.push(snapshot))
    const guestEnvironment = environment(server, network, guestBrowserSessionId, snapshot => guestSnapshots.push(snapshot), {
      saveCurrentHostRoomId: roomId => {
        promotedHostRoomId = roomId
      },
    })
    const host = createHostRoomClient(hostEnvironment.environment)

    host.connect()
    await waitFor(() => expect(host.snapshot().status).toBe('waiting'))

    const guest = createGuestRoomClient(roomId, guestEnvironment.environment)
    guest.connect()
    await waitFor(() => expect(guest.snapshot().status).toBe('connected'))

    host.leave('left')
    await waitFor(() => {
      expect(promotedHostRoomId).toBe(roomId)
      expect(guest.snapshot()).toEqual(expect.objectContaining({
        actor: 'host',
        status: 'waiting',
        roomId,
      }))
    })
    expect(server.metadata).toMatchObject({
      phase: 'closing',
      hostPeerId: guestPeerId,
      hostBrowserSessionId: guestBrowserSessionId,
      guests: [],
    })
  })

  it('keeps empty rooms in the lobby', async () => {
    const server = new FakeSignalingServer()
    const network = new FakePeerNetwork()
    const hostEnvironment = environment(server, network, hostBrowserSessionId, () => {})
    const host = createHostRoomClient(hostEnvironment.environment)

    host.connect()
    await waitFor(() => expect(host.snapshot()).toEqual(expect.objectContaining({
      status: 'waiting',
      canStart: false,
      fighters: [],
    })))

    await host.startMatch()

    expect(host.snapshot()).toEqual(expect.objectContaining({
      status: 'waiting',
      canStart: false,
      fighters: [],
    }))
    expect(server.metadata).toEqual(expect.objectContaining({
      phase: 'lobby',
      guests: [],
    }))
  })

  it('starts rooms with local-only players', async () => {
    const server = new FakeSignalingServer()
    const network = new FakePeerNetwork()
    const hostEnvironment = environment(server, network, hostBrowserSessionId, () => {})
    const host = createHostRoomClient(hostEnvironment.environment)

    host.connect()
    await waitFor(() => expect(host.snapshot().status).toBe('waiting'))

    host.setLocalPlayers([
      { playerId: 'player1', deviceLabel: 'WASD + L Shift', controlKind: 'wasd' },
    ])

    await waitFor(() => expect(host.snapshot().fighters.map(player => player.playerId)).toEqual(['player1']))
    await host.startMatch()

    await waitFor(() => expect(host.snapshot()).toEqual(expect.objectContaining({
      status: 'started',
    })))
    expect(host.snapshot().fighters.map(player => player.playerId)).toEqual(['player1'])
  })

  it('returns host and guests to the lobby when the host restarts from a running match', async () => {
    const server = new FakeSignalingServer()
    const network = new FakePeerNetwork()
    const hostEnvironment = environment(server, network, hostBrowserSessionId, () => {})
    const guestEnvironment = environment(server, network, guestBrowserSessionId, () => {})
    const host = createHostRoomClient(hostEnvironment.environment)

    host.connect()
    await waitFor(() => expect(host.snapshot().status).toBe('waiting'))

    const guest = createGuestRoomClient(roomId, guestEnvironment.environment)
    guest.connect()
    guest.setLobbyControl('wasd', 'WASD + L Shift')

    await waitFor(() => expect(host.snapshot().canStart).toBe(true))
    await host.startMatch()
    await waitFor(() => expect(guest.snapshot().status).toBe('started'))
    host.stepMatch(SIMULATION_FIXED_DELTA_MS)

    expect(host.matchSnapshot()?.lifecycle).toBe('running')
    await waitFor(() => expect(guest.peerSnapshot()?.render.currentSnapshot).not.toBeNull())

    host.restartMatch()

    await waitFor(() => {
      expect(host.snapshot()).toEqual(expect.objectContaining({
        status: 'connected',
        canStart: true,
      }))
      expect(guest.snapshot()).toEqual(expect.objectContaining({
        status: 'connected',
        message: 'You are in. Waiting for the host.',
      }))
    })
    expect(server.metadata).toEqual(expect.objectContaining({
      phase: 'lobby',
    }))
    expect(host.matchSnapshot()?.lifecycle).toBe('lobby')
    expect(guest.peerSnapshot()?.status).toBe('lobby')
    expect(guest.peerSnapshot()?.render.currentSnapshot).toBeNull()
    expect(hostControlMessages(network).some(message => message.type === 'lobby.state')).toBe(true)
  })

  it('can run the room match loop against the Bevy Lightyear simulation adapter', async () => {
    const server = new FakeSignalingServer()
    const network = new FakePeerNetwork()
    const hostEnvironment = environment(server, network, hostBrowserSessionId, () => {})
    const guestEnvironment = environment(server, network, guestBrowserSessionId, () => {})
    const host = createHostRoomClient(hostEnvironment.environment)

    host.connect()
    await waitFor(() => expect(host.snapshot().status).toBe('waiting'))

    const guest = createGuestRoomClient(roomId, guestEnvironment.environment)
    guest.connect()
    guest.setLobbyControl('wasd', 'WASD + L Shift')

    await waitFor(() => expect(host.snapshot().canStart).toBe(true))
    await host.startMatch()
    await waitFor(() => expect(guest.snapshot().status).toBe('started'))

    const startSnapshot = host.matchSnapshot()
    const startPlayer = startSnapshot?.players.find(player => player.id === 'online-1')

    expect(startPlayer).toBeDefined()
    expect(startSnapshot?.arenaObjects).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'wall-north-west', kind: 'wall' }),
      expect.objectContaining({ id: 'spawn-center', kind: 'spawn' }),
      expect.objectContaining({ id: 'crate-mid-east', kind: 'crate' }),
    ]))
    expect(guest.sendInput({
      clientTick: 1,
      move: { x: 1, y: 0 },
      aim: { x: 1, y: 0 },
      fire: true,
      switchWeapon: 'none',
    })).toBe(1)

    await flushFakeDataChannelDelivery()

    const frame = host.stepMatch(1000 / 20)
    const movedPlayer = frame?.snapshot.players.find(player => player.id === 'online-1')

    expect(frame?.snapshot.tick).toBe(3)
    expect(frame?.snapshot.inputSeqByPlayer['online-1']).toBe(1)
    expect(movedPlayer?.position.x).toBeGreaterThan(startPlayer!.position.x)
    expect(frame?.snapshot.projectiles).toHaveLength(1)
    expect(frame?.snapshot.match.waveState).toEqual(expect.objectContaining({
      wave: 1,
      phase: 'spawning',
      spawned: 1,
      activeEnemyCap: 8,
    }))
    expect(frame?.snapshot.enemies).toEqual([
      expect.objectContaining({
        id: 'wave-1-zombie-1',
        kind: 'zombie',
        status: 'spawning',
        waveNumber: 1,
      }),
    ])

    await waitFor(() => expect(guest.peerSnapshot()?.render.currentSnapshot).toEqual(expect.objectContaining({
      hostTick: 3,
    })))

    const guestAuthoritativeSnapshot = guest.peerSnapshot()?.render.currentSnapshot

    expect(hostStateSnapshotMessages(network)).toEqual([])
    expect(guestAuthoritativeSnapshot?.lastAppliedInputSeq['online-1']).toBe(1)
    expect(guestAuthoritativeSnapshot?.entities.projectiles).toHaveLength(1)
    expect(guestAuthoritativeSnapshot?.entities.enemies).toHaveLength(1)

    const firstProjectileX = guestAuthoritativeSnapshot?.entities.projectiles[0]?.position.x

    host.stepMatch(1000 / 20)

    await waitFor(() => {
      const nextProjectileX = guest.peerSnapshot()?.render.currentSnapshot?.entities.projectiles[0]?.position.x

      expect(nextProjectileX).toBeGreaterThan(firstProjectileX ?? -Infinity)
    })

    host.restartMatch()
    await waitFor(() => expect(guest.snapshot()).toEqual(expect.objectContaining({
      status: 'connected',
      message: 'You are in. Waiting for the host.',
    })))
    expect(host.matchSnapshot()).toEqual(expect.objectContaining({
      lifecycle: 'lobby',
      tick: 0,
    }))
    expect(host.matchSnapshot()?.players.map(player => player.id)).toEqual(['online-1'])
    expect(host.matchSnapshot()?.arenaObjects).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'wall-north-west', kind: 'wall' }),
      expect.objectContaining({ id: 'spawn-center', kind: 'spawn' }),
    ]))

    guest.leave('left')

    await waitFor(() => {
      expect(host.snapshot().fighters).toEqual([])
      expect(host.matchSnapshot()?.players).toEqual([])
    })
  })

  it('attaches Bevy Lightyear gameplay transport to the room peer lifecycle', async () => {
    const restoreWorker = installFakeWorker()
    const server = new FakeSignalingServer()
    const network = new FakePeerNetwork()
    const hostEnvironment = environment(server, network, hostBrowserSessionId, () => {}, {
      createSimulation: createBevyLightyearGameSimulation,
    })
    const guestEnvironment = environment(server, network, guestBrowserSessionId, () => {}, {
      createBevyLightyearGameplay: () => createWasmBevyGameplay({ lightyear: true }),
    })
    const host = createHostRoomClient(hostEnvironment.environment)
    const guest = createGuestRoomClient(roomId, guestEnvironment.environment)

    try {
      host.connect()
      await waitFor(() => expect(host.snapshot().status).toBe('waiting'))

      guest.connect()
      guest.setLobbyControl('wasd', 'WASD + L Shift')

      await waitFor(() => expect(host.snapshot().canStart).toBe(true))
      await host.startMatch()
      await waitFor(() => expect(guest.snapshot().status).toBe('started'))

      const startPlayer = host.matchSnapshot()?.players.find(player => player.id === 'online-1')

      expect(startPlayer).toBeDefined()
      expect(guest.sendInput({
        clientTick: 1,
        move: { x: 1, y: 0 },
        aim: { x: 1, y: 0 },
        fire: true,
        switchWeapon: 'none',
      })).toBe(1)

      await new Promise(resolve => setTimeout(resolve, 0))

      const frame = host.stepMatch(1000 / 60)
      const movedPlayer = frame?.snapshot.players.find(player => player.id === 'online-1')
      const hostHealth = host.matchSnapshot()?.health.metrics

      expect(frame?.snapshot.inputSeqByPlayer['online-1']).toBe(1)
      expect(movedPlayer?.position.x).toBeGreaterThan(startPlayer!.position.x)
      expect(movedPlayer?.firing).toBe(true)
      expect(hostHealth).toEqual(expect.objectContaining({
        peerCount: 1,
        renderFrameRate: expect.any(Number),
      }))
      expect(hostHealth?.renderFrameRate).toBeGreaterThan(0)
      expect(hostHealth?.outboundSnapshotRate).toBeGreaterThan(0)
      expect(hostHealth?.lastOutboundSnapshotBytes).toBeGreaterThan(0)

      await waitFor(() => {
        const peer = guest.peerSnapshot()
        const renderedPlayer = peer?.render.currentSnapshot?.entities.players.find(player => player.id === 'online-1')

        expect(peer?.bevyLightyear).toEqual(expect.objectContaining({
          receivedSnapshotCount: expect.any(Number),
          lastSnapshotTick: frame?.snapshot.tick,
        }))
        expect(peer?.render.currentSnapshot?.hostTick).toBe(frame?.snapshot.tick)
        expect(peer?.render.currentSnapshot?.lastAppliedInputSeq['online-1']).toBe(1)
        expect(peer?.render.reconciliation.pendingInputs).toEqual([])
        expect(renderedPlayer?.position.x).toBeGreaterThan(startPlayer!.position.x)
      })

      expect(guest.peerSnapshot()?.bevyLightyear.receivedSnapshotCount).toBeGreaterThan(0)
      expect(network.connections
        .flatMap(connection => connection.dataChannels)
        .filter(channel => channel.label === 'bh-state-v1')
        .some(channel => channel.sent.some(packet => packet instanceof Uint8Array)))
        .toBe(true)
      expect(hostStateSnapshotMessages(network)).toEqual([])
    } finally {
      guest.leave('left')
      host.leave('room-closed')
      restoreWorker()
    }
  })

  it('shows guest-fired projectile prediction before Bevy Lightyear host acknowledgement', async () => {
    const restoreWorker = installFakeWorker()
    const server = new FakeSignalingServer()
    const network = new FakePeerNetwork()
    const hostEnvironment = environment(server, network, hostBrowserSessionId, () => {}, {
      createSimulation: createBevyLightyearGameSimulation,
    })
    const guestEnvironment = environment(server, network, guestBrowserSessionId, () => {}, {
      createBevyLightyearGameplay: () => createWasmBevyGameplay({ lightyear: true }),
    })
    const host = createHostRoomClient(hostEnvironment.environment)
    const guest = createGuestRoomClient(roomId, guestEnvironment.environment)

    try {
      host.connect()
      await waitFor(() => expect(host.snapshot().status).toBe('waiting'))

      guest.connect()
      guest.setLobbyControl('wasd', 'WASD + L Shift')

      await waitFor(() => expect(host.snapshot().canStart).toBe(true))
      await host.startMatch()
      await waitFor(() => expect(guest.snapshot().status).toBe('started'))

      const initialFrame = host.stepMatch(1000 / 60)

      await waitFor(() => {
        expect(guest.peerSnapshot()?.render.currentSnapshot?.hostTick).toBe(initialFrame?.snapshot.tick)
      })

      expect(guest.sendInput({
        clientTick: 1,
        move: { x: 0, y: 0 },
        aim: { x: 1, y: 0 },
        fire: true,
        switchWeapon: 'none',
      })).toBe(1)

      const immediatePeer = guest.peerSnapshot()
      const immediateHostSnapshot = immediatePeer?.render.currentSnapshot

      expect(immediateHostSnapshot).toBeDefined()

      const immediatePresentation = applyOnlineGuestPresentationPrediction(
        simulationSnapshotFromHostSnapshot(immediateHostSnapshot!),
        immediatePeer!.playerId,
        immediatePeer!.render.reconciliation.pendingInputs,
        0,
      )

      expect(immediatePresentation.projectiles).toEqual([
        expect.objectContaining({
          id: 'prediction:online-1:1:pistol:1',
          kind: 'pistol-round',
          ownerPlayerId: 'online-1',
        }),
      ])

      await new Promise(resolve => setTimeout(resolve, 0))

      const acknowledgedFrame = host.stepMatch(1000 / 60)

      await waitFor(() => {
        const peer = guest.peerSnapshot()

        expect(peer?.render.currentSnapshot?.hostTick).toBe(acknowledgedFrame?.snapshot.tick)
        expect(peer?.render.currentSnapshot?.lastAppliedInputSeq['online-1']).toBe(1)
        expect(peer?.render.reconciliation.pendingInputs).toEqual([])
      })

      const acknowledgedPeer = guest.peerSnapshot()
      const acknowledgedHostSnapshot = acknowledgedPeer?.render.currentSnapshot

      expect(acknowledgedHostSnapshot).toBeDefined()

      const reconciledPresentation = applyOnlineGuestPresentationPrediction(
        simulationSnapshotFromHostSnapshot(acknowledgedHostSnapshot!),
        acknowledgedPeer!.playerId,
        acknowledgedPeer!.render.reconciliation.pendingInputs,
        0,
      )

      expect(reconciledPresentation.projectiles.some(projectile =>
        projectile.id.startsWith('prediction:'),
      )).toBe(false)
      expect(reconciledPresentation.projectiles).toEqual(expect.arrayContaining([
        expect.objectContaining({
          kind: 'pistol-round',
          ownerPlayerId: 'online-1',
        }),
      ]))
      expect(hostStateChannels(network).some(channel =>
        channel.sent.some(packet => packet instanceof Uint8Array),
      )).toBe(true)
      expect(hostStateSnapshotMessages(network)).toEqual([])
    } finally {
      guest.leave('left')
      host.leave('room-closed')
      restoreWorker()
    }
  })

  it('smooths online host Bevy presentation across sub-frame zero-tick steps', async () => {
    const restoreWorker = installFakeWorker()
    const server = new FakeSignalingServer()
    const network = new FakePeerNetwork()
    const hostEnvironment = environment(server, network, hostBrowserSessionId, () => {}, {
      createSimulation: createBevyLightyearGameSimulation,
    })
    const guestEnvironment = environment(server, network, guestBrowserSessionId, () => {}, {
      createBevyLightyearGameplay: () => createWasmBevyGameplay({ lightyear: true }),
    })
    const host = createHostRoomClient(hostEnvironment.environment)
    const guest = createGuestRoomClient(roomId, guestEnvironment.environment)

    try {
      host.connect()
      await waitFor(() => expect(host.snapshot().status).toBe('waiting'))

      guest.connect()
      guest.setLobbyControl('wasd', 'WASD + L Shift')

      await waitFor(() => expect(host.snapshot().canStart).toBe(true))
      await host.startMatch()
      await waitFor(() => expect(guest.snapshot().status).toBe('started'))

      expect(guest.sendInput({
        clientTick: 1,
        move: { x: 1, y: 0 },
        aim: { x: 1, y: 0 },
        fire: false,
        switchWeapon: 'none',
      })).toBe(1)

      await new Promise(resolve => setTimeout(resolve, 0))

      const tickFrame = host.stepMatch(SIMULATION_FIXED_DELTA_MS)
      const tickPlayer = tickFrame?.snapshot.players.find(player => player.id === 'online-1')

      expect(tickFrame?.ticksAdvanced).toBe(1)
      expect(tickPlayer?.velocity.x).toBeGreaterThan(0)

      const authoritativeBeforeSubFrame = host.matchSnapshot()
      const subFrame = host.stepMatch(SIMULATION_FIXED_DELTA_MS / 2)
      const authoritativeAfterSubFrame = host.matchSnapshot()

      expect(subFrame?.ticksAdvanced).toBe(0)
      expect(subFrame?.accumulatorMs).toBeCloseTo(SIMULATION_FIXED_DELTA_MS / 2)
      expect(authoritativeAfterSubFrame).toEqual(expect.objectContaining({
        tick: authoritativeBeforeSubFrame?.tick,
        inputSeqByPlayer: authoritativeBeforeSubFrame?.inputSeqByPlayer,
        match: authoritativeBeforeSubFrame?.match,
        players: authoritativeBeforeSubFrame?.players,
        enemies: authoritativeBeforeSubFrame?.enemies,
        arenaObjects: authoritativeBeforeSubFrame?.arenaObjects,
        projectiles: authoritativeBeforeSubFrame?.projectiles,
        pickups: authoritativeBeforeSubFrame?.pickups,
      }))

      const presentation = applyOnlineHostPresentationSmoothing(subFrame!.snapshot, subFrame!.accumulatorMs)
      const authoritativePlayer = authoritativeAfterSubFrame?.players.find(player => player.id === 'online-1')
      const presentationPlayer = presentation.players.find(player => player.id === 'online-1')

      expect(presentationPlayer?.position.x).toBeGreaterThan(authoritativePlayer?.position.x ?? Infinity)
      expect(hostStateChannels(network).some(channel =>
        channel.sent.some(packet => packet instanceof Uint8Array),
      )).toBe(true)
      expect(hostStateSnapshotMessages(network)).toEqual([])
    } finally {
      guest.leave('left')
      host.leave('room-closed')
      restoreWorker()
    }
  })

  it('keeps dense Bevy Lightyear snapshots fresh for multiple firing guests', async () => {
    const restoreWorker = installFakeWorker()
    const server = new FakeSignalingServer()
    const network = new FakePeerNetwork()
    const hostEnvironment = environment(server, network, hostBrowserSessionId, () => {}, {
      createSimulation: config => createBevyLightyearGameSimulation({
        ...config,
        enemies: denseEnemyRegistrations(),
      }),
    })
    const firstGuestEnvironment = environment(server, network, guestBrowserSessionId, () => {}, {
      createBevyLightyearGameplay: () => createWasmBevyGameplay({ lightyear: true }),
    })
    const secondGuestEnvironment = environment(server, network, otherBrowserSessionId, () => {}, {
      createBevyLightyearGameplay: () => createWasmBevyGameplay({ lightyear: true }),
    })
    const host = createHostRoomClient(hostEnvironment.environment)
    const firstGuest = createGuestRoomClient(roomId, firstGuestEnvironment.environment)
    const secondGuest = createGuestRoomClient(roomId, secondGuestEnvironment.environment)
    const firstGuestTicks: number[] = []
    const secondGuestTicks: number[] = []
    let projectileSeen = false

    try {
      host.connect()
      await waitFor(() => expect(host.snapshot().status).toBe('waiting'))

      firstGuest.connect()
      firstGuest.setLobbyControl('wasd', 'WASD + L Shift')
      await waitFor(() => expect(host.snapshot().fighters.map(player => player.playerId)).toEqual(['online-1']))

      secondGuest.connect()
      secondGuest.setLobbyControl('arrows', 'Arrows + R Shift')
      await waitFor(() => {
        expect(host.snapshot().fighters.map(player => player.playerId)).toEqual(['online-1', 'online-2'])
        expect(host.snapshot().canStart).toBe(true)
      })

      await host.startMatch()
      await waitFor(() => {
        expect(firstGuest.snapshot().status).toBe('started')
        expect(secondGuest.snapshot().status).toBe('started')
      })

      for (let tick = 1; tick <= 12; tick += 1) {
        expect(firstGuest.sendInput({
          clientTick: tick,
          move: { x: 1, y: 0 },
          aim: { x: 1, y: 0 },
          fire: tick === 1,
          switchWeapon: 'none',
        })).toBe(tick)
        expect(secondGuest.sendInput({
          clientTick: tick,
          move: { x: -1, y: 0 },
          aim: { x: -1, y: 0 },
          fire: tick === 1,
          switchWeapon: 'none',
        })).toBe(tick)

        await new Promise(resolve => setTimeout(resolve, 0))

        const frame = host.stepMatch(1000 / 60)

        expect(frame?.snapshot.health.metrics.activeEnemyCount).toBeGreaterThan(0)
        projectileSeen ||= (frame?.snapshot.projectiles.length ?? 0) > 0

        await waitFor(() => {
          const firstPeer = firstGuest.peerSnapshot()
          const secondPeer = secondGuest.peerSnapshot()

          expect(firstPeer?.render.currentSnapshot?.hostTick).toBe(frame?.snapshot.tick)
          expect(secondPeer?.render.currentSnapshot?.hostTick).toBe(frame?.snapshot.tick)
          expect(firstPeer?.render.currentSnapshot?.lastAppliedInputSeq['online-1']).toBe(tick)
          expect(secondPeer?.render.currentSnapshot?.lastAppliedInputSeq['online-2']).toBe(tick)
          expect(firstPeer?.render.reconciliation.pendingInputs).toEqual([])
          expect(secondPeer?.render.reconciliation.pendingInputs).toEqual([])
        })

        firstGuestTicks.push(firstGuest.peerSnapshot()?.render.currentSnapshot?.hostTick ?? 0)
        secondGuestTicks.push(secondGuest.peerSnapshot()?.render.currentSnapshot?.hostTick ?? 0)
      }

      expect(projectileSeen).toBe(true)
      expect(firstGuestTicks).toEqual([...firstGuestTicks].sort((left, right) => left - right))
      expect(secondGuestTicks).toEqual([...secondGuestTicks].sort((left, right) => left - right))
      expect(hostStateChannels(network)).toHaveLength(2)
      expect(hostStateChannels(network).every(channel =>
        channel.sent.some(packet => packet instanceof Uint8Array),
      )).toBe(true)
      expect(hostStateSnapshotMessages(network)).toEqual([])
    } finally {
      secondGuest.leave('left')
      firstGuest.leave('left')
      host.leave('room-closed')
      restoreWorker()
    }
  })

  it('scales Bevy Lightyear room transport under online fighter load', async () => {
    const restoreWorker = installFakeWorker()
    const guestCount = Number(process.env.BLOCK_AND_HORDE_ROOM_SCALE_GUESTS ?? 100)
    const tickCount = 20
    const server = new FakeSignalingServer()
    const network = new FakePeerNetwork()
    const hostEnvironment = environment(server, network, hostBrowserSessionId, () => {}, {
      createSimulation: createBevyLightyearGameSimulation,
    })
    const host = createHostRoomClient(hostEnvironment.environment)
    const guests: ReturnType<typeof createGuestRoomClient>[] = []
    const stepDurationsMs: number[] = []

    try {
      host.connect()
      await waitFor(() => expect(host.snapshot().status).toBe('waiting'))

      for (let index = 0; index < guestCount; index += 1) {
        const guestEnvironment = environment(server, network, scaleBrowserSessionId(index), () => {}, {
          createBevyLightyearGameplay: () => createWasmBevyGameplay({ lightyear: true }),
        })
        const guest = createGuestRoomClient(roomId, guestEnvironment.environment)

        guests.push(guest)
        guest.connect()
        guest.setLobbyControl(scaleControlKind(index), scaleControlLabel(index))

        await waitFor(() => {
          const fighters = host.snapshot().fighters

          expect(fighters).toHaveLength(index + 1)
          expect(fighters[index]).toEqual(expect.objectContaining({
            playerId: `online-${index + 1}`,
            rosterIndex: index,
          }))
        })
      }

      expect(host.snapshot().canStart).toBe(true)
      await host.startMatch()
      await waitFor(() => {
        expect(host.snapshot().status).toBe('started')
        expect(guests[0]?.snapshot().status).toBe('started')
        expect(guests.at(-1)?.snapshot().status).toBe('started')
      })

      for (let tick = 1; tick <= tickCount; tick += 1) {
        for (const [index, guest] of guests.entries()) {
          const vector = scaleInputVector(index)

          expect(guest.sendInput({
            clientTick: tick,
            move: vector,
            aim: vector,
            fire: false,
            switchWeapon: 'none',
          })).toBe(tick)
        }

        await new Promise(resolve => setTimeout(resolve, 0))

        const startedAtMs = performance.now()
        const frame = host.stepMatch(1000 / 60)

        stepDurationsMs.push(performance.now() - startedAtMs)
        expect(frame?.snapshot.tick).toBe(tick)
        expect(frame?.snapshot.players).toHaveLength(guestCount)
        expect(frame?.snapshot.health.metrics.peerCount).toBe(guestCount)
        expect(frame?.snapshot.inputSeqByPlayer['online-1']).toBe(tick)
        expect(frame?.snapshot.inputSeqByPlayer[`online-${guestCount}`]).toBe(tick)
        for (const guest of guests) {
          guest.peerSnapshot()
        }

        if (tick === tickCount) {
          for (let index = 0; index < guestCount; index += 1) {
            expect(frame?.snapshot.inputSeqByPlayer[`online-${index + 1}`]).toBe(tick)
          }

          await waitFor(() => {
            const receivedSnapshotCount = guests.filter((guest) => {
              return (guest.peerSnapshot()?.bevyLightyear.receivedSnapshotCount ?? 0) > 0
            }).length

            expect(receivedSnapshotCount).toBe(guestCount)
          })
        }
      }

      const maxStepMs = Math.max(...stepDurationsMs)
      const averageStepMs = average(stepDurationsMs)

      console.info(
        `room scale validation: ${guestCount} fighters, ${tickCount} ticks, `
        + `max host step ${maxStepMs.toFixed(2)} ms, avg ${averageStepMs.toFixed(2)} ms`,
      )
      expect(maxStepMs).toBeLessThan(100)
      expect(hostStateChannels(network)).toHaveLength(guestCount)
      expect(hostStateChannels(network).every(channel =>
        channel.sent.some(packet => packet instanceof Uint8Array),
      )).toBe(true)
      expect(hostStateSnapshotMessages(network)).toEqual([])
    } finally {
      for (const guest of guests.reverse()) {
        guest.leave('left')
      }
      host.leave('room-closed')
      restoreWorker()
    }
  }, 30_000)

  it('shows the local control setup for claimed host players', async () => {
    const server = new FakeSignalingServer()
    const network = new FakePeerNetwork()
    const hostEnvironment = environment(server, network, hostBrowserSessionId, () => {})
    const host = createHostRoomClient(hostEnvironment.environment)

    host.connect()
    await waitFor(() => expect(host.snapshot().status).toBe('waiting'))

    host.setLocalPlayers([
      { playerId: 'player1', deviceLabel: 'WASD + L Shift', controlKind: 'wasd' },
      { playerId: 'player2', deviceLabel: 'Arrows + R Shift', controlKind: 'arrows' },
      { playerId: 'player3', deviceLabel: 'Mouse + Space', controlKind: 'mouse' },
      { playerId: 'player4', deviceLabel: 'Joystick', controlKind: 'joystick' },
    ])

    await waitFor(() => expect(host.snapshot().fighters.map(player => [player.detail, player.controlKind])).toEqual([
      ['WASD + L Shift', 'wasd'],
      ['Arrows + R Shift', 'arrows'],
      ['Mouse + Space', 'mouse'],
      ['Joystick', 'joystick'],
    ]))
  })

  it('keeps every selected online joiner active and exposes overflow-ready player lists', async () => {
    const server = new FakeSignalingServer()
    const network = new FakePeerNetwork()
    const hostEnvironment = environment(server, network, hostBrowserSessionId, () => {})
    const firstGuestEnvironment = environment(server, network, guestBrowserSessionId, () => {})
    const secondGuestEnvironment = environment(server, network, otherBrowserSessionId, () => {})
    const host = createHostRoomClient(hostEnvironment.environment)

    host.connect()
    await waitFor(() => expect(host.snapshot().status).toBe('waiting'))

    const firstGuest = createGuestRoomClient(roomId, firstGuestEnvironment.environment)
    firstGuest.connect()
    firstGuest.setLobbyControl('wasd', 'WASD + L Shift')
    await waitFor(() => expect(host.snapshot().fighters.map(player => player.playerId)).toEqual(['online-1']))

    const secondGuest = createGuestRoomClient(roomId, secondGuestEnvironment.environment)
    secondGuest.connect()
    secondGuest.setLobbyControl('arrows', 'Arrows + R Shift')

    await waitFor(() => {
      expect(host.snapshot().fighters.map(player => player.playerId)).toEqual(['online-1', 'online-2'])
      expect(host.snapshot().canStart).toBe(true)
    })

    await host.startMatch()

    expect(server.metadata).toEqual(expect.objectContaining({
      phase: 'locked',
      guests: [
        expect.objectContaining({ playerId: 'online-1' }),
        expect.objectContaining({ playerId: 'online-2' }),
      ],
    }))
    expect(hostControlMessages(network).find(message => message.type === 'match.start')?.body)
      .toEqual(expect.objectContaining({
        activePlayerIds: ['online-1', 'online-2'],
      }))
  })

  it('advances the started host simulation once per frame for multiple guests', async () => {
    const server = new FakeSignalingServer()
    const network = new FakePeerNetwork()
    const hostEnvironment = environment(server, network, hostBrowserSessionId, () => {})
    const firstGuestEnvironment = environment(server, network, guestBrowserSessionId, () => {})
    const secondGuestEnvironment = environment(server, network, otherBrowserSessionId, () => {})
    const host = createHostRoomClient(hostEnvironment.environment)

    host.connect()
    await waitFor(() => expect(host.snapshot().status).toBe('waiting'))

    const firstGuest = createGuestRoomClient(roomId, firstGuestEnvironment.environment)
    firstGuest.connect()
    firstGuest.setLobbyControl('wasd', 'WASD + L Shift')
    await waitFor(() => expect(host.snapshot().fighters.map(player => player.playerId)).toEqual(['online-1']))

    const secondGuest = createGuestRoomClient(roomId, secondGuestEnvironment.environment)
    secondGuest.connect()
    secondGuest.setLobbyControl('arrows', 'Arrows + R Shift')
    await waitFor(() => expect(host.snapshot().fighters.map(player => player.playerId)).toEqual(['online-1', 'online-2']))

    await host.startMatch()

    expect(host.matchSnapshot()).toEqual(expect.objectContaining({
      tick: 0,
    }))

    const frame = host.stepMatch(1000 / 60)

    expect(frame?.snapshot.tick).toBe(1)
  })

  it('keeps host-computer and invited fighters in one active roster', async () => {
    const server = new FakeSignalingServer()
    const network = new FakePeerNetwork()
    const hostEnvironment = environment(server, network, hostBrowserSessionId, () => {})
    const guestEnvironment = environment(server, network, guestBrowserSessionId, () => {})
    const host = createHostRoomClient(hostEnvironment.environment)

    host.connect()
    await waitFor(() => expect(host.snapshot().status).toBe('waiting'))

    host.setLocalPlayers([
      { playerId: 'player1', deviceLabel: 'WASD + L Shift', controlKind: 'wasd' },
      { playerId: 'player3', deviceLabel: 'Mouse + Space', controlKind: 'mouse' },
    ])

    await waitFor(() => {
      expect(host.snapshot().fighters.map(player => [player.playerId, player.badge, player.detail, player.controlKind])).toEqual([
        ['player1', 'Local', 'WASD + L Shift', 'wasd'],
        ['player3', 'Local', 'Mouse + Space', 'mouse'],
      ])
      expect(host.snapshot().canStart).toBe(true)
    })

    const guest = createGuestRoomClient(roomId, guestEnvironment.environment)
    guest.connect()
    guest.setLobbyControl('mouse', 'Mouse + Space')

    await waitFor(() => {
      expect(host.snapshot().fighters.map(player => player.playerId)).toEqual(['player1', 'player3', 'online-1'])
      expect(guest.snapshot().fighters.map(player => [player.playerId, player.badge, player.controlKind])).toEqual([
        ['player1', 'Host', null],
        ['player3', 'Host', null],
        ['online-1', 'You', 'mouse'],
      ])
    })

    await host.startMatch()

    await waitFor(() => expect(guest.snapshot().status).toBe('started'))
    expect(hostControlMessages(network).find(message => message.type === 'match.start')?.body)
      .toEqual(expect.objectContaining({
        activePlayerIds: ['player1', 'player3', 'online-1'],
      }))
  })

  it('shows plain player outcomes for missing rooms and host-left endings', async () => {
    const missingServer = new FakeSignalingServer()
    const missingNetwork = new FakePeerNetwork()
    const missingEnvironment = environment(missingServer, missingNetwork, guestBrowserSessionId, () => {})
    const missingGuest = createGuestRoomClient(roomId, missingEnvironment.environment)

    missingGuest.connect()

    await waitFor(() => expect(missingGuest.snapshot()).toEqual(expect.objectContaining({
      status: 'error',
      message: 'That room is no longer open.',
    })))

    const server = new FakeSignalingServer()
    const network = new FakePeerNetwork()
    const hostEnvironment = environment(server, network, hostBrowserSessionId, () => {})
    const guestEnvironment = environment(server, network, guestBrowserSessionId, () => {})
    const host = createHostRoomClient(hostEnvironment.environment)

    host.connect()
    await waitFor(() => expect(host.snapshot().status).toBe('waiting'))

    const guest = createGuestRoomClient(roomId, guestEnvironment.environment)
    guest.connect()
    await waitFor(() => expect(guest.snapshot().status).toBe('connected'))

    host.leave('room-closed')

    await waitFor(() => expect(guest.snapshot()).toEqual(expect.objectContaining({
      status: 'ended',
      message: 'The host closed the room.',
    })))
  })

  it('rejects invalid incoming room messages before updating room state', async () => {
    const parsed = parseClientSignalingMessage(JSON.stringify({
      ...createSignalingMessage('signaling.room-created', roomId, {
        role: 'signaling',
        peerId: null,
        playerId: null,
      }, {
        roomId,
        hostPeerId,
        iceServers: [],
      }),
      extra: true,
    } satisfies SignalingEnvelope & { extra: boolean }))

    expect(parsed).toEqual({ ok: false, reason: 'invalid-message' })

    const unsafeRoomCreated = parseClientSignalingMessage(JSON.stringify(createSignalingMessage('signaling.room-created', roomId, {
      role: 'signaling',
      peerId: null,
      playerId: null,
    }, {
      roomId,
      hostPeerId,
      iceServers: [{
        urls: ['stun:example.invalid:3478'],
        serverKeyId: 'server-side-key-id',
      }],
    })))

    expect(unsafeRoomCreated).toEqual({ ok: false, reason: 'invalid-message' })
  })
})
