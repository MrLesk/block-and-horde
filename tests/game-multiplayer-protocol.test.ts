import { describe, expect, it } from 'vitest'

import {
  MULTIPLAYER_CONTROL_CHANNEL_LABEL,
  MULTIPLAYER_STATE_CHANNEL_LABEL,
  type MultiplayerMessage,
  channelForMessageType,
  createMultiplayerMessage,
  decodeMultiplayerMessage,
  encodeMultiplayerMessage,
} from '../app/game/multiplayer/protocol'

const roomId = 'room_1234567890abcdef'
const hostPeerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const guestPeerId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const matchId = '44444444-4444-4444-8444-444444444444'

const hostSender = {
  role: 'host',
  peerId: hostPeerId,
  playerId: null,
} as const

const guestSender = {
  role: 'guest',
  peerId: guestPeerId,
  playerId: 'online-1',
} as const

const validMessages = [
  createMultiplayerMessage('lobby.state', roomId, hostSender, {
    players: [
      { playerId: 'online-1', role: 'guest', connected: true },
      { playerId: 'online-2', role: 'guest', connected: true },
    ],
  }, '10000000-0000-4000-8000-000000000001'),
  createMultiplayerMessage('guest.lobby-control', roomId, guestSender, {
    playerId: 'online-1',
    controlKind: 'wasd',
    deviceLabel: 'WASD + L Shift',
  }, '10000000-0000-4000-8000-000000000012'),
  createMultiplayerMessage('match.start', roomId, hostSender, {
    matchId,
    startTick: 0,
    simulationTickRate: 60,
    snapshotRate: 20,
    activePlayerIds: ['online-1', 'online-2'],
  }, '10000000-0000-4000-8000-000000000002'),
  createMultiplayerMessage('guest.input', roomId, guestSender, {
    matchId,
    inputSeq: 1,
    clientTick: 12,
    playerId: 'online-1',
    move: { x: 0, y: -1 },
    aim: { x: 0.85, y: -0.53 },
    fire: true,
    switchWeapon: 'next',
  }, '10000000-0000-4000-8000-000000000003'),
  createMultiplayerMessage('host.snapshot', roomId, hostSender, {
    matchId,
    snapshotSeq: 1,
    hostTick: 3,
    lastAppliedInputSeq: { 'online-1': 1 },
    phase: 'playing',
    wave: 1,
    score: 0,
    survivalTimeMs: 50,
    weaponDefinitions: {
      pistol: {
        cooldownTicks: 18,
        aimCueDistance: 2.2,
        spreadAngles: [0],
        fuseTicks: null,
        blastRadius: null,
      },
      shotgun: {
        cooldownTicks: 42,
        aimCueDistance: 1.45,
        spreadAngles: [-Math.PI / 12, -Math.PI / 24, 0, Math.PI / 24, Math.PI / 12],
        fuseTicks: null,
        blastRadius: null,
      },
      grenade: {
        cooldownTicks: 60,
        aimCueDistance: 3.2,
        spreadAngles: [0],
        fuseTicks: 90,
        blastRadius: 3,
      },
    },
    entities: {
      players: [],
      enemies: [
        {
          id: 'runner-1',
          kind: 'runner',
          status: 'active',
          movementSpeed: 2.35,
        },
      ],
      projectiles: [],
      pickups: [],
      arenaObjects: [],
    },
  }, '10000000-0000-4000-8000-000000000004'),
  createMultiplayerMessage('host.event', roomId, hostSender, {
    matchId,
    eventSeq: 1,
    hostTick: 42,
    kind: 'weapon-fired',
    data: {
      playerId: 'player1',
    },
  }, '10000000-0000-4000-8000-000000000005'),
  createMultiplayerMessage('match.pause-request', roomId, guestSender, {
    matchId,
    paused: true,
  }, '10000000-0000-4000-8000-000000000006'),
  createMultiplayerMessage('match.pause-state', roomId, hostSender, {
    matchId,
    paused: true,
    hostTick: 120,
    reason: 'guest-request',
  }, '10000000-0000-4000-8000-000000000007'),
  createMultiplayerMessage('session.leave', roomId, guestSender, {
    matchId: null,
    reason: 'left',
  }, '10000000-0000-4000-8000-000000000008'),
  createMultiplayerMessage('session.ping', roomId, hostSender, {
    matchId,
    pingSeq: 1,
    hostTick: 180,
  }, '10000000-0000-4000-8000-000000000009'),
  createMultiplayerMessage('session.pong', roomId, guestSender, {
    matchId,
    pingSeq: 1,
  }, '10000000-0000-4000-8000-000000000010'),
  createMultiplayerMessage('match.end', roomId, hostSender, {
    matchId,
    hostTick: 3600,
    result: {
      score: 1200,
      waveReached: 4,
      survivalTimeMs: 60000,
      enemiesDefeated: 85,
    },
  }, '10000000-0000-4000-8000-000000000011'),
] satisfies readonly MultiplayerMessage[]

