import type {
  MultiplayerRoomActor,
  MultiplayerRoomLocalControlKind,
  MultiplayerRoomPlayerSnapshot,
  MultiplayerRoomSnapshot,
} from '../../game/multiplayer/room'
import { simulationPlayerIds } from '../../game/simulation'

const denseRoomId = 'room_dense_lobby'
const localControlKinds: readonly MultiplayerRoomLocalControlKind[] = [
  'wasd',
  'arrows',
  'mouse',
  'joystick',
]
const onlineNames = [
  'Bricktop',
  'Steeljaw',
  'Aurora',
  'Pixelpunk',
  'Nova',
  'Maddoc',
  'Frost',
  'Hawk',
  'Vex',
  'Aurst',
  'Glitch',
  'Diesel',
  'Maverick',
  'Zephyr',
  'Ivex',
  'SlipTiger',
  'Aurokia',
  'Raven',
  'Volt',
  'Vector',
  'Kilo',
  'Jinx',
  'Torch',
  'Ember',
] as const

export function isDenseLobbyFixtureQuery(query: { fixture?: unknown }): boolean {
  return import.meta.dev && query.fixture === 'dense-lobby'
}

export function createDenseLobbySnapshot(actor: MultiplayerRoomActor): MultiplayerRoomSnapshot {
  return {
    actor,
    status: 'connected',
    roomId: denseRoomId,
    roomCode: 'HORDE-128',
    inviteUrl: `/invite/${denseRoomId}?fixture=dense-lobby`,
    message: actor === 'host'
      ? 'Room open. Start when you want.'
      : 'You are in. The host starts the game.',
    players: [
      ...createDenseLocalPlayers(),
      ...createDenseOnlinePlayers(128),
    ],
    canStart: actor === 'host',
  }
}

function createDenseLocalPlayers(): MultiplayerRoomPlayerSnapshot[] {
  return simulationPlayerIds.map((playerId, index) => {
    const controlKind = localControlKinds[index % localControlKinds.length] ?? 'joystick'

    return {
      playerId,
      title: `P${index + 1}`,
      badge: 'Local',
      detail: localControlDetail(controlKind, index),
      connected: true,
      controlKind,
    }
  })
}

function createDenseOnlinePlayers(count: number): MultiplayerRoomPlayerSnapshot[] {
  return Array.from({ length: count }, (_, index) => {
    const connected = index < count - 4

    return {
      playerId: `online-${index + 1}`,
      title: `${onlineNames[index % onlineNames.length]} ${index + 1}`,
      badge: connected ? 'Online' : 'Joining',
      detail: connected ? 'Playing from another computer.' : 'Joining the room.',
      connected,
      controlKind: null,
    }
  })
}

function localControlDetail(controlKind: MultiplayerRoomLocalControlKind, index: number): string {
  switch (controlKind) {
    case 'wasd':
      return index % 8 === 0 ? 'WASD + L Shift' : 'Keyboard'
    case 'arrows':
      return index % 8 === 1 ? 'Arrows + R Shift' : 'Keyboard'
    case 'mouse':
      return 'Mouse + Space'
    case 'joystick':
      return `Gamepad ${Math.floor(index / localControlKinds.length) + 1}`
  }
}
