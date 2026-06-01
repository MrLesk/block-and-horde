import {
  type MessageSender,
  isRoomId,
  isUuid,
} from '../../../server/cloudflare/signaling/protocol'
import type { GameSimulation } from '../simulation-core'
import {
  createBevyLightyearGameSimulation,
  createBevyLightyearGuestSession,
  createBevyLightyearHostPeerSession,
  createWasmBevyGameplay,
  isBevyLightyearGameSimulation,
  type BevyLightyearGuestSession,
  type WasmBevyGameplay,
} from '../bevy-core'
import { createLocalPlayableSimulationConfig, createPlayablePlayerRegistration } from '../runtime'
import {
  simulationPlayerIds,
  type GameSimulationConfig,
  type LocalSimulationPlayerId,
  type SimulationInputCommand,
  type SimulationSnapshot,
  type SimulationStepResult,
} from '../simulation'
import {
  type GuestInputState,
  type GuestPeerSession,
  type GuestPeerSessionSnapshot,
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
export type MultiplayerRoomLocalControlKind = 'wasd' | 'arrows' | 'mouse' | 'joystick'

export interface MultiplayerRoomFighterSnapshot {
  playerId: string
  rosterIndex: number
  title: string
  badge: string
  detail: string
  connected: boolean
  controlKind: MultiplayerRoomLocalControlKind | null
}

export interface MultiplayerRoomSnapshot {
  actor: MultiplayerRoomActor
  status: MultiplayerRoomStatus
  roomId: string | null
  roomCode: string
  inviteUrl: string | null
  message: string
  fighters: MultiplayerRoomFighterSnapshot[]
  canStart: boolean
}

export interface MultiplayerRoomLocalPlayer {
  playerId: LocalSimulationPlayerId
  deviceLabel: string
  controlKind: MultiplayerRoomLocalControlKind
}

export interface MultiplayerHostMatchFrame {
  snapshot: SimulationSnapshot
  events: SimulationStepResult['events']
  ticksAdvanced: SimulationStepResult['ticksAdvanced']
  accumulatorMs: number
}

export interface MultiplayerRoomEnvironment {
  href: string
  browserSessionId: string
  currentHostRoomId?: string | null
  crypto: Pick<Crypto, 'randomUUID'>
  WebSocket: new (url: string) => WebSocket
  RTCPeerConnection: new (configuration?: RTCConfiguration) => RTCPeerConnection
  saveCurrentHostRoomId?: (roomId: string) => void
  clearCurrentHostRoomId?: () => void
  createSimulation: (config: GameSimulationConfig) => Promise<GameSimulation>
  createBevyLightyearGameplay?: () => Promise<WasmBevyGameplay>
  onChange?: (snapshot: MultiplayerRoomSnapshot) => void
}

export type BrowserSessionStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
export interface MultiplayerRoomBrowserWindow {
  location: Pick<Location, 'href'>
  localStorage: BrowserSessionStorage
  crypto: Pick<Crypto, 'randomUUID'>
  WebSocket: new (url: string) => WebSocket
  RTCPeerConnection: new (configuration?: RTCConfiguration) => RTCPeerConnection
}

interface HostRoomGuestPeer {
  peerId: string
  playerId: string
  controlKind: MultiplayerRoomLocalControlKind | null
  deviceLabel: string
  connection: RTCPeerConnection
  session: HostPeerSession
  iceCandidateListener: EventListener
}

const browserSessionStorageKey = 'block-and-horde.browser-session-id'
const currentHostRoomStorageKey = 'block-and-horde.current-host-room-id'
const onlinePlayerSpawnIndexOffset = simulationPlayerIds.length
const bevyLightyearServerPort = 40000
const maxPeerSnapshotFlushesPerFrame = 16

export function createBrowserRoomEnvironment(
  browserWindow: MultiplayerRoomBrowserWindow,
  onChange: (snapshot: MultiplayerRoomSnapshot) => void,
): MultiplayerRoomEnvironment {
  const storage = browserWindow.localStorage

  return {
    href: browserWindow.location.href,
    browserSessionId: readBrowserSessionId(storage, browserWindow.crypto),
    currentHostRoomId: readCurrentHostRoomId(storage),
    crypto: browserWindow.crypto,
    WebSocket: browserWindow.WebSocket,
    RTCPeerConnection: browserWindow.RTCPeerConnection,
    saveCurrentHostRoomId: roomId => saveCurrentHostRoomId(storage, roomId),
    clearCurrentHostRoomId: () => clearCurrentHostRoomId(storage),
    createSimulation: createBevyLightyearGameSimulation,
    createBevyLightyearGameplay: () => createWasmBevyGameplay({ lightyear: true }),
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

export function readCurrentHostRoomId(storage: Pick<Storage, 'getItem'>): string | null {
  const existing = storage.getItem(currentHostRoomStorageKey)

  return isRoomId(existing) ? existing : null
}

export function saveCurrentHostRoomId(storage: Pick<Storage, 'setItem'>, roomId: string): void {
  if (!isRoomId(roomId)) {
    throw new Error('Current host room storage requires a valid room id.')
  }

  storage.setItem(currentHostRoomStorageKey, roomId)
}

export function clearCurrentHostRoomId(storage: Pick<Storage, 'removeItem'>): void {
  storage.removeItem(currentHostRoomStorageKey)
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
    fighters: [],
  })
}

export function initialGuestRoomSnapshot(roomId: string): MultiplayerRoomSnapshot {
  return guestSnapshot({
    status: 'joining',
    roomId,
    message: 'Joining the room...',
    fighters: [],
    matchStarted: false,
  })
}

export function unavailableGuestRoomSnapshot(roomId: string): MultiplayerRoomSnapshot {
  return guestSnapshot({
    status: 'error',
    roomId,
    message: 'That room is no longer open.',
    fighters: [],
    matchStarted: false,
  })
}

export class HostRoomClient {
  private socket: WebSocket | null = null
  private readonly guests = new Map<string, HostRoomGuestPeer>()
  private activeRosterPlayerIds: string[] = []
  private localPlayers: MultiplayerRoomLocalPlayer[] = []
  private simulationCore: GameSimulation | null = null
  private simulationPromise: Promise<GameSimulation> | null = null
  private roomId: string | null = null
  private hostPeerId: string | null = null
  private iceServers: RTCIceServer[] = []
  private readonly matchId: string
  private snapshotState = initialHostRoomSnapshot()
  private nextPeerSnapshotFlushIndex = 0

  constructor(private readonly environment: MultiplayerRoomEnvironment) {
    this.matchId = environment.crypto.randomUUID()
  }

  snapshot(): MultiplayerRoomSnapshot {
    return structuredClone(this.snapshotState)
  }

  connect(): void {
    this.socket = new this.environment.WebSocket(createSignalingWebSocketUrl(this.environment.href, 'create', this.environment.currentHostRoomId ?? null))
    this.socket.addEventListener('open', this.handleOpen)
    this.socket.addEventListener('message', this.handleMessage)
    this.socket.addEventListener('close', this.handleClose)
    this.socket.addEventListener('error', this.handleError)
  }

  setLocalPlayers(players: readonly MultiplayerRoomLocalPlayer[]): void {
    if (blocksLobbyStateSync(this.snapshotState.status)) {
      return
    }

    const nextPlayers = dedupeLocalPlayers(players)
    if (sameLocalPlayers(this.localPlayers, nextPlayers)) {
      return
    }

    this.syncLocalRosterPlayers(nextPlayers)
    this.localPlayers = nextPlayers
    void this.syncLocalSimulationPlayers()
    this.syncHostPeerState()
    this.broadcastLobbyState()
  }

  async startMatch(): Promise<void> {
    if (!this.snapshotState.canStart || !this.roomId || !this.hostPeerId) {
      return
    }

    const simulation = await this.ensureSimulation()
    await this.syncLocalSimulationPlayers()
    const activePlayerIds = this.activePlayerIds()

    if (activePlayerIds.length === 0) {
      return
    }

    this.sendAccepted('signaling.room-locked', {
      matchId: this.matchId,
    })

    simulation.start()
    this.setSnapshot(hostSnapshot({
      status: 'started',
      roomId: this.roomId,
      inviteUrl: this.inviteUrl(),
      message: 'The game is running.',
      fighters: this.roomFighters(),
    }))

    const activeGuests = this.activeGuests()
    for (const guest of activeGuests) {
      guest.session.startMatch(activePlayerIds)
    }
  }

  matchSnapshot(): SimulationSnapshot | null {
    return this.simulationCore?.snapshot() ?? null
  }

  queueMatchCommand(command: SimulationInputCommand): void {
    if (this.snapshotState.status !== 'started') {
      return
    }

    this.simulationCore?.queueCommand(command)
  }

  stepMatch(elapsedMs: number): MultiplayerHostMatchFrame | null {
    if (this.snapshotState.status !== 'started' || !this.simulationCore) {
      return null
    }

    this.simulationCore.recordRenderFrame(elapsedMs)
    const result = this.simulationCore.step(elapsedMs)
    const inspection = this.simulationCore.inspect()

    const runningGuests = Array.from(this.guests.values()).filter((guest) => {
      const status = guest.session.snapshot().status
      return status === 'running' || status === 'paused' || status === 'ended'
    })
    const flushPeerIds = this.nextPeerSnapshotFlushPeerIds(runningGuests)

    for (const guest of runningGuests) {
      guest.session.publishStepResult(result, flushPeerIds.has(guest.peerId), inspection)
    }

    return {
      snapshot: this.simulationCore.snapshot(),
      events: result.events,
      ticksAdvanced: result.ticksAdvanced,
      accumulatorMs: inspection.state.clock.accumulatorMs,
    }
  }

  pauseMatch(): void {
    if (this.snapshotState.status !== 'started' || !this.simulationCore) {
      return
    }

    const activeGuests = this.activeGuests()
    if (activeGuests.length === 0) {
      this.simulationCore.pause()
      return
    }

    for (const guest of activeGuests) {
      guest.session.setPaused(true)
    }
  }

  resumeMatch(): void {
    if (this.snapshotState.status !== 'started' || !this.simulationCore) {
      return
    }

    const activeGuests = this.activeGuests()
    if (activeGuests.length === 0) {
      this.simulationCore.resume()
      return
    }

    for (const guest of activeGuests) {
      guest.session.setPaused(false)
    }
  }

  endMatch(): void {
    if (this.snapshotState.status !== 'started' || !this.simulationCore) {
      return
    }

    const activeGuests = this.activeGuests()
    if (activeGuests.length === 0) {
      this.simulationCore.end()
      return
    }

    for (const guest of activeGuests) {
      guest.session.endMatch()
    }
  }

  restartMatch(): void {
    if (this.snapshotState.status !== 'started' || !this.simulationCore || !this.roomId) {
      return
    }

    this.sendAccepted('signaling.room-opened', {
      previousMatchId: this.matchId,
    })
    this.resetSimulationToLobby()
    for (const guest of this.guests.values()) {
      guest.session.returnToLobby()
    }
    this.setSnapshot(hostSnapshot({
      status: 'waiting',
      roomId: this.roomId,
      inviteUrl: this.inviteUrl(),
      message: 'Room ready. Start when you want or share the invite.',
      fighters: this.roomFighters(),
    }))
    this.syncHostPeerState()
    this.broadcastLobbyState()
  }

  leave(reason: 'left' | 'closed-page' | 'room-closed' = 'closed-page'): void {
    if (reason !== 'closed-page') {
      this.environment.clearCurrentHostRoomId?.()
    }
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
        await this.connectGuest(message.body.guestPeerId, message.body.playerId)
        return
      case 'signaling.sdp-answer':
        await this.acceptAnswer(message)
        return
      case 'signaling.ice-candidate':
        await this.acceptIceCandidate(message)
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
    this.iceServers = message.body.iceServers
    this.environment.saveCurrentHostRoomId?.(this.roomId)
    this.simulationPromise = this.createSimulation({
      ...createLocalPlayableSimulationConfig(this.localPlayerIds()),
      matchId: this.matchId,
    }).then((simulation) => {
      this.simulationCore = simulation
      return simulation
    })
    this.setSnapshot(hostSnapshot({
      status: 'waiting',
      roomId: this.roomId,
      inviteUrl: this.inviteUrl(),
      message: 'Room ready. Add a fighter or share the invite.',
      fighters: this.roomFighters(),
    }))
  }

  private async connectGuest(guestPeerId: string, playerId: string): Promise<void> {
    if (!this.roomId || !this.hostPeerId) {
      this.fail('The room could not be kept open.')
      return
    }

    this.setSnapshot(hostSnapshot({
      status: 'connecting',
      roomId: this.roomId,
      inviteUrl: this.inviteUrl(),
      message: 'Someone is joining.',
      fighters: this.roomFighters(),
    }))

    const simulation = await this.ensureSimulation()

    const connection = new this.environment.RTCPeerConnection({ iceServers: this.iceServers })
    const channels = createHostDataChannels(connection)
    const iceCandidateListener: EventListener = (event) => {
      this.sendHostIceCandidate(guestPeerId, event as RTCPeerConnectionIceEvent)
    }

    connection.addEventListener('icecandidate', iceCandidateListener)
    if (!isBevyLightyearGameSimulation(simulation)) {
      this.fail('The room could not be kept open.')
      return
    }

    const bevyLightyearSession = createBevyLightyearHostPeerSession({
      gameplay: simulation.bevyLightyearGameplay,
      channel: channels.state,
      serverLinkId: bevyLightyearServerLinkId(guestPeerId),
      peerLinkId: bevyLightyearHostPeerLinkId(guestPeerId),
      serverPort: bevyLightyearServerPort,
      peerPort: bevyLightyearPeerPort(playerId),
    })
    const session = createHostPeerSession({
      roomId: this.roomId,
      hostPeerId: this.hostPeerId,
      guestPeerId,
      guestPlayerId: playerId,
      channels,
      simulation,
      lobbyFighters: () => this.lobbyFighters(),
      peerCount: () => this.guests.size,
      setGuestLobbyControl: (controlKind, deviceLabel) => {
        this.setGuestLobbyControl(guestPeerId, controlKind, deviceLabel)
      },
      bevyLightyearSession,
    })
    this.guests.set(guestPeerId, {
      peerId: guestPeerId,
      playerId,
      controlKind: null,
      deviceLabel: '',
      connection,
      session,
      iceCandidateListener,
    })
    simulation.recordPeerCount(this.guests.size)
    this.watchPeerChannels(channels)

    const offer = await connection.createOffer()
    await connection.setLocalDescription(offer)
    this.sendAccepted('signaling.sdp-offer', {
      toPeerId: guestPeerId,
      description: requireSessionDescription(offer, 'offer'),
    })
    this.syncHostPeerState()
    this.broadcastLobbyState()
  }

  private setGuestLobbyControl(
    guestPeerId: string,
    controlKind: MultiplayerRoomLocalControlKind,
    deviceLabel: string,
  ): void {
    const guest = this.guests.get(guestPeerId)

    if (!guest || blocksLobbyStateSync(this.snapshotState.status)) {
      return
    }

    guest.controlKind = controlKind
    guest.deviceLabel = deviceLabel
    if (!this.activeRosterPlayerIds.includes(guest.playerId)) {
      this.activeRosterPlayerIds.push(guest.playerId)
    }
    void this.ensureSimulation().then((simulation) => {
      if (blocksLobbyStateSync(this.snapshotState.status)) {
        return
      }
      if (!simulation.inspect().state.entities.players[guest.playerId]) {
        simulation.registerPlayer(createPlayablePlayerRegistration(guest.playerId, onlinePlayerRosterIndex(guest.playerId)))
      }
      this.syncHostPeerState()
      this.broadcastLobbyState()
    })
  }

  private async acceptAnswer(message: Extract<IncomingClientSignalingMessage, { type: 'signaling.sdp-answer' }>): Promise<void> {
    const guest = message.sender.peerId ? this.guests.get(message.sender.peerId) : null
    if (!guest || !this.hostPeerId || message.body.toPeerId !== this.hostPeerId) {
      this.fail('A player could not join.')
      return
    }

    await guest.connection.setRemoteDescription(message.body.description)
  }

  private async acceptIceCandidate(message: Extract<IncomingClientSignalingMessage, { type: 'signaling.ice-candidate' }>): Promise<void> {
    const guest = message.sender.peerId ? this.guests.get(message.sender.peerId) : null
    if (!guest || !this.hostPeerId || message.body.toPeerId !== this.hostPeerId) {
      this.fail('A player could not join.')
      return
    }

    await guest.connection.addIceCandidate(message.body.candidate)
  }

  private acceptGuestLeft(message: Extract<IncomingClientSignalingMessage, { type: 'signaling.peer-left' }>): void {
    const guest = this.guests.get(message.body.peerId)
    if (!guest || guest.playerId !== message.body.playerId) {
      this.fail('The room could not be kept open.')
      return
    }

    this.closeGuest(message.body.peerId, true)
    this.setSnapshot(hostSnapshot({
      status: 'waiting',
      roomId: this.roomId,
      inviteUrl: this.inviteUrl(),
      message: 'A fighter left. The invite is still open.',
      fighters: this.roomFighters(),
    }))
    this.broadcastLobbyState()
  }

  private sendHostIceCandidate(guestPeerId: string, event: RTCPeerConnectionIceEvent): void {
    if (!this.guests.has(guestPeerId)) {
      return
    }

    this.sendAccepted('signaling.ice-candidate', {
      toPeerId: guestPeerId,
      candidate: event.candidate ? candidateToSignalingBody(event.candidate) : null,
    })
  }

  private syncHostPeerState(): void {
    if (!this.roomId || blocksLobbyStateSync(this.snapshotState.status)) {
      return
    }

    const peerSnapshots = Array.from(this.guests.values()).map(guest => guest.session.snapshot())
    const activeGuests = this.activeGuests()
    const connectingCount = peerSnapshots.filter(peer => peer.status === 'connecting').length
    const selectingCount = Array.from(this.guests.values()).filter(guest => guest.session.snapshot().status !== 'closed' && !guest.controlKind).length
    const playerCount = activeGuests.length
    const fighterCount = this.activePlayerIds().length
    const status: MultiplayerRoomStatus = connectingCount > 0 ? 'connecting' : playerCount > 0 ? 'connected' : 'waiting'
    this.setSnapshot(hostSnapshot({
      status,
      roomId: this.roomId,
      inviteUrl: this.inviteUrl(),
      message: playerCount === 0
        ? selectingCount > 0
          ? `${selectingCount} ${selectingCount === 1 ? 'guest is' : 'guests are'} choosing controls.`
          : this.localPlayers.length === 0
            ? 'Room ready. Add a fighter or share the invite.'
            : 'Room ready. Start when you want or share the invite.'
        : connectingCount > 0
          ? `${fighterCount} ${fighterCount === 1 ? 'fighter is' : 'fighters are'} in. `
            + `${connectingCount} ${connectingCount === 1 ? 'guest is' : 'guests are'} joining.`
          : `${fighterCount} ${fighterCount === 1 ? 'fighter is' : 'fighters are'} in.`,
      fighters: this.roomFighters(),
    }))
  }

  private watchPeerChannels(channels: MultiplayerPeerChannels): void {
    const sync = (): void => {
      this.syncHostPeerState()
      this.broadcastLobbyState()
    }
    channels.control.addEventListener('open', sync)
    channels.control.addEventListener('message', sync)
    channels.control.addEventListener('close', sync)
    channels.state.addEventListener('open', sync)
    channels.state.addEventListener('close', sync)
  }

  private async ensureSimulation(): Promise<GameSimulation> {
    if (!this.simulationPromise) {
      this.simulationPromise = this.createSimulation({
        ...createLocalPlayableSimulationConfig(this.localPlayerIds()),
        matchId: this.matchId,
      }).then((simulation) => {
        this.simulationCore = simulation
        return simulation
      })
    }

    return this.simulationPromise
  }

  private createSimulation(config: GameSimulationConfig): Promise<GameSimulation> {
    return this.environment.createSimulation(config)
  }

  private async syncLocalSimulationPlayers(): Promise<void> {
    if (blocksLobbyStateSync(this.snapshotState.status)) {
      return
    }

    const simulation = await this.ensureSimulation()

    if (blocksLobbyStateSync(this.snapshotState.status)) {
      return
    }

    const inspection = simulation.inspect()

    if (inspection.state.match.lifecycle !== 'lobby') {
      return
    }

    const activeLocalPlayerIds = new Set(this.localPlayerIds())
    for (const playerId of simulationPlayerIds) {
      const registered = Boolean(inspection.state.entities.players[playerId])

      if (activeLocalPlayerIds.has(playerId) && !registered) {
        simulation.registerPlayer(createPlayablePlayerRegistration(playerId, localPlayerIndex(playerId)))
      }

      if (!activeLocalPlayerIds.has(playerId) && registered) {
        simulation.removeEntity('player', playerId)
      }
    }
  }

  private resetSimulationToLobby(): void {
    if (!this.simulationCore) {
      return
    }

    this.simulationCore.reset({
      ...createLocalPlayableSimulationConfig(this.localPlayerIds()),
      matchId: this.matchId,
    })
    for (const guest of this.activeGuests()) {
      this.simulationCore.registerPlayer(createPlayablePlayerRegistration(guest.playerId, onlinePlayerRosterIndex(guest.playerId)))
    }
    this.simulationCore.recordPeerCount(this.guests.size)
  }

  private localPlayerIds(): LocalSimulationPlayerId[] {
    return this.localPlayers.map(player => player.playerId)
  }

  private activePlayerIds(): string[] {
    return this.activeRosterPlayerIds.filter(playerId => this.localPlayerForPlayerId(playerId) || this.activeGuestForPlayerId(playerId))
  }

  private activeGuests(): HostRoomGuestPeer[] {
    return Array.from(this.guests.values()).filter(guest => guest.controlKind !== null)
  }

  private nextPeerSnapshotFlushPeerIds(guests: readonly HostRoomGuestPeer[]): ReadonlySet<string> {
    if (guests.length <= maxPeerSnapshotFlushesPerFrame) {
      this.nextPeerSnapshotFlushIndex = 0
      return new Set(guests.map(guest => guest.peerId))
    }

    const peerIds = new Set<string>()

    for (let offset = 0; offset < maxPeerSnapshotFlushesPerFrame; offset += 1) {
      const index = (this.nextPeerSnapshotFlushIndex + offset) % guests.length
      const guest = guests[index]

      if (guest) {
        peerIds.add(guest.peerId)
      }
    }

    this.nextPeerSnapshotFlushIndex = (this.nextPeerSnapshotFlushIndex + maxPeerSnapshotFlushesPerFrame) % guests.length
    return peerIds
  }

  private lobbyFighters(): { playerId: string, role: 'host' | 'guest', connected: boolean }[] {
    return this.activePlayerIds().map((playerId) => {
      const guest = this.activeGuestForPlayerId(playerId)

      return {
        playerId,
        role: guest ? 'guest' as const : 'host' as const,
        connected: guest ? guest.session.snapshot().status !== 'connecting' && guest.session.snapshot().status !== 'closed' : true,
      }
    })
  }

  private roomFighters(): MultiplayerRoomFighterSnapshot[] {
    return this.activePlayerIds().flatMap((playerId, index) => {
      const localPlayer = this.localPlayerForPlayerId(playerId)

      if (localPlayer) {
        return fighterSnapshot({
          playerId: localPlayer.playerId,
          index,
          badge: 'Local',
          connected: true,
          current: true,
          detail: playerControlDetail(localPlayer.controlKind),
          controlKind: localPlayer.controlKind,
        })
      }

      const guest = this.activeGuestForPlayerId(playerId)

      if (!guest) {
        return []
      }

      const snapshot = guest.session.snapshot()
      return fighterSnapshot({
        playerId: guest.playerId,
        index,
        badge: snapshot.status === 'connecting' ? 'Joining' : 'Online',
        connected: snapshot.status !== 'connecting' && snapshot.status !== 'closed',
        current: false,
      })
    })
  }

  private broadcastLobbyState(): void {
    for (const guest of this.guests.values()) {
      if (guest.session.snapshot().status !== 'closed') {
        guest.session.sendLobbyState()
      }
    }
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

    this.socket?.send(createClientSignalingMessage(type, this.roomId, acceptedSender('host', this.hostPeerId, null), body))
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

  private syncLocalRosterPlayers(nextPlayers: readonly MultiplayerRoomLocalPlayer[]): void {
    const nextLocalPlayerIds = new Set(nextPlayers.map(player => player.playerId))

    this.activeRosterPlayerIds = this.activeRosterPlayerIds.filter(playerId =>
      !isLocalSimulationPlayerId(playerId) || nextLocalPlayerIds.has(playerId),
    )

    for (const player of nextPlayers) {
      if (!this.activeRosterPlayerIds.includes(player.playerId)) {
        this.activeRosterPlayerIds.push(player.playerId)
      }
    }
  }

  private localPlayerForPlayerId(playerId: string): MultiplayerRoomLocalPlayer | null {
    return this.localPlayers.find(player => player.playerId === playerId) ?? null
  }

  private activeGuestForPlayerId(playerId: string): HostRoomGuestPeer | null {
    return this.activeGuests().find(guest => guest.playerId === playerId) ?? null
  }

  private fail(message: string): void {
    this.closePeer()
    this.closeSocket()
    this.setSnapshot(hostSnapshot({
      status: 'error',
      roomId: this.roomId,
      inviteUrl: this.inviteUrl(),
      message,
      fighters: this.roomFighters(),
    }))
  }

  private closeGuest(peerId: string, removePlayer: boolean): void {
    const guest = this.guests.get(peerId)

    if (!guest) {
      return
    }

    guest.connection.removeEventListener('icecandidate', guest.iceCandidateListener)
    guest.connection.close()
    guest.session.leave('left')
    this.guests.delete(peerId)
    if (removePlayer) {
      this.activeRosterPlayerIds = this.activeRosterPlayerIds.filter(playerId => playerId !== guest.playerId)
    }
    void this.ensureSimulation().then((simulation) => {
      simulation.recordPeerCount(this.guests.size)
      if (removePlayer && simulation.inspect().state.entities.players[guest.playerId]) {
        simulation.removeEntity('player', guest.playerId)
      }
    })
  }

  private closePeer(): void {
    for (const guest of Array.from(this.guests.values())) {
      guest.connection.removeEventListener('icecandidate', guest.iceCandidateListener)
      guest.connection.close()
      guest.session.leave('left')
    }
    this.guests.clear()
    this.activeRosterPlayerIds = []
  }

  private closeSocket(): void {
    this.socket?.removeEventListener('open', this.handleOpen)
    this.socket?.removeEventListener('message', this.handleMessage)
    this.socket?.removeEventListener('close', this.handleClose)
    this.socket?.removeEventListener('error', this.handleError)
    this.socket?.close()
    this.socket = null
  }
}

export class GuestRoomClient {
  private socket: WebSocket | null = null
  private connection: RTCPeerConnection | null = null
  private guestSession: GuestPeerSession | null = null
  private bevyLightyearGameplayPromise: Promise<WasmBevyGameplay> | null = null
  private bevyLightyearSession: BevyLightyearGuestSession | null = null
  private lobbyControlKind: MultiplayerRoomLocalControlKind | null = null
  private lobbyControlDeviceLabel = ''
  private hostPeerId: string | null = null
  private guestPeerId: string | null = null
  private playerId: string | null = null
  private pendingChannels: Partial<MultiplayerPeerChannels> = {}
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

  peerSnapshot(): GuestPeerSessionSnapshot | null {
    return this.guestSession?.snapshot() ?? null
  }

  sendInput(input: GuestInputState): number | null {
    const session = this.guestSession

    if (!session || session.snapshot().status !== 'running') {
      return null
    }

    return session.sendInput(input)
  }

  setLobbyControl(controlKind: MultiplayerRoomLocalControlKind, deviceLabel: string): void {
    if (this.lobbyControlKind === controlKind && this.lobbyControlDeviceLabel === deviceLabel) {
      return
    }

    this.lobbyControlKind = controlKind
    this.lobbyControlDeviceLabel = deviceLabel
    this.guestSession?.setLobbyControl(controlKind, deviceLabel)
    this.syncGuestPeerState()
  }

  connect(): void {
    this.socket = new this.environment.WebSocket(createSignalingWebSocketUrl(this.environment.href, 'join', this.roomId))
    this.socket.addEventListener('open', this.handleOpen)
    this.socket.addEventListener('message', this.handleMessage)
    this.socket.addEventListener('close', this.handleClose)
    this.socket.addEventListener('error', this.handleError)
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

  private createBevyLightyearGameplay(): Promise<WasmBevyGameplay> | null {
    return this.environment.createBevyLightyearGameplay?.() ?? null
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
      case 'signaling.host-left':
        this.endFromHost(message)
        return
      case 'signaling.host-promoted':
        this.acceptHostPromotion(message)
        return
      case 'signaling.host-changed':
        this.acceptHostChanged(message)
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
    this.playerId = message.body.playerId
    this.bevyLightyearGameplayPromise = this.createBevyLightyearGameplay()
    this.setSnapshot(guestSnapshot({
      status: 'connecting',
      roomId: this.roomId,
      message: 'Choose an input to join as a fighter.',
      fighters: [],
      matchStarted: false,
    }))

    const connection = new this.environment.RTCPeerConnection({ iceServers: message.body.iceServers })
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

  private rejectJoin(reason: 'room-not-found' | 'match-started' | 'duplicate-join' | 'host-left'): void {
    this.closePeer()
    this.closeSocket()
    this.setSnapshot(guestSnapshot({
      status: 'error',
      roomId: this.roomId,
      message: joinRejectedMessage(reason),
      fighters: [],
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
      fighters: this.snapshotState.fighters,
      matchStarted: false,
    }))
  }

  private acceptHostPromotion(message: Extract<IncomingClientSignalingMessage, { type: 'signaling.host-promoted' }>): void {
    this.environment.saveCurrentHostRoomId?.(message.body.roomId)
    this.closePeer()
    this.closeSocket()
    this.setSnapshot(hostSnapshot({
      status: 'waiting',
      roomId: message.body.roomId,
      inviteUrl: new URL(`/invite/${message.body.roomId}`, this.environment.href).toString(),
      message: 'You are hosting this room.',
      fighters: [],
    }))
  }

  private acceptHostChanged(message: Extract<IncomingClientSignalingMessage, { type: 'signaling.host-changed' }>): void {
    if (!this.guestPeerId || !this.playerId) {
      this.fail('Could not stay in the room.')
      return
    }

    this.closeConnection()
    this.hostPeerId = message.body.hostPeerId
    const connection = new this.environment.RTCPeerConnection({ iceServers: message.body.iceServers })
    this.connection = connection
    connection.addEventListener('datachannel', this.handleDataChannel)
    connection.addEventListener('icecandidate', this.handleGuestIceCandidate)
    this.setSnapshot(guestSnapshot({
      status: 'connecting',
      roomId: this.roomId,
      message: 'The room host changed. Reconnecting...',
      fighters: this.snapshotState.fighters,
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
      void this.createGuestSession({
        control: this.pendingChannels.control,
        state: this.pendingChannels.state,
      })
    }
  }

  private async createGuestSession(channels: MultiplayerPeerChannels): Promise<void> {
    if (!this.hostPeerId || !this.guestPeerId || !this.playerId) {
      this.fail('Could not join the room.')
      return
    }

    let bevyLightyearSession: BevyLightyearGuestSession

    try {
      bevyLightyearSession = await this.createGuestBevyLightyearSession(channels.state)
    } catch {
      this.fail('Could not join the room.')
      return
    }

    if (!this.hostPeerId || !this.guestPeerId || !this.playerId || this.guestSession) {
      bevyLightyearSession.dispose()
      return
    }

    this.guestSession = createGuestPeerSession({
      roomId: this.roomId,
      hostPeerId: this.hostPeerId,
      guestPeerId: this.guestPeerId,
      guestPlayerId: this.playerId,
      channels,
      bevyLightyearSession,
    })
    this.bevyLightyearSession = bevyLightyearSession ?? null
    this.watchPeerChannels(channels)
    if (this.lobbyControlKind) {
      const session = this.guestSession
      const controlKind = this.lobbyControlKind
      const deviceLabel = this.lobbyControlDeviceLabel
      queueMicrotask(() => {
        if (this.guestSession === session) {
          session.setLobbyControl(controlKind, deviceLabel)
        }
      })
    }
    this.syncGuestPeerState()
  }

  private async createGuestBevyLightyearSession(
    stateChannel: MultiplayerPeerChannels['state'],
  ): Promise<BevyLightyearGuestSession> {
    const gameplay = await this.bevyLightyearGameplayPromise

    if (!gameplay || !this.playerId) {
      throw new Error('Guest rooms require Bevy Lightyear gameplay.')
    }

    return createBevyLightyearGuestSession({
      gameplay,
      channel: stateChannel,
      linkId: bevyLightyearGuestLinkId(this.playerId),
      localPort: bevyLightyearPeerPort(this.playerId),
      remotePort: bevyLightyearServerPort,
    })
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

    if (
      this.lobbyControlKind
      && peer.status === 'lobby'
      && !peer.lobbyFighters.some(fighter => fighter.playerId === peer.playerId)
    ) {
      this.guestSession?.setLobbyControl(this.lobbyControlKind, this.lobbyControlDeviceLabel)
    }

    const matchStarted = peer.status === 'running' || peer.status === 'paused' || peer.status === 'ended'
    this.setSnapshot(guestSnapshot({
      status: matchStarted ? 'started' : 'connected',
      roomId: this.roomId,
      message: matchStarted
        ? 'The game is running.'
        : this.lobbyControlKind ? 'You are in. Waiting for the host.' : 'Choose an input to join as a fighter.',
      fighters: roomFightersForGuest(peer.lobbyFighters, peer.playerId, this.lobbyControlKind, this.lobbyControlDeviceLabel),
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
    if (!this.guestPeerId || !this.playerId) {
      throw new Error('Accepted guest room messages require a guest peer identifier.')
    }

    this.socket?.send(createClientSignalingMessage(type, this.roomId, acceptedSender('guest', this.guestPeerId, this.playerId), body))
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
      fighters: this.snapshotState.fighters,
      matchStarted: false,
    }))
  }

  private closePeer(): void {
    this.closeConnection()
    this.playerId = null
    this.lobbyControlKind = null
    this.lobbyControlDeviceLabel = ''
  }

  private closeConnection(): void {
    this.connection?.removeEventListener('datachannel', this.handleDataChannel)
    this.connection?.removeEventListener('icecandidate', this.handleGuestIceCandidate)
    this.connection?.close()
    this.connection = null
    this.bevyLightyearSession?.dispose()
    this.bevyLightyearSession = null
    const gameplayPromise = this.bevyLightyearGameplayPromise
    this.bevyLightyearGameplayPromise = null
    void gameplayPromise?.then(gameplay => gameplay.dispose())
    this.guestSession = null
    this.pendingChannels = {}
  }

  private closeSocket(): void {
    this.socket?.removeEventListener('open', this.handleOpen)
    this.socket?.removeEventListener('message', this.handleMessage)
    this.socket?.removeEventListener('close', this.handleClose)
    this.socket?.removeEventListener('error', this.handleError)
    this.socket?.close()
    this.socket = null
  }
}

function hostSnapshot(options: {
  status: MultiplayerRoomStatus
  roomId: string | null
  inviteUrl: string | null
  message: string
  fighters: MultiplayerRoomFighterSnapshot[]
}): MultiplayerRoomSnapshot {
  const roomCode = options.roomId ?? 'Creating'
  const canStart = Boolean(options.roomId)
    && options.fighters.some(fighter => fighter.connected)
    && options.status !== 'started'
    && options.status !== 'ended'
    && options.status !== 'error'

  return {
    actor: 'host',
    status: options.status,
    roomId: options.roomId,
    roomCode,
    inviteUrl: options.inviteUrl,
    message: options.message,
    fighters: options.fighters,
    canStart,
  }
}

function guestSnapshot(options: {
  status: MultiplayerRoomStatus
  roomId: string
  message: string
  fighters: MultiplayerRoomFighterSnapshot[]
  matchStarted: boolean
}): MultiplayerRoomSnapshot {
  return {
    actor: 'guest',
    status: options.status,
    roomId: options.roomId,
    roomCode: options.roomId,
    inviteUrl: null,
    message: options.message,
    fighters: options.fighters,
    canStart: false,
  }
}

function roomFightersForGuest(
  fighters: readonly { playerId: string, role: 'host' | 'guest', connected: boolean }[],
  currentPlayerId: string,
  currentControlKind: MultiplayerRoomLocalControlKind | null,
  currentDeviceLabel: string,
): MultiplayerRoomFighterSnapshot[] {
  return fighters.map((fighter, index) => fighterSnapshot({
    playerId: fighter.playerId,
    index,
    badge: fighter.playerId === currentPlayerId ? 'You' : fighter.role === 'host' ? 'Host' : 'Online',
    connected: fighter.connected,
    current: fighter.playerId === currentPlayerId,
    detail: fighter.role === 'host' ? 'Host computer' : undefined,
    controlKind: fighter.playerId === currentPlayerId ? currentControlKind ?? undefined : undefined,
    controlDetail: fighter.playerId === currentPlayerId && currentControlKind ? localControlDetail(currentControlKind, currentDeviceLabel) : undefined,
  }))
}

function fighterSnapshot(options: {
  playerId: string
  index: number
  badge: string
  connected: boolean
  current: boolean
  detail?: string
  controlKind?: MultiplayerRoomLocalControlKind
  controlDetail?: string
}): MultiplayerRoomFighterSnapshot {
  return {
    playerId: options.playerId,
    rosterIndex: options.index,
    title: `Player ${options.index + 1}`,
    badge: options.badge,
    detail: options.controlDetail ?? options.detail ?? (options.current
      ? 'You are in the fight.'
      : options.connected ? 'Online and active.' : 'Joining the room.'),
    connected: options.connected,
    controlKind: options.controlKind ?? null,
  }
}

function onlinePlayerRosterIndex(playerId: string): number {
  return onlinePlayerSpawnIndexOffset + onlinePlayerNumber(playerId) - 1
}

function onlinePlayerNumber(playerId: string): number {
  const match = /^online-(\d+)$/.exec(playerId)
  const onlineNumber = match ? Number.parseInt(match[1] ?? '', 10) : 1

  return Math.max(1, onlineNumber)
}

function bevyLightyearPeerPort(playerId: string): number {
  return 41000 + onlinePlayerNumber(playerId)
}

function bevyLightyearServerLinkId(guestPeerId: string): string {
  return `host-server-${guestPeerId}`
}

function bevyLightyearHostPeerLinkId(guestPeerId: string): string {
  return `host-peer-${guestPeerId}`
}

function bevyLightyearGuestLinkId(playerId: string): string {
  return `guest-${playerId}`
}

function localControlDetail(controlKind: MultiplayerRoomLocalControlKind, deviceLabel: string): string {
  switch (controlKind) {
    case 'wasd':
      return 'WASD + L Shift'
    case 'arrows':
      return 'Arrows + R Shift'
    case 'mouse':
      return 'Mouse + Space'
    case 'joystick':
      return deviceLabel || 'Gamepad'
  }
}

function playerControlDetail(controlKind: MultiplayerRoomLocalControlKind): string {
  switch (controlKind) {
    case 'wasd':
      return 'WASD + L Shift'
    case 'arrows':
      return 'Arrows + R Shift'
    case 'mouse':
      return 'Mouse + Space'
    case 'joystick':
      return 'Joystick'
  }
}

function localPlayerIndex(playerId: LocalSimulationPlayerId): number {
  return simulationPlayerIds.findIndex(candidate => candidate === playerId)
}

function blocksLobbyStateSync(status: MultiplayerRoomStatus): boolean {
  return status === 'started' || status === 'ended' || status === 'error'
}

function isLocalSimulationPlayerId(playerId: string): playerId is LocalSimulationPlayerId {
  return simulationPlayerIds.includes(playerId as LocalSimulationPlayerId)
}

function dedupeLocalPlayers(players: readonly MultiplayerRoomLocalPlayer[]): MultiplayerRoomLocalPlayer[] {
  const seen = new Set<string>()
  const deduped: MultiplayerRoomLocalPlayer[] = []

  for (const player of players) {
    if (seen.has(player.playerId)) {
      continue
    }
    seen.add(player.playerId)
    deduped.push({
      playerId: player.playerId,
      deviceLabel: player.deviceLabel,
      controlKind: player.controlKind,
    })
  }

  return deduped
}

function sameLocalPlayers(left: readonly MultiplayerRoomLocalPlayer[], right: readonly MultiplayerRoomLocalPlayer[]): boolean {
  return left.length === right.length
    && left.every((player, index) =>
      player.playerId === right[index]?.playerId
      && player.deviceLabel === right[index]?.deviceLabel
      && player.controlKind === right[index]?.controlKind)
}

function preassignedSender(role: 'host' | 'guest'): MessageSender {
  return {
    role,
    peerId: null,
    playerId: null,
  }
}

function acceptedSender(role: 'host' | 'guest', peerId: string, playerId: string | null): MessageSender {
  return {
    role,
    peerId,
    playerId,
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

function joinRejectedMessage(reason: 'room-not-found' | 'match-started' | 'duplicate-join' | 'host-left'): string {
  switch (reason) {
    case 'room-not-found':
      return 'That room is no longer open.'
    case 'match-started':
      return 'That match has already started.'
    case 'duplicate-join':
      return 'This browser is already in that room.'
    case 'host-left':
      return 'The host is not in the room right now.'
  }
}
