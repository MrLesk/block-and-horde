export const MULTIPLAYER_PROTOCOL_VERSION = 1
export const MULTIPLAYER_CONTROL_CHANNEL_LABEL = 'bh-control-v1'
export const MULTIPLAYER_STATE_CHANNEL_LABEL = 'bh-state-v1'
export const MULTIPLAYER_SIMULATION_TICK_RATE = 60
export const MULTIPLAYER_SNAPSHOT_RATE = 20
export const MULTIPLAYER_HEALTH_PING_INTERVAL_TICKS = 60

export type MultiplayerChannelLabel =
  | typeof MULTIPLAYER_CONTROL_CHANNEL_LABEL
  | typeof MULTIPLAYER_STATE_CHANNEL_LABEL
export type MultiplayerRole = 'host' | 'guest'
export type MultiplayerPlayerId = string
export type MultiplayerActivePlayerIds = readonly MultiplayerPlayerId[]
export type MultiplayerPhase = 'playing' | 'paused' | 'ended'
export type MultiplayerLobbyControlKind = 'wasd' | 'arrows' | 'mouse' | 'joystick'
export type MultiplayerWeaponKind = 'pistol' | 'shotgun' | 'grenade'
export type MultiplayerWeaponSwitchIntent = 'next' | 'previous' | 'pistol' | 'shotgun' | 'grenade' | 'none'
export type MultiplayerLeaveReason = 'left' | 'closed-page' | 'room-closed'
export type MultiplayerPauseReason = 'host-toggle' | 'guest-request'
export type MultiplayerEventKind =
  | 'weapon-fired'
  | 'explosion'
  | 'pickup-collected'
  | 'player-downed'
  | 'player-revived'
  | 'enemy-defeated'
  | 'breakable-destroyed'
  | 'wave-started'
  | 'wave-cleared'
export type MultiplayerParseErrorReason =
  | 'invalid-message'
  | 'unsupported-version'
  | 'unknown-message-type'
  | 'wrong-channel'

export interface MultiplayerSender {
  role: MultiplayerRole
  peerId: string
  playerId: MultiplayerPlayerId | null
}

export interface MultiplayerVector {
  x: number
  y: number
}

export interface MultiplayerLobbyPlayerState {
  playerId: MultiplayerPlayerId
  role: MultiplayerRole
  connected: boolean
}

export interface MultiplayerRunResult {
  score: number
  waveReached: number
  survivalTimeMs: number
  enemiesDefeated: number
}

export interface MultiplayerSnapshotEntities {
  players: unknown[]
  enemies: unknown[]
  projectiles: unknown[]
  pickups: unknown[]
  arenaObjects: unknown[]
}

export interface MultiplayerWeaponDefinitionSnapshot {
  cooldownTicks: number
  aimCueDistance: number
  spreadAngles: number[]
  fuseTicks: number | null
  blastRadius: number | null
}

export type MultiplayerWeaponDefinitionSnapshots = Record<MultiplayerWeaponKind, MultiplayerWeaponDefinitionSnapshot>

export interface MultiplayerMessageBodyByType {
  'lobby.state': {
    players: MultiplayerLobbyPlayerState[]
  }
  'guest.lobby-control': {
    playerId: MultiplayerPlayerId
    controlKind: MultiplayerLobbyControlKind
    deviceLabel: string
  }
  'match.start': {
    matchId: string
    startTick: number
    simulationTickRate: typeof MULTIPLAYER_SIMULATION_TICK_RATE
    snapshotRate: typeof MULTIPLAYER_SNAPSHOT_RATE
    activePlayerIds: MultiplayerActivePlayerIds
  }
  'guest.input': {
    matchId: string
    inputSeq: number
    clientTick: number
    playerId: MultiplayerPlayerId
    move: MultiplayerVector
    aim: MultiplayerVector
    fire: boolean
    switchWeapon: MultiplayerWeaponSwitchIntent
  }
  'host.snapshot': {
    matchId: string
    snapshotSeq: number
    hostTick: number
    lastAppliedInputSeq: Partial<Record<MultiplayerPlayerId, number>>
    phase: MultiplayerPhase
    wave: number
    score: number
    survivalTimeMs: number
    weaponDefinitions: MultiplayerWeaponDefinitionSnapshots
    entities: MultiplayerSnapshotEntities
  }
  'host.event': {
    matchId: string
    eventSeq: number
    hostTick: number
    kind: MultiplayerEventKind
    data: Record<string, unknown>
  }
  'match.pause-request': {
    matchId: string
    paused: boolean
  }
  'match.pause-state': {
    matchId: string
    paused: boolean
    hostTick: number
    reason: MultiplayerPauseReason
  }
  'session.leave': {
    matchId: string | null
    reason: MultiplayerLeaveReason
  }
  'session.ping': {
    matchId: string
    pingSeq: number
    hostTick: number
  }
  'session.pong': {
    matchId: string
    pingSeq: number
  }
  'match.end': {
    matchId: string
    hostTick: number
    result: MultiplayerRunResult
  }
}

