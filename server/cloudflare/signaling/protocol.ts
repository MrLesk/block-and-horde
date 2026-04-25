export const SIGNALING_PROTOCOL_VERSION = 1
export const SIGNALING_ENDPOINT_PATH = '/api/signaling'
export const ROOM_SIGNALING_BINDING = 'ROOM_SIGNALING'

export type PeerRole = 'host' | 'guest' | 'signaling'
export type Seat = 'player1' | 'player2'
export type RoomPhase = 'lobby' | 'locked' | 'closing'
export type JoinRejectedReason =
  | 'room-not-found'
  | 'room-full'
  | 'match-started'
  | 'duplicate-join'
  | 'host-left'
export type SignalingErrorReason =
  | 'invalid-message'
  | 'unsupported-version'
  | 'unknown-message-type'
  | 'invalid-room'
  | 'invalid-peer'
  | 'wrong-room-phase'
  | 'configuration-unavailable'

export interface MessageSender {
  role: PeerRole
  peerId: string | null
  seat: Seat | null
}

export interface SignalingEnvelope<Type extends string = string, Body = unknown> {
  protocolVersion: 1
  type: Type
  messageId: string
  roomId: string | null
  sender: MessageSender
  body: Body
}

export type IncomingSignalingType =
  | 'signaling.create-room'
  | 'signaling.join-room'
  | 'signaling.local-seat-state'
  | 'signaling.room-locked'
  | 'signaling.room-opened'
  | 'signaling.sdp-offer'
  | 'signaling.sdp-answer'
  | 'signaling.ice-candidate'
  | 'signaling.refresh-ice-config'
  | 'signaling.leave-room'

type IncomingBody =
  | { browserSessionId: string }
  | { roomId: string, browserSessionId: string }
  | { seat: 'player2', occupied: boolean }
  | { matchId: string }
  | { previousMatchId: string }
  | { toPeerId: string, description: { type: 'offer', sdp: string } }
  | { toPeerId: string, description: { type: 'answer', sdp: string } }
  | { toPeerId: string, candidate: IceCandidateBody | null }
  | Record<string, never>
  | { reason: 'left' | 'closed-page' | 'room-closed' }

export type IncomingSignalingMessage = SignalingEnvelope<IncomingSignalingType, IncomingBody>

export interface IceCandidateBody {
  candidate: string
  sdpMid: string
  sdpMLineIndex: number
  usernameFragment: string
}

export type ParseResult =
  | { ok: true, message: IncomingSignalingMessage }
  | { ok: false, reason: SignalingErrorReason }

const incomingTypes = new Set<IncomingSignalingType>([
  'signaling.create-room',
  'signaling.join-room',
  'signaling.local-seat-state',
  'signaling.room-locked',
  'signaling.room-opened',
  'signaling.sdp-offer',
  'signaling.sdp-answer',
  'signaling.ice-candidate',
  'signaling.refresh-ice-config',
  'signaling.leave-room',
])

const knownTypes = new Set<string>([
  ...incomingTypes,
  'signaling.room-created',
  'signaling.join-accepted',
  'signaling.peer-joined',
  'signaling.join-rejected',
  'signaling.peer-left',
  'signaling.host-left',
  'signaling.ice-config',
  'signaling.error',
])

export const signalingSender: MessageSender = {
  role: 'signaling',
  peerId: null,
  seat: null,
}

export function createSignalingMessage<Type extends string, Body>(
  type: Type,
  roomId: string | null,
  sender: MessageSender,
  body: Body,
): SignalingEnvelope<Type, Body> {
  return {
    protocolVersion: SIGNALING_PROTOCOL_VERSION,
    type,
    messageId: crypto.randomUUID(),
    roomId,
    sender,
    body,
  }
}

export function serializeSignalingMessage(message: SignalingEnvelope): string {
  return JSON.stringify(message)
}

export function parseIncomingSignalingMessage(raw: string | ArrayBuffer): ParseResult {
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
  if (!knownTypes.has(value.type)) {
    return { ok: false, reason: 'unknown-message-type' }
  }
  if (!incomingTypes.has(value.type as IncomingSignalingType)) {
    return { ok: false, reason: 'invalid-peer' }
  }
  if (!isUuid(value.messageId)) {
    return { ok: false, reason: 'invalid-message' }
  }
  if (value.roomId !== null && !isRoomId(value.roomId)) {
    return { ok: false, reason: 'invalid-room' }
  }
  if (!isSender(value.sender)) {
    return { ok: false, reason: 'invalid-message' }
  }
  if (!isValidBody(value.type as IncomingSignalingType, value.body)) {
    return { ok: false, reason: 'invalid-message' }
  }

  return {
    ok: true,
    message: value as unknown as IncomingSignalingMessage,
  }
}

export function isRoomId(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 16 && /^[A-Za-z0-9_-]+$/.test(value)
}

export function isUuid(value: unknown): value is string {
  return typeof value === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

export function roomIdFromBytes(bytes: Uint8Array): string {
  const binary = Array.from(bytes, byte => String.fromCharCode(byte)).join('')
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

export function createRoomId(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return roomIdFromBytes(bytes)
}

function isSender(value: unknown): value is MessageSender {
  return isRecord(value)
    && hasExactKeys(value, ['role', 'peerId', 'seat'])
    && (value.role === 'host' || value.role === 'guest' || value.role === 'signaling')
    && (value.peerId === null || isUuid(value.peerId))
    && (value.seat === null || value.seat === 'player1' || value.seat === 'player2')
}

function isValidBody(type: IncomingSignalingType, value: unknown): boolean {
  if (!isRecord(value)) {
    return false
  }

  switch (type) {
    case 'signaling.create-room':
      return hasExactKeys(value, ['browserSessionId']) && isUuid(value.browserSessionId)
    case 'signaling.join-room':
      return hasExactKeys(value, ['roomId', 'browserSessionId'])
        && isRoomId(value.roomId)
        && isUuid(value.browserSessionId)
    case 'signaling.local-seat-state':
      return hasExactKeys(value, ['seat', 'occupied'])
        && value.seat === 'player2'
        && typeof value.occupied === 'boolean'
    case 'signaling.room-locked':
      return hasExactKeys(value, ['matchId']) && isUuid(value.matchId)
    case 'signaling.room-opened':
      return hasExactKeys(value, ['previousMatchId']) && isUuid(value.previousMatchId)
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
    case 'signaling.refresh-ice-config':
      return hasExactKeys(value, [])
    case 'signaling.leave-room':
      return hasExactKeys(value, ['reason'])
        && (value.reason === 'left' || value.reason === 'closed-page' || value.reason === 'room-closed')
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(value)
  return actual.length === keys.length && keys.every(key => Object.hasOwn(value, key))
}
