import {
  ProtocolViolation,
  type ConnectionOutcome,
  type ControlEnvelope,
  type PeerIdentity,
  type RoomIdentity,
  type RoomRole,
  type SignalingEnvelope,
} from './contracts'
import { DirectPeer, type DirectPeerOptions } from './direct-peer'
import { SignalingClient, type SignalingClientOptions } from './signaling-client'

export interface DirectRoomSessionOptions {
  role: RoomRole
  roomId: string | null
  browserSessionId: string
  endpoint?: string
  createSocket?: SignalingClientOptions['createSocket']
  createPeerConnection?: DirectPeerOptions['createPeerConnection']
  setDeadline?: DirectPeerOptions['setDeadline']
  clearDeadline?: DirectPeerOptions['clearDeadline']
  onRoom: (identity: RoomIdentity) => void
  onPeerAdded?: (peer: PeerIdentity) => void
  onPeerReady: (peer: PeerIdentity) => void
  onPeerLeft: (peerId: string) => void
  onControl: (peer: PeerIdentity, envelope: ControlEnvelope) => void
  onState: (peer: PeerIdentity, packet: ArrayBuffer) => void
  onOutcome: (outcome: ConnectionOutcome) => void
  onFailure: (error: ProtocolViolation) => void
  onLifecycle?: (message: SignalingEnvelope) => void
}

export class DirectRoomSession {
  readonly #options: DirectRoomSessionOptions
  readonly #signaling: SignalingClient
  readonly #peers = new Map<string, PeerIdentity>()
  readonly #connections = new Map<string, DirectPeer>()
  readonly #peerGenerations = new Map<string, number>()
  readonly #retiredPeers = new Set<string>()
  #messageQueue: Promise<void> = Promise.resolve()
  #sessionGeneration = 0
  #outcomeProduced = false
  #closed = false

