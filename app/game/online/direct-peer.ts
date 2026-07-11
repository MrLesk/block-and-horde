import {
  connectionDeadlineMilliseconds,
  controlChannelLabel,
  ControlSequenceGuard,
  directIceServers,
  MessageReplayGuard,
  parseControlEnvelope,
  ProtocolViolation,
  stateChannelLabel,
  type ControlEnvelope,
  type PeerIdentity,
  type RoomRole,
} from './contracts'

export interface DirectPeerOptions {
  role: RoomRole
  roomId: string
  remote: PeerIdentity
  createPeerConnection?: (configuration: RTCConfiguration) => RTCPeerConnection
  setDeadline?: (callback: () => void, milliseconds: number) => ReturnType<typeof setTimeout>
  clearDeadline?: (deadline: ReturnType<typeof setTimeout>) => void
  onCandidate: (candidate: RTCIceCandidateInit) => void
  onReady: () => void
  onFailure: (error: ProtocolViolation, established: boolean, kind: DirectPeerFailureKind) => void
  onControl: (envelope: ControlEnvelope) => void
  onState: (packet: ArrayBuffer) => void
}

export type DirectPeerFailureKind = 'connection' | 'protocol'

export class DirectPeer {
  readonly connection: RTCPeerConnection
  #control: RTCDataChannel | null = null
  #state: RTCDataChannel | null = null
  #deadline: ReturnType<typeof setTimeout> | null = null
  #localDescriptionApplied = false
  #remoteDescriptionApplied = false
  #remotePeerDescriptionApplied = false
  #ready = false
  #closed = false
  readonly #pendingCandidates: RTCIceCandidateInit[] = []
  readonly #controlReplay = new MessageReplayGuard()
  readonly #controlSequences = new ControlSequenceGuard()
  readonly #options: DirectPeerOptions

