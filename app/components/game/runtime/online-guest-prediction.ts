import type { GuestPeerSessionSnapshot, GuestPredictionInput } from '../../../game/multiplayer/session'
import type {
  SimulationHealthSnapshot,
  SimulationMatchState,
  SimulationSnapshot,
  SimulationVector,
  SimulationWaveState,
} from '../../../game/simulation'

const MAX_PRESENTATION_PREDICTION_MS = 75

type HostSnapshot = NonNullable<GuestPeerSessionSnapshot['render']['currentSnapshot']>

export interface OnlineGuestPresentationSnapshotState {
  authoritativeSnapshot: SimulationSnapshot | null
  previousSnapshot: SimulationSnapshot | null
  lastHostSnapshotSeq: number | null
  lastHostSnapshotReceivedAtMs: number
}

export function resolveOnlineGuestPresentationSnapshots(
  peer: GuestPeerSessionSnapshot | null,
  fallbackSnapshot: SimulationSnapshot | null,
  lastHostSnapshotSeq: number | null,
  lastHostSnapshotReceivedAtMs: number,
  nowMs: number,
): OnlineGuestPresentationSnapshotState {
  const hostSnapshot = peer?.render.currentSnapshot

  if (!hostSnapshot) {
    return {
      authoritativeSnapshot: fallbackSnapshot,
      previousSnapshot: null,
      lastHostSnapshotSeq,
      lastHostSnapshotReceivedAtMs,
    }
  }

  const snapshotChanged = hostSnapshot.snapshotSeq !== lastHostSnapshotSeq

  return {
    authoritativeSnapshot: simulationSnapshotFromHostSnapshot(hostSnapshot),
    previousSnapshot: peer.render.previousSnapshot
      ? simulationSnapshotFromHostSnapshot(peer.render.previousSnapshot)
      : null,
    lastHostSnapshotSeq: hostSnapshot.snapshotSeq,
    lastHostSnapshotReceivedAtMs: snapshotChanged ? nowMs : lastHostSnapshotReceivedAtMs,
  }
}

export function applyOnlineGuestPresentationPrediction(
  snapshot: SimulationSnapshot,
  playerId: string,
  pendingInputs: readonly GuestPredictionInput[],
  elapsedSinceSnapshotMs: number,
): SimulationSnapshot {
  if (snapshot.lifecycle !== 'running' || pendingInputs.length === 0) {
    return snapshot
  }

  const playerIndex = snapshot.players.findIndex(player => player.id === playerId)

  if (playerIndex === -1) {
    return snapshot
  }

  const latestInput = pendingInputs[pendingInputs.length - 1]

  if (!latestInput) {
    return snapshot
  }

  const players = snapshot.players.slice()
  const basePlayer = players[playerIndex]

  if (!basePlayer) {
    return snapshot
  }

  const predictedSeconds = Math.min(
    Math.max(0, elapsedSinceSnapshotMs),
    MAX_PRESENTATION_PREDICTION_MS,
  ) / 1000
  const player: SimulationSnapshot['players'][number] = { ...basePlayer }

  players[playerIndex] = player

  const movement = normalizeVector(latestInput.move)
  const aim = normalizeVector(latestInput.aim)
  const alive = player.status === 'alive'
  const velocity = alive
    ? {
        x: movement.x * player.movementSpeed,
        y: movement.y * player.movementSpeed,
      }
    : { x: 0, y: 0 }

  player.movementIntent = alive ? movement : { x: 0, y: 0 }
  player.velocity = velocity
  player.firing = alive && latestInput.fire

  if (vectorActive(aim)) {
    player.aimDirection = aim
  } else if (vectorActive(movement)) {
    player.aimDirection = movement
  }

  if (alive) {
    player.position = {
      x: player.position.x + velocity.x * predictedSeconds,
      y: player.position.y + velocity.y * predictedSeconds,
    }
  }

  return {
    ...snapshot,
    players,
  }
}

export function interpolateOnlineGuestPresentationSnapshot(
  previousSnapshot: SimulationSnapshot | null,
  currentSnapshot: SimulationSnapshot,
  interpolationAlpha: number,
): SimulationSnapshot {
  if (!previousSnapshot || currentSnapshot.lifecycle !== 'running') {
    return currentSnapshot
  }

  const alpha = clamp(interpolationAlpha, 0, 1)

  if (alpha >= 1) {
    return currentSnapshot
  }

  return {
    ...currentSnapshot,
    players: interpolateById(previousSnapshot.players, currentSnapshot.players, alpha, interpolatePlayer),
    enemies: interpolateById(previousSnapshot.enemies, currentSnapshot.enemies, alpha, interpolateEnemy),
    projectiles: interpolateById(previousSnapshot.projectiles, currentSnapshot.projectiles, alpha, interpolateProjectile),
    arenaObjects: interpolateById(previousSnapshot.arenaObjects, currentSnapshot.arenaObjects, alpha, interpolateArenaObject),
  }
}

export function simulationSnapshotFromHostSnapshot(snapshot: HostSnapshot): SimulationSnapshot {
  const lifecycle = lifecycleFromPhase(snapshot.phase)
  const tickRate = 60
  const match = matchStateFromHostSnapshot(snapshot, lifecycle)

  return {
    matchId: snapshot.matchId,
    snapshotSeq: snapshot.snapshotSeq,
    tick: snapshot.hostTick,
    tickRate,
    lifecycle,
    health: emptyHealthSnapshot(),
    weaponDefinitions: snapshot.weaponDefinitions,
    inputSeqByPlayer: snapshot.lastAppliedInputSeq,
    match,
    players: snapshot.entities.players as SimulationSnapshot['players'],
    enemies: snapshot.entities.enemies as SimulationSnapshot['enemies'],
    arenaObjects: snapshot.entities.arenaObjects as SimulationSnapshot['arenaObjects'],
    projectiles: snapshot.entities.projectiles as SimulationSnapshot['projectiles'],
    pickups: snapshot.entities.pickups as SimulationSnapshot['pickups'],
  }
}

