import type { SimulationSnapshot, SimulationVector } from '../../../game/simulation'

const MAX_HOST_PRESENTATION_SMOOTHING_MS = 75

export function applyOnlineHostPresentationSmoothing(
  snapshot: SimulationSnapshot,
  accumulatorMs: number,
): SimulationSnapshot {
  if (snapshot.lifecycle !== 'running') {
    return snapshot
  }

  const seconds = Math.min(Math.max(0, accumulatorMs), MAX_HOST_PRESENTATION_SMOOTHING_MS) / 1000

  if (seconds === 0) {
    return snapshot
  }

  const players = mapMoved(snapshot.players, player =>
    player.status === 'alive' ? advanceByVelocity(player, seconds) : player,
  )
  const enemies = mapMoved(snapshot.enemies, enemy =>
    enemy.status === 'active' ? advanceByVelocity(enemy, seconds) : enemy,
  )
  const projectiles = mapMoved(snapshot.projectiles, projectile =>
    projectile.ageTicks < projectile.lifetimeTicks ? advanceByVelocity(projectile, seconds) : projectile,
  )
  const arenaObjects = mapMoved(snapshot.arenaObjects, arenaObject =>
    arenaObject.status === 'intact' && arenaObject.bodyMode === 'dynamic'
      ? advanceByVelocity(arenaObject, seconds)
      : arenaObject,
  )

  if (
    players === snapshot.players
    && enemies === snapshot.enemies
    && projectiles === snapshot.projectiles
    && arenaObjects === snapshot.arenaObjects
  ) {
    return snapshot
  }

  return {
    ...snapshot,
    players,
    enemies,
    projectiles,
    arenaObjects,
  }
}

function mapMoved<Entity>(
  entities: Entity[],
  mapEntity: (entity: Entity) => Entity,
): Entity[] {
  let moved = false
  const mapped = entities.map((entity) => {
    const nextEntity = mapEntity(entity)

    moved ||= nextEntity !== entity
    return nextEntity
  })

  return moved ? mapped : entities
}

function advanceByVelocity<Entity extends { position: SimulationVector, velocity: SimulationVector }>(
  entity: Entity,
  seconds: number,
): Entity {
  if (!vectorActive(entity.velocity)) {
    return entity
  }

  return {
    ...entity,
    position: {
      x: entity.position.x + entity.velocity.x * seconds,
      y: entity.position.y + entity.velocity.y * seconds,
    },
  }
}

function vectorActive(vector: SimulationVector): boolean {
  return vector.x !== 0 || vector.y !== 0
}
