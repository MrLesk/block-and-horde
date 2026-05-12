pub(crate) const TICK_RATE: u32 = 60;
pub(crate) const FIXED_DELTA_MS: f64 = 1000.0 / TICK_RATE as f64;
pub(crate) const DEFAULT_PLAYER_HEALTH: i32 = 100;
pub(crate) const DEFAULT_PLAYER_MOVEMENT_SPEED: f32 = 5.2;
pub(crate) const PLAYER_RADIUS: f32 = 0.35;
pub(crate) const PICKUP_COLLECT_RADIUS: f32 = PLAYER_RADIUS + 0.45;
// Keep muzzle offsets aligned with app/game/rendering/render-frame.ts.
pub(crate) const PLAYER_WEAPON_MODEL_SCALE: f32 = 1.46;
pub(crate) const PLAYER_WEAPON_SIDE_OFFSET: f32 = 0.31 * PLAYER_WEAPON_MODEL_SCALE;
pub(crate) const MUZZLE_FLASH_MODEL_HALF_LENGTH: f32 = 0.38;
pub(crate) const PISTOL_PROJECTILE_SPAWN_FORWARD_OFFSET: f32 =
    1.16 * PLAYER_WEAPON_MODEL_SCALE + MUZZLE_FLASH_MODEL_HALF_LENGTH * 0.22;
pub(crate) const SHOTGUN_PROJECTILE_SPAWN_FORWARD_OFFSET: f32 =
    1.5 * PLAYER_WEAPON_MODEL_SCALE + MUZZLE_FLASH_MODEL_HALF_LENGTH * 0.48;
