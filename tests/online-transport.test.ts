import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  connectionDeadlineMilliseconds,
  ControlSequenceGuard,
  directIceServers,
  healthPingIntervalMilliseconds,
  healthTimeoutMilliseconds,
  maximumJsonEnvelopeBytes,
  MessageReplayGuard,
  parseControlEnvelope,
  parseServerEnvelope,
  ProtocolViolation,
  type PeerIdentity,
} from '../app/game/online/contracts'
import { DirectPeer } from '../app/game/online/direct-peer'
import { DirectRoomSession } from '../app/game/online/room-session'
import { SignalingClient } from '../app/game/online/signaling-client'

const roomId = 'abcdefghijklmnopqrstuv'
const host: PeerIdentity = { role: 'host', peerId: 'peer-abcdefghijklmnop', playerId: 'player-1' }
const guest: PeerIdentity = { role: 'guest', peerId: 'peer-qrstuvwxyzABCDEF', playerId: 'player-2' }

beforeEach(() => {
  vi.restoreAllMocks()
})

describe('direct browser peer', () => {
  it('creates only the canonical STUN connection and channel pair for each host-to-guest link', async () => {
    const connection = new FakePeerConnection()
    const ready = vi.fn()
    let deadlineMilliseconds = 0
    const deadline = { callback: () => {} }
    const peer = directPeer(connection, {
      onReady: ready,
      setDeadline: (callback, milliseconds) => {
        deadline.callback = callback
        deadlineMilliseconds = milliseconds
        return 1 as ReturnType<typeof setTimeout>
      },
    })

    expect(connection.configuration).toEqual({ iceServers: directIceServers, iceTransportPolicy: 'all' })
    expect(connection.channels.map(channel => ({
      label: channel.label,
      ordered: channel.ordered,
      maxRetransmits: channel.maxRetransmits,
    }))).toEqual([
      { label: 'bh-control-v1', ordered: true, maxRetransmits: null },
      { label: 'bh-state-v1', ordered: false, maxRetransmits: 0 },
    ])

    await peer.createOffer()
    await peer.acceptAnswer({ type: 'answer', sdp: 'answer' })
    expect(deadlineMilliseconds).toBe(connectionDeadlineMilliseconds)
    connection.channels.forEach(channel => channel.open())
    expect(ready).toHaveBeenCalledOnce()
  })

  it('queues early candidates and fails immediately or at the exact deadline before both channels open', async () => {
    const connection = new FakePeerConnection()
    const failed = vi.fn()
    let expire = () => {}
    const peer = directPeer(connection, {
      onFailure: failed,
      setDeadline: (callback) => {
        expire = callback
        return 1 as ReturnType<typeof setTimeout>
      },
    })
    await peer.addCandidate({ candidate: 'candidate-before-description' })
    await peer.createOffer()
    await peer.acceptAnswer({ type: 'answer', sdp: 'answer' })
    expect(connection.candidates).toEqual([{ candidate: 'candidate-before-description' }])
    expire()
    expect(failed).toHaveBeenCalledOnce()
    expect(connection.closed).toBe(true)

    const failedConnection = new FakePeerConnection()
    const failedImmediately = vi.fn()
    directPeer(failedConnection, { onFailure: failedImmediately })
    failedConnection.connectionState = 'failed'
    failedConnection.onconnectionstatechange?.(new Event('connectionstatechange'))
    expect(failedImmediately).toHaveBeenCalledOnce()
    expect(failedConnection.closed).toBe(true)
  })

  it('starts the guest deadline only after both peers confirm their remote descriptions', async () => {
    const connection = new FakePeerConnection()
    let releaseLocalDescription = () => {}
    connection.localDescriptionBarrier = new Promise<void>(resolve => { releaseLocalDescription = resolve })
    const setDeadline = vi.fn(() => 1 as ReturnType<typeof setTimeout>)
    const peer = directPeer(connection, { role: 'guest', remote: host, setDeadline })
    const accepting = peer.acceptOffer({ type: 'offer', sdp: 'offer' })
    await vi.waitFor(() => expect(connection.remoteDescription?.type).toBe('offer'))
    expect(setDeadline).not.toHaveBeenCalled()
    releaseLocalDescription()
    await accepting
    expect(setDeadline).not.toHaveBeenCalled()
    peer.confirmRemotePeerDescriptionApplied()
    expect(setDeadline).toHaveBeenCalledWith(expect.any(Function), connectionDeadlineMilliseconds)
  })

  it('accepts the exact guest channels and rejects any extra or incorrectly configured channel', () => {
    const connection = new FakePeerConnection()
    const failed = vi.fn()
    directPeer(connection, { role: 'guest', remote: host, onFailure: failed })
    connection.receiveChannel(new FakeDataChannel('bh-control-v1', true, null))
    connection.receiveChannel(new FakeDataChannel('bh-state-v1', false, 0))
    expect(failed).not.toHaveBeenCalled()
    connection.receiveChannel(new FakeDataChannel('chat', true, null))
    expect(failed).toHaveBeenCalledOnce()
    expect(connection.closed).toBe(true)

    const hostConnection = new FakePeerConnection()
    const hostFailed = vi.fn()
    directPeer(hostConnection, { onFailure: hostFailed })
    hostConnection.receiveChannel(new FakeDataChannel('guest-created', true, null))
    expect(hostFailed).toHaveBeenCalledOnce()
    expect(hostConnection.closed).toBe(true)
  })

  it('detects a channel closing after setup and reports an established connection failure', async () => {
    const connection = new FakePeerConnection()
    const failed = vi.fn()
    const peer = directPeer(connection, { onFailure: failed })
    await peer.createOffer()
    await peer.acceptAnswer({ type: 'answer', sdp: 'answer' })
    connection.channels.forEach(channel => channel.open())
    connection.channels[1]!.failClose()
    expect(failed).toHaveBeenCalledWith(expect.any(ProtocolViolation), true, 'connection')
    expect(connection.closed).toBe(true)
  })

  it('turns a state consumer failure into a protocol failure instead of throwing from the message event', async () => {
    const connection = new FakePeerConnection()
    const failed = vi.fn()
    const peer = directPeer(connection, {
      onState: () => { throw new Error('decode failed') },
      onFailure: failed,
    })
    await peer.createOffer()
    await peer.acceptAnswer({ type: 'answer', sdp: 'answer' })
    connection.channels.forEach(channel => channel.open())
    expect(() => connection.channels[1]!.message(new ArrayBuffer(1))).not.toThrow()
    expect(failed).toHaveBeenCalledWith(expect.any(ProtocolViolation), true, 'protocol')
  })
})

