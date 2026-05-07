import { describe, expect, it } from 'vitest'

import { buildGameHudState } from '../app/game/hud'
import {
  createGameRuntime,
  createLocalPlayableSimulationConfig,
  localCoopCameraTarget,
  type RuntimeEventTarget,
} from '../app/game/runtime'
import {
  createGameSimulation,
  type GameSimulationConfig,
  type SimulationPlayerId,
  type SimulationSnapshot,
  type SimulationVector,
} from '../app/game/simulation'

type ListenerMap = Map<string, Set<EventListener>>

class FakeRuntimeTarget implements RuntimeEventTarget {
  innerWidth = 1280
  innerHeight = 720
  focused = true
  readonly listeners: ListenerMap = new Map()
  readonly document = {
    hasFocus: () => this.focused,
  }

  addEventListener(type: string, listener: EventListener): void {
    const listeners = this.listeners.get(type) ?? new Set<EventListener>()

    listeners.add(listener)
    this.listeners.set(type, listeners)
  }

  removeEventListener(type: string, listener: EventListener): void {
    this.listeners.get(type)?.delete(listener)
  }

  keyDown(code: string): void {
    this.dispatchKeyboard('keydown', code)
  }

  private dispatch(type: string, event: Event): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event)
    }
  }

  private dispatchKeyboard(type: 'keydown', code: string): void {
    const event = {
      code,
      repeat: false,
      preventDefault: () => {},
    } as KeyboardEvent

    this.dispatch(type, event)
  }
}

function fastLocalConfig(): GameSimulationConfig {
  return {
    ...createLocalPlayableSimulationConfig(),
    waveTuning: {
      initialBudget: 1,
      budgetIncreasePerWave: 1,
      initialActiveEnemyCap: 2,
      activeEnemyCapIncreaseEveryWaves: 1,
      activeEnemyCapIncrease: 0,
      maxActiveEnemyCap: 2,
      initialSpawnEveryTicks: 1,
      spawnEveryTicksReductionPerWave: 0,
      minSpawnEveryTicks: 1,
      initialIntermissionTicks: 90,
      intermissionReductionPerWave: 0,
      minIntermissionTicks: 90,
      bruteStartWave: 3,
      bruteEvery: 5,
      clearScoreBase: 100,
    },
  }
}

function queueRuntimeSnapshotInput(
  simulation: Awaited<ReturnType<typeof createGameSimulation>>,
  snapshot: SimulationSnapshot,
  runtimeSnapshot: ReturnType<ReturnType<typeof createGameRuntime>['snapshot']>,
): void {
  for (const player of snapshot.players) {
    const input = runtimeSnapshot.input.players[player.id]

    simulation.queueCommand({
      kind: 'player-input',
      playerId: player.id,
      inputSeq: 1,
      movement: input.movement,
      aim: input.aim.x !== 0 || input.aim.y !== 0 ? input.aim : player.aimDirection,
      firing: input.firing,
      switchWeapon: input.switchWeapon,
    })
  }
}

function directionBetween(from: SimulationVector, to: SimulationVector): SimulationVector {
  return {
    x: Math.sign(to.x - from.x),
    y: Math.sign(to.y - from.y),
  }
}

