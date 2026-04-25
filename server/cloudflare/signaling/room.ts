import {
  type IceServerConfigurationProvider,
  TurnConfigurationError,
} from './turn'
import {
  type IncomingSignalingMessage,
  type JoinRejectedReason,
  type MessageSender,
  type RoomPhase,
  type Seat,
  type SignalingErrorReason,
  createSignalingMessage,
  parseIncomingSignalingMessage,
  serializeSignalingMessage,
  signalingSender,
} from './protocol'

export type ConnectionIntent = 'create' | 'join'
export type PeerRole = 'host' | 'guest'

export interface PeerAttachment {
  roomId: string
  peerId: string
  accepted: boolean
  intent: ConnectionIntent
  role: PeerRole | null
  seat: Seat | null
  browserSessionId: string | null
}

export interface RoomMetadata {
  roomId: string
  phase: RoomPhase
  localPlayer2Occupied: boolean
  hostPeerId: string | null
  hostBrowserSessionId: string | null
  guestPeerId: string | null
  guestBrowserSessionId: string | null
}

export interface SignalingSocket {
  send(data: string): void
  close(code?: number, reason?: string): void
}

export interface RoomSocketRecord {
  socket: SignalingSocket
  attachment: PeerAttachment
  persistAttachment?: (attachment: PeerAttachment) => void
}

export interface RoomHandlingResult {
  metadata: RoomMetadata | null
}

const policyViolationCode = 1008
const normalCloseCode = 1000

export class RoomSignalingCoordinator {
  private metadata: RoomMetadata | null

  constructor(
    private readonly roomId: string,
    metadata: RoomMetadata | null,
    private readonly sockets: RoomSocketRecord[],
    private readonly iceServerConfiguration: IceServerConfigurationProvider,
  ) {
    this.metadata = this.reconcile(metadata)
  }

  get roomMetadata(): RoomMetadata | null {
    return this.metadata
  }

  async handleMessage(socket: SignalingSocket, raw: string | ArrayBuffer): Promise<RoomHandlingResult> {
    const record = this.recordFor(socket)
    if (!record) {
      return this.done()
    }

    const parsed = parseIncomingSignalingMessage(raw)
    if (!parsed.ok) {
      this.sendErrorAndClose(record, parsed.reason)
      return this.done()
    }

    const message = parsed.message
    switch (message.type) {
      case 'signaling.create-room':
        return await this.handleCreate(record, message)
      case 'signaling.join-room':
        return await this.handleJoin(record, message)
      case 'signaling.local-seat-state':
        return this.handleLocalSeatState(record, message)
      case 'signaling.room-locked':
        return this.handleRoomLocked(record, message)
      case 'signaling.room-opened':
        return this.handleRoomOpened(record, message)
      case 'signaling.sdp-offer':
        return this.handleSdpOffer(record, message)
      case 'signaling.sdp-answer':
        return this.handleSdpAnswer(record, message)
      case 'signaling.ice-candidate':
        return this.handleIceCandidate(record, message)
      case 'signaling.refresh-ice-config':
        return await this.handleRefreshIceConfig(record, message)
      case 'signaling.leave-room':
        return this.handleLeaveRoom(record, message)
    }
  }

  handleSocketClose(socket: SignalingSocket): RoomHandlingResult {
    const record = this.recordFor(socket)
    if (!record || !record.attachment.accepted || !this.metadata) {
      return this.done()
    }

    if (record.attachment.role === 'host') {
      this.endRoom(record, 'host-left', false)
      return this.done()
    }

    if (record.attachment.role === 'guest') {
      this.removeGuest(record, 'disconnected', false)
    }
    return this.done()
  }

  private async handleCreate(
    record: RoomSocketRecord,
    message: IncomingSignalingMessage,
  ): Promise<RoomHandlingResult> {
    if (!this.isPendingIntent(record, 'create') || !this.isPreAssignmentSender(message, 'host') || message.roomId !== null) {
      this.sendErrorAndClose(record, 'invalid-peer')
      return this.done()
    }
    if (this.metadata || this.hostRecord()) {
      this.sendErrorAndClose(record, 'invalid-room')
      return this.done()
    }

    const body = message.body as { browserSessionId: string }
    const iceConfig = await this.createIceConfiguration(record)
    if (!iceConfig) {
      return this.done()
    }

    this.metadata = {
      roomId: this.roomId,
      phase: 'lobby',
      localPlayer2Occupied: false,
      hostPeerId: record.attachment.peerId,
      hostBrowserSessionId: body.browserSessionId,
      guestPeerId: null,
      guestBrowserSessionId: null,
    }
    this.updateAttachment(record, {
      ...record.attachment,
      accepted: true,
      role: 'host',
      seat: 'player1',
      browserSessionId: body.browserSessionId,
    })
    this.send(record, createSignalingMessage('signaling.room-created', this.roomId, signalingSender, {
      roomId: this.roomId,
      hostPeerId: record.attachment.peerId,
      seat: 'player1',
      iceServers: iceConfig.iceServers,
      iceConfigExpiresAt: iceConfig.iceConfigExpiresAt,
    }))
    return this.done()
  }