describe('strict room envelopes', () => {
  it('keeps one control sequence across lifecycle and DataChannel health traffic', async () => {
    const socket = new FakeSocket()
    const connection = new FakePeerConnection()
    const delivered = vi.fn()
    const peerLeft = vi.fn()
    const cleared = vi.fn()
    let heartbeat = () => {}
    let heartbeatInterval = 0
    let now = 1_000
    const session = new DirectRoomSession({
      role: 'host',
      roomId: null,
      browserSessionId: crypto.randomUUID(),
      createSocket: () => socket as unknown as WebSocket,
      createPeerConnection: configuration => {
        connection.configuration = configuration
        return connection as unknown as RTCPeerConnection
      },
      setHeartbeat: (callback, milliseconds) => {
        heartbeat = callback
        heartbeatInterval = milliseconds
        return 1 as ReturnType<typeof setInterval>
      },
      clearHeartbeat: cleared,
      now: () => now,
      onRoom: vi.fn(),
      onPeerReady: vi.fn(),
      onPeerLeft: peerLeft,
      onControl: delivered,
      onState: vi.fn(),
      onOutcome: vi.fn(),
      onFailure: vi.fn(),
    })
    session.connect()
    socket.open()
    socket.message(serverEnvelope('room.created', {
      roomId,
      peerId: host.peerId,
      playerId: host.playerId,
      phase: 'lobby',
      iceServers: directIceServers,
    }))
    socket.message(serverEnvelope('room.peerJoined', guest))
    await vi.waitFor(() => expect(socket.sent.some(message => JSON.parse(message).type === 'signal.offer')).toBe(true))
    socket.message(relayedEnvelope('signal.answer', guest, {
      targetPeerId: host.peerId,
      description: { type: 'answer', sdp: 'answer' },
    }))
    await vi.waitFor(() => expect(connection.remoteDescription?.type).toBe('answer'))
    connection.channels.forEach(channel => channel.open())
    expect(heartbeatInterval).toBe(healthPingIntervalMilliseconds)

    session.sendControl(guest.peerId, 'control.pause')
    heartbeat()
    const channel = connection.channels[0]!
    expect(channel.sent.map(message => JSON.parse(message as string)).map(message => [message.type, message.body.sequence])).toEqual([
      ['control.pause', '1'],
      ['control.ping', '2'],
    ])
    channel.message(JSON.stringify(controlEnvelope('1')))
    expect(JSON.parse(channel.sent[2] as string)).toMatchObject({
      type: 'control.pong',
      body: { sequence: '3' },
    })
    expect(delivered).not.toHaveBeenCalled()

    now += healthTimeoutMilliseconds
    heartbeat()
    expect(connection.closed).toBe(false)
    now += healthPingIntervalMilliseconds
    heartbeat()
    expect(connection.closed).toBe(true)
    expect(peerLeft).toHaveBeenCalledWith(guest.peerId)
    expect(cleared).toHaveBeenCalled()
  })

  it('uses a fresh signaling socket for create, join, and host resume admissions', () => {
    const cases = [
      { role: 'host' as const, targetRoom: null, expected: 'room.create' },
      { role: 'guest' as const, targetRoom: roomId, expected: 'room.join' },
      { role: 'host' as const, targetRoom: roomId, expected: 'room.resume' },
    ]
    const sockets: FakeSocket[] = []
    const urls: string[] = []
    for (const admission of cases) {
      const socket = new FakeSocket()
      sockets.push(socket)
      const client = new SignalingClient({
        role: admission.role,
        roomId: admission.targetRoom,
        browserSessionId: crypto.randomUUID(),
        createSocket: (url) => {
          urls.push(url)
          return socket as unknown as WebSocket
        },
        onMessage: vi.fn(),
        onFailure: vi.fn(),
      })
      client.connect()
      socket.open()
      expect(JSON.parse(socket.sent[0]!).type).toBe(admission.expected)
    }
    expect(new Set(sockets).size).toBe(3)
    expect(urls).toEqual([
      'wss://localhost/api/signaling',
      `wss://localhost/api/signaling?roomId=${roomId}`,
      `wss://localhost/api/signaling?roomId=${roomId}`,
    ])
  })

  it('rejects unknown, malformed, oversized, replayed, stale, and unauthorized traffic before delivery', () => {
    const replay = new MessageReplayGuard()
    const created = serverEnvelope('room.created', {
      roomId,
      peerId: host.peerId,
      playerId: host.playerId,
      phase: 'lobby',
      iceServers: directIceServers,
    })
    expect(parseServerEnvelope(JSON.stringify(created), replay).type).toBe('room.created')
    expect(() => parseServerEnvelope(JSON.stringify(created), replay)).toThrow('Duplicate message.')
    expect(() => parseServerEnvelope('{', new MessageReplayGuard())).toThrow('Invalid JSON.')
    expect(() => parseServerEnvelope('x'.repeat(maximumJsonEnvelopeBytes + 1), new MessageReplayGuard())).toThrow('Message too large.')
    expect(() => parseServerEnvelope(JSON.stringify({ ...created, messageId: crypto.randomUUID(), extra: true }), new MessageReplayGuard())).toThrow('Unknown or missing field.')
    expect(() => parseServerEnvelope(JSON.stringify({ ...created, messageId: crypto.randomUUID(), type: 'room.unknown' }), new MessageReplayGuard())).toThrow('Unknown signaling message.')

    const controlReplay = new MessageReplayGuard()
    const sequences = new ControlSequenceGuard()
    const first = controlEnvelope('1')
    expect(parseControlEnvelope(JSON.stringify(first), roomId, guest, controlReplay, sequences).body.sequence).toBe('1')
    expect(() => parseControlEnvelope(JSON.stringify(controlEnvelope('1')), roomId, guest, controlReplay, sequences)).toThrow('Stale control message.')
    expect(() => parseControlEnvelope(JSON.stringify({ ...controlEnvelope('2'), sender: host }), roomId, guest, controlReplay, sequences)).toThrow('Unauthorized control sender.')
    expect(() => parseControlEnvelope(JSON.stringify({ ...controlEnvelope('2'), type: 'control.unknown' }), roomId, guest, controlReplay, sequences)).toThrow('Unknown control message.')
    expect(() => parseControlEnvelope(JSON.stringify({
      ...controlEnvelope('2'),
      type: 'control.results',
      body: {
        sequence: '2',
        result: {
          reason: 'hostEnded',
          score: '40',
          waveReached: 3,
          survivalTimeTicks: '900',
          enemyDefeats: 20,
        },
      },
    }), roomId, guest, controlReplay, sequences)).toThrow('Unauthorized control direction.')
    const hostResult = {
      ...controlEnvelope('1'),
      sender: host,
      type: 'control.results',
      body: {
        sequence: '1',
        result: {
          reason: 'hostEnded',
          score: '40',
          waveReached: 3,
          survivalTimeTicks: '900',
          enemyDefeats: 20,
        },
      },
    }
    expect(parseControlEnvelope(
      JSON.stringify(hostResult), roomId, host, new MessageReplayGuard(), new ControlSequenceGuard(),
    ).type).toBe('control.results')
    expect(() => parseControlEnvelope(JSON.stringify({
      ...hostResult,
      messageId: crypto.randomUUID(),
      body: { ...hostResult.body, result: { ...hostResult.body.result, score: '18446744073709551616' } },
    }), roomId, host, new MessageReplayGuard(), new ControlSequenceGuard())).toThrow('Invalid integer string.')
    expect(() => parseControlEnvelope(JSON.stringify({
      ...hostResult,
      messageId: crypto.randomUUID(),
      type: 'control.gameplayEvents',
      body: {
        sequence: '2',
        events: [{ eventId: '1', hostTick: '1', kind: { type: 'unknown', data: {} } }],
      },
    }), roomId, host, new MessageReplayGuard(), new ControlSequenceGuard())).toThrow('Invalid gameplay event.')
    expect(parseControlEnvelope(JSON.stringify({
      ...hostResult,
      messageId: crypto.randomUUID(),
      type: 'control.restart',
      body: { sequence: '2', matchId: 'match-2' },
    }), roomId, host, new MessageReplayGuard(), new ControlSequenceGuard()).body.matchId).toBe('match-2')
    expect(() => parseControlEnvelope(JSON.stringify({
      ...hostResult,
      messageId: crypto.randomUUID(),
      type: 'control.restart',
      body: { sequence: '2' },
    }), roomId, host, new MessageReplayGuard(), new ControlSequenceGuard())).toThrow('Unknown or missing field.')
  })

  it('removes a timed-out guest membership before producing the unsupported-network outcome', async () => {
    const socket = new FakeSocket()
    const connection = new FakePeerConnection()
    let expire = () => {}
    const outcome = vi.fn()
    const session = new DirectRoomSession({
      role: 'guest',
      roomId,
      browserSessionId: crypto.randomUUID(),
      createSocket: () => socket as unknown as WebSocket,
      createPeerConnection: configuration => {
        connection.configuration = configuration
        return connection as unknown as RTCPeerConnection
      },
      setDeadline: callback => {
        expire = callback
        return 1 as ReturnType<typeof setTimeout>
      },
      onRoom: vi.fn(),
      onPeerReady: vi.fn(),
      onPeerLeft: vi.fn(),
      onControl: vi.fn(),
      onState: vi.fn(),
      onOutcome: outcome,
      onFailure: vi.fn(),
    })
    session.connect()
    socket.open()
    socket.message(serverEnvelope('room.joinAccepted', {
      roomId,
      peerId: guest.peerId,
      playerId: guest.playerId,
      hostPeerId: host.peerId,
      phase: 'lobby',
      peers: [host],
      iceServers: directIceServers,
    }))
    socket.message(relayedEnvelope('signal.offer', host, {
      targetPeerId: guest.peerId,
      description: { type: 'offer', sdp: 'offer' },
    }))
    await vi.waitFor(() => expect(socket.sent.some(message => JSON.parse(message).type === 'signal.answer')).toBe(true))
    socket.message(relayedEnvelope('signal.ready', host, {
      targetPeerId: guest.peerId,
    }))
    await Promise.resolve()
    expire()
    const sentTypes = socket.sent.map(message => JSON.parse(message).type)
    expect(sentTypes.at(-1)).toBe('room.leave')
    expect(connection.closed).toBe(true)
    expect(outcome).toHaveBeenCalledExactlyOnceWith('network-not-supported')
  })

  it('does not label a guest protocol violation as an unsupported network', async () => {
    const socket = new FakeSocket()
    const connection = new FakePeerConnection()
    const outcome = vi.fn()
    const failure = vi.fn()
    const session = roomSession('guest', socket, connection, { onOutcome: outcome, onFailure: failure })
    session.connect()
    socket.open()
    socket.message(serverEnvelope('room.joinAccepted', {
      roomId,
      peerId: guest.peerId,
      playerId: guest.playerId,
      hostPeerId: host.peerId,
      phase: 'lobby',
      peers: [host],
      iceServers: directIceServers,
    }))
    await vi.waitFor(() => expect(connection.ondatachannel).not.toBeNull())
    connection.receiveChannel(new FakeDataChannel('unexpected', true, null))
    await vi.waitFor(() => expect(failure).toHaveBeenCalledOnce())
    expect(outcome).not.toHaveBeenCalled()
  })

  it('cancels an offer when peer removal arrives during browser negotiation', async () => {
    const socket = new FakeSocket()
    const connection = new FakePeerConnection()
    let releaseOffer = () => {}
    connection.offerBarrier = new Promise<void>(resolve => { releaseOffer = resolve })
    const peerLeft = vi.fn()
    const failure = vi.fn()
    const session = roomSession('host', socket, connection, { onPeerLeft: peerLeft, onFailure: failure })
    session.connect()
    socket.open()
    socket.message(serverEnvelope('room.created', {
      roomId,
      peerId: host.peerId,
      playerId: host.playerId,
      phase: 'lobby',
      iceServers: directIceServers,
    }))
    await vi.waitFor(() => expect(session.identity).not.toBeNull())
    socket.message(serverEnvelope('room.peerJoined', guest))
    await vi.waitFor(() => expect(connection.channels).toHaveLength(2))
    socket.message(serverEnvelope('room.peerLeft', { peerId: guest.peerId }))
    releaseOffer()
    await vi.waitFor(() => expect(peerLeft).toHaveBeenCalledWith(guest.peerId))
    expect(socket.sent.map(message => JSON.parse(message).type)).not.toContain('signal.offer')
    expect(socket.closed).toBe(false)
    socket.message(relayedEnvelope('signal.candidate', guest, {
      targetPeerId: host.peerId,
      candidate: { candidate: '', sdpMid: null, sdpMLineIndex: null, usernameFragment: null },
    }))
    await Promise.resolve()
    expect(failure).not.toHaveBeenCalled()
    expect(socket.closed).toBe(false)
  })

  it('keeps unrelated negotiations active and cancels queued work when the session closes', async () => {
    const socket = new FakeSocket()
    const first = new FakePeerConnection()
    const second = new FakePeerConnection()
    let releaseFirst = () => {}
    first.offerBarrier = new Promise<void>(resolve => { releaseFirst = resolve })
    const connections = [first, second]
    const failure = vi.fn()
    const session = new DirectRoomSession({
      role: 'host',
      roomId: null,
      browserSessionId: crypto.randomUUID(),
      createSocket: () => socket as unknown as WebSocket,
      createPeerConnection: configuration => {
        const connection = connections.shift()!
        connection.configuration = configuration
        return connection as unknown as RTCPeerConnection
      },
      onRoom: vi.fn(),
      onPeerReady: vi.fn(),
      onPeerLeft: vi.fn(),
      onControl: vi.fn(),
      onState: vi.fn(),
      onOutcome: vi.fn(),
      onFailure: failure,
    })
    session.connect()
    socket.open()
    socket.message(serverEnvelope('room.created', {
      roomId,
      peerId: host.peerId,
      playerId: host.playerId,
      phase: 'lobby',
      iceServers: directIceServers,
    }))
    await vi.waitFor(() => expect(session.identity).not.toBeNull())
    socket.message(serverEnvelope('room.peerJoined', guest))
    await vi.waitFor(() => expect(first.channels).toHaveLength(2))
    const secondGuest = { role: 'guest', peerId: 'peer-0123456789abcdef', playerId: 'player-3' }
    socket.message(serverEnvelope('room.peerJoined', secondGuest))
    releaseFirst()
    await vi.waitFor(() => expect(socket.sent.filter(message => JSON.parse(message).type === 'signal.offer')).toHaveLength(2))
    expect(failure).not.toHaveBeenCalled()

    const closingSocket = new FakeSocket()
    const closingConnection = new FakePeerConnection()
    let releaseClosing = () => {}
    closingConnection.offerBarrier = new Promise<void>(resolve => { releaseClosing = resolve })
    const closingFailure = vi.fn()
    const closingSession = roomSession('host', closingSocket, closingConnection, { onFailure: closingFailure })
    closingSession.connect()
    closingSocket.open()
    closingSocket.message(serverEnvelope('room.created', {
      roomId,
      peerId: host.peerId,
      playerId: host.playerId,
      phase: 'lobby',
      iceServers: directIceServers,
    }))
    await vi.waitFor(() => expect(closingSession.identity).not.toBeNull())
    closingSocket.message(serverEnvelope('room.peerJoined', guest))
    await vi.waitFor(() => expect(closingConnection.channels).toHaveLength(2))
    closingSession.close(true)
    releaseClosing()
    await Promise.resolve()
    expect(closingSocket.sent.map(message => JSON.parse(message).type)).not.toContain('signal.offer')
    expect(closingFailure).not.toHaveBeenCalled()
  })
})

