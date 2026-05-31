import { describe, expect, it } from 'vitest'

import {
  createBevyLightyearDataChannelBridge,
  createBevyLightyearGuestSession,
  createBevyLightyearHostPeerSession,
  createWasmBevyGameplay,
  type BevyLightyearDataChannel,
  type BevyLightyearGuestSession,
  type BevyLightyearHostPeerSession,
} from '../app/game/bevy-core'

type ListenerMap = Map<string, Set<EventListener>>

class FakeBinaryDataChannel implements BevyLightyearDataChannel {
  readyState: RTCDataChannelState = 'open'
  readonly sent: Uint8Array[] = []
  private peer: FakeBinaryDataChannel | null = null
  private readonly listeners: ListenerMap = new Map()

  connect(peer: FakeBinaryDataChannel): void {
    this.peer = peer
  }

  send(data: Uint8Array): void {
    this.sent.push(Uint8Array.from(data))
    this.peer?.deliver(data)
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

class FakeLightyearWorker {
  onmessage: ((event: MessageEvent) => void) | null = null

  postMessage(_message: unknown): void {}

  terminate(): void {}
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
      gameplay.queueOutboundRawPacket('guest-link', [9, 10, 11])

      expect(bridge.flushOutboundWithMetrics()).toEqual({
        packetCount: 2,
        byteCount: 5,
      })
      expect(channel.sent.map(packet => Array.from(packet))).toEqual([
        [7, 8],
        [9, 10, 11],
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

  it('drives typed Bevy gameplay input and host snapshots through browser Lightyear sessions', async () => {
    const hostGameplay = await createWasmBevyGameplay({ lightyear: true })
    const guestGameplay = await createWasmBevyGameplay({ lightyear: true })
    const hostChannel = new FakeBinaryDataChannel()
    const guestChannel = new FakeBinaryDataChannel()
    let hostSession: BevyLightyearHostPeerSession | null = null
    let guestSession: BevyLightyearGuestSession | null = null
    const restoreWorker = installFakeWorker()

    hostChannel.connect(guestChannel)
    guestChannel.connect(hostChannel)

    try {
      hostGameplay.registerPlayer('online-1', 'guest', [0, 0], {
        currentWeapon: 'shotgun',
      })

      hostSession = createBevyLightyearHostPeerSession({
        gameplay: hostGameplay,
        channel: hostChannel,
        serverLinkId: 'host-server',
        peerLinkId: 'guest-peer-link',
        serverPort: 40000,
        peerPort: 41001,
      })
      guestSession = createBevyLightyearGuestSession({
        gameplay: guestGameplay,
        channel: guestChannel,
        linkId: 'guest-link',
        localPort: 41001,
        remotePort: 40000,
      })

      guestSession.queueInput({
        playerId: 'online-1',
        inputSeq: 1,
        movement: [1, 0],
        aim: [1, 0],
        firing: true,
        switchWeapon: 'previous',
      })
      guestSession.stepTicks(1)

      expect(guestSession.flushOutbound()).toBeGreaterThan(0)
      await waitFor(() => expect(hostSession.rawLinkSnapshot().inbound_packet_count).toBeGreaterThan(0))

      const hostSnapshot = hostSession.stepTicks(1)
      const hostPlayer = hostSnapshot.players[0]

      expect(hostPlayer).toEqual(expect.objectContaining({
        id: 'online-1',
        last_input_seq: 1,
        current_weapon: 'pistol',
        firing: true,
      }))
      expect(hostPlayer!.position[0]).toBeGreaterThan(0.08)

      expect(hostSession.flushOutbound()).toBeGreaterThan(0)
      await waitFor(() => expect(guestSession.rawLinkSnapshot().inbound_packet_count).toBeGreaterThan(0))
      guestSession.stepTicks(1)

      const receivedSnapshots = guestSession.drainSnapshots()
      const receivedSnapshot = receivedSnapshots.at(-1)
      const receivedPlayer = receivedSnapshot?.players[0]

      expect(receivedSnapshot).toEqual(expect.objectContaining({
        tick: hostSnapshot.tick,
      }))
      expect(receivedPlayer).toEqual(expect.objectContaining({
        id: 'online-1',
        last_input_seq: 1,
        firing: true,
      }))
      expect(receivedPlayer!.position[0]).toBeGreaterThan(0.08)
    } finally {
      hostSession?.dispose()
      guestSession?.dispose()
      await new Promise(resolve => setTimeout(resolve, 0))
      restoreWorker()
      hostGameplay.dispose()
      guestGameplay.dispose()
    }
  })

  it('carries grenade projectile snapshots and explosion events through Lightyear sessions', async () => {
    const hostGameplay = await createWasmBevyGameplay({ lightyear: true })
    const guestGameplay = await createWasmBevyGameplay({ lightyear: true })
    const hostChannel = new FakeBinaryDataChannel()
    const guestChannel = new FakeBinaryDataChannel()
    let hostSession: BevyLightyearHostPeerSession | null = null
    let guestSession: BevyLightyearGuestSession | null = null
    const restoreWorker = installFakeWorker()

    hostChannel.connect(guestChannel)
    guestChannel.connect(hostChannel)

    try {
      hostGameplay.registerPlayer('online-1', 'guest', [0, 0], {
        currentWeapon: 'grenade',
      })
      hostGameplay.registerPlayer('target', 'host-local', [13, 0], {
        health: 80,
        maxHealth: 100,
      })

      hostSession = createBevyLightyearHostPeerSession({
        gameplay: hostGameplay,
        channel: hostChannel,
        serverLinkId: 'host-server',
        peerLinkId: 'guest-peer-link',
        serverPort: 40000,
        peerPort: 41001,
      })
      guestSession = createBevyLightyearGuestSession({
        gameplay: guestGameplay,
        channel: guestChannel,
        linkId: 'guest-link',
        localPort: 41001,
        remotePort: 40000,
      })

      guestSession.queueInput({
        playerId: 'online-1',
        inputSeq: 1,
        movement: [0, 0],
        aim: [1, 0],
        firing: true,
        switchWeapon: 'none',
      })
      guestSession.stepTicks(1)
      expect(guestSession.flushOutbound()).toBeGreaterThan(0)
      await waitFor(() => expect(hostSession.rawLinkSnapshot().inbound_packet_count).toBeGreaterThan(0))

      const armedSnapshot = hostSession.stepTicks(1)
      expect(armedSnapshot.projectiles).toEqual([
        expect.objectContaining({
          kind: 'grenade',
          age_ticks: 1,
        }),
      ])
      expect(armedSnapshot.events).toEqual([])

      const explodedSnapshot = hostSession.stepTicks(89)
      expect(explodedSnapshot.players.find(player => player.id === 'target')).toEqual(expect.objectContaining({
        status: 'down',
        health: 0,
        knockback_velocity: [120, 0],
      }))
      expect(explodedSnapshot.events).toEqual(expect.arrayContaining([
        expect.objectContaining({
          kind: 'player-downed',
          player_id: 'target',
        }),
        expect.objectContaining({
          kind: 'explosion',
          entity_id: armedSnapshot.projectiles[0]!.id,
          affected_entity_ids: ['target'],
        }),
      ]))

      expect(hostSession.flushOutbound()).toBeGreaterThan(0)
      await waitFor(() => expect(guestSession.rawLinkSnapshot().inbound_packet_count).toBeGreaterThan(0))
      guestSession.stepTicks(1)

      const receivedSnapshot = guestSession.drainSnapshots().at(-1)
      expect(receivedSnapshot?.players.find(player => player.id === 'target')).toEqual(expect.objectContaining({
        status: 'down',
        health: 0,
        knockback_velocity: [120, 0],
      }))
      expect(receivedSnapshot?.events).toEqual(expect.arrayContaining([
        expect.objectContaining({
          kind: 'player-downed',
          player_id: 'target',
        }),
        expect.objectContaining({
          kind: 'explosion',
          entity_id: armedSnapshot.projectiles[0]!.id,
          affected_entity_ids: ['target'],
        }),
      ]))
    } finally {
      hostSession?.dispose()
      guestSession?.dispose()
      await new Promise(resolve => setTimeout(resolve, 0))
      restoreWorker()
      hostGameplay.dispose()
      guestGameplay.dispose()
    }
  })

  it('carries revive state and failed match results through Lightyear snapshots', async () => {
    const hostGameplay = await createWasmBevyGameplay({ lightyear: true })
    const guestGameplay = await createWasmBevyGameplay({ lightyear: true })
    const hostChannel = new FakeBinaryDataChannel()
    const guestChannel = new FakeBinaryDataChannel()
    let hostSession: BevyLightyearHostPeerSession | null = null
    let guestSession: BevyLightyearGuestSession | null = null
    const restoreWorker = installFakeWorker()

    hostChannel.connect(guestChannel)
    guestChannel.connect(hostChannel)

    try {
      hostGameplay.registerPlayer('online-1', 'guest', [0, 0], {
        health: 0,
        maxHealth: 100,
      })
      hostGameplay.registerPlayer('teammate', 'host-local', [1, 0])

      hostSession = createBevyLightyearHostPeerSession({
        gameplay: hostGameplay,
        channel: hostChannel,
        serverLinkId: 'host-server',
        peerLinkId: 'guest-peer-link',
        serverPort: 40000,
        peerPort: 41001,
      })
      guestSession = createBevyLightyearGuestSession({
        gameplay: guestGameplay,
        channel: guestChannel,
        linkId: 'guest-link',
        localPort: 41001,
        remotePort: 40000,
      })

      const progressSnapshot = hostSession.stepTicks(1)
      expect(progressSnapshot.players.find(player => player.id === 'online-1')?.revive)
        .toEqual(expect.objectContaining({
          reviver_player_id: 'teammate',
          progress_ticks: 1,
        }))
      expect(hostSession.flushOutbound()).toBeGreaterThan(0)
      await waitFor(() => expect(guestSession.rawLinkSnapshot().inbound_packet_count).toBeGreaterThan(0))
      guestSession.stepTicks(1)
      expect(guestSession.drainSnapshots().at(-1)?.players.find(player => player.id === 'online-1')?.revive)
        .toEqual(expect.objectContaining({
          reviver_player_id: 'teammate',
          progress_ticks: 1,
        }))

      const revivedSnapshot = hostSession.stepTicks(179)
      expect(revivedSnapshot.events).toEqual(expect.arrayContaining([
        expect.objectContaining({
          kind: 'player-revived',
          player_id: 'online-1',
          reviver_player_id: 'teammate',
        }),
      ]))
      expect(hostSession.flushOutbound()).toBeGreaterThan(0)
      await waitFor(() => expect(guestSession.rawLinkSnapshot().inbound_packet_count).toBeGreaterThan(1))
      guestSession.stepTicks(1)
      expect(guestSession.drainSnapshots().at(-1)?.events).toEqual(expect.arrayContaining([
        expect.objectContaining({
          kind: 'player-revived',
          player_id: 'online-1',
          reviver_player_id: 'teammate',
        }),
      ]))
    } finally {
      hostSession?.dispose()
      guestSession?.dispose()
      await new Promise(resolve => setTimeout(resolve, 0))
      restoreWorker()
      hostGameplay.dispose()
      guestGameplay.dispose()
    }

    const failureHostGameplay = await createWasmBevyGameplay({ lightyear: true })
    const failureGuestGameplay = await createWasmBevyGameplay({ lightyear: true })
    const failureHostChannel = new FakeBinaryDataChannel()
    const failureGuestChannel = new FakeBinaryDataChannel()
    let failureHostSession: BevyLightyearHostPeerSession | null = null
    let failureGuestSession: BevyLightyearGuestSession | null = null
    const restoreFailureWorker = installFakeWorker()

    failureHostChannel.connect(failureGuestChannel)
    failureGuestChannel.connect(failureHostChannel)

    try {
      failureHostGameplay.registerPlayer('online-1', 'guest', [0, 0], {
        health: 0,
        maxHealth: 100,
      })
      failureHostSession = createBevyLightyearHostPeerSession({
        gameplay: failureHostGameplay,
        channel: failureHostChannel,
        serverLinkId: 'failure-host-server',
        peerLinkId: 'failure-guest-peer-link',
        serverPort: 40000,
        peerPort: 41001,
      })
      failureGuestSession = createBevyLightyearGuestSession({
        gameplay: failureGuestGameplay,
        channel: failureGuestChannel,
        linkId: 'failure-guest-link',
        localPort: 41001,
        remotePort: 40000,
      })

      expect(failureHostSession.stepTicks(1).match_state).toEqual(expect.objectContaining({
        lifecycle: 'ended',
        result: expect.objectContaining({
          survival_ticks: 1,
        }),
      }))
      expect(failureHostSession.flushOutbound()).toBeGreaterThan(0)
      await waitFor(() => expect(failureGuestSession.rawLinkSnapshot().inbound_packet_count).toBeGreaterThan(0))
      failureGuestSession.stepTicks(1)
      expect(failureGuestSession.drainSnapshots().at(-1)?.match_state).toEqual(expect.objectContaining({
        lifecycle: 'ended',
        result: expect.objectContaining({
          survival_ticks: 1,
        }),
      }))
    } finally {
      failureHostSession?.dispose()
      failureGuestSession?.dispose()
      await new Promise(resolve => setTimeout(resolve, 0))
      restoreFailureWorker()
      failureHostGameplay.dispose()
      failureGuestGameplay.dispose()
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

function installFakeWorker(): () => void {
  const previousWorker = globalThis.Worker

  globalThis.Worker = FakeLightyearWorker as unknown as typeof Worker

  return () => {
    if (previousWorker) {
      globalThis.Worker = previousWorker
      return
    }

    Reflect.deleteProperty(globalThis, 'Worker')
  }
}
