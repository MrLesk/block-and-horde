import type {
  SimulationEvent,
  SimulationSnapshot,
} from '../simulation'

export const MAX_AUDIO_CUES_PER_FRAME = 24

export type GameAudioCueKind =
  | 'explosion'
  | 'hit'
  | 'impact'
  | 'pickup'
  | 'player-downed'
  | 'revive'
  | 'wave-clear'
  | 'wave-start'
  | 'weapon-grenade'
  | 'weapon-pistol'
  | 'weapon-shotgun'

export interface GameAudioCue {
  id: string
  kind: GameAudioCueKind
  intensity: number
}

export interface GameAudioCueOptions {
  events?: readonly SimulationEvent[]
  previousSnapshot?: SimulationSnapshot | null
  snapshot: SimulationSnapshot
}

interface AudioParamLike {
  setValueAtTime(value: number, startTime: number): unknown
  linearRampToValueAtTime(value: number, endTime: number): unknown
  exponentialRampToValueAtTime(value: number, endTime: number): unknown
}

interface AudioNodeLike {
  connect(destination: unknown): unknown
  disconnect(): void
}

export type AudioBufferLike = object

interface AudioBufferSourceNodeLike extends AudioNodeLike {
  buffer: AudioBufferLike | null
  playbackRate: AudioParamLike
  start(when?: number): void
}

interface GainNodeLike extends AudioNodeLike {
  gain: AudioParamLike
}

export interface BrowserAudioContextLike {
  readonly currentTime: number
  readonly destination: AudioNodeLike
  readonly state: AudioContextState
  close(): Promise<void>
  createBufferSource(): AudioBufferSourceNodeLike
  createGain(): GainNodeLike
  decodeAudioData(audioData: ArrayBuffer): Promise<AudioBufferLike>
  resume(): Promise<void>
}

export type BrowserAudioContextConstructor = new () => BrowserAudioContextLike

type AudioAssetFetch = (input: string) => Promise<{
  arrayBuffer(): Promise<ArrayBuffer>
  ok: boolean
}>

export interface GameAudioRuntimeOptions {
  AudioContext?: BrowserAudioContextConstructor | null
  fetch?: AudioAssetFetch | null
}

interface AudioAssetProfile {
  src: string
  gain: number
  playbackRate: number
}

export const GAME_AUDIO_ASSETS = {
  explosion: { src: '/assets/game/v1/audio/explosion.wav', gain: 0.58, playbackRate: 1 },
  hit: { src: '/assets/game/v1/audio/hit.wav', gain: 0.4, playbackRate: 1 },
  impact: { src: '/assets/game/v1/audio/impact.wav', gain: 0.36, playbackRate: 1 },
  pickup: { src: '/assets/game/v1/audio/pickup.wav', gain: 0.34, playbackRate: 1 },
  'player-downed': { src: '/assets/game/v1/audio/player-downed.wav', gain: 0.5, playbackRate: 1 },
  revive: { src: '/assets/game/v1/audio/revive.wav', gain: 0.38, playbackRate: 1 },
  'wave-clear': { src: '/assets/game/v1/audio/wave-clear.wav', gain: 0.42, playbackRate: 1 },
  'wave-start': { src: '/assets/game/v1/audio/wave-start.wav', gain: 0.44, playbackRate: 1 },
  'weapon-grenade': { src: '/assets/game/v1/audio/weapon-grenade.wav', gain: 0.48, playbackRate: 1 },
  'weapon-pistol': { src: '/assets/game/v1/audio/weapon-pistol.wav', gain: 0.34, playbackRate: 1 },
  'weapon-shotgun': { src: '/assets/game/v1/audio/weapon-shotgun.wav', gain: 0.52, playbackRate: 1 },
}

const audioAssetEntries = Object.entries(GAME_AUDIO_ASSETS) as Array<[GameAudioCueKind, AudioAssetProfile]>

