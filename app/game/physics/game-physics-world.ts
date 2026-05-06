import type {
  Collider,
  RigidBody,
} from '@dimforge/rapier2d-compat'

import type {
  SimulationArenaObjectKind,
  SimulationArenaObjectState,
  SimulationEntityType,
  SimulationPlayerId,
  SimulationVector,
} from '../simulation/types'
import {
  physicsInteractionGroups,
  type PhysicsCollisionCategory,
} from './collision'
import type { RapierPhysicsModule } from './rapier'

export type PhysicsEntityType = Exclude<SimulationEntityType, 'pickup'>

export interface PhysicsEntityRef {
  entityType: PhysicsEntityType
  entityId: string
  category: PhysicsCollisionCategory
}

export interface PhysicsCollision {
  left: PhysicsEntityRef
  right: PhysicsEntityRef
}

interface PhysicsBodyBinding {
  body: RigidBody
  colliders: Collider[]
}

interface PhysicsColliderBinding {
  collider: Collider
  ref: PhysicsEntityRef
}

const PLAYER_RADIUS = 0.35
const ENEMY_RADIUS = 0.35
const ENEMY_PROJECTILE_HITBOX_RADIUS = 0.52
const PROJECTILE_RADIUS = 0.08

export class GamePhysicsWorld {
  private colliderRefs = new Map<number, PhysicsEntityRef>()
  private bodies = new Map<string, PhysicsBodyBinding>()
  private eventQueue: InstanceType<RapierPhysicsModule['EventQueue']>
  private world: InstanceType<RapierPhysicsModule['World']>

  constructor(
    private readonly rapier: RapierPhysicsModule,
    private readonly fixedDeltaSeconds: number,
  ) {
    this.world = this.createWorld()
    this.eventQueue = new rapier.EventQueue(true)
  }

  reset(): void {
    this.world.free()
    this.eventQueue.free()
    this.colliderRefs = new Map()
    this.bodies = new Map()
    this.world = this.createWorld()
    this.eventQueue = new this.rapier.EventQueue(true)
  }

  free(): void {
    this.world.free()
    this.eventQueue.free()
    this.colliderRefs.clear()
    this.bodies.clear()
  }

  registerPlayer(playerId: SimulationPlayerId, position: SimulationVector): void {
    this.registerCircle('player', playerId, 'player', position, PLAYER_RADIUS, 'dynamic')
  }

  registerEnemy(enemyId: string, position: SimulationVector): void {
    this.registerCircle('enemy', enemyId, 'enemy', position, ENEMY_RADIUS, 'dynamic', false, [
      { category: 'enemy-hitbox', radius: ENEMY_PROJECTILE_HITBOX_RADIUS },
    ])
  }

  registerProjectile(projectileId: string, position: SimulationVector): void {
    this.registerCircle('projectile', projectileId, 'projectile', position, PROJECTILE_RADIUS, 'dynamic', true)
  }

  registerArenaObject(arenaObject: SimulationArenaObjectState): void {
    const category = arenaObjectCategory(arenaObject.kind)

    if (!category) {
      return
    }

    const body = arenaObject.bodyMode === 'dynamic'
      ? this.rapier.RigidBodyDesc.dynamic()
          .setTranslation(arenaObject.position.x, arenaObject.position.y)
          .lockRotations()
          .setGravityScale(0)
          .setLinearDamping(4)
      : this.rapier.RigidBodyDesc.fixed().setTranslation(arenaObject.position.x, arenaObject.position.y)
    const rigidBody = this.world.createRigidBody(body)
    const collider = this.world.createCollider(
      this.rapier.ColliderDesc
        .cuboid(arenaObject.size.x / 2, arenaObject.size.y / 2)
        .setCollisionGroups(physicsInteractionGroups(category))
        .setActiveEvents(this.rapier.ActiveEvents.COLLISION_EVENTS),
      rigidBody,
    )

    this.bindBody(rigidBody, [{
      collider,
      ref: {
        entityType: 'arena-object',
        entityId: arenaObject.id,
        category,
      },
    }])
  }

  removeEntity(entityType: PhysicsEntityType, entityId: string): void {
    const binding = this.bodies.get(entityKey(entityType, entityId))

    if (!binding) {
      return
    }

    for (const collider of binding.colliders) {
      this.colliderRefs.delete(collider.handle)
    }
    this.world.removeRigidBody(binding.body)
    this.bodies.delete(entityKey(entityType, entityId))
  }

