use bevy_app::App;

use crate::simulation::GameplaySnapshot;

pub const OWNS_GAMEPLAY_STATE: bool = false;

pub fn foundation_app() -> App {
    App::new()
}

pub const fn host_tick(snapshot: &GameplaySnapshot) -> u64 {
    snapshot.host_tick
}
