export type PhysicsCollisionCategory =
  | 'player'
  | 'enemy'
  | 'enemy-hitbox'
  | 'projectile'
  | 'wall'
  | 'breakable'
  | 'barrel'
  | 'debris'

export const PHYSICS_CATEGORY_BITS = {
  player: 1 << 0,
  enemy: 1 << 1,
  'enemy-hitbox': 1 << 7,
  projectile: 1 << 2,
  wall: 1 << 3,
  breakable: 1 << 4,
  barrel: 1 << 5,
  debris: 1 << 6,
} as const satisfies Record<PhysicsCollisionCategory, number>

const SOLID_ARENA_BITS =
  PHYSICS_CATEGORY_BITS.wall
  | PHYSICS_CATEGORY_BITS.breakable
  | PHYSICS_CATEGORY_BITS.barrel
  | PHYSICS_CATEGORY_BITS.debris

export const PHYSICS_COLLISION_MASKS = {
  player: PHYSICS_CATEGORY_BITS.enemy | SOLID_ARENA_BITS,
  enemy: PHYSICS_CATEGORY_BITS.player | PHYSICS_CATEGORY_BITS.projectile | SOLID_ARENA_BITS,
  'enemy-hitbox': PHYSICS_CATEGORY_BITS.projectile,
  projectile:
    PHYSICS_CATEGORY_BITS.enemy
    | PHYSICS_CATEGORY_BITS['enemy-hitbox']
    | PHYSICS_CATEGORY_BITS.wall
    | PHYSICS_CATEGORY_BITS.breakable
    | PHYSICS_CATEGORY_BITS.barrel
    | PHYSICS_CATEGORY_BITS.debris,
  wall:
    PHYSICS_CATEGORY_BITS.player
    | PHYSICS_CATEGORY_BITS.enemy
    | PHYSICS_CATEGORY_BITS.projectile
    | PHYSICS_CATEGORY_BITS.debris,
  breakable:
    PHYSICS_CATEGORY_BITS.player
    | PHYSICS_CATEGORY_BITS.enemy
    | PHYSICS_CATEGORY_BITS.projectile
    | PHYSICS_CATEGORY_BITS.debris,
  barrel:
    PHYSICS_CATEGORY_BITS.player
    | PHYSICS_CATEGORY_BITS.enemy
    | PHYSICS_CATEGORY_BITS.projectile
    | PHYSICS_CATEGORY_BITS.debris,
  debris:
    PHYSICS_CATEGORY_BITS.player
    | PHYSICS_CATEGORY_BITS.enemy
    | PHYSICS_CATEGORY_BITS.projectile
    | SOLID_ARENA_BITS,
} as const satisfies Record<PhysicsCollisionCategory, number>

export function physicsInteractionGroups(category: PhysicsCollisionCategory): number {
  return createInteractionGroups(PHYSICS_CATEGORY_BITS[category], PHYSICS_COLLISION_MASKS[category])
}

export function createInteractionGroups(membership: number, filter: number): number {
  return (membership << 16) | filter
}

export function canCollisionGroupsInteract(left: number, right: number): boolean {
  return ((left >> 16) & right) !== 0 && ((right >> 16) & left) !== 0
}