function roomSession(
  role: 'host' | 'guest',
  socket: FakeSocket,
  connection: FakePeerConnection,
  overrides: Partial<ConstructorParameters<typeof DirectRoomSession>[0]> = {},
) {
  return new DirectRoomSession({
    role,
    roomId: role === 'host' ? null : roomId,
    browserSessionId: crypto.randomUUID(),
    createSocket: () => socket as unknown as WebSocket,
    createPeerConnection: configuration => {
      connection.configuration = configuration
      return connection as unknown as RTCPeerConnection
    },
    onRoom: vi.fn(),
    onPeerReady: vi.fn(),
    onPeerLeft: vi.fn(),
    onControl: vi.fn(),
    onState: vi.fn(),
    onOutcome: vi.fn(),
    onFailure: vi.fn(),
    ...overrides,
  })
}

function directPeer(connection: FakePeerConnection, overrides: Partial<ConstructorParameters<typeof DirectPeer>[0]> = {}) {
  return new DirectPeer({
    role: 'host',
    roomId,
    remote: guest,
    createPeerConnection: configuration => {
      connection.configuration = configuration
      return connection as unknown as RTCPeerConnection
    },
    onCandidate: vi.fn(),
    onReady: vi.fn(),
    onFailure: vi.fn(),
    onControl: vi.fn(),
    onState: vi.fn(),
    ...overrides,
  })
}