  private async handleJoin(
    record: RoomSocketRecord,
    message: IncomingSignalingMessage,
  ): Promise<RoomHandlingResult> {
    if (!this.isPendingIntent(record, 'join') || !this.isPreAssignmentSender(message, 'guest')) {
      this.sendErrorAndClose(record, 'invalid-peer')
      return this.done()
    }

    const body = message.body as { roomId: string, browserSessionId: string }
    if (message.roomId !== this.roomId || body.roomId !== this.roomId) {
      this.sendErrorAndClose(record, 'invalid-room')
      return this.done()
    }
    if (!this.metadata) {
      this.rejectJoin(record, 'room-not-found')
      return this.done()
    }
    if (this.metadata.phase === 'closing') {
      this.rejectJoin(record, 'host-left')
      this.metadata = null
      return this.done()
    }

    const host = this.hostRecord()
    if (!host) {
      this.rejectJoin(record, 'host-left')
      this.metadata = null
      return this.done()
    }
    if (this.metadata.phase === 'locked') {
      this.rejectJoin(record, 'match-started')
      return this.done()
    }
    if (this.metadata.hostBrowserSessionId === body.browserSessionId || this.metadata.guestBrowserSessionId === body.browserSessionId) {
      this.rejectJoin(record, 'duplicate-join')
      return this.done()
    }
    if (this.metadata.localPlayer2Occupied) {
      this.rejectJoin(record, 'room-full')
      return this.done()
    }
    if (this.guestRecord() || this.metadata.guestPeerId) {
      this.rejectJoin(record, 'duplicate-join')
      return this.done()
    }

    const iceConfig = await this.createIceConfiguration(record)
    if (!iceConfig) {
      return this.done()
    }

    this.metadata = {
      ...this.metadata,
      guestPeerId: record.attachment.peerId,
      guestBrowserSessionId: body.browserSessionId,
    }
    this.updateAttachment(record, {
      ...record.attachment,
      accepted: true,
      role: 'guest',
      seat: 'player2',
      browserSessionId: body.browserSessionId,
    })
    this.send(record, createSignalingMessage('signaling.join-accepted', this.roomId, signalingSender, {
      roomId: this.roomId,
      hostPeerId: host.attachment.peerId,
      guestPeerId: record.attachment.peerId,
      seat: 'player2',
      roomPhase: 'lobby',
      iceServers: iceConfig.iceServers,
      iceConfigExpiresAt: iceConfig.iceConfigExpiresAt,
    }))
    this.send(host, createSignalingMessage('signaling.peer-joined', this.roomId, signalingSender, {
      guestPeerId: record.attachment.peerId,
      browserSessionId: body.browserSessionId,
      seat: 'player2',
    }))
    return this.done()
  }

  private async handleRefreshIceConfig(
    record: RoomSocketRecord,
    message: IncomingSignalingMessage,
  ): Promise<RoomHandlingResult> {
    if (!this.requireAccepted(record, message)) {
      return this.done()
    }

    const iceConfig = await this.createIceConfiguration(record)
    if (!iceConfig) {
      return this.done()
    }

    this.send(record, createSignalingMessage('signaling.ice-config', this.roomId, signalingSender, {
      iceServers: iceConfig.iceServers,
      iceConfigExpiresAt: iceConfig.iceConfigExpiresAt,
    }))
    return this.done()
  }

  private handleLocalSeatState(
    record: RoomSocketRecord,
    message: IncomingSignalingMessage,
  ): RoomHandlingResult {
    if (!this.requireAccepted(record, message, 'host')) {
      return this.done()
    }
    if (!this.metadata || this.metadata.phase !== 'lobby') {
      this.sendErrorAndClose(record, 'wrong-room-phase')
      return this.done()
    }

    const body = message.body as { seat: 'player2', occupied: boolean }
    if (body.occupied && this.guestRecord()) {
      this.sendErrorAndClose(record, 'invalid-peer')
      return this.done()
    }
    this.metadata = {
      ...this.metadata,
      localPlayer2Occupied: body.occupied,
    }
    return this.done()
  }

