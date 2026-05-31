import type {
  MultiplayerRoomActor,
  MultiplayerRoomFighterSnapshot,
  MultiplayerRoomLocalControlKind,
  MultiplayerRoomSnapshot,
} from '../../game/multiplayer/room'
import { simulationPlayerIds } from '../../game/simulation'

const denseRoomId = 'room_dense_lobby'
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
    fighters: [
      ...createDenseLocalPlayers(actor),
      ...createDenseOnlinePlayers(128),
    ],
    canStart: actor === 'host',
  }
}

function createDenseLocalPlayers(actor: MultiplayerRoomActor): MultiplayerRoomFighterSnapshot[] {
  return simulationPlayerIds.map((playerId, index) => {
    const controlKind = localControlKindForSeat(index)

    return {
      playerId,
      rosterIndex: index,
      title: actor === 'host' ? `P${index + 1}` : `Player ${index + 1}`,
      badge: actor === 'host' ? 'Local' : 'Host',
      detail: actor === 'host' ? localControlDetail(controlKind, index) : 'In room.',
      connected: true,
      controlKind: actor === 'host' ? controlKind : null,
    }
  })
}

function localControlKindForSeat(index: number): MultiplayerRoomLocalControlKind {
  switch (index) {
    case 0:
      return 'wasd'
    case 1:
      return 'arrows'
    case 2:
      return 'mouse'
    default:
      return 'joystick'
  }
}

function createDenseOnlinePlayers(count: number): MultiplayerRoomFighterSnapshot[] {
  return Array.from({ length: count }, (_, index) => {
    const connected = index < count - 4
    const rosterIndex = simulationPlayerIds.length + index

    return {
      playerId: `online-${index + 1}`,
      rosterIndex,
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
      return 'WASD + L Shift'
    case 'arrows':
      return 'Arrows + R Shift'
    case 'mouse':
      return 'Mouse + Space'
    case 'joystick':
      return `Gamepad ${index - 2}`
  }
}
