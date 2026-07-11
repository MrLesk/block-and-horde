export const protocolVersion = 1
export const maximumJsonEnvelopeBytes = 64 * 1024
export const connectionDeadlineMilliseconds = 20_000
export const healthPingIntervalMilliseconds = 15_000
export const healthTimeoutMilliseconds = 45_000
export const controlChannelLabel = 'bh-control-v1'
export const stateChannelLabel = 'bh-state-v1'
export const directIceServers: RTCIceServer[] = [
  { urls: 'stun:stun.cloudflare.com:3478' },
]

export type RoomRole = 'host' | 'guest'
export type ConnectionOutcome = 'network-not-supported'

export interface RoomIdentity {
  roomId: string
  role: RoomRole
  peerId: string
  playerId: string
}

export interface PeerIdentity {
  role: RoomRole
  peerId: string
  playerId: string
}

export interface SignalingEnvelope {
  protocolVersion: 1
  type: string
  messageId: string
  roomId: string | null
  sender: {
    role: RoomRole | 'signaling'
    peerId: string | null
    playerId: string | null
  }
  body: Record<string, unknown>
}

export interface ControlEnvelope extends SignalingEnvelope {
  type: 'control.ping'
    | 'control.pong'
    | 'control.pause'
    | 'control.resume'
    | 'control.restart'
    | 'control.disconnect'
    | 'control.results'
    | 'control.gameplayEvents'
  roomId: string
  sender: {
    role: RoomRole
    peerId: string
    playerId: string
  }
  body: { sequence: string } & Record<string, unknown>
}

export type ControlMessageType = ControlEnvelope['type']

const roomIdPattern = /^[A-Za-z0-9_-]{22}$/
const peerIdPattern = /^peer-[A-Za-z0-9_-]{16}$/
const playerIdPattern = /^player-[1-9][0-9]*$/
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const unsignedIntegerPattern = /^(0|[1-9][0-9]*)$/
const maximumU64 = 18_446_744_073_709_551_615n
const maximumU32 = 4_294_967_295
const maximumU16 = 65_535
const maximumF32 = 3.4028234663852886e38

const serverMessageTypes = new Set([
  'room.created',
  'room.joinAccepted',
  'room.resumed',
  'room.joinRejected',
  'room.peerJoined',
  'room.peerLeft',
  'room.hostPromoted',
  'room.hostChanged',
  'room.hostRecovering',
  'room.phase',
  'room.ended',
  'protocol.error',
  'signal.offer',
  'signal.answer',
  'signal.ready',
  'signal.candidate',
])

export class ProtocolViolation extends Error {}

export class MessageReplayGuard {
  readonly #ids: string[] = []

