export const signalingProtocolVersion = 1
export const maximumSignalingEnvelopeBytes = 64 * 1024
export const signalingRateWindowMilliseconds = 10_000
export const maximumSignalingMessagesPerWindow = 32
export const maximumSignalingBufferedBytes = 256 * 1024
export const hostRecoveryMilliseconds = 60_000

export const stunIceServers = [
  { urls: 'stun:stun.cloudflare.com:3478' },
] as const

export type SignalingRole = 'host' | 'guest' | 'signaling'

export interface SignalingSender {
  role: SignalingRole
  peerId: string | null
  playerId: string | null
}

export interface SignalingEnvelope<T = unknown> {
  protocolVersion: 1
  type: string
  messageId: string
  roomId: string | null
  sender: SignalingSender
  body: T
}

export type ClientSignalingMessage =
  | SignalingEnvelope<{ browserSessionId: string }>
  | SignalingEnvelope<Record<string, never>>
  | SignalingEnvelope<{ targetPeerId: string, description: RTCSessionDescriptionInit }>
  | SignalingEnvelope<{ targetPeerId: string }>
  | SignalingEnvelope<{ targetPeerId: string, candidate: RTCIceCandidateInit }>

const identifierPattern = /^[A-Za-z0-9_-]{1,80}$/
const roomIdPattern = /^[A-Za-z0-9_-]{22}$/
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const peerIdPattern = /^peer-[A-Za-z0-9_-]{16}$/
const playerIdPattern = /^player-[1-9][0-9]*$/

const clientTypes = new Set([
  'room.create',
  'room.join',
  'room.resume',
  'room.leave',
  'room.lock',
  'room.returnToLobby',
  'signal.offer',
  'signal.answer',
  'signal.ready',
  'signal.candidate',
])

export class SignalingProtocolError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

export function parseClientEnvelope(message: string | ArrayBuffer): ClientSignalingMessage {
  if (typeof message !== 'string') {
    throw new SignalingProtocolError('binary-not-allowed', 'Signaling messages must be text.')
  }
  if (new TextEncoder().encode(message).byteLength > maximumSignalingEnvelopeBytes) {
    throw new SignalingProtocolError('message-too-large', 'The signaling message is too large.')
  }

  let value: unknown
  try {
    value = JSON.parse(message)
  } catch {
    throw new SignalingProtocolError('invalid-json', 'The signaling message is not valid JSON.')
  }
  assertRecord(value, 'invalid-envelope')
  assertExactKeys(value, ['protocolVersion', 'type', 'messageId', 'roomId', 'sender', 'body'])
  if (value.protocolVersion !== signalingProtocolVersion) {
    throw new SignalingProtocolError('unsupported-version', 'The signaling version is not supported.')
  }
  if (typeof value.type !== 'string' || !clientTypes.has(value.type)) {
    throw new SignalingProtocolError('unknown-message', 'The signaling message type is not supported.')
  }
  if (typeof value.messageId !== 'string' || !uuidPattern.test(value.messageId)) {
    throw new SignalingProtocolError('invalid-message-id', 'The signaling message ID is not valid.')
  }
  if (value.roomId !== null && (typeof value.roomId !== 'string' || !roomIdPattern.test(value.roomId))) {
    throw new SignalingProtocolError('invalid-room-id', 'The room ID is not valid.')
  }
  assertSender(value.sender)
  validateBody(value.type, value.body)
  return value as unknown as ClientSignalingMessage
}

export function signalingEnvelope<T>(
  type: string,
  roomId: string | null,
  body: T,
  sender: SignalingSender = { role: 'signaling', peerId: null, playerId: null },
): SignalingEnvelope<T> {
  return {
    protocolVersion: signalingProtocolVersion,
    type,
    messageId: crypto.randomUUID(),
    roomId,
    sender,
    body,
  }
}

export function isRoomId(value: string): boolean {
  return roomIdPattern.test(value)
}

export function isBrowserSessionId(value: unknown): value is string {
  return typeof value === 'string' && uuidPattern.test(value)
}

export function isPeerId(value: unknown): value is string {
  return typeof value === 'string' && peerIdPattern.test(value)
}

