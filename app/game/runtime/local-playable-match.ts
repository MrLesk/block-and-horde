import {
  simulationPlayerIds,
  type GameSimulationConfig,
  type SimulationPlayerId,
  type SimulationPlayerRegistration,
  type SimulationSnapshot,
  type SimulationVector,
} from '../simulation'

const primaryLocalPlayerSpawnPositions = [
  { x: -1.2, y: 0 },
  { x: 1.2, y: 0.2 },
  { x: -1.2, y: 1 },
  { x: 1.2, y: 1.2 },
] as const
const localPlayerRegistrations = Object.fromEntries(
  simulationPlayerIds.map((playerId, index) => [playerId, createPlayablePlayerRegistration(playerId, index)]),
) as Partial<Record<SimulationPlayerId, SimulationPlayerRegistration>>

const LOCAL_ARENA_WALL_CENTER = 18
const LOCAL_ARENA_WALL_THICKNESS = 1
const LOCAL_ARENA_WALL_SPAN = LOCAL_ARENA_WALL_CENTER * 2
const LOCAL_ARENA_ENTRANCE_GAP = 4
const LOCAL_ARENA_WALL_SEGMENT_SPAN = (LOCAL_ARENA_WALL_SPAN - LOCAL_ARENA_ENTRANCE_GAP) / 2
const LOCAL_ARENA_WALL_SEGMENT_OFFSET = (LOCAL_ARENA_ENTRANCE_GAP + LOCAL_ARENA_WALL_SEGMENT_SPAN) / 2
const LOCAL_ARENA_PLAYABLE_HALF_EXTENT = LOCAL_ARENA_WALL_CENTER - LOCAL_ARENA_WALL_THICKNESS / 2
const LOCAL_ARENA_ENTRANCE_POSITION = LOCAL_ARENA_PLAYABLE_HALF_EXTENT - 0.15

export function createLocalPlayableSimulationConfig(
  activePlayerIds: readonly SimulationPlayerId[] = ['player1', 'player2'],
): GameSimulationConfig {
  return {
    matchId: 'local-playable',
    players: activePlayerIds.map((playerId, index) =>
      localPlayerRegistrations[playerId] ?? createPlayablePlayerRegistration(playerId, index),
    ),
    arenaObjects: createLocalArenaObjects(),
  }
}

function createLocalArenaObjects(): GameSimulationConfig['arenaObjects'] {
  return [
    {
      id: 'wall-north-west',
      kind: 'wall',
      position: { x: -LOCAL_ARENA_WALL_SEGMENT_OFFSET, y: -LOCAL_ARENA_WALL_CENTER },
      size: { x: LOCAL_ARENA_WALL_SEGMENT_SPAN, y: LOCAL_ARENA_WALL_THICKNESS },
      solid: true,
    },
    {
      id: 'wall-north-east',
      kind: 'wall',
      position: { x: LOCAL_ARENA_WALL_SEGMENT_OFFSET, y: -LOCAL_ARENA_WALL_CENTER },
      size: { x: LOCAL_ARENA_WALL_SEGMENT_SPAN, y: LOCAL_ARENA_WALL_THICKNESS },
      solid: true,
    },
    {
      id: 'wall-south-west',
      kind: 'wall',
      position: { x: -LOCAL_ARENA_WALL_SEGMENT_OFFSET, y: LOCAL_ARENA_WALL_CENTER },
      size: { x: LOCAL_ARENA_WALL_SEGMENT_SPAN, y: LOCAL_ARENA_WALL_THICKNESS },
      solid: true,
    },
    {
      id: 'wall-south-east',
      kind: 'wall',
      position: { x: LOCAL_ARENA_WALL_SEGMENT_OFFSET, y: LOCAL_ARENA_WALL_CENTER },
      size: { x: LOCAL_ARENA_WALL_SEGMENT_SPAN, y: LOCAL_ARENA_WALL_THICKNESS },
      solid: true,
    },
    {
      id: 'wall-west-north',
      kind: 'wall',
      position: { x: -LOCAL_ARENA_WALL_CENTER, y: -LOCAL_ARENA_WALL_SEGMENT_OFFSET },
      size: { x: LOCAL_ARENA_WALL_THICKNESS, y: LOCAL_ARENA_WALL_SEGMENT_SPAN },
      solid: true,
    },
    {
      id: 'wall-west-south',
      kind: 'wall',
      position: { x: -LOCAL_ARENA_WALL_CENTER, y: LOCAL_ARENA_WALL_SEGMENT_OFFSET },
      size: { x: LOCAL_ARENA_WALL_THICKNESS, y: LOCAL_ARENA_WALL_SEGMENT_SPAN },
      solid: true,
    },
    {
      id: 'wall-east-north',
      kind: 'wall',
      position: { x: LOCAL_ARENA_WALL_CENTER, y: -LOCAL_ARENA_WALL_SEGMENT_OFFSET },
      size: { x: LOCAL_ARENA_WALL_THICKNESS, y: LOCAL_ARENA_WALL_SEGMENT_SPAN },
      solid: true,
    },
    {
      id: 'wall-east-south',
      kind: 'wall',
      position: { x: LOCAL_ARENA_WALL_CENTER, y: LOCAL_ARENA_WALL_SEGMENT_OFFSET },
      size: { x: LOCAL_ARENA_WALL_THICKNESS, y: LOCAL_ARENA_WALL_SEGMENT_SPAN },
      solid: true,
    },
    {
      id: 'entrance-north',
      kind: 'entrance',
      position: { x: 0, y: -LOCAL_ARENA_ENTRANCE_POSITION },
      size: { x: 2, y: 0.8 },
      solid: false,
    },
    {
      id: 'entrance-south',
      kind: 'entrance',
      position: { x: 0, y: LOCAL_ARENA_ENTRANCE_POSITION },
      size: { x: 2, y: 0.8 },
      solid: false,
    },
    {
      id: 'entrance-west',
      kind: 'entrance',
      position: { x: -LOCAL_ARENA_ENTRANCE_POSITION, y: 0 },
      size: { x: 0.8, y: 2 },
      solid: false,
    },
    {
      id: 'entrance-east',
      kind: 'entrance',
      position: { x: LOCAL_ARENA_ENTRANCE_POSITION, y: 0 },
      size: { x: 0.8, y: 2 },
      solid: false,
    },
    {
      id: 'spawn-center',
      kind: 'spawn',
      position: { x: 0, y: 0 },
      size: { x: 3.2, y: 3 },
      solid: false,
    },
    {
      id: 'crate-mid-east',
      kind: 'crate',
      position: arenaPosition(0.62, 0.36),
      size: { x: 1, y: 1 },
      solid: true,
    },
    {
      id: 'crate-mid-west',
      kind: 'crate',
      position: arenaPosition(-0.62, 0.38),
      size: { x: 1, y: 1 },
      solid: true,
    },
    {
      id: 'crate-north-center',
      kind: 'crate',
      position: arenaPosition(-0.2, -0.6),
      size: { x: 1, y: 1 },
      solid: true,
    },
    {
      id: 'crate-south-center',
      kind: 'crate',
      position: arenaPosition(0.24, 0.64),
      size: { x: 1, y: 1 },
      solid: true,
    },
    {
      id: 'barrel-northwest',
      kind: 'barrel',
      position: arenaPosition(-0.72, -0.64),
      size: { x: 1, y: 1 },
      solid: true,
    },
    {
      id: 'barrel-southeast',
      kind: 'barrel',
      position: arenaPosition(0.72, 0.66),
      size: { x: 1, y: 1 },
      solid: true,
    },
    {
      id: 'barrel-northeast',
      kind: 'barrel',
      position: arenaPosition(0.78, -0.5),
      size: { x: 1, y: 1 },
      solid: true,
    },
    {
      id: 'barrel-southwest',
      kind: 'barrel',
      position: arenaPosition(-0.76, 0.48),
      size: { x: 1, y: 1 },
      solid: true,
    },
  ]
}

