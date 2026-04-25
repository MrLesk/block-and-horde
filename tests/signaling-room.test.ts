import { describe, expect, it } from 'vitest'
import {
  type MessageSender,
  type SignalingEnvelope,
  createSignalingMessage,
} from '../server/cloudflare/signaling/protocol'
import {
  type ConnectionIntent,
  type PeerAttachment,
  type RoomMetadata,
  type RoomSocketRecord,
  RoomSignalingCoordinator,
} from '../server/cloudflare/signaling/room'
import {
  type IceServerConfigurationProvider,
  TurnConfigurationError,
} from '../server/cloudflare/signaling/turn'

const roomId = 'room_1234567890abcdef'
const hostBrowserSessionId = '11111111-1111-4111-8111-111111111111'
const guestBrowserSessionId = '22222222-2222-4222-8222-222222222222'
const otherBrowserSessionId = '33333333-3333-4333-8333-333333333333'
const hostPeerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const guestPeerId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const otherPeerId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const matchId = '44444444-4444-4444-8444-444444444444'
const iceConfigExpiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString()
const iceServers: RTCIceServer[] = [
  { urls: ['stun:stun.cloudflare.com:3478'] },
  {
    urls: ['turn:turn.cloudflare.com:3478?transport=udp'],
    username: 'short-lived-turn-user',
    credential: 'short-lived-turn-credential',
  },
]
const iceServerConfiguration: IceServerConfigurationProvider = async () => ({
  iceServers,
  iceConfigExpiresAt,
})

class FakeSocket {
  messages: SignalingEnvelope[] = []
  closed: { code?: number, reason?: string } | null = null

  constructor(public attachment: PeerAttachment) {}

  send(data: string): void {
    this.messages.push(JSON.parse(data) as SignalingEnvelope)
  }

  close(code?: number, reason?: string): void {
    this.closed = { code, reason }
  }
}

