import {
  MULTIPLAYER_CONTROL_CHANNEL_LABEL,
  MULTIPLAYER_HEALTH_PING_INTERVAL_TICKS,
  MULTIPLAYER_SIMULATION_TICK_RATE,
  MULTIPLAYER_SNAPSHOT_RATE,
  MULTIPLAYER_STATE_CHANNEL_LABEL,
  type MultiplayerActivePlayerIds,
  type MultiplayerChannelLabel,
  type MultiplayerEventKind,
  type MultiplayerLobbyControlKind,
  type MultiplayerLeaveReason,
  type MultiplayerLobbyPlayerState,
  type MultiplayerMessage,
  type MultiplayerMessageBodyByType,
  type MultiplayerMessageType,
  type MultiplayerPhase,
  type MultiplayerPlayerId,
  type MultiplayerRunResult,
  type MultiplayerSender,
  type MultiplayerSnapshotEntities,
  type MultiplayerVector,
  type MultiplayerWeaponSwitchIntent,
  createMultiplayerMessage,
  decodeMultiplayerMessage,
  encodeMultiplayerMessage,
  isPlayerId,
  isUuid,
} from './protocol'
import type { GameSimulation } from '../simulation-core'
import {
  bevyGameplaySnapshotToSimulationSnapshot,
  type BevyLightyearGuestSession,
  type BevyLightyearHostPeerSession,
} from '../bevy-core'
import type {
  SimulationEvent,
  SimulationGameplayEventKind,
  SimulationLifecycle,
  SimulationSnapshot,
} from '../simulation'

export const MULTIPLAYER_CONTROL_CHANNEL_OPTIONS = {
  ordered: true,
} as const satisfies RTCDataChannelInit

export const MULTIPLAYER_STATE_CHANNEL_OPTIONS = {
  ordered: false,
  maxRetransmits: 0,
} as const satisfies RTCDataChannelInit

export type MultiplayerSessionStatus = 'connecting' | 'lobby' | 'running' | 'paused' | 'ended' | 'closed'
export type MultiplayerDataChannelState = 'connecting' | 'open' | 'closing' | 'closed'
export type MultiplayerDataChannelMessage = string | Uint8Array

export interface MultiplayerDataChannel {
  readonly label: string
  readonly readyState: MultiplayerDataChannelState
  send(data: MultiplayerDataChannelMessage): void
  close(): void
  addEventListener(type: 'message' | 'open' | 'close' | 'error', listener: EventListener): void
  removeEventListener(type: 'message' | 'open' | 'close' | 'error', listener: EventListener): void
}

export interface MultiplayerPeerChannels {
  control: MultiplayerDataChannel
  state: MultiplayerDataChannel
}

export interface HostPeerSessionOptions {
  roomId: string
  hostPeerId: string
  guestPeerId: string
  guestPlayerId: MultiplayerPlayerId
  channels: MultiplayerPeerChannels
  simulation: GameSimulation
  lobbyPlayers?: () => MultiplayerLobbyPlayerState[]
  peerCount?: () => number
  setGuestLobbyControl?: (controlKind: MultiplayerLobbyControlKind, deviceLabel: string) => void
  bevyLightyearSession?: BevyLightyearHostPeerSession
  nowMs?: () => number
}

export interface GuestPeerSessionOptions {
  roomId: string
  hostPeerId: string
  guestPeerId: string
  guestPlayerId: MultiplayerPlayerId
  channels: MultiplayerPeerChannels
  bevyLightyearSession?: BevyLightyearGuestSession
  nowMs?: () => number
}

export interface MultiplayerPeerHealthSnapshot {
  connectionState: MultiplayerDataChannelState
  peerLatencyMs: number | null
  lastMessageReceivedAtMs: number | null
  inboundMessagesPerSecond: number
  outboundMessagesPerSecond: number
  inboundBytesPerSecond: number
  outboundBytesPerSecond: number
  outboundSnapshotsPerSecond: number
  lastSnapshotBytes: number
}

export interface HostPeerSessionSnapshot {
  role: 'host'
  playerId: MultiplayerPlayerId
  status: MultiplayerSessionStatus
  matchId: string | null
  lastReceivedInputSeq: number
  lastSnapshotSeq: number
  lastEventSeq: number
  disconnectReason: MultiplayerLeaveReason | 'invalid-message' | 'channel-closed' | null
  health: MultiplayerPeerHealthSnapshot
}

export interface GuestInputState {
  clientTick: number
  move: MultiplayerVector
  aim: MultiplayerVector
  fire: boolean
  switchWeapon: MultiplayerWeaponSwitchIntent
}

export interface GuestPredictionInput extends GuestInputState {
  inputSeq: number
}

export interface GuestReconciliationState {
  lastAppliedInputSeq: number
  pendingInputs: GuestPredictionInput[]
}

export interface GuestRenderState {
  previousSnapshot: MultiplayerMessageBodyByType['host.snapshot'] | null
  currentSnapshot: MultiplayerMessageBodyByType['host.snapshot'] | null
  interpolationAlpha: number
  reconciliation: GuestReconciliationState
  events: MultiplayerMessageBodyByType['host.event'][]
}

export interface GuestPeerSessionSnapshot {
  role: 'guest'
  playerId: MultiplayerPlayerId
  status: MultiplayerSessionStatus
  matchId: string | null
  inputSeq: number
  lastSnapshotSeq: number
  lastEventSeq: number
  pauseRequested: boolean
  disconnectReason: MultiplayerLeaveReason | 'invalid-message' | 'channel-closed' | null
  health: MultiplayerPeerHealthSnapshot
  lobbyPlayers: MultiplayerLobbyPlayerState[]
  render: GuestRenderState
  bevyLightyear: {
    receivedSnapshotCount: number
    lastSnapshotTick: number | null
  }
  matchResult: MultiplayerRunResult | null
}

type ReceivedMessage = MultiplayerMessage & { type: MultiplayerMessageType }
type MessageHealthSample = {
  atMs: number
  bytes: number
}

const SESSION_HEALTH_WINDOW_MS = 1000
const SESSION_HEALTH_SAMPLE_SIZE = 120