  accept(messageId: string): void {
    if (this.#ids.includes(messageId)) throw new ProtocolViolation('Duplicate message.')
    this.#ids.push(messageId)
    if (this.#ids.length > 32) this.#ids.shift()
  }
}

export class ControlSequenceGuard {
  #lastSequence: bigint | null = null

  accept(sequence: string): void {
    const value = BigInt(sequence)
    if (this.#lastSequence !== null && value <= this.#lastSequence) {
      throw new ProtocolViolation('Stale control message.')
    }
    this.#lastSequence = value
  }
}

export function parseServerEnvelope(raw: unknown, replay: MessageReplayGuard): SignalingEnvelope {
  const envelope = parseEnvelope(raw)
  if (!serverMessageTypes.has(envelope.type)) throw new ProtocolViolation('Unknown signaling message.')
  replay.accept(envelope.messageId)
  validateSignalingSender(envelope)
  validateServerBody(envelope)
  return envelope
}

export function parseControlEnvelope(
  raw: unknown,
  expectedRoomId: string,
  expectedSender: PeerIdentity,
  replay: MessageReplayGuard,
  sequences: ControlSequenceGuard,
): ControlEnvelope {
  const envelope = parseEnvelope(raw)
  if (!controlMessageTypes.has(envelope.type)) {
    throw new ProtocolViolation('Unknown control message.')
  }
  if (envelope.roomId !== expectedRoomId
    || envelope.sender.role !== expectedSender.role
    || envelope.sender.peerId !== expectedSender.peerId
    || envelope.sender.playerId !== expectedSender.playerId) {
    throw new ProtocolViolation('Unauthorized control sender.')
  }
  if (expectedSender.role === 'guest'
    && envelope.type !== 'control.ping'
    && envelope.type !== 'control.pong'
    && envelope.type !== 'control.disconnect') {
    throw new ProtocolViolation('Unauthorized control direction.')
  }
  validateControlBody(envelope.type, envelope.body)
  if (envelope.type === 'control.disconnect'
    && ((expectedSender.role === 'guest' && envelope.body.reason !== 'guest-left')
      || (expectedSender.role === 'host' && envelope.body.reason === 'guest-left'))) {
    throw new ProtocolViolation('Unauthorized disconnect reason.')
  }
  unsignedU64String(envelope.body.sequence)
  replay.accept(envelope.messageId)
  sequences.accept(envelope.body.sequence)
  return envelope as ControlEnvelope
}

const controlMessageTypes = new Set([
  'control.ping',
  'control.pong',
  'control.pause',
  'control.resume',
  'control.restart',
  'control.disconnect',
  'control.results',
  'control.gameplayEvents',
])

function validateControlBody(type: string, body: Record<string, unknown>): void {
  if (type === 'control.disconnect') {
    exactKeys(body, ['sequence', 'reason'])
    if (body.reason !== 'guest-left' && body.reason !== 'host-left'
      && body.reason !== 'host-lost' && body.reason !== 'room-ended') {
      throw new ProtocolViolation('Invalid disconnect reason.')
    }
    return
  }
  if (type === 'control.results') {
    exactKeys(body, ['sequence', 'result'])
    validateMatchResult(record(body.result))
    return
  }
  if (type === 'control.gameplayEvents') {
    exactKeys(body, ['sequence', 'events'])
    if (!Array.isArray(body.events)) throw new ProtocolViolation('Invalid gameplay events.')
    for (const value of body.events) {
      const event = record(value)
      exactKeys(event, ['eventId', 'hostTick', 'kind'])
      positiveU64String(event.eventId)
      unsignedU64String(event.hostTick)
      const kind = record(event.kind)
      exactKeys(kind, ['type', 'data'])
      if (typeof kind.type !== 'string' || !gameplayEventTypes.has(kind.type)) {
        throw new ProtocolViolation('Invalid gameplay event.')
      }
      validateGameplayEventData(kind.type, record(kind.data))
    }
    return
  }
  if (type === 'control.restart') {
    exactKeys(body, ['sequence', 'matchId'])
    assertIdentifier(body.matchId)
    return
  }
  exactKeys(body, ['sequence'])
}

const gameplayEventTypes = new Set([
  'weaponFire',
  'damage',
  'explosion',
  'pickup',
  'placementRejected',
  'structureDestruction',
  'enemyDefeat',
  'milestoneUnlock',
  'waveTransition',
  'playerDown',
  'playerRevive',
  'matchEnd',
])

function validateGameplayEventData(type: string, data: Record<string, unknown>): void {
  if (type === 'weaponFire') {
    exactKeys(data, ['playerId', 'weaponId', 'spawnedEntityIds'])
    assertPlayerId(data.playerId)
    assertWeaponId(data.weaponId)
    stableIdList(data.spawnedEntityIds)
    return
  }
  if (type === 'damage') {
    exactKeys(data, ['sourceId', 'sourcePlayerId', 'targetId', 'amount', 'remainingHealth'])
    nullableStableId(data.sourceId)
    nullablePlayerId(data.sourcePlayerId)
    assertStableId(data.targetId)
    unsignedInteger(data.amount, maximumU16)
    unsignedInteger(data.remainingHealth, maximumU16)
    return
  }
  if (type === 'explosion') {
    exactKeys(data, ['sourceId', 'ownerPlayerId', 'position', 'radius', 'damage', 'knockback', 'affectedIds'])
    assertStableId(data.sourceId)
    nullablePlayerId(data.ownerPlayerId)
    vector(data.position)
    positiveFinite(data.radius)
    unsignedInteger(data.damage, maximumU16)
    nonnegativeFinite(data.knockback)
    stableIdList(data.affectedIds)
    return
  }
  if (type === 'pickup') {
    exactKeys(data, ['playerId', 'pickupId', 'weaponId', 'amount'])
    assertPlayerId(data.playerId)
    assertStableId(data.pickupId)
    if (data.weaponId !== null) assertWeaponId(data.weaponId)
    unsignedInteger(data.amount, maximumU16)
    return
  }
  if (type === 'placementRejected') {
    exactKeys(data, ['playerId', 'weaponId', 'reason'])
    assertPlayerId(data.playerId)
    assertWeaponId(data.weaponId)
    if (typeof data.reason !== 'string' || !placementRejectionReasons.has(data.reason)) {
      throw new ProtocolViolation('Invalid placement rejection.')
    }
    return
  }
  if (type === 'structureDestruction') {
    exactKeys(data, ['structureId', 'sourceId'])
    assertStableId(data.structureId)
    nullableStableId(data.sourceId)
    return
  }
  if (type === 'enemyDefeat') {
    exactKeys(data, ['enemyId', 'playerId', 'scoreAwarded', 'momentumCreditsAwarded'])
    assertStableId(data.enemyId)
    nullablePlayerId(data.playerId)
    unsignedU64String(data.scoreAwarded)
    unsignedInteger(data.momentumCreditsAwarded, maximumU32)
    return
  }
  if (type === 'milestoneUnlock') {
    exactKeys(data, ['milestoneId'])
    if (typeof data.milestoneId !== 'string' || !milestoneIds.has(data.milestoneId)) {
      throw new ProtocolViolation('Invalid milestone.')
    }
    return
  }
  if (type === 'waveTransition') {
    exactKeys(data, ['wave', 'status'])
    positiveInteger(data.wave, maximumU32)
    if (data.status !== 'spawning' && data.status !== 'active' && data.status !== 'cleared') {
      throw new ProtocolViolation('Invalid wave transition.')
    }
    return
  }
  if (type === 'playerDown') {
    exactKeys(data, ['playerId', 'sourceId'])
    assertPlayerId(data.playerId)
    assertStableId(data.sourceId)
    return
  }
  if (type === 'playerRevive') {
    exactKeys(data, ['playerId', 'reviverPlayerId', 'restoredHealth'])
    assertPlayerId(data.playerId)
    assertPlayerId(data.reviverPlayerId)
    unsignedInteger(data.restoredHealth, maximumU16)
    return
  }
  exactKeys(data, ['result'])
  validateMatchResult(record(data.result))
}

function validateMatchResult(result: Record<string, unknown>): void {
  exactKeys(result, ['reason', 'score', 'waveReached', 'survivalTimeTicks', 'enemyDefeats'])
  if (result.reason !== 'allPlayersDown' && result.reason !== 'noPlayersRemaining' && result.reason !== 'hostEnded') {
    throw new ProtocolViolation('Invalid match result.')
  }
  unsignedU64String(result.score)
  unsignedU64String(result.survivalTimeTicks)
  positiveInteger(result.waveReached, maximumU32)
  unsignedInteger(result.enemyDefeats, maximumU32)
}

const weaponIds = new Set([
  'sidearm', 'scattergun', 'grenade', 'repeater', 'barricade', 'volatileDrum',
  'tripCharge', 'boltDriver', 'remoteCharge', 'breachLauncher',
])
const placementRejectionReasons = new Set(['outOfBounds', 'overlap', 'actorBlocked', 'spawnFootprint', 'buildLimit'])
const milestoneIds = new Set([
  'scattergun', 'grenade', 'repeater', 'tripCharge', 'boltDriver', 'remoteCharge',
  'breachLauncher', 'reinforcedBarricades', 'expandedSupplies', 'overpressure', 'rapidHandling',
])

function assertWeaponId(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !weaponIds.has(value)) throw new ProtocolViolation('Invalid weapon.')
}

function assertStableId(value: unknown): asserts value is string {
  positiveU64String(value)
}

function nullableStableId(value: unknown): void {
  if (value !== null) assertStableId(value)
}

function nullablePlayerId(value: unknown): void {
  if (value !== null) assertPlayerId(value)
}

function stableIdList(value: unknown): void {
  if (!Array.isArray(value)) throw new ProtocolViolation('Invalid entity list.')
  const seen = new Set<string>()
  for (const id of value) {
    assertStableId(id)
    if (seen.has(id)) throw new ProtocolViolation('Duplicate entity ID.')
    seen.add(id)
  }
}

function vector(value: unknown): void {
  const point = record(value)
  exactKeys(point, ['x', 'y'])
  if (!finiteF32(point.x) || !finiteF32(point.y)) {
    throw new ProtocolViolation('Invalid position.')
  }
}

function positiveFinite(value: unknown): void {
  if (!finiteF32(value) || value <= 0) throw new ProtocolViolation('Invalid number.')
}

function nonnegativeFinite(value: unknown): void {
  if (!finiteF32(value) || value < 0) throw new ProtocolViolation('Invalid number.')
}

function positiveInteger(value: unknown, maximum: number): void {
  if (!Number.isSafeInteger(value) || (value as number) < 1 || (value as number) > maximum) {
    throw new ProtocolViolation('Invalid integer.')
  }
}

function unsignedInteger(value: unknown, maximum: number): void {
  if (!Number.isSafeInteger(value) || (value as number) < 0 || (value as number) > maximum) {
    throw new ProtocolViolation('Invalid integer.')
  }
}

function unsignedU64String(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !unsignedIntegerPattern.test(value) || BigInt(value) > maximumU64) {
    throw new ProtocolViolation('Invalid integer string.')
  }
}