function arenaPosition(xRatio: number, yRatio: number): SimulationVector {
  return {
    x: arenaCoordinate(xRatio),
    y: arenaCoordinate(yRatio),
  }
}

function arenaCoordinate(ratio: number): number {
  return Number((ratio * LOCAL_ARENA_PLAYABLE_HALF_EXTENT).toFixed(2))
}

export function createPlayablePlayerRegistration(
  playerId: SimulationPlayerId,
  index: number,
): SimulationPlayerRegistration {
  const primaryPosition = primaryLocalPlayerSpawnPositions[index]

  if (primaryPosition) {
    return {
      id: playerId,
      seat: playerId,
      position: primaryPosition,
      aimDirection: { x: primaryPosition.x <= 0 ? 1 : -1, y: 0 },
      movementSpeed: 5.2,
    }
  }

  const angle = index * Math.PI * (3 - Math.sqrt(5))
  const radius = 0.9 + Math.sqrt(index) * 0.42
  const x = Math.cos(angle) * radius
  const y = Math.sin(angle) * radius

  return {
    id: playerId,
    seat: playerId,
    position: {
      x: Number(x.toFixed(2)),
      y: Number(y.toFixed(2)),
    },
    aimDirection: { x: x <= 0 ? 1 : -1, y: 0 },
    movementSpeed: 5.2,
  }
}

export function localCoopCameraSubjects(
  snapshot: Pick<SimulationSnapshot, 'players'>,
  playerIds?: readonly SimulationPlayerId[],
): SimulationVector[] {
  return localCoopCameraPlayers(snapshot, playerIds).map(player => player.position)
}

export function localCoopCameraTarget(
  snapshot: Pick<SimulationSnapshot, 'players'>,
  playerIds?: readonly SimulationPlayerId[],
): SimulationVector {
  const players = localCoopCameraPlayers(snapshot, playerIds)

  if (players.length === 0) {
    return { x: 0, y: 0 }
  }

  const total = players.reduce<SimulationVector>(
    (sum, player) => ({
      x: sum.x + player.position.x,
      y: sum.y + player.position.y,
    }),
    { x: 0, y: 0 },
  )

  return {
    x: total.x / players.length,
    y: total.y / players.length,
  }
}

function localCoopCameraPlayers(
  snapshot: Pick<SimulationSnapshot, 'players'>,
  playerIds?: readonly SimulationPlayerId[],
): SimulationSnapshot['players'] {
  if (!playerIds) {
    return snapshot.players
  }

  const playerIdSet = new Set(playerIds)

  return snapshot.players.filter(player => playerIdSet.has(player.id))
}
