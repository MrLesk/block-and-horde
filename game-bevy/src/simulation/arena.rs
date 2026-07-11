use bevy_ecs::world::World;

use super::{
    components::{ArenaObject, Spatial, StableEntity},
    contracts::ArenaObjectStatus,
    definitions::ARENA_OBJECTS,
    deterministic::Position,
    state::{allocate_stable_id, register_stable_entity},
};

pub(crate) fn spawn_canonical_arena(world: &mut World) {
    for definition in ARENA_OBJECTS {
        let stable_id = allocate_stable_id(world);
        let entity = world
            .spawn((
                StableEntity(stable_id),
                Spatial {
                    position: Position::new(definition.x, definition.y),
                    radius: 0,
                },
                ArenaObject {
                    kind: definition.kind,
                    orientation_steps: definition.orientation_steps,
                    half_normal: definition.half_normal,
                    half_tangent: definition.half_tangent,
                    solid: definition.solid,
                    destructible: definition.destructible,
                    volatile: definition.volatile,
                    health: definition.maximum_health,
                    maximum_health: definition.maximum_health,
                    player_built: false,
                    owner_player_id: None,
                    charge_trigger: None,
                    trigger_radius: None,
                    drop_kind: definition.drop_kind,
                    status: ArenaObjectStatus::Active,
                },
            ))
            .id();
        register_stable_entity(world, stable_id, entity);
    }
}
