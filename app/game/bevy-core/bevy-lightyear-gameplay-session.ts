import {
  createBevyLightyearDataChannelBridge,
  type BevyLightyearDataChannel,
  type BevyLightyearDataChannelBridge,
  type BevyLightyearFlushMetrics,
} from './bevy-lightyear-transport'
import type {
  BevyGameplayInput,
  BevyGameplaySnapshot,
  BevyRawLinkSnapshot,
  WasmBevyGameplay,
} from './wasm-bevy-gameplay'

export interface BevyLightyearHostPeerSessionOptions {
  gameplay: WasmBevyGameplay
  channel: BevyLightyearDataChannel
  serverLinkId: string
  peerLinkId: string
  serverPort: number
  peerPort: number
}

export interface BevyLightyearGuestSessionOptions {
  gameplay: WasmBevyGameplay
  channel: BevyLightyearDataChannel
  linkId: string
  localPort: number
  remotePort: number
}

export interface BevyLightyearHostPeerSession {
  readonly peerLinkId: string
  stepTicks(tickCount: number): BevyGameplaySnapshot
  flushOutbound(): number
  flushOutboundWithMetrics(): BevyLightyearFlushMetrics
  rawLinkSnapshot(): BevyRawLinkSnapshot
  dispose(): void
}

export interface BevyLightyearGuestSession {
  readonly linkId: string
  queueInput(input: BevyGameplayInput): void
  stepTicks(tickCount: number): BevyGameplaySnapshot
  flushOutbound(): number
  flushOutboundWithMetrics(): BevyLightyearFlushMetrics
  drainSnapshots(): BevyGameplaySnapshot[]
  rawLinkSnapshot(): BevyRawLinkSnapshot
  dispose(): void
}

export function createBevyLightyearHostPeerSession(
  options: BevyLightyearHostPeerSessionOptions,
): BevyLightyearHostPeerSession {
  return new HostPeerGameplaySession(options)
}

export function createBevyLightyearGuestSession(
  options: BevyLightyearGuestSessionOptions,
): BevyLightyearGuestSession {
  return new GuestGameplaySession(options)
}

class HostPeerGameplaySession implements BevyLightyearHostPeerSession {
  readonly peerLinkId: string
  private readonly bridge: BevyLightyearDataChannelBridge

  constructor(private readonly options: BevyLightyearHostPeerSessionOptions) {
    this.peerLinkId = options.peerLinkId
    this.options.gameplay.createServerRawLink(options.serverLinkId, options.serverPort)
    this.options.gameplay.createServerPeerRawLink(
      options.serverLinkId,
      options.peerLinkId,
      options.peerPort,
    )
    this.bridge = createBevyLightyearDataChannelBridge({
      gameplay: options.gameplay,
      linkId: options.peerLinkId,
      channel: options.channel,
    })
  }

  stepTicks(tickCount: number): BevyGameplaySnapshot {
    return this.options.gameplay.stepTicks(tickCount)
  }

  flushOutbound(): number {
    return this.flushOutboundWithMetrics().packetCount
  }

  flushOutboundWithMetrics(): BevyLightyearFlushMetrics {
    return this.bridge.flushOutboundWithMetrics()
  }

  rawLinkSnapshot(): BevyRawLinkSnapshot {
    return this.options.gameplay.rawLinkSnapshot(this.peerLinkId)
  }

  dispose(): void {
    this.bridge.dispose()
  }
}

class GuestGameplaySession implements BevyLightyearGuestSession {
  readonly linkId: string
  private readonly bridge: BevyLightyearDataChannelBridge

  constructor(private readonly options: BevyLightyearGuestSessionOptions) {
    this.linkId = options.linkId
    this.options.gameplay.createClientRawLink(options.linkId, options.localPort, options.remotePort)
    this.bridge = createBevyLightyearDataChannelBridge({
      gameplay: options.gameplay,
      linkId: options.linkId,
      channel: options.channel,
    })
  }

  queueInput(input: BevyGameplayInput): void {
    this.options.gameplay.queueNetworkPlayerInput(this.linkId, input)
  }

  stepTicks(tickCount: number): BevyGameplaySnapshot {
    return this.options.gameplay.stepTicks(tickCount)
  }

  flushOutbound(): number {
    return this.flushOutboundWithMetrics().packetCount
  }

  flushOutboundWithMetrics(): BevyLightyearFlushMetrics {
    return this.bridge.flushOutboundWithMetrics()
  }

  drainSnapshots(): BevyGameplaySnapshot[] {
    return this.options.gameplay.drainNetworkSnapshots(this.linkId)
  }

  rawLinkSnapshot(): BevyRawLinkSnapshot {
    return this.options.gameplay.rawLinkSnapshot(this.linkId)
  }

  dispose(): void {
    this.bridge.dispose()
  }
}