function serverEnvelope(type: string, body: Record<string, unknown>) {
  return {
    protocolVersion: 1,
    type,
    messageId: crypto.randomUUID(),
    roomId,
    sender: { role: 'signaling', peerId: null, playerId: null },
    body,
  }
}

function relayedEnvelope(type: string, sender: PeerIdentity, body: Record<string, unknown>) {
  return {
    protocolVersion: 1,
    type,
    messageId: crypto.randomUUID(),
    roomId,
    sender,
    body,
  }
}

function controlEnvelope(sequence: string) {
  return {
    protocolVersion: 1,
    type: 'control.ping',
    messageId: crypto.randomUUID(),
    roomId,
    sender: guest,
    body: { sequence },
  }
}

class FakeDataChannel {
  readyState: RTCDataChannelState = 'connecting'
  binaryType: BinaryType = 'blob'
  maxPacketLifeTime: number | null = null
  onopen: ((this: RTCDataChannel, ev: Event) => unknown) | null = null
  onmessage: ((this: RTCDataChannel, ev: MessageEvent) => unknown) | null = null
  onclose: ((this: RTCDataChannel, ev: Event) => unknown) | null = null
  onerror: ((this: RTCDataChannel, ev: Event) => unknown) | null = null
  sent: Array<string | ArrayBuffer> = []