  constructor(options: DirectRoomSessionOptions) {
    this.#options = options
    this.#signaling = new SignalingClient({
      role: options.role,
      roomId: options.roomId,
      browserSessionId: options.browserSessionId,
      endpoint: options.endpoint,
      createSocket: options.createSocket,
      onMessage: message => this.#enqueue(message),
      onFailure: error => this.#fail(error),
    })
  }

  get identity(): RoomIdentity | null {
    return this.#signaling.identity
  }

  connect(): void {
    if (this.#closed) throw new ProtocolViolation('Room session is closed.')
    this.#signaling.connect()
  }

  sendControl(peerId: string, message: string): void {
    this.#connection(peerId).sendControl(message)
  }

  sendState(peerId: string, packet: ArrayBuffer): void {
    this.#connection(peerId).sendState(packet)
  }

  lock(): void {
    if (this.#requireIdentity().role !== 'host') throw new ProtocolViolation('Only the host can start the room.')
    this.#signaling.send('room.lock', {})
  }

  returnToLobby(): void {
    if (this.#requireIdentity().role !== 'host') throw new ProtocolViolation('Only the host can reopen the room.')
    this.#signaling.send('room.returnToLobby', {})
  }

  leave(): void {
    this.close(true)
  }

  close(intentional = false): void {
    if (this.#closed) return
    this.#closed = true
    this.#sessionGeneration += 1
    if (intentional) this.#signaling.leave(() => this.#closeConnections())
    else {
      this.#closeConnections()
      this.#signaling.close()
    }
  }

  #enqueue(message: SignalingEnvelope): void {
    if (this.#closed) return
    let peerId: string | null = null
    if (message.type === 'room.peerJoined' || message.type === 'room.peerLeft') {
      peerId = message.body.peerId as string
      this.#bumpPeer(peerId)
    } else if (message.type === 'room.hostPromoted' || message.type === 'room.hostChanged'
      || message.type === 'room.ended') {
      this.#sessionGeneration += 1
    } else if (message.type.startsWith('signal.') && message.sender.peerId) {
      peerId = message.sender.peerId
      if (this.#retiredPeers.has(peerId)) return
    }
    const sessionGeneration = this.#sessionGeneration
    const peerGeneration = peerId ? this.#peerGeneration(peerId) : null
    this.#messageQueue = this.#messageQueue
      .then(() => {
        if (this.#closed || sessionGeneration !== this.#sessionGeneration) return
        if (peerId && peerGeneration !== this.#peerGeneration(peerId)) return
        return this.#handle(message, peerGeneration)
      })
      .catch(error => this.#fail(error))
  }

  async #handle(message: SignalingEnvelope, messagePeerGeneration: number | null): Promise<void> {
    if (message.type === 'room.created') {
      this.#options.onRoom(this.#requireIdentity())
      this.#options.onLifecycle?.(message)
      return
    }
    if (message.type === 'room.joinAccepted') {
      const identity = this.#requireIdentity()
      this.#rememberPeerList(message.body.peers)
      const host = this.#peers.get(message.body.hostPeerId as string)
      if (!host || host.role !== 'host') throw new ProtocolViolation('Host identity is missing.')
      this.#ensureConnection(host)
      this.#options.onRoom(identity)
      this.#options.onLifecycle?.(message)
      return
    }
    if (message.type === 'room.resumed') {
      this.#rememberPeerList(message.body.peers, 'guest')
      this.#options.onRoom(this.#requireIdentity())
      this.#options.onLifecycle?.(message)
      for (const peer of this.#peers.values()) await this.#offer(peer)
      return
    }
    if (message.type === 'room.peerJoined') {
      const peer = peerFromBody(message.body)
      this.#peers.set(peer.peerId, peer)
      this.#options.onPeerAdded?.(peer)
      if (this.#requireIdentity().role === 'host') await this.#offer(peer, messagePeerGeneration ?? undefined)
      return
    }
    if (message.type === 'room.peerLeft') {
      this.#removePeer(message.body.peerId as string)
      this.#options.onLifecycle?.(message)
      return
    }
    if (message.type === 'room.hostPromoted') {
      await this.#hostPromoted(message.body.peerId as string, message.body.playerId as string)
      this.#options.onRoom(this.#requireIdentity())
      this.#options.onLifecycle?.(message)
      return
    }
    if (message.type === 'signal.offer') {
      const sender = this.#authorizedSignalSender(message, 'host')
      const peer = this.#ensureConnection(sender)
      const sessionGeneration = this.#sessionGeneration
      const peerGeneration = messagePeerGeneration ?? this.#peerGeneration(sender.peerId)
      const answer = await peer.acceptOffer(message.body.description as RTCSessionDescriptionInit)
      if (!this.#operationActive(sender.peerId, sessionGeneration, peerGeneration)) return
      this.#signal('signal.answer', sender.peerId, { description: answer })
      return
    }
    if (message.type === 'signal.answer') {
      const sender = this.#authorizedSignalSender(message, 'guest')
      await this.#connection(sender.peerId).acceptAnswer(message.body.description as RTCSessionDescriptionInit)
      return
    }
    if (message.type === 'signal.candidate') {
      const sender = this.#authorizedSignalSender(message)
      await this.#connection(sender.peerId).addCandidate(message.body.candidate as RTCIceCandidateInit)
      return
    }
    if (message.type === 'room.joinRejected' || message.type === 'protocol.error') {
      this.#options.onLifecycle?.(message)
      throw new ProtocolViolation('Room request rejected.')
    }
    this.#options.onLifecycle?.(message)
  }

  async #offer(peerIdentity: PeerIdentity, expectedPeerGeneration = this.#peerGeneration(peerIdentity.peerId)): Promise<void> {
    if (peerIdentity.role !== 'guest') throw new ProtocolViolation('Host can only offer a guest connection.')
    const peer = this.#ensureConnection(peerIdentity)
    const sessionGeneration = this.#sessionGeneration
    const offer = await peer.createOffer()
    if (!this.#operationActive(peerIdentity.peerId, sessionGeneration, expectedPeerGeneration)) return
    this.#signal('signal.offer', peerIdentity.peerId, { description: offer })
  }

  #ensureConnection(remote: PeerIdentity): DirectPeer {
    const existing = this.#connections.get(remote.peerId)
    if (existing) return existing
    const identity = this.#requireIdentity()
    const peer = new DirectPeer({
      role: identity.role,
      roomId: identity.roomId,
      remote,
      createPeerConnection: this.#options.createPeerConnection,
      setDeadline: this.#options.setDeadline,
      clearDeadline: this.#options.clearDeadline,
      onCandidate: candidate => {
        if (this.#connections.get(remote.peerId) === peer) {
          this.#signal('signal.candidate', remote.peerId, { candidate: normalizeCandidate(candidate) })
        }
      },
      onReady: () => {
        if (this.#connections.get(remote.peerId) === peer) this.#options.onPeerReady(remote)
      },
      onFailure: (error, established, kind) => this.#directFailure(remote, error, established, kind),
      onControl: envelope => {
        if (this.#connections.get(remote.peerId) === peer) this.#options.onControl(remote, envelope)
      },
      onState: packet => {
        if (this.#connections.get(remote.peerId) === peer) this.#options.onState(remote, packet)
      },
    })
    this.#connections.set(remote.peerId, peer)
    return peer
  }

  #authorizedSignalSender(message: SignalingEnvelope, requiredRole?: RoomRole): PeerIdentity {
    const sender = message.sender
    if (sender.role === 'signaling' || !sender.peerId || !sender.playerId || (requiredRole && sender.role !== requiredRole)) {
      throw new ProtocolViolation('Unauthorized signaling sender.')
    }
    const peer = this.#peers.get(sender.peerId)
    if (!peer || peer.role !== sender.role || peer.playerId !== sender.playerId) {
      throw new ProtocolViolation('Unknown signaling sender.')
    }
    return peer
  }

  #signal(type: string, targetPeerId: string, content: Record<string, unknown>): void {
    if (this.#closed) return
    this.#signaling.send(type, { targetPeerId, ...content })
  }

  async #hostPromoted(peerId: string, playerId: string): Promise<void> {
    const identity = this.#requireIdentity()
    const previousHost = [...this.#peers.values()].find(peer => peer.role === 'host')
    if (previousHost) this.#removePeer(previousHost.peerId)
    if (peerId !== identity.peerId) {
      this.#peers.set(peerId, { role: 'host', peerId, playerId })
      return
    }
    for (const peer of this.#peers.values()) await this.#offer(peer)
  }

  #rememberPeerList(value: unknown, defaultRole?: RoomRole): void {
    if (!Array.isArray(value)) throw new ProtocolViolation('Peer list is missing.')
    for (const item of value) {
      const body = item as Record<string, unknown>
      const peer = peerFromBody(body, defaultRole)
      if (!this.#peers.has(peer.peerId)) this.#options.onPeerAdded?.(peer)
      this.#peers.set(peer.peerId, peer)
    }
  }

  #directFailure(
    remote: PeerIdentity,
    error: ProtocolViolation,
    established: boolean,
    kind: 'connection' | 'protocol',
  ): void {
    this.#removePeer(remote.peerId)
    const role = this.#requireIdentity().role
    if (role === 'host') return
    if (!established && kind === 'connection' && !this.#outcomeProduced) {
      this.#outcomeProduced = true
      this.#signaling.leave()
      this.#options.onOutcome('network-not-supported')
      return
    }
    this.#fail(error)
  }

  #removePeer(peerId: string): void {
    this.#bumpPeer(peerId)
    this.#retiredPeers.add(peerId)
    this.#connections.get(peerId)?.close()
    this.#connections.delete(peerId)
    if (this.#peers.delete(peerId)) this.#options.onPeerLeft(peerId)
  }

  #connection(peerId: string): DirectPeer {
    const peer = this.#connections.get(peerId)
    if (!peer) throw new ProtocolViolation('Peer connection is not available.')
    return peer
  }

  #closeConnections(): void {
    for (const peer of this.#connections.values()) peer.close()
    this.#connections.clear()
  }

  #requireIdentity(): RoomIdentity {
    const identity = this.#signaling.identity
    if (!identity) throw new ProtocolViolation('Room identity is not available.')
    return identity
  }

  #peerGeneration(peerId: string): number {
    return this.#peerGenerations.get(peerId) ?? 0
  }

  #bumpPeer(peerId: string): void {
    this.#peerGenerations.set(peerId, this.#peerGeneration(peerId) + 1)
  }

  #operationActive(peerId: string, sessionGeneration: number, peerGeneration: number): boolean {
    return !this.#closed && sessionGeneration === this.#sessionGeneration
      && peerGeneration === this.#peerGeneration(peerId) && this.#peers.has(peerId)
  }

  #fail(error: unknown): void {
    if (this.#closed) return
    const violation = error instanceof ProtocolViolation ? error : new ProtocolViolation('Room connection failed.')
    this.close()
    this.#options.onFailure(violation)
  }
}

function peerFromBody(body: Record<string, unknown>, defaultRole?: RoomRole): PeerIdentity {
  return {
    role: (body.role as RoomRole | undefined) ?? defaultRole!,
    peerId: body.peerId as string,
    playerId: body.playerId as string,
  }
}

function normalizeCandidate(candidate: RTCIceCandidateInit): RTCIceCandidateInit {
  return {
    candidate: candidate.candidate ?? '',
    sdpMid: candidate.sdpMid ?? null,
    sdpMLineIndex: candidate.sdpMLineIndex ?? null,
    usernameFragment: candidate.usernameFragment ?? null,
  }
}