describe('local playable game flow', () => {
  it('creates the /game match in the lobby without preview combat seeds', async () => {
    const simulation = await createGameSimulation(createLocalPlayableSimulationConfig())

    simulation.stepTicks(10)

    const lobby = simulation.snapshot()
    const arenaKinds = lobby.arenaObjects.map(arenaObject => arenaObject.kind)
    const arenaObjects = new Map(lobby.arenaObjects.map(arenaObject => [arenaObject.id, arenaObject]))
    const wallEast = arenaObjects.get('wall-east')
    const hud = buildGameHudState(lobby)

    if (!wallEast) {
      throw new Error('Expected east wall in local playable arena')
    }

    const playableHalfExtent = wallEast.position.x - wallEast.size.x / 2
    const layoutCoordinate = (ratio: number) => Number((ratio * playableHalfExtent).toFixed(2))
    const breakableObjects = lobby.arenaObjects.filter(arenaObject =>
      arenaObject.kind === 'crate' || arenaObject.kind === 'barrel',
    )

    expect(lobby.matchId).toBe('local-playable')
    expect(lobby.lifecycle).toBe('lobby')
    expect(lobby.tick).toBe(0)
    expect(lobby.players.map(player => player.id)).toEqual(['player1', 'player2'])
    expect(arenaKinds.filter(kind => kind === 'wall')).toHaveLength(4)
    expect(arenaKinds.filter(kind => kind === 'entrance')).toHaveLength(4)
    expect(arenaKinds.filter(kind => kind === 'crate')).toHaveLength(4)
    expect(arenaKinds.filter(kind => kind === 'barrel')).toHaveLength(4)
    expect(arenaObjects.get('wall-north')).toEqual(expect.objectContaining({
      position: { x: 0, y: -18 },
      size: { x: 36, y: 1 },
    }))
    expect(wallEast).toEqual(expect.objectContaining({
      position: { x: 18, y: 0 },
      size: { x: 1, y: 36 },
    }))
    expect(arenaObjects.get('entrance-west')?.position).toEqual({ x: -17.35, y: 0 })
    expect(arenaObjects.get('entrance-south')?.position).toEqual({ x: 0, y: 17.35 })
    expect(arenaObjects.get('spawn-center')?.size).toEqual({ x: 3.2, y: 3 })
    expect(arenaObjects.get('crate-mid-east')?.position).toEqual({
      x: layoutCoordinate(0.62),
      y: layoutCoordinate(0.36),
    })
    expect(arenaObjects.get('crate-mid-west')?.position).toEqual({
      x: layoutCoordinate(-0.62),
      y: layoutCoordinate(0.38),
    })
    expect(arenaObjects.get('crate-north-center')?.position).toEqual({
      x: layoutCoordinate(-0.2),
      y: layoutCoordinate(-0.6),
    })
    expect(arenaObjects.get('crate-south-center')?.position).toEqual({
      x: layoutCoordinate(0.24),
      y: layoutCoordinate(0.64),
    })
    expect(breakableObjects.every(arenaObject =>
      Math.abs(arenaObject.position.x) <= playableHalfExtent - arenaObject.size.x / 2
      && Math.abs(arenaObject.position.y) <= playableHalfExtent - arenaObject.size.y / 2
      && Math.hypot(arenaObject.position.x, arenaObject.position.y) > 6,
    )).toBe(true)
    expect(breakableObjects.some(arenaObject =>
      Math.abs(arenaObject.position.x) > playableHalfExtent * 0.7,
    )).toBe(true)
    expect(breakableObjects.some(arenaObject =>
      Math.abs(arenaObject.position.y) > playableHalfExtent * 0.6,
    )).toBe(true)
    expect(lobby.enemies).toHaveLength(0)
    expect(lobby.projectiles).toHaveLength(0)
    expect(lobby.pickups).toHaveLength(0)
    expect(hud.flowPanel?.actions).toEqual([{ action: 'start', label: 'Enter Arena', tone: 'primary' }])

    simulation.start()

    expect(simulation.snapshot().enemies).toHaveLength(0)

    simulation.stepTicks(1)

    expect(simulation.snapshot().enemies).toEqual([
      expect.objectContaining({
        id: 'wave-1-zombie-1',
        kind: 'zombie',
        waveNumber: 1,
      }),
    ])
  })

  it('centers local co-op camera target between both same-keyboard players', async () => {
    const simulation = await createGameSimulation(createLocalPlayableSimulationConfig())
    const snapshot = simulation.snapshot()

    expect(localCoopCameraTarget(snapshot)).toEqual({ x: 0, y: 0.1 })

    const spreadSnapshot = {
      ...snapshot,
      players: snapshot.players.map(player => player.id === 'player1'
        ? { ...player, position: { x: -8, y: -3 } }
        : { ...player, position: { x: 6, y: 5 } }),
    }

    expect(localCoopCameraTarget(spreadSnapshot)).toEqual({ x: -1, y: 1 })
  })

  it('can build local simulations from the currently active local seats', async () => {
    const emptySimulation = await createGameSimulation(createLocalPlayableSimulationConfig([]))
    const soloSimulation = await createGameSimulation(createLocalPlayableSimulationConfig(['player1']))
    const coopSimulation = await createGameSimulation(createLocalPlayableSimulationConfig(['player1', 'player2']))
    const sixteenPlayerIds = Array.from({ length: 16 }, (_, index) => `player${index + 1}` as SimulationPlayerId)
    const fourPlayerSimulation = await createGameSimulation(createLocalPlayableSimulationConfig([
      'player1',
      'player2',
      'player3',
      'player4',
    ]))
    const subsetSimulation = await createGameSimulation(createLocalPlayableSimulationConfig(['player1', 'player3', 'player4']))
    const sixteenPlayerSimulation = await createGameSimulation(createLocalPlayableSimulationConfig(sixteenPlayerIds))

    expect(emptySimulation.snapshot().players).toEqual([])
    expect(localCoopCameraTarget(emptySimulation.snapshot())).toEqual({ x: 0, y: 0 })
    expect(soloSimulation.snapshot().players.map(player => player.id)).toEqual(['player1'])
    expect(localCoopCameraTarget(soloSimulation.snapshot())).toEqual({ x: -1.2, y: 0 })
    expect(coopSimulation.snapshot().players.map(player => player.id)).toEqual(['player1', 'player2'])
    expect(fourPlayerSimulation.snapshot().players.map(player => player.id)).toEqual([
      'player1',
      'player2',
      'player3',
      'player4',
    ])
    expect(localCoopCameraTarget(fourPlayerSimulation.snapshot())).toEqual({ x: 0, y: 0.6 })
    expect(subsetSimulation.snapshot().players.map(player => player.id)).toEqual(['player1', 'player3', 'player4'])
    expect(sixteenPlayerSimulation.snapshot().players).toHaveLength(16)
    expect(sixteenPlayerSimulation.snapshot().players.map(player => player.id)).toEqual(expect.arrayContaining(sixteenPlayerIds))
  })

  it('accepts sixteen-player local simulation commands', async () => {
    const simulation = await createGameSimulation(createLocalPlayableSimulationConfig([
      'player1',
      'player2',
      'player3',
      'player4',
      'player16',
    ]))

    simulation.start()
    simulation.queueCommand({
      kind: 'player-input',
      playerId: 'player3',
      inputSeq: 1,
      movement: { x: -1, y: 0 },
      aim: { x: -1, y: 0 },
      firing: true,
      switchWeapon: 'next',
    })
    simulation.queueCommand({
      kind: 'player-input',
      playerId: 'player16',
      inputSeq: 1,
      movement: { x: 1, y: 0 },
      aim: { x: 1, y: 0 },
      firing: true,
      switchWeapon: 'next',
    })
    simulation.stepTicks(1)

    const snapshot = simulation.snapshot()

    expect(snapshot.players.find(player => player.id === 'player3')).toEqual(expect.objectContaining({
      lastInputSeq: 1,
      movementIntent: { x: -1, y: 0 },
      aimDirection: { x: -1, y: 0 },
      firing: true,
    }))
    expect(snapshot.players.find(player => player.id === 'player16')).toEqual(expect.objectContaining({
      lastInputSeq: 1,
      movementIntent: { x: 1, y: 0 },
      aimDirection: { x: 1, y: 0 },
      firing: true,
    }))
  })

  it('accepts same-browser player input as host-queued simulation commands', async () => {
    const target = new FakeRuntimeTarget()
    const runtime = createGameRuntime(target)
    const simulation = await createGameSimulation(createLocalPlayableSimulationConfig())

    runtime.start()
    target.keyDown('KeyD')
    target.keyDown('ShiftLeft')
    target.keyDown('ArrowLeft')
    target.keyDown('KeyJ')
    target.keyDown('ShiftRight')

    simulation.start()
    queueRuntimeSnapshotInput(simulation, simulation.snapshot(), runtime.snapshot())
    simulation.stepTicks(1)

    const snapshot = simulation.snapshot()
    const player1 = snapshot.players.find(player => player.id === 'player1')
    const player2 = snapshot.players.find(player => player.id === 'player2')

    expect(player1).toEqual(expect.objectContaining({
      lastInputSeq: 1,
      movementIntent: { x: 1, y: 0 },
      aimDirection: { x: 1, y: 0 },
      firing: true,
    }))
    expect(player2).toEqual(expect.objectContaining({
      lastInputSeq: 1,
      movementIntent: { x: -1, y: 0 },
      aimDirection: { x: -1, y: 0 },
      firing: true,
    }))

    runtime.cleanup()
  })

  it('runs waves, pickups, pause, failure, manual end, and restart from one local config', async () => {
    const simulation = await createGameSimulation(fastLocalConfig())

    simulation.start()
    simulation.stepTicks(1)
    simulation.pause()

    const paused = simulation.snapshot()
    const pausedTick = paused.tick

    expect(paused.lifecycle).toBe('paused')
    expect(buildGameHudState(paused).flowPanel?.actions.map(action => action.action)).toEqual([
      'resume',
      'restart',
      'end',
    ])

    simulation.resume()
    expect(simulation.snapshot().lifecycle).toBe('running')

    const warningEnemy = simulation.snapshot().enemies[0]

    simulation.stepTicks(warningEnemy!.spawnActivationTick! - pausedTick)

    const enemy = simulation.snapshot().enemies[0]

    expect(enemy?.status).toBe('active')

    simulation.detonateExplosion({
      entityId: 'clear-first-local-wave',
      position: enemy!.position,
      radius: 1,
      damage: 999,
      knockbackImpulse: 0,
    })
    simulation.stepTicks(1)

    let snapshot = simulation.snapshot()
    const intermissionPickup = snapshot.pickups.find(pickup => pickup.available)

    expect(snapshot.tick).toBe(enemy!.spawnActivationTick! + 1)
    expect(snapshot.match.waveState.phase).toBe('intermission')
    expect(intermissionPickup).toEqual(expect.objectContaining({
      kind: 'shotgun',
      amount: 8,
    }))

    const player1 = snapshot.players.find(player => player.id === 'player1')

    simulation.queueCommand({
      kind: 'player-input',
      playerId: 'player1',
      inputSeq: 1,
      movement: directionBetween(player1!.position, intermissionPickup!.position),
      aim: player1!.aimDirection,
      firing: false,
      switchWeapon: 'none',
    })
    simulation.stepTicks(80)
    snapshot = simulation.snapshot()

    expect(snapshot.players.find(player => player.id === 'player1')?.weapons.shotgun).toEqual({
      available: true,
      ammo: 8,
      cooldownTicksRemaining: 0,
    })
    expect(snapshot.pickups.find(pickup => pickup.id === intermissionPickup!.id)).toBeUndefined()

    simulation.detonateExplosion({
      entityId: 'local-failure',
      position: { x: 0, y: 0 },
      radius: 20,
      damage: 999,
      knockbackImpulse: 0,
    })

    snapshot = simulation.snapshot()

    expect(snapshot.lifecycle).toBe('ended')
    expect(snapshot.match.waveState.phase).toBe('failed')
    expect(buildGameHudState(snapshot).flowPanel?.kind).toBe('failure')

    simulation.reset(createLocalPlayableSimulationConfig())
    snapshot = simulation.snapshot()

    expect(snapshot.lifecycle).toBe('lobby')
    expect(snapshot.enemies).toHaveLength(0)
    expect(snapshot.projectiles).toHaveLength(0)
    expect(snapshot.pickups).toHaveLength(0)
    expect(buildGameHudState(snapshot).flowPanel?.actions.map(action => action.action)).toEqual(['start'])

    simulation.start()
    simulation.end()

    expect(buildGameHudState(simulation.snapshot()).flowPanel?.kind).toBe('ended')
  })
})
