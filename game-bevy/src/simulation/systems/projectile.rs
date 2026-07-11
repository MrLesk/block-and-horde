use bevy_ecs::{entity::Entity, world::World};

use super::super::{
    collision::arena_object_box,
    combat::{damage_arena_object, damage_enemy, DamageSource},
    components::{ArenaObject, Enemy, Projectile, Spatial},
    contracts::{ArenaObjectStatus, EnemyStatus, StableId},
    definitions::{ARENA_HALF_EXTENT, PROJECTILE_RADIUS},
    geometry::circle_materially_overlaps_box,
    state::{despawn_stable_entity, sorted_entities_with, EntityRegistry},
};

enum ProjectileHit {
    Enemy(StableId, Entity),
    ArenaObject(StableId, Entity),
}

pub(super) fn projectile_system(world: &mut World) {
    for (projectile_id, projectile_entity) in sorted_entities_with::<Projectile>(world) {
        let Some(projectile) = world.get::<Projectile>(projectile_entity).cloned() else {
            continue;
        };
        if let Some(mut projectile_state) = world.get_mut::<Projectile>(projectile_entity) {
            projectile_state.lifetime_ticks_remaining =
                projectile_state.lifetime_ticks_remaining.saturating_sub(1);
        }
        let Some(previous_position) = world
            .get::<Spatial>(projectile_entity)
            .map(|spatial| spatial.position)
        else {
            continue;
        };
        let position = previous_position.offset(projectile.direction, projectile.speed_per_tick);
        if let Some(mut spatial) = world.get_mut::<Spatial>(projectile_entity) {
            spatial.position = position;
        }

        let expired = world
            .get::<Projectile>(projectile_entity)
            .is_none_or(|state| state.lifetime_ticks_remaining == 0);
        let outside = position.x.abs() > ARENA_HALF_EXTENT || position.y.abs() > ARENA_HALF_EXTENT;
        if expired || outside {
            despawn_stable_entity(world, projectile_id, projectile_entity);
            continue;
        }

        let hit = world.resource::<EntityRegistry>().entities.iter().find_map(
            |(target_id, target_entity)| {
                if let Some(enemy) = world.get::<Enemy>(*target_entity) {
                    if enemy.status != EnemyStatus::Active {
                        return None;
                    }
                    let spatial = world.get::<Spatial>(*target_entity)?;
                    return super::super::geometry::circles_materially_overlap(
                        position,
                        PROJECTILE_RADIUS,
                        spatial.position,
                        spatial.radius,
                    )
                    .then_some(ProjectileHit::Enemy(*target_id, *target_entity));
                }
                let object = world.get::<ArenaObject>(*target_entity)?;
                if object.status != ArenaObjectStatus::Active || !object.solid {
                    return None;
                }
                let spatial = world.get::<Spatial>(*target_entity)?;
                circle_materially_overlaps_box(
                    position,
                    PROJECTILE_RADIUS,
                    arena_object_box(spatial, object),
                )
                .then_some(ProjectileHit::ArenaObject(*target_id, *target_entity))
            },
        );
        let Some(hit) = hit else {
            continue;
        };

        let source = DamageSource {
            stable_id: projectile_id,
            player_id: Some(projectile.owner_player_id),
        };
        match hit {
            ProjectileHit::Enemy(enemy_id, enemy_entity) => {
                damage_enemy(world, enemy_id, enemy_entity, projectile.damage, &source);
            }
            ProjectileHit::ArenaObject(object_id, object_entity) => {
                let destructible = world
                    .get::<ArenaObject>(object_entity)
                    .is_some_and(|object| object.destructible);
                if destructible {
                    damage_arena_object(
                        world,
                        object_id,
                        object_entity,
                        projectile.damage,
                        &source,
                    );
                }
            }
        }
        despawn_stable_entity(world, projectile_id, projectile_entity);
    }
}