  setVelocity(entityType: PhysicsEntityType, entityId: string, velocity: SimulationVector): void {
    this.bodies.get(entityKey(entityType, entityId))?.body.setLinvel(velocity, true)
  }

  setPosition(entityType: PhysicsEntityType, entityId: string, position: SimulationVector): void {
    this.bodies.get(entityKey(entityType, entityId))?.body.setTranslation(position, true)
  }

  bodyState(entityType: PhysicsEntityType, entityId: string): { position: SimulationVector, velocity: SimulationVector } | null {
    const body = this.bodies.get(entityKey(entityType, entityId))?.body

    if (!body) {
      return null
    }

    const position = body.translation()
    const velocity = body.linvel()

    return {
      position: { x: position.x, y: position.y },
      velocity: { x: velocity.x, y: velocity.y },
    }
  }

  step(): PhysicsCollision[] {
    const collisions: PhysicsCollision[] = []

    this.world.step(this.eventQueue)
    this.eventQueue.drainCollisionEvents((leftHandle, rightHandle, started) => {
      if (!started) {
        return
      }

      const left = this.colliderRefs.get(leftHandle)
      const right = this.colliderRefs.get(rightHandle)

      if (left && right) {
        collisions.push({ left, right })
      }
    })

    return collisions
  }

  private createWorld(): InstanceType<RapierPhysicsModule['World']> {
    const world = new this.rapier.World({ x: 0, y: 0 })
    world.timestep = this.fixedDeltaSeconds

    return world
  }

  private registerCircle(
    entityType: PhysicsEntityType,
    entityId: string,
    category: PhysicsCollisionCategory,
    position: SimulationVector,
    radius: number,
    bodyMode: 'dynamic' | 'fixed',
    sensor = false,
    additionalColliders: Array<{ category: PhysicsCollisionCategory, radius: number }> = [],
  ): void {
    const body = bodyMode === 'dynamic'
      ? this.rapier.RigidBodyDesc.dynamic()
          .setTranslation(position.x, position.y)
          .lockRotations()
          .setGravityScale(0)
          .setLinearDamping(0)
          .setCcdEnabled(true)
      : this.rapier.RigidBodyDesc.fixed().setTranslation(position.x, position.y)
    const rigidBody = this.world.createRigidBody(body)
    const collider = this.world.createCollider(
      this.rapier.ColliderDesc
        .ball(radius)
        .setSensor(sensor)
        .setCollisionGroups(physicsInteractionGroups(category))
        .setActiveEvents(this.rapier.ActiveEvents.COLLISION_EVENTS),
      rigidBody,
    )
    const colliders: PhysicsColliderBinding[] = [{
      collider,
      ref: {
        entityType,
        entityId,
        category,
      },
    }]

    for (const additionalCollider of additionalColliders) {
      const hitboxCollider = this.world.createCollider(
        this.rapier.ColliderDesc
          .ball(additionalCollider.radius)
          .setCollisionGroups(physicsInteractionGroups(additionalCollider.category))
          .setActiveEvents(this.rapier.ActiveEvents.COLLISION_EVENTS),
        rigidBody,
      )

      colliders.push({
        collider: hitboxCollider,
        ref: {
          entityType,
          entityId,
          category: additionalCollider.category,
        },
      })
    }

    this.bindBody(rigidBody, colliders)
  }

  private bindBody(body: RigidBody, colliders: PhysicsColliderBinding[]): void {
    const firstRef = colliders[0]!.ref

    this.bodies.set(entityKey(firstRef.entityType, firstRef.entityId), {
      body,
      colliders: colliders.map(({ collider }) => collider),
    })
    for (const { collider, ref } of colliders) {
      this.colliderRefs.set(collider.handle, ref)
    }
  }
}

function arenaObjectCategory(kind: SimulationArenaObjectKind): PhysicsCollisionCategory | null {
  switch (kind) {
    case 'wall':
      return 'wall'
    case 'crate':
      return 'breakable'
    case 'barrel':
      return 'barrel'
    case 'debris':
      return 'debris'
    case 'entrance':
    case 'spawn':
      return null
  }
}

function entityKey(entityType: PhysicsEntityType, entityId: string): string {
  return `${entityType}:${entityId}`
}