export type MultiplayerMessageType = keyof MultiplayerMessageBodyByType

export interface MultiplayerEnvelope<Type extends MultiplayerMessageType = MultiplayerMessageType> {
  protocolVersion: typeof MULTIPLAYER_PROTOCOL_VERSION
  type: Type
  messageId: string
  roomId: string
  sender: MultiplayerSender
  body: MultiplayerMessageBodyByType[Type]
}

export type MultiplayerMessage = {
  [Type in MultiplayerMessageType]: MultiplayerEnvelope<Type>
}[MultiplayerMessageType]

export type MultiplayerParseResult =
  | { ok: true, message: MultiplayerMessage }
  | { ok: false, reason: MultiplayerParseErrorReason }

const dataChannelTypes = new Set<MultiplayerMessageType>([
  'lobby.state',
  'guest.lobby-control',
  'match.start',
  'guest.input',
  'host.snapshot',
  'host.event',
  'match.pause-request',
  'match.pause-state',
  'session.leave',
  'session.ping',
  'session.pong',
  'match.end',
])

const controlChannelTypes = new Set<MultiplayerMessageType>([
  'lobby.state',
  'guest.lobby-control',
  'match.start',
  'host.event',
  'match.pause-request',
  'match.pause-state',
  'session.leave',
  'session.ping',
  'session.pong',
  'match.end',
])

const stateChannelTypes = new Set<MultiplayerMessageType>([
  'guest.input',
  'host.snapshot',
])

const weaponSwitchIntents = new Set<MultiplayerWeaponSwitchIntent>([
  'next',
  'previous',
  'pistol',
  'shotgun',
  'grenade',
  'none',
])

const eventKinds = new Set<MultiplayerEventKind>([
  'weapon-fired',
  'explosion',
  'pickup-collected',
  'player-downed',
  'player-revived',
  'enemy-defeated',
  'breakable-destroyed',
  'wave-started',
  'wave-cleared',
])

export function createMultiplayerMessage<Type extends MultiplayerMessageType>(
  type: Type,
  roomId: string,
  sender: MultiplayerSender,
  body: MultiplayerMessageBodyByType[Type],
  messageId: string = crypto.randomUUID(),
): MultiplayerEnvelope<Type> {
  return {
    protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
    type,
    messageId,
    roomId,
    sender,
    body,
  }
}

export function encodeMultiplayerMessage<Type extends MultiplayerMessageType>(message: MultiplayerEnvelope<Type>): string {
  return JSON.stringify(message)
}

export function decodeMultiplayerMessage(
  raw: string,
  channelLabel?: MultiplayerChannelLabel,
): MultiplayerParseResult {
  let value: unknown

  try {
    value = JSON.parse(raw)
  } catch {
    return { ok: false, reason: 'invalid-message' }
  }

  if (!isRecord(value) || !hasExactKeys(value, ['protocolVersion', 'type', 'messageId', 'roomId', 'sender', 'body'])) {
    return { ok: false, reason: 'invalid-message' }
  }
  if (value.protocolVersion !== MULTIPLAYER_PROTOCOL_VERSION) {
    return { ok: false, reason: 'unsupported-version' }
  }
  if (typeof value.type !== 'string') {
    return { ok: false, reason: 'invalid-message' }
  }
  if (!dataChannelTypes.has(value.type as MultiplayerMessageType)) {
    return { ok: false, reason: 'unknown-message-type' }
  }

  const type = value.type as MultiplayerMessageType
  if (channelLabel && channelForMessageType(type) !== channelLabel) {
    return { ok: false, reason: 'wrong-channel' }
  }
  if (!isUuid(value.messageId) || !isRoomId(value.roomId) || !isSender(value.sender)) {
    return { ok: false, reason: 'invalid-message' }
  }
  if (!isValidBody(type, value.body, value.sender as MultiplayerSender)) {
    return { ok: false, reason: 'invalid-message' }
  }

  return {
    ok: true,
    message: value as unknown as MultiplayerMessage,
  }
}

