import {
  type MessageSender,
  isRoomId,
  isUuid,
} from '../../../server/cloudflare/signaling/protocol'
import { createLocalPlayableSimulationConfig } from '../runtime'
import { createGameSimulation, type GameSimulationCore } from '../simulation'
import {
  type GuestPeerSession,
  type HostPeerSession,
  type MultiplayerPeerChannels,
  createGuestPeerSession,
  createHostDataChannels,
  createHostPeerSession,
} from './session'
import {
  type IncomingClientSignalingMessage,
  candidateToSignalingBody,
  createClientSignalingMessage,
  createSignalingWebSocketUrl,
  parseClientSignalingMessage,
} from './signaling'

export type MultiplayerRoomActor = 'host' | 'guest'
export type MultiplayerRoomStatus =
  | 'creating'
  | 'joining'
  | 'waiting'
  | 'connecting'
  | 'connected'
  | 'ready'
  | 'started'
  | 'ended'
  | 'error'

export interface MultiplayerRoomSeatSnapshot {
  seat: 'player1' | 'player2'
  title: string
  badge: string
  detail: string
  connected: boolean
  ready: boolean
}

export interface MultiplayerRoomSnapshot {
  actor: MultiplayerRoomActor
  status: MultiplayerRoomStatus
  roomId: string | null
  roomCode: string
  inviteUrl: string | null
  message: string
  seats: [MultiplayerRoomSeatSnapshot, MultiplayerRoomSeatSnapshot]
  canStart: boolean
  canSetReady: boolean
  ready: boolean
}

export interface MultiplayerRoomEnvironment {
  href: string
  browserSessionId: string
  crypto: Pick<Crypto, 'randomUUID'>
  WebSocket: new (url: string) => WebSocket
  RTCPeerConnection: new (configuration?: RTCConfiguration) => RTCPeerConnection
  onChange?: (snapshot: MultiplayerRoomSnapshot) => void
}

export type BrowserSessionStorage = Pick<Storage, 'getItem' | 'setItem'>
export interface MultiplayerRoomBrowserWindow {
  location: Pick<Location, 'href'>
  localStorage: BrowserSessionStorage
  crypto: Pick<Crypto, 'randomUUID'>
  WebSocket: new (url: string) => WebSocket
  RTCPeerConnection: new (configuration?: RTCConfiguration) => RTCPeerConnection
}

const browserSessionStorageKey = 'block-and-horde.browser-session-id'
const iceConfigRefreshLeadMs = 60_000
const roomConnectionFailedMessage = 'The room connection could not be established.'

export function createBrowserRoomEnvironment(
  browserWindow: MultiplayerRoomBrowserWindow,
  onChange: (snapshot: MultiplayerRoomSnapshot) => void,
): MultiplayerRoomEnvironment {
  return {
    href: browserWindow.location.href,
    browserSessionId: readBrowserSessionId(browserWindow.localStorage, browserWindow.crypto),
    crypto: browserWindow.crypto,
    WebSocket: browserWindow.WebSocket,
    RTCPeerConnection: browserWindow.RTCPeerConnection,
    onChange,
  }
}

export function readBrowserSessionId(storage: BrowserSessionStorage, cryptoSource: Pick<Crypto, 'randomUUID'>): string {
  const existing = storage.getItem(browserSessionStorageKey)

  if (isUuid(existing)) {
    return existing
  }

  const created = cryptoSource.randomUUID()
  storage.setItem(browserSessionStorageKey, created)
  return created
}

export function createHostRoomClient(environment: MultiplayerRoomEnvironment): HostRoomClient {
  return new HostRoomClient(environment)
}

export function createGuestRoomClient(
  roomId: string,
  environment: MultiplayerRoomEnvironment,
): GuestRoomClient {
  if (!isRoomId(roomId)) {
    throw new Error('Invite links require a valid room id.')
  }

  return new GuestRoomClient(roomId, environment)
}

export function initialHostRoomSnapshot(): MultiplayerRoomSnapshot {
  return hostSnapshot({
    status: 'creating',
    roomId: null,
    inviteUrl: null,
    message: 'Creating your room...',
    guestConnected: false,
    guestReady: false,
  })
}

