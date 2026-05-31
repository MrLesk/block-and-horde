import { describe, expect, it } from 'vitest'

import { createWasmBevyGameplay } from '../app/game/bevy-core'

describe('Bevy Lightyear raw link bridge', () => {
  it('exposes a browser-drivable raw client link with packet buffers', async () => {
    const gameplay = await createWasmBevyGameplay()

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
    const gameplay = await createWasmBevyGameplay()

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
})

function clone<T>(value: T): T {
  return structuredClone(value)
}
