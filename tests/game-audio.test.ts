import { beforeEach, describe, expect, it } from 'vitest'
import { access, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  GAME_AUDIO_ASSETS,
  collectGameAudioCues,
  createGameAudioRuntime,
  type AudioBufferLike,
  type BrowserAudioContextLike,
  type GameAudioCue,
} from '../app/game/audio'
import {
  createGameSimulation,
  type GameSimulationConfig,
  type SimulationEvent,
} from '../app/game/simulation'

const audioConfig = {
  matchId: 'audio-test',
  players: [
    {
      id: 'player1',
      seat: 'player1',
      position: { x: 0, y: 0 },
    },
    {
      id: 'player2',
      seat: 'player2',
      position: { x: 2, y: 0 },
    },
  ],
  enemies: [
    {
      id: 'zombie-1',
      kind: 'zombie',
      position: { x: 4, y: 0 },
    },
  ],
  arenaObjects: [
    {
      id: 'crate-1',
      kind: 'crate',
      position: { x: 1, y: 2 },
      size: { x: 1, y: 1 },
      solid: true,
    },
  ],
  projectiles: [
    {
      id: 'round-1',
      kind: 'pistol-round',
      ownerPlayerId: 'player1',
      position: { x: 1, y: 0 },
      velocity: { x: 1, y: 0 },
      damage: 10,
      knockbackImpulse: 0,
      blastRadius: null,
      lifetimeTicks: 30,
    },
  ],
} satisfies GameSimulationConfig

const repoRoot = fileURLToPath(new URL('../', import.meta.url))

class FakeAudioParam {
  readonly values: Array<{ kind: string, time: number, value: number }> = []

  setValueAtTime(value: number, startTime: number): FakeAudioParam {
    this.values.push({ kind: 'set', time: startTime, value })
    return this
  }

  linearRampToValueAtTime(value: number, endTime: number): FakeAudioParam {
    this.values.push({ kind: 'linear', time: endTime, value })
    return this
  }

  exponentialRampToValueAtTime(value: number, endTime: number): FakeAudioParam {
    this.values.push({ kind: 'exponential', time: endTime, value })
    return this
  }
}

class FakeAudioNode {
  disconnected = false
  readonly connections: unknown[] = []

  connect(destination: unknown): unknown {
    this.connections.push(destination)
    return destination
  }

  disconnect(): void {
    this.disconnected = true
  }
}

class FakeGainNode extends FakeAudioNode {
  readonly gain = new FakeAudioParam()
}

class FakeAudioBufferSourceNode extends FakeAudioNode {
  buffer: AudioBufferLike | null = null
  readonly playbackRate = new FakeAudioParam()
  readonly starts: number[] = []

  start(when = 0): void {
    this.starts.push(when)
  }
}

class FakeAudioContext implements BrowserAudioContextLike {
  static instances: FakeAudioContext[] = []

  closeCount = 0
  currentTime = 0
  readonly createdBufferSources: FakeAudioBufferSourceNode[] = []
  readonly createdGains: FakeGainNode[] = []
  readonly decodedBuffers: ArrayBuffer[] = []
  readonly destination = new FakeAudioNode()
  resumeCount = 0
  state: AudioContextState = 'suspended'

  constructor() {
    FakeAudioContext.instances.push(this)
  }

  close(): Promise<void> {
    this.closeCount += 1
    this.state = 'closed'
    return Promise.resolve()
  }

  createBufferSource(): FakeAudioBufferSourceNode {
    const source = new FakeAudioBufferSourceNode()
    this.createdBufferSources.push(source)
    return source
  }

  createGain(): FakeGainNode {
    const gain = new FakeGainNode()
    this.createdGains.push(gain)
    return gain
  }

  decodeAudioData(audioData: ArrayBuffer): Promise<AudioBufferLike> {
    this.decodedBuffers.push(audioData)
    return Promise.resolve({ audioData })
  }

  resume(): Promise<void> {
    this.resumeCount += 1
    this.state = 'running'
    return Promise.resolve()
  }
}

class RejectingFakeAudioContext extends FakeAudioContext {
  override resume(): Promise<void> {
    this.resumeCount += 1
    return Promise.reject(new Error('blocked'))
  }
}

const pistolCue: GameAudioCue = {
  id: 'cue:weapon-pistol',
  kind: 'weapon-pistol',
  intensity: 1,
}