export function initialGuestRoomSnapshot(roomId: string): MultiplayerRoomSnapshot {
  return guestSnapshot({
    status: 'joining',
    roomId,
    message: 'Joining the room...',
    connected: false,
    ready: false,
    matchStarted: false,
  })
}

export function unavailableGuestRoomSnapshot(roomId: string): MultiplayerRoomSnapshot {
  return guestSnapshot({
    status: 'error',
    roomId,
    message: 'That room is no longer open.',
    connected: false,
    ready: false,
    matchStarted: false,
  })
}

export class HostRoomClient {
  private socket: WebSocket | null = null
  private connection: RTCPeerConnection | null = null
  private hostSession: HostPeerSession | null = null
  private simulationPromise: Promise<GameSimulationCore> | null = null
  private roomId: string | null = null
  private hostPeerId: string | null = null
  private guestPeerId: string | null = null
  private iceServers: RTCIceServer[] = []
  private iceConfigExpiresAt: string | null = null
  private iceConfigRefreshTimer: ReturnType<typeof setTimeout> | null = null
  private iceConfigExpirationTimer: ReturnType<typeof setTimeout> | null = null
  private readonly matchId: string
  private snapshotState = initialHostRoomSnapshot()

  constructor(private readonly environment: MultiplayerRoomEnvironment) {
    this.matchId = environment.crypto.randomUUID()
  }

  snapshot(): MultiplayerRoomSnapshot {
    return structuredClone(this.snapshotState)
  }

  connect(): void {
    this.socket = new this.environment.WebSocket(createSignalingWebSocketUrl(this.environment.href, 'create', null))
    this.socket.addEventListener('open', this.handleOpen)
    this.socket.addEventListener('message', this.handleMessage)
    this.socket.addEventListener('close', this.handleClose)
    this.socket.addEventListener('error', this.handleError)
  }

  async startMatch(): Promise<void> {
    if (!this.snapshotState.canStart || !this.roomId || !this.hostPeerId) {
      return
    }

    const simulation = await this.ensureSimulation()
    this.sendAccepted('signaling.room-locked', {
      matchId: this.matchId,
    })

    if (this.hostSession && this.guestPeerId) {
      this.hostSession.startMatch(['player1', 'player2'])
    } else {
      simulation.start()
    }

    this.setSnapshot(hostSnapshot({
      status: 'started',
      roomId: this.roomId,
      inviteUrl: this.inviteUrl(),
      message: 'The match is starting.',
      guestConnected: Boolean(this.hostSession && this.guestPeerId),
      guestReady: this.hostSession?.snapshot().guestReady ?? false,
    }))
  }

  leave(reason: 'left' | 'closed-page' | 'room-closed' = 'closed-page'): void {
    if (this.socket && this.roomId && this.hostPeerId) {
      this.sendAccepted('signaling.leave-room', { reason })
    }
    this.closePeer()
    this.closeSocket()
  }

  private readonly handleOpen = (): void => {
    this.sendPreassigned('signaling.create-room', null, preassignedSender('host'), {
      browserSessionId: this.environment.browserSessionId,
    })
  }

  private readonly handleMessage = (event: MessageEvent): void => {
    void this.receive(event.data)
  }

  private readonly handleClose = (): void => {
    if (this.snapshotState.status !== 'started' && this.snapshotState.status !== 'ended' && this.snapshotState.status !== 'error') {
      this.fail('The room closed.')
    }
  }

  private readonly handleError = (): void => {
    this.fail('The room could not be opened.')
  }

  private async receive(raw: unknown): Promise<void> {
    const parsed = parseClientSignalingMessage(raw)

    if (!parsed.ok) {
      this.fail('The room could not be kept open.')
      return
    }

    const message = parsed.message
    switch (message.type) {
      case 'signaling.room-created':
        this.acceptCreatedRoom(message)
        return
      case 'signaling.peer-joined':
        await this.connectGuest(message.body.guestPeerId)
        return
      case 'signaling.sdp-answer':
        await this.acceptAnswer(message)
        return
      case 'signaling.ice-candidate':
        await this.acceptIceCandidate(message)
        return
      case 'signaling.ice-config':
        this.acceptIceConfig(message.body)
        return
      case 'signaling.peer-left':
        this.acceptGuestLeft(message)
        return
      case 'signaling.error':
        this.fail('The room could not be kept open.')
        return
      case 'signaling.join-rejected':
      case 'signaling.join-accepted':
      case 'signaling.host-left':
      case 'signaling.sdp-offer':
        this.fail('The room could not be kept open.')
    }
  }