describe('multiplayer DataChannel protocol', () => {
  it('encodes and decodes every canonical DataChannel message on its canonical channel', () => {
    for (const message of validMessages) {
      const decoded = decodeMultiplayerMessage(
        encodeMultiplayerMessage(message),
        channelForMessageType(message.type),
      )

      expect(decoded).toEqual({
        ok: true,
        message,
      })
    }
  })

  it('rejects unknown envelope fields, unknown body fields, unknown types, and unsupported versions', () => {
    const guestInput = validMessages.find(message => message.type === 'guest.input')

    if (!guestInput) {
      throw new Error('Missing guest input fixture.')
    }

    expect(decodeMultiplayerMessage(JSON.stringify({
      ...guestInput,
      receivedAt: 1,
    }))).toEqual({ ok: false, reason: 'invalid-message' })

    expect(decodeMultiplayerMessage(JSON.stringify({
      ...guestInput,
      body: {
        ...guestInput.body,
        position: { x: 1, y: 2 },
      },
    }))).toEqual({ ok: false, reason: 'invalid-message' })

    expect(decodeMultiplayerMessage(JSON.stringify({
      ...guestInput,
      type: 'guest.position',
    }))).toEqual({ ok: false, reason: 'unknown-message-type' })

    expect(decodeMultiplayerMessage(JSON.stringify({
      ...guestInput,
      protocolVersion: 2,
    }))).toEqual({ ok: false, reason: 'unsupported-version' })
  })

  it('rejects messages delivered on the wrong DataChannel label', () => {
    const lobbyState = validMessages.find(message => message.type === 'lobby.state')
    const lobbyControl = validMessages.find(message => message.type === 'guest.lobby-control')
    const input = validMessages.find(message => message.type === 'guest.input')

    if (!lobbyState || !lobbyControl || !input) {
      throw new Error('Missing channel fixtures.')
    }

    expect(decodeMultiplayerMessage(encodeMultiplayerMessage(lobbyState), MULTIPLAYER_STATE_CHANNEL_LABEL)).toEqual({
      ok: false,
      reason: 'wrong-channel',
    })
    expect(decodeMultiplayerMessage(encodeMultiplayerMessage(input), MULTIPLAYER_CONTROL_CHANNEL_LABEL)).toEqual({
      ok: false,
      reason: 'wrong-channel',
    })
    expect(decodeMultiplayerMessage(encodeMultiplayerMessage(lobbyControl), MULTIPLAYER_STATE_CHANNEL_LABEL)).toEqual({
      ok: false,
      reason: 'wrong-channel',
    })
  })

  it('rejects sender player id mismatches and invalid active player id lists', () => {
    const guestInput = validMessages.find(message => message.type === 'guest.input')
    const lobbyControl = validMessages.find(message => message.type === 'guest.lobby-control')
    const matchStart = validMessages.find(message => message.type === 'match.start')

    if (!guestInput || !lobbyControl || !matchStart) {
      throw new Error('Missing protocol validation fixture.')
    }

    expect(decodeMultiplayerMessage(JSON.stringify({
      ...guestInput,
      sender: {
        ...guestInput.sender,
        playerId: 'online-2',
      },
    }))).toEqual({ ok: false, reason: 'invalid-message' })

    expect(decodeMultiplayerMessage(JSON.stringify({
      ...guestInput,
      body: {
        ...guestInput.body,
        playerId: 'online-2',
      },
    }))).toEqual({ ok: false, reason: 'invalid-message' })

    expect(decodeMultiplayerMessage(JSON.stringify({
      ...lobbyControl,
      body: {
        ...lobbyControl.body,
        controlKind: 'unknown',
      },
    }))).toEqual({ ok: false, reason: 'invalid-message' })

    expect(decodeMultiplayerMessage(JSON.stringify({
      ...lobbyControl,
      body: {
        ...lobbyControl.body,
        deviceLabel: '',
      },
    }))).toEqual({ ok: false, reason: 'invalid-message' })

    expect(decodeMultiplayerMessage(JSON.stringify({
      ...matchStart,
      body: {
        ...matchStart.body,
        activePlayerIds: [],
      },
    }))).toEqual({ ok: false, reason: 'invalid-message' })

    expect(decodeMultiplayerMessage(JSON.stringify({
      ...matchStart,
      body: {
        ...matchStart.body,
        activePlayerIds: ['online-1', 'online-2', 'online-2'],
      },
    }))).toEqual({ ok: false, reason: 'invalid-message' })
  })

  it('accepts only canonical gameplay event kinds', () => {
    const revived = createMultiplayerMessage('host.event', roomId, hostSender, {
      matchId,
      eventSeq: 2,
      hostTick: 180,
      kind: 'player-revived',
      data: {
        playerId: 'online-2',
        reviverPlayerId: 'online-1',
      },
    }, '10000000-0000-4000-8000-000000000013')

    expect(decodeMultiplayerMessage(encodeMultiplayerMessage(revived), MULTIPLAYER_CONTROL_CHANNEL_LABEL)).toEqual({
      ok: true,
      message: revived,
    })
    expect(decodeMultiplayerMessage(JSON.stringify({
      ...revived,
      body: {
        ...revived.body,
        kind: 'revive-completed',
      },
    }))).toEqual({ ok: false, reason: 'invalid-message' })
  })
})