function createAssetFetch() {
  const calls: string[] = []
  const fetchAsset = async (input: string) => {
    calls.push(input)

    return {
      ok: true,
      arrayBuffer: async () => new ArrayBuffer(8),
    }
  }

  return { calls, fetchAsset }
}

async function settleAudioAssets(): Promise<void> {
  for (let index = 0; index < 8; index += 1) {
    await Promise.resolve()
  }
}

describe('game audio cue mapping', () => {
  it('keeps committed WAV assets for every runtime cue kind', async () => {
    await access(join(repoRoot, 'assets/source/game/audio/v1/generate-audio-assets.mjs'))

    await Promise.all(Object.values(GAME_AUDIO_ASSETS).map(async (asset) => {
      const file = await readFile(join(repoRoot, 'public', asset.src.slice(1)))

      expect(file.subarray(0, 4).toString('ascii')).toBe('RIFF')
      expect(file.subarray(8, 12).toString('ascii')).toBe('WAVE')
    }))
  })

  it('maps host gameplay events to distinct presentation cues', async () => {
    const snapshot = (await createGameSimulation(audioConfig)).snapshot()
    const events: SimulationEvent[] = [
      { seq: 1, tick: 1, kind: 'weapon-fired', playerId: 'player1', entityId: 'pistol' },
      { seq: 2, tick: 1, kind: 'weapon-fired', playerId: 'player1', entityId: 'shotgun' },
      { seq: 3, tick: 1, kind: 'weapon-fired', playerId: 'player1', entityId: 'grenade' },
      { seq: 4, tick: 1, kind: 'explosion', entityId: 'barrel-1', radius: 3 },
      { seq: 5, tick: 1, kind: 'pickup-collected', playerId: 'player1', entityId: 'health-1' },
      { seq: 6, tick: 1, kind: 'player-downed', playerId: 'player2' },
      { seq: 7, tick: 1, kind: 'enemy-defeated', entityId: 'zombie-1' },
      { seq: 8, tick: 1, kind: 'breakable-destroyed', entityId: 'crate-1' },
      { seq: 9, tick: 1, kind: 'wave-started', entityId: 'wave-1' },
      { seq: 10, tick: 1, kind: 'wave-cleared', entityId: 'wave-1' },
      { seq: 11, tick: 1, kind: 'player-revived', playerId: 'player2', reviverPlayerId: 'player1' },
    ]

    const cues = collectGameAudioCues({ events, snapshot })

    expect(cues.map(cue => cue.kind)).toEqual([
      'weapon-pistol',
      'weapon-shotgun',
      'weapon-grenade',
      'explosion',
      'pickup',
      'player-downed',
      'hit',
      'hit',
      'wave-start',
      'wave-clear',
      'revive',
    ])
    expect(cues.map(cue => cue.id)).toEqual([
      'event:1:weapon-fired',
      'event:2:weapon-fired',
      'event:3:weapon-fired',
      'event:4:explosion',
      'event:5:pickup-collected',
      'event:6:player-downed',
      'event:7:enemy-defeated',
      'event:8:breakable-destroyed',
      'event:9:wave-started',
      'event:10:wave-cleared',
      'event:11:player-revived',
    ])
  })

  it('derives impact, hit, and revive cues from local snapshot changes without mutation', async () => {
    const previousSnapshot = (await createGameSimulation(audioConfig)).snapshot()
    const snapshot = structuredClone(previousSnapshot)
    const previousPlayer2Index = previousSnapshot.players.findIndex(player => player.id === 'player2')
    const player1Index = snapshot.players.findIndex(player => player.id === 'player1')
    const player2Index = snapshot.players.findIndex(player => player.id === 'player2')
    const enemyIndex = snapshot.enemies.findIndex(enemy => enemy.id === 'zombie-1')
    const crateIndex = snapshot.arenaObjects.findIndex(arenaObject => arenaObject.id === 'crate-1')

    previousSnapshot.players[previousPlayer2Index] = {
      ...previousSnapshot.players[previousPlayer2Index]!,
      health: 0,
      status: 'down',
    }
    snapshot.snapshotSeq = previousSnapshot.snapshotSeq + 1
    snapshot.tick = previousSnapshot.tick + 1
    snapshot.projectiles = []
    snapshot.players[player1Index] = {
      ...snapshot.players[player1Index]!,
      health: snapshot.players[player1Index]!.health - 8,
    }
    snapshot.players[player2Index] = {
      ...snapshot.players[player2Index]!,
      health: 20,
      status: 'alive',
    }
    snapshot.enemies[enemyIndex] = {
      ...snapshot.enemies[enemyIndex]!,
      health: snapshot.enemies[enemyIndex]!.health - 12,
    }
    snapshot.arenaObjects[crateIndex] = {
      ...snapshot.arenaObjects[crateIndex]!,
      health: snapshot.arenaObjects[crateIndex]!.health - 6,
    }

    const previousSerialized = JSON.stringify(previousSnapshot)
    const serialized = JSON.stringify(snapshot)
    const cues = collectGameAudioCues({ previousSnapshot, snapshot })
    const snapshotSeq = snapshot.snapshotSeq

    expect(cues.map(cue => cue.kind)).toEqual(['impact', 'hit', 'hit', 'hit', 'revive'])
    expect(cues.map(cue => cue.id)).toEqual([
      `snapshot:${snapshotSeq}:impact:round-1`,
      `snapshot:${snapshotSeq}:hit:player:player1`,
      `snapshot:${snapshotSeq}:hit:enemy:zombie-1`,
      `snapshot:${snapshotSeq}:hit:arena-object:crate-1`,
      `snapshot:${snapshotSeq}:revive:player2`,
    ])
    expect(JSON.stringify(previousSnapshot)).toBe(previousSerialized)
    expect(JSON.stringify(snapshot)).toBe(serialized)
  })

  it('does not map unsupported provisional revive event names', async () => {
    const snapshot = (await createGameSimulation(audioConfig)).snapshot()
    const cues = collectGameAudioCues({
      events: [
        { seq: 1, tick: 1, kind: 'revive-completed' } as unknown as SimulationEvent,
      ],
      snapshot,
    })

    expect(cues).toEqual([])
  })
})