  private acceptCreatedRoom(message: Extract<IncomingClientSignalingMessage, { type: 'signaling.room-created' }>): void {
    this.roomId = message.body.roomId
    this.hostPeerId = message.body.hostPeerId
    if (!this.acceptIceConfig(message.body)) {
      return
    }
    this.simulationPromise = createGameSimulation({
      ...createLocalPlayableSimulationConfig(),
      matchId: this.matchId,
    })
    this.setSnapshot(hostSnapshot({
      status: 'waiting',
      roomId: this.roomId,
      inviteUrl: this.inviteUrl(),
      message: 'Room ready. Share the invite or start solo.',
      guestConnected: false,
      guestReady: false,
    }))
  }

  private async connectGuest(guestPeerId: string): Promise<void> {
    if (!this.roomId || !this.hostPeerId) {
      this.fail('The room could not be kept open.')
      return
    }

    this.closePeer()
    this.guestPeerId = guestPeerId
    this.setSnapshot(hostSnapshot({
      status: 'connecting',
      roomId: this.roomId,
      inviteUrl: this.inviteUrl(),
      message: 'Player 2 is joining.',
      guestConnected: false,
      guestReady: false,
    }))

    const simulation = await this.ensureSimulation()
    const iceServers = this.currentIceServers()
    if (!iceServers) {
      this.fail(roomConnectionFailedMessage)
      return
    }

    const connection = new this.environment.RTCPeerConnection({ iceServers })
    const channels = createHostDataChannels(connection)

    this.connection = connection
    connection.addEventListener('icecandidate', this.handleHostIceCandidate)
    this.hostSession = createHostPeerSession({
      roomId: this.roomId,
      hostPeerId: this.hostPeerId,
      guestPeerId,
      channels,
      simulation,
    })
    this.watchPeerChannels(channels)

    const offer = await connection.createOffer()
    await connection.setLocalDescription(offer)
    this.sendAccepted('signaling.sdp-offer', {
      toPeerId: guestPeerId,
      description: requireSessionDescription(offer, 'offer'),
    })
    this.syncHostPeerState()
  }

  private async acceptAnswer(message: Extract<IncomingClientSignalingMessage, { type: 'signaling.sdp-answer' }>): Promise<void> {
    if (!this.connection || !this.hostPeerId || message.body.toPeerId !== this.hostPeerId || message.sender.peerId !== this.guestPeerId) {
      this.fail('Player 2 could not join.')
      return
    }

    await this.connection.setRemoteDescription(message.body.description)
  }

  private async acceptIceCandidate(message: Extract<IncomingClientSignalingMessage, { type: 'signaling.ice-candidate' }>): Promise<void> {
    if (!this.connection || !this.hostPeerId || message.body.toPeerId !== this.hostPeerId || message.sender.peerId !== this.guestPeerId) {
      this.fail('Player 2 could not join.')
      return
    }

    await this.connection.addIceCandidate(message.body.candidate)
  }

  private acceptIceConfig(config: { iceServers: RTCIceServer[], iceConfigExpiresAt: string }): boolean {
    const expiresAtMs = Date.parse(config.iceConfigExpiresAt)
    if (!Number.isFinite(expiresAtMs) || expiresAtMs <= Date.now()) {
      this.fail(roomConnectionFailedMessage)
      return false
    }

    this.iceServers = config.iceServers
    this.iceConfigExpiresAt = config.iceConfigExpiresAt
    try {
      this.connection?.setConfiguration({ iceServers: this.iceServers })
    } catch {
      this.fail(roomConnectionFailedMessage)
      return false
    }
    this.scheduleIceConfigRefresh(expiresAtMs)
    return true
  }

  private currentIceServers(): RTCIceServer[] | null {
    if (!this.iceConfigExpiresAt || Date.parse(this.iceConfigExpiresAt) <= Date.now()) {
      return null
    }
    return this.iceServers
  }