function positiveU64String(value: unknown): asserts value is string {
  unsignedU64String(value)
  if (value === '0') throw new ProtocolViolation('Invalid entity ID.')
}

function finiteF32(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= maximumF32
}

export function createClientEnvelope(
  type: string,
  roomId: string | null,
  sender: SignalingEnvelope['sender'],
  body: Record<string, unknown>,
): SignalingEnvelope {
  return {
    protocolVersion,
    type,
    messageId: crypto.randomUUID(),
    roomId,
    sender,
    body,
  }
}

export function createControlMessage(
  identity: RoomIdentity,
  type: ControlMessageType,
  sequence: bigint,
  body: Record<string, unknown> = {},
): string {
  if ('sequence' in body) throw new ProtocolViolation('Control sequence is session-owned.')
  const envelope = createClientEnvelope(type, identity.roomId, {
    role: identity.role,
    peerId: identity.peerId,
    playerId: identity.playerId,
  }, { sequence: sequence.toString(), ...body })
  const encoded = JSON.stringify(envelope)
  if (new TextEncoder().encode(encoded).byteLength > maximumJsonEnvelopeBytes) {
    throw new ProtocolViolation('Message too large.')
  }
  return encoded
}

export function assertExactIceServers(value: unknown): asserts value is RTCIceServer[] {
  if (!Array.isArray(value) || value.length !== 1) throw new ProtocolViolation('Invalid connection configuration.')
  const server = record(value[0])
  exactKeys(server, ['urls'])
  if (server.urls !== directIceServers[0]?.urls) throw new ProtocolViolation('Invalid connection configuration.')
}