describe('Cloudflare room signaling coordinator', () => {
  it('creates a room, accepts a guest, and assigns canonical peer identifiers', async () => {
    const host = pendingSocket('create', hostPeerId)
    let room = makeRoom(null, [host])

    let result = await room.handleMessage(host, clientMessage('signaling.create-room', null, preSender('host'), {
      browserSessionId: hostBrowserSessionId,
    }))

    expect(result.metadata).toMatchObject({
      roomId,
      phase: 'lobby',
      hostPeerId,
      hostBrowserSessionId,
      guestPeerId: null,
    })
    expect(host.attachment).toMatchObject({
      accepted: true,
      role: 'host',
      seat: 'player1',
      browserSessionId: hostBrowserSessionId,
    })
    expect(host.messages.at(-1)).toMatchObject({
      type: 'signaling.room-created',
      roomId,
      body: {
        roomId,
        hostPeerId,
        seat: 'player1',
        iceServers,
        iceConfigExpiresAt,
      },
    })
    expect(JSON.stringify(host.messages.at(-1))).not.toContain('CLOUDFLARE_REALTIME_TURN_KEY_API_TOKEN')

    const guest = pendingSocket('join', guestPeerId)
    room = makeRoom(result.metadata, [host, guest])
    result = await room.handleMessage(guest, clientMessage('signaling.join-room', roomId, preSender('guest'), {
      roomId,
      browserSessionId: guestBrowserSessionId,
    }))

    expect(result.metadata).toMatchObject({
      guestPeerId,
      guestBrowserSessionId,
    })
    expect(guest.attachment).toMatchObject({
      accepted: true,
      role: 'guest',
      seat: 'player2',
      browserSessionId: guestBrowserSessionId,
    })
    expect(guest.messages.at(-1)).toMatchObject({
      type: 'signaling.join-accepted',
      body: {
        roomId,
        hostPeerId,
        guestPeerId,
        seat: 'player2',
        roomPhase: 'lobby',
        iceServers,
        iceConfigExpiresAt,
      },
    })
    expect(host.messages.at(-1)).toMatchObject({
      type: 'signaling.peer-joined',
      body: {
        guestPeerId,
        browserSessionId: guestBrowserSessionId,
        seat: 'player2',
      },
    })
  })

  it('rejects room-not-found, duplicate, room-full, match-started, and host-left joins', async () => {
    const missingGuest = pendingSocket('join', guestPeerId)
    await makeRoom(null, [missingGuest]).handleMessage(missingGuest, joinMessage(guestBrowserSessionId))
    expect(missingGuest.messages.at(-1)).toMatchObject({
      type: 'signaling.join-rejected',
      body: { reason: 'room-not-found' },
    })

    const host = acceptedSocket('host', hostPeerId, hostBrowserSessionId)
    const guest = acceptedSocket('guest', guestPeerId, guestBrowserSessionId)
    const duplicate = pendingSocket('join', otherPeerId)
    await makeRoom(openMetadata(), [host, guest, duplicate]).handleMessage(duplicate, joinMessage(otherBrowserSessionId))
    expect(duplicate.messages.at(-1)).toMatchObject({
      type: 'signaling.join-rejected',
      body: { reason: 'duplicate-join' },
    })

    const localSeatJoin = pendingSocket('join', otherPeerId)
    await makeRoom({ ...openMetadata(), guestPeerId: null, guestBrowserSessionId: null, localPlayer2Occupied: true }, [
      host,
      localSeatJoin,
    ]).handleMessage(localSeatJoin, joinMessage(otherBrowserSessionId))
    expect(localSeatJoin.messages.at(-1)).toMatchObject({
      type: 'signaling.join-rejected',
      body: { reason: 'room-full' },
    })

    const lateJoin = pendingSocket('join', otherPeerId)
    await makeRoom({ ...openMetadata(), phase: 'locked' }, [host, lateJoin]).handleMessage(lateJoin, joinMessage(otherBrowserSessionId))
    expect(lateJoin.messages.at(-1)).toMatchObject({
      type: 'signaling.join-rejected',
      body: { reason: 'match-started' },
    })

    const afterHostLeft = pendingSocket('join', otherPeerId)
    const result = await makeRoom(openMetadata(), [afterHostLeft]).handleMessage(afterHostLeft, joinMessage(otherBrowserSessionId))
    expect(afterHostLeft.messages.at(-1)).toMatchObject({
      type: 'signaling.join-rejected',
      body: { reason: 'host-left' },
    })
    expect(result.metadata).toBeNull()
  })

  it('validates messages without mutating room state', async () => {
    const host = acceptedSocket('host', hostPeerId, hostBrowserSessionId)
    const before = {
      ...openMetadata(),
      guestPeerId: null,
      guestBrowserSessionId: null,
    }
    const result = await makeRoom(before, [host]).handleMessage(host, JSON.stringify({
      protocolVersion: 2,
      type: 'signaling.room-locked',
      messageId: '55555555-5555-4555-8555-555555555555',
      roomId,
      sender: senderFor(host),
      body: { matchId },
    }))

    expect(result.metadata).toEqual(before)
    expect(host.messages.at(-1)).toMatchObject({
      type: 'signaling.error',
      body: { reason: 'unsupported-version' },
    })
    expect(host.closed).toMatchObject({ code: 1008, reason: 'protocol-error' })
  })

  it('relays SDP offers, SDP answers, and ICE candidates between accepted peers', async () => {
    const host = acceptedSocket('host', hostPeerId, hostBrowserSessionId)
    const guest = acceptedSocket('guest', guestPeerId, guestBrowserSessionId)
    const room = makeRoom(openMetadata(), [host, guest])

    await room.handleMessage(host, clientMessage('signaling.sdp-offer', roomId, senderFor(host), {
      toPeerId: guestPeerId,
      description: { type: 'offer', sdp: 'host-offer' },
    }))
    expect(guest.messages.at(-1)).toMatchObject({
      type: 'signaling.sdp-offer',
      sender: senderFor(host),
      body: { toPeerId: guestPeerId, description: { type: 'offer', sdp: 'host-offer' } },
    })

    await room.handleMessage(guest, clientMessage('signaling.sdp-answer', roomId, senderFor(guest), {
      toPeerId: hostPeerId,
      description: { type: 'answer', sdp: 'guest-answer' },
    }))
    expect(host.messages.at(-1)).toMatchObject({
      type: 'signaling.sdp-answer',
      sender: senderFor(guest),
      body: { toPeerId: hostPeerId, description: { type: 'answer', sdp: 'guest-answer' } },
    })

    await room.handleMessage(guest, clientMessage('signaling.ice-candidate', roomId, senderFor(guest), {
      toPeerId: hostPeerId,
      candidate: {
        candidate: 'candidate:1',
        sdpMid: '0',
        sdpMLineIndex: 0,
        usernameFragment: 'ufrag',
      },
    }))
    expect(host.messages.at(-1)).toMatchObject({
      type: 'signaling.ice-candidate',
      body: { candidate: { candidate: 'candidate:1' } },
    })
  })

  it('cleans up guest and host disconnects with canonical outcomes', () => {
    const host = acceptedSocket('host', hostPeerId, hostBrowserSessionId)
    const guest = acceptedSocket('guest', guestPeerId, guestBrowserSessionId)
    let result = makeRoom(openMetadata(), [host, guest]).handleSocketClose(guest)

    expect(result.metadata).toMatchObject({
      guestPeerId: null,
      guestBrowserSessionId: null,
    })
    expect(host.messages.at(-1)).toMatchObject({
      type: 'signaling.peer-left',
      body: { peerId: guestPeerId, seat: 'player2', reason: 'disconnected' },
    })

    const host2 = acceptedSocket('host', hostPeerId, hostBrowserSessionId)
    const guest2 = acceptedSocket('guest', guestPeerId, guestBrowserSessionId)
    result = makeRoom(openMetadata(), [host2, guest2]).handleSocketClose(host2)

    expect(result.metadata).toBeNull()
    expect(guest2.messages.at(-1)).toMatchObject({
      type: 'signaling.host-left',
      body: { reason: 'host-left' },
    })
    expect(guest2.closed).toMatchObject({ code: 1000, reason: 'host-left' })
  })

  it('reconstructs active sockets from attachments after hibernation', async () => {
    const host = acceptedSocket('host', hostPeerId, hostBrowserSessionId)
    const guest = acceptedSocket('guest', guestPeerId, guestBrowserSessionId)
    const metadata = openMetadata()

    const resumedRoom = makeRoom(metadata, [host, guest])
    await resumedRoom.handleMessage(guest, clientMessage('signaling.ice-candidate', roomId, senderFor(guest), {
      toPeerId: hostPeerId,
      candidate: null,
    }))

    expect(host.messages.at(-1)).toMatchObject({
      type: 'signaling.ice-candidate',
      body: { toPeerId: hostPeerId, candidate: null },
    })
  })

  it('refreshes browser-safe ICE configuration for accepted peers', async () => {
    const host = acceptedSocket('host', hostPeerId, hostBrowserSessionId)
    await makeRoom(openMetadata(), [host]).handleMessage(host, clientMessage('signaling.refresh-ice-config', roomId, senderFor(host), {}))

    expect(host.messages.at(-1)).toMatchObject({
      type: 'signaling.ice-config',
      body: {
        iceServers,
        iceConfigExpiresAt,
      },
    })
  })

  it('treats unavailable TURN credentials as deployment configuration errors', async () => {
    const host = pendingSocket('create', hostPeerId)
    const failingIceConfig: IceServerConfigurationProvider = async () => {
      throw new TurnConfigurationError('CLOUDFLARE_REALTIME_TURN_KEY_API_TOKEN is required.')
    }

    const result = await makeRoom(null, [host], failingIceConfig).handleMessage(host, clientMessage('signaling.create-room', null, preSender('host'), {
      browserSessionId: hostBrowserSessionId,
    }))

    expect(result.metadata).toBeNull()
    expect(host.messages.at(-1)).toMatchObject({
      type: 'signaling.error',
      body: { reason: 'configuration-unavailable' },
    })
    expect(host.closed).toMatchObject({ code: 1008, reason: 'protocol-error' })
  })
})

