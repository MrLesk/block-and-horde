pub const MAX_ACTIVE_ENEMIES: usize = 128;
pub const MAX_ACTIVE_PROJECTILES: usize = 1_024;
pub const MAX_ACTIVE_PICKUPS: usize = 256;
pub const ACTIVE_BUILD_OBJECTS_PER_FIGHTER: usize = 24;
pub const ACTIVE_BUILD_OBJECTS_MAXIMUM: usize = 256;
pub const MAX_QUEUED_INPUTS_PER_PLAYER: usize = 64;

pub const MAX_BINARY_INPUT_BYTES: usize = 4 * 1_024;
pub const MAX_BINARY_STATE_BYTES: usize = 2 * 1_024 * 1_024;
pub const MAX_WEB_COMMAND_BYTES: usize = 16 * 1_024;
pub const MAX_WEB_OUTPUT_BYTES: usize = 32 * 1_024 * 1_024;
pub const MAX_WEB_STEP_TICKS: u32 = 120;
