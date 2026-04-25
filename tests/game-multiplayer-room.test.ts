import { describe, expect, it } from 'vitest'

import {
  type MultiplayerRoomSnapshot,
  createGuestRoomClient,
  createHostRoomClient,
  readBrowserSessionId,
} from '../app/game/multiplayer/room'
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
  signalingSender,
} from '../server/cloudflare/signaling/protocol'
import type { IceServerConfigurationProvider } from '../server/cloudflare/signaling/turn'

type ListenerMap = Map<string, Set<EventListener>>

const roomId = 'room_1234567890abcdef'
const hostPeerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const guestPeerId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const hostBrowserSessionId = '11111111-1111-4111-8111-111111111111'
const guestBrowserSessionId = '22222222-2222-4222-8222-222222222222'
const matchId = '44444444-4444-4444-8444-444444444444'
const iceConfigExpiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString()
const refreshedIceConfigExpiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString()
const iceServers: RTCIceServer[] = [
  { urls: ['stun:stun.cloudflare.com:3478'] },
  {
    urls: ['turn:turn.cloudflare.com:3478?transport=udp'],
    username: 'short-lived-turn-user',
    credential: 'short-lived-turn-credential',
  },
]
const refreshedIceServers: RTCIceServer[] = [
  { urls: ['stun:stun.cloudflare.com:3478'] },
  {
    urls: ['turns:turn.cloudflare.com:443?transport=tcp'],
    username: 'refreshed-turn-user',
    credential: 'refreshed-turn-credential',
  },
]
const iceServerConfiguration: IceServerConfigurationProvider = async () => ({
  iceServers,
  iceConfigExpiresAt,
})

class FakeStorage {
  private readonly values = new Map<string, string>()

  getItem(key: string): string | null {
    return this.values.get(key) ?? null
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value)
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
      seat: null,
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
      iceServerConfiguration,
    )
    const result = await coordinator.handleMessage(socket, data)
    this.metadata = result.metadata
  }

  close(socket: FakeServerSocket): void {
    const coordinator = new RoomSignalingCoordinator(
      socket.attachment.roomId,
      this.metadata,
      this.records(),
      iceServerConfiguration,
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
  private peer: FakeDataChannel | null = null
  private readonly listeners: ListenerMap = new Map()

  constructor(readonly label: string) {}

  connect(peer: FakeDataChannel): void {
    this.peer = peer
  }

  send(data: string): void {
    this.peer?.deliver(data)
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

  private deliver(data: string): void {
    this.dispatch('message', { data } as MessageEvent)
  }

  private dispatch(type: string, event: Event): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event)
    }
  }
}

class FakePeerNetwork {
  readonly connections: FakePeerConnection[] = []

  register(connection: FakePeerConnection): void {
    this.connections.push(connection)

    if (this.connections.length === 2) {
      this.connections[0]?.pair(this.connections[1])
      this.connections[1]?.pair(this.connections[0])
    }
  }
}

