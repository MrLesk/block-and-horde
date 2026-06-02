import type { GuestPeerSessionSnapshot, GuestPredictionInput } from '../../../game/multiplayer/session'
import type {
  SimulationHealthSnapshot,
  SimulationMatchState,
  SimulationPlayerWeaponInventory,
  SimulationPlayerWeaponState,
  SimulationProjectileKind,
  SimulationProjectileState,
  SimulationSnapshot,
  SimulationVector,
  SimulationWeaponKind,
  SimulationWeaponSwitchIntent,
  SimulationWaveState,
} from '../../../game/simulation'

const MAX_PRESENTATION_PREDICTION_MS = 300
const SIMULATION_TICK_RATE = 60

type HostSnapshot = NonNullable<GuestPeerSessionSnapshot['render']['currentSnapshot']>

interface PredictedProjectileWeaponDefinition {
  kind: SimulationProjectileKind
  speed: number
  lifetimeTicks: number
  spawnForwardOffset: number
  damage: number
  knockbackImpulse: number
  blastRadius: number | null
}

interface GuestPresentationPrediction {
  position: SimulationVector
  movement: SimulationVector
  aimDirection: SimulationVector
  firing: boolean
  currentWeapon: SimulationWeaponKind
  weapons: SimulationPlayerWeaponInventory
  projectiles: SimulationProjectileState[]
}