export function channelForMessageType(type: MultiplayerMessageType): MultiplayerChannelLabel {
  if (controlChannelTypes.has(type)) {
    return MULTIPLAYER_CONTROL_CHANNEL_LABEL
  }

  if (stateChannelTypes.has(type)) {
    return MULTIPLAYER_STATE_CHANNEL_LABEL
  }

  throw new Error(`Unknown multiplayer message type ${type}.`)
}

export function isUuid(value: unknown): value is string {
  return typeof value === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

export function isRoomId(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 16 && /^[A-Za-z0-9_-]+$/.test(value)
}

export function isPlayerId(value: unknown): value is MultiplayerPlayerId {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value)
}

function isSender(value: unknown): value is MultiplayerSender {
  if (
    !isRecord(value)
    || !hasExactKeys(value, ['role', 'peerId', 'playerId'])
    || !isUuid(value.peerId)
  ) {
    return false
  }

  return (value.role === 'host' && value.playerId === null)
    || (value.role === 'guest' && isPlayerId(value.playerId))
}

function isValidBody(type: MultiplayerMessageType, value: unknown, sender: MultiplayerSender): boolean {
  if (!isRecord(value)) {
    return false
  }

  switch (type) {
    case 'lobby.state':
      return hasExactKeys(value, ['players']) && isLobbyPlayers(value.players)
    case 'guest.lobby-control':
      return hasExactKeys(value, ['playerId', 'controlKind', 'deviceLabel'])
        && isPlayerId(value.playerId)
        && value.playerId === sender.playerId
        && isLobbyControlKind(value.controlKind)
        && typeof value.deviceLabel === 'string'
        && value.deviceLabel.length > 0
    case 'match.start':
      return hasExactKeys(value, ['matchId', 'startTick', 'simulationTickRate', 'snapshotRate', 'activePlayerIds'])
        && isUuid(value.matchId)
        && isNonNegativeInteger(value.startTick)
        && value.simulationTickRate === MULTIPLAYER_SIMULATION_TICK_RATE
        && value.snapshotRate === MULTIPLAYER_SNAPSHOT_RATE
        && isActivePlayerIds(value.activePlayerIds)
    case 'guest.input':
      return hasExactKeys(value, ['matchId', 'inputSeq', 'clientTick', 'playerId', 'move', 'aim', 'fire', 'switchWeapon'])
        && isUuid(value.matchId)
        && isPositiveInteger(value.inputSeq)
        && isNonNegativeInteger(value.clientTick)
        && isPlayerId(value.playerId)
        && value.playerId === sender.playerId
        && isVector(value.move)
        && isVector(value.aim)
        && typeof value.fire === 'boolean'
        && weaponSwitchIntents.has(value.switchWeapon as MultiplayerWeaponSwitchIntent)
    case 'host.snapshot':
      return hasExactKeys(value, [
        'matchId',
        'snapshotSeq',
        'hostTick',
        'lastAppliedInputSeq',
        'phase',
        'wave',
        'score',
        'survivalTimeMs',
        'weaponDefinitions',
        'entities',
      ])
        && isUuid(value.matchId)
        && isPositiveInteger(value.snapshotSeq)
        && isNonNegativeInteger(value.hostTick)
        && isLastAppliedInputSeq(value.lastAppliedInputSeq)
        && (value.phase === 'playing' || value.phase === 'paused' || value.phase === 'ended')
        && isNonNegativeInteger(value.wave)
        && isNonNegativeInteger(value.score)
        && isNonNegativeFinite(value.survivalTimeMs)
        && isWeaponDefinitionSnapshots(value.weaponDefinitions)
        && isSnapshotEntities(value.entities)
    case 'host.event':
      return hasExactKeys(value, ['matchId', 'eventSeq', 'hostTick', 'kind', 'data'])
        && isUuid(value.matchId)
        && isPositiveInteger(value.eventSeq)
        && isNonNegativeInteger(value.hostTick)
        && eventKinds.has(value.kind as MultiplayerEventKind)
        && isRecord(value.data)
    case 'match.pause-request':
      return hasExactKeys(value, ['matchId', 'paused'])
        && isUuid(value.matchId)
        && typeof value.paused === 'boolean'
    case 'match.pause-state':
      return hasExactKeys(value, ['matchId', 'paused', 'hostTick', 'reason'])
        && isUuid(value.matchId)
        && typeof value.paused === 'boolean'
        && isNonNegativeInteger(value.hostTick)
        && (value.reason === 'host-toggle' || value.reason === 'guest-request')
    case 'session.leave':
      return hasExactKeys(value, ['matchId', 'reason'])
        && (value.matchId === null || isUuid(value.matchId))
        && (value.reason === 'left' || value.reason === 'closed-page' || value.reason === 'room-closed')
    case 'session.ping':
      return hasExactKeys(value, ['matchId', 'pingSeq', 'hostTick'])
        && isUuid(value.matchId)
        && isPositiveInteger(value.pingSeq)
        && isNonNegativeInteger(value.hostTick)
    case 'session.pong':
      return hasExactKeys(value, ['matchId', 'pingSeq'])
        && isUuid(value.matchId)
        && isPositiveInteger(value.pingSeq)
    case 'match.end':
      return hasExactKeys(value, ['matchId', 'hostTick', 'result'])
        && isUuid(value.matchId)
        && isNonNegativeInteger(value.hostTick)
        && isRunResult(value.result)
  }
}

