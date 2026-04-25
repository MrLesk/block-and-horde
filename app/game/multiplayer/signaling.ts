import {
  SIGNALING_ENDPOINT_PATH,
  SIGNALING_PROTOCOL_VERSION,
  type IceCandidateBody,
  type JoinRejectedReason,
  type MessageSender,
  type RoomPhase,
  type SignalingEnvelope,
  type SignalingErrorReason,
  createSignalingMessage,
  isRoomId,
  isUuid,
  serializeSignalingMessage,
} from '../../../server/cloudflare/signaling/protocol'

export type SignalingClientRole = 'host' | 'guest'
export type SignalingConnectionIntent = 'create' | 'join'

export type IncomingClientSignalingMessage =
  | SignalingEnvelope<'signaling.room-created', {
    roomId: string
    hostPeerId: string
    seat: 'player1'
    iceServers: RTCIceServer[]
    iceConfigExpiresAt: string
  }>
  | SignalingEnvelope<'signaling.join-accepted', {
    roomId: string
    hostPeerId: string
    guestPeerId: string
    seat: 'player2'
    roomPhase: Extract<RoomPhase, 'lobby'>
    iceServers: RTCIceServer[]
    iceConfigExpiresAt: string
  }>
  | SignalingEnvelope<'signaling.peer-joined', {
    guestPeerId: string
    browserSessionId: string
    seat: 'player2'
  }>
  | SignalingEnvelope<'signaling.join-rejected', {
    reason: JoinRejectedReason
  }>
  | SignalingEnvelope<'signaling.peer-left', {
    peerId: string
    seat: 'player2'
    reason: 'left' | 'disconnected'
  }>
  | SignalingEnvelope<'signaling.host-left', {
    reason: 'host-left' | 'room-closed'
  }>
  | SignalingEnvelope<'signaling.ice-config', {
    iceServers: RTCIceServer[]
    iceConfigExpiresAt: string
  }>
  | SignalingEnvelope<'signaling.error', {
    reason: SignalingErrorReason
  }>
  | SignalingEnvelope<'signaling.sdp-offer', {
    toPeerId: string
    description: RTCSessionDescriptionInit & { type: 'offer', sdp: string }
  }>
  | SignalingEnvelope<'signaling.sdp-answer', {
    toPeerId: string
    description: RTCSessionDescriptionInit & { type: 'answer', sdp: string }
  }>
  | SignalingEnvelope<'signaling.ice-candidate', {
    toPeerId: string
    candidate: IceCandidateBody | null
  }>

export type IncomingClientSignalingType = IncomingClientSignalingMessage['type']

export type ClientSignalingParseResult =
  | { ok: true, message: IncomingClientSignalingMessage }
  | { ok: false, reason: SignalingErrorReason }

const clientIncomingTypes = new Set<IncomingClientSignalingType>([
  'signaling.room-created',
  'signaling.join-accepted',
  'signaling.peer-joined',
  'signaling.join-rejected',
  'signaling.peer-left',
  'signaling.host-left',
  'signaling.ice-config',
  'signaling.error',
  'signaling.sdp-offer',
  'signaling.sdp-answer',
  'signaling.ice-candidate',
])

const joinRejectedReasons = new Set<JoinRejectedReason>([
  'room-not-found',
  'room-full',
  'match-started',
  'duplicate-join',
  'host-left',
])

const signalingErrorReasons = new Set<SignalingErrorReason>([
  'invalid-message',
  'unsupported-version',
  'unknown-message-type',
  'invalid-room',
  'invalid-peer',
  'wrong-room-phase',
  'configuration-unavailable',
])

export function createClientSignalingMessage<Type extends string, Body>(
  type: Type,
  roomId: string | null,
  sender: MessageSender,
  body: Body,
): string {
  return serializeSignalingMessage(createSignalingMessage(type, roomId, sender, body))
}