  private acceptGuestLeft(message: Extract<IncomingClientSignalingMessage, { type: 'signaling.peer-left' }>): void {
    if (message.body.peerId !== this.guestPeerId) {
      this.fail('The room could not be kept open.')
      return
    }

    this.closePeer()
    this.setSnapshot(hostSnapshot({
      status: 'waiting',
      roomId: this.roomId,
      inviteUrl: this.inviteUrl(),
      message: 'Player 2 left. The invite is open again.',
      guestConnected: false,
      guestReady: false,
    }))
  }

  private readonly handleHostIceCandidate = (event: RTCPeerConnectionIceEvent): void => {
    if (!this.guestPeerId) {
      return
    }

    this.sendAccepted('signaling.ice-candidate', {
      toPeerId: this.guestPeerId,
      candidate: event.candidate ? candidateToSignalingBody(event.candidate) : null,
    })
  }

  private syncHostPeerState(): void {
    if (!this.roomId) {
      return
    }

    const peer = this.hostSession?.snapshot()
    const connected = peer ? peer.status !== 'connecting' && peer.status !== 'closed' : false
    const ready = peer?.guestReady ?? false
    this.setSnapshot(hostSnapshot({
      status: ready ? 'ready' : connected ? 'connected' : 'connecting',
      roomId: this.roomId,
      inviteUrl: this.inviteUrl(),
      message: ready ? 'Player 2 is ready.' : connected ? 'Player 2 joined. Waiting for ready.' : 'Player 2 is joining.',
      guestConnected: connected,
      guestReady: ready,
    }))
  }

  private watchPeerChannels(channels: MultiplayerPeerChannels): void {
    const sync = (): void => this.syncHostPeerState()
    channels.control.addEventListener('open', sync)
    channels.control.addEventListener('message', sync)
    channels.control.addEventListener('close', sync)
    channels.state.addEventListener('open', sync)
    channels.state.addEventListener('close', sync)
  }

  private async ensureSimulation(): Promise<GameSimulationCore> {
    if (!this.simulationPromise) {
      this.simulationPromise = createGameSimulation({
        ...createLocalPlayableSimulationConfig(),
        matchId: this.matchId,
      })
    }

    return this.simulationPromise
  }

  private sendPreassigned<Type extends string, Body>(
    type: Type,
    roomId: string | null,
    sender: MessageSender,
    body: Body,
  ): void {
    this.socket?.send(createClientSignalingMessage(type, roomId, sender, body))
  }

  private sendAccepted<Type extends string, Body>(type: Type, body: Body): void {
    if (!this.roomId || !this.hostPeerId) {
      throw new Error('Accepted host room messages require room and peer identifiers.')
    }

    this.socket?.send(createClientSignalingMessage(type, this.roomId, acceptedSender('host', this.hostPeerId), body))
  }

  private inviteUrl(): string | null {
    if (!this.roomId) {
      return null
    }

    return new URL(`/invite/${this.roomId}`, this.environment.href).toString()
  }

  private setSnapshot(snapshot: MultiplayerRoomSnapshot): void {
    this.snapshotState = snapshot
    this.environment.onChange?.(this.snapshot())
  }

  private fail(message: string): void {
    this.closePeer()
    this.closeSocket()
    this.setSnapshot(hostSnapshot({
      status: 'error',
      roomId: this.roomId,
      inviteUrl: this.inviteUrl(),
      message,
      guestConnected: false,
      guestReady: false,
    }))
  }

  private closePeer(): void {
    this.connection?.removeEventListener('icecandidate', this.handleHostIceCandidate)
    this.connection?.close()
    this.connection = null
    this.hostSession = null
    this.guestPeerId = null
  }

  private closeSocket(): void {
    this.clearIceConfigTimers()
    this.socket?.removeEventListener('open', this.handleOpen)
    this.socket?.removeEventListener('message', this.handleMessage)
    this.socket?.removeEventListener('close', this.handleClose)
    this.socket?.removeEventListener('error', this.handleError)
    this.socket?.close()
    this.socket = null
  }

