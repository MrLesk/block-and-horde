use bevy_ecs::{entity::Entity, world::World};

use super::{
    collision::{arena_object_box, box_overlaps_active_actor, solid_box_collisions},
    components::{ArenaObject, Player, Spatial, StableEntity},
    contracts::{
        ArenaObjectKind, ArenaObjectStatus, ChargeTrigger, MilestoneId, PlacementRejectedReason,
        StableId, WeaponId,
    },
    definitions::{
        BARRICADE_HALF_LENGTH, BARRICADE_HALF_THICKNESS, BARRICADE_MAX_HEALTH,
        BARRICADE_PLACEMENT_DISTANCE, BARRICADE_SNAP_DISTANCE, CHARGE_HALF_EXTENT,
        CHARGE_MAX_HEALTH, CHARGE_PLACEMENT_DISTANCE, TRIP_CHARGE_TRIGGER_RADIUS,
        VOLATILE_DRUM_HALF_EXTENT, VOLATILE_DRUM_MAX_HEALTH, VOLATILE_DRUM_PLACEMENT_DISTANCE,
    },
    deterministic::{squared_distance, Position},
    geometry::{
        box_overlaps_arena_boundary, boxes_materially_overlap,
        endpoint_connection_is_only_touching, quantize_orientation, OrientedBox,
    },
    limits::{ACTIVE_BUILD_OBJECTS_MAXIMUM, ACTIVE_BUILD_OBJECTS_PER_FIGHTER},
    momentum::has_milestone,
    navigation::mark_topology_dirty,
    state::{allocate_stable_id, register_stable_entity, sorted_entities_with, EntityRegistry},
};

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
struct PlacementCandidate {
    geometry: OrientedBox,
}

pub(crate) fn attempt_placement(
    world: &mut World,
    player_entity: Entity,
    weapon_id: WeaponId,
) -> Result<StableId, PlacementRejectedReason> {
    let candidate = placement_candidate(world, player_entity, weapon_id);
    validate_placement(world, candidate)?;
    Ok(spawn_placement(world, player_entity, weapon_id, candidate))
}

#[cfg(feature = "dev-harness")]
pub(crate) fn attempt_placement_at(
    world: &mut World,
    player_entity: Entity,
    weapon_id: WeaponId,
    center: Position,
    orientation_steps: u8,
) -> Result<StableId, PlacementRejectedReason> {
    let (_, half_normal, half_tangent) = placement_geometry(weapon_id);
    let candidate = PlacementCandidate {
        geometry: OrientedBox {
            center,
            orientation_steps,
            half_normal,
            half_tangent,
        },
    };
    validate_placement(world, candidate)?;
    Ok(spawn_placement(world, player_entity, weapon_id, candidate))
}

pub(crate) fn active_build_budget(world: &World) -> usize {
    world
        .resource::<EntityRegistry>()
        .players
        .len()
        .saturating_mul(ACTIVE_BUILD_OBJECTS_PER_FIGHTER)
        .min(ACTIVE_BUILD_OBJECTS_MAXIMUM)
}

pub(crate) fn active_player_built_count(world: &World) -> usize {
    sorted_entities_with::<ArenaObject>(world)
        .into_iter()
        .filter(|(_, entity)| {
            world.get::<ArenaObject>(*entity).is_some_and(|object| {
                object.player_built && object.status == ArenaObjectStatus::Active
            })
        })
        .count()
}

fn placement_candidate(
    world: &World,
    player_entity: Entity,
    weapon_id: WeaponId,
) -> PlacementCandidate {
    let player = world
        .get::<Player>(player_entity)
        .expect("placement player component exists");
    let position = world
        .get::<Spatial>(player_entity)
        .expect("placement player spatial exists")
        .position;
    let orientation_steps = quantize_orientation(player.aim);
    let normal = super::geometry::orientation_axis(orientation_steps);
    let (distance, half_normal, half_tangent) = placement_geometry(weapon_id);
    let mut geometry = OrientedBox {
        center: position.offset(normal, distance),
        orientation_steps,
        half_normal,
        half_tangent,
    };
    if weapon_id == WeaponId::Barricade {
        if let Some((target_endpoint, proposed_endpoint)) = nearest_snap_target(world, geometry) {
            geometry = geometry.translated(
                target_endpoint.x - proposed_endpoint.x,
                target_endpoint.y - proposed_endpoint.y,
            );
        }
    }
    PlacementCandidate { geometry }
}

fn placement_geometry(weapon_id: WeaponId) -> (i32, i32, i32) {
    match weapon_id {
        WeaponId::Barricade => (
            BARRICADE_PLACEMENT_DISTANCE,
            BARRICADE_HALF_THICKNESS,
            BARRICADE_HALF_LENGTH,
        ),
        WeaponId::VolatileDrum => (
            VOLATILE_DRUM_PLACEMENT_DISTANCE,
            VOLATILE_DRUM_HALF_EXTENT,
            VOLATILE_DRUM_HALF_EXTENT,
        ),
        WeaponId::TripCharge | WeaponId::RemoteCharge => (
            CHARGE_PLACEMENT_DISTANCE,
            CHARGE_HALF_EXTENT,
            CHARGE_HALF_EXTENT,
        ),
        _ => unreachable!("only implemented placement tools reach placement"),
    }
}