export function createSignalingWebSocketUrl(
  currentHref: string,
  intent: SignalingConnectionIntent,
  roomId: string | null,
): string {
  const url = new URL(SIGNALING_ENDPOINT_PATH, currentHref)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  url.searchParams.set('intent', intent)

  if (intent === 'create') {
    if (roomId !== null) {
      throw new Error('Room creation opens without a room id.')
    }
    return url.toString()
  }

  if (roomId === null) {
    throw new Error('Room joins require a room id.')
  }
  url.searchParams.set('roomId', roomId)

  return url.toString()
}

export function parseClientSignalingMessage(raw: unknown): ClientSignalingParseResult {
  if (typeof raw !== 'string') {
    return { ok: false, reason: 'invalid-message' }
  }

  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return { ok: false, reason: 'invalid-message' }
  }

  if (!isRecord(value) || !hasExactKeys(value, ['protocolVersion', 'type', 'messageId', 'roomId', 'sender', 'body'])) {
    return { ok: false, reason: 'invalid-message' }
  }
  if (value.protocolVersion !== SIGNALING_PROTOCOL_VERSION) {
    return { ok: false, reason: 'unsupported-version' }
  }
  if (typeof value.type !== 'string') {
    return { ok: false, reason: 'invalid-message' }
  }
  if (!clientIncomingTypes.has(value.type as IncomingClientSignalingType)) {
    return { ok: false, reason: 'unknown-message-type' }
  }
  if (!isUuid(value.messageId) || !isClientRoomId(value.type as IncomingClientSignalingType, value.roomId)) {
    return { ok: false, reason: 'invalid-message' }
  }
  if (!isClientSender(value.type as IncomingClientSignalingType, value.sender)) {
    return { ok: false, reason: 'invalid-peer' }
  }
  if (!isClientBody(value.type as IncomingClientSignalingType, value.body, value.roomId)) {
    return { ok: false, reason: 'invalid-message' }
  }

  return {
    ok: true,
    message: value as unknown as IncomingClientSignalingMessage,
  }
}

export function candidateToSignalingBody(candidate: RTCIceCandidate): IceCandidateBody {
  const data = candidate.toJSON()

  return {
    candidate: data.candidate ?? '',
    sdpMid: data.sdpMid ?? '',
    sdpMLineIndex: data.sdpMLineIndex ?? 0,
    usernameFragment: data.usernameFragment ?? '',
  }
}

function isClientRoomId(type: IncomingClientSignalingType, value: unknown): boolean {
  if (type === 'signaling.error') {
    return value === null || isRoomId(value)
  }

  return isRoomId(value)
}

function isClientSender(type: IncomingClientSignalingType, value: unknown): value is MessageSender {
  if (!isRecord(value) || !hasExactKeys(value, ['role', 'peerId', 'seat'])) {
    return false
  }

  if (type === 'signaling.sdp-offer') {
    return value.role === 'host' && isUuid(value.peerId) && value.seat === 'player1'
  }
  if (type === 'signaling.sdp-answer') {
    return value.role === 'guest' && isUuid(value.peerId) && value.seat === 'player2'
  }
  if (type === 'signaling.ice-candidate') {
    return (
      (value.role === 'host' && value.seat === 'player1')
      || (value.role === 'guest' && value.seat === 'player2')
    ) && isUuid(value.peerId)
  }

  return value.role === 'signaling' && value.peerId === null && value.seat === null
}