  private scheduleIceConfigRefresh(expiresAtMs: number): void {
    this.clearIceConfigTimers()
    const remainingMs = expiresAtMs - Date.now()
    const refreshLeadMs = Math.min(iceConfigRefreshLeadMs, Math.max(1000, Math.floor(remainingMs / 2)))

    this.iceConfigRefreshTimer = setTimeout(() => {
      if (this.socket && this.roomId && this.hostPeerId) {
        this.sendAccepted('signaling.refresh-ice-config', {})
      }
    }, Math.max(0, remainingMs - refreshLeadMs))
    this.iceConfigExpirationTimer = setTimeout(() => {
      this.fail(roomConnectionFailedMessage)
    }, remainingMs + 1)
    unrefTimer(this.iceConfigRefreshTimer)
    unrefTimer(this.iceConfigExpirationTimer)
  }

  private clearIceConfigTimers(): void {
    if (this.iceConfigRefreshTimer) {
      clearTimeout(this.iceConfigRefreshTimer)
      this.iceConfigRefreshTimer = null
    }
    if (this.iceConfigExpirationTimer) {
      clearTimeout(this.iceConfigExpirationTimer)
      this.iceConfigExpirationTimer = null
    }
  }
}

export class GuestRoomClient {
  private socket: WebSocket | null = null
  private connection: RTCPeerConnection | null = null
  private guestSession: GuestPeerSession | null = null
  private hostPeerId: string | null = null
  private guestPeerId: string | null = null
  private pendingChannels: Partial<MultiplayerPeerChannels> = {}
  private iceServers: RTCIceServer[] = []
  private iceConfigExpiresAt: string | null = null
  private iceConfigRefreshTimer: ReturnType<typeof setTimeout> | null = null
  private iceConfigExpirationTimer: ReturnType<typeof setTimeout> | null = null
  private snapshotState: MultiplayerRoomSnapshot

  constructor(
    private readonly roomId: string,
    private readonly environment: MultiplayerRoomEnvironment,
  ) {
    this.snapshotState = initialGuestRoomSnapshot(roomId)
  }

  snapshot(): MultiplayerRoomSnapshot {
    return structuredClone(this.snapshotState)
  }

  connect(): void {
    this.socket = new this.environment.WebSocket(createSignalingWebSocketUrl(this.environment.href, 'join', this.roomId))
    this.socket.addEventListener('open', this.handleOpen)
    this.socket.addEventListener('message', this.handleMessage)
    this.socket.addEventListener('close', this.handleClose)
    this.socket.addEventListener('error', this.handleError)
  }

  setReady(ready: boolean): void {
    if (!this.guestSession || !this.snapshotState.canSetReady) {
      return
    }

    this.guestSession.setReady(ready)
    this.syncGuestPeerState()
  }

  leave(reason: 'left' | 'closed-page' | 'room-closed' = 'closed-page'): void {
    if (this.socket && this.guestPeerId) {
      this.sendAccepted('signaling.leave-room', { reason })
    }
    this.closePeer()
    this.closeSocket()
  }

  private readonly handleOpen = (): void => {
    this.sendPreassigned('signaling.join-room', this.roomId, preassignedSender('guest'), {
      roomId: this.roomId,
      browserSessionId: this.environment.browserSessionId,
    })
  }

  private readonly handleMessage = (event: MessageEvent): void => {
    void this.receive(event.data)
  }

  private readonly handleClose = (): void => {
    if (this.snapshotState.status !== 'started' && this.snapshotState.status !== 'ended' && this.snapshotState.status !== 'error') {
      this.fail('You left the room.')
    }
  }

  private readonly handleError = (): void => {
    this.fail('Could not join the room.')
  }

  private async receive(raw: unknown): Promise<void> {
    const parsed = parseClientSignalingMessage(raw)

    if (!parsed.ok) {
      this.fail('Could not join the room.')
      return
    }

    const message = parsed.message
    switch (message.type) {
      case 'signaling.join-accepted':
        this.acceptJoinedRoom(message)
        return
      case 'signaling.join-rejected':
        this.rejectJoin(message.body.reason)
        return
      case 'signaling.sdp-offer':
        await this.acceptOffer(message)
        return
      case 'signaling.ice-candidate':
        await this.acceptIceCandidate(message)
        return
      case 'signaling.ice-config':
        this.acceptIceConfig(message.body)
        return
      case 'signaling.host-left':
        this.endFromHost(message)
        return
      case 'signaling.error':
        this.fail('Could not join the room.')
        return
      case 'signaling.room-created':
      case 'signaling.peer-joined':
      case 'signaling.peer-left':
      case 'signaling.sdp-answer':
        this.fail('Could not join the room.')
    }
  }