function makeRoom(
  metadata: RoomMetadata | null,
  sockets: FakeSocket[],
  iceConfig: IceServerConfigurationProvider = iceServerConfiguration,
): RoomSignalingCoordinator {
  const records: RoomSocketRecord[] = sockets.map(socket => ({
    socket,
    attachment: socket.attachment,
    persistAttachment: attachment => {
      socket.attachment = attachment
    },
  }))
  return new RoomSignalingCoordinator(roomId, metadata, records, iceConfig)
}

function pendingSocket(intent: ConnectionIntent, peerId: string): FakeSocket {
  return new FakeSocket({
    roomId,
    peerId,
    accepted: false,
    intent,
    role: null,
    seat: null,
    browserSessionId: null,
  })
}

function acceptedSocket(role: 'host' | 'guest', peerId: string, browserSessionId: string): FakeSocket {
  return new FakeSocket({
    roomId,
    peerId,
    accepted: true,
    intent: role === 'host' ? 'create' : 'join',
    role,
    seat: role === 'host' ? 'player1' : 'player2',
    browserSessionId,
  })
}

function openMetadata(): RoomMetadata {
  return {
    roomId,
    phase: 'lobby',
    localPlayer2Occupied: false,
    hostPeerId,
    hostBrowserSessionId,
    guestPeerId,
    guestBrowserSessionId,
  }
}

function clientMessage<Type extends string, Body>(
  type: Type,
  targetRoomId: string | null,
  sender: MessageSender,
  body: Body,
): string {
  return JSON.stringify(createSignalingMessage(type, targetRoomId, sender, body))
}

function joinMessage(browserSessionId: string): string {
  return clientMessage('signaling.join-room', roomId, preSender('guest'), {
    roomId,
    browserSessionId,
  })
}

function preSender(role: 'host' | 'guest'): MessageSender {
  return {
    role,
    peerId: null,
    seat: null,
  }
}

function senderFor(socket: FakeSocket): MessageSender {
  return {
    role: socket.attachment.role ?? 'guest',
    peerId: socket.attachment.peerId,
    seat: socket.attachment.seat,
  }
}
