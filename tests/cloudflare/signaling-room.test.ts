import { env } from 'cloudflare:workers'
import {
  evictDurableObject,
  reset,
  runDurableObjectAlarm,
  runInDurableObject,
  SELF,
} from 'cloudflare:test'
import { afterEach, describe, expect, it } from 'vitest'

import type { SignalingEnvelope } from '../../server/cloudflare/protocol'

interface ConnectedPeer {
  socket: WebSocket
  roomId: string
  peerId: string
  playerId: string
  browserSessionId: string
}

afterEach(async () => {
  await reset()
})

describe('Cloudflare signaling room', () => {
  it('rejects non-WebSocket, unknown-query, and duplicate-room routing before object creation', async () => {
    expect((await SELF.fetch('https://example.com/api/signaling')).status).toBe(426)
    expect((await SELF.fetch('https://example.com/api/signaling?extra=1', {
      headers: { Upgrade: 'websocket' },
    })).status).toBe(400)
    expect((await SELF.fetch('https://example.com/api/signaling?roomId=aaaaaaaaaaaaaaaaaaaaaa&roomId=bbbbbbbbbbbbbbbbbbbbbb', {
      headers: { Upgrade: 'websocket' },
    })).status).toBe(400)
  })

  it('creates, joins, hibernates, and relays SDP/ICE without structural writes', async () => {
    const host = await createRoom()
    const guest = await joinRoom(host.roomId)
    const stub = env.SIGNALING_ROOMS.getByName(host.roomId)

    expect(await revision(stub)).toBe(2)
    await evictDurableObject(stub)

    const offer = envelope('signal.offer', host.roomId, host, {
      targetPeerId: guest.peerId,
      description: { type: 'offer', sdp: 'v=0\r\n' },
    })
    host.socket.send(JSON.stringify(offer))
    expect(await nextEnvelope(guest.socket)).toEqual(offer)

    const candidate = envelope('signal.candidate', host.roomId, host, {
      targetPeerId: guest.peerId,
      candidate: {
        candidate: 'candidate:1 1 udp 1 192.0.2.1 5000 typ host',
        sdpMid: '0',
        sdpMLineIndex: 0,
        usernameFragment: null,
      },
    })
    host.socket.send(JSON.stringify(candidate))
    expect(await nextEnvelope(guest.socket)).toEqual(candidate)
    const ready = envelope('signal.ready', host.roomId, host, {
      targetPeerId: guest.peerId,
    })
    host.socket.send(JSON.stringify(ready))
    expect(await nextEnvelope(guest.socket)).toEqual(ready)
    expect(await revision(stub)).toBe(2)
  })

  it('rejects unknown fields, oversized messages, replays, and unauthorized targets before room mutation', async () => {
    const host = await createRoom()
    const guest = await joinRoom(host.roomId)
    const stub = env.SIGNALING_ROOMS.getByName(host.roomId)
    const startingRevision = await revision(stub)

    host.socket.send(JSON.stringify({
      ...envelope('room.lock', host.roomId, host, {}),
      extra: true,
    }))
    expect((await nextEnvelope(host.socket)).body).toMatchObject({ code: 'unknown-field' })

    const replay = envelope('signal.offer', host.roomId, host, {
      targetPeerId: guest.peerId,
      description: { type: 'offer', sdp: 'v=0' },
    })
    host.socket.send(JSON.stringify(replay))
    await nextEnvelope(guest.socket)
    host.socket.send(JSON.stringify(replay))
    expect((await nextEnvelope(host.socket)).body).toMatchObject({ code: 'duplicate-message' })

    const unauthorized = envelope('signal.offer', host.roomId, guest, {
      targetPeerId: host.peerId,
      description: { type: 'offer', sdp: 'v=0' },
    })
    guest.socket.send(JSON.stringify(unauthorized))
    expect((await nextEnvelope(guest.socket)).body).toMatchObject({ code: 'not-authorized' })

    host.socket.send(JSON.stringify({
      ...envelope('signal.offer', host.roomId, host, {
        targetPeerId: guest.peerId,
        description: { type: 'offer', sdp: 'x'.repeat(70_000) },
      }),
    }))
    expect((await nextEnvelope(host.socket)).body).toMatchObject({ code: 'message-too-large' })

    expect(await revision(stub)).toBe(startingRevision)
  })

  it('rejects gameplay traffic before relay, storage, or room lifecycle mutation', async () => {
    const host = await createRoom()
    await joinRoom(host.roomId)
    const stub = env.SIGNALING_ROOMS.getByName(host.roomId)
    const startingRevision = await revision(stub)

    host.socket.send(JSON.stringify(envelope('control.pause', host.roomId, host, { sequence: '1' })))
    expect((await nextEnvelope(host.socket)).body).toMatchObject({ code: 'unknown-message' })
    expect(await revision(stub)).toBe(startingRevision)
    expect(await roomPhase(stub)).toBe('lobby')
  })

  it('counts malformed, binary, and oversized frames and closes a flooding socket at the rate boundary', async () => {
    const host = await createRoom()
    const closed = socketClosed(host.socket)
    host.socket.send(new Uint8Array([1, 2, 3]).buffer)
    host.socket.send('x'.repeat(70_000))
    for (let index = 0; index < 30; index += 1) host.socket.send('{')
    expect(await closed).toBe(4008)
  })

  it('rejects duplicate browser sessions and joins after the room starts', async () => {
    const host = await createRoom()
    const duplicate = await openSocket(host.roomId)
    duplicate.send(JSON.stringify(pendingEnvelope('room.join', host.roomId, 'guest', {
      browserSessionId: host.browserSessionId,
    })))
    expect((await nextEnvelope(duplicate)).body).toEqual({ reason: 'duplicate-session' })

    host.socket.send(JSON.stringify(envelope('room.lock', host.roomId, host, {})))
    expect((await nextEnvelope(host.socket)).body).toEqual({ phase: 'running' })
    const late = await openSocket(host.roomId)
    late.send(JSON.stringify(pendingEnvelope('room.join', host.roomId, 'guest', {
      browserSessionId: crypto.randomUUID(),
    })))
    expect((await nextEnvelope(late)).body).toEqual({ reason: 'room-running' })
  })

  it('recovers a lobby host with the same session and clears the alarm', async () => {
    const host = await createRoom()
    const guest = await joinRoom(host.roomId)
    const stub = env.SIGNALING_ROOMS.getByName(host.roomId)
    host.socket.close(1001, 'network lost')
    expect((await nextEnvelope(guest.socket)).type).toBe('room.hostRecovering')
    expect(await runInDurableObject(stub, (_instance, state) => state.storage.getAlarm())).not.toBeNull()
    const recoveryDelay = await runInDurableObject(stub, (_instance, state) => Number(
      state.storage.sql.exec('SELECT recovery_deadline FROM room').toArray()[0]?.recovery_deadline,
    )) - Date.now()
    expect(recoveryDelay).toBeGreaterThan(59_000)
    expect(recoveryDelay).toBeLessThanOrEqual(60_000)

    const resumedSocket = await openSocket(host.roomId)
    resumedSocket.send(JSON.stringify(pendingEnvelope('room.resume', host.roomId, 'host', {
      browserSessionId: host.browserSessionId,
    })))
    const resumed = await nextEnvelope(resumedSocket)
    expect(resumed.type).toBe('room.resumed')
    expect((resumed.body as { peerId: string }).peerId).toBe(host.peerId)
    expect(await runInDurableObject(stub, (_instance, state) => state.storage.getAlarm())).toBeNull()
  })

  it('deletes a room when the host recovery alarm expires', async () => {
    const host = await createRoom()
    const guest = await joinRoom(host.roomId)
    const stub = env.SIGNALING_ROOMS.getByName(host.roomId)
    host.socket.close(1001, 'network lost')
    await nextEnvelope(guest.socket)
    await runInDurableObject(stub, (_instance, state) => {
      state.storage.sql.exec('UPDATE room SET recovery_deadline = 0')
    })
    expect(await runDurableObjectAlarm(stub)).toBe(true)
    expect(await roomCount(stub)).toBe(0)
  })

  it('promotes the first accepted guest on intentional lobby leave', async () => {
    const host = await createRoom()
    const first = await joinRoom(host.roomId)
    await joinRoom(host.roomId)
    host.socket.send(JSON.stringify(envelope('room.leave', host.roomId, host, {})))
    const promoted = await waitForType(first.socket, 'room.hostPromoted')
    expect(promoted.body).toEqual({ peerId: first.peerId, playerId: first.playerId })
    const stub = env.SIGNALING_ROOMS.getByName(host.roomId)
    expect(await runInDurableObject(stub, (_instance, state) => (
      state.storage.sql.exec('SELECT host_peer_id FROM room').toArray()[0]?.host_peer_id
    ))).toBe(first.peerId)
  })

  it('ends a running room on host loss and deletes an empty lobby immediately', async () => {
    const host = await createRoom()
    const guest = await joinRoom(host.roomId)
    const stub = env.SIGNALING_ROOMS.getByName(host.roomId)
    host.socket.send(JSON.stringify(envelope('room.lock', host.roomId, host, {})))
    await waitForType(guest.socket, 'room.phase')
    host.socket.close(1001, 'network lost')
    expect((await waitForType(guest.socket, 'room.ended')).body).toEqual({ reason: 'host-lost' })
    expect(await roomCount(stub)).toBe(0)

    const emptyHost = await createRoom()
    const emptyStub = env.SIGNALING_ROOMS.getByName(emptyHost.roomId)
    emptyHost.socket.send(JSON.stringify(envelope('room.leave', emptyHost.roomId, emptyHost, {})))
    await eventually(async () => (await roomCount(emptyStub)) === 0)
    expect(await roomCount(emptyStub)).toBe(0)
  })
})