  constructor(options: DirectPeerOptions) {
    this.#options = options
    this.connection = (options.createPeerConnection ?? (configuration => new RTCPeerConnection(configuration)))({
      iceServers: directIceServers,
      iceTransportPolicy: 'all',
    })
    this.connection.onicecandidate = event => {
      if (!this.#closed && event.candidate) options.onCandidate(event.candidate.toJSON())
    }
    this.connection.onconnectionstatechange = () => {
      if (this.connection.connectionState === 'failed') {
        this.#fail(new ProtocolViolation('Direct connection failed.'), 'connection')
      }
    }
    if (options.role === 'host') {
      this.#attachControl(this.connection.createDataChannel(controlChannelLabel, { ordered: true }))
      this.#attachState(this.connection.createDataChannel(stateChannelLabel, {
        ordered: false,
        maxRetransmits: 0,
      }))
      this.connection.ondatachannel = () => {
        this.#fail(new ProtocolViolation('Unexpected DataChannel.'), 'protocol')
      }
    } else {
      this.connection.ondatachannel = event => this.#acceptGuestChannel(event.channel)
    }
  }

  async createOffer(): Promise<RTCSessionDescriptionInit> {
    if (this.#options.role !== 'host') throw new ProtocolViolation('Only the host creates offers.')
    const description = await this.connection.createOffer()
    await this.connection.setLocalDescription(description)
    this.#localDescriptionApplied = true
    this.#startDeadlineIfDescriptionsApplied()
    return requireLocalDescription(this.connection)
  }

  async acceptOffer(description: RTCSessionDescriptionInit): Promise<RTCSessionDescriptionInit> {
    if (this.#options.role !== 'guest' || description.type !== 'offer') {
      throw new ProtocolViolation('Invalid offer direction.')
    }
    await this.#applyRemoteDescription(description)
    const answer = await this.connection.createAnswer()
    await this.connection.setLocalDescription(answer)
    this.#localDescriptionApplied = true
    this.#startDeadlineIfDescriptionsApplied()
    return requireLocalDescription(this.connection)
  }

  async acceptAnswer(description: RTCSessionDescriptionInit): Promise<void> {
    if (this.#options.role !== 'host' || description.type !== 'answer') {
      throw new ProtocolViolation('Invalid answer direction.')
    }
    await this.#applyRemoteDescription(description)
    this.#remotePeerDescriptionApplied = true
    this.#startDeadlineIfDescriptionsApplied()
  }

  confirmRemotePeerDescriptionApplied(): void {
    if (this.#options.role !== 'guest') throw new ProtocolViolation('Only a guest accepts connection confirmation.')
    this.#remotePeerDescriptionApplied = true
    this.#startDeadlineIfDescriptionsApplied()
    this.#markReadyIfComplete()
  }

  async addCandidate(candidate: RTCIceCandidateInit): Promise<void> {
    if (!this.#remoteDescriptionApplied) {
      this.#pendingCandidates.push(candidate)
      return
    }
    await this.connection.addIceCandidate(candidate)
  }

  sendControl(message: string): void {
    if (!this.#ready || this.#control?.readyState !== 'open') throw new ProtocolViolation('Control channel is not open.')
    if (typeof message !== 'string') throw new ProtocolViolation('Control traffic must be JSON text.')
    this.#control.send(message)
  }

  sendState(packet: ArrayBuffer): void {
    if (!this.#ready || this.#state?.readyState !== 'open') throw new ProtocolViolation('State channel is not open.')
    if (!(packet instanceof ArrayBuffer)) throw new ProtocolViolation('State traffic must be binary.')
    this.#state.send(packet)
  }

  close(): void {
    if (this.#closed) return
    this.#closed = true
    this.#clearDeadline()
    this.#control?.close()
    this.#state?.close()
    this.connection.close()
  }

  async #applyRemoteDescription(description: RTCSessionDescriptionInit): Promise<void> {
    if (this.#remoteDescriptionApplied) throw new ProtocolViolation('Remote description already applied.')
    await this.connection.setRemoteDescription(description)
    this.#remoteDescriptionApplied = true
    for (const candidate of this.#pendingCandidates.splice(0)) {
      await this.connection.addIceCandidate(candidate)
    }
    this.#startDeadlineIfDescriptionsApplied()
    this.#markReadyIfComplete()
  }

  #startDeadlineIfDescriptionsApplied(): void {
    if (this.#closed || this.#ready || this.#deadline !== null || !this.#localDescriptionApplied
      || !this.#remoteDescriptionApplied || !this.#remotePeerDescriptionApplied) return
    const set = this.#options.setDeadline ?? setTimeout
    this.#deadline = set(
      () => this.#fail(new ProtocolViolation('Direct connection timed out.')),
      connectionDeadlineMilliseconds,
    )
  }

  #acceptGuestChannel(channel: RTCDataChannel): void {
    if (channel.label === controlChannelLabel && this.#control === null
      && channel.ordered && channel.maxRetransmits === null && channel.maxPacketLifeTime === null) {
      this.#attachControl(channel)
      return
    }
    if (channel.label === stateChannelLabel && this.#state === null
      && !channel.ordered && channel.maxRetransmits === 0 && channel.maxPacketLifeTime === null) {
      this.#attachState(channel)
      return
    }
    this.#fail(new ProtocolViolation('Unexpected DataChannel.'), 'protocol')
  }

  #attachControl(channel: RTCDataChannel): void {
    this.#control = channel
    channel.onopen = () => this.#markReadyIfComplete()
    channel.onclose = () => this.#fail(new ProtocolViolation('Control channel closed.'), 'connection')
    channel.onerror = () => this.#fail(new ProtocolViolation('Control channel failed.'), 'connection')
    channel.onmessage = event => {
      if (this.#closed) return
      try {
        const envelope = parseControlEnvelope(
          event.data,
          this.#options.roomId,
          this.#options.remote,
          this.#controlReplay,
          this.#controlSequences,
        )
        this.#options.onControl(envelope)
      } catch (error) {
        this.#fail(asViolation(error), 'protocol')
      }
    }
  }

  #attachState(channel: RTCDataChannel): void {
    this.#state = channel
    channel.binaryType = 'arraybuffer'
    channel.onopen = () => this.#markReadyIfComplete()
    channel.onclose = () => this.#fail(new ProtocolViolation('State channel closed.'), 'connection')
    channel.onerror = () => this.#fail(new ProtocolViolation('State channel failed.'), 'connection')
    channel.onmessage = event => {
      if (this.#closed) return
      if (!(event.data instanceof ArrayBuffer)) {
        this.#fail(new ProtocolViolation('State traffic must be binary.'), 'protocol')
        return
      }
      try {
        this.#options.onState(event.data)
      } catch (error) {
        this.#fail(asViolation(error), 'protocol')
      }
    }
  }

  #markReadyIfComplete(): void {
    if (this.#closed || this.#ready || !this.#localDescriptionApplied || !this.#remoteDescriptionApplied
      || this.#control?.readyState !== 'open' || this.#state?.readyState !== 'open') return
    this.#ready = true
    this.#clearDeadline()
    this.#options.onReady()
  }

  #fail(error: ProtocolViolation, kind: DirectPeerFailureKind = 'connection'): void {
    if (this.#closed) return
    const established = this.#ready
    this.close()
    this.#options.onFailure(error, established, kind)
  }

  #clearDeadline(): void {
    if (this.#deadline === null) return
    const clear = this.#options.clearDeadline ?? clearTimeout
    clear(this.#deadline)
    this.#deadline = null
  }
}

function requireLocalDescription(connection: RTCPeerConnection): RTCSessionDescriptionInit {
  if (!connection.localDescription) throw new ProtocolViolation('Local description was not created.')
  return { type: connection.localDescription.type, sdp: connection.localDescription.sdp }
}

function asViolation(error: unknown): ProtocolViolation {
  return error instanceof ProtocolViolation ? error : new ProtocolViolation('Peer operation failed.')
}