export function isPlayerId(value: unknown): value is string {
  return typeof value === 'string' && playerIdPattern.test(value)
}

export function isIdentifier(value: unknown): value is string {
  return typeof value === 'string' && identifierPattern.test(value)
}

export function randomToken(bytes: number): string {
  const value = crypto.getRandomValues(new Uint8Array(bytes))
  let binary = ''
  for (const byte of value) binary += String.fromCharCode(byte)
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}

function assertSender(value: unknown): asserts value is SignalingSender {
  assertRecord(value, 'invalid-sender')
  assertExactKeys(value, ['role', 'peerId', 'playerId'])
  if (value.role !== 'host' && value.role !== 'guest') {
    throw new SignalingProtocolError('invalid-sender', 'The signaling sender role is not valid.')
  }
  if (value.peerId !== null && !isPeerId(value.peerId)) {
    throw new SignalingProtocolError('invalid-sender', 'The signaling peer ID is not valid.')
  }
  if (value.playerId !== null && !isPlayerId(value.playerId)) {
    throw new SignalingProtocolError('invalid-sender', 'The signaling player ID is not valid.')
  }
}

function validateBody(type: string, value: unknown): void {
  assertRecord(value, 'invalid-body')
  if (type === 'room.create' || type === 'room.join' || type === 'room.resume') {
    assertExactKeys(value, ['browserSessionId'])
    if (!isBrowserSessionId(value.browserSessionId)) {
      throw new SignalingProtocolError('invalid-session', 'The browser session is not valid.')
    }
    return
  }
  if (type === 'room.leave' || type === 'room.lock' || type === 'room.returnToLobby') {
    assertExactKeys(value, [])
    return
  }
  if (type === 'signal.offer' || type === 'signal.answer') {
    assertExactKeys(value, ['targetPeerId', 'description'])
    if (!isPeerId(value.targetPeerId)) {
      throw new SignalingProtocolError('invalid-target', 'The signaling target is not valid.')
    }
    assertRecord(value.description, 'invalid-description')
    assertExactKeys(value.description, ['type', 'sdp'])
    const expected = type === 'signal.offer' ? 'offer' : 'answer'
    if (value.description.type !== expected || typeof value.description.sdp !== 'string' || value.description.sdp.length === 0) {
      throw new SignalingProtocolError('invalid-description', 'The session description is not valid.')
    }
    return
  }
  if (type === 'signal.ready') {
    assertExactKeys(value, ['targetPeerId'])
    if (!isPeerId(value.targetPeerId)) {
      throw new SignalingProtocolError('invalid-target', 'The signaling target is not valid.')
    }
    return
  }
  assertExactKeys(value, ['targetPeerId', 'candidate'])
  if (!isPeerId(value.targetPeerId)) {
    throw new SignalingProtocolError('invalid-target', 'The signaling target is not valid.')
  }
  assertRecord(value.candidate, 'invalid-candidate')
  assertExactKeys(value.candidate, ['candidate', 'sdpMid', 'sdpMLineIndex', 'usernameFragment'])
  if (typeof value.candidate.candidate !== 'string'
    || !nullableString(value.candidate.sdpMid)
    || !nullableInteger(value.candidate.sdpMLineIndex)
    || !nullableString(value.candidate.usernameFragment)) {
    throw new SignalingProtocolError('invalid-candidate', 'The ICE candidate is not valid.')
  }
}

function nullableString(value: unknown): boolean {
  return value === null || typeof value === 'string'
}

function nullableInteger(value: unknown): boolean {
  return value === null || (Number.isInteger(value) && (value as number) >= 0)
}

function assertRecord(value: unknown, code: string): asserts value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new SignalingProtocolError(code, 'The signaling value is not valid.')
  }
}

function assertExactKeys(value: Record<string, unknown>, expected: readonly string[]): void {
  const actual = Object.keys(value).sort()
  const sortedExpected = [...expected].sort()
  if (actual.length !== sortedExpected.length || actual.some((key, index) => key !== sortedExpected[index])) {
    throw new SignalingProtocolError('unknown-field', 'The signaling message contains unknown or missing fields.')
  }
}