  constructor(
    readonly label: string,
    readonly ordered: boolean,
    readonly maxRetransmits: number | null,
  ) {}

  send(value: string | ArrayBuffer): void {
    this.sent.push(value)
  }

  close(): void {
    this.readyState = 'closed'
  }

  open(): void {
    this.readyState = 'open'
    this.onopen?.call(this as unknown as RTCDataChannel, new Event('open'))
  }

  failClose(): void {
    this.readyState = 'closed'
    this.onclose?.call(this as unknown as RTCDataChannel, new Event('close'))
  }

  message(value: string | ArrayBuffer): void {
    this.onmessage?.call(this as unknown as RTCDataChannel, { data: value } as MessageEvent)
  }
}

class FakePeerConnection {
  configuration: RTCConfiguration = {}
  channels: FakeDataChannel[] = []
  candidates: RTCIceCandidateInit[] = []
  localDescription: RTCSessionDescription | null = null
  remoteDescription: RTCSessionDescription | null = null
  connectionState: RTCPeerConnectionState = 'new'
  closed = false
  offerBarrier: Promise<void> | null = null
  localDescriptionBarrier: Promise<void> | null = null
  onicecandidate: ((this: RTCPeerConnection, ev: RTCPeerConnectionIceEvent) => unknown) | null = null
  onconnectionstatechange: ((this: RTCPeerConnection, ev: Event) => unknown) | null = null
  ondatachannel: ((this: RTCPeerConnection, ev: RTCDataChannelEvent) => unknown) | null = null