const PREDICTED_PROJECTILE_WEAPONS: Partial<Record<SimulationWeaponKind, PredictedProjectileWeaponDefinition>> = {
  pistol: {
    kind: 'pistol-round',
    speed: 18,
    lifetimeTicks: 45,
    spawnForwardOffset: 0.45,
    damage: 20,
    knockbackImpulse: 22,
    blastRadius: null,
  },
  shotgun: {
    kind: 'shotgun-pellet',
    speed: 14,
    lifetimeTicks: 18,
    spawnForwardOffset: 0.52,
    damage: 16,
    knockbackImpulse: 42,
    blastRadius: null,
  },
  grenade: {
    kind: 'grenade',
    speed: 8,
    lifetimeTicks: 90,
    spawnForwardOffset: 0.58,
    damage: 80,
    knockbackImpulse: 120,
    blastRadius: 3,
  },
}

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

  const players = snapshot.players.slice()
  const basePlayer = players[playerIndex]

  if (!basePlayer) {
    return snapshot
  }

  const lastAppliedInputSeq = snapshot.inputSeqByPlayer[playerId] ?? basePlayer.lastInputSeq
  const unacknowledgedInputs = pendingInputs.filter(input => input.inputSeq > lastAppliedInputSeq)
  const latestUnacknowledgedInput = unacknowledgedInputs[unacknowledgedInputs.length - 1]

  if (!latestUnacknowledgedInput) {
    return snapshot
  }

  const player: SimulationSnapshot['players'][number] = { ...basePlayer }

  players[playerIndex] = player

  const alive = player.status === 'alive'
  const prediction = alive
    ? predictGuestPresentation(snapshot, player, unacknowledgedInputs, elapsedSinceSnapshotMs)
    : null
  const movement = prediction?.movement ?? { x: 0, y: 0 }
  const velocity = prediction
    ? {
        x: movement.x * player.movementSpeed,
        y: movement.y * player.movementSpeed,
      }
    : { x: 0, y: 0 }

  player.movementIntent = movement
  player.velocity = velocity
  player.firing = prediction?.firing ?? false

  if (prediction) {
    player.position = prediction.position
    player.aimDirection = prediction.aimDirection
    player.currentWeapon = prediction.currentWeapon
    player.weapons = prediction.weapons
  }

  const predictedProjectiles = prediction?.projectiles ?? []

  if (predictedProjectiles.length === 0) {
    return {
      ...snapshot,
      players,
    }
  }

  return {
    ...snapshot,
    players,
    projectiles: [
      ...snapshot.projectiles,
      ...predictedProjectiles,
    ],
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

function predictGuestPresentation(
  snapshot: SimulationSnapshot,
  player: SimulationSnapshot['players'][number],
  pendingInputs: readonly GuestPredictionInput[],
  elapsedSinceSnapshotMs: number,
): GuestPresentationPrediction {
  const weapons = cloneWeapons(player.weapons)
  let currentWeapon = player.currentWeapon
  let position = { ...player.position }
  let movement = { ...player.movementIntent }
  let aimDirection = { ...player.aimDirection }
  const projectiles: SimulationProjectileState[] = []
  const replayTickCount = predictedReplayTickCount(pendingInputs.length, elapsedSinceSnapshotMs)
  const firstActualInputIndex = Math.max(0, pendingInputs.length - replayTickCount)
  const latestInput = pendingInputs[pendingInputs.length - 1]

  if (!latestInput) {
    return {
      position,
      movement,
      aimDirection,
      firing: false,
      currentWeapon,
      weapons,
      projectiles,
    }
  }

  for (let replayIndex = 0; replayIndex < replayTickCount; replayIndex += 1) {
    const inputIndex = firstActualInputIndex + replayIndex
    const actualInput = inputIndex < pendingInputs.length
    const input = actualInput ? pendingInputs[inputIndex]! : latestInput

    if (actualInput) {
      currentWeapon = applyPredictedWeaponSwitch(weapons, currentWeapon, input.switchWeapon)
    }
    decrementPredictedCooldowns(weapons)

    movement = normalizeVector(input.move)
    const aim = normalizeVector(input.aim)
    if (vectorActive(aim)) {
      aimDirection = aim
    } else if (vectorActive(movement)) {
      aimDirection = movement
    }

    if (actualInput && input.fire) {
      const weapon = weapons[currentWeapon]

      const projectileDefinition = PREDICTED_PROJECTILE_WEAPONS[currentWeapon]

      if (projectileDefinition && weapon.available && weapon.cooldownTicksRemaining <= 0 && weapon.ammo !== 0) {
        if (weapon.ammo !== null) {
          weapon.ammo = Math.max(0, weapon.ammo - 1)
        }
        weapon.cooldownTicksRemaining = snapshot.weaponDefinitions[currentWeapon].cooldownTicks
        projectiles.push(...createPredictedProjectiles(
          snapshot,
          {
            ...player,
            position,
            aimDirection,
            currentWeapon,
            weapons,
          },
          input,
          currentWeapon,
          replayTickCount - replayIndex,
        ))
      }
    }

    if (vectorActive(movement)) {
      position = addVectors(position, scaleVector(movement, player.movementSpeed / SIMULATION_TICK_RATE))
    }
  }

  return {
    position,
    movement,
    aimDirection,
    firing: latestInput.fire,
    currentWeapon,
    weapons,
    projectiles,
  }
}

function createPredictedProjectiles(
  snapshot: SimulationSnapshot,
  player: SimulationSnapshot['players'][number],
  input: GuestPredictionInput,
  weaponKind: SimulationWeaponKind,
  ageTicks: number,
): SimulationProjectileState[] {
  const definition = snapshot.weaponDefinitions[weaponKind]
  const projectileDefinition = PREDICTED_PROJECTILE_WEAPONS[weaponKind]

  if (!projectileDefinition) {
    return []
  }

  const projectileAgeTicks = clamp(ageTicks, 1, projectileDefinition.lifetimeTicks)
  const aim = predictedProjectileDirection(input, player)
  const spawnPosition = addVectors(
    player.position,
    scaleVector(aim, projectileDefinition.spawnForwardOffset),
  )

  return (definition.spreadAngles.length > 0 ? definition.spreadAngles : [0]).map((spreadAngle, index) => {
    const direction = rotateVector(aim, spreadAngle)
    const velocity = scaleVector(direction, projectileDefinition.speed)

    return {
      id: `prediction:${player.id}:${input.inputSeq}:${weaponKind}:${index + 1}`,
      kind: projectileDefinition.kind,
      ownerPlayerId: player.id,
      position: addVectors(spawnPosition, scaleVector(velocity, projectileAgeTicks / SIMULATION_TICK_RATE)),
      velocity,
      damage: projectileDefinition.damage,
      knockbackImpulse: projectileDefinition.knockbackImpulse,
      blastRadius: projectileDefinition.blastRadius,
      ageTicks: projectileAgeTicks,
      lifetimeTicks: projectileDefinition.lifetimeTicks,
    }
  })
}

function predictedReplayTickCount(pendingInputCount: number, elapsedSinceSnapshotMs: number): number {
  const elapsedTicks = Math.round(Math.max(0, elapsedSinceSnapshotMs) * SIMULATION_TICK_RATE / 1000)
  const maxTicks = Math.max(1, Math.round(MAX_PRESENTATION_PREDICTION_MS * SIMULATION_TICK_RATE / 1000))

  return Math.min(maxTicks, Math.max(1, pendingInputCount, elapsedTicks))
}

function predictedProjectileDirection(
  input: GuestPredictionInput,
  player: SimulationSnapshot['players'][number],
): SimulationVector {
  const aim = normalizeVector(input.aim)
  if (vectorActive(aim)) {
    return aim
  }

  const movement = normalizeVector(input.move)
  if (vectorActive(movement)) {
    return movement
  }

  return player.aimDirection
}

function cloneWeapons(weapons: SimulationPlayerWeaponInventory): SimulationPlayerWeaponInventory {
  return {
    pistol: cloneWeapon(weapons.pistol),
    shotgun: cloneWeapon(weapons.shotgun),
    grenade: cloneWeapon(weapons.grenade),
    wall: cloneWeapon(weapons.wall),
    barrel: cloneWeapon(weapons.barrel),
  }
}

function cloneWeapon(weapon: SimulationPlayerWeaponState): SimulationPlayerWeaponState {
  return {
    available: weapon.available,
    ammo: weapon.ammo,
    cooldownTicksRemaining: weapon.cooldownTicksRemaining,
  }
}

function applyPredictedWeaponSwitch(
  weapons: SimulationPlayerWeaponInventory,
  currentWeapon: SimulationWeaponKind,
  switchWeapon: SimulationWeaponSwitchIntent,
): SimulationWeaponKind {
  if (switchWeapon === 'next' || switchWeapon === 'previous') {
    return adjacentAvailableWeapon(weapons, currentWeapon, switchWeapon === 'next' ? 1 : -1)
      ?? currentWeapon
  }

  if (switchWeapon !== 'none' && weapons[switchWeapon]?.available) {
    return switchWeapon
  }

  return currentWeapon
}

function adjacentAvailableWeapon(
  weapons: SimulationPlayerWeaponInventory,
  currentWeapon: SimulationWeaponKind,
  direction: 1 | -1,
): SimulationWeaponKind | null {
  const weaponOrder: SimulationWeaponKind[] = ['pistol', 'shotgun', 'grenade', 'wall', 'barrel']
  const currentIndex = Math.max(0, weaponOrder.indexOf(currentWeapon))

  for (let offset = 1; offset <= weaponOrder.length; offset += 1) {
    const index = (currentIndex + direction * offset + weaponOrder.length) % weaponOrder.length
    const weapon = weaponOrder[index]

    if (weapon && weapons[weapon].available) {
      return weapon
    }
  }

  return null
}

function decrementPredictedCooldowns(weapons: SimulationPlayerWeaponInventory): void {
  decrementPredictedCooldown(weapons.pistol)
  decrementPredictedCooldown(weapons.shotgun)
  decrementPredictedCooldown(weapons.grenade)
  decrementPredictedCooldown(weapons.wall)
  decrementPredictedCooldown(weapons.barrel)
}

function decrementPredictedCooldown(weapon: SimulationPlayerWeaponState): void {
  weapon.cooldownTicksRemaining = Math.max(0, weapon.cooldownTicksRemaining - 1)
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

function addVectors(left: SimulationVector, right: SimulationVector): SimulationVector {
  return {
    x: left.x + right.x,
    y: left.y + right.y,
  }
}

function scaleVector(vector: SimulationVector, scale: number): SimulationVector {
  return {
    x: vector.x * scale,
    y: vector.y * scale,
  }
}

function rotateVector(vector: SimulationVector, radians: number): SimulationVector {
  const sin = Math.sin(radians)
  const cos = Math.cos(radians)

  return {
    x: vector.x * cos - vector.y * sin,
    y: vector.x * sin + vector.y * cos,
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