function parseEnvelope(raw: unknown): SignalingEnvelope {
  if (typeof raw !== 'string') throw new ProtocolViolation('JSON message required.')
  if (new TextEncoder().encode(raw).byteLength > maximumJsonEnvelopeBytes) {
    throw new ProtocolViolation('Message too large.')
  }
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    throw new ProtocolViolation('Invalid JSON.')
  }
  const envelope = record(value)
  exactKeys(envelope, ['protocolVersion', 'type', 'messageId', 'roomId', 'sender', 'body'])
  if (envelope.protocolVersion !== protocolVersion
    || typeof envelope.type !== 'string'
    || typeof envelope.messageId !== 'string'
    || !uuidPattern.test(envelope.messageId)
    || (envelope.roomId !== null && (typeof envelope.roomId !== 'string' || !roomIdPattern.test(envelope.roomId)))) {
    throw new ProtocolViolation('Invalid envelope.')
  }
  const sender = record(envelope.sender)
  exactKeys(sender, ['role', 'peerId', 'playerId'])
  if ((sender.role !== 'host' && sender.role !== 'guest' && sender.role !== 'signaling')
    || (sender.peerId !== null && (typeof sender.peerId !== 'string' || !peerIdPattern.test(sender.peerId)))
    || (sender.playerId !== null && (typeof sender.playerId !== 'string' || !playerIdPattern.test(sender.playerId)))) {
    throw new ProtocolViolation('Invalid sender.')
  }
  return {
    protocolVersion: 1,
    type: envelope.type,
    messageId: envelope.messageId,
    roomId: envelope.roomId,
    sender: sender as SignalingEnvelope['sender'],
    body: record(envelope.body),
  }
}

