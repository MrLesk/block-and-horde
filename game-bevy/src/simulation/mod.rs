mod arena;
mod authority;
mod collision;
mod combat;
mod components;
mod contracts;
mod definitions;
mod deterministic;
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
pub(crate) use validation::validate_snapshot_semantics;

#[cfg(test)]
mod tests;