  private handleRoomLocked(
    record: RoomSocketRecord,
    message: IncomingSignalingMessage,
  ): RoomHandlingResult {
    if (!this.requireAccepted(record, message, 'host')) {
      return this.done()
    }
    if (!this.metadata || this.metadata.phase !== 'lobby') {
      this.sendErrorAndClose(record, 'wrong-room-phase')
      return this.done()
    }
    this.metadata = {
      ...this.metadata,
      phase: 'locked',
    }
    return this.done()
  }

  private handleRoomOpened(
    record: RoomSocketRecord,
    message: IncomingSignalingMessage,
  ): RoomHandlingResult {
    if (!this.requireAccepted(record, message, 'host')) {
      return this.done()
    }
    if (!this.metadata || this.metadata.phase !== 'locked') {
      this.sendErrorAndClose(record, 'wrong-room-phase')
      return this.done()
    }
    this.metadata = {
      ...this.metadata,
      phase: 'lobby',
      localPlayer2Occupied: false,
    }
    return this.done()
  }

  private handleSdpOffer(
    record: RoomSocketRecord,
    message: IncomingSignalingMessage,
  ): RoomHandlingResult {
    if (!this.requireAccepted(record, message, 'host')) {
      return this.done()
    }
    const body = message.body as { toPeerId: string }
    const guest = this.guestRecord()
    if (!guest || body.toPeerId !== guest.attachment.peerId) {
      this.sendErrorAndClose(record, 'invalid-peer')
      return this.done()
    }
    this.relay(guest, message)
    return this.done()
  }

  private handleSdpAnswer(
    record: RoomSocketRecord,
    message: IncomingSignalingMessage,
  ): RoomHandlingResult {
    if (!this.requireAccepted(record, message, 'guest')) {
      return this.done()
    }
    const body = message.body as { toPeerId: string }
    const host = this.hostRecord()
    if (!host || body.toPeerId !== host.attachment.peerId) {
      this.sendErrorAndClose(record, 'invalid-peer')
      return this.done()
    }
    this.relay(host, message)
    return this.done()
  }

  private handleIceCandidate(
    record: RoomSocketRecord,
    message: IncomingSignalingMessage,
  ): RoomHandlingResult {
    if (!this.requireAccepted(record, message)) {
      return this.done()
    }
    const body = message.body as { toPeerId: string }
    const target = this.recordByPeerId(body.toPeerId)
    if (!target || target.attachment.role === record.attachment.role) {
      this.sendErrorAndClose(record, 'invalid-peer')
      return this.done()
    }
    this.relay(target, message)
    return this.done()
  }

  private handleLeaveRoom(
    record: RoomSocketRecord,
    message: IncomingSignalingMessage,
  ): RoomHandlingResult {
    if (!this.requireAccepted(record, message)) {
      return this.done()
    }
    const body = message.body as { reason: 'left' | 'closed-page' | 'room-closed' }
    if (record.attachment.role === 'host') {
      this.endRoom(record, body.reason === 'room-closed' ? 'room-closed' : 'host-left', true)
      return this.done()
    }
    this.removeGuest(record, 'left', true)
    return this.done()
  }

  private requireAccepted(
    record: RoomSocketRecord,
    message: IncomingSignalingMessage,
    role?: PeerRole,
  ): boolean {
    if (!this.metadata || message.roomId !== this.roomId || !record.attachment.accepted) {
      this.sendErrorAndClose(record, 'invalid-room')
      return false
    }
    if (role && record.attachment.role !== role) {
      this.sendErrorAndClose(record, 'invalid-peer')
      return false
    }
    const sender = senderForAttachment(record.attachment)
    if (!sendersMatch(message.sender, sender)) {
      this.sendErrorAndClose(record, 'invalid-peer')
      return false
    }
    return true
  }

  private isPendingIntent(record: RoomSocketRecord, intent: ConnectionIntent): boolean {
    return !record.attachment.accepted && record.attachment.intent === intent
  }

  private isPreAssignmentSender(message: IncomingSignalingMessage, role: PeerRole): boolean {
    return message.sender.role === role && message.sender.peerId === null && message.sender.seat === null
  }

  private rejectJoin(record: RoomSocketRecord, reason: JoinRejectedReason): void {
    this.send(record, createSignalingMessage('signaling.join-rejected', this.roomId, signalingSender, { reason }))
    record.socket.close(policyViolationCode, 'join-rejected')
  }

