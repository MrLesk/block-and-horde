import {
  simulationPlayerIds,
  type GameSimulationConfig,
  type SimulationPlayerId,
  type SimulationPlayerRegistration,
  type SimulationSnapshot,
  type SimulationVector,
} from '../simulation'

const LOCAL_PLAYER_SPAWN_COLUMNS = 4
const LOCAL_PLAYER_SPAWN_SPACING = 1.15
const legacyLocalPlayerSpawnPositions = [
  { x: -1.2, y: 0 },
  { x: 1.2, y: 0.2 },
  { x: -1.2, y: 1 },
  { x: 1.2, y: 1.2 },
] as const
const localPlayerRegistrations = Object.fromEntries(
  simulationPlayerIds.map((playerId, index) => [playerId, localPlayerRegistration(playerId, index)]),
) as Record<SimulationPlayerId, SimulationPlayerRegistration>

const LOCAL_ARENA_WALL_CENTER = 18
const LOCAL_ARENA_WALL_THICKNESS = 1
const LOCAL_ARENA_WALL_SPAN = LOCAL_ARENA_WALL_CENTER * 2
const LOCAL_ARENA_PLAYABLE_HALF_EXTENT = LOCAL_ARENA_WALL_CENTER - LOCAL_ARENA_WALL_THICKNESS / 2
const LOCAL_ARENA_ENTRANCE_POSITION = LOCAL_ARENA_PLAYABLE_HALF_EXTENT - 0.15

export function createLocalPlayableSimulationConfig(
  activePlayerIds: readonly SimulationPlayerId[] = ['player1', 'player2'],
): GameSimulationConfig {
  return {
    matchId: 'local-playable',
    players: activePlayerIds.map(playerId => localPlayerRegistrations[playerId]),
    arenaObjects: [
      {
        id: 'wall-north',
        kind: 'wall',
        position: { x: 0, y: -LOCAL_ARENA_WALL_CENTER },
        size: { x: LOCAL_ARENA_WALL_SPAN, y: LOCAL_ARENA_WALL_THICKNESS },
        solid: true,
      },
      {
        id: 'wall-south',
        kind: 'wall',
        position: { x: 0, y: LOCAL_ARENA_WALL_CENTER },
        size: { x: LOCAL_ARENA_WALL_SPAN, y: LOCAL_ARENA_WALL_THICKNESS },
        solid: true,
      },
      {
        id: 'wall-west',
        kind: 'wall',
        position: { x: -LOCAL_ARENA_WALL_CENTER, y: 0 },
        size: { x: LOCAL_ARENA_WALL_THICKNESS, y: LOCAL_ARENA_WALL_SPAN },
        solid: true,
      },
      {
        id: 'wall-east',
        kind: 'wall',
        position: { x: LOCAL_ARENA_WALL_CENTER, y: 0 },
        size: { x: LOCAL_ARENA_WALL_THICKNESS, y: LOCAL_ARENA_WALL_SPAN },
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
    ],
  }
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

export function localCoopCameraTarget(snapshot: Pick<SimulationSnapshot, 'players'>): SimulationVector {
  if (snapshot.players.length === 0) {
    return { x: 0, y: 0 }
  }

  const total = snapshot.players.reduce<SimulationVector>(
    (sum, player) => ({
      x: sum.x + player.position.x,
      y: sum.y + player.position.y,
    }),
    { x: 0, y: 0 },
  )

  return {
    x: total.x / snapshot.players.length,
    y: total.y / snapshot.players.length,
  }
}

function localPlayerRegistration(playerId: SimulationPlayerId, index: number): SimulationPlayerRegistration {
  const legacyPosition = legacyLocalPlayerSpawnPositions[index]

  if (legacyPosition) {
    return {
      id: playerId,
      seat: playerId,
      position: legacyPosition,
      aimDirection: { x: legacyPosition.x <= 0 ? 1 : -1, y: 0 },
      movementSpeed: 5.2,
    }
  }

  const column = index % LOCAL_PLAYER_SPAWN_COLUMNS
  const row = Math.floor(index / LOCAL_PLAYER_SPAWN_COLUMNS)
  const x = (column - (LOCAL_PLAYER_SPAWN_COLUMNS - 1) / 2) * LOCAL_PLAYER_SPAWN_SPACING
  const y = (row - (simulationPlayerIds.length / LOCAL_PLAYER_SPAWN_COLUMNS - 1) / 2) * LOCAL_PLAYER_SPAWN_SPACING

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
