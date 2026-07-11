import {
  createClientEnvelope,
  MessageReplayGuard,
  parseServerEnvelope,
  ProtocolViolation,
  type RoomIdentity,
  type RoomRole,
  type SignalingEnvelope,
} from './contracts'

export interface SignalingClientOptions {
  role: RoomRole
  roomId: string | null
  browserSessionId: string
  endpoint?: string
  createSocket?: (url: string) => WebSocket
  onMessage: (message: SignalingEnvelope) => void
  onFailure: (error: ProtocolViolation) => void
}

export class SignalingClient {
  readonly #options: SignalingClientOptions
  readonly #replay = new MessageReplayGuard()
  #socket: WebSocket | null = null
  #identity: RoomIdentity | null = null
  #closed = false
  #leaving = false
  #afterLeave: (() => void) | null = null

  constructor(options: SignalingClientOptions) {
    this.#options = options
  }

  get identity(): RoomIdentity | null {
    return this.#identity
  }

  connect(): void {
    if (this.#socket || this.#closed) throw new ProtocolViolation('Signaling client cannot reconnect.')
    const createSocket = this.#options.createSocket ?? (url => new WebSocket(url))
    const socket = createSocket(this.#url())
    this.#socket = socket
    socket.onopen = () => {
      const type = this.#options.role === 'host'
        ? (this.#options.roomId ? 'room.resume' : 'room.create')
        : 'room.join'
      this.#send(type, { browserSessionId: this.#options.browserSessionId }, true)
    }
    socket.onmessage = event => {
      try {
        const message = parseServerEnvelope(event.data, this.#replay)
        this.#authorize(message)
        this.#adoptIdentity(message)
        this.#options.onMessage(message)
      } catch (error) {
        this.#fail(error)
      }
    }
    socket.onerror = () => {
      if (this.#leaving) this.#finishLeave()
      else this.#fail(new ProtocolViolation('Signaling connection failed.'))
    }
    socket.onclose = () => {
      this.#socket = null
      if (this.#leaving) {
        this.#closed = true
        this.#runAfterLeave()
        return
      }
      if (!this.#closed) this.#fail(new ProtocolViolation('Signaling connection closed.'))
    }
  }

  send(type: string, body: Record<string, unknown>): void {
    this.#send(type, body, false)
  }

  leave(afterLeave?: () => void): void {
    if (this.#identity && this.#socket?.readyState === WebSocket.OPEN) {
      this.#leaving = true
      this.#afterLeave = afterLeave ?? null
      this.#send('room.leave', {}, false)
      return
    }
    this.close()
    afterLeave?.()
  }

  close(): void {
    if (this.#closed) return
    this.#closed = true
    this.#socket?.close()
    this.#socket = null
  }

  #finishLeave(): void {
    this.close()
    this.#runAfterLeave()
  }

  #runAfterLeave(): void {
    const callback = this.#afterLeave
    this.#afterLeave = null
    callback?.()
  }

  #send(type: string, body: Record<string, unknown>, pending: boolean): void {
    if (this.#socket?.readyState !== WebSocket.OPEN) throw new ProtocolViolation('Signaling socket is not open.')
    const identity = this.#identity
    if (!pending && !identity) throw new ProtocolViolation('Room identity is not available.')
    const message = createClientEnvelope(
      type,
      identity?.roomId ?? this.#options.roomId,
      pending
        ? { role: this.#options.role, peerId: null, playerId: null }
        : { role: identity!.role, peerId: identity!.peerId, playerId: identity!.playerId },
      body,
    )
    this.#socket.send(JSON.stringify(message))
  }

  #adoptIdentity(message: SignalingEnvelope): void {
    if (message.type === 'room.hostPromoted' && this.#identity
      && message.body.peerId === this.#identity.peerId && message.body.playerId === this.#identity.playerId) {
      this.#identity.role = 'host'
      return
    }
    if (message.type !== 'room.created' && message.type !== 'room.joinAccepted' && message.type !== 'room.resumed') return
    if (this.#identity) throw new ProtocolViolation('Room identity already assigned.')
    const role = message.type === 'room.joinAccepted' ? 'guest' : 'host'
    if (role !== this.#options.role) throw new ProtocolViolation('Unexpected room role.')
    this.#identity = {
      roomId: message.body.roomId as string,
      role,
      peerId: message.body.peerId as string,
      playerId: message.body.playerId as string,
    }
  }

  #authorize(message: SignalingEnvelope): void {
    const expectedRoomId = this.#identity?.roomId ?? this.#options.roomId
    if (message.type === 'room.created') {
      if (this.#options.role !== 'host' || this.#options.roomId !== null || message.roomId !== message.body.roomId) {
        throw new ProtocolViolation('Unexpected room creation.')
      }
      return
    }
    if (message.roomId !== expectedRoomId) throw new ProtocolViolation('Message belongs to another room.')
    if (message.type.startsWith('signal.')) {
      if (!this.#identity || message.body.targetPeerId !== this.#identity.peerId) {
        throw new ProtocolViolation('Unauthorized signaling target.')
      }
      const expectedRole = this.#identity.role === 'host' ? 'guest' : 'host'
      if (message.sender.role !== expectedRole) throw new ProtocolViolation('Unauthorized signaling direction.')
    }
  }

  #url(): string {
    const endpoint = this.#options.endpoint ?? '/api/signaling'
    const base = new URL(endpoint, globalThis.location?.href ?? 'https://localhost/')
    if (base.protocol === 'https:') base.protocol = 'wss:'
    else if (base.protocol === 'http:') base.protocol = 'ws:'
    else if (base.protocol !== 'ws:' && base.protocol !== 'wss:') throw new ProtocolViolation('Invalid signaling endpoint.')
    if (this.#options.roomId) base.searchParams.set('roomId', this.#options.roomId)
    return base.toString()
  }

  #fail(error: unknown): void {
    if (this.#closed) return
    this.close()
    this.#options.onFailure(error instanceof ProtocolViolation ? error : new ProtocolViolation('Signaling failed.'))
  }
}