function validateSignalingSender(envelope: SignalingEnvelope): void {
  const relayed = envelope.type.startsWith('signal.')
  if (relayed) {
    if ((envelope.sender.role !== 'host' && envelope.sender.role !== 'guest')
      || !envelope.sender.peerId || !envelope.sender.playerId) {
      throw new ProtocolViolation('Invalid signaling sender.')
    }
    return
  }
  if (envelope.sender.role !== 'signaling' || envelope.sender.peerId !== null || envelope.sender.playerId !== null) {
    throw new ProtocolViolation('Invalid signaling sender.')
  }
}

function validateServerBody(envelope: SignalingEnvelope): void {
  const body = envelope.body
  if (envelope.type === 'room.created') {
    exactKeys(body, ['roomId', 'peerId', 'playerId', 'phase', 'iceServers'])
    identityBody(body)
    if (body.roomId !== envelope.roomId) throw new ProtocolViolation('Room identity mismatch.')
    assertLobby(body.phase)
    assertExactIceServers(body.iceServers)
    return
  }
  if (envelope.type === 'room.joinAccepted') {
    exactKeys(body, ['roomId', 'peerId', 'playerId', 'hostPeerId', 'phase', 'peers', 'iceServers'])
    identityBody(body)
    if (body.roomId !== envelope.roomId) throw new ProtocolViolation('Room identity mismatch.')
    assertPeerId(body.hostPeerId)
    assertLobby(body.phase)
    peerList(body.peers, true)
    assertExactIceServers(body.iceServers)
    return
  }
  if (envelope.type === 'room.resumed') {
    exactKeys(body, ['roomId', 'peerId', 'playerId', 'phase', 'peers', 'iceServers'])
    identityBody(body)
    if (body.roomId !== envelope.roomId) throw new ProtocolViolation('Room identity mismatch.')
    assertLobby(body.phase)
    peerList(body.peers, false)
    assertExactIceServers(body.iceServers)
    return
  }
  if (envelope.type === 'room.joinRejected' || envelope.type === 'room.ended') {
    exactKeys(body, ['reason'])
    assertIdentifier(body.reason)
    return
  }
  if (envelope.type === 'room.peerJoined') {
    exactKeys(body, ['peerId', 'playerId', 'role'])
    assertPeerId(body.peerId)
    assertPlayerId(body.playerId)
    if (body.role !== 'guest') throw new ProtocolViolation('Invalid peer role.')
    return
  }
  if (envelope.type === 'room.peerLeft') {
    exactKeys(body, ['peerId'])
    assertPeerId(body.peerId)
    return
  }
  if (envelope.type === 'room.hostPromoted' || envelope.type === 'room.hostChanged') {
    exactKeys(body, ['peerId', 'playerId'])
    assertPeerId(body.peerId)
    assertPlayerId(body.playerId)
    return
  }
  if (envelope.type === 'room.hostRecovering') {
    exactKeys(body, ['deadline'])
    if (!Number.isSafeInteger(body.deadline) || (body.deadline as number) <= 0) {
      throw new ProtocolViolation('Invalid recovery deadline.')
    }
    return
  }
  if (envelope.type === 'room.phase') {
    exactKeys(body, ['phase'])
    if (body.phase !== 'lobby' && body.phase !== 'running') throw new ProtocolViolation('Invalid room phase.')
    return
  }
  if (envelope.type === 'protocol.error') {
    exactKeys(body, ['code', 'message'])
    assertIdentifier(body.code)
    if (typeof body.message !== 'string' || body.message.length === 0) throw new ProtocolViolation('Invalid error.')
    return
  }
  if (envelope.type === 'signal.offer' || envelope.type === 'signal.answer') {
    exactKeys(body, ['targetPeerId', 'description'])
    assertPeerId(body.targetPeerId)
    const description = record(body.description)
    exactKeys(description, ['type', 'sdp'])
    const expected = envelope.type === 'signal.offer' ? 'offer' : 'answer'
    if (description.type !== expected || typeof description.sdp !== 'string' || description.sdp.length === 0) {
      throw new ProtocolViolation('Invalid session description.')
    }
    return
  }
  if (envelope.type === 'signal.ready') {
    exactKeys(body, ['targetPeerId'])
    assertPeerId(body.targetPeerId)
    return
  }
  exactKeys(body, ['targetPeerId', 'candidate'])
  assertPeerId(body.targetPeerId)
  const candidate = record(body.candidate)
  exactKeys(candidate, ['candidate', 'sdpMid', 'sdpMLineIndex', 'usernameFragment'])
  if (typeof candidate.candidate !== 'string'
    || !nullableString(candidate.sdpMid)
    || !nullableNonnegativeInteger(candidate.sdpMLineIndex)
    || !nullableString(candidate.usernameFragment)) {
    throw new ProtocolViolation('Invalid candidate.')
  }
}