  createDataChannel(label: string, options: RTCDataChannelInit = {}): RTCDataChannel {
    const channel = new FakeDataChannel(label, options.ordered ?? true, options.maxRetransmits ?? null)
    this.channels.push(channel)
    return channel as unknown as RTCDataChannel
  }

  async createOffer(): Promise<RTCSessionDescriptionInit> {
    if (this.offerBarrier) await this.offerBarrier
    return { type: 'offer', sdp: 'offer' }
  }

  async createAnswer(): Promise<RTCSessionDescriptionInit> {
    return { type: 'answer', sdp: 'answer' }
  }

  async setLocalDescription(description: RTCLocalSessionDescriptionInit): Promise<void> {
    if (this.localDescriptionBarrier) await this.localDescriptionBarrier
    this.localDescription = description as RTCSessionDescription
  }

  async setRemoteDescription(description: RTCSessionDescriptionInit): Promise<void> {
    this.remoteDescription = description as RTCSessionDescription
  }

  async addIceCandidate(candidate: RTCIceCandidateInit): Promise<void> {
    this.candidates.push(candidate)
  }

  close(): void {
    this.closed = true
    this.connectionState = 'closed'
  }

  receiveChannel(channel: FakeDataChannel): void {
    this.ondatachannel?.call(this as unknown as RTCPeerConnection, { channel } as unknown as RTCDataChannelEvent)
  }
}

class FakeSocket {
  static readonly OPEN = 1
  readyState = 0
  sent: string[] = []
  closed = false
  onopen: ((this: WebSocket, ev: Event) => unknown) | null = null
  onmessage: ((this: WebSocket, ev: MessageEvent) => unknown) | null = null
  onerror: ((this: WebSocket, ev: Event) => unknown) | null = null

  send(message: string): void {
    this.sent.push(message)
  }

  close(): void {
    this.closed = true
    this.readyState = 3
  }

  open(): void {
    this.readyState = 1
    this.onopen?.call(this as unknown as WebSocket, new Event('open'))
  }

  message(value: unknown): void {
    this.onmessage?.call(this as unknown as WebSocket, { data: JSON.stringify(value) } as MessageEvent)
  }
}
