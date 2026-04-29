import type {
  GameSimulationConfig,
  SimulationPlayerId,
  SimulationPlayerRegistration,
  SimulationSnapshot,
  SimulationVector,
} from '../simulation'

const localPlayerRegistrations = {
  player1: {
    id: 'player1',
    seat: 'player1',
    position: { x: -1.2, y: 0 },
    movementSpeed: 5.2,
  },
  player2: {
    id: 'player2',
    seat: 'player2',
    position: { x: 1.2, y: 0.2 },
    aimDirection: { x: -1, y: 0 },
    movementSpeed: 5.2,
  },
  player3: {
    id: 'player3',
    seat: 'player3',
    position: { x: -1.2, y: 1 },
    movementSpeed: 5.2,
  },
  player4: {
    id: 'player4',
    seat: 'player4',
    position: { x: 1.2, y: 1.2 },
    aimDirection: { x: -1, y: 0 },
    movementSpeed: 5.2,
  },
} as const satisfies Record<SimulationPlayerId, SimulationPlayerRegistration>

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
        position: { x: 0, y: -13 },
        size: { x: 26, y: 1 },
        solid: true,
      },
      {
        id: 'wall-south',
        kind: 'wall',
        position: { x: 0, y: 13 },
        size: { x: 26, y: 1 },
        solid: true,
      },
      {
        id: 'wall-west',
        kind: 'wall',
        position: { x: -13, y: 0 },
        size: { x: 1, y: 26 },
        solid: true,
      },
      {
        id: 'wall-east',
        kind: 'wall',
        position: { x: 13, y: 0 },
        size: { x: 1, y: 26 },
        solid: true,
      },
      {
        id: 'entrance-north',
        kind: 'entrance',
        position: { x: 0, y: -12.35 },
        size: { x: 2, y: 0.8 },
        solid: false,
      },
      {
        id: 'entrance-south',
        kind: 'entrance',
        position: { x: 0, y: 12.35 },
        size: { x: 2, y: 0.8 },
        solid: false,
      },
      {
        id: 'entrance-west',
        kind: 'entrance',
        position: { x: -12.35, y: 0 },
        size: { x: 0.8, y: 2 },
        solid: false,
      },
      {
        id: 'entrance-east',
        kind: 'entrance',
        position: { x: 12.35, y: 0 },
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
        position: { x: 4.8, y: 2.6 },
        size: { x: 1, y: 1 },
        solid: true,
      },
      {
        id: 'crate-mid-west',
        kind: 'crate',
        position: { x: -5, y: 2.8 },
        size: { x: 1, y: 1 },
        solid: true,
      },
      {
        id: 'crate-north-center',
        kind: 'crate',
        position: { x: -1.2, y: -4.4 },
        size: { x: 1, y: 1 },
        solid: true,
      },
      {
        id: 'crate-south-center',
        kind: 'crate',
        position: { x: 1.6, y: 4.5 },
        size: { x: 1, y: 1 },
        solid: true,
      },
      {
        id: 'barrel-northwest',
        kind: 'barrel',
        position: { x: -5.8, y: -4.7 },
        size: { x: 1, y: 1 },
        solid: true,
      },
      {
        id: 'barrel-southeast',
        kind: 'barrel',
        position: { x: 6.2, y: 4.8 },
        size: { x: 1, y: 1 },
        solid: true,
      },
      {
        id: 'barrel-northeast',
        kind: 'barrel',
        position: { x: 6.4, y: -4.2 },
        size: { x: 1, y: 1 },
        solid: true,
      },
      {
        id: 'barrel-southwest',
        kind: 'barrel',
        position: { x: -6.1, y: 4.1 },
        size: { x: 1, y: 1 },
        solid: true,
      },
    ],
  }
}

export function localCoopCameraTarget(snapshot: Pick<SimulationSnapshot, 'players'>): SimulationVector {
  if (snapshot.players.length === 0) {
    throw new Error('Cannot target local co-op camera without players.')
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