function identityBody(body: Record<string, unknown>): void {
  if (typeof body.roomId !== 'string' || !roomIdPattern.test(body.roomId)) throw new ProtocolViolation('Invalid room.')
  assertPeerId(body.peerId)
  assertPlayerId(body.playerId)
}

function peerList(value: unknown, roles: boolean): void {
  if (!Array.isArray(value)) throw new ProtocolViolation('Invalid peer list.')
  const peerIds = new Set<string>()
  const playerIds = new Set<string>()
  for (const item of value) {
    const peer = record(item)
    exactKeys(peer, roles ? ['peerId', 'playerId', 'role'] : ['peerId', 'playerId'])
    assertPeerId(peer.peerId)
    assertPlayerId(peer.playerId)
    if (roles && peer.role !== 'host' && peer.role !== 'guest') throw new ProtocolViolation('Invalid peer role.')
    if (peerIds.has(peer.peerId) || playerIds.has(peer.playerId)) throw new ProtocolViolation('Duplicate peer identity.')
    peerIds.add(peer.peerId)
    playerIds.add(peer.playerId)
  }
}

function assertLobby(value: unknown): void {
  if (value !== 'lobby') throw new ProtocolViolation('Invalid room phase.')
}

function assertPeerId(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !peerIdPattern.test(value)) throw new ProtocolViolation('Invalid peer.')
}

function assertPlayerId(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !playerIdPattern.test(value)) throw new ProtocolViolation('Invalid player.')
}

function assertIdentifier(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(value)) throw new ProtocolViolation('Invalid identifier.')
}

function nullableString(value: unknown): boolean {
  return value === null || typeof value === 'string'
}

function nullableNonnegativeInteger(value: unknown): boolean {
  return value === null || (Number.isInteger(value) && (value as number) >= 0)
}

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new ProtocolViolation('Object required.')
  return value as Record<string, unknown>
}

function exactKeys(value: Record<string, unknown>, expected: readonly string[]): void {
  const actual = Object.keys(value).sort()
  const wanted = [...expected].sort()
  if (actual.length !== wanted.length || actual.some((key, index) => key !== wanted[index])) {
    throw new ProtocolViolation('Unknown or missing field.')
  }
}