async function createRoom(): Promise<ConnectedPeer> {
  const browserSessionId = crypto.randomUUID()
  const socket = await openSocket()
  socket.send(JSON.stringify(pendingEnvelope('room.create', null, 'host', { browserSessionId })))
  const created = await nextEnvelope(socket)
  expect(created.type).toBe('room.created')
  const body = created.body as { roomId: string, peerId: string, playerId: string }
  return { socket, browserSessionId, ...body }
}

async function joinRoom(roomId: string, browserSessionId = crypto.randomUUID()): Promise<ConnectedPeer> {
  const socket = await openSocket(roomId)
  socket.send(JSON.stringify(pendingEnvelope('room.join', roomId, 'guest', { browserSessionId })))
  const joined = await nextEnvelope(socket)
  expect(joined.type).toBe('room.joinAccepted')
  const body = joined.body as { peerId: string, playerId: string }
  return { socket, roomId, browserSessionId, ...body }
}

async function openSocket(roomId?: string): Promise<WebSocket> {
  const suffix = roomId ? `?roomId=${roomId}` : ''
  const response = await SELF.fetch(`https://example.com/api/signaling${suffix}`, {
    headers: { Upgrade: 'websocket' },
  })
  expect(response.status).toBe(101)
  expect(response.webSocket).not.toBeNull()
  const socket = response.webSocket!
  socket.accept()
  return socket
}

