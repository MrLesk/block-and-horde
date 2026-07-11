import { DurableObject } from 'cloudflare:workers'

import type { CloudflareEnv, RoomPhase, SocketAttachment } from './env'
import {
  hostRecoveryMilliseconds,
  isBrowserSessionId,
  isPeerId,
  isPlayerId,
  maximumSignalingBufferedBytes,
  maximumSignalingMessagesPerWindow,
  parseClientEnvelope,
  randomToken,
  signalingEnvelope,
  signalingRateWindowMilliseconds,
  SignalingProtocolError,
  stunIceServers,
  type ClientSignalingMessage,
  type SignalingEnvelope,
} from './protocol'

interface RoomRow {
  room_id: string
  phase: RoomPhase
  host_peer_id: string
  host_player_id: string
  host_browser_session_id: string
  next_player_number: number
  recovery_deadline: number | null
  revision: number
}

interface MemberRow {
  peer_id: string
  player_id: string
  browser_session_id: string
  player_number: number
}

export class RoomSignalingDurableObject extends DurableObject<CloudflareEnv> {
  constructor(ctx: DurableObjectState, env: CloudflareEnv) {
    super(ctx, env)
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS room (
          room_id TEXT PRIMARY KEY,
          phase TEXT NOT NULL CHECK (phase IN ('lobby', 'running')),
          host_peer_id TEXT NOT NULL,
          host_player_id TEXT NOT NULL,
          host_browser_session_id TEXT NOT NULL,
          next_player_number INTEGER NOT NULL,
          recovery_deadline INTEGER,
          revision INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS members (
          peer_id TEXT PRIMARY KEY,
          player_id TEXT NOT NULL UNIQUE,
          browser_session_id TEXT NOT NULL UNIQUE,
          player_number INTEGER NOT NULL UNIQUE
        );
      `)
    })
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('WebSocket required.', { status: 426 })
    }
    const roomId = request.headers.get('x-block-and-horde-room-id')
    const admission = request.headers.get('x-block-and-horde-admission')
    if (!roomId || (admission !== 'create' && admission !== 'join')) {
      return new Response('Invalid room routing.', { status: 400 })
    }

    const pair = new WebSocketPair()
    const client = pair[0]
    const server = pair[1]
    const attachment: SocketAttachment = {
      roomId,
      admission,
      role: 'pending',
      peerId: null,
      playerId: null,
      browserSessionId: null,
      rateWindowStartedAt: Date.now(),
      rateCount: 0,
      recentMessageIds: [],
    }
    server.serializeAttachment(attachment)
    this.ctx.acceptWebSocket(server)
    return new Response(null, { status: 101, webSocket: client })
  }

  async webSocketMessage(socket: WebSocket, rawMessage: string | ArrayBuffer): Promise<void> {
    const attachment = this.attachment(socket)
    try {
      this.consumeRate(attachment)
      socket.serializeAttachment(attachment)
      const message = parseClientEnvelope(rawMessage)
      this.validateReplay(attachment, message.messageId)
      socket.serializeAttachment(attachment)
      if (attachment.role === 'pending') {
        await this.admit(socket, attachment, message)
        return
      }
      this.validateAdmittedSender(attachment, message)
      await this.handleAdmitted(socket, attachment, message, rawMessage as string)
    } catch (error) {
      const protocolError = error instanceof SignalingProtocolError
        ? error
        : new SignalingProtocolError('signaling-failed', 'The signaling request could not be completed.')
      this.send(socket, 'protocol.error', attachment.roomId, {
        code: protocolError.code,
        message: protocolError.message,
      })
      if (protocolError.code === 'rate-limited') {
        socket.close(4008, 'Signaling rate exceeded')
      }
    } finally {
      socket.serializeAttachment(attachment)
    }
  }

  async webSocketClose(socket: WebSocket, _code: number, _reason: string): Promise<void> {
    const attachment = this.attachment(socket)
    if (attachment.role === 'host') {
      await this.hostDisconnected(attachment)
    } else if (attachment.role === 'guest') {
      this.removeGuest(attachment.peerId!, attachment.roomId)
    }
  }

  async webSocketError(socket: WebSocket): Promise<void> {
    const attachment = this.attachment(socket)
    if (attachment.role === 'host') {
      await this.hostDisconnected(attachment)
    } else if (attachment.role === 'guest') {
      this.removeGuest(attachment.peerId!, attachment.roomId)
    }
  }

  async alarm(): Promise<void> {
    const room = this.room()
    if (!room || room.recovery_deadline === null || room.recovery_deadline > Date.now()) return
    this.broadcast('room.ended', room.room_id, { reason: 'host-left' })
    await this.deleteRoom()
    this.closeAll(4001, 'Room ended')
  }

  private async admit(
    socket: WebSocket,
    attachment: SocketAttachment,
    message: ClientSignalingMessage,
  ): Promise<void> {
    if (attachment.admission === 'create') {
      if (message.type !== 'room.create' || message.roomId !== null
        || message.sender.role !== 'host' || message.sender.peerId !== null || message.sender.playerId !== null) {
        throw new SignalingProtocolError('invalid-admission', 'This connection cannot create that room.')
      }
      const browserSessionId = this.browserSessionId(message)
      if (this.room()) {
        return this.reject(socket, attachment.roomId, 'room-exists')
      }
      const peerId = `peer-${randomToken(12)}`
      const playerId = 'player-1'
      this.ctx.storage.sql.exec(
        `INSERT INTO room (
          room_id, phase, host_peer_id, host_player_id, host_browser_session_id,
          next_player_number, recovery_deadline, revision
        ) VALUES (?, 'lobby', ?, ?, ?, 2, NULL, 1)`,
        attachment.roomId,
        peerId,
        playerId,
        browserSessionId,
      )
      this.acceptAttachment(socket, attachment, 'host', peerId, playerId, browserSessionId)
      this.send(socket, 'room.created', attachment.roomId, {
        roomId: attachment.roomId,
        peerId,
        playerId,
        phase: 'lobby',
        iceServers: stunIceServers,
      })
      return
    }

    if (message.roomId !== attachment.roomId
      || message.sender.peerId !== null || message.sender.playerId !== null) {
      throw new SignalingProtocolError('invalid-admission', 'This connection cannot join that room.')
    }
    if (message.type === 'room.resume' && message.sender.role === 'host') {
      await this.resumeHost(socket, attachment, this.browserSessionId(message))
      return
    }
    if (message.type !== 'room.join' || message.sender.role !== 'guest') {
      throw new SignalingProtocolError('invalid-admission', 'This connection cannot join that room.')
    }
    this.joinGuest(socket, attachment, this.browserSessionId(message))
  }

  private joinGuest(socket: WebSocket, attachment: SocketAttachment, browserSessionId: string): void {
    const room = this.room()
    if (!room) return this.reject(socket, attachment.roomId, 'room-not-found')
    if (room.phase === 'running') return this.reject(socket, attachment.roomId, 'room-running')
    if (room.recovery_deadline !== null) return this.reject(socket, attachment.roomId, 'host-recovering')
    if (room.host_browser_session_id === browserSessionId || this.memberBySession(browserSessionId)) {
      return this.reject(socket, attachment.roomId, 'duplicate-session')
    }

    const playerNumber = room.next_player_number
    const peerId = `peer-${randomToken(12)}`
    const playerId = `player-${playerNumber}`
    this.ctx.storage.transactionSync(() => {
      this.ctx.storage.sql.exec(
        'INSERT INTO members (peer_id, player_id, browser_session_id, player_number) VALUES (?, ?, ?, ?)',
        peerId,
        playerId,
        browserSessionId,
        playerNumber,
      )
      this.ctx.storage.sql.exec(
        'UPDATE room SET next_player_number = ?, revision = revision + 1 WHERE room_id = ?',
        playerNumber + 1,
        room.room_id,
      )
    })
    this.acceptAttachment(socket, attachment, 'guest', peerId, playerId, browserSessionId)
    const peers = [
      { peerId: room.host_peer_id, playerId: room.host_player_id, role: 'host' },
      ...this.members().filter(member => member.peer_id !== peerId).map(member => ({
        peerId: member.peer_id,
        playerId: member.player_id,
        role: 'guest',
      })),
    ]
    this.send(socket, 'room.joinAccepted', room.room_id, {
      roomId: room.room_id,
      peerId,
      playerId,
      hostPeerId: room.host_peer_id,
      phase: room.phase,
      peers,
      iceServers: stunIceServers,
    })
    this.broadcast('room.peerJoined', room.room_id, { peerId, playerId, role: 'guest' }, peerId)
  }

  private async resumeHost(
    socket: WebSocket,
    attachment: SocketAttachment,
    browserSessionId: string,
  ): Promise<void> {
    const room = this.room()
    if (!room || room.phase !== 'lobby' || room.recovery_deadline === null
      || room.recovery_deadline < Date.now() || room.host_browser_session_id !== browserSessionId) {
      return this.reject(socket, attachment.roomId, 'resume-unavailable')
    }
    this.ctx.storage.sql.exec(
      'UPDATE room SET recovery_deadline = NULL, revision = revision + 1 WHERE room_id = ?',
      room.room_id,
    )
    await this.ctx.storage.deleteAlarm()
    this.acceptAttachment(
      socket,
      attachment,
      'host',
      room.host_peer_id,
      room.host_player_id,
      browserSessionId,
    )
    this.send(socket, 'room.resumed', room.room_id, {
      roomId: room.room_id,
      peerId: room.host_peer_id,
      playerId: room.host_player_id,
      phase: 'lobby',
      peers: this.members().map(member => ({ peerId: member.peer_id, playerId: member.player_id })),
      iceServers: stunIceServers,
    })
    this.broadcast('room.hostChanged', room.room_id, {
      peerId: room.host_peer_id,
      playerId: room.host_player_id,
    }, room.host_peer_id)
  }

  private async handleAdmitted(
    socket: WebSocket,
    attachment: SocketAttachment,
    message: ClientSignalingMessage,
    rawMessage: string,
  ): Promise<void> {
    if (message.type.startsWith('signal.')) {
      this.relay(attachment, message, rawMessage)
      return
    }
    if (message.type === 'room.leave') {
      attachment.role = 'pending'
      if (this.room()?.phase === 'running' && attachment.peerId === this.room()?.host_peer_id) {
        await this.endRunningRoom('host-left')
      } else if (attachment.peerId === this.room()?.host_peer_id) {
        await this.promoteOrDelete()
      } else {
        this.removeGuest(attachment.peerId!, attachment.roomId)
      }
      socket.close(1000, 'Left room')
      return
    }
    const room = this.room()
    if (!room || attachment.role !== 'host' || attachment.peerId !== room.host_peer_id) {
      throw new SignalingProtocolError('not-authorized', 'Only the host can change the room.')
    }
    if (message.type === 'room.lock') {
      if (room.phase !== 'lobby') throw new SignalingProtocolError('invalid-phase', 'The room is not in the lobby.')
      this.setPhase(room.room_id, 'running')
      this.broadcast('room.phase', room.room_id, { phase: 'running' })
      return
    }
    if (message.type === 'room.returnToLobby') {
      if (room.phase !== 'running') throw new SignalingProtocolError('invalid-phase', 'The room is not running.')
      this.setPhase(room.room_id, 'lobby')
      this.broadcast('room.phase', room.room_id, { phase: 'lobby' })
      return
    }
    throw new SignalingProtocolError('invalid-lifecycle', 'That room action is not available.')
  }

  private relay(attachment: SocketAttachment, message: ClientSignalingMessage, rawMessage: string): void {
    if (!('targetPeerId' in message.body)) {
      throw new SignalingProtocolError('invalid-target', 'The signaling target is missing.')
    }
    const targetPeerId = message.body.targetPeerId
    const room = this.room()
    if (!room) throw new SignalingProtocolError('room-not-found', 'The room no longer exists.')
    const senderIsHost = attachment.peerId === room.host_peer_id
    if (((message.type === 'signal.offer' || message.type === 'signal.ready') && !senderIsHost)
      || (message.type === 'signal.answer' && senderIsHost)
      || (senderIsHost && !this.member(targetPeerId))
      || (!senderIsHost && targetPeerId !== room.host_peer_id)) {
      throw new SignalingProtocolError('not-authorized', 'That peer cannot receive this signaling message.')
    }
    const target = this.socketForPeer(targetPeerId)
    if (!target) throw new SignalingProtocolError('peer-not-connected', 'That peer is not connected.')
    this.sendRaw(target, rawMessage)
  }

  private validateAdmittedSender(attachment: SocketAttachment, message: ClientSignalingMessage): void {
    if (message.roomId !== attachment.roomId
      || message.sender.role !== attachment.role
      || message.sender.peerId !== attachment.peerId
      || message.sender.playerId !== attachment.playerId) {
      throw new SignalingProtocolError('sender-mismatch', 'The signaling sender is not authorized.')
    }
  }

  private consumeRate(attachment: SocketAttachment): void {
    const now = Date.now()
    if (now - attachment.rateWindowStartedAt >= signalingRateWindowMilliseconds) {
      attachment.rateWindowStartedAt = now
      attachment.rateCount = 0
    }
    attachment.rateCount += 1
    if (attachment.rateCount > maximumSignalingMessagesPerWindow) {
      throw new SignalingProtocolError('rate-limited', 'Too many signaling messages were sent.')
    }
  }

  private validateReplay(attachment: SocketAttachment, messageId: string): void {
    if (attachment.recentMessageIds.includes(messageId)) {
      throw new SignalingProtocolError('duplicate-message', 'That signaling message was already received.')
    }
    attachment.recentMessageIds.push(messageId)
    if (attachment.recentMessageIds.length > maximumSignalingMessagesPerWindow) {
      attachment.recentMessageIds.shift()
    }
  }

  private async hostDisconnected(attachment: SocketAttachment): Promise<void> {
    const room = this.room()
    if (!room || room.host_peer_id !== attachment.peerId) return
    if (room.phase === 'running') {
      await this.endRunningRoom('host-lost')
      return
    }
    if (room.recovery_deadline !== null) return
    const deadline = Date.now() + hostRecoveryMilliseconds
    this.ctx.storage.sql.exec(
      'UPDATE room SET recovery_deadline = ?, revision = revision + 1 WHERE room_id = ?',
      deadline,
      room.room_id,
    )
    await this.ctx.storage.setAlarm(deadline)
    this.broadcast('room.hostRecovering', room.room_id, { deadline })
  }

  private async promoteOrDelete(): Promise<void> {
    const room = this.room()
    if (!room) return
    const promoted = this.members()[0]
    if (!promoted) {
      await this.deleteRoom()
      return
    }
    this.ctx.storage.transactionSync(() => {
      this.ctx.storage.sql.exec('DELETE FROM members WHERE peer_id = ?', promoted.peer_id)
      this.ctx.storage.sql.exec(
        `UPDATE room SET host_peer_id = ?, host_player_id = ?, host_browser_session_id = ?,
         recovery_deadline = NULL, revision = revision + 1 WHERE room_id = ?`,
        promoted.peer_id,
        promoted.player_id,
        promoted.browser_session_id,
        room.room_id,
      )
    })
    await this.ctx.storage.deleteAlarm()
    const promotedSocket = this.socketForPeer(promoted.peer_id)
    if (promotedSocket) {
      const attachment = this.attachment(promotedSocket)
      attachment.role = 'host'
      promotedSocket.serializeAttachment(attachment)
    }
    this.broadcast('room.hostPromoted', room.room_id, {
      peerId: promoted.peer_id,
      playerId: promoted.player_id,
    })
  }

  private removeGuest(peerId: string, roomId: string): void {
    if (!this.member(peerId)) return
    this.ctx.storage.transactionSync(() => {
      this.ctx.storage.sql.exec('DELETE FROM members WHERE peer_id = ?', peerId)
      this.ctx.storage.sql.exec('UPDATE room SET revision = revision + 1 WHERE room_id = ?', roomId)
    })
    this.broadcast('room.peerLeft', roomId, { peerId })
  }

  private async endRunningRoom(reason: string): Promise<void> {
    const room = this.room()
    if (!room) return
    this.broadcast('room.ended', room.room_id, { reason })
    await this.deleteRoom()
    this.closeAll(4001, 'Room ended')
  }

  private async deleteRoom(): Promise<void> {
    this.ctx.storage.transactionSync(() => {
      this.ctx.storage.sql.exec('DELETE FROM members')
      this.ctx.storage.sql.exec('DELETE FROM room')
    })
    await this.ctx.storage.deleteAlarm()
  }

  private setPhase(roomId: string, phase: RoomPhase): void {
    this.ctx.storage.sql.exec(
      'UPDATE room SET phase = ?, revision = revision + 1 WHERE room_id = ?',
      phase,
      roomId,
    )
  }

  private room(): RoomRow | undefined {
    return this.ctx.storage.sql.exec('SELECT * FROM room LIMIT 1').toArray()[0] as unknown as RoomRow | undefined
  }

  private members(): MemberRow[] {
    return this.ctx.storage.sql.exec('SELECT * FROM members ORDER BY player_number').toArray() as unknown as MemberRow[]
  }

  private member(peerId: string): MemberRow | undefined {
    return this.ctx.storage.sql.exec('SELECT * FROM members WHERE peer_id = ?', peerId).toArray()[0] as unknown as MemberRow | undefined
  }

  private memberBySession(browserSessionId: string): MemberRow | undefined {
    return this.ctx.storage.sql.exec(
      'SELECT * FROM members WHERE browser_session_id = ?',
      browserSessionId,
    ).toArray()[0] as unknown as MemberRow | undefined
  }

  private browserSessionId(message: ClientSignalingMessage): string {
    const value = 'browserSessionId' in message.body ? message.body.browserSessionId : undefined
    if (!isBrowserSessionId(value)) {
      throw new SignalingProtocolError('invalid-session', 'The browser session is not valid.')
    }
    return value
  }

  private acceptAttachment(
    socket: WebSocket,
    attachment: SocketAttachment,
    role: 'host' | 'guest',
    peerId: string,
    playerId: string,
    browserSessionId: string,
  ): void {
    attachment.role = role
    attachment.peerId = peerId
    attachment.playerId = playerId
    attachment.browserSessionId = browserSessionId
    socket.serializeAttachment(attachment)
  }

  private attachment(socket: WebSocket): SocketAttachment {
    const value = socket.deserializeAttachment() as Partial<SocketAttachment> | null
    if (!value || typeof value.roomId !== 'string'
      || (value.admission !== 'create' && value.admission !== 'join')
      || (value.role !== 'pending' && value.role !== 'host' && value.role !== 'guest')
      || !Array.isArray(value.recentMessageIds)) {
      throw new SignalingProtocolError('invalid-socket', 'The signaling connection state is invalid.')
    }
    if (value.role !== 'pending'
      && (!isPeerId(value.peerId) || !isPlayerId(value.playerId) || !isBrowserSessionId(value.browserSessionId))) {
      throw new SignalingProtocolError('invalid-socket', 'The signaling identity is invalid.')
    }
    return value as SocketAttachment
  }

  private socketForPeer(peerId: string): WebSocket | undefined {
    return this.ctx.getWebSockets().find((socket) => {
      try {
        return socket.readyState === WebSocket.OPEN && this.attachment(socket).peerId === peerId
      } catch {
        return false
      }
    })
  }

  private send<T>(socket: WebSocket, type: string, roomId: string | null, body: T): void {
    this.sendRaw(socket, JSON.stringify(signalingEnvelope(type, roomId, body)))
  }

  private broadcast<T>(type: string, roomId: string, body: T, excludedPeerId?: string): void {
    const message = JSON.stringify(signalingEnvelope(type, roomId, body))
    for (const socket of this.ctx.getWebSockets()) {
      const attachment = this.attachment(socket)
      if (attachment.role !== 'pending' && attachment.peerId !== excludedPeerId
        && socket.readyState === WebSocket.OPEN) {
        this.sendRaw(socket, message)
      }
    }
  }

  private sendRaw(socket: WebSocket, message: string): void {
    if (socket.readyState !== WebSocket.OPEN) return
    if (socket.bufferedAmount > maximumSignalingBufferedBytes) {
      socket.close(4009, 'Signaling receiver too slow')
      return
    }
    socket.send(message)
  }

  private reject(socket: WebSocket, roomId: string, reason: string): void {
    this.send(socket, 'room.joinRejected', roomId, { reason })
    socket.close(4000, 'Room rejected')
  }

  private closeAll(code: number, reason: string): void {
    for (const socket of this.ctx.getWebSockets()) socket.close(code, reason)
  }
}

export function isRoomRow(value: unknown): value is RoomRow {
  return typeof value === 'object' && value !== null
}

export type ServerSignalingEnvelope = SignalingEnvelope