function isLobbyControlKind(value: unknown): value is MultiplayerLobbyControlKind {
  return value === 'wasd' || value === 'arrows' || value === 'mouse' || value === 'joystick'
}

function isLobbyPlayers(value: unknown): value is MultiplayerLobbyPlayerState[] {
  if (!Array.isArray(value)) {
    return false
  }

  const seenPlayerIds = new Set<MultiplayerPlayerId>()

  for (const player of value) {
    if (
      !isRecord(player)
      || !hasExactKeys(player, ['playerId', 'role', 'connected'])
      || !isPlayerId(player.playerId)
      || (player.role !== 'host' && player.role !== 'guest')
      || typeof player.connected !== 'boolean'
    ) {
      return false
    }

    if (seenPlayerIds.has(player.playerId)) {
      return false
    }

    seenPlayerIds.add(player.playerId)
  }

  return true
}

function isActivePlayerIds(value: unknown): value is MultiplayerActivePlayerIds {
  if (!Array.isArray(value) || value.length === 0) {
    return false
  }

  const playerIds = new Set<MultiplayerPlayerId>()

  for (const playerId of value) {
    if (!isPlayerId(playerId) || playerIds.has(playerId)) {
      return false
    }
    playerIds.add(playerId)
  }

  return true
}

function isLastAppliedInputSeq(value: unknown): value is Partial<Record<MultiplayerPlayerId, number>> {
  return isRecord(value) && Object.entries(value).every(([playerId, inputSeq]) =>
    isPlayerId(playerId) && isNonNegativeInteger(inputSeq))
}

function isSnapshotEntities(value: unknown): value is MultiplayerSnapshotEntities {
  return isRecord(value)
    && hasExactKeys(value, ['players', 'enemies', 'projectiles', 'pickups', 'arenaObjects'])
    && Array.isArray(value.players)
    && Array.isArray(value.enemies)
    && Array.isArray(value.projectiles)
    && Array.isArray(value.pickups)
    && Array.isArray(value.arenaObjects)
}

function isWeaponDefinitionSnapshots(value: unknown): value is MultiplayerWeaponDefinitionSnapshots {
  if (!isRecord(value) || !hasExactKeys(value, ['pistol', 'shotgun', 'grenade'])) {
    return false
  }

  return isWeaponDefinitionSnapshot(value.pistol)
    && isWeaponDefinitionSnapshot(value.shotgun)
    && isWeaponDefinitionSnapshot(value.grenade)
}

function isWeaponDefinitionSnapshot(value: unknown): value is MultiplayerWeaponDefinitionSnapshot {
  return isRecord(value)
    && hasExactKeys(value, ['cooldownTicks', 'aimCueDistance', 'spreadAngles', 'fuseTicks', 'blastRadius'])
    && isNonNegativeInteger(value.cooldownTicks)
    && isNonNegativeFinite(value.aimCueDistance)
    && Array.isArray(value.spreadAngles)
    && value.spreadAngles.every(angle => Number.isFinite(angle))
    && (value.fuseTicks === null || isNonNegativeInteger(value.fuseTicks))
    && (value.blastRadius === null || isNonNegativeFinite(value.blastRadius))
}

function isRunResult(value: unknown): value is MultiplayerRunResult {
  return isRecord(value)
    && hasExactKeys(value, ['score', 'waveReached', 'survivalTimeMs', 'enemiesDefeated'])
    && isNonNegativeInteger(value.score)
    && isNonNegativeInteger(value.waveReached)
    && isNonNegativeFinite(value.survivalTimeMs)
    && isNonNegativeInteger(value.enemiesDefeated)
}

function isVector(value: unknown): value is MultiplayerVector {
  return isRecord(value)
    && hasExactKeys(value, ['x', 'y'])
    && Number.isFinite(value.x)
    && Number.isFinite(value.y)
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

function isNonNegativeFinite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(value)

  return actual.length === keys.length && keys.every(key => Object.hasOwn(value, key))
}
