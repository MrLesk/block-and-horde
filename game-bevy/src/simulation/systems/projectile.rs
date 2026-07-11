use bevy_ecs::{entity::Entity, world::World};

use super::super::{
    collision::arena_object_box,
    combat::{damage_arena_object, damage_enemy, DamageSource},
    components::{ArenaObject, Enemy, Projectile, Spatial},
    contracts::{ArenaObjectStatus, EnemyStatus, StableId},
    definitions::{ARENA_HALF_EXTENT, PROJECTILE_RADIUS},
    geometry::{swept_circle_against_box, swept_circle_against_circle, SweepHitTime},
    state::{despawn_stable_entity, sorted_entities_with, EntityRegistry},
};

#[derive(Clone, Copy)]
enum ProjectileHitKind {
    Enemy,
    ArenaObject,
}

struct ProjectileHit {
    time: SweepHitTime,
    target_id: StableId,
    entity: Entity,
    kind: ProjectileHitKind,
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
        let expired = world
            .get::<Projectile>(projectile_entity)
            .is_none_or(|state| state.lifetime_ticks_remaining == 0);
        if expired {
            despawn_stable_entity(world, projectile_id, projectile_entity);
            continue;
        }
        let position = previous_position.offset(projectile.direction, projectile.speed_per_tick);

        let hit = world
            .resource::<EntityRegistry>()
            .entities
            .iter()
            .filter_map(|(target_id, target_entity)| {
                if let Some(enemy) = world.get::<Enemy>(*target_entity) {
                    if enemy.status != EnemyStatus::Active {
                        return None;
                    }
                    let spatial = world.get::<Spatial>(*target_entity)?;
                    return swept_circle_against_circle(
                        previous_position,
                        position,
                        PROJECTILE_RADIUS,
                        spatial.position,
                        spatial.radius,
                    )
                    .map(|time| ProjectileHit {
                        time,
                        target_id: *target_id,
                        entity: *target_entity,
                        kind: ProjectileHitKind::Enemy,
                    });
                }
                let object = world.get::<ArenaObject>(*target_entity)?;
                if object.status != ArenaObjectStatus::Active || !object.solid {
                    return None;
                }
                let spatial = world.get::<Spatial>(*target_entity)?;
                swept_circle_against_box(
                    previous_position,
                    position,
                    PROJECTILE_RADIUS,
                    arena_object_box(spatial, object),
                )
                .map(|time| ProjectileHit {
                    time,
                    target_id: *target_id,
                    entity: *target_entity,
                    kind: ProjectileHitKind::ArenaObject,
                })
            })
            .min_by_key(|hit| (hit.time, hit.target_id));
        let Some(hit) = hit else {
            if let Some(mut spatial) = world.get_mut::<Spatial>(projectile_entity) {
                spatial.position = position;
            }
            let outside =
                position.x.abs() > ARENA_HALF_EXTENT || position.y.abs() > ARENA_HALF_EXTENT;
            if outside {
                despawn_stable_entity(world, projectile_id, projectile_entity);
            }
            continue;
        };

        let source = DamageSource {
            stable_id: projectile_id,
            player_id: Some(projectile.owner_player_id),
        };
        match hit.kind {
            ProjectileHitKind::Enemy => {
                damage_enemy(world, hit.target_id, hit.entity, projectile.damage, &source);
            }
            ProjectileHitKind::ArenaObject => {
                let destructible = world
                    .get::<ArenaObject>(hit.entity)
                    .is_some_and(|object| object.destructible);
                if destructible {
                    damage_arena_object(
                        world,
                        hit.target_id,
                        hit.entity,
                        projectile.damage,
                        &source,
                    );
                }
            }
        }
        despawn_stable_entity(world, projectile_id, projectile_entity);
    }
}