  private acceptJoinedRoom(message: Extract<IncomingClientSignalingMessage, { type: 'signaling.join-accepted' }>): void {
    this.hostPeerId = message.body.hostPeerId
    this.guestPeerId = message.body.guestPeerId
    this.setSnapshot(guestSnapshot({
      status: 'connecting',
      roomId: this.roomId,
      message: 'Joined the room. Waiting for the host.',
      connected: false,
      ready: false,
      matchStarted: false,
    }))

    if (!this.acceptIceConfig(message.body)) {
      return
    }
    const iceServers = this.currentIceServers()
    if (!iceServers) {
      this.fail(roomConnectionFailedMessage)
      return
    }

    const connection = new this.environment.RTCPeerConnection({ iceServers })
    this.connection = connection
    connection.addEventListener('datachannel', this.handleDataChannel)
    connection.addEventListener('icecandidate', this.handleGuestIceCandidate)
  }

  private async acceptOffer(message: Extract<IncomingClientSignalingMessage, { type: 'signaling.sdp-offer' }>): Promise<void> {
    if (!this.connection || !this.hostPeerId || !this.guestPeerId || message.sender.peerId !== this.hostPeerId || message.body.toPeerId !== this.guestPeerId) {
      this.fail('Could not join the room.')
      return
    }

    await this.connection.setRemoteDescription(message.body.description)
    const answer = await this.connection.createAnswer()
    await this.connection.setLocalDescription(answer)
    this.sendAccepted('signaling.sdp-answer', {
      toPeerId: this.hostPeerId,
      description: requireSessionDescription(answer, 'answer'),
    })
  }

  private async acceptIceCandidate(message: Extract<IncomingClientSignalingMessage, { type: 'signaling.ice-candidate' }>): Promise<void> {
    if (!this.connection || !this.guestPeerId || message.body.toPeerId !== this.guestPeerId || message.sender.peerId !== this.hostPeerId) {
      this.fail('Could not join the room.')
      return
    }

    await this.connection.addIceCandidate(message.body.candidate)
  }

  private acceptIceConfig(config: { iceServers: RTCIceServer[], iceConfigExpiresAt: string }): boolean {
    const expiresAtMs = Date.parse(config.iceConfigExpiresAt)
    if (!Number.isFinite(expiresAtMs) || expiresAtMs <= Date.now()) {
      this.fail(roomConnectionFailedMessage)
      return false
    }

    this.iceServers = config.iceServers
    this.iceConfigExpiresAt = config.iceConfigExpiresAt
    try {
      this.connection?.setConfiguration({ iceServers: this.iceServers })
    } catch {
      this.fail(roomConnectionFailedMessage)
      return false
    }
    this.scheduleIceConfigRefresh(expiresAtMs)
    return true
  }

  private currentIceServers(): RTCIceServer[] | null {
    if (!this.iceConfigExpiresAt || Date.parse(this.iceConfigExpiresAt) <= Date.now()) {
      return null
    }
    return this.iceServers
  }

  private rejectJoin(reason: 'room-not-found' | 'room-full' | 'match-started' | 'duplicate-join' | 'host-left'): void {
    this.closePeer()
    this.closeSocket()
    this.setSnapshot(guestSnapshot({
      status: 'error',
      roomId: this.roomId,
      message: joinRejectedMessage(reason),
      connected: false,
      ready: false,
      matchStarted: false,
    }))
  }

  private endFromHost(message: Extract<IncomingClientSignalingMessage, { type: 'signaling.host-left' }>): void {
    this.closePeer()
    this.closeSocket()
    this.setSnapshot(guestSnapshot({
      status: 'ended',
      roomId: this.roomId,
      message: message.body.reason === 'room-closed' ? 'The host closed the room.' : 'The host left, so the room closed.',
      connected: false,
      ready: false,
      matchStarted: false,
    }))
  }

  private readonly handleDataChannel = (event: RTCDataChannelEvent): void => {
    if (event.channel.label === 'bh-control-v1') {
      this.pendingChannels.control = event.channel
    }
    if (event.channel.label === 'bh-state-v1') {
      this.pendingChannels.state = event.channel
    }

    if (this.pendingChannels.control && this.pendingChannels.state) {
      this.createGuestSession({
        control: this.pendingChannels.control,
        state: this.pendingChannels.state,
      })
    }
  }