function matchStateFromHostSnapshot(
  snapshot: HostSnapshot,
  lifecycle: SimulationSnapshot['lifecycle'],
): SimulationMatchState {
  const waveState: SimulationWaveState = {
    wave: snapshot.wave,
    phase: lifecycle === 'ended' ? 'failed' : 'spawning',
    budget: snapshot.entities.enemies.length,
    spawned: snapshot.entities.enemies.length,
    defeated: 0,
    activeEnemyCap: Math.max(1, snapshot.entities.enemies.length),
    spawnEveryTicks: 0,
    nextSpawnTick: null,
    intermissionTicksRemaining: 0,
    entranceIndex: 0,
    entrances: [],
  }

  return {
    id: snapshot.matchId,
    lifecycle,
    wave: snapshot.wave,
    waveState,
    score: snapshot.score,
    enemyDefeatCount: 0,
    startedAtTick: 0,
    pausedAtTick: lifecycle === 'paused' ? snapshot.hostTick : null,
    endedAtTick: lifecycle === 'ended' ? snapshot.hostTick : null,
    result: null,
  }
}

function emptyHealthSnapshot(): SimulationHealthSnapshot {
  return {
    metrics: {
      averageTickDurationMs: 0,
      worstTickDurationMs: 0,
      renderFrameRate: null,
      dynamicBodyCount: 0,
      activeEnemyCount: 0,
      projectileCount: 0,
      gameplayDebrisCount: 0,
      peerCount: 0,
      outboundSnapshotRate: 0,
      lastOutboundSnapshotBytes: 0,
    },
    issues: [],
  }
}

function lifecycleFromPhase(phase: HostSnapshot['phase']): SimulationSnapshot['lifecycle'] {
  switch (phase) {
    case 'paused':
      return 'paused'
    case 'ended':
      return 'ended'
    case 'playing':
      return 'running'
  }
}

function interpolateById<Entity extends { id: string }>(
  previousEntities: readonly Entity[],
  currentEntities: readonly Entity[],
  alpha: number,
  interpolate: (previousEntity: Entity, currentEntity: Entity, alpha: number) => Entity,
): Entity[] {
  const previousById = new Map(previousEntities.map(entity => [entity.id, entity]))

  return currentEntities.map((currentEntity) => {
    const previousEntity = previousById.get(currentEntity.id)

    return previousEntity ? interpolate(previousEntity, currentEntity, alpha) : currentEntity
  })
}

function interpolatePlayer(
  previousPlayer: SimulationSnapshot['players'][number],
  currentPlayer: SimulationSnapshot['players'][number],
  alpha: number,
): SimulationSnapshot['players'][number] {
  return {
    ...currentPlayer,
    position: interpolateVector(previousPlayer.position, currentPlayer.position, alpha),
    velocity: interpolateVector(previousPlayer.velocity, currentPlayer.velocity, alpha),
    knockbackVelocity: interpolateVector(previousPlayer.knockbackVelocity, currentPlayer.knockbackVelocity, alpha),
  }
}

function interpolateEnemy(
  previousEnemy: SimulationSnapshot['enemies'][number],
  currentEnemy: SimulationSnapshot['enemies'][number],
  alpha: number,
): SimulationSnapshot['enemies'][number] {
  return {
    ...currentEnemy,
    position: interpolateVector(previousEnemy.position, currentEnemy.position, alpha),
    velocity: interpolateVector(previousEnemy.velocity, currentEnemy.velocity, alpha),
    knockbackVelocity: interpolateVector(previousEnemy.knockbackVelocity, currentEnemy.knockbackVelocity, alpha),
  }
}

function interpolateProjectile(
  previousProjectile: SimulationSnapshot['projectiles'][number],
  currentProjectile: SimulationSnapshot['projectiles'][number],
  alpha: number,
): SimulationSnapshot['projectiles'][number] {
  return {
    ...currentProjectile,
    position: interpolateVector(previousProjectile.position, currentProjectile.position, alpha),
    velocity: interpolateVector(previousProjectile.velocity, currentProjectile.velocity, alpha),
  }
}

function interpolateArenaObject(
  previousArenaObject: SimulationSnapshot['arenaObjects'][number],
  currentArenaObject: SimulationSnapshot['arenaObjects'][number],
  alpha: number,
): SimulationSnapshot['arenaObjects'][number] {
  return {
    ...currentArenaObject,
    position: interpolateVector(previousArenaObject.position, currentArenaObject.position, alpha),
    velocity: interpolateVector(previousArenaObject.velocity, currentArenaObject.velocity, alpha),
    knockbackVelocity: interpolateVector(previousArenaObject.knockbackVelocity, currentArenaObject.knockbackVelocity, alpha),
  }
}

function normalizeVector(vector: SimulationVector): SimulationVector {
  const length = Math.hypot(vector.x, vector.y)

  if (length <= Number.EPSILON) {
    return { x: 0, y: 0 }
  }

  return {
    x: vector.x / length,
    y: vector.y / length,
  }
}

function vectorActive(vector: SimulationVector): boolean {
  return vector.x !== 0 || vector.y !== 0
}

function interpolateVector(
  previousVector: SimulationVector,
  currentVector: SimulationVector,
  alpha: number,
): SimulationVector {
  return {
    x: previousVector.x + (currentVector.x - previousVector.x) * alpha,
    y: previousVector.y + (currentVector.y - previousVector.y) * alpha,
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
