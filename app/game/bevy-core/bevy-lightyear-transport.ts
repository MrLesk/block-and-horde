import type { WasmBevyGameplay } from './wasm-bevy-gameplay'

export type BevyLightyearInboundPacket = ArrayBuffer | ArrayBufferView | Blob

export interface BevyLightyearDataChannel {
  readonly readyState: RTCDataChannelState
  send(data: Uint8Array): void
  addEventListener(type: 'message', listener: EventListener): void
  removeEventListener(type: 'message', listener: EventListener): void
}

export interface BevyLightyearDataChannelBridge {
  receiveInbound(data: unknown): Promise<boolean>
  flushOutbound(): number
  flushOutboundWithMetrics(): BevyLightyearFlushMetrics
  dispose(): void
}

export interface BevyLightyearFlushMetrics {
  packetCount: number
  byteCount: number
}

export function createBevyLightyearDataChannelBridge(options: {
  gameplay: WasmBevyGameplay
  linkId: string
  channel: BevyLightyearDataChannel
}): BevyLightyearDataChannelBridge {
  return new DataChannelRawLinkBridge(options.gameplay, options.linkId, options.channel)
}

class DataChannelRawLinkBridge implements BevyLightyearDataChannelBridge {
  private disposed = false

  private readonly handleMessage: EventListener = (event) => {
    void this.receiveInbound((event as MessageEvent).data)
  }

  constructor(
    private readonly gameplay: WasmBevyGameplay,
    private readonly linkId: string,
    private readonly channel: BevyLightyearDataChannel,
  ) {
    this.channel.addEventListener('message', this.handleMessage)
  }

  async receiveInbound(data: unknown): Promise<boolean> {
    if (this.disposed) {
      return false
    }

    const packet = rawPacketFromDataChannelMessage(data)

    if (packet) {
      this.gameplay.pushInboundRawPacket(this.linkId, packet)
      return true
    }

    if (data instanceof Blob) {
      return this.receiveInboundBlob(data)
    }

    return false
  }

  private async receiveInboundBlob(data: Blob): Promise<boolean> {
    if (this.disposed) {
      return false
    }

    const packet = new Uint8Array(await data.arrayBuffer())

    if (this.disposed) {
      return false
    }

    this.gameplay.pushInboundRawPacket(this.linkId, packet)
    return true
  }

  flushOutbound(): number {
    return this.flushOutboundWithMetrics().packetCount
  }

  flushOutboundWithMetrics(): BevyLightyearFlushMetrics {
    if (this.disposed || this.channel.readyState !== 'open') {
      return {
        packetCount: 0,
        byteCount: 0,
      }
    }

    const packets = this.gameplay.drainOutboundRawPackets(this.linkId)
    let byteCount = 0

    for (const packet of packets) {
      byteCount += packet.byteLength
      this.channel.send(packet)
    }

    return {
      packetCount: packets.length,
      byteCount,
    }
  }

  dispose(): void {
    if (this.disposed) {
      return
    }

    this.disposed = true
    this.channel.removeEventListener('message', this.handleMessage)
  }
}

function rawPacketFromDataChannelMessage(data: unknown): Uint8Array | null {
  if (data instanceof ArrayBuffer) {
    return new Uint8Array(data)
  }

  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
  }

  return null
}