  private createGuestSession(channels: MultiplayerPeerChannels): void {
    if (!this.hostPeerId || !this.guestPeerId) {
      this.fail('Could not join the room.')
      return
    }

    this.guestSession = createGuestPeerSession({
      roomId: this.roomId,
      hostPeerId: this.hostPeerId,
      guestPeerId: this.guestPeerId,
      channels,
    })
    this.watchPeerChannels(channels)
    this.syncGuestPeerState()
  }

  private readonly handleGuestIceCandidate = (event: RTCPeerConnectionIceEvent): void => {
    if (!this.hostPeerId) {
      return
    }

    this.sendAccepted('signaling.ice-candidate', {
      toPeerId: this.hostPeerId,
      candidate: event.candidate ? candidateToSignalingBody(event.candidate) : null,
    })
  }

  private syncGuestPeerState(): void {
    const peer = this.guestSession?.snapshot()

    if (!peer) {
      return
    }

    const matchStarted = peer.status === 'running' || peer.status === 'paused' || peer.status === 'ended'
    this.setSnapshot(guestSnapshot({
      status: matchStarted ? 'started' : peer.ready ? 'ready' : 'connected',
      roomId: this.roomId,
      message: matchStarted ? 'The match is starting.' : peer.ready ? 'You are ready. Waiting for the host.' : 'You joined as player 2.',
      connected: true,
      ready: peer.ready,
      matchStarted,
    }))
  }

  private watchPeerChannels(channels: MultiplayerPeerChannels): void {
    const sync = (): void => this.syncGuestPeerState()
    channels.control.addEventListener('open', sync)
    channels.control.addEventListener('message', sync)
    channels.control.addEventListener('close', sync)
    channels.state.addEventListener('open', sync)
    channels.state.addEventListener('message', sync)
    channels.state.addEventListener('close', sync)
  }

  private sendPreassigned<Type extends string, Body>(
    type: Type,
    roomId: string | null,
    sender: MessageSender,
    body: Body,
  ): void {
    this.socket?.send(createClientSignalingMessage(type, roomId, sender, body))
  }

  private sendAccepted<Type extends string, Body>(type: Type, body: Body): void {
    if (!this.guestPeerId) {
      throw new Error('Accepted guest room messages require a guest peer identifier.')
    }

    this.socket?.send(createClientSignalingMessage(type, this.roomId, acceptedSender('guest', this.guestPeerId), body))
  }

  private setSnapshot(snapshot: MultiplayerRoomSnapshot): void {
    this.snapshotState = snapshot
    this.environment.onChange?.(this.snapshot())
  }

  private fail(message: string): void {
    this.closePeer()
    this.closeSocket()
    this.setSnapshot(guestSnapshot({
      status: 'error',
      roomId: this.roomId,
      message,
      connected: false,
      ready: false,
      matchStarted: false,
    }))
  }

  private closePeer(): void {
    this.connection?.removeEventListener('datachannel', this.handleDataChannel)
    this.connection?.removeEventListener('icecandidate', this.handleGuestIceCandidate)
    this.connection?.close()
    this.connection = null
    this.guestSession = null
    this.pendingChannels = {}
  }

  private closeSocket(): void {
    this.clearIceConfigTimers()
    this.socket?.removeEventListener('open', this.handleOpen)
    this.socket?.removeEventListener('message', this.handleMessage)
    this.socket?.removeEventListener('close', this.handleClose)
    this.socket?.removeEventListener('error', this.handleError)
    this.socket?.close()
    this.socket = null
  }

  private scheduleIceConfigRefresh(expiresAtMs: number): void {
    this.clearIceConfigTimers()
    const remainingMs = expiresAtMs - Date.now()
    const refreshLeadMs = Math.min(iceConfigRefreshLeadMs, Math.max(1000, Math.floor(remainingMs / 2)))

    this.iceConfigRefreshTimer = setTimeout(() => {
      if (this.socket && this.guestPeerId) {
        this.sendAccepted('signaling.refresh-ice-config', {})
      }
    }, Math.max(0, remainingMs - refreshLeadMs))
    this.iceConfigExpirationTimer = setTimeout(() => {
      this.fail(roomConnectionFailedMessage)
    }, remainingMs + 1)
    unrefTimer(this.iceConfigRefreshTimer)
    unrefTimer(this.iceConfigExpirationTimer)
  }