const cueCooldownMs: Record<GameAudioCueKind, number> = {
  explosion: 120,
  hit: 45,
  impact: 40,
  pickup: 100,
  'player-downed': 300,
  revive: 300,
  'wave-clear': 300,
  'wave-start': 300,
  'weapon-grenade': 90,
  'weapon-pistol': 35,
  'weapon-shotgun': 70,
}

export class GameAudioRuntime {
  private readonly AudioContext: BrowserAudioContextConstructor | null
  private readonly fetchAsset: AudioAssetFetch | null
  private readonly buffers = new Map<GameAudioCueKind, AudioBufferLike>()
  private context: BrowserAudioContextLike | null = null
  private disposed = false
  private loadingAssets: Promise<void> | null = null
  private masterGain: GainNodeLike | null = null
  private readonly nextCueAtMs = new Map<GameAudioCueKind, number>()

  constructor(options: GameAudioRuntimeOptions = {}) {
    this.AudioContext = options.AudioContext === undefined
      ? readBrowserAudioContext()
      : options.AudioContext
    this.fetchAsset = options.fetch === undefined
      ? readBrowserFetch()
      : options.fetch
  }

  resumeFromUserGesture(): void {
    if (this.disposed || !this.AudioContext) {
      return
    }

    let context: BrowserAudioContextLike

    try {
      context = this.context ?? this.createContext()
    }
    catch {
      return
    }

    if (context.state === 'running' || context.state === 'closed') {
      return
    }

    void context.resume().catch(() => {
      // Autoplay rejection keeps audio silent; gameplay continues without waiting.
    }).then(() => {
      if (!this.disposed && context.state === 'running') {
        void this.loadAssets()
      }
    })
  }

  playCues(cues: readonly GameAudioCue[]): void {
    if (this.disposed || this.context?.state !== 'running' || !this.masterGain) {
      return
    }

    const nowMs = this.context.currentTime * 1000

    for (const cue of cues.slice(0, MAX_AUDIO_CUES_PER_FRAME)) {
      const nextAllowedMs = this.nextCueAtMs.get(cue.kind) ?? 0

      if (nowMs < nextAllowedMs) {
        continue
      }

      try {
        if (this.playCue(cue)) {
          this.nextCueAtMs.set(cue.kind, nowMs + cueCooldownMs[cue.kind])
        }
      }
      catch {
        // Individual cue failures keep audio silent without interrupting gameplay.
      }
    }
  }

  destroy(): void {
    if (this.disposed) {
      return
    }

    this.disposed = true
    this.buffers.clear()
    this.nextCueAtMs.clear()
    this.masterGain?.disconnect()
    this.masterGain = null

    const context = this.context

    this.context = null

    if (context?.state !== 'closed') {
      try {
        void context?.close().catch(() => {
          // Closing is best-effort cleanup during runtime teardown.
        })
      }
      catch {
        // Closing is best-effort cleanup during runtime teardown.
      }
    }
  }

  private createContext(): BrowserAudioContextLike {
    if (!this.AudioContext) {
      throw new Error('AudioContext is not available.')
    }

    const context = new this.AudioContext()
    const masterGain = context.createGain()

    masterGain.gain.setValueAtTime(0.16, context.currentTime)
    masterGain.connect(context.destination)
    this.context = context
    this.masterGain = masterGain

    return context
  }

  private playCue(cue: GameAudioCue): boolean {
    if (!this.context || !this.masterGain) {
      return false
    }

    const profile = GAME_AUDIO_ASSETS[cue.kind]
    const buffer = this.buffers.get(cue.kind)

    if (!buffer) {
      return false
    }

    const start = this.context.currentTime
    const gain = this.context.createGain()
    const source = this.context.createBufferSource()
    const volume = profile.gain * clamp(cue.intensity, 0.15, 1.35)

    source.buffer = buffer
    source.playbackRate.setValueAtTime(profile.playbackRate, start)
    gain.gain.setValueAtTime(volume, start)
    gain.connect(this.masterGain)

    source.connect(gain)
    source.start(start)

    return true
  }

