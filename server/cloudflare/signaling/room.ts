import {
  type IncomingSignalingMessage,
  type JoinRejectedReason,
  type MessageSender,
  type RoomPhase,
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
  playerId: string | null
  browserSessionId: string | null
}

export interface RoomGuestMetadata {
  peerId: string
  browserSessionId: string
  playerId: string
}

export interface RoomMetadata {
  roomId: string
  phase: RoomPhase
  hostPeerId: string | null
  hostBrowserSessionId: string | null
  guests: RoomGuestMetadata[]
  nextGuestNumber: number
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
      this.suspendHost(record)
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
    const body = message.body as { browserSessionId: string }
    const activeHost = this.hostRecord()
    if (activeHost) {
      this.sendErrorAndClose(record, 'invalid-room')
      return this.done()
    }

    if (this.metadata && this.metadata.hostBrowserSessionId !== body.browserSessionId) {
      this.sendErrorAndClose(record, 'invalid-room')
      return this.done()
    }

    if (this.metadata?.phase === 'locked') {
      this.sendErrorAndClose(record, 'wrong-room-phase')
      return this.done()
    }

    const hostPeerId = this.metadata?.hostPeerId ?? record.attachment.peerId
    this.metadata = {
      roomId: this.roomId,
      phase: 'lobby',
      hostPeerId,
      hostBrowserSessionId: body.browserSessionId,
      guests: this.metadata?.guests ?? [],
      nextGuestNumber: this.metadata?.nextGuestNumber ?? 1,
    }
    this.updateAttachment(record, {
      ...record.attachment,
      peerId: hostPeerId,
      accepted: true,
      role: 'host',
      playerId: null,
      browserSessionId: body.browserSessionId,
    })
    this.send(record, createSignalingMessage('signaling.room-created', this.roomId, signalingSender, {
      roomId: this.roomId,
      hostPeerId,
      iceServers: [],
    }))
    for (const guest of this.guestRecordsInMetadataOrder()) {
      if (guest.attachment.browserSessionId && guest.attachment.playerId) {
        this.send(record, createSignalingMessage('signaling.peer-joined', this.roomId, signalingSender, {
          guestPeerId: guest.attachment.peerId,
          browserSessionId: guest.attachment.browserSessionId,
          playerId: guest.attachment.playerId,
        }))
      }
    }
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
    if (
      this.metadata.hostBrowserSessionId === body.browserSessionId
      || this.metadata.guests.some(guest => guest.browserSessionId === body.browserSessionId)
    ) {
      this.rejectJoin(record, 'duplicate-join')
      return this.done()
    }
    const guestAssignment = this.nextGuestAssignment()

    this.metadata = {
      ...this.metadata,
      guests: [
        ...this.metadata.guests,
        {
          peerId: record.attachment.peerId,
          browserSessionId: body.browserSessionId,
          playerId: guestAssignment.playerId,
        },
      ],
      nextGuestNumber: guestAssignment.nextGuestNumber,
    }
    this.updateAttachment(record, {
      ...record.attachment,
      accepted: true,
      role: 'guest',
      playerId: guestAssignment.playerId,
      browserSessionId: body.browserSessionId,
    })
    this.send(record, createSignalingMessage('signaling.join-accepted', this.roomId, signalingSender, {
      roomId: this.roomId,
      hostPeerId: host.attachment.peerId,
      guestPeerId: record.attachment.peerId,
      playerId: guestAssignment.playerId,
      roomPhase: 'lobby',
      iceServers: [],
    }))
    this.send(host, createSignalingMessage('signaling.peer-joined', this.roomId, signalingSender, {
      guestPeerId: record.attachment.peerId,
      browserSessionId: body.browserSessionId,
      playerId: guestAssignment.playerId,
    }))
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
    const guest = this.recordByPeerId(body.toPeerId)
    if (!guest || guest.attachment.role !== 'guest') {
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
      if (body.reason === 'closed-page') {
        this.suspendHost(record)
        return this.done()
      }
      if (body.reason === 'left') {
        this.promoteFirstGuestOrEndRoom(record)
        return this.done()
      }
      this.endRoom(record, 'room-closed', true)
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
    return message.sender.role === role && message.sender.peerId === null && message.sender.playerId === null
  }

  private rejectJoin(record: RoomSocketRecord, reason: JoinRejectedReason): void {
    this.send(record, createSignalingMessage('signaling.join-rejected', this.roomId, signalingSender, { reason }))
    record.socket.close(policyViolationCode, 'join-rejected')
  }

