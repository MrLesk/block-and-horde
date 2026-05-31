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

const roomId = 'room_1234567890abcdef'
const hostBrowserSessionId = '11111111-1111-4111-8111-111111111111'
const guestBrowserSessionId = '22222222-2222-4222-8222-222222222222'
const otherBrowserSessionId = '33333333-3333-4333-8333-333333333333'
const hostPeerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const guestPeerId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const otherPeerId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const matchId = '44444444-4444-4444-8444-444444444444'
const iceServers: RTCIceServer[] = []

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
      guests: [],
      nextGuestNumber: 1,
    })
    expect(host.attachment).toMatchObject({
      accepted: true,
      role: 'host',
      playerId: null,
      browserSessionId: hostBrowserSessionId,
    })
    expect(host.messages.at(-1)).toMatchObject({
      type: 'signaling.room-created',
      roomId,
      body: {
        roomId,
        hostPeerId,
        iceServers,
      },
    })

    const guest = pendingSocket('join', guestPeerId)
    room = makeRoom(result.metadata, [host, guest])
    result = await room.handleMessage(guest, clientMessage('signaling.join-room', roomId, preSender('guest'), {
      roomId,
      browserSessionId: guestBrowserSessionId,
    }))

    expect(result.metadata?.guests).toEqual([
      { peerId: guestPeerId, browserSessionId: guestBrowserSessionId, playerId: 'online-1' },
    ])
    expect(guest.attachment).toMatchObject({
      accepted: true,
      role: 'guest',
      playerId: 'online-1',
      browserSessionId: guestBrowserSessionId,
    })
    expect(guest.messages.at(-1)).toMatchObject({
      type: 'signaling.join-accepted',
      body: {
        roomId,
        hostPeerId,
        guestPeerId,
        playerId: 'online-1',
        roomPhase: 'lobby',
        iceServers,
      },
    })
    expect(host.messages.at(-1)).toMatchObject({
      type: 'signaling.peer-joined',
      body: {
        guestPeerId,
        browserSessionId: guestBrowserSessionId,
        playerId: 'online-1',
      },
    })

    const otherGuest = pendingSocket('join', otherPeerId)
    room = makeRoom(result.metadata, [host, guest, otherGuest])
    result = await room.handleMessage(otherGuest, clientMessage('signaling.join-room', roomId, preSender('guest'), {
      roomId,
      browserSessionId: otherBrowserSessionId,
    }))

    expect(result.metadata?.guests).toEqual([
      { peerId: guestPeerId, browserSessionId: guestBrowserSessionId, playerId: 'online-1' },
      { peerId: otherPeerId, browserSessionId: otherBrowserSessionId, playerId: 'online-2' },
    ])
    expect(otherGuest.messages.at(-1)).toMatchObject({
      type: 'signaling.join-accepted',
      body: {
        guestPeerId: otherPeerId,
        playerId: 'online-2',
      },
    })
  })

  it('rejects room-not-found, duplicate browser, match-started, and host-left joins', async () => {
    const missingGuest = pendingSocket('join', guestPeerId)
    await makeRoom(null, [missingGuest]).handleMessage(missingGuest, joinMessage(guestBrowserSessionId))
    expect(missingGuest.messages.at(-1)).toMatchObject({
      type: 'signaling.join-rejected',
      body: { reason: 'room-not-found' },
    })

    const host = acceptedSocket('host', hostPeerId, hostBrowserSessionId)
    const guest = acceptedSocket('guest', guestPeerId, guestBrowserSessionId)
    const duplicate = pendingSocket('join', otherPeerId)
    await makeRoom(openMetadata(), [host, guest, duplicate]).handleMessage(duplicate, joinMessage(guestBrowserSessionId))
    expect(duplicate.messages.at(-1)).toMatchObject({
      type: 'signaling.join-rejected',
      body: { reason: 'duplicate-join' },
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
    expect(result.metadata).toMatchObject({
      phase: 'closing',
      hostPeerId,
      hostBrowserSessionId,
    })
  })

  it('validates messages without mutating room state', async () => {
    const host = acceptedSocket('host', hostPeerId, hostBrowserSessionId)
    const before = {
      ...openMetadata(),
      guests: [],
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

  it('cleans up guest disconnects and suspends accidental host disconnects', () => {
    const host = acceptedSocket('host', hostPeerId, hostBrowserSessionId)
    const guest = acceptedSocket('guest', guestPeerId, guestBrowserSessionId)
    let result = makeRoom(openMetadata(), [host, guest]).handleSocketClose(guest)

    expect(result.metadata?.guests).toEqual([])
    expect(host.messages.at(-1)).toMatchObject({
      type: 'signaling.peer-left',
      body: { peerId: guestPeerId, playerId: 'online-1', reason: 'disconnected' },
    })

    const host2 = acceptedSocket('host', hostPeerId, hostBrowserSessionId)
    const guest2 = acceptedSocket('guest', guestPeerId, guestBrowserSessionId)
    result = makeRoom(openMetadata(), [host2, guest2]).handleSocketClose(host2)

    expect(result.metadata).toMatchObject({
      phase: 'closing',
      hostPeerId,
      hostBrowserSessionId,
      guests: [
        { peerId: guestPeerId, browserSessionId: guestBrowserSessionId, playerId: 'online-1' },
      ],
    })
    expect(guest2.messages).toHaveLength(0)
    expect(guest2.closed).toBeNull()
  })

  it('resumes suspended rooms only for the original host browser session', async () => {
    const originalHost = acceptedSocket('host', hostPeerId, hostBrowserSessionId)
    const suspended = makeRoom(openMetadata(), [originalHost]).handleSocketClose(originalHost).metadata
    expect(suspended).toMatchObject({ phase: 'closing' })

    const wrongHost = pendingSocket('create', otherPeerId)
    let result = await makeRoom(suspended, [wrongHost]).handleMessage(wrongHost, clientMessage('signaling.create-room', null, preSender('host'), {
      browserSessionId: otherBrowserSessionId,
    }))

    expect(result.metadata).toEqual(suspended)
    expect(wrongHost.messages.at(-1)).toMatchObject({
      type: 'signaling.error',
      body: { reason: 'invalid-room' },
    })

    const resumedHost = pendingSocket('create', otherPeerId)
    result = await makeRoom(suspended, [resumedHost]).handleMessage(resumedHost, clientMessage('signaling.create-room', null, preSender('host'), {
      browserSessionId: hostBrowserSessionId,
    }))

    expect(result.metadata).toMatchObject({
      phase: 'lobby',
      hostPeerId,
      hostBrowserSessionId,
    })
    expect(resumedHost.attachment).toMatchObject({
      accepted: true,
      role: 'host',
      peerId: hostPeerId,
      browserSessionId: hostBrowserSessionId,
    })
    expect(resumedHost.messages.at(0)).toMatchObject({
      type: 'signaling.room-created',
      body: { roomId, hostPeerId },
    })
  })

  it('promotes the first guest only when the lobby host intentionally leaves', async () => {
    const host = acceptedSocket('host', hostPeerId, hostBrowserSessionId)
    const guest = acceptedSocket('guest', guestPeerId, guestBrowserSessionId)
    const otherGuest = acceptedSocket('guest', otherPeerId, otherBrowserSessionId)
    otherGuest.attachment.playerId = 'online-2'
    const metadata: RoomMetadata = {
      ...openMetadata(),
      guests: [
        { peerId: guestPeerId, browserSessionId: guestBrowserSessionId, playerId: 'online-1' },
        { peerId: otherPeerId, browserSessionId: otherBrowserSessionId, playerId: 'online-2' },
      ],
      nextGuestNumber: 3,
    }

    const result = await makeRoom(metadata, [host, guest, otherGuest]).handleMessage(host, clientMessage('signaling.leave-room', roomId, senderFor(host), {
      reason: 'left',
    }))

    expect(result.metadata).toMatchObject({
      phase: 'closing',
      hostPeerId: guestPeerId,
      hostBrowserSessionId: guestBrowserSessionId,
      guests: [
        { peerId: otherPeerId, browserSessionId: otherBrowserSessionId, playerId: 'online-2' },
      ],
    })
    expect(guest.messages.at(-1)).toMatchObject({
      type: 'signaling.host-promoted',
      body: { roomId },
    })
    expect(guest.closed).toMatchObject({ code: 1000, reason: 'host-promoted' })
    expect(otherGuest.messages.at(-1)).toMatchObject({
      type: 'signaling.host-changed',
      body: { hostPeerId: guestPeerId, iceServers },
    })
    expect(host.closed).toMatchObject({ code: 1000, reason: 'left' })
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

})

function makeRoom(
  metadata: RoomMetadata | null,
  sockets: FakeSocket[],
): RoomSignalingCoordinator {
  const records: RoomSocketRecord[] = sockets.map(socket => ({
    socket,
    attachment: socket.attachment,
    persistAttachment: attachment => {
      socket.attachment = attachment
    },
  }))
  return new RoomSignalingCoordinator(roomId, metadata, records)
}

function pendingSocket(intent: ConnectionIntent, peerId: string): FakeSocket {
  return new FakeSocket({
    roomId,
    peerId,
    accepted: false,
    intent,
    role: null,
    playerId: null,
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
    playerId: role === 'host' ? null : 'online-1',
    browserSessionId,
  })
}

function openMetadata(): RoomMetadata {
  return {
    roomId,
    phase: 'lobby',
    hostPeerId,
    hostBrowserSessionId,
    guests: [
      { peerId: guestPeerId, browserSessionId: guestBrowserSessionId, playerId: 'online-1' },
    ],
    nextGuestNumber: 2,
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
    playerId: null,
  }
}

function senderFor(socket: FakeSocket): MessageSender {
  return {
    role: socket.attachment.role ?? 'guest',
    peerId: socket.attachment.peerId,
    playerId: socket.attachment.playerId,
  }
}
