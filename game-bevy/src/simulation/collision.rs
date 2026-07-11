use bevy_ecs::{entity::Entity, world::World};

use super::{
    components::{ArenaObject, Enemy, Player, Spatial},
    contracts::{ArenaObjectStatus, EnemyStatus, PlayerStatus, StableId},
    deterministic::Position,
    geometry::{
        boxes_materially_overlap, circle_materially_overlaps_box, circles_materially_overlap,
        OrientedBox,
    },
    state::sorted_entities_with,
};

pub(crate) fn arena_object_box(spatial: &Spatial, object: &ArenaObject) -> OrientedBox {
    OrientedBox {
        center: spatial.position,
        orientation_steps: object.orientation_steps,
        half_normal: object.half_normal,
        half_tangent: object.half_tangent,
    }
}

pub(crate) fn first_solid_circle_collision(
    world: &World,
    center: Position,
    radius: i32,
) -> Option<(StableId, Entity)> {
    sorted_entities_with::<ArenaObject>(world)
        .into_iter()
        .find(|(_, entity)| {
            let Some(object) = world.get::<ArenaObject>(*entity) else {
                return false;
            };
            if object.status != ArenaObjectStatus::Active || !object.solid {
                return false;
            }
            world.get::<Spatial>(*entity).is_some_and(|spatial| {
                circle_materially_overlaps_box(center, radius, arena_object_box(spatial, object))
            })
        })
}

pub(crate) fn solid_box_collisions(world: &World, target: OrientedBox) -> Vec<(StableId, Entity)> {
    sorted_entities_with::<ArenaObject>(world)
        .into_iter()
        .filter(|(_, entity)| {
            let Some(object) = world.get::<ArenaObject>(*entity) else {
                return false;
            };
            if object.status != ArenaObjectStatus::Active || !object.solid {
                return false;
            }
            world.get::<Spatial>(*entity).is_some_and(|spatial| {
                boxes_materially_overlap(target, arena_object_box(spatial, object))
            })
        })
        .collect()
}

pub(crate) fn first_active_actor_circle_collision(
    world: &World,
    center: Position,
    radius: i32,
    ignored_entity: Option<Entity>,
) -> Option<(StableId, Entity)> {
    for (stable_id, entity) in &world.resource::<super::state::EntityRegistry>().entities {
        if Some(*entity) == ignored_entity {
            continue;
        }
        let active = world
            .get::<Player>(*entity)
            .is_some_and(|player| player.status == PlayerStatus::Alive)
            || world
                .get::<Enemy>(*entity)
                .is_some_and(|enemy| enemy.status == EnemyStatus::Active);
        if !active {
            continue;
        }
        let Some(spatial) = world.get::<Spatial>(*entity) else {
            continue;
        };
        if circles_materially_overlap(center, radius, spatial.position, spatial.radius) {
            return Some((*stable_id, *entity));
        }
    }
    None
}

pub(crate) fn box_overlaps_active_actor(world: &World, target: OrientedBox) -> bool {
    world
        .resource::<super::state::EntityRegistry>()
        .entities
        .values()
        .any(|entity| {
            let active = world
                .get::<Player>(*entity)
                .is_some_and(|player| player.status == PlayerStatus::Alive)
                || world
                    .get::<Enemy>(*entity)
                    .is_some_and(|enemy| enemy.status == EnemyStatus::Active);
            if !active {
                return false;
            }
            world.get::<Spatial>(*entity).is_some_and(|spatial| {
                circle_materially_overlaps_box(spatial.position, spatial.radius, target)
            })
        })
}