  private loadAssets(): Promise<void> {
    if (!this.context || !this.fetchAsset) {
      return Promise.resolve()
    }

    this.loadingAssets ??= Promise.all(audioAssetEntries.map(async ([kind, asset]) => {
      try {
        const response = await this.fetchAsset!(asset.src)

        if (!response.ok) {
          return
        }

        const audioData = await response.arrayBuffer()
        const buffer = await this.context!.decodeAudioData(audioData)

        if (!this.disposed) {
          this.buffers.set(kind, buffer)
        }
      }
      catch {
        // Missing or undecodable assets leave audio silent without affecting gameplay.
      }
    })).then(() => undefined)

    return this.loadingAssets
  }
}

export function createGameAudioRuntime(options: GameAudioRuntimeOptions = {}): GameAudioRuntime {
  return new GameAudioRuntime(options)
}

export function collectGameAudioCues(options: GameAudioCueOptions): GameAudioCue[] {
  const cues: GameAudioCue[] = []
  const downedPlayerIds = new Set<string>()

  for (const event of options.events ?? []) {
    const eventCue = cueFromEvent(event)

    if (event.kind === 'player-downed' && event.playerId) {
      downedPlayerIds.add(event.playerId)
    }

    if (eventCue) {
      cues.push(eventCue)
    }
  }

  cues.push(...collectSnapshotAudioCues(options.previousSnapshot, options.snapshot, downedPlayerIds))

  return cues.slice(0, MAX_AUDIO_CUES_PER_FRAME)
}

function cueFromEvent(event: SimulationEvent): GameAudioCue | null {
  if (event.kind === 'weapon-fired') {
    return {
      id: `event:${event.seq}:weapon-fired`,
      kind: weaponCueKind(event.entityId),
      intensity: event.entityId === 'shotgun' ? 1.1 : 0.9,
    }
  }

  if (event.kind === 'explosion') {
    return {
      id: `event:${event.seq}:explosion`,
      kind: 'explosion',
      intensity: clamp((event.radius ?? 1) / 3, 0.6, 1.35),
    }
  }

  if (event.kind === 'pickup-collected') {
    return {
      id: `event:${event.seq}:pickup-collected`,
      kind: 'pickup',
      intensity: 0.9,
    }
  }

  if (event.kind === 'player-downed') {
    return {
      id: `event:${event.seq}:player-downed`,
      kind: 'player-downed',
      intensity: 1,
    }
  }

  if (event.kind === 'enemy-defeated' || event.kind === 'breakable-destroyed') {
    return {
      id: `event:${event.seq}:${event.kind}`,
      kind: 'hit',
      intensity: event.kind === 'breakable-destroyed' ? 0.9 : 0.8,
    }
  }

  if (event.kind === 'wave-started') {
    return {
      id: `event:${event.seq}:wave-started`,
      kind: 'wave-start',
      intensity: 1,
    }
  }

  if (event.kind === 'wave-cleared') {
    return {
      id: `event:${event.seq}:wave-cleared`,
      kind: 'wave-clear',
      intensity: 1,
    }
  }

  if (event.kind === 'player-revived') {
    return {
      id: `event:${event.seq}:${event.kind}`,
      kind: 'revive',
      intensity: 1,
    }
  }

  return null
}

function collectSnapshotAudioCues(
  previousSnapshot: SimulationSnapshot | null | undefined,
  snapshot: SimulationSnapshot,
  downedPlayerIds: ReadonlySet<string>,
): GameAudioCue[] {
  if (
    !previousSnapshot
    || previousSnapshot.matchId !== snapshot.matchId
    || snapshot.snapshotSeq <= previousSnapshot.snapshotSeq
  ) {
    return []
  }

  return [
    ...collectProjectileImpactCues(previousSnapshot, snapshot),
    ...collectDamageCues(previousSnapshot, snapshot, downedPlayerIds),
    ...collectReviveStateCues(previousSnapshot, snapshot),
  ]
}