  private nextGuestAssignment(): { playerId: string, nextGuestNumber: number } {
    if (!this.metadata) {
      throw new Error('Cannot assign an online player before the room exists.')
    }

    const usedPlayerIds = new Set(this.metadata.guests.map(guest => guest.playerId))
    let guestNumber = this.metadata.nextGuestNumber
    let playerId = onlinePlayerId(guestNumber)

    while (usedPlayerIds.has(playerId)) {
      guestNumber += 1
      playerId = onlinePlayerId(guestNumber)
    }

    return {
      playerId,
      nextGuestNumber: guestNumber + 1,
    }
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
        guests: this.metadata.guests.filter(guest => guest.peerId !== record.attachment.peerId),
      }
    }
    const playerId = record.attachment.playerId
    this.updateAttachment(record, {
      ...record.attachment,
      accepted: false,
      role: null,
      playerId: null,
      browserSessionId: null,
    })
    if (host && playerId) {
      this.send(host, createSignalingMessage('signaling.peer-left', this.roomId, signalingSender, {
        peerId: record.attachment.peerId,
        playerId,
        reason,
      }))
    }
    if (closeSocket) {
      record.socket.close(normalCloseCode, 'left')
    }
  }

  private suspendHost(host: RoomSocketRecord): void {
    if (this.metadata?.phase === 'locked') {
      this.endRoom(host, 'host-left', false)
      return
    }
    if (this.metadata) {
      this.metadata = {
        ...this.metadata,
        phase: 'closing',
      }
    }
    this.updateAttachment(host, {
      ...host.attachment,
      accepted: false,
      role: null,
      playerId: null,
      browserSessionId: null,
    })
  }

  private promoteFirstGuestOrEndRoom(host: RoomSocketRecord): void {
    if (!this.metadata || this.metadata.phase !== 'lobby') {
      this.endRoom(host, 'host-left', true)
      return
    }

    const promoted = this.guestRecordsInMetadataOrder()[0]
    if (!promoted || !promoted.attachment.browserSessionId || !promoted.attachment.playerId) {
      this.endRoom(host, 'room-closed', true)
      return
    }

    const promotedPeerId = promoted.attachment.peerId
    const promotedBrowserSessionId = promoted.attachment.browserSessionId
    const remainingGuests = this.metadata.guests.filter(guest => guest.peerId !== promotedPeerId)
    this.metadata = {
      ...this.metadata,
      phase: 'closing',
      hostPeerId: promotedPeerId,
      hostBrowserSessionId: promotedBrowserSessionId,
      guests: remainingGuests,
    }

    this.send(promoted, createSignalingMessage('signaling.host-promoted', this.roomId, signalingSender, {
      roomId: this.roomId,
    }))
    this.updateAttachment(promoted, {
      ...promoted.attachment,
      accepted: false,
      role: null,
      playerId: null,
      browserSessionId: null,
    })
    promoted.socket.close(normalCloseCode, 'host-promoted')

    for (const guest of this.guestRecordsInMetadataOrder()) {
      this.send(guest, createSignalingMessage('signaling.host-changed', this.roomId, signalingSender, {
        hostPeerId: promotedPeerId,
        iceServers: [],
      }))
    }

    this.updateAttachment(host, {
      ...host.attachment,
      accepted: false,
      role: null,
      playerId: null,
      browserSessionId: null,
    })
    host.socket.close(normalCloseCode, 'left')
  }

  private endRoom(
    host: RoomSocketRecord,
    reason: 'host-left' | 'room-closed',
    closeHost: boolean,
  ): void {
    const guests = this.guestRecords()
    for (const guest of guests) {
      this.send(guest, createSignalingMessage('signaling.host-left', this.roomId, signalingSender, { reason }))
      this.updateAttachment(guest, {
        ...guest.attachment,
        accepted: false,
        role: null,
        playerId: null,
        browserSessionId: null,
      })
      guest.socket.close(normalCloseCode, reason)
    }
    this.updateAttachment(host, {
      ...host.attachment,
      accepted: false,
      role: null,
      playerId: null,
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
    const guests = metadata.guests.filter(guest => this.sockets.some(record => record.attachment.accepted
      && record.attachment.role === 'guest'
      && record.attachment.peerId === guest.peerId
      && record.attachment.playerId === guest.playerId))

    return guests.length === metadata.guests.length ? metadata : { ...metadata, guests }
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

  private guestRecords(): RoomSocketRecord[] {
    return this.sockets.filter(record => record.attachment.accepted && record.attachment.role === 'guest')
  }

  private guestRecordsInMetadataOrder(): RoomSocketRecord[] {
    if (!this.metadata) {
      return []
    }

    return this.metadata.guests.flatMap((guest) => {
      const record = this.recordByPeerId(guest.peerId)

      return record?.attachment.role === 'guest' ? [record] : []
    })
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

  private done(): RoomHandlingResult {
    return { metadata: this.metadata }
  }
}

export function senderForAttachment(attachment: PeerAttachment): MessageSender {
  return {
    role: attachment.role ?? 'guest',
    peerId: attachment.peerId,
    playerId: attachment.playerId,
  }
}

function sendersMatch(left: MessageSender, right: MessageSender): boolean {
  return left.role === right.role && left.peerId === right.peerId && left.playerId === right.playerId
}

function onlinePlayerId(guestNumber: number): string {
  return `online-${guestNumber}`
}
