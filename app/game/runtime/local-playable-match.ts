import type { GameSimulationConfig } from '../simulation'

export function createLocalPlayableSimulationConfig(): GameSimulationConfig {
  return {
    matchId: 'local-playable',
    players: [
      {
        id: 'player1',
        seat: 'player1',
        position: { x: -1.2, y: 0 },
        movementSpeed: 5.2,
      },
      {
        id: 'player2',
        seat: 'player2',
        position: { x: 1.2, y: 0.2 },
        aimDirection: { x: -1, y: 0 },
        movementSpeed: 5.2,
      },
    ],
    arenaObjects: [
      {
        id: 'wall-north',
        kind: 'wall',
        position: { x: 0, y: -6 },
        size: { x: 18, y: 1 },
        solid: true,
      },
      {
        id: 'wall-south',
        kind: 'wall',
        position: { x: 0, y: 6 },
        size: { x: 18, y: 1 },
        solid: true,
      },
      {
        id: 'wall-west',
        kind: 'wall',
        position: { x: -9, y: 0 },
        size: { x: 1, y: 12 },
        solid: true,
      },
      {
        id: 'wall-east',
        kind: 'wall',
        position: { x: 9, y: 0 },
        size: { x: 1, y: 12 },
        solid: true,
      },
      {
        id: 'entrance-north',
        kind: 'entrance',
        position: { x: 0, y: -5.35 },
        size: { x: 2, y: 0.8 },
        solid: false,
      },
      {
        id: 'entrance-south',
        kind: 'entrance',
        position: { x: 0, y: 5.35 },
        size: { x: 2, y: 0.8 },
        solid: false,
      },
      {
        id: 'entrance-west',
        kind: 'entrance',
        position: { x: -8.35, y: 0 },
        size: { x: 0.8, y: 2 },
        solid: false,
      },
      {
        id: 'entrance-east',
        kind: 'entrance',
        position: { x: 8.35, y: 0 },
        size: { x: 0.8, y: 2 },
        solid: false,
      },
      {
        id: 'spawn-center',
        kind: 'spawn',
        position: { x: 0, y: 0 },
        size: { x: 2.4, y: 2.4 },
        solid: false,
      },
      {
        id: 'crate-mid-east',
        kind: 'crate',
        position: { x: 3, y: 2.2 },
        size: { x: 1, y: 1 },
        solid: true,
      },
      {
        id: 'crate-mid-west',
        kind: 'crate',
        position: { x: -3.2, y: 2.4 },
        size: { x: 1, y: 1 },
        solid: true,
      },
      {
        id: 'barrel-northwest',
        kind: 'barrel',
        position: { x: -3.7, y: -2.8 },
        size: { x: 1, y: 1 },
        solid: true,
      },
      {
        id: 'barrel-southeast',
        kind: 'barrel',
        position: { x: 4.1, y: 3.1 },
        size: { x: 1, y: 1 },
        solid: true,
      },
    ],
  }
}