pub(crate) const GRENADE_PROJECTILE_SPAWN_FORWARD_OFFSET: f32 = 0.58;
pub(crate) const PISTOL_COOLDOWN_TICKS: u32 = 18;
pub(crate) const PISTOL_PROJECTILE_SPEED: f32 = 18.0;
pub(crate) const PISTOL_PROJECTILE_LIFETIME_TICKS: u32 = 45;
pub(crate) const PISTOL_DAMAGE: u32 = 20;
pub(crate) const PISTOL_KNOCKBACK_IMPULSE: f32 = 22.0;
pub(crate) const SHOTGUN_COOLDOWN_TICKS: u32 = 42;
pub(crate) const SHOTGUN_PROJECTILE_SPEED: f32 = 14.0;
pub(crate) const SHOTGUN_PROJECTILE_LIFETIME_TICKS: u32 = 18;
pub(crate) const SHOTGUN_DAMAGE: u32 = 16;
pub(crate) const SHOTGUN_KNOCKBACK_IMPULSE: f32 = 42.0;
pub(crate) const SHOTGUN_SPREAD_ANGLES: [f32; 5] = [
    -std::f32::consts::PI / 12.0,
    -std::f32::consts::PI / 24.0,
    0.0,
    std::f32::consts::PI / 24.0,
    std::f32::consts::PI / 12.0,
];
pub(crate) const GRENADE_COOLDOWN_TICKS: u32 = 60;
pub(crate) const GRENADE_PROJECTILE_SPEED: f32 = 8.0;
pub(crate) const GRENADE_PROJECTILE_LIFETIME_TICKS: u32 = 90;
pub(crate) const GRENADE_DAMAGE: u32 = 80;
pub(crate) const GRENADE_KNOCKBACK_IMPULSE: f32 = 120.0;
pub(crate) const GRENADE_BLAST_RADIUS: f32 = 3.0;
pub(crate) const GRENADE_BOUNCE_DAMPING: f32 = 0.55;
pub(crate) const GRENADE_EXPLOSION_DAMAGE_SCALE_BRUTE: f32 = 0.65;
pub(crate) const GRENADE_EXPLOSION_DAMAGE_SCALE_RUNNER: f32 = 0.85;
pub(crate) const CRATE_DEBRIS_PIECES: u32 = 3;
pub(crate) const MAX_GAMEPLAY_DEBRIS: u32 = 12;
pub(crate) const MAX_DYNAMIC_BODIES: u32 = 96;
pub(crate) const REVIVE_REQUIRED_TICKS: u32 = 180;
pub(crate) const REVIVE_RADIUS: f32 = 1.25;
pub(crate) const REVIVE_COMBAT_BLOCK_RADIUS: f32 = 2.25;
pub(crate) const REVIVE_HEALTH: i32 = 35;
pub(crate) const WAVE_INITIAL_BUDGET: u32 = 6;
pub(crate) const WAVE_BUDGET_INCREASE: u32 = 4;
pub(crate) const WAVE_INITIAL_ACTIVE_ENEMY_CAP: u32 = 8;
pub(crate) const WAVE_ACTIVE_ENEMY_CAP_INCREASE: u32 = 2;
pub(crate) const WAVE_ACTIVE_ENEMY_CAP_INCREASE_EVERY: u32 = 2;
pub(crate) const WAVE_MAX_ACTIVE_ENEMY_CAP: u32 = 24;
pub(crate) const WAVE_INITIAL_SPAWN_EVERY_TICKS: u32 = 50;
pub(crate) const WAVE_SPAWN_EVERY_REDUCTION: u32 = 4;
pub(crate) const WAVE_MIN_SPAWN_EVERY_TICKS: u32 = 20;
pub(crate) const WAVE_INITIAL_INTERMISSION_TICKS: u32 = 240;
pub(crate) const WAVE_INTERMISSION_REDUCTION: u32 = 15;
pub(crate) const WAVE_MIN_INTERMISSION_TICKS: u32 = 90;
pub(crate) const ENEMY_SPAWN_WARNING_TICKS: u32 = 30;
pub(crate) const ENEMY_CONTACT_GRACE_TICKS: u32 = 12;
pub(crate) const ENEMY_SEPARATION_RADIUS: f32 = 1.1;
pub(crate) const ENEMY_SEPARATION_WEIGHT_CAP: f32 = 0.85;
pub(crate) const ENEMY_OBSTACLE_LOOKAHEAD: f32 = 0.9;
pub(crate) const ENEMY_OBSTACLE_PADDING: f32 = 0.4;
pub(crate) const ZOMBIE_HEALTH: i32 = 60;
pub(crate) const ZOMBIE_MOVEMENT_SPEED: f32 = 1.45;
pub(crate) const ZOMBIE_CONTACT_DAMAGE: u32 = 10;
pub(crate) const ZOMBIE_CONTACT_RADIUS: f32 = 0.82;
pub(crate) const ZOMBIE_ATTACK_COOLDOWN_TICKS: u32 = 36;
pub(crate) const ZOMBIE_CONTACT_KNOCKBACK_IMPULSE: f32 = 3.0;
pub(crate) const ZOMBIE_SCORE_VALUE: u32 = 25;
pub(crate) const BRUTE_HEALTH: i32 = 140;
pub(crate) const BRUTE_MOVEMENT_SPEED: f32 = 1.15;
pub(crate) const BRUTE_CONTACT_DAMAGE: u32 = 22;
pub(crate) const BRUTE_CONTACT_RADIUS: f32 = 0.9;
pub(crate) const BRUTE_ATTACK_COOLDOWN_TICKS: u32 = 48;
pub(crate) const BRUTE_CONTACT_KNOCKBACK_IMPULSE: f32 = 5.0;
pub(crate) const BRUTE_SCORE_VALUE: u32 = 75;
pub(crate) const RUNNER_HEALTH: i32 = 45;
pub(crate) const RUNNER_MOVEMENT_SPEED: f32 = 2.35;
pub(crate) const RUNNER_CONTACT_DAMAGE: u32 = 8;
pub(crate) const RUNNER_CONTACT_RADIUS: f32 = 0.74;
pub(crate) const RUNNER_ATTACK_COOLDOWN_TICKS: u32 = 30;
pub(crate) const RUNNER_CONTACT_KNOCKBACK_IMPULSE: f32 = 2.4;
pub(crate) const RUNNER_SCORE_VALUE: u32 = 35;
pub(crate) const ENEMY_PHYSICS_RADIUS_SCALE: f32 = 0.42;