const gameplayEventKinds = new Set<SimulationGameplayEventKind>([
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

export function createHostDataChannels(
  connection: Pick<RTCPeerConnection, 'createDataChannel'>,
): MultiplayerPeerChannels {
  return {
    control: connection.createDataChannel(MULTIPLAYER_CONTROL_CHANNEL_LABEL, MULTIPLAYER_CONTROL_CHANNEL_OPTIONS),
    state: connection.createDataChannel(MULTIPLAYER_STATE_CHANNEL_LABEL, MULTIPLAYER_STATE_CHANNEL_OPTIONS),
  }
}

export function createHostPeerSession(options: HostPeerSessionOptions): HostPeerSession {
  return new HostPeerSession(options)
}

export function createGuestPeerSession(options: GuestPeerSessionOptions): GuestPeerSession {
  return new GuestPeerSession(options)
}

export class HostPeerSession {
  private readonly control: MultiplayerDataChannel
  private readonly state: MultiplayerDataChannel
  private readonly hostSender: MultiplayerSender
  private readonly guestSender: MultiplayerSender
  private status: MultiplayerSessionStatus = 'connecting'
  private matchId: string | null = null
  private lastReceivedInputSeq = 0
  private lastSnapshotSeq = 0
  private lastSnapshotTick: number | null = null
  private lastEventSeq = 0
  private disconnectReason: HostPeerSessionSnapshot['disconnectReason'] = null
  private healthPingSeq = 0
  private lastHealthPingTick: number | null = null
  private lastMessageReceivedAtMs: number | null = null
  private lastSnapshotBytes = 0
  private peerLatencyMs: number | null = null
  private readonly pendingHealthPings = new Map<number, number>()
  private readonly inboundHealthSamples: MessageHealthSample[] = []
  private readonly outboundHealthSamples: MessageHealthSample[] = []
  private readonly outboundSnapshotSamples: MessageHealthSample[] = []

  private readonly handleControlMessage: EventListener = (event) => {
    this.handleChannelMessage(MULTIPLAYER_CONTROL_CHANNEL_LABEL, event)
  }

  private readonly handleStateMessage: EventListener = (event) => {
    this.handleChannelMessage(MULTIPLAYER_STATE_CHANNEL_LABEL, event)
  }

  private readonly handleOpen: EventListener = () => {
    this.syncOpenState()
  }

  private readonly handleClose: EventListener = () => {
    this.closeFromPeer('channel-closed')
  }

  constructor(private readonly options: HostPeerSessionOptions) {
    this.control = options.channels.control
    this.state = options.channels.state
    this.assertChannelLabels()
    this.hostSender = {
      role: 'host',
      peerId: options.hostPeerId,
      playerId: null,
    }
    this.guestSender = {
      role: 'guest',
      peerId: options.guestPeerId,
      playerId: options.guestPlayerId,
    }
    this.options.simulation.recordPeerCount(this.options.peerCount?.() ?? 1)
    this.attach()
    this.syncOpenState()
  }

  snapshot(): HostPeerSessionSnapshot {
    return {
      role: 'host',
      playerId: this.options.guestPlayerId,
      status: this.status,
      matchId: this.matchId,
      lastReceivedInputSeq: this.lastReceivedInputSeq,
      lastSnapshotSeq: this.lastSnapshotSeq,
      lastEventSeq: this.lastEventSeq,
      disconnectReason: this.disconnectReason,
      health: this.healthSnapshot(),
    }
  }

  startMatch(activePlayerIds: MultiplayerActivePlayerIds = [this.options.guestPlayerId]): void {
    this.requireOpen()
    const beforeStart = this.options.simulation.inspect()
    const matchId = beforeStart.state.match.id

    assertProtocolMatchId(matchId)
    assertActivePlayerIds(activePlayerIds)
    this.options.simulation.start()
    this.matchId = matchId
    this.status = 'running'
    this.lastReceivedInputSeq = 0
    this.lastSnapshotSeq = 0
    this.lastSnapshotTick = null
    this.lastEventSeq = 0
    this.sendLobbyState()
    this.sendControl('match.start', {
      matchId: this.matchId,
      startTick: 0,
      simulationTickRate: MULTIPLAYER_SIMULATION_TICK_RATE,
      snapshotRate: MULTIPLAYER_SNAPSHOT_RATE,
      activePlayerIds,
    })
    this.publishEvents(this.options.simulation.inspect().events.slice(beforeStart.events.length))
    this.publishSnapshot(undefined, false)
  }

  step(elapsedMs: number): void {
    this.publishStep(this.options.simulation.step(elapsedMs))
  }

  publishStepResult(result: ReturnType<GameSimulation['step']>): void {
    this.publishStep(result)
  }

  stepTicks(tickCount: number): void {
    if (!Number.isInteger(tickCount) || tickCount < 0) {
      throw new Error('Simulation tick count must be a non-negative integer.')
    }

    for (let tick = 0; tick < tickCount; tick += 1) {
      this.publishStep(this.options.simulation.stepTicks(1))

      if (this.status === 'ended' || this.status === 'closed') {
        return
      }
    }
  }

  setPaused(paused: boolean, reason: 'host-toggle' | 'guest-request' = 'host-toggle'): void {
    if (!this.matchId || this.status === 'closed') {
      return
    }

    if (paused) {
      this.options.simulation.pause()
    } else {
      this.options.simulation.resume()
    }

    const snapshot = this.options.simulation.snapshot()
    this.status = statusForLifecycle(snapshot.lifecycle)
    this.sendControl('match.pause-state', {
      matchId: this.matchId,
      paused: snapshot.lifecycle === 'paused',
      hostTick: snapshot.tick,
      reason,
    })
    this.publishSnapshot(snapshot)
  }

  endMatch(): void {
    if (!this.matchId || this.status === 'closed') {
      return
    }

    this.options.simulation.end()
    this.status = 'ended'
    const snapshot = this.options.simulation.snapshot()
    this.publishSnapshot(snapshot)
    this.sendMatchEnd(snapshot)
  }

  returnToLobby(): void {
    if (this.status === 'closed') {
      return
    }

    this.status = 'lobby'
    this.matchId = null
    this.lastReceivedInputSeq = 0
    this.lastSnapshotSeq = 0
    this.lastSnapshotTick = null
    this.lastEventSeq = 0
    this.pendingHealthPings.clear()
    this.sendLobbyState()
  }

  leave(reason: MultiplayerLeaveReason): void {
    if (this.status !== 'closed') {
      this.sendControl('session.leave', {
        matchId: this.matchId,
        reason,
      })
    }

    this.closeLocal(reason)
  }

  private publishStep(result: ReturnType<GameSimulation['step']>): void {
    this.publishEvents(result.events)

    if (result.ticksAdvanced === 0) {
      return
    }

    const inspection = this.options.simulation.inspect()
    const lifecycle = inspection.state.match.lifecycle
    const tick = inspection.state.clock.tick

    this.status = statusForLifecycle(lifecycle)

    if (lifecycle === 'ended') {
      const snapshot = this.options.simulation.snapshot()
      this.publishSnapshot(snapshot)
      this.sendMatchEnd(snapshot)
      return
    }

    if (lifecycle === 'running' && tick % 3 === 0 && tick !== this.lastSnapshotTick) {
      this.publishSnapshot()
    }

    const bevyFlush = this.options.bevyLightyearSession?.flushOutboundWithMetrics()
    if (bevyFlush && bevyFlush.packetCount > 0) {
      this.lastSnapshotBytes = bevyFlush.byteCount
      this.recordOutbound(bevyFlush.byteCount)
      this.recordSnapshotSend(bevyFlush.byteCount)
      this.options.simulation.recordOutboundSnapshot(bevyFlush.byteCount, this.nowMs(), true)
    }

    if (lifecycle === 'running') {
      this.publishHealthPing(tick)
    }
  }

  private publishEvents(events: readonly SimulationEvent[]): void {
    for (const event of events) {
      if (!gameplayEventKinds.has(event.kind as SimulationGameplayEventKind)) {
        continue
      }

      this.lastEventSeq += 1
      this.sendControl('host.event', {
        matchId: this.requireMatchId(),
        eventSeq: this.lastEventSeq,
        hostTick: event.tick,
        kind: event.kind as MultiplayerEventKind,
        data: eventData(event),
      })
    }
  }

  private publishSnapshot(
    snapshot: SimulationSnapshot = this.options.simulation.snapshot(),
    countTowardCadence = true,
  ): void {
    if (!this.matchId || snapshot.lifecycle === 'lobby') {
      return
    }

    this.lastSnapshotSeq = snapshot.snapshotSeq
    this.lastSnapshotTick = snapshot.tick
    if (this.options.bevyLightyearSession) {
      this.lastSnapshotBytes = 0
      return
    }

    const bytes = this.sendState('host.snapshot', simulationSnapshotToHostSnapshot(snapshot))
    this.lastSnapshotBytes = bytes
    if (countTowardCadence) {
      this.recordSnapshotSend(bytes)
    }
    this.options.simulation.recordOutboundSnapshot(bytes, this.nowMs(), countTowardCadence)
  }

  private sendMatchEnd(snapshot: SimulationSnapshot): void {
    if (!this.matchId || !snapshot.match.result) {
      return
    }

    this.sendControl('match.end', {
      matchId: this.matchId,
      hostTick: snapshot.tick,
      result: {
        score: snapshot.match.result.score,
        waveReached: snapshot.match.result.waveReached,
        survivalTimeMs: Math.round(snapshot.match.result.survivalTicks * 1000 / snapshot.tickRate),
        enemiesDefeated: snapshot.match.result.enemiesDefeated,
      },
    })
  }

  private publishHealthPing(hostTick: number): void {
    if (
      !this.matchId
      || (
        this.lastHealthPingTick !== null
        && hostTick - this.lastHealthPingTick < MULTIPLAYER_HEALTH_PING_INTERVAL_TICKS
      )
    ) {
      return
    }

    this.healthPingSeq += 1
    this.lastHealthPingTick = hostTick
    this.pendingHealthPings.set(this.healthPingSeq, this.nowMs())
    this.sendControl('session.ping', {
      matchId: this.matchId,
      pingSeq: this.healthPingSeq,
      hostTick,
    })
  }

  private handleHealthPong(body: MultiplayerMessageBodyByType['session.pong']): void {
    if (body.matchId !== this.matchId) {
      this.closeFromPeer('invalid-message')
      return
    }

    const sentAtMs = this.pendingHealthPings.get(body.pingSeq)

    if (sentAtMs === undefined) {
      return
    }

    this.pendingHealthPings.delete(body.pingSeq)
    this.peerLatencyMs = Math.max(0, Math.round((this.nowMs() - sentAtMs) * 100) / 100)
  }

  private handleChannelMessage(channelLabel: MultiplayerChannelLabel, event: Event): void {
    if (this.status === 'closed') {
      return
    }

    const data = readMessageData(event)

    if (typeof data !== 'string') {
      if (channelLabel === MULTIPLAYER_STATE_CHANNEL_LABEL && this.options.bevyLightyearSession) {
        this.recordInbound(messageByteLength(data))
        return
      }

      this.closeFromPeer('invalid-message')
      return
    }

    this.recordInbound(data.length)
    const parsed = decodeMultiplayerMessage(data, channelLabel)

    if (!parsed.ok || !this.isExpectedGuestMessage(parsed.message)) {
      this.closeFromPeer('invalid-message')
      return
    }

    this.handleGuestMessage(parsed.message)
  }

  private handleGuestMessage(message: ReceivedMessage): void {
    switch (message.type) {
      case 'guest.lobby-control':
        this.handleGuestLobbyControl(message.body)
        return
      case 'guest.input':
        this.handleGuestInput(message.body)
        return
      case 'match.pause-request':
        if (message.body.matchId !== this.matchId) {
          this.closeFromPeer('invalid-message')
          return
        }
        this.setPaused(message.body.paused, 'guest-request')
        return
      case 'session.pong':
        this.handleHealthPong(message.body)
        return
      case 'session.leave':
        this.closeFromPeer(message.body.reason)
        return
      default:
        this.closeFromPeer('invalid-message')
    }
  }

  private handleGuestLobbyControl(body: MultiplayerMessageBodyByType['guest.lobby-control']): void {
    if (body.playerId !== this.options.guestPlayerId) {
      this.closeFromPeer('invalid-message')
      return
    }

    if (this.options.simulation.inspect().state.match.lifecycle !== 'lobby') {
      return
    }

    this.options.setGuestLobbyControl?.(body.controlKind, body.deviceLabel)
  }

  private handleGuestInput(body: MultiplayerMessageBodyByType['guest.input']): void {
    if (body.matchId !== this.matchId || body.playerId !== this.options.guestPlayerId) {
      this.closeFromPeer('invalid-message')
      return
    }

    if (body.inputSeq <= this.lastReceivedInputSeq) {
      return
    }

    if (this.options.simulation.inspect().state.match.lifecycle !== 'running') {
      return
    }

    this.lastReceivedInputSeq = body.inputSeq
    this.options.simulation.queueCommand({
      kind: 'player-input',
      playerId: this.options.guestPlayerId,
      inputSeq: body.inputSeq,
      movement: body.move,
      aim: body.aim,
      firing: body.fire,
      switchWeapon: body.switchWeapon,
    })
  }

  sendLobbyState(): void {
    if (this.status !== 'lobby' || this.control.readyState !== 'open') {
      return
    }

    this.sendControl('lobby.state', {
      players: this.options.lobbyPlayers?.() ?? [{
        playerId: this.options.guestPlayerId,
        role: 'guest',
        connected: true,
      }],
    })
  }

  private healthSnapshot(): MultiplayerPeerHealthSnapshot {
    const nowMs = this.nowMs()

    pruneSamples(this.inboundHealthSamples, nowMs)
    pruneSamples(this.outboundHealthSamples, nowMs)
    pruneSamples(this.outboundSnapshotSamples, nowMs)

    return {
      connectionState: combinedConnectionState(this.control.readyState, this.state.readyState),
      peerLatencyMs: this.peerLatencyMs,
      lastMessageReceivedAtMs: this.lastMessageReceivedAtMs,
      inboundMessagesPerSecond: this.inboundHealthSamples.length,
      outboundMessagesPerSecond: this.outboundHealthSamples.length,
      inboundBytesPerSecond: sumBytes(this.inboundHealthSamples),
      outboundBytesPerSecond: sumBytes(this.outboundHealthSamples),
      outboundSnapshotsPerSecond: this.outboundSnapshotSamples.length,
      lastSnapshotBytes: this.lastSnapshotBytes,
    }
  }

  private recordInbound(bytes: number): void {
    this.lastMessageReceivedAtMs = this.nowMs()
    pushSample(this.inboundHealthSamples, { atMs: this.lastMessageReceivedAtMs, bytes })
  }

  private recordOutbound(bytes: number): void {
    pushSample(this.outboundHealthSamples, { atMs: this.nowMs(), bytes })
  }

  private recordSnapshotSend(bytes: number): void {
    pushSample(this.outboundSnapshotSamples, { atMs: this.nowMs(), bytes })
  }

  private nowMs(): number {
    return this.options.nowMs?.() ?? performance.now()
  }

  private sendControl<Type extends MultiplayerMessageType>(
    type: Type,
    body: MultiplayerMessageBodyByType[Type],
  ): number {
    const encoded = this.encode(type, body)

    this.recordOutbound(encoded.length)
    this.control.send(encoded)
    return encoded.length
  }

  private sendState<Type extends MultiplayerMessageType>(
    type: Type,
    body: MultiplayerMessageBodyByType[Type],
  ): number {
    const encoded = this.encode(type, body)

    this.recordOutbound(encoded.length)
    this.state.send(encoded)
    return encoded.length
  }

  private encode<Type extends MultiplayerMessageType>(
    type: Type,
    body: MultiplayerMessageBodyByType[Type],
  ): string {
    return encodeMultiplayerMessage(createMultiplayerMessage(type, this.options.roomId, this.hostSender, body))
  }

  private isExpectedGuestMessage(message: MultiplayerMessage): boolean {
    return message.roomId === this.options.roomId
      && message.sender.role === 'guest'
      && message.sender.peerId === this.options.guestPeerId
      && message.sender.playerId === this.options.guestPlayerId
      && (
        message.type === 'guest.input'
        || message.type === 'guest.lobby-control'
        || message.type === 'match.pause-request'
        || message.type === 'session.pong'
        || message.type === 'session.leave'
      )
  }

  private requireOpen(): void {
    if (this.status === 'closed' || this.control.readyState !== 'open' || this.state.readyState !== 'open') {
      throw new Error('Cannot use a multiplayer peer session before both DataChannels are open.')
    }
  }

  private requireMatchId(): string {
    if (!this.matchId) {
      throw new Error('Cannot publish match state before a match starts.')
    }

    return this.matchId
  }

  private syncOpenState(): void {
    if (this.status !== 'connecting' || this.control.readyState !== 'open' || this.state.readyState !== 'open') {
      return
    }

    this.status = 'lobby'
    this.sendLobbyState()
  }

  private closeFromPeer(reason: HostPeerSessionSnapshot['disconnectReason']): void {
    if (this.status === 'closed') {
      return
    }

    this.disconnectReason = reason
    this.status = 'closed'
    this.options.simulation.recordPeerCount(this.options.peerCount?.() ?? 0)
    this.detach()
    this.options.bevyLightyearSession?.dispose()
    if (reason !== 'invalid-message') {
      removeGuestPlayer(this.options.simulation, this.options.guestPlayerId)
    }
    this.closeChannels()
  }

  private closeLocal(reason: MultiplayerLeaveReason): void {
    this.disconnectReason = reason
    this.status = 'closed'
    this.options.simulation.recordPeerCount(this.options.peerCount?.() ?? 0)
    this.detach()
    this.options.bevyLightyearSession?.dispose()
    this.closeChannels()
  }

  private closeChannels(): void {
    if (this.control.readyState !== 'closed') {
      this.control.close()
    }
    if (this.state.readyState !== 'closed') {
      this.state.close()
    }
  }

  private attach(): void {
    this.control.addEventListener('message', this.handleControlMessage)
    this.state.addEventListener('message', this.handleStateMessage)
    this.control.addEventListener('open', this.handleOpen)
    this.state.addEventListener('open', this.handleOpen)
    this.control.addEventListener('close', this.handleClose)
    this.state.addEventListener('close', this.handleClose)
    this.control.addEventListener('error', this.handleClose)
    this.state.addEventListener('error', this.handleClose)
  }

  private detach(): void {
    this.control.removeEventListener('message', this.handleControlMessage)
    this.state.removeEventListener('message', this.handleStateMessage)
    this.control.removeEventListener('open', this.handleOpen)
    this.state.removeEventListener('open', this.handleOpen)
    this.control.removeEventListener('close', this.handleClose)
    this.state.removeEventListener('close', this.handleClose)
    this.control.removeEventListener('error', this.handleClose)
    this.state.removeEventListener('error', this.handleClose)
  }

  private assertChannelLabels(): void {
    if (this.control.label !== MULTIPLAYER_CONTROL_CHANNEL_LABEL || this.state.label !== MULTIPLAYER_STATE_CHANNEL_LABEL) {
      throw new Error('Multiplayer peer sessions require the canonical DataChannel labels.')
    }
  }
}

export class GuestPeerSession {
  private readonly control: MultiplayerDataChannel
  private readonly state: MultiplayerDataChannel
  private readonly guestSender: MultiplayerSender
  private status: MultiplayerSessionStatus = 'connecting'
  private matchId: string | null = null
  private inputSeq = 0
  private lastSnapshotSeq = 0
  private lastEventSeq = 0
  private pauseRequested = false
  private disconnectReason: GuestPeerSessionSnapshot['disconnectReason'] = null
  private previousSnapshot: MultiplayerMessageBodyByType['host.snapshot'] | null = null
  private currentSnapshot: MultiplayerMessageBodyByType['host.snapshot'] | null = null
  private lastSnapshotReceivedAtMs: number | null = null
  private lobbyPlayers: MultiplayerLobbyPlayerState[] = []
  private pendingInputs: GuestPredictionInput[] = []
  private events: MultiplayerMessageBodyByType['host.event'][] = []
  private matchResult: MultiplayerRunResult | null = null
  private lastMessageReceivedAtMs: number | null = null
  private lastSnapshotBytes = 0
  private readonly inboundHealthSamples: MessageHealthSample[] = []
  private readonly outboundHealthSamples: MessageHealthSample[] = []
  private readonly inboundSnapshotSamples: MessageHealthSample[] = []
  private bevyLightyearReceivedSnapshotCount = 0
  private bevyLightyearLastSnapshotTick: number | null = null
  private bevyLightyearSimulationSnapshot: SimulationSnapshot | null = null

  private readonly handleControlMessage: EventListener = (event) => {
    this.handleChannelMessage(MULTIPLAYER_CONTROL_CHANNEL_LABEL, event)
  }

  private readonly handleStateMessage: EventListener = (event) => {
    this.handleChannelMessage(MULTIPLAYER_STATE_CHANNEL_LABEL, event)
  }

  private readonly handleOpen: EventListener = () => {
    this.syncOpenState()
  }

  private readonly handleClose: EventListener = () => {
    this.closeFromPeer('channel-closed')
  }

  constructor(private readonly options: GuestPeerSessionOptions) {
    this.control = options.channels.control
    this.state = options.channels.state
    this.assertChannelLabels()
    this.guestSender = {
      role: 'guest',
      peerId: options.guestPeerId,
      playerId: options.guestPlayerId,
    }
    this.attach()
    this.syncOpenState()
  }

  snapshot(): GuestPeerSessionSnapshot {
    this.syncBevyLightyearSnapshots()

    return {
      role: 'guest',
      playerId: this.options.guestPlayerId,
      status: this.status,
      matchId: this.matchId,
      inputSeq: this.inputSeq,
      lastSnapshotSeq: this.lastSnapshotSeq,
      lastEventSeq: this.lastEventSeq,
      pauseRequested: this.pauseRequested,
      disconnectReason: this.disconnectReason,
      health: this.healthSnapshot(),
      lobbyPlayers: clone(this.lobbyPlayers),
      render: {
        previousSnapshot: clone(this.previousSnapshot),
        currentSnapshot: clone(this.currentSnapshot),
        interpolationAlpha: hostSnapshotInterpolationAlpha(
          this.previousSnapshot,
          this.currentSnapshot,
          this.lastSnapshotReceivedAtMs,
          this.nowMs(),
        ),
        reconciliation: {
          lastAppliedInputSeq: this.currentSnapshot?.lastAppliedInputSeq[this.options.guestPlayerId] ?? 0,
          pendingInputs: clone(this.pendingInputs),
        },
        events: clone(this.events),
      },
      bevyLightyear: {
        receivedSnapshotCount: this.bevyLightyearReceivedSnapshotCount,
        lastSnapshotTick: this.bevyLightyearLastSnapshotTick,
      },
      matchResult: clone(this.matchResult),
    }
  }

  sendInput(input: GuestInputState): number {
    if (!this.matchId || this.status !== 'running') {
      throw new Error('Cannot send guest input before the host starts a running match.')
    }

    this.inputSeq += 1
    const pendingInput = {
      ...clone(input),
      inputSeq: this.inputSeq,
    }

    this.pendingInputs.push(pendingInput)
    if (this.options.bevyLightyearSession) {
      this.options.bevyLightyearSession.queueInput({
        playerId: this.options.guestPlayerId,
        inputSeq: this.inputSeq,
        movement: [input.move.x, input.move.y],
        aim: [input.aim.x, input.aim.y],
        firing: input.fire,
        switchWeapon: input.switchWeapon,
      })
      this.options.bevyLightyearSession.stepTicks(1)
      this.options.bevyLightyearSession.flushOutbound()
    } else {
      this.sendState('guest.input', {
        matchId: this.matchId,
        inputSeq: this.inputSeq,
        clientTick: input.clientTick,
        playerId: this.options.guestPlayerId,
        move: input.move,
        aim: input.aim,
        fire: input.fire,
        switchWeapon: input.switchWeapon,
      })
    }

    return this.inputSeq
  }

  setLobbyControl(controlKind: MultiplayerLobbyControlKind, deviceLabel: string): void {
    if (this.status !== 'lobby') {
      return
    }

    this.sendControl('guest.lobby-control', {
      playerId: this.options.guestPlayerId,
      controlKind,
      deviceLabel,
    })
  }

  requestPause(paused: boolean): void {
    if (!this.matchId) {
      return
    }

    this.pauseRequested = paused
    this.sendControl('match.pause-request', {
      matchId: this.matchId,
      paused,
    })
  }

  leave(reason: MultiplayerLeaveReason): void {
    if (this.status !== 'closed') {
      this.sendControl('session.leave', {
        matchId: this.matchId,
        reason,
      })
    }

    this.closeLocal(reason)
  }

  private syncBevyLightyearSnapshots(): void {
    if (!this.options.bevyLightyearSession) {
      return
    }

    this.options.bevyLightyearSession.stepTicks(1)
    const snapshots = this.options.bevyLightyearSession.drainSnapshots()

    if (snapshots.length === 0) {
      return
    }

    const lifecycle = lifecycleForGuestRenderStatus(this.status)

    for (const snapshot of snapshots) {
      this.bevyLightyearReceivedSnapshotCount += 1
      this.bevyLightyearLastSnapshotTick = snapshot.tick

      if (!this.matchId || !lifecycle) {
        continue
      }

      const simulationSnapshot = bevyGameplaySnapshotToSimulationSnapshot(snapshot, {
        matchId: this.matchId,
        lifecycle,
        snapshotSeq: this.bevyLightyearReceivedSnapshotCount,
        previousSnapshot: this.bevyLightyearSimulationSnapshot ?? undefined,
      })

      this.bevyLightyearSimulationSnapshot = simulationSnapshot
      this.applyHostSnapshot(simulationSnapshotToHostSnapshot(simulationSnapshot))
    }
  }

  private handleChannelMessage(channelLabel: MultiplayerChannelLabel, event: Event): void {
    if (this.status === 'closed') {
      return
    }

    const data = readMessageData(event)

    if (typeof data !== 'string') {
      if (channelLabel === MULTIPLAYER_STATE_CHANNEL_LABEL && this.options.bevyLightyearSession) {
        const bytes = messageByteLength(data)

        this.recordInbound(bytes)
        this.recordInboundSnapshot(bytes)
        return
      }

      this.closeFromPeer('invalid-message')
      return
    }

    this.recordInbound(data.length)
    const parsed = decodeMultiplayerMessage(data, channelLabel)

    if (!parsed.ok || !this.isExpectedHostMessage(parsed.message)) {
      this.closeFromPeer('invalid-message')
      return
    }

    if (parsed.message.type === 'host.snapshot' && !this.options.bevyLightyearSession) {
      this.recordInboundSnapshot(data.length)
    }

    this.handleHostMessage(parsed.message)
  }

  private handleHostMessage(message: ReceivedMessage): void {
    switch (message.type) {
      case 'lobby.state':
        this.lobbyPlayers = clone(message.body.players)
        this.status = 'lobby'
        this.matchId = null
        this.inputSeq = 0
        this.lastSnapshotSeq = 0
        this.lastEventSeq = 0
        this.pauseRequested = false
        this.previousSnapshot = null
        this.currentSnapshot = null
        this.lastSnapshotReceivedAtMs = null
        this.bevyLightyearReceivedSnapshotCount = 0
        this.bevyLightyearLastSnapshotTick = null
        this.bevyLightyearSimulationSnapshot = null
        this.pendingInputs = []
        this.events = []
        this.matchResult = null
        return
      case 'match.start':
        this.matchId = message.body.matchId
        this.status = 'running'
        this.inputSeq = 0
        this.pendingInputs = []
        this.previousSnapshot = null
        this.currentSnapshot = null
        this.lastSnapshotReceivedAtMs = null
        this.bevyLightyearReceivedSnapshotCount = 0
        this.bevyLightyearLastSnapshotTick = null
        this.bevyLightyearSimulationSnapshot = null
        this.matchResult = null
        return
      case 'host.snapshot':
        this.handleHostSnapshot(message.body)
        return
      case 'host.event':
        this.handleHostEvent(message.body)
        return
      case 'match.pause-state':
        if (message.body.matchId !== this.matchId) {
          this.closeFromPeer('invalid-message')
          return
        }
        this.status = message.body.paused ? 'paused' : 'running'
        this.currentSnapshot = this.currentSnapshot
          ? {
              ...this.currentSnapshot,
              phase: message.body.paused ? 'paused' : 'playing',
            }
          : null
        this.pauseRequested = false
        return
      case 'match.end':
        if (message.body.matchId !== this.matchId) {
          this.closeFromPeer('invalid-message')
          return
        }
        this.status = 'ended'
        this.matchResult = clone(message.body.result)
        return
      case 'session.leave':
        this.closeFromPeer(message.body.reason)
        return
      case 'session.ping':
        this.handleHealthPing(message.body)
        return
      default:
        this.closeFromPeer('invalid-message')
    }
  }

  private handleHostSnapshot(body: MultiplayerMessageBodyByType['host.snapshot']): void {
    if (this.options.bevyLightyearSession) {
      return
    }

    this.applyHostSnapshot(body)
  }

  private applyHostSnapshot(body: MultiplayerMessageBodyByType['host.snapshot']): void {
    if (body.matchId !== this.matchId) {
      this.closeFromPeer('invalid-message')
      return
    }

    if (body.snapshotSeq <= this.lastSnapshotSeq) {
      return
    }

    this.previousSnapshot = this.currentSnapshot
    this.currentSnapshot = clone(body)
    this.lastSnapshotReceivedAtMs = this.nowMs()
    this.lastSnapshotSeq = body.snapshotSeq
    this.status = statusForPhase(body.phase)

    const appliedInputSeq = body.lastAppliedInputSeq[this.options.guestPlayerId] ?? 0
    this.pendingInputs = this.pendingInputs.filter(input => input.inputSeq > appliedInputSeq)
  }

  private handleHostEvent(body: MultiplayerMessageBodyByType['host.event']): void {
    if (body.matchId !== this.matchId) {
      this.closeFromPeer('invalid-message')
      return
    }

    if (body.eventSeq <= this.lastEventSeq) {
      return
    }

    this.lastEventSeq = body.eventSeq
    this.events.push(clone(body))
  }

  private handleHealthPing(body: MultiplayerMessageBodyByType['session.ping']): void {
    if (body.matchId !== this.matchId) {
      this.closeFromPeer('invalid-message')
      return
    }

    this.sendControl('session.pong', {
      matchId: body.matchId,
      pingSeq: body.pingSeq,
    })
  }

  private healthSnapshot(): MultiplayerPeerHealthSnapshot {
    const nowMs = this.nowMs()

    pruneSamples(this.inboundHealthSamples, nowMs)
    pruneSamples(this.outboundHealthSamples, nowMs)
    pruneSamples(this.inboundSnapshotSamples, nowMs)

    return {
      connectionState: combinedConnectionState(this.control.readyState, this.state.readyState),
      peerLatencyMs: null,
      lastMessageReceivedAtMs: this.lastMessageReceivedAtMs,
      inboundMessagesPerSecond: this.inboundHealthSamples.length,
      outboundMessagesPerSecond: this.outboundHealthSamples.length,
      inboundBytesPerSecond: sumBytes(this.inboundHealthSamples),
      outboundBytesPerSecond: sumBytes(this.outboundHealthSamples),
      outboundSnapshotsPerSecond: this.inboundSnapshotSamples.length,
      lastSnapshotBytes: this.lastSnapshotBytes,
    }
  }

  private recordInbound(bytes: number): void {
    this.lastMessageReceivedAtMs = this.nowMs()
    pushSample(this.inboundHealthSamples, { atMs: this.lastMessageReceivedAtMs, bytes })
  }

  private recordOutbound(bytes: number): void {
    pushSample(this.outboundHealthSamples, { atMs: this.nowMs(), bytes })
  }

  private recordInboundSnapshot(bytes: number): void {
    this.lastSnapshotBytes = bytes
    pushSample(this.inboundSnapshotSamples, { atMs: this.nowMs(), bytes })
  }

  private nowMs(): number {
    return this.options.nowMs?.() ?? performance.now()
  }

  private sendControl<Type extends MultiplayerMessageType>(
    type: Type,
    body: MultiplayerMessageBodyByType[Type],
  ): number {
    const encoded = this.encode(type, body)

    this.recordOutbound(encoded.length)
    this.control.send(encoded)
    return encoded.length
  }

  private sendState<Type extends MultiplayerMessageType>(
    type: Type,
    body: MultiplayerMessageBodyByType[Type],
  ): number {
    const encoded = this.encode(type, body)

    this.recordOutbound(encoded.length)
    this.state.send(encoded)
    return encoded.length
  }

  private encode<Type extends MultiplayerMessageType>(
    type: Type,
    body: MultiplayerMessageBodyByType[Type],
  ): string {
    return encodeMultiplayerMessage(createMultiplayerMessage(type, this.options.roomId, this.guestSender, body))
  }

  private isExpectedHostMessage(message: MultiplayerMessage): boolean {
    return message.roomId === this.options.roomId
      && message.sender.role === 'host'
      && message.sender.peerId === this.options.hostPeerId
      && message.sender.playerId === null
      && (
        message.type === 'lobby.state'
        || message.type === 'match.start'
        || message.type === 'host.snapshot'
        || message.type === 'host.event'
        || message.type === 'match.pause-state'
        || message.type === 'session.leave'
        || message.type === 'session.ping'
        || message.type === 'match.end'
      )
  }

  private requireOpen(): void {
    if (this.status === 'closed' || this.control.readyState !== 'open' || this.state.readyState !== 'open') {
      throw new Error('Cannot use a multiplayer peer session before both DataChannels are open.')
    }
  }

  private syncOpenState(): void {
    if (this.status !== 'connecting' || this.control.readyState !== 'open' || this.state.readyState !== 'open') {
      return
    }

    this.status = 'lobby'
  }

  private closeFromPeer(reason: GuestPeerSessionSnapshot['disconnectReason']): void {
    if (this.status === 'closed') {
      return
    }

    this.disconnectReason = reason
    this.status = 'closed'
    this.detach()
    this.options.bevyLightyearSession?.dispose()
    this.closeChannels()
  }

  private closeLocal(reason: MultiplayerLeaveReason): void {
    this.disconnectReason = reason
    this.status = 'closed'
    this.detach()
    this.options.bevyLightyearSession?.dispose()
    this.closeChannels()
  }

  private closeChannels(): void {
    if (this.control.readyState !== 'closed') {
      this.control.close()
    }
    if (this.state.readyState !== 'closed') {
      this.state.close()
    }
  }

  private attach(): void {
    this.control.addEventListener('message', this.handleControlMessage)
    this.state.addEventListener('message', this.handleStateMessage)
    this.control.addEventListener('open', this.handleOpen)
    this.state.addEventListener('open', this.handleOpen)
    this.control.addEventListener('close', this.handleClose)
    this.state.addEventListener('close', this.handleClose)
    this.control.addEventListener('error', this.handleClose)
    this.state.addEventListener('error', this.handleClose)
  }

  private detach(): void {
    this.control.removeEventListener('message', this.handleControlMessage)
    this.state.removeEventListener('message', this.handleStateMessage)
    this.control.removeEventListener('open', this.handleOpen)
    this.state.removeEventListener('open', this.handleOpen)
    this.control.removeEventListener('close', this.handleClose)
    this.state.removeEventListener('close', this.handleClose)
    this.control.removeEventListener('error', this.handleClose)
    this.state.removeEventListener('error', this.handleClose)
  }

  private assertChannelLabels(): void {
    if (this.control.label !== MULTIPLAYER_CONTROL_CHANNEL_LABEL || this.state.label !== MULTIPLAYER_STATE_CHANNEL_LABEL) {
      throw new Error('Multiplayer peer sessions require the canonical DataChannel labels.')
    }
  }
}

function simulationSnapshotToHostSnapshot(snapshot: SimulationSnapshot): MultiplayerMessageBodyByType['host.snapshot'] {
  const lastAppliedInputSeq = { ...snapshot.inputSeqByPlayer }

  return {
    matchId: snapshot.matchId,
    snapshotSeq: snapshot.snapshotSeq,
    hostTick: snapshot.tick,
    lastAppliedInputSeq,
    phase: phaseForLifecycle(snapshot.lifecycle),
    wave: snapshot.match.wave,
    score: snapshot.match.score,
    survivalTimeMs: survivalTimeMs(snapshot),
    weaponDefinitions: clone(snapshot.weaponDefinitions),
    entities: {
      players: clone(snapshot.players),
      enemies: clone(snapshot.enemies),
      projectiles: clone(snapshot.projectiles),
      pickups: clone(snapshot.pickups),
      arenaObjects: clone(snapshot.arenaObjects),
    } satisfies MultiplayerSnapshotEntities,
  }
}

function survivalTimeMs(snapshot: SimulationSnapshot): number {
  if (snapshot.match.result) {
    return Math.round(snapshot.match.result.survivalTicks * 1000 / snapshot.tickRate)
  }

  if (snapshot.match.startedAtTick === null) {
    return 0
  }

  return Math.round((snapshot.tick - snapshot.match.startedAtTick) * 1000 / snapshot.tickRate)
}

function phaseForLifecycle(lifecycle: SimulationLifecycle): MultiplayerPhase {
  switch (lifecycle) {
    case 'running':
      return 'playing'
    case 'paused':
      return 'paused'
    case 'ended':
      return 'ended'
    case 'lobby':
      throw new Error('Lobby simulation snapshots are not host gameplay snapshots.')
  }
}

function statusForLifecycle(lifecycle: SimulationLifecycle): MultiplayerSessionStatus {
  switch (lifecycle) {
    case 'lobby':
      return 'lobby'
    case 'running':
      return 'running'
    case 'paused':
      return 'paused'
    case 'ended':
      return 'ended'
  }
}

function statusForPhase(phase: MultiplayerPhase): MultiplayerSessionStatus {
  switch (phase) {
    case 'playing':
      return 'running'
    case 'paused':
      return 'paused'
    case 'ended':
      return 'ended'
  }
}

function lifecycleForGuestRenderStatus(status: MultiplayerSessionStatus): SimulationLifecycle | null {
  switch (status) {
    case 'running':
      return 'running'
    case 'paused':
      return 'paused'
    case 'ended':
      return 'ended'
    case 'connecting':
    case 'lobby':
    case 'closed':
      return null
  }
}

function hostSnapshotInterpolationAlpha(
  previousSnapshot: MultiplayerMessageBodyByType['host.snapshot'] | null,
  currentSnapshot: MultiplayerMessageBodyByType['host.snapshot'] | null,
  lastSnapshotReceivedAtMs: number | null,
  nowMs: number,
): number {
  if (!previousSnapshot || !currentSnapshot || lastSnapshotReceivedAtMs === null) {
    return currentSnapshot ? 1 : 0
  }

  const tickDelta = currentSnapshot.hostTick - previousSnapshot.hostTick

  if (tickDelta <= 0) {
    return 1
  }

  const intervalMs = tickDelta * 1000 / MULTIPLAYER_SIMULATION_TICK_RATE

  return clamp((nowMs - lastSnapshotReceivedAtMs) / intervalMs, 0, 1)
}

function eventData(event: SimulationEvent): Record<string, unknown> {
  const data: Record<string, unknown> = {}
  const source = event as unknown as Record<string, unknown>

  for (const [key, value] of Object.entries(source)) {
    if (key !== 'seq' && key !== 'tick' && key !== 'kind' && value !== undefined) {
      data[key] = clone(value)
    }
  }

  return data
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function removeGuestPlayer(simulation: GameSimulation, playerId: MultiplayerPlayerId): void {
  if (simulation.inspect().state.entities.players[playerId]) {
    simulation.removeEntity('player', playerId)
  }
}

function assertProtocolMatchId(matchId: string): void {
  if (!isUuid(matchId)) {
    throw new Error('Multiplayer peer sessions require simulation match ids to be UUIDs.')
  }
}

function assertActivePlayerIds(activePlayerIds: readonly MultiplayerPlayerId[]): asserts activePlayerIds is MultiplayerActivePlayerIds {
  if (activePlayerIds.length === 0) {
    throw new Error('Multiplayer host sessions require at least one active player id.')
  }

  const seenPlayerIds = new Set<MultiplayerPlayerId>()

  for (const playerId of activePlayerIds) {
    if (!isPlayerId(playerId) || seenPlayerIds.has(playerId)) {
      throw new Error('Multiplayer host sessions require unique active player ids.')
    }
    seenPlayerIds.add(playerId)
  }
}

function readMessageData(event: Event): unknown {
  return (event as MessageEvent).data
}

function messageByteLength(data: unknown): number {
  if (typeof data === 'string') {
    return data.length
  }

  if (data instanceof ArrayBuffer) {
    return data.byteLength
  }

  if (ArrayBuffer.isView(data)) {
    return data.byteLength
  }

  if (data instanceof Blob) {
    return data.size
  }

  return 0
}

function combinedConnectionState(
  controlState: MultiplayerDataChannelState,
  stateChannelState: MultiplayerDataChannelState,
): MultiplayerDataChannelState {
  if (controlState === 'closed' || stateChannelState === 'closed') {
    return 'closed'
  }

  if (controlState === 'closing' || stateChannelState === 'closing') {
    return 'closing'
  }

  if (controlState === 'open' && stateChannelState === 'open') {
    return 'open'
  }

  return 'connecting'
}

function pushSample(samples: MessageHealthSample[], sample: MessageHealthSample): void {
  samples.push(sample)

  if (samples.length > SESSION_HEALTH_SAMPLE_SIZE) {
    samples.splice(0, samples.length - SESSION_HEALTH_SAMPLE_SIZE)
  }
}

function pruneSamples(samples: MessageHealthSample[], nowMs: number): void {
  const firstRecentSample = samples.findIndex(sample => nowMs - sample.atMs <= SESSION_HEALTH_WINDOW_MS)

  if (firstRecentSample > 0) {
    samples.splice(0, firstRecentSample)
    return
  }

  if (firstRecentSample === -1 && samples.length > 0) {
    samples.splice(0, samples.length)
  }
}

function sumBytes(samples: readonly MessageHealthSample[]): number {
  return samples.reduce((sum, sample) => sum + sample.bytes, 0)
}

function clone<T>(value: T): T {
  return structuredClone(value)
}