class FakePeerConnection {
  localDescription: RTCSessionDescriptionInit | null = null
  remoteDescription: RTCSessionDescriptionInit | null = null
  readonly candidates: (RTCIceCandidateInit | null)[] = []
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

function environment(
  server: FakeSignalingServer,
  network: FakePeerNetwork,
  browserSessionId: string,
  onChange: (snapshot: MultiplayerRoomSnapshot) => void,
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
      crypto: { randomUUID: () => matchId },
      WebSocket: WebSocketCtor as unknown as new (url: string) => WebSocket,
      RTCPeerConnection: PeerConnectionCtor as unknown as new (configuration?: RTCConfiguration) => RTCPeerConnection,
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

describe('multiplayer room orchestration', () => {
  it('opens room sockets with explicit canonical connection intent', () => {
    expect(createSignalingWebSocketUrl('http://localhost/lobby/host', 'create', null))
      .toBe('ws://localhost/api/signaling?intent=create')
    expect(createSignalingWebSocketUrl('https://play.example/invite/room_1234567890abcdef', 'join', roomId))
      .toBe(`wss://play.example/api/signaling?intent=join&roomId=${roomId}`)
    expect(() => createSignalingWebSocketUrl('http://localhost/lobby/host', 'create', roomId))
      .toThrow('Room creation opens without a room id.')
    expect(() => createSignalingWebSocketUrl('http://localhost/lobby/host', 'join', null))
      .toThrow('Room joins require a room id.')
  })

  it('stores one canonical browser session id per browser storage partition', () => {
    const storage = new FakeStorage()
    const first = readBrowserSessionId(storage, { randomUUID: () => hostBrowserSessionId })
    const second = readBrowserSessionId(storage, { randomUUID: () => guestBrowserSessionId })

    expect(first).toBe(hostBrowserSessionId)
    expect(second).toBe(hostBrowserSessionId)
  })

  it('connects host and guest through room signaling, readiness, and match start', async () => {
    const server = new FakeSignalingServer()
    const network = new FakePeerNetwork()
    const hostSnapshots: MultiplayerRoomSnapshot[] = []
    const guestSnapshots: MultiplayerRoomSnapshot[] = []
    const hostEnvironment = environment(server, network, hostBrowserSessionId, snapshot => hostSnapshots.push(snapshot))
    const guestEnvironment = environment(server, network, guestBrowserSessionId, snapshot => guestSnapshots.push(snapshot))
    const host = createHostRoomClient(hostEnvironment.environment)

    host.connect()
    await waitFor(() => expect(host.snapshot()).toEqual(expect.objectContaining({
      status: 'waiting',
      roomId,
      inviteUrl: `http://localhost/invite/${roomId}`,
      canStart: true,
    })))

    const guest = createGuestRoomClient(roomId, guestEnvironment.environment)
    guest.connect()

    await waitFor(() => {
      expect(host.snapshot()).toEqual(expect.objectContaining({
        status: 'connected',
        canStart: false,
      }))
      expect(guest.snapshot()).toEqual(expect.objectContaining({
        status: 'connected',
        canSetReady: true,
      }))
    })

    guest.setReady(true)

    await waitFor(() => {
      expect(host.snapshot()).toEqual(expect.objectContaining({
        status: 'ready',
        canStart: true,
      }))
      expect(guest.snapshot()).toEqual(expect.objectContaining({
        status: 'ready',
        ready: true,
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

    expect(hostSnapshots.map(snapshot => snapshot.message)).toContain('Player 2 is ready.')
    expect(guestSnapshots.map(snapshot => snapshot.message)).toContain('The match is starting.')
    expect(server.metadata).toEqual(expect.objectContaining({
      phase: 'locked',
      hostPeerId,
      guestPeerId,
    }))
    expect(network.connections.map(connection => connection.getConfiguration().iceServers)).toEqual([
      iceServers,
      iceServers,
    ])
  })

  it('reconfigures peer connections when signaling sends refreshed ICE credentials', async () => {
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

    hostEnvironment.sockets[0]?.deliver(JSON.stringify(createSignalingMessage('signaling.ice-config', roomId, signalingSender, {
      iceServers: refreshedIceServers,
      iceConfigExpiresAt: refreshedIceConfigExpiresAt,
    })))
    guestEnvironment.sockets[0]?.deliver(JSON.stringify(createSignalingMessage('signaling.ice-config', roomId, signalingSender, {
      iceServers: refreshedIceServers,
      iceConfigExpiresAt: refreshedIceConfigExpiresAt,
    })))

    await waitFor(() => {
      expect(network.connections.map(connection => connection.getConfiguration().iceServers)).toEqual([
        refreshedIceServers,
        refreshedIceServers,
      ])
    })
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
        seat: null,
      }, {
        roomId,
        hostPeerId,
        seat: 'player1',
        iceServers: [],
        iceConfigExpiresAt: new Date(0).toISOString(),
      }),
      extra: true,
    } satisfies SignalingEnvelope & { extra: boolean }))

    expect(parsed).toEqual({ ok: false, reason: 'invalid-message' })

    const unsafeIceConfig = parseClientSignalingMessage(JSON.stringify(createSignalingMessage('signaling.ice-config', roomId, signalingSender, {
      iceServers: [{
        urls: ['turn:turn.cloudflare.com:3478?transport=udp'],
        username: 'short-lived-user',
        credential: 'short-lived-credential',
        turnKeyId: 'server-side-key-id',
      }],
      iceConfigExpiresAt,
    })))

    expect(unsafeIceConfig).toEqual({ ok: false, reason: 'invalid-message' })
  })
})
