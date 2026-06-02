import { describe, expect, it } from 'vitest'

import { createBevyGameSimulation } from '../app/game/bevy-core'
import type { GameSimulation } from '../app/game/simulation-core'
import { buildGameHudState } from '../app/game/hud'
import { buildGameRenderFrame } from '../app/game/rendering'
import { GAME_ASSET_ALIASES, gameDirectionalActorAssetAlias } from '../app/game/assets/manifest'
import {
  createGameRuntime,
  createLocalPlayableSimulationConfig,
  localCoopCameraSubjects,
  localCoopCameraTarget,
  readPointerAimDirection,
  readPointerMovementIntent,
  type RuntimeEventTarget,
  type RuntimeGamepadLike,
} from '../app/game/runtime'
import type {
  SimulationPlayerId,
  SimulationSnapshot,
} from '../app/game/simulation'

type ListenerMap = Map<string, Set<EventListener>>

class FakeRuntimeTarget implements RuntimeEventTarget {
  innerWidth = 1280
  innerHeight = 720
  focused = true
  gamepads: Array<RuntimeGamepadLike | null> = []
  readonly listeners: ListenerMap = new Map()
  readonly document = {
    hasFocus: () => this.focused,
  }
  readonly navigator = {
    getGamepads: () => this.gamepads,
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

  pointer(type: 'pointerdown' | 'pointermove' | 'pointerup', options: {
    button?: number
    buttons?: number
    clientX?: number
    clientY?: number
    pointerType?: string
  }): void {
    const event = {
      type,
      button: options.button ?? -1,
      buttons: options.buttons ?? 0,
      clientX: options.clientX ?? this.innerWidth / 2,
      clientY: options.clientY ?? this.innerHeight / 2,
      pointerType: options.pointerType,
      preventDefault: () => {},
    } as MouseEvent

    this.dispatch(type, event)
  }

  setGamepad(
    index: number,
    options: {
      axes?: readonly number[]
      pressedButtons?: readonly number[]
    },
  ): void {
    this.gamepads[index] = {
      index,
      id: `Fake Gamepad ${index + 1}`,
      connected: true,
      axes: options.axes ?? [0, 0, 0, 0],
      buttons: Array.from({ length: 16 }, (_, buttonIndex) => ({
        pressed: options.pressedButtons?.includes(buttonIndex) ?? false,
        value: options.pressedButtons?.includes(buttonIndex) ? 1 : 0,
      })),
    }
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

function queueRuntimeSnapshotInput(
  simulation: GameSimulation,
  snapshot: SimulationSnapshot,
  runtimeSnapshot: ReturnType<ReturnType<typeof createGameRuntime>['snapshot']>,
): void {
  const inputCamera = buildGameRenderFrame(snapshot, {
    viewport: runtimeSnapshot.shell.viewport,
    localPlayerIds: snapshot.players.map(player => player.id),
    cameraTarget: localCoopCameraTarget(snapshot),
    cameraSubjects: snapshot.players.map(player => player.position),
  }).camera

  for (const player of snapshot.players) {
    const input = runtimeSnapshot.input.players[player.id]

    simulation.queueCommand({
      kind: 'player-input',
      playerId: player.id,
      inputSeq: 1,
      movement: readPointerMovementIntent(input, player.position, inputCamera),
      aim: readPointerAimDirection(input, player.aimDirection, player.position, inputCamera),
      firing: input.firing,
      switchWeapon: input.switchWeapon,
    })
  }
}

describe('local playable game flow', () => {
  it('creates the /game match in the lobby without preview combat seeds', async () => {
    const simulation = await createBevyGameSimulation(createLocalPlayableSimulationConfig())

    try {
      simulation.stepTicks(10)

      const lobby = simulation.snapshot()
      const arenaKinds = lobby.arenaObjects.map(arenaObject => arenaObject.kind)
      const arenaObjects = new Map(lobby.arenaObjects.map(arenaObject => [arenaObject.id, arenaObject]))
      const wallEast = arenaObjects.get('wall-east-north')
      const hud = buildGameHudState(lobby)

      if (!wallEast) {
        throw new Error('Expected east wall segment in local playable arena')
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
      expect(arenaKinds.filter(kind => kind === 'wall')).toHaveLength(8)
      expect(arenaKinds.filter(kind => kind === 'entrance')).toHaveLength(4)
      expect(arenaKinds.filter(kind => kind === 'crate')).toHaveLength(4)
      expect(arenaKinds.filter(kind => kind === 'barrel')).toHaveLength(4)
      expect(arenaObjects.get('wall-north-west')).toEqual(expect.objectContaining({
        position: { x: -10, y: -18 },
        size: { x: 16, y: 1 },
      }))
      expect(wallEast).toEqual(expect.objectContaining({
        position: { x: 18, y: -10 },
        size: { x: 1, y: 16 },
      }))
      expect(arenaObjects.get('wall-south-east')).toEqual(expect.objectContaining({
        position: { x: 10, y: 18 },
        size: { x: 16, y: 1 },
      }))
      expect(arenaObjects.get('wall-west-south')).toEqual(expect.objectContaining({
        position: { x: -18, y: 10 },
        size: { x: 1, y: 16 },
      }))
      expectVectorClose(arenaObjects.get('entrance-west')?.position, { x: -17.35, y: 0 })
      expectVectorClose(arenaObjects.get('entrance-south')?.position, { x: 0, y: 17.35 })
      expectVectorClose(arenaObjects.get('spawn-center')?.size, { x: 3.2, y: 3 })
      expectVectorClose(arenaObjects.get('crate-mid-east')?.position, {
        x: layoutCoordinate(0.62),
        y: layoutCoordinate(0.36),
      })
      expectVectorClose(arenaObjects.get('crate-mid-west')?.position, {
        x: layoutCoordinate(-0.62),
        y: layoutCoordinate(0.38),
      })
      expectVectorClose(arenaObjects.get('crate-north-center')?.position, {
        x: layoutCoordinate(-0.2),
        y: layoutCoordinate(-0.6),
      })
      expectVectorClose(arenaObjects.get('crate-south-center')?.position, {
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
    } finally {
      simulation.dispose()
    }
  })

  it('lets wave-spawned zombies enter through arena wall gaps', async () => {
    const simulation = await createBevyGameSimulation(createLocalPlayableSimulationConfig(['player1']))

    try {
      simulation.start()

      simulation.stepTicks(1)
      const spawnedZombie = simulation.snapshot().enemies[0]

      expect(spawnedZombie).toEqual(expect.objectContaining({
        id: 'wave-1-zombie-1',
        status: 'spawning',
      }))

      const spawnedDistance = Math.hypot(
        spawnedZombie!.position.x,
        spawnedZombie!.position.y,
      )
      simulation.stepTicks(90)
      const activeSnapshot = simulation.snapshot()
      const activeZombie = activeSnapshot.enemies.find(enemy => enemy.id === spawnedZombie!.id)

      expect(activeZombie).toEqual(expect.objectContaining({
        status: 'active',
        targetPlayerId: 'player1',
      }))
      expect(Math.hypot(
        activeZombie!.position.x,
        activeZombie!.position.y,
      )).toBeLessThan(spawnedDistance - 1)
    } finally {
      simulation.dispose()
    }
  })

  it('runs the local Quick Play configuration through the Bevy adapter lifecycle', async () => {
    const simulation = await createBevyGameSimulation(createLocalPlayableSimulationConfig(['player1', 'player2']))

    try {
      expect(simulation.snapshot()).toEqual(expect.objectContaining({
        matchId: 'local-playable',
        lifecycle: 'lobby',
      }))
      expect(simulation.snapshot().players.map(player => player.id)).toEqual(['player1', 'player2'])

      simulation.start()
      simulation.recordRenderFrame(16)
      simulation.queueCommand({
        kind: 'player-input',
        playerId: 'player1',
        inputSeq: 1,
        movement: { x: 1, y: 0 },
        aim: { x: 1, y: 0 },
        firing: false,
        switchWeapon: 'none',
      })

      const step = simulation.stepTicks(1)
      const running = simulation.snapshot()

      expect(step.ticksAdvanced).toBe(1)
      expect(running.lifecycle).toBe('running')
      expect(running.players.find(player => player.id === 'player1')).toEqual(expect.objectContaining({
        lastInputSeq: 1,
        movementIntent: { x: 1, y: 0 },
      }))
      expect(running.health.metrics.renderFrameRate).toBeGreaterThan(0)

      simulation.pause()
      expect(simulation.snapshot().lifecycle).toBe('paused')
      simulation.resume()
      expect(simulation.snapshot().lifecycle).toBe('running')
      simulation.reset(createLocalPlayableSimulationConfig(['player1']))
      expect(simulation.snapshot()).toEqual(expect.objectContaining({
        lifecycle: 'lobby',
        tick: 0,
      }))
      expect(simulation.snapshot().players.map(player => player.id)).toEqual(['player1'])
      simulation.start()
      simulation.end()
      expect(simulation.snapshot().lifecycle).toBe('ended')
    } finally {
      simulation.dispose()
    }
  })

  it('centers local co-op camera target between both same-keyboard players', async () => {
    const simulation = await createBevyGameSimulation(createLocalPlayableSimulationConfig())

    try {
      const snapshot = simulation.snapshot()

      expectVectorClose(localCoopCameraTarget(snapshot), { x: 0, y: 0.1 })

      const spreadSnapshot = {
        ...snapshot,
        players: snapshot.players.map(player => player.id === 'player1'
          ? { ...player, position: { x: -8, y: -3 } }
          : { ...player, position: { x: 6, y: 5 } }),
      }

      expectVectorClose(localCoopCameraTarget(spreadSnapshot), { x: -1, y: 1 })
    } finally {
      simulation.dispose()
    }
  })

  it('can limit camera framing to same-computer players', async () => {
    const simulation = await createBevyGameSimulation(createLocalPlayableSimulationConfig())

    try {
      const snapshot = simulation.snapshot()
      const mixedSnapshot = {
        ...snapshot,
        players: [
          { ...snapshot.players[0]!, position: { x: -6, y: -2 } },
          { ...snapshot.players[1]!, id: 'online-1', position: { x: 18, y: 14 } },
          { ...snapshot.players[1]!, id: 'online-2', position: { x: -18, y: 10 } },
        ],
      }

      expectVectorClose(localCoopCameraTarget(mixedSnapshot, ['player1']), { x: -6, y: -2 })
      expect(localCoopCameraSubjects(mixedSnapshot, ['player1'])).toEqual([{ x: -6, y: -2 }])
      expectVectorClose(localCoopCameraTarget(mixedSnapshot, ['online-1']), { x: 18, y: 14 })
      expect(localCoopCameraSubjects(mixedSnapshot, ['online-1'])).toEqual([{ x: 18, y: 14 }])
    } finally {
      simulation.dispose()
    }
  })

  it('can build local simulations from the currently active local seats', async () => {
    const emptySimulation = await createBevyGameSimulation(createLocalPlayableSimulationConfig([]))
    const soloSimulation = await createBevyGameSimulation(createLocalPlayableSimulationConfig(['player1']))
    const coopSimulation = await createBevyGameSimulation(createLocalPlayableSimulationConfig(['player1', 'player2']))
    const sixteenPlayerIds = Array.from({ length: 16 }, (_, index) => `player${index + 1}` as SimulationPlayerId)
    const fourPlayerSimulation = await createBevyGameSimulation(createLocalPlayableSimulationConfig([
      'player1',
      'player2',
      'player3',
      'player4',
    ]))
    const subsetSimulation = await createBevyGameSimulation(createLocalPlayableSimulationConfig(['player1', 'player3', 'player4']))
    const sixteenPlayerSimulation = await createBevyGameSimulation(createLocalPlayableSimulationConfig(sixteenPlayerIds))

    try {
      expect(emptySimulation.snapshot().players).toEqual([])
      expectVectorClose(localCoopCameraTarget(emptySimulation.snapshot()), { x: 0, y: 0 })
      expect(soloSimulation.snapshot().players.map(player => player.id)).toEqual(['player1'])
      expectVectorClose(localCoopCameraTarget(soloSimulation.snapshot()), { x: -1.2, y: 0 })
      expect(coopSimulation.snapshot().players.map(player => player.id)).toEqual(['player1', 'player2'])
      expect(fourPlayerSimulation.snapshot().players.map(player => player.id)).toEqual([
        'player1',
        'player2',
        'player3',
        'player4',
      ])
      expectVectorClose(localCoopCameraTarget(fourPlayerSimulation.snapshot()), { x: 0, y: 0.6 })
      expect(subsetSimulation.snapshot().players.map(player => player.id)).toEqual(['player1', 'player3', 'player4'])
      expect(sixteenPlayerSimulation.snapshot().players).toHaveLength(16)
      expect(sixteenPlayerSimulation.snapshot().players.map(player => player.id)).toEqual(expect.arrayContaining(sixteenPlayerIds))
    } finally {
      emptySimulation.dispose()
      soloSimulation.dispose()
      coopSimulation.dispose()
      fourPlayerSimulation.dispose()
      subsetSimulation.dispose()
      sixteenPlayerSimulation.dispose()
    }
  })

  it('accepts sixteen-player local simulation commands', async () => {
    const simulation = await createBevyGameSimulation(createLocalPlayableSimulationConfig([
      'player1',
      'player2',
      'player3',
      'player4',
      'player16',
    ]))

    try {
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
    } finally {
      simulation.dispose()
    }
  })

  it('accepts same-browser player input as host-queued simulation commands', async () => {
    const target = new FakeRuntimeTarget()
    const runtime = createGameRuntime(target)
    const simulation = await createBevyGameSimulation(createLocalPlayableSimulationConfig())

    try {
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
    } finally {
      runtime.cleanup()
      simulation.dispose()
    }
  })

  it('keeps keyboard, mouse, and gamepad facing through simulation into render assets', async () => {
    const target = new FakeRuntimeTarget()
    const runtime = createGameRuntime(target)
    const localPlayerIds: SimulationPlayerId[] = ['player1', 'player3', 'player4']
    const simulation = await createBevyGameSimulation(createLocalPlayableSimulationConfig(localPlayerIds))

    try {
      runtime.start()
      target.keyDown('KeyW')
      target.pointer('pointermove', {
        clientX: target.innerWidth,
        clientY: target.innerHeight / 2,
        pointerType: 'mouse',
      })
      target.setGamepad(3, { axes: [0, 0, -0.8, 0.8] })

      const runtimeSnapshot = runtime.snapshot()

      expect(runtimeSnapshot.input.players.player1.source).toBe('keyboard')
      expect(runtimeSnapshot.input.players.player3.source).toBe('mouse')
      expect(runtimeSnapshot.input.players.player4.source).toBe('gamepad')

      simulation.start()
      queueRuntimeSnapshotInput(simulation, simulation.snapshot(), runtimeSnapshot)
      simulation.stepTicks(1)

      const snapshot = simulation.snapshot()
      const players = new Map(snapshot.players.map(player => [player.id, player]))

      expectVectorClose(players.get('player1')?.aimDirection, { x: 0, y: -1 })
      expect(players.get('player3')?.aimDirection.x).toBeGreaterThan(0.95)
      expectVectorClose(players.get('player4')?.aimDirection, {
        x: -Math.SQRT1_2,
        y: Math.SQRT1_2,
      })

      const renderFrame = buildGameRenderFrame(snapshot, {
        viewport: runtimeSnapshot.shell.viewport,
        localPlayerIds,
        cameraTarget: localCoopCameraTarget(snapshot),
        cameraSubjects: snapshot.players.map(player => player.position),
      })
      const renderEntities = new Map(renderFrame.entities.map(entity => [entity.id, entity]))

      expect(renderEntities.get('player:player1')).toEqual(expect.objectContaining({
        assetAlias: gameDirectionalActorAssetAlias(GAME_ASSET_ALIASES.playerP01, 'north'),
        rotation: 0,
      }))
      expect(renderEntities.get('player:player3')).toEqual(expect.objectContaining({
        assetAlias: gameDirectionalActorAssetAlias(GAME_ASSET_ALIASES.playerP03, 'east'),
        rotation: 0,
      }))
      expect(renderEntities.get('player:player4')).toEqual(expect.objectContaining({
        assetAlias: gameDirectionalActorAssetAlias(GAME_ASSET_ALIASES.playerP04, 'southwest'),
        rotation: 0,
      }))
    } finally {
      runtime.cleanup()
      simulation.dispose()
    }
  })

  it('accepts touchscreen-only input as local player simulation commands', async () => {
    const target = new FakeRuntimeTarget()
    const runtime = createGameRuntime(target)
    const simulation = await createBevyGameSimulation(createLocalPlayableSimulationConfig(['player1']))

    try {
      runtime.start()
      runtime.setTouchMovement({ x: 0, y: -1 })
      runtime.setTouchAim({ x: 1, y: 0 }, true)
      runtime.switchTouchWeapon('next')

      simulation.start()
      queueRuntimeSnapshotInput(simulation, simulation.snapshot(), runtime.snapshot())
      simulation.stepTicks(1)

      const player = simulation.snapshot().players.find(candidate => candidate.id === 'player1')

      expect(player).toEqual(expect.objectContaining({
        lastInputSeq: 1,
        movementIntent: { x: 0, y: -1 },
        aimDirection: { x: 1, y: 0 },
        firing: true,
      }))
    } finally {
      runtime.cleanup()
      simulation.dispose()
    }
  })

  it('runs lifecycle controls and restart from one local simulation config', async () => {
    const simulation = await createBevyGameSimulation(createLocalPlayableSimulationConfig())

    try {
      simulation.start()
      simulation.stepTicks(1)
      simulation.pause()

      const paused = simulation.snapshot()

      expect(paused.lifecycle).toBe('paused')
      expect(buildGameHudState(paused).flowPanel?.actions.map(action => action.action)).toEqual([
        'resume',
        'restart',
        'end',
      ])

      simulation.resume()
      expect(simulation.snapshot().lifecycle).toBe('running')

      simulation.reset(createLocalPlayableSimulationConfig())
      let snapshot = simulation.snapshot()

      expect(snapshot.lifecycle).toBe('lobby')
      expect(snapshot.enemies).toHaveLength(0)
      expect(snapshot.projectiles).toHaveLength(0)
      expect(snapshot.pickups).toHaveLength(0)
      expect(buildGameHudState(snapshot).flowPanel?.actions.map(action => action.action)).toEqual(['start'])

      simulation.start()
      simulation.end()
      snapshot = simulation.snapshot()

      expect(snapshot.lifecycle).toBe('ended')
      expect(snapshot.match.result).toEqual(expect.objectContaining({
        score: 0,
        waveReached: 1,
      }))
      expect(buildGameHudState(snapshot).flowPanel?.kind).toBe('ended')
    } finally {
      simulation.dispose()
    }
  })
})

function expectVectorClose(actual: { x: number, y: number } | undefined, expected: { x: number, y: number }): void {
  expect(actual?.x).toBeCloseTo(expected.x)
  expect(actual?.y).toBeCloseTo(expected.y)
}
