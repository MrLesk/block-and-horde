import { describe, expect, it } from 'vitest'

import {
  createBevyLightyearDataChannelBridge,
  createWasmBevyGameplay,
  type BevyLightyearDataChannel,
} from '../app/game/bevy-core'

type ListenerMap = Map<string, Set<EventListener>>

class FakeBinaryDataChannel implements BevyLightyearDataChannel {
  readyState: RTCDataChannelState = 'open'
  readonly sent: Uint8Array[] = []
  private readonly listeners: ListenerMap = new Map()

  send(data: Uint8Array): void {
    this.sent.push(Uint8Array.from(data))
  }

  addEventListener(type: 'message', listener: EventListener): void {
    const listeners = this.listeners.get(type) ?? new Set<EventListener>()

    listeners.add(listener)
    this.listeners.set(type, listeners)
  }

  removeEventListener(type: 'message', listener: EventListener): void {
    this.listeners.get(type)?.delete(listener)
  }

  deliver(data: unknown): void {
    for (const listener of this.listeners.get('message') ?? []) {
      listener({ data } as MessageEvent)
    }
  }
}

describe('Bevy Lightyear raw link bridge', () => {
  it('exposes a browser-drivable raw client link with packet buffers', async () => {
    const gameplay = await createWasmBevyGameplay({ lightyear: true })

    try {
      gameplay.createClientRawLink('guest-link', 41001, 40000)

      expect(clone(gameplay.rawLinkSnapshot('guest-link'))).toEqual({
        id: 'guest-link',
        linked: true,
        connected: true,
        client_of_server: false,
        inbound_packet_count: 0,
        outbound_packet_count: 0,
      })

      gameplay.pushInboundRawPacket('guest-link', Uint8Array.from([1, 2, 3]))
      gameplay.queueOutboundRawPacket('guest-link', [4, 5, 6])

      expect(clone(gameplay.rawLinkSnapshot('guest-link'))).toEqual(expect.objectContaining({
        inbound_packet_count: 1,
        outbound_packet_count: 1,
      }))
      expect(gameplay.drainOutboundRawPackets('guest-link').map(packet => Array.from(packet))).toEqual([
        [4, 5, 6],
      ])
      expect(clone(gameplay.rawLinkSnapshot('guest-link'))).toEqual(expect.objectContaining({
        inbound_packet_count: 1,
        outbound_packet_count: 0,
      }))

      gameplay.reset()
      expect(clone(gameplay.rawLinkSnapshot('guest-link'))).toEqual(expect.objectContaining({
        linked: true,
        connected: true,
      }))
    } finally {
      gameplay.dispose()
    }
  })

  it('exposes raw server peer links for host-owned WebRTC peers', async () => {
    const gameplay = await createWasmBevyGameplay({ lightyear: true })

    try {
      gameplay.createServerRawLink('host-server', 40000)
      gameplay.createServerPeerRawLink('host-server', 'guest-peer-link', 41001)

      expect(clone(gameplay.rawLinkSnapshot('host-server'))).toEqual(expect.objectContaining({
        id: 'host-server',
        linked: true,
      }))
      expect(clone(gameplay.rawLinkSnapshot('guest-peer-link'))).toEqual(expect.objectContaining({
        id: 'guest-peer-link',
        linked: true,
        connected: true,
        client_of_server: true,
      }))
    } finally {
      gameplay.dispose()
    }
  })

  it('pumps binary DataChannel messages through a raw client link', async () => {
    const gameplay = await createWasmBevyGameplay({ lightyear: true })
    const channel = new FakeBinaryDataChannel()

    try {
      gameplay.createClientRawLink('guest-link', 41001, 40000)
      const bridge = createBevyLightyearDataChannelBridge({
        gameplay,
        linkId: 'guest-link',
        channel,
      })

      channel.deliver(Uint8Array.from([0, 1, 2]).buffer)
      channel.deliver(Uint8Array.from([9, 3, 4, 8]).subarray(1, 3))
      channel.deliver(new Blob([Uint8Array.from([5, 6])]))
      await waitFor(() => expect(gameplay.rawLinkSnapshot('guest-link').inbound_packet_count).toBe(3))
      await expect(bridge.receiveInbound('not-binary')).resolves.toBe(false)
      expect(gameplay.rawLinkSnapshot('guest-link').inbound_packet_count).toBe(3)

      gameplay.queueOutboundRawPacket('guest-link', [7, 8])

      expect(bridge.flushOutbound()).toBe(1)
      expect(channel.sent.map(packet => Array.from(packet))).toEqual([
        [7, 8],
      ])
      expect(gameplay.rawLinkSnapshot('guest-link').outbound_packet_count).toBe(0)

      gameplay.queueOutboundRawPacket('guest-link', [9, 10])
      channel.readyState = 'closed'

      expect(bridge.flushOutbound()).toBe(0)
      expect(gameplay.rawLinkSnapshot('guest-link').outbound_packet_count).toBe(1)

      bridge.dispose()
      channel.readyState = 'open'
      channel.deliver(Uint8Array.from([11]))
      await new Promise(resolve => setTimeout(resolve, 0))
      expect(gameplay.rawLinkSnapshot('guest-link').inbound_packet_count).toBe(3)
    } finally {
      gameplay.dispose()
    }
  })

  it('pumps binary DataChannel messages through a raw server peer link', async () => {
    const gameplay = await createWasmBevyGameplay({ lightyear: true })
    const channel = new FakeBinaryDataChannel()

    try {
      gameplay.createServerRawLink('host-server', 40000)
      gameplay.createServerPeerRawLink('host-server', 'guest-peer-link', 41001)
      const bridge = createBevyLightyearDataChannelBridge({
        gameplay,
        linkId: 'guest-peer-link',
        channel,
      })

      await expect(bridge.receiveInbound(new DataView(Uint8Array.from([1, 2, 3]).buffer))).resolves.toBe(true)
      expect(gameplay.rawLinkSnapshot('guest-peer-link')).toEqual(expect.objectContaining({
        connected: true,
        client_of_server: true,
        inbound_packet_count: 1,
      }))

      gameplay.queueOutboundRawPacket('guest-peer-link', [4, 5, 6])

      expect(bridge.flushOutbound()).toBe(1)
      expect(channel.sent.map(packet => Array.from(packet))).toEqual([
        [4, 5, 6],
      ])

      bridge.dispose()
    } finally {
      gameplay.dispose()
    }
  })
})

function clone<T>(value: T): T {
  return structuredClone(value)
}

async function waitFor(assertion: () => void): Promise<void> {
  let lastError: unknown

  for (let attempt = 0; attempt < 20; attempt += 1) {
    try {
      assertion()
      return
    } catch (error) {
      lastError = error
      await new Promise(resolve => setTimeout(resolve, 0))
    }
  }

  throw lastError
}
