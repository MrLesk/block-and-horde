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

interface GainNodeLike extends AudioNodeLike {
  gain: AudioParamLike
}

interface OscillatorNodeLike extends AudioNodeLike {
  frequency: AudioParamLike
  type: OscillatorType
  start(when?: number): void
  stop(when?: number): void
}

export interface BrowserAudioContextLike {
  readonly currentTime: number
  readonly destination: AudioNodeLike
  readonly state: AudioContextState
  close(): Promise<void>
  createGain(): GainNodeLike
  createOscillator(): OscillatorNodeLike
  resume(): Promise<void>
}

export type BrowserAudioContextConstructor = new () => BrowserAudioContextLike

export interface GameAudioRuntimeOptions {
  AudioContext?: BrowserAudioContextConstructor | null
}

interface CueProfile {
  durationMs: number
  endFrequency: number
  frequency: number
  gain: number
  oscillator: OscillatorType
}

const cueProfiles: Record<GameAudioCueKind, CueProfile> = {
  explosion: { durationMs: 420, endFrequency: 54, frequency: 96, gain: 0.42, oscillator: 'sawtooth' },
  hit: { durationMs: 120, endFrequency: 120, frequency: 190, gain: 0.22, oscillator: 'triangle' },
  impact: { durationMs: 90, endFrequency: 170, frequency: 340, gain: 0.2, oscillator: 'square' },
  pickup: { durationMs: 150, endFrequency: 980, frequency: 620, gain: 0.18, oscillator: 'sine' },
  'player-downed': { durationMs: 360, endFrequency: 110, frequency: 220, gain: 0.32, oscillator: 'triangle' },
  revive: { durationMs: 280, endFrequency: 760, frequency: 320, gain: 0.22, oscillator: 'sine' },
  'wave-clear': { durationMs: 360, endFrequency: 740, frequency: 370, gain: 0.24, oscillator: 'triangle' },
  'wave-start': { durationMs: 320, endFrequency: 130, frequency: 260, gain: 0.26, oscillator: 'sawtooth' },
  'weapon-grenade': { durationMs: 150, endFrequency: 92, frequency: 150, gain: 0.28, oscillator: 'sawtooth' },
  'weapon-pistol': { durationMs: 80, endFrequency: 220, frequency: 460, gain: 0.2, oscillator: 'square' },
  'weapon-shotgun': { durationMs: 130, endFrequency: 130, frequency: 280, gain: 0.3, oscillator: 'sawtooth' },
}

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
  private context: BrowserAudioContextLike | null = null
  private disposed = false
  private masterGain: GainNodeLike | null = null
  private readonly nextCueAtMs = new Map<GameAudioCueKind, number>()

  constructor(options: GameAudioRuntimeOptions = {}) {
    this.AudioContext = options.AudioContext === undefined
      ? readBrowserAudioContext()
      : options.AudioContext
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
        this.playCue(cue)
        this.nextCueAtMs.set(cue.kind, nowMs + cueCooldownMs[cue.kind])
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

  private playCue(cue: GameAudioCue): void {
    if (!this.context || !this.masterGain) {
      return
    }

    const profile = cueProfiles[cue.kind]
    const start = this.context.currentTime
    const duration = profile.durationMs / 1000
    const gain = this.context.createGain()
    const oscillator = this.context.createOscillator()
    const volume = profile.gain * clamp(cue.intensity, 0.15, 1.35)

    oscillator.type = profile.oscillator
    oscillator.frequency.setValueAtTime(profile.frequency, start)
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, profile.endFrequency), start + duration)

    gain.gain.setValueAtTime(volume, start)
    gain.gain.linearRampToValueAtTime(0.001, start + duration)
    gain.connect(this.masterGain)

    oscillator.connect(gain)
    oscillator.start(start)
    oscillator.stop(start + duration)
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

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