function pendingEnvelope(type: string, roomId: string | null, role: 'host' | 'guest', body: unknown) {
  return {
    protocolVersion: 1,
    type,
    messageId: crypto.randomUUID(),
    roomId,
    sender: { role, peerId: null, playerId: null },
    body,
  }
}

function envelope(type: string, roomId: string, peer: ConnectedPeer, body: unknown) {
  return {
    protocolVersion: 1,
    type,
    messageId: crypto.randomUUID(),
    roomId,
    sender: {
      role: peer.playerId === 'player-1' ? 'host' : 'guest',
      peerId: peer.peerId,
      playerId: peer.playerId,
    },
    body,
  }
}

function nextEnvelope(socket: WebSocket): Promise<SignalingEnvelope> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Timed out waiting for signaling message.')), 2_000)
    socket.addEventListener('message', (event) => {
      clearTimeout(timeout)
      resolve(JSON.parse(String(event.data)) as SignalingEnvelope)
    }, { once: true })
  })
}

function socketClosed(socket: WebSocket): Promise<number> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Timed out waiting for signaling close.')), 2_000)
    socket.addEventListener('close', (event) => {
      clearTimeout(timeout)
      resolve(event.code)
    }, { once: true })
  })
}

async function waitForType(socket: WebSocket, type: string): Promise<SignalingEnvelope> {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const message = await nextEnvelope(socket)
    if (message.type === type) return message
  }
  throw new Error(`Timed out waiting for ${type}.`)
}

function revision(stub: DurableObjectStub): Promise<number | undefined> {
  return runInDurableObject(stub, (_instance, state) => (
    state.storage.sql.exec('SELECT revision FROM room').toArray()[0]?.revision as number | undefined
  ))
}

function roomPhase(stub: DurableObjectStub): Promise<string | undefined> {
  return runInDurableObject(stub, (_instance, state) => (
    state.storage.sql.exec('SELECT phase FROM room').toArray()[0]?.phase as string | undefined
  ))
}

function roomCount(stub: DurableObjectStub): Promise<number> {
  return runInDurableObject(stub, (_instance, state) => Number(
    state.storage.sql.exec('SELECT COUNT(*) AS count FROM room').toArray()[0]?.count ?? 0,
  ))
}

async function eventually(predicate: () => Promise<boolean>): Promise<void> {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (await predicate()) return
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  throw new Error('Condition was not reached.')
}
