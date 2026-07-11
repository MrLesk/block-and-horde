mod arena;
mod authority;
mod collision;
mod combat;
mod components;
mod contracts;
mod definitions;
mod deterministic;
#[cfg(feature = "dev-harness")]
mod dev_harness;
mod event_serde;
mod geometry;
mod inventory;
pub mod limits;
mod momentum;
mod navigation;
mod placement;
mod snapshot;
mod state;
mod systems;
#[cfg(test)]
mod test_api;
mod validation;
mod wire_u64;

pub(crate) use authority::{validate_identifier, validate_vector};
pub use authority::{MatchAuthority, SimulationError};
pub use contracts::*;
#[cfg(test)]
pub(crate) use definitions::scaled_enemy_health;
pub use definitions::{SIMULATION_HZ, SNAPSHOT_HZ};
#[cfg(feature = "dev-harness")]
pub use dev_harness::DevCommand;

/// Arena width and height in world units, used by presentation ground dressing.
pub const ARENA_WORLD_EXTENT: f32 =
    2.0 * definitions::ARENA_HALF_EXTENT as f32 / definitions::WORLD_UNITS_PER_METER as f32;
pub(crate) use validation::validate_snapshot_semantics;

pub(crate) fn predict_unobstructed_player_position(
    position: Vector2,
    movement: Vector2,
) -> Vector2 {
    deterministic::Position::new(
        (position.x * definitions::WORLD_UNITS_PER_METER as f32).round() as i32,
        (position.y * definitions::WORLD_UNITS_PER_METER as f32).round() as i32,
    )
    .offset(
        deterministic::Direction::from_input(movement),
        definitions::PLAYER_SPEED_PER_TICK,
    )
    .clamped_to_arena(definitions::PLAYER_RADIUS)
    .to_public()
}

#[cfg(test)]
mod tests;