  private clearIceConfigTimers(): void {
    if (this.iceConfigRefreshTimer) {
      clearTimeout(this.iceConfigRefreshTimer)
      this.iceConfigRefreshTimer = null
    }
    if (this.iceConfigExpirationTimer) {
      clearTimeout(this.iceConfigExpirationTimer)
      this.iceConfigExpirationTimer = null
    }
  }
}

function hostSnapshot(options: {
  status: MultiplayerRoomStatus
  roomId: string | null
  inviteUrl: string | null
  message: string
  guestConnected: boolean
  guestReady: boolean
}): MultiplayerRoomSnapshot {
  const roomCode = options.roomId ?? 'Creating'
  const canStart = options.status === 'waiting' || options.guestReady

  return {
    actor: 'host',
    status: options.status,
    roomId: options.roomId,
    roomCode,
    inviteUrl: options.inviteUrl,
    message: options.message,
    seats: [
      {
        seat: 'player1',
        title: 'Player 1',
        badge: 'You',
        detail: options.roomId ? 'Hosting this room.' : 'Opening the room.',
        connected: Boolean(options.roomId),
        ready: true,
      },
      {
        seat: 'player2',
        title: 'Player 2',
        badge: options.guestConnected ? 'Joined' : 'Open',
        detail: options.guestReady
          ? 'Ready to play.'
          : options.guestConnected ? 'Waiting for ready.' : 'Invite a teammate.',
        connected: options.guestConnected,
        ready: options.guestReady,
      },
    ],
    canStart,
    canSetReady: false,
    ready: true,
  }
}

function guestSnapshot(options: {
  status: MultiplayerRoomStatus
  roomId: string
  message: string
  connected: boolean
  ready: boolean
  matchStarted: boolean
}): MultiplayerRoomSnapshot {
  return {
    actor: 'guest',
    status: options.status,
    roomId: options.roomId,
    roomCode: options.roomId,
    inviteUrl: null,
    message: options.message,
    seats: [
      {
        seat: 'player1',
        title: 'Player 1',
        badge: 'Host',
        detail: options.status === 'ended' ? 'Room closed.' : 'Hosting the room.',
        connected: options.connected,
        ready: true,
      },
      {
        seat: 'player2',
        title: 'Player 2',
        badge: options.connected ? 'You' : 'Joining',
        detail: options.ready ? 'Ready to play.' : options.connected ? 'Not ready yet.' : 'Taking this spot.',
        connected: options.connected,
        ready: options.ready,
      },
    ],
    canStart: false,
    canSetReady: options.connected && !options.ready && !options.matchStarted,
    ready: options.ready,
  }
}

function preassignedSender(role: 'host' | 'guest'): MessageSender {
  return {
    role,
    peerId: null,
    seat: null,
  }
}

function acceptedSender(role: 'host' | 'guest', peerId: string): MessageSender {
  return {
    role,
    peerId,
    seat: role === 'host' ? 'player1' : 'player2',
  }
}

function requireSessionDescription<DescriptionType extends 'offer' | 'answer'>(
  description: RTCSessionDescriptionInit,
  type: DescriptionType,
): RTCSessionDescriptionInit & { type: DescriptionType, sdp: string } {
  if (description.type !== type || typeof description.sdp !== 'string') {
    throw new Error('Session descriptions must use the canonical type and SDP body.')
  }

  return {
    type,
    sdp: description.sdp,
  }
}

function joinRejectedMessage(reason: 'room-not-found' | 'room-full' | 'match-started' | 'duplicate-join' | 'host-left'): string {
  switch (reason) {
    case 'room-not-found':
      return 'That room is no longer open.'
    case 'room-full':
      return 'That room is already full.'
    case 'match-started':
      return 'That match has already started.'
    case 'duplicate-join':
      return 'This browser is already in that room.'
    case 'host-left':
      return 'The host left, so the room closed.'
  }
}

function unrefTimer(timer: ReturnType<typeof setTimeout>): void {
  if (typeof timer === 'object' && timer && 'unref' in timer && typeof timer.unref === 'function') {
    timer.unref()
  }
}