  private sendErrorAndClose(record: RoomSocketRecord, reason: SignalingErrorReason): void {
    const roomId = record.attachment.accepted || this.metadata ? this.roomId : null
    this.send(record, createSignalingMessage('signaling.error', roomId, signalingSender, { reason }))
    record.socket.close(policyViolationCode, 'protocol-error')
  }

  private removeGuest(
    record: RoomSocketRecord,
    reason: 'left' | 'disconnected',
    closeSocket: boolean,
  ): void {
    const host = this.hostRecord()
    if (this.metadata) {
      this.metadata = {
        ...this.metadata,
        guestPeerId: null,
        guestBrowserSessionId: null,
      }
    }
    this.updateAttachment(record, {
      ...record.attachment,
      accepted: false,
      role: null,
      seat: null,
      browserSessionId: null,
    })
    if (host) {
      this.send(host, createSignalingMessage('signaling.peer-left', this.roomId, signalingSender, {
        peerId: record.attachment.peerId,
        seat: 'player2',
        reason,
      }))
    }
    if (closeSocket) {
      record.socket.close(normalCloseCode, 'left')
    }
  }

  private endRoom(
    host: RoomSocketRecord,
    reason: 'host-left' | 'room-closed',
    closeHost: boolean,
  ): void {
    const guest = this.guestRecord()
    if (guest) {
      this.send(guest, createSignalingMessage('signaling.host-left', this.roomId, signalingSender, { reason }))
      this.updateAttachment(guest, {
        ...guest.attachment,
        accepted: false,
        role: null,
        seat: null,
        browserSessionId: null,
      })
      guest.socket.close(normalCloseCode, reason)
    }
    this.updateAttachment(host, {
      ...host.attachment,
      accepted: false,
      role: null,
      seat: null,
      browserSessionId: null,
    })
    this.metadata = null
    if (closeHost) {
      host.socket.close(normalCloseCode, reason)
    }
  }

  private reconcile(metadata: RoomMetadata | null): RoomMetadata | null {
    if (!metadata) {
      return null
    }
    const host = this.sockets.some(record => record.attachment.accepted
      && record.attachment.role === 'host'
      && record.attachment.peerId === metadata.hostPeerId)
    if (!host) {
      return metadata.hostPeerId ? { ...metadata, phase: 'closing' } : null
    }
    const guest = this.sockets.some(record => record.attachment.accepted
      && record.attachment.role === 'guest'
      && record.attachment.peerId === metadata.guestPeerId)
    if (metadata.guestPeerId && !guest) {
      return {
        ...metadata,
        guestPeerId: null,
        guestBrowserSessionId: null,
      }
    }
    return metadata
  }

  private recordFor(socket: SignalingSocket): RoomSocketRecord | undefined {
    return this.sockets.find(record => record.socket === socket)
  }

  private recordByPeerId(peerId: string): RoomSocketRecord | undefined {
    return this.sockets.find(record => record.attachment.accepted && record.attachment.peerId === peerId)
  }

  private hostRecord(): RoomSocketRecord | undefined {
    return this.sockets.find(record => record.attachment.accepted && record.attachment.role === 'host')
  }

  private guestRecord(): RoomSocketRecord | undefined {
    return this.sockets.find(record => record.attachment.accepted && record.attachment.role === 'guest')
  }

  private relay(target: RoomSocketRecord, message: IncomingSignalingMessage): void {
    this.send(target, message)
  }

  private send(record: RoomSocketRecord, message: object): void {
    record.socket.send(serializeSignalingMessage(message as never))
  }

  private updateAttachment(record: RoomSocketRecord, attachment: PeerAttachment): void {
    record.attachment = attachment
    record.persistAttachment?.(attachment)
  }

  private async createIceConfiguration(record: RoomSocketRecord): Promise<Awaited<ReturnType<IceServerConfigurationProvider>> | null> {
    try {
      return await this.iceServerConfiguration()
    } catch (error) {
      if (!(error instanceof TurnConfigurationError)) {
        throw error
      }
      this.sendErrorAndClose(record, 'configuration-unavailable')
      return null
    }
  }

  private done(): RoomHandlingResult {
    return { metadata: this.metadata }
  }
}

export function senderForAttachment(attachment: PeerAttachment): MessageSender {
  return {
    role: attachment.role ?? 'guest',
    peerId: attachment.peerId,
    seat: attachment.seat,
  }
}

function sendersMatch(left: MessageSender, right: MessageSender): boolean {
  return left.role === right.role && left.peerId === right.peerId && left.seat === right.seat
}