function isClientBody(type: IncomingClientSignalingType, value: unknown, envelopeRoomId: unknown): boolean {
  if (!isRecord(value)) {
    return false
  }

  switch (type) {
    case 'signaling.room-created':
      return hasExactKeys(value, ['roomId', 'hostPeerId', 'seat', 'iceServers', 'iceConfigExpiresAt'])
        && value.roomId === envelopeRoomId
        && isRoomId(value.roomId)
        && isUuid(value.hostPeerId)
        && value.seat === 'player1'
        && isIceServers(value.iceServers)
        && typeof value.iceConfigExpiresAt === 'string'
    case 'signaling.join-accepted':
      return hasExactKeys(value, ['roomId', 'hostPeerId', 'guestPeerId', 'seat', 'roomPhase', 'iceServers', 'iceConfigExpiresAt'])
        && value.roomId === envelopeRoomId
        && isRoomId(value.roomId)
        && isUuid(value.hostPeerId)
        && isUuid(value.guestPeerId)
        && value.seat === 'player2'
        && value.roomPhase === 'lobby'
        && isIceServers(value.iceServers)
        && typeof value.iceConfigExpiresAt === 'string'
    case 'signaling.peer-joined':
      return hasExactKeys(value, ['guestPeerId', 'browserSessionId', 'seat'])
        && isUuid(value.guestPeerId)
        && isUuid(value.browserSessionId)
        && value.seat === 'player2'
    case 'signaling.join-rejected':
      return hasExactKeys(value, ['reason']) && joinRejectedReasons.has(value.reason as JoinRejectedReason)
    case 'signaling.peer-left':
      return hasExactKeys(value, ['peerId', 'seat', 'reason'])
        && isUuid(value.peerId)
        && value.seat === 'player2'
        && (value.reason === 'left' || value.reason === 'disconnected')
    case 'signaling.host-left':
      return hasExactKeys(value, ['reason']) && (value.reason === 'host-left' || value.reason === 'room-closed')
    case 'signaling.ice-config':
      return hasExactKeys(value, ['iceServers', 'iceConfigExpiresAt'])
        && isIceServers(value.iceServers)
        && typeof value.iceConfigExpiresAt === 'string'
    case 'signaling.error':
      return hasExactKeys(value, ['reason']) && signalingErrorReasons.has(value.reason as SignalingErrorReason)
    case 'signaling.sdp-offer':
      return hasExactKeys(value, ['toPeerId', 'description'])
        && isUuid(value.toPeerId)
        && isDescription(value.description, 'offer')
    case 'signaling.sdp-answer':
      return hasExactKeys(value, ['toPeerId', 'description'])
        && isUuid(value.toPeerId)
        && isDescription(value.description, 'answer')
    case 'signaling.ice-candidate':
      return hasExactKeys(value, ['toPeerId', 'candidate'])
        && isUuid(value.toPeerId)
        && (value.candidate === null || isIceCandidate(value.candidate))
  }
}

function isDescription(value: unknown, type: 'offer' | 'answer'): boolean {
  return isRecord(value)
    && hasExactKeys(value, ['type', 'sdp'])
    && value.type === type
    && typeof value.sdp === 'string'
}

function isIceCandidate(value: unknown): value is IceCandidateBody {
  return isRecord(value)
    && hasExactKeys(value, ['candidate', 'sdpMid', 'sdpMLineIndex', 'usernameFragment'])
    && typeof value.candidate === 'string'
    && typeof value.sdpMid === 'string'
    && typeof value.sdpMLineIndex === 'number'
    && Number.isInteger(value.sdpMLineIndex)
    && value.sdpMLineIndex >= 0
    && typeof value.usernameFragment === 'string'
}

function isIceServers(value: unknown): value is RTCIceServer[] {
  return Array.isArray(value) && value.every(item => isIceServer(item))
}

function isIceServer(value: unknown): value is RTCIceServer {
  if (!isRecord(value)) {
    return false
  }
  const keys = Object.keys(value)
  const hasBaseShape = hasExactKeys(value, ['urls'])
  const hasCredentialShape = hasExactKeys(value, ['urls', 'username', 'credential'])
  if (!hasBaseShape && !hasCredentialShape) {
    return false
  }
  if (!isIceServerUrls(value.urls)) {
    return false
  }
  if (keys.includes('username') || keys.includes('credential')) {
    return typeof value.username === 'string' && typeof value.credential === 'string'
  }
  return true
}

function isIceServerUrls(value: unknown): value is string | string[] {
  return (typeof value === 'string' && value !== '')
    || (Array.isArray(value) && value.length > 0 && value.every(item => typeof item === 'string' && item !== ''))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(value)

  return actual.length === keys.length && keys.every(key => Object.hasOwn(value, key))
}
