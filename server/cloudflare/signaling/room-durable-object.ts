import { DurableObject } from 'cloudflare:workers'
import {
  type PeerAttachment,
  type RoomMetadata,
  type RoomSocketRecord,
  RoomSignalingCoordinator,
} from './room'
import {
  type TurnCredentialEnv,
  generateCloudflareTurnIceServerConfiguration,
} from './turn'

const storageKey = 'room'

export type RoomSignalingEnv = TurnCredentialEnv

export class RoomSignalingDurableObject extends DurableObject<RoomSignalingEnv> {
  private metadataLoaded = false
  private metadata: RoomMetadata | null = null

  async fetch(request: Request): Promise<Response> {
    if (request.method !== 'GET') {
      return new Response('Method Not Allowed', { status: 405 })
    }
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected Upgrade: websocket', { status: 426 })
    }

    const url = new URL(request.url)
    const roomId = url.searchParams.get('roomId')
    const intent = url.searchParams.get('intent')
    if (!roomId || (intent !== 'create' && intent !== 'join')) {
      return new Response('Invalid signaling request', { status: 400 })
    }

    const pair = new WebSocketPair()
    const [client, server] = Object.values(pair) as [WebSocket, WebSocket]
    const attachment: PeerAttachment = {
      roomId,
      peerId: crypto.randomUUID(),
      accepted: false,
      intent,
      role: null,
      seat: null,
      browserSessionId: null,
    }

    // Hibernation is intentional: attachments restore peer identity after idle eviction.
    server.serializeAttachment(attachment)
    this.ctx.acceptWebSocket(server)

    return new Response(null, {
      status: 101,
      webSocket: client,
    })
  }

  async webSocketMessage(socket: WebSocket, message: string | ArrayBuffer): Promise<void> {
    await this.withCoordinator(socket, coordinator => coordinator.handleMessage(socket, message))
  }

  async webSocketClose(socket: WebSocket): Promise<void> {
    await this.withCoordinator(socket, coordinator => coordinator.handleSocketClose(socket))
  }

  async webSocketError(socket: WebSocket): Promise<void> {
    await this.withCoordinator(socket, coordinator => coordinator.handleSocketClose(socket))
  }

  private async withCoordinator(
    socket: WebSocket,
    action: (coordinator: RoomSignalingCoordinator) => Promise<{ metadata: RoomMetadata | null }> | { metadata: RoomMetadata | null },
  ): Promise<void> {
    await this.loadMetadata()
    const attachment = readAttachment(socket)
    if (!attachment) {
      socket.close(1008, 'missing-attachment')
      return
    }
    const records = this.socketRecords()
    if (!records.some(record => record.socket === socket)) {
      records.push({
        socket,
        attachment,
        persistAttachment: updated => socket.serializeAttachment(updated),
      })
    }

    const coordinator = new RoomSignalingCoordinator(
      attachment.roomId,
      this.metadata,
      records,
      () => generateCloudflareTurnIceServerConfiguration(this.env),
    )
    const result = await action(coordinator)
    this.metadata = result.metadata
    await this.saveMetadata()
  }

  private async loadMetadata(): Promise<void> {
    if (this.metadataLoaded) {
      return
    }
    this.metadata = await this.ctx.storage.get<RoomMetadata>(storageKey) ?? null
    this.metadataLoaded = true
  }

  private async saveMetadata(): Promise<void> {
    if (this.metadata) {
      await this.ctx.storage.put(storageKey, this.metadata)
      return
    }
    await this.ctx.storage.delete(storageKey)
  }

  private socketRecords(): RoomSocketRecord[] {
    return this.ctx.getWebSockets().flatMap((socket) => {
      const attachment = readAttachment(socket)
      if (!attachment) {
        return []
      }
      return [{
        socket,
        attachment,
        persistAttachment: updated => socket.serializeAttachment(updated),
      }]
    })
  }
}

function readAttachment(socket: WebSocket): PeerAttachment | null {
  const value = socket.deserializeAttachment()
  if (!value || typeof value !== 'object') {
    return null
  }
  return value as PeerAttachment
}