function collectProjectileImpactCues(
  previousSnapshot: SimulationSnapshot,
  snapshot: SimulationSnapshot,
): GameAudioCue[] {
  const currentProjectileIds = new Set(snapshot.projectiles.map(projectile => projectile.id))

  return previousSnapshot.projectiles
    .filter(projectile => !currentProjectileIds.has(projectile.id))
    .map(projectile => ({
      id: `snapshot:${snapshot.snapshotSeq}:impact:${projectile.id}`,
      kind: 'impact',
      intensity: projectile.kind === 'grenade' ? 1 : 0.7,
    }))
}

function collectDamageCues(
  previousSnapshot: SimulationSnapshot,
  snapshot: SimulationSnapshot,
  downedPlayerIds: ReadonlySet<string>,
): GameAudioCue[] {
  const cues: GameAudioCue[] = []
  const previousPlayers = new Map(previousSnapshot.players.map(player => [player.id, player]))
  const previousEnemies = new Map(previousSnapshot.enemies.map(enemy => [enemy.id, enemy]))
  const previousArenaObjects = new Map(previousSnapshot.arenaObjects.map(arenaObject => [arenaObject.id, arenaObject]))

  for (const player of snapshot.players) {
    const previous = previousPlayers.get(player.id)

    if (previous && player.health < previous.health && player.status !== 'down' && !downedPlayerIds.has(player.id)) {
      cues.push({
        id: `snapshot:${snapshot.snapshotSeq}:hit:player:${player.id}`,
        kind: 'hit',
        intensity: damageCueIntensity(previous.health, player.health, player.maxHealth),
      })
    }
  }

  for (const enemy of snapshot.enemies) {
    const previous = previousEnemies.get(enemy.id)

    if (previous && enemy.health < previous.health && enemy.status !== 'defeated') {
      cues.push({
        id: `snapshot:${snapshot.snapshotSeq}:hit:enemy:${enemy.id}`,
        kind: 'hit',
        intensity: damageCueIntensity(previous.health, enemy.health, enemy.maxHealth),
      })
    }
  }

  for (const arenaObject of snapshot.arenaObjects) {
    const previous = previousArenaObjects.get(arenaObject.id)

    if (previous && arenaObject.health < previous.health && arenaObject.status !== 'destroyed') {
      cues.push({
        id: `snapshot:${snapshot.snapshotSeq}:hit:arena-object:${arenaObject.id}`,
        kind: 'hit',
        intensity: damageCueIntensity(previous.health, arenaObject.health, arenaObject.maxHealth),
      })
    }
  }

  return cues
}

function collectReviveStateCues(
  previousSnapshot: SimulationSnapshot,
  snapshot: SimulationSnapshot,
): GameAudioCue[] {
  const previousPlayers = new Map(previousSnapshot.players.map(player => [player.id, player]))

  return snapshot.players
    .filter(player => previousPlayers.get(player.id)?.status === 'down' && player.status === 'alive')
    .map(player => ({
      id: `snapshot:${snapshot.snapshotSeq}:revive:${player.id}`,
      kind: 'revive',
      intensity: 1,
    }))
}

function weaponCueKind(entityId: string | undefined): GameAudioCueKind {
  if (entityId === 'grenade') {
    return 'weapon-grenade'
  }

  if (entityId === 'shotgun') {
    return 'weapon-shotgun'
  }

  return 'weapon-pistol'
}

function damageCueIntensity(previousHealth: number, currentHealth: number, maxHealth: number): number {
  const damageRatio = (previousHealth - currentHealth) / Math.max(1, maxHealth)

  return clamp(0.45 + damageRatio, 0.45, 1.15)
}

function readBrowserAudioContext(): BrowserAudioContextConstructor | null {
  return (globalThis as typeof globalThis & {
    AudioContext?: BrowserAudioContextConstructor
  }).AudioContext ?? null
}

function readBrowserFetch(): AudioAssetFetch | null {
  return typeof globalThis.fetch === 'function'
    ? (input: string) => globalThis.fetch(input)
    : null
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
