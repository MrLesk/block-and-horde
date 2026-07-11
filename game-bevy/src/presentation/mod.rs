mod inbox;
mod model;

#[cfg(target_arch = "wasm32")]
mod browser;

pub use inbox::PresentationInbox;
pub use model::{CameraFrame, PresentationDiagnostics, PresentationModel};

use crate::simulation::{GameplaySnapshot, PlayerId};

pub const OWNS_GAMEPLAY_STATE: bool = false;
pub const GAME_CANVAS_SELECTOR: &str = "#block-and-horde-canvas";

#[cfg(target_arch = "wasm32")]
pub(crate) use browser::{
    active, diagnostics, enqueue_focus, enqueue_prediction, enqueue_update, set_active, start,
};

pub const fn host_tick(snapshot: &GameplaySnapshot) -> u64 {
    snapshot.host_tick
}

pub(crate) fn normalize_focus(player_ids: Vec<PlayerId>) -> Vec<PlayerId> {
    let mut player_ids = player_ids;
    player_ids.sort();
    player_ids.dedup();
    player_ids
}