fn nearest_snap_target(world: &World, proposed: OrientedBox) -> Option<(Position, Position)> {
    let proposed_endpoints = proposed.endpoints();
    let maximum_squared = i64::from(BARRICADE_SNAP_DISTANCE) * i64::from(BARRICADE_SNAP_DISTANCE);
    let mut candidates = Vec::new();
    for (object_id, entity) in sorted_entities_with::<ArenaObject>(world) {
        let Some(object) = world.get::<ArenaObject>(entity) else {
            continue;
        };
        if object.kind != ArenaObjectKind::Barricade || object.status != ArenaObjectStatus::Active {
            continue;
        }
        let Some(spatial) = world.get::<Spatial>(entity) else {
            continue;
        };
        for (existing_index, existing_endpoint) in arena_object_box(spatial, object)
            .endpoints()
            .into_iter()
            .enumerate()
        {
            for (proposed_index, proposed_endpoint) in proposed_endpoints.into_iter().enumerate() {
                let distance = squared_distance(existing_endpoint, proposed_endpoint);
                if distance <= maximum_squared as u64 {
                    candidates.push((
                        distance,
                        object_id,
                        existing_index,
                        proposed_index,
                        existing_endpoint,
                        proposed_endpoint,
                    ));
                }
            }
        }
    }
    candidates
        .sort_unstable_by_key(|candidate| (candidate.0, candidate.1, candidate.2, candidate.3));
    candidates
        .first()
        .map(|candidate| (candidate.4, candidate.5))
}

fn validate_placement(
    world: &World,
    candidate: PlacementCandidate,
) -> Result<(), PlacementRejectedReason> {
    if box_overlaps_arena_boundary(candidate.geometry) {
        return Err(PlacementRejectedReason::OutOfBounds);
    }

    for (_, entity) in solid_box_collisions(world, candidate.geometry) {
        let connected_touch = world
            .get::<ArenaObject>(entity)
            .filter(|object| object.kind == ArenaObjectKind::Barricade)
            .and_then(|object| {
                let existing = arena_object_box(world.get::<Spatial>(entity)?, object);
                candidate
                    .geometry
                    .endpoints()
                    .into_iter()
                    .find(|endpoint| existing.endpoints().contains(endpoint))
                    .map(|shared| {
                        endpoint_connection_is_only_touching(candidate.geometry, existing, shared)
                    })
            })
            .unwrap_or(false);
        if !connected_touch {
            return Err(PlacementRejectedReason::Overlap);
        }
    }

    if box_overlaps_active_actor(world, candidate.geometry) {
        return Err(PlacementRejectedReason::ActorBlocked);
    }

    let spawn_overlap =
        sorted_entities_with::<ArenaObject>(world)
            .into_iter()
            .any(|(_, entity)| {
                let Some(object) = world.get::<ArenaObject>(entity) else {
                    return false;
                };
                if object.kind != ArenaObjectKind::SpawnMarker
                    || object.status != ArenaObjectStatus::Active
                {
                    return false;
                }
                world.get::<Spatial>(entity).is_some_and(|spatial| {
                    boxes_materially_overlap(candidate.geometry, arena_object_box(spatial, object))
                })
            });
    if spawn_overlap {
        return Err(PlacementRejectedReason::SpawnFootprint);
    }

    if active_player_built_count(world) >= active_build_budget(world) {
        return Err(PlacementRejectedReason::BuildLimit);
    }
    Ok(())
}

fn spawn_placement(
    world: &mut World,
    player_entity: Entity,
    weapon_id: WeaponId,
    candidate: PlacementCandidate,
) -> StableId {
    let player_id = world
        .get::<Player>(player_entity)
        .expect("placement player component exists")
        .player_id
        .clone();
    let reinforced = has_milestone(world, MilestoneId::ReinforcedBarricades);
    let barricade_health = if reinforced {
        BARRICADE_MAX_HEALTH.saturating_add(BARRICADE_MAX_HEALTH / 2)
    } else {
        BARRICADE_MAX_HEALTH
    };
    let (kind, maximum_health, solid, volatile, charge_trigger, trigger_radius) = match weapon_id {
        WeaponId::Barricade => (
            ArenaObjectKind::Barricade,
            barricade_health,
            true,
            false,
            None,
            None,
        ),
        WeaponId::VolatileDrum => (
            ArenaObjectKind::VolatileDrum,
            VOLATILE_DRUM_MAX_HEALTH,
            true,
            true,
            None,
            None,
        ),
        WeaponId::TripCharge => (
            ArenaObjectKind::TripCharge,
            CHARGE_MAX_HEALTH,
            false,
            true,
            Some(ChargeTrigger::EnemyProximity),
            Some(TRIP_CHARGE_TRIGGER_RADIUS),
        ),
        WeaponId::RemoteCharge => (
            ArenaObjectKind::RemoteCharge,
            CHARGE_MAX_HEALTH,
            false,
            true,
            Some(ChargeTrigger::Remote),
            None,
        ),
        _ => unreachable!("only implemented placement tools reach placement"),
    };
    let stable_id = allocate_stable_id(world);
    let entity = world
        .spawn((
            StableEntity(stable_id),
            Spatial {
                position: candidate.geometry.center,
                radius: 0,
            },
            ArenaObject {
                kind,
                orientation_steps: candidate.geometry.orientation_steps,
                half_normal: candidate.geometry.half_normal,
                half_tangent: candidate.geometry.half_tangent,
                solid,
                destructible: true,
                volatile,
                health: Some(maximum_health),
                maximum_health: Some(maximum_health),
                player_built: true,
                owner_player_id: Some(player_id),
                charge_trigger,
                trigger_radius,
                drop_kind: None,
                status: ArenaObjectStatus::Active,
            },
        ))
        .id();
    register_stable_entity(world, stable_id, entity);
    if solid {
        mark_topology_dirty(world);
    }
    stable_id
}