describe('game audio runtime', () => {
  beforeEach(() => {
    FakeAudioContext.instances.length = 0
  })

  it('creates and plays browser audio only after a user gesture unlock', async () => {
    const assetFetch = createAssetFetch()
    const runtime = createGameAudioRuntime({
      AudioContext: FakeAudioContext,
      fetch: assetFetch.fetchAsset,
    })

    runtime.playCues([pistolCue])

    expect(FakeAudioContext.instances).toHaveLength(0)

    runtime.resumeFromUserGesture()
    await settleAudioAssets()

    const context = FakeAudioContext.instances[0]

    expect(context?.resumeCount).toBe(1)
    expect(context?.state).toBe('running')
    expect(assetFetch.calls.sort()).toEqual(Object.values(GAME_AUDIO_ASSETS).map(asset => asset.src).sort())
    expect(context?.decodedBuffers).toHaveLength(Object.keys(GAME_AUDIO_ASSETS).length)

    runtime.playCues([
      pistolCue,
      { id: 'cue:weapon-pistol:duplicate', kind: 'weapon-pistol', intensity: 1 },
      { id: 'cue:pickup', kind: 'pickup', intensity: 1 },
    ])

    expect(context?.createdBufferSources).toHaveLength(2)
    expect(context?.createdBufferSources.every(source => source.buffer)).toBe(true)

    runtime.destroy()
    runtime.playCues([{ id: 'cue:after-destroy', kind: 'explosion', intensity: 1 }])

    expect(context?.closeCount).toBe(1)
    expect(context?.createdBufferSources).toHaveLength(2)
  })

  it('keeps autoplay rejection silent and non-blocking', async () => {
    const assetFetch = createAssetFetch()
    const runtime = createGameAudioRuntime({
      AudioContext: RejectingFakeAudioContext,
      fetch: assetFetch.fetchAsset,
    })

    runtime.resumeFromUserGesture()
    await settleAudioAssets()
    runtime.playCues([pistolCue])

    const context = FakeAudioContext.instances[0]

    expect(context?.resumeCount).toBe(1)
    expect(context?.state).toBe('suspended')
    expect(assetFetch.calls).toEqual([])
    expect(context?.createdBufferSources).toHaveLength(0)

    runtime.destroy()

    expect(context?.closeCount).toBe(1)
  })
})
