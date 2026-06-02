use bevy_app::{App, Plugin, Update};
use bevy_ecs::prelude::*;
use bevy_ecs::query::QueryFilter;
use bevy_ecs::schedule::IntoScheduleConfigs;
use bevy_math::Vec2;
use core::net::SocketAddr;
use core::time::Duration;
use lightyear::prelude::client::RawClient;
use lightyear::prelude::server::{ClientOf, LinkOf, RawServer};
use lightyear::prelude::{
    client, server, AppChannelExt, AppMessageExt, ChannelMode, ChannelRegistry, ChannelSettings,
    Connected, Link, Linked, LocalAddr, LocalId, MessageReceiver, MessageSender, NetworkDirection,
    PeerAddr, PeerId, RemoteId, Transport,
};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use wasm_bindgen::prelude::*;

pub const FIXED_TICK_RATE: f64 = 60.0;
pub const FIXED_TIMESTEP: f32 = 1.0 / FIXED_TICK_RATE as f32;
pub const NETWORK_GAMEPLAY_SNAPSHOT_PEERS_PER_TICK: usize = 12;
pub const DEFAULT_PLAYER_HEALTH: i32 = 100;
pub const PLAYER_SPEED: f32 = 5.2;
pub const ACTOR_COLLISION_RADIUS: f32 = 0.32;
pub const PICKUP_COLLECT_RADIUS: f32 = 0.8;
pub const PISTOL_COOLDOWN_TICKS: u16 = 18;
pub const PISTOL_PROJECTILE_SPEED: f32 = 18.0;
pub const PISTOL_PROJECTILE_LIFETIME_TICKS: u16 = 45;
pub const PISTOL_PROJECTILE_SPAWN_FORWARD_OFFSET: f32 = 0.45;
pub const PISTOL_DAMAGE: u32 = 20;
pub const PISTOL_KNOCKBACK_IMPULSE: f32 = 22.0;
pub const SHOTGUN_COOLDOWN_TICKS: u16 = 42;
pub const SHOTGUN_PROJECTILE_SPEED: f32 = 14.0;
pub const SHOTGUN_PROJECTILE_LIFETIME_TICKS: u16 = 18;
pub const SHOTGUN_PROJECTILE_SPAWN_FORWARD_OFFSET: f32 = 0.52;
pub const SHOTGUN_DAMAGE: u32 = 16;
pub const SHOTGUN_KNOCKBACK_IMPULSE: f32 = 42.0;
pub const SHOTGUN_STARTING_AMMO: u16 = 6;
pub const SHOTGUN_SPREAD_ANGLES: [f32; 5] = [
    -core::f32::consts::PI / 12.0,
    -core::f32::consts::PI / 24.0,
    0.0,
    core::f32::consts::PI / 24.0,
    core::f32::consts::PI / 12.0,
];
pub const GRENADE_COOLDOWN_TICKS: u16 = 60;
pub const GRENADE_PROJECTILE_SPEED: f32 = 8.0;
pub const GRENADE_PROJECTILE_LIFETIME_TICKS: u16 = 90;
pub const GRENADE_PROJECTILE_SPAWN_FORWARD_OFFSET: f32 = 0.58;
pub const GRENADE_DAMAGE: u32 = 80;
pub const GRENADE_KNOCKBACK_IMPULSE: f32 = 120.0;
pub const GRENADE_BLAST_RADIUS: f32 = 3.0;
pub const GRENADE_BOUNCE_DAMPING: f32 = 0.55;
pub const GRENADE_STARTING_AMMO: u16 = 3;
pub const BUILD_WALL_COOLDOWN_TICKS: u16 = 24;
pub const BUILD_BARREL_COOLDOWN_TICKS: u16 = 60;
pub const BUILD_WALL_STARTING_USES: u16 = 6;
pub const BUILD_BARREL_STARTING_USES: u16 = 2;
pub const BUILDABLE_PLACE_DISTANCE: f32 = 1.15;
pub const BUILDABLE_WALL_SIZE: [f32; 2] = [0.9, 0.9];
pub const BUILDABLE_BARREL_SIZE: [f32; 2] = [0.8, 0.8];
pub const BUILDABLE_ARENA_HALF_EXTENT: f32 = 17.5;
pub const MAX_DYNAMIC_BODIES: u32 = 96;
pub const WAVE_INITIAL_BUDGET: u32 = 6;
pub const WAVE_BUDGET_INCREASE: u32 = 4;
pub const WAVE_INITIAL_ACTIVE_ENEMY_CAP: u32 = 8;
pub const WAVE_ACTIVE_ENEMY_CAP_INCREASE: u32 = 2;
pub const WAVE_ACTIVE_ENEMY_CAP_INCREASE_EVERY: u32 = 2;
pub const WAVE_MAX_ACTIVE_ENEMY_CAP: u32 = 24;
pub const WAVE_INITIAL_SPAWN_EVERY_TICKS: u64 = 50;
pub const WAVE_SPAWN_EVERY_REDUCTION: u64 = 4;
pub const WAVE_MIN_SPAWN_EVERY_TICKS: u64 = 20;
pub const WAVE_INITIAL_INTERMISSION_TICKS: u32 = 240;
pub const WAVE_INTERMISSION_REDUCTION: u32 = 15;
pub const WAVE_MIN_INTERMISSION_TICKS: u32 = 90;
pub const ENEMY_SPAWN_WARNING_TICKS: u64 = 30;
pub const ENEMY_CONTACT_GRACE_TICKS: u32 = 12;
pub const ZOMBIE_HEALTH: i32 = 60;
pub const ZOMBIE_SPEED: f32 = 1.45;
pub const ZOMBIE_CONTACT_DAMAGE: u32 = 10;
pub const ZOMBIE_CONTACT_RADIUS: f32 = 0.82;
pub const ZOMBIE_ATTACK_COOLDOWN_TICKS: u32 = 36;
pub const ZOMBIE_CONTACT_KNOCKBACK_IMPULSE: f32 = 3.0;
pub const ZOMBIE_SCORE_VALUE: u32 = 25;
pub const BRUTE_HEALTH: i32 = 140;
pub const BRUTE_SPEED: f32 = 1.15;
pub const BRUTE_CONTACT_DAMAGE: u32 = 22;
pub const BRUTE_CONTACT_RADIUS: f32 = 0.9;
pub const BRUTE_ATTACK_COOLDOWN_TICKS: u32 = 48;
pub const BRUTE_CONTACT_KNOCKBACK_IMPULSE: f32 = 5.0;
pub const BRUTE_SCORE_VALUE: u32 = 75;
pub const RUNNER_HEALTH: i32 = 45;
pub const RUNNER_SPEED: f32 = 2.35;
pub const RUNNER_CONTACT_DAMAGE: u32 = 8;
pub const RUNNER_CONTACT_RADIUS: f32 = 0.74;
pub const RUNNER_ATTACK_COOLDOWN_TICKS: u32 = 30;
pub const RUNNER_CONTACT_KNOCKBACK_IMPULSE: f32 = 2.4;
pub const RUNNER_SCORE_VALUE: u32 = 35;
pub const REVIVE_RADIUS: f32 = 1.25;
pub const REVIVE_COMBAT_BLOCK_RADIUS: f32 = 2.25;
pub const REVIVE_REQUIRED_TICKS: u32 = 180;
pub const REVIVE_HEALTH: i32 = 35;

#[derive(Resource, Clone, Copy, Debug, Default, Eq, PartialEq)]
pub struct SimulationTick(pub u64);

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum PlayerSource {
    HostLocal,
    Guest,
}

#[derive(Component, Clone, Debug, Eq, PartialEq)]
pub struct Player {
    pub id: String,
    pub source: PlayerSource,
    pub status: String,
    pub health: i32,
    pub max_health: i32,
}

#[derive(Component, Clone, Debug, PartialEq)]
pub struct PlayerRevive {
    pub reviver_player_id: Option<String>,
    pub progress_ticks: u32,
    pub required_ticks: u32,
    pub radius: f32,
    pub combat_block_radius: f32,
    pub blocked_by_enemy_id: Option<String>,
}

#[derive(Component, Clone, Debug, PartialEq)]
pub struct Zombie {
    pub id: String,
    pub kind: String,
    pub status: String,
    pub wave_number: Option<u32>,
    pub spawn_started_tick: Option<u64>,
    pub spawn_activation_tick: Option<u64>,
    pub health: i32,
    pub max_health: i32,
    pub movement_speed: f32,
    pub contact_damage: u32,
    pub contact_radius: f32,
    pub attack_cooldown_ticks: u32,
    pub attack_cooldown_ticks_remaining: u32,
    pub contact_knockback_impulse: f32,
    pub score_value: u32,
    pub target_player_id: Option<String>,
}

#[derive(Component, Clone, Debug, PartialEq)]
pub struct Projectile {
    pub id: String,
    pub kind: String,
    pub owner_id: String,
    pub damage: u32,
    pub knockback_impulse: f32,
    pub blast_radius: Option<f32>,
    pub age_ticks: u16,
    pub lifetime_ticks: u16,
}

#[derive(Clone, Debug, PartialEq)]
pub struct ArenaObjectRegistration {
    pub id: String,
    pub kind: String,
    pub position: [f32; 2],
    pub size: [f32; 2],
    pub solid: bool,
    pub body_mode: Option<String>,
    pub damage: Option<u32>,
    pub health: Option<u32>,
    pub max_health: Option<u32>,
}

#[derive(Component, Clone, Debug, PartialEq)]
pub struct ArenaObject {
    pub id: String,
    pub kind: String,
    pub status: String,
    pub solid: bool,
    pub body_mode: String,
    pub gameplay_relevant: bool,
    pub damage: u32,
    pub health: u32,
    pub max_health: u32,
}

#[derive(Clone, Debug, PartialEq)]
pub struct PickupRegistration {
    pub id: String,
    pub kind: String,
    pub position: [f32; 2],
    pub amount: u32,
}

#[derive(Component, Clone, Debug, PartialEq)]
pub struct Pickup {
    pub id: String,
    pub kind: String,
    pub amount: u32,
    pub available: bool,
}

#[derive(Component, Clone, Copy, Debug, PartialEq)]
pub struct Position(pub Vec2);

#[derive(Component, Clone, Copy, Debug, PartialEq)]
pub struct Size(pub Vec2);

#[derive(Component, Clone, Copy, Debug, PartialEq)]
pub struct Velocity(pub Vec2);

#[derive(Component, Clone, Copy, Debug, PartialEq)]
pub struct KnockbackVelocity(pub Vec2);

#[derive(Component, Clone, Copy, Debug, PartialEq)]
pub struct MovementIntent(pub Vec2);

#[derive(Component, Clone, Copy, Debug, PartialEq)]
pub struct AimDirection(pub Vec2);

#[derive(Component, Clone, Copy, Debug, Eq, PartialEq)]
pub struct InputCursor {
    pub last_input_seq: u32,
}

#[derive(Component, Clone, Copy, Debug, Eq, PartialEq)]
pub struct FireIntent(pub bool);

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct PlayerWeaponState {
    pub available: bool,
    pub ammo: Option<u16>,
    pub cooldown_ticks_remaining: u16,
}

#[derive(Component, Clone, Debug, Eq, PartialEq)]
pub struct PlayerWeapons {
    pub current_weapon: String,
    pub pistol: PlayerWeaponState,
    pub shotgun: PlayerWeaponState,
    pub grenade: PlayerWeaponState,
    pub wall: PlayerWeaponState,
    pub barrel: PlayerWeaponState,
}

#[derive(Resource, Debug, Default)]
pub struct PendingPlayerInputs {
    latest_by_player: HashMap<String, PlayerInput>,
}

#[derive(Resource, Clone, Copy, Debug, Default, Eq, PartialEq)]
pub struct ProjectileSequence(pub u32);

#[derive(Resource, Clone, Copy, Debug, Default, Eq, PartialEq)]
pub struct BuildableSequence(pub u32);

#[derive(Resource, Clone, Debug, Eq, PartialEq)]
pub struct MatchProgress {
    pub lifecycle: String,
    pub started_at_tick: Option<u64>,
    pub ended_at_tick: Option<u64>,
    pub result: Option<MatchResultSnapshot>,
    pub score: u32,
    pub enemy_defeat_count: u32,
}

impl Default for MatchProgress {
    fn default() -> Self {
        Self {
            lifecycle: "running".to_owned(),
            started_at_tick: Some(0),
            ended_at_tick: None,
            result: None,
            score: 0,
            enemy_defeat_count: 0,
        }
    }
}

#[derive(Resource, Clone, Debug, Default, PartialEq)]
pub struct GameplayEvents {
    pub next_seq: u32,
    pub current_tick: Vec<GameplayEvent>,
}

#[derive(Resource, Clone, Debug, Eq, PartialEq)]
pub struct WaveState {
    pub wave: u32,
    pub phase: String,
    pub budget: u32,
    pub spawned: u32,
    pub defeated: u32,
    pub active_enemy_cap: u32,
    pub spawn_every_ticks: u64,
    pub next_spawn_tick: Option<u64>,
    pub intermission_ticks_remaining: u32,
    pub entrance_index: u32,
}

impl Default for WaveState {
    fn default() -> Self {
        Self {
            wave: 0,
            phase: "pending".to_owned(),
            budget: 0,
            spawned: 0,
            defeated: 0,
            active_enemy_cap: 0,
            spawn_every_ticks: 0,
            next_spawn_tick: None,
            intermission_ticks_remaining: 0,
            entrance_index: 0,
        }
    }
}

#[derive(Resource, Debug, Default)]
pub struct BrowserRawLinks {
    by_id: HashMap<String, Entity>,
}

#[derive(Resource, Debug, Default)]
pub struct ReceivedGameplaySnapshots {
    by_link_id: HashMap<String, Vec<GameplaySnapshot>>,
}

#[derive(Resource, Debug, Default)]
pub struct NetworkGameplaySnapshotBroadcastCursor {
    next_index: usize,
}

#[derive(Component, Clone, Debug, Eq, PartialEq)]
pub struct BrowserRawLink {
    pub id: String,
}

pub struct GameplayInputChannel;

pub struct GameplaySnapshotChannel;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PlayerInput {
    pub player_id: String,
    pub input_seq: u32,
    pub movement: [f32; 2],
    pub aim: [f32; 2],
    pub firing: bool,
    pub switch_weapon: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ActorSnapshot {
    pub id: String,
    pub position: [f32; 2],
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ZombieSnapshot {
    pub id: String,
    pub kind: String,
    pub status: String,
    pub wave_number: Option<u32>,
    pub spawn_started_tick: Option<u64>,
    pub spawn_activation_tick: Option<u64>,
    pub position: [f32; 2],
    pub velocity: [f32; 2],
    pub knockback_velocity: [f32; 2],
    pub health: i32,
    pub max_health: i32,
    pub movement_speed: f32,
    pub contact_damage: u32,
    pub contact_radius: f32,
    pub attack_cooldown_ticks: u32,
    pub attack_cooldown_ticks_remaining: u32,
    pub contact_knockback_impulse: f32,
    pub score_value: u32,
    pub target_player_id: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PlayerSnapshot {
    pub id: String,
    pub status: String,
    pub position: [f32; 2],
    pub knockback_velocity: [f32; 2],
    pub movement_intent: [f32; 2],
    pub aim_direction: [f32; 2],
    pub firing: bool,
    pub current_weapon: String,
    pub weapons: PlayerWeaponInventorySnapshot,
    pub health: i32,
    pub max_health: i32,
    pub revive: Option<PlayerReviveSnapshot>,
    pub last_input_seq: u32,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PlayerReviveSnapshot {
    pub reviver_player_id: Option<String>,
    pub progress_ticks: u32,
    pub required_ticks: u32,
    pub radius: f32,
    pub combat_block_radius: f32,
    pub blocked_by_enemy_id: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PlayerWeaponInventorySnapshot {
    pub pistol: PlayerWeaponState,
    pub shotgun: PlayerWeaponState,
    pub grenade: PlayerWeaponState,
    pub wall: PlayerWeaponState,
    pub barrel: PlayerWeaponState,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ProjectileSnapshot {
    pub id: String,
    pub kind: String,
    pub owner_id: String,
    pub position: [f32; 2],
    pub velocity: [f32; 2],
    pub damage: u32,
    pub knockback_impulse: f32,
    pub blast_radius: Option<f32>,
    pub age_ticks: u16,
    pub lifetime_ticks: u16,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct GameplayEvent {
    pub seq: u32,
    pub tick: u64,
    pub kind: String,
    pub entity_id: Option<String>,
    pub player_id: Option<String>,
    pub reviver_player_id: Option<String>,
    pub position: Option<[f32; 2]>,
    pub radius: Option<f32>,
    pub damage: Option<u32>,
    pub knockback_impulse: Option<f32>,
    pub affected_entity_ids: Vec<String>,
    pub spawned_entity_ids: Vec<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ArenaObjectSnapshot {
    pub id: String,
    pub kind: String,
    pub status: String,
    pub position: [f32; 2],
    pub size: [f32; 2],
    pub velocity: [f32; 2],
    pub knockback_velocity: [f32; 2],
    pub solid: bool,
    pub body_mode: String,
    pub gameplay_relevant: bool,
    pub damage: u32,
    pub health: u32,
    pub max_health: u32,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PickupSnapshot {
    pub id: String,
    pub kind: String,
    pub position: [f32; 2],
    pub amount: u32,
    pub available: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct WaveSnapshot {
    pub wave: u32,
    pub phase: String,
    pub budget: u32,
    pub spawned: u32,
    pub defeated: u32,
    pub active_enemy_cap: u32,
    pub spawn_every_ticks: u64,
    pub next_spawn_tick: Option<u64>,
    pub intermission_ticks_remaining: u32,
    pub entrance_index: u32,
    pub entrances: Vec<[f32; 2]>,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct MatchResultSnapshot {
    pub score: u32,
    pub wave_reached: u32,
    pub survival_ticks: u64,
    pub enemies_defeated: u32,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct MatchSnapshot {
    pub lifecycle: String,
    pub started_at_tick: Option<u64>,
    pub ended_at_tick: Option<u64>,
    pub result: Option<MatchResultSnapshot>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct GameplaySnapshot {
    pub tick: u64,
    pub match_state: MatchSnapshot,
    pub score: u32,
    pub enemy_defeat_count: u32,
    pub players: Vec<PlayerSnapshot>,
    pub zombies: Vec<ZombieSnapshot>,
    pub arena_objects: Vec<ArenaObjectSnapshot>,
    pub pickups: Vec<PickupSnapshot>,
    pub projectiles: Vec<ProjectileSnapshot>,
    pub events: Vec<GameplayEvent>,
    pub wave_state: WaveSnapshot,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct RawLinkSnapshot {
    pub id: String,
    pub linked: bool,
    pub connected: bool,
    pub client_of_server: bool,
    pub inbound_packet_count: usize,
    pub outbound_packet_count: usize,
}

#[derive(Resource, Clone, Debug, PartialEq)]
pub struct PresentationProofState {
    pub width: u32,
    pub height: u32,
    pub focused: bool,
    pub destroyed: bool,
    pub frame: u64,
}

#[derive(Resource, Clone, Debug, Default, PartialEq)]
pub struct PresentationArenaObjects {
    pub objects: Vec<PresentationArenaObjectSnapshot>,
}

#[derive(Resource, Clone, Debug, Default, PartialEq, Deserialize)]
pub struct PresentationCombatState {
    #[serde(default)]
    pub tick: u64,
    #[serde(default)]
    pub now_ms: f32,
    #[serde(default)]
    pub local_player_ids: Vec<String>,
    #[serde(default)]
    pub player_labels: HashMap<String, String>,
    #[serde(default)]
    pub players: Vec<PresentationPlayerSnapshot>,
    #[serde(default)]
    pub enemies: Vec<PresentationEnemySnapshot>,
    #[serde(default)]
    pub projectiles: Vec<PresentationProjectileSnapshot>,
    #[serde(default)]
    pub pickups: Vec<PresentationPickupSnapshot>,
    #[serde(default)]
    pub events: Vec<PresentationEventSnapshot>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct PresentationProofFrame {
    pub frame: u64,
    pub canvas_width: u32,
    pub canvas_height: u32,
    pub focused: bool,
    pub destroyed: bool,
    pub background_color: String,
    pub world_half_extent: f32,
    pub tile_size: f32,
    pub assets: Vec<PresentationProofAsset>,
    pub tiles: Vec<PresentationProofTile>,
    pub floor_decals: Vec<PresentationProofSprite>,
    pub static_props: Vec<PresentationProofSprite>,
    pub arena_objects: Vec<PresentationProofSprite>,
    pub combat_sprites: Vec<PresentationProofSprite>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct PresentationProofAsset {
    pub id: String,
    pub path: String,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct PresentationProofTile {
    pub id: String,
    pub x: f32,
    pub y: f32,
    pub size: f32,
    pub asset_id: String,
    pub rotation: f32,
    pub alpha: f32,
    pub z_index: i32,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct PresentationProofSprite {
    pub id: String,
    pub kind: String,
    pub asset_id: String,
    pub x: f32,
    pub y: f32,
    pub width: f32,
    pub height: f32,
    pub anchor_x: f32,
    pub anchor_y: f32,
    pub rotation: f32,
    pub alpha: f32,
    pub z_index: i32,
    pub label: Option<String>,
    pub progress: Option<f32>,
    pub tint: Option<u32>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PresentationArenaObjectSnapshot {
    pub id: String,
    pub kind: String,
    pub status: String,
    pub position: [f32; 2],
    pub size: [f32; 2],
    pub solid: bool,
}

#[derive(Clone, Debug, Default, PartialEq, Deserialize)]
pub struct PresentationWeaponStateSnapshot {
    #[serde(default)]
    pub available: bool,
    pub ammo: Option<u16>,
    #[serde(default)]
    pub cooldown_ticks_remaining: u16,
}

#[derive(Clone, Debug, PartialEq, Deserialize)]
pub struct PresentationPlayerSnapshot {
    pub id: String,
    pub position: [f32; 2],
    #[serde(default)]
    pub movement_intent: [f32; 2],
    #[serde(default = "presentation_default_aim_direction")]
    pub aim_direction: [f32; 2],
    #[serde(default = "presentation_default_alive_status")]
    pub status: String,
    #[serde(default = "presentation_default_weapon")]
    pub current_weapon: String,
    #[serde(default)]
    pub health: i32,
    #[serde(default = "presentation_default_max_health")]
    pub max_health: i32,
    #[serde(default)]
    pub weapons: HashMap<String, PresentationWeaponStateSnapshot>,
    #[serde(default)]
    pub revive_progress: Option<f32>,
    #[serde(default)]
    pub revive_blocked: bool,
}

#[derive(Clone, Debug, PartialEq, Deserialize)]
pub struct PresentationEnemySnapshot {
    pub id: String,
    #[serde(default = "presentation_default_enemy_kind")]
    pub kind: String,
    #[serde(default = "presentation_default_enemy_status")]
    pub status: String,
    pub position: [f32; 2],
    #[serde(default)]
    pub velocity: [f32; 2],
    #[serde(default)]
    pub knockback_velocity: [f32; 2],
    #[serde(default)]
    pub target_position: Option<[f32; 2]>,
    #[serde(default)]
    pub spawn_started_tick: Option<u64>,
    #[serde(default)]
    pub spawn_activation_tick: Option<u64>,
}

#[derive(Clone, Debug, PartialEq, Deserialize)]
pub struct PresentationProjectileSnapshot {
    pub id: String,
    pub kind: String,
    pub position: [f32; 2],
    #[serde(default)]
    pub velocity: [f32; 2],
    #[serde(default)]
    pub blast_radius: Option<f32>,
    #[serde(default)]
    pub age_ticks: u16,
    #[serde(default = "presentation_default_projectile_lifetime")]
    pub lifetime_ticks: u16,
}

#[derive(Clone, Debug, PartialEq, Deserialize)]
pub struct PresentationPickupSnapshot {
    pub id: String,
    pub kind: String,
    pub position: [f32; 2],
    #[serde(default = "presentation_default_true")]
    pub available: bool,
}

#[derive(Clone, Debug, PartialEq, Deserialize)]
pub struct PresentationEventSnapshot {
    pub seq: u64,
    pub kind: String,
    #[serde(default)]
    pub entity_id: Option<String>,
    #[serde(default)]
    pub player_id: Option<String>,
    #[serde(default)]
    pub position: Option<[f32; 2]>,
    #[serde(default)]
    pub radius: Option<f32>,
    #[serde(default)]
    pub knockback_impulse: Option<f32>,
}

#[wasm_bindgen]
pub struct BevyGameplaySimulation {
    app: App,
}

#[wasm_bindgen]
pub struct BevyPresentationProof {
    app: App,
}

pub struct BevyGameplayPlugin;

impl Plugin for BevyGameplayPlugin {
    fn build(&self, app: &mut App) {
        app.init_resource::<SimulationTick>()
            .init_resource::<PendingPlayerInputs>()
            .init_resource::<ProjectileSequence>()
            .init_resource::<BuildableSequence>()
            .init_resource::<MatchProgress>()
            .init_resource::<GameplayEvents>()
            .init_resource::<WaveState>()
            .init_resource::<BrowserRawLinks>()
            .init_resource::<ReceivedGameplaySnapshots>()
            .init_resource::<NetworkGameplaySnapshotBroadcastCursor>()
            .add_systems(
                Update,
                (
                    advance_tick,
                    clear_gameplay_events,
                    advance_wave_spawns,
                    activate_spawning_zombies,
                    receive_network_player_inputs,
                    apply_player_inputs,
                    tick_weapon_cooldowns,
                    fire_weapons,
                    move_players,
                    collect_pickups,
                    move_projectiles,
                    move_zombies,
                    resolve_enemy_contact_attacks,
                    advance_revives,
                    fail_match_if_no_revive_can_complete,
                    clear_wave_if_complete,
                    broadcast_network_gameplay_snapshots,
                    collect_network_gameplay_snapshots,
                )
                    .chain(),
            );
    }
}

pub struct BevyPresentationProofPlugin;

impl Plugin for BevyPresentationProofPlugin {
    fn build(&self, app: &mut App) {
        app.add_systems(Update, advance_presentation_proof_frame);
    }
}

pub fn build_headless_gameplay_app() -> App {
    let mut app = App::new();
    app.add_plugins(BevyGameplayPlugin);
    app
}

pub fn build_presentation_proof_app(width: u32, height: u32) -> App {
    let mut app = App::new();
    app.insert_resource(PresentationProofState {
        width: width.max(1),
        height: height.max(1),
        focused: true,
        destroyed: false,
        frame: 0,
    })
    .init_resource::<PresentationArenaObjects>()
    .init_resource::<PresentationCombatState>()
    .add_plugins(BevyPresentationProofPlugin);
    app
}

pub fn build_lightyear_gameplay_app() -> App {
    let mut app = App::new();
    add_lightyear_plugins(&mut app);
    app.add_plugins(BevyGameplayPlugin);
    app.finish();
    app.cleanup();
    app
}

pub fn add_lightyear_plugins(app: &mut App) {
    let tick_duration = Duration::from_secs_f64(1.0 / FIXED_TICK_RATE);
    add_lightyear_gameplay_protocol(app);
    app.add_plugins(client::ClientPlugins { tick_duration });
    app.add_plugins(server::ServerPlugins { tick_duration });
}

pub fn add_lightyear_gameplay_protocol(app: &mut App) {
    app.add_channel::<GameplayInputChannel>(ChannelSettings {
        mode: ChannelMode::SequencedUnreliable,
        send_frequency: Duration::default(),
        priority: 2.0,
    })
    .add_direction(NetworkDirection::ClientToServer);
    app.add_channel::<GameplaySnapshotChannel>(ChannelSettings {
        mode: ChannelMode::SequencedUnreliable,
        send_frequency: Duration::default(),
        priority: 1.0,
    })
    .add_direction(NetworkDirection::ServerToClient);
    app.register_message::<PlayerInput>()
        .add_direction(NetworkDirection::ClientToServer);
    app.register_message::<GameplaySnapshot>()
        .add_direction(NetworkDirection::ServerToClient);
}

pub fn spawn_player(
    world: &mut World,
    id: impl Into<String>,
    source: PlayerSource,
    position: [f32; 2],
) -> Entity {
    spawn_player_with_health(
        world,
        id,
        source,
        position,
        DEFAULT_PLAYER_HEALTH,
        DEFAULT_PLAYER_HEALTH,
    )
}

pub fn spawn_player_with_health(
    world: &mut World,
    id: impl Into<String>,
    source: PlayerSource,
    position: [f32; 2],
    health: i32,
    max_health: i32,
) -> Entity {
    spawn_player_with_weapon_state(world, id, source, position, health, max_health, "pistol")
}

pub fn spawn_player_with_weapon_state(
    world: &mut World,
    id: impl Into<String>,
    source: PlayerSource,
    position: [f32; 2],
    health: i32,
    max_health: i32,
    requested_weapon: &str,
) -> Entity {
    let max_health = max_health.max(1);
    let health = health.clamp(0, max_health);
    world
        .spawn((
            Player {
                id: id.into(),
                source,
                status: if health > 0 { "alive" } else { "down" }.to_owned(),
                health,
                max_health,
            },
            Position(Vec2::from_array(position)),
            KnockbackVelocity(Vec2::ZERO),
            MovementIntent(Vec2::ZERO),
            AimDirection(Vec2::X),
            InputCursor { last_input_seq: 0 },
            FireIntent(false),
            create_player_weapons(requested_weapon),
        ))
        .id()
}

pub fn spawn_zombie(world: &mut World, id: impl Into<String>, position: [f32; 2]) -> Entity {
    spawn_zombie_entity(
        world,
        create_zombie(id.into(), "zombie", "active", None, None, None),
        position,
    )
}

fn spawn_zombie_entity(world: &mut World, zombie: Zombie, position: [f32; 2]) -> Entity {
    world
        .spawn((
            zombie,
            Position(Vec2::from_array(position)),
            Velocity(Vec2::ZERO),
            KnockbackVelocity(Vec2::ZERO),
        ))
        .id()
}

pub fn spawn_arena_object(world: &mut World, registration: ArenaObjectRegistration) -> Entity {
    let max_health = registration.max_health.unwrap_or(100);

    world
        .spawn((
            ArenaObject {
                id: registration.id,
                kind: registration.kind,
                status: "intact".to_owned(),
                solid: registration.solid,
                body_mode: read_body_mode(registration.body_mode.as_deref()).to_owned(),
                gameplay_relevant: true,
                damage: registration.damage.unwrap_or(15),
                health: registration.health.unwrap_or(max_health),
                max_health,
            },
            Position(Vec2::from_array(registration.position)),
            Size(Vec2::from_array(registration.size)),
            Velocity(Vec2::ZERO),
            KnockbackVelocity(Vec2::ZERO),
        ))
        .id()
}

pub fn spawn_pickup(world: &mut World, registration: PickupRegistration) -> Entity {
    world
        .spawn((
            Pickup {
                id: registration.id,
                kind: read_pickup_kind(&registration.kind).to_owned(),
                amount: registration.amount,
                available: true,
            },
            Position(Vec2::from_array(registration.position)),
        ))
        .id()
}

fn create_player_weapons(requested_weapon: &str) -> PlayerWeapons {
    let mut weapons = PlayerWeapons {
        current_weapon: "pistol".to_owned(),
        pistol: PlayerWeaponState {
            available: true,
            ammo: None,
            cooldown_ticks_remaining: 0,
        },
        shotgun: PlayerWeaponState {
            available: false,
            ammo: Some(0),
            cooldown_ticks_remaining: 0,
        },
        grenade: PlayerWeaponState {
            available: false,
            ammo: Some(0),
            cooldown_ticks_remaining: 0,
        },
        wall: PlayerWeaponState {
            available: true,
            ammo: Some(BUILD_WALL_STARTING_USES),
            cooldown_ticks_remaining: 0,
        },
        barrel: PlayerWeaponState {
            available: true,
            ammo: Some(BUILD_BARREL_STARTING_USES),
            cooldown_ticks_remaining: 0,
        },
    };

    if requested_weapon == "shotgun" {
        weapons.shotgun.available = true;
        weapons.shotgun.ammo = Some(SHOTGUN_STARTING_AMMO);
    }
    if requested_weapon == "grenade" {
        weapons.grenade.available = true;
        weapons.grenade.ammo = Some(GRENADE_STARTING_AMMO);
    }
    if weapon_available(&weapons, requested_weapon) {
        weapons.current_weapon = requested_weapon.to_owned();
    }

    weapons
}

pub fn queue_player_input(world: &mut World, input: PlayerInput) {
    world.resource_mut::<PendingPlayerInputs>().queue(input);
}

#[wasm_bindgen]
impl BevyGameplaySimulation {
    #[wasm_bindgen(constructor)]
    pub fn new() -> BevyGameplaySimulation {
        BevyGameplaySimulation {
            app: build_headless_gameplay_app(),
        }
    }

    #[wasm_bindgen(js_name = newLightyear)]
    pub fn new_lightyear() -> BevyGameplaySimulation {
        BevyGameplaySimulation {
            app: build_lightyear_gameplay_app(),
        }
    }

    #[wasm_bindgen(js_name = registerPlayer)]
    pub fn register_player(
        &mut self,
        id: String,
        source: String,
        x: f32,
        y: f32,
        health: i32,
        max_health: i32,
        current_weapon: String,
    ) -> Result<(), JsValue> {
        let source = match source.as_str() {
            "host-local" => PlayerSource::HostLocal,
            "guest" => PlayerSource::Guest,
            _ => return Err(JsValue::from_str("Unsupported player source.")),
        };

        if contains_player(self.app.world_mut(), &id) {
            return Err(JsValue::from_str("Player already exists."));
        }

        spawn_player_with_weapon_state(
            self.app.world_mut(),
            id,
            source,
            [x, y],
            health,
            max_health,
            &current_weapon,
        );
        Ok(())
    }

    #[wasm_bindgen(js_name = registerZombie)]
    #[allow(clippy::too_many_arguments)]
    pub fn register_zombie(
        &mut self,
        id: String,
        kind: String,
        status: String,
        x: f32,
        y: f32,
        wave_number: i32,
        spawn_started_tick: i32,
        spawn_activation_tick: i32,
        health: i32,
        max_health: i32,
        movement_speed: f32,
        contact_damage: u32,
        contact_radius: f32,
        attack_cooldown_ticks: u32,
        attack_cooldown_ticks_remaining: u32,
        contact_knockback_impulse: f32,
        score_value: u32,
    ) -> Result<(), JsValue> {
        if contains_zombie(self.app.world_mut(), &id) {
            return Err(JsValue::from_str("Zombie already exists."));
        }

        let max_health = if max_health > 0 {
            max_health
        } else {
            enemy_max_health(&kind)
        };
        let mut zombie = create_zombie(
            id,
            &kind,
            &status,
            non_negative_u32(wave_number),
            non_negative_u64(spawn_started_tick),
            non_negative_u64(spawn_activation_tick),
        );
        zombie.health = if health >= 0 { health } else { max_health };
        zombie.max_health = max_health;
        zombie.movement_speed = if movement_speed > 0.0 {
            movement_speed
        } else {
            enemy_movement_speed(&kind)
        };
        zombie.contact_damage = if contact_damage > 0 {
            contact_damage
        } else {
            enemy_contact_damage(&kind)
        };
        zombie.contact_radius = if contact_radius > 0.0 {
            contact_radius
        } else {
            enemy_contact_radius(&kind)
        };
        zombie.attack_cooldown_ticks = if attack_cooldown_ticks > 0 {
            attack_cooldown_ticks
        } else {
            enemy_attack_cooldown_ticks(&kind)
        };
        zombie.attack_cooldown_ticks_remaining = attack_cooldown_ticks_remaining;
        zombie.contact_knockback_impulse = if contact_knockback_impulse > 0.0 {
            contact_knockback_impulse
        } else {
            enemy_contact_knockback_impulse(&kind)
        };
        zombie.score_value = if score_value > 0 {
            score_value
        } else {
            enemy_score_value(&kind)
        };

        spawn_zombie_entity(self.app.world_mut(), zombie, [x, y]);
        Ok(())
    }

    #[wasm_bindgen(js_name = registerArenaObject)]
    #[allow(clippy::too_many_arguments)]
    pub fn register_arena_object(
        &mut self,
        id: String,
        kind: String,
        x: f32,
        y: f32,
        size_x: f32,
        size_y: f32,
        solid: bool,
        body_mode: String,
        damage: u32,
        health: u32,
        max_health: u32,
    ) -> Result<(), JsValue> {
        if contains_arena_object(self.app.world_mut(), &id) {
            return Err(JsValue::from_str("Arena object already exists."));
        }

        spawn_arena_object(
            self.app.world_mut(),
            ArenaObjectRegistration {
                id,
                kind,
                position: [x, y],
                size: [size_x, size_y],
                solid,
                body_mode: Some(body_mode),
                damage: Some(damage),
                health: Some(health),
                max_health: Some(max_health),
            },
        );
        Ok(())
    }

    #[wasm_bindgen(js_name = registerPickup)]
    pub fn register_pickup(
        &mut self,
        id: String,
        kind: String,
        x: f32,
        y: f32,
        amount: u32,
    ) -> Result<(), JsValue> {
        if contains_pickup(self.app.world_mut(), &id) {
            return Err(JsValue::from_str("Pickup already exists."));
        }

        spawn_pickup(
            self.app.world_mut(),
            PickupRegistration {
                id,
                kind,
                position: [x, y],
                amount,
            },
        );
        Ok(())
    }

    #[wasm_bindgen(js_name = removePlayer)]
    pub fn remove_player(&mut self, id: String) -> bool {
        remove_player(self.app.world_mut(), &id)
    }

    #[wasm_bindgen(js_name = removeZombie)]
    pub fn remove_zombie(&mut self, id: String) -> bool {
        remove_zombie(self.app.world_mut(), &id)
    }

    #[wasm_bindgen(js_name = removeArenaObject)]
    pub fn remove_arena_object(&mut self, id: String) -> bool {
        remove_arena_object(self.app.world_mut(), &id)
    }

    #[wasm_bindgen(js_name = removePickup)]
    pub fn remove_pickup(&mut self, id: String) -> bool {
        remove_pickup(self.app.world_mut(), &id)
    }

    pub fn reset(&mut self) {
        reset_gameplay_world(self.app.world_mut());
    }

    #[wasm_bindgen(js_name = createClientRawLink)]
    pub fn create_client_raw_link(
        &mut self,
        link_id: String,
        local_port: u16,
        remote_port: u16,
    ) -> Result<(), JsValue> {
        let world = self.app.world_mut();
        let entity = create_browser_raw_client_link(world, link_id, local_port, remote_port)
            .map_err(|error| JsValue::from_str(&error))?;
        mark_browser_raw_link_connected(world, entity);
        Ok(())
    }

    #[wasm_bindgen(js_name = createServerRawLink)]
    pub fn create_server_raw_link(
        &mut self,
        server_link_id: String,
        local_port: u16,
    ) -> Result<(), JsValue> {
        create_browser_raw_server_link(self.app.world_mut(), server_link_id, local_port)
            .map(|_| ())
            .map_err(|error| JsValue::from_str(&error))
    }

    #[wasm_bindgen(js_name = createServerPeerRawLink)]
    pub fn create_server_peer_raw_link(
        &mut self,
        server_link_id: String,
        peer_link_id: String,
        peer_port: u16,
    ) -> Result<(), JsValue> {
        let world = self.app.world_mut();
        let entity =
            create_browser_raw_server_peer_link(world, &server_link_id, peer_link_id, peer_port)
                .map_err(|error| JsValue::from_str(&error))?;
        mark_browser_raw_server_peer_connected(world, entity);
        Ok(())
    }

    #[wasm_bindgen(js_name = pushInboundRawPacket)]
    pub fn push_inbound_raw_packet(
        &mut self,
        link_id: String,
        packet: Vec<u8>,
    ) -> Result<(), JsValue> {
        push_inbound_raw_packet(self.app.world_mut(), &link_id, packet)
            .map_err(|error| JsValue::from_str(&error))
    }

    #[wasm_bindgen(js_name = queueOutboundRawPacket)]
    pub fn queue_outbound_raw_packet(
        &mut self,
        link_id: String,
        packet: Vec<u8>,
    ) -> Result<(), JsValue> {
        queue_outbound_raw_packet(self.app.world_mut(), &link_id, packet)
            .map_err(|error| JsValue::from_str(&error))
    }

    #[wasm_bindgen(js_name = queueNetworkPlayerInput)]
    #[allow(clippy::too_many_arguments)]
    pub fn queue_network_player_input(
        &mut self,
        link_id: String,
        player_id: String,
        input_seq: u32,
        movement_x: f32,
        movement_y: f32,
        aim_x: f32,
        aim_y: f32,
        firing: bool,
        switch_weapon: String,
    ) -> Result<(), JsValue> {
        queue_network_player_input(
            self.app.world_mut(),
            &link_id,
            PlayerInput {
                player_id,
                input_seq,
                movement: [movement_x, movement_y],
                aim: [aim_x, aim_y],
                firing,
                switch_weapon,
            },
        )
        .map_err(|error| JsValue::from_str(&error))
    }

    #[wasm_bindgen(js_name = drainNetworkSnapshots)]
    pub fn drain_network_snapshots(&mut self, link_id: String) -> Result<String, JsValue> {
        let snapshots = drain_network_gameplay_snapshots(self.app.world_mut(), &link_id);

        to_json_string(&snapshots)
    }

    #[wasm_bindgen(js_name = drainOutboundRawPackets)]
    pub fn drain_outbound_raw_packets(&mut self, link_id: String) -> Result<String, JsValue> {
        let packets = drain_outbound_raw_packets(self.app.world_mut(), &link_id)
            .map_err(|error| JsValue::from_str(&error))?;

        to_json_string(&packets)
    }

    #[wasm_bindgen(js_name = rawLinkSnapshot)]
    pub fn raw_link_snapshot(&mut self, link_id: String) -> Result<String, JsValue> {
        let snapshot = raw_link_snapshot(self.app.world_mut(), &link_id)
            .map_err(|error| JsValue::from_str(&error))?;

        to_json_string(&snapshot)
    }

    #[wasm_bindgen(js_name = queuePlayerInput)]
    #[allow(clippy::too_many_arguments)]
    pub fn queue_player_input(
        &mut self,
        player_id: String,
        input_seq: u32,
        movement_x: f32,
        movement_y: f32,
        aim_x: f32,
        aim_y: f32,
        firing: bool,
        switch_weapon: String,
    ) {
        queue_player_input(
            self.app.world_mut(),
            PlayerInput {
                player_id,
                input_seq,
                movement: [movement_x, movement_y],
                aim: [aim_x, aim_y],
                firing,
                switch_weapon,
            },
        );
    }

    #[wasm_bindgen(js_name = stepTicks)]
    pub fn step_ticks(&mut self, tick_count: u32) -> Result<String, JsValue> {
        for _ in 0..tick_count {
            self.app.update();
        }

        self.snapshot()
    }

    pub fn snapshot(&mut self) -> Result<String, JsValue> {
        to_json_string(&snapshot(self.app.world_mut()))
    }
}

#[wasm_bindgen]
impl BevyPresentationProof {
    #[wasm_bindgen(constructor)]
    pub fn new(width: u32, height: u32) -> BevyPresentationProof {
        BevyPresentationProof {
            app: build_presentation_proof_app(width, height),
        }
    }

    pub fn resize(&mut self, width: u32, height: u32) {
        let mut state = self
            .app
            .world_mut()
            .resource_mut::<PresentationProofState>();
        state.width = width.max(1);
        state.height = height.max(1);
    }

    #[wasm_bindgen(js_name = setFocused)]
    pub fn set_focused(&mut self, focused: bool) {
        self.app
            .world_mut()
            .resource_mut::<PresentationProofState>()
            .focused = focused;
    }

    #[wasm_bindgen(js_name = setArenaObjects)]
    pub fn set_arena_objects(&mut self, arena_objects_json: String) -> Result<(), JsValue> {
        let objects: Vec<PresentationArenaObjectSnapshot> =
            serde_json::from_str(&arena_objects_json)
                .map_err(|error| JsValue::from_str(&error.to_string()))?;

        self.app
            .world_mut()
            .resource_mut::<PresentationArenaObjects>()
            .objects = objects;

        Ok(())
    }

    #[wasm_bindgen(js_name = setCombatSnapshot)]
    pub fn set_combat_snapshot(&mut self, combat_json: String) -> Result<(), JsValue> {
        let combat: PresentationCombatState = serde_json::from_str(&combat_json)
            .map_err(|error| JsValue::from_str(&error.to_string()))?;

        *self
            .app
            .world_mut()
            .resource_mut::<PresentationCombatState>() = combat;

        Ok(())
    }

    #[wasm_bindgen(js_name = renderFrame)]
    pub fn render_frame(&mut self) -> Result<String, JsValue> {
        self.app.update();
        to_json_string(&presentation_proof_frame(self.app.world_mut()))
    }

    pub fn destroy(&mut self) {
        self.app
            .world_mut()
            .resource_mut::<PresentationProofState>()
            .destroyed = true;
    }
}

pub fn snapshot(world: &mut World) -> GameplaySnapshot {
    let tick = world.resource::<SimulationTick>().0;
    let match_progress = world.resource::<MatchProgress>().clone();
    let events = world.resource::<GameplayEvents>().current_tick.clone();

    let mut players = world
        .query::<(
            &Player,
            &Position,
            &KnockbackVelocity,
            &MovementIntent,
            &AimDirection,
            &FireIntent,
            &PlayerWeapons,
            &InputCursor,
            Option<&PlayerRevive>,
        )>()
        .iter(world)
        .map(
            |(
                player,
                position,
                knockback_velocity,
                movement,
                aim,
                fire,
                weapons,
                cursor,
                revive,
            )| {
                PlayerSnapshot {
                    id: player.id.clone(),
                    status: player.status.clone(),
                    position: position.0.to_array(),
                    knockback_velocity: knockback_velocity.0.to_array(),
                    movement_intent: movement.0.to_array(),
                    aim_direction: aim.0.to_array(),
                    firing: fire.0,
                    current_weapon: weapons.current_weapon.clone(),
                    weapons: PlayerWeaponInventorySnapshot {
                        pistol: weapons.pistol,
                        shotgun: weapons.shotgun,
                        grenade: weapons.grenade,
                        wall: weapons.wall,
                        barrel: weapons.barrel,
                    },
                    health: player.health,
                    max_health: player.max_health,
                    revive: revive.map(player_revive_snapshot),
                    last_input_seq: cursor.last_input_seq,
                }
            },
        )
        .collect::<Vec<_>>();
    players.sort_by(|left, right| left.id.cmp(&right.id));

    let mut zombies = world
        .query::<(&Zombie, &Position, &Velocity, &KnockbackVelocity)>()
        .iter(world)
        .map(
            |(zombie, position, velocity, knockback_velocity)| ZombieSnapshot {
                id: zombie.id.clone(),
                kind: zombie.kind.clone(),
                status: zombie.status.clone(),
                wave_number: zombie.wave_number,
                spawn_started_tick: zombie.spawn_started_tick,
                spawn_activation_tick: zombie.spawn_activation_tick,
                position: position.0.to_array(),
                velocity: velocity.0.to_array(),
                knockback_velocity: knockback_velocity.0.to_array(),
                health: zombie.health,
                max_health: zombie.max_health,
                movement_speed: zombie.movement_speed,
                contact_damage: zombie.contact_damage,
                contact_radius: zombie.contact_radius,
                attack_cooldown_ticks: zombie.attack_cooldown_ticks,
                attack_cooldown_ticks_remaining: zombie.attack_cooldown_ticks_remaining,
                contact_knockback_impulse: zombie.contact_knockback_impulse,
                score_value: zombie.score_value,
                target_player_id: zombie.target_player_id.clone(),
            },
        )
        .collect::<Vec<_>>();
    zombies.sort_by(|left, right| left.id.cmp(&right.id));

    let mut projectiles = world
        .query::<(&Projectile, &Position, &Velocity)>()
        .iter(world)
        .map(|(projectile, position, velocity)| ProjectileSnapshot {
            id: projectile.id.clone(),
            kind: projectile.kind.clone(),
            owner_id: projectile.owner_id.clone(),
            position: position.0.to_array(),
            velocity: velocity.0.to_array(),
            damage: projectile.damage,
            knockback_impulse: projectile.knockback_impulse,
            blast_radius: projectile.blast_radius,
            age_ticks: projectile.age_ticks,
            lifetime_ticks: projectile.lifetime_ticks,
        })
        .collect::<Vec<_>>();
    projectiles.sort_by(|left, right| left.id.cmp(&right.id));

    let mut arena_objects = world
        .query::<(
            &ArenaObject,
            &Position,
            &Size,
            &Velocity,
            &KnockbackVelocity,
        )>()
        .iter(world)
        .map(
            |(arena_object, position, size, velocity, knockback_velocity)| ArenaObjectSnapshot {
                id: arena_object.id.clone(),
                kind: arena_object.kind.clone(),
                status: arena_object.status.clone(),
                position: position.0.to_array(),
                size: size.0.to_array(),
                velocity: velocity.0.to_array(),
                knockback_velocity: knockback_velocity.0.to_array(),
                solid: arena_object.solid,
                body_mode: arena_object.body_mode.clone(),
                gameplay_relevant: arena_object.gameplay_relevant,
                damage: arena_object.damage,
                health: arena_object.health,
                max_health: arena_object.max_health,
            },
        )
        .collect::<Vec<_>>();
    arena_objects.sort_by(|left, right| left.id.cmp(&right.id));

    let mut pickups = world
        .query::<(&Pickup, &Position)>()
        .iter(world)
        .map(|(pickup, position)| PickupSnapshot {
            id: pickup.id.clone(),
            kind: pickup.kind.clone(),
            position: position.0.to_array(),
            amount: pickup.amount,
            available: pickup.available,
        })
        .collect::<Vec<_>>();
    pickups.sort_by(|left, right| left.id.cmp(&right.id));

    GameplaySnapshot {
        tick,
        match_state: MatchSnapshot {
            lifecycle: match_progress.lifecycle,
            started_at_tick: match_progress.started_at_tick,
            ended_at_tick: match_progress.ended_at_tick,
            result: match_progress.result,
        },
        score: match_progress.score,
        enemy_defeat_count: match_progress.enemy_defeat_count,
        players,
        zombies,
        arena_objects,
        pickups,
        projectiles,
        events,
        wave_state: wave_snapshot(world),
    }
}

fn player_revive_snapshot(revive: &PlayerRevive) -> PlayerReviveSnapshot {
    PlayerReviveSnapshot {
        reviver_player_id: revive.reviver_player_id.clone(),
        progress_ticks: revive.progress_ticks,
        required_ticks: revive.required_ticks,
        radius: revive.radius,
        combat_block_radius: revive.combat_block_radius,
        blocked_by_enemy_id: revive.blocked_by_enemy_id.clone(),
    }
}

fn wave_snapshot(world: &mut World) -> WaveSnapshot {
    let (
        wave,
        phase,
        budget,
        spawned,
        defeated,
        active_enemy_cap,
        spawn_every_ticks,
        next_spawn_tick,
        intermission_ticks_remaining,
        entrance_index,
    ) = {
        let wave_state = world.resource::<WaveState>();
        (
            wave_state.wave,
            wave_state.phase.clone(),
            wave_state.budget,
            wave_state.spawned,
            wave_state.defeated,
            wave_state.active_enemy_cap,
            wave_state.spawn_every_ticks,
            wave_state.next_spawn_tick,
            wave_state.intermission_ticks_remaining,
            wave_state.entrance_index,
        )
    };

    WaveSnapshot {
        wave,
        phase,
        budget,
        spawned,
        defeated,
        active_enemy_cap,
        spawn_every_ticks,
        next_spawn_tick,
        intermission_ticks_remaining,
        entrance_index,
        entrances: entrance_positions(world)
            .into_iter()
            .map(|position| position.to_array())
            .collect(),
    }
}

fn advance_presentation_proof_frame(mut state: ResMut<PresentationProofState>) {
    if !state.destroyed {
        state.frame += 1;
    }
}

const PRESENTATION_ARENA_HALF_EXTENT: f32 = 17.5;
const PRESENTATION_WALL_CENTER: f32 = 18.0;
const PRESENTATION_TERRAIN_TILE_SIZE: f32 = 2.5;
const PRESENTATION_WORLD_DEPTH_BASE: f32 = 1000.0;
const PRESENTATION_WORLD_DEPTH_STEP: f32 = 10.0;
const PRESENTATION_CENTER_ANCHOR: [f32; 2] = [0.5, 0.5];
const PRESENTATION_PROP_ANCHOR: [f32; 2] = [0.5, 0.76];
const PRESENTATION_FOOT_ANCHOR: [f32; 2] = [0.5, 0.84];
const PRESENTATION_PICKUP_ANCHOR: [f32; 2] = [0.5, 0.74];
const PRESENTATION_EFFECT_LIMIT: usize = 48;
const PRESENTATION_ACTOR_DIRECTIONS: [&str; 8] = [
    "east",
    "southeast",
    "south",
    "southwest",
    "west",
    "northwest",
    "north",
    "northeast",
];

fn presentation_proof_frame(world: &World) -> PresentationProofFrame {
    let state = world.resource::<PresentationProofState>();
    let arena_objects = world.resource::<PresentationArenaObjects>();
    let combat = world.resource::<PresentationCombatState>();

    PresentationProofFrame {
        frame: state.frame,
        canvas_width: state.width,
        canvas_height: state.height,
        focused: state.focused,
        destroyed: state.destroyed,
        background_color: "#080a08".to_owned(),
        world_half_extent: PRESENTATION_WALL_CENTER,
        tile_size: PRESENTATION_TERRAIN_TILE_SIZE,
        assets: presentation_proof_assets(),
        tiles: presentation_terrain_tiles(state.focused),
        floor_decals: presentation_floor_decals(state.focused),
        static_props: presentation_static_props(state.focused),
        arena_objects: presentation_arena_object_sprites(&arena_objects.objects, state.focused),
        combat_sprites: presentation_combat_sprites(combat, state.focused),
    }
}

fn presentation_proof_assets() -> Vec<PresentationProofAsset> {
    let mut assets = [
        ("floor", "/assets/game/v1/arena/floor-tile.png"),
        (
            "floor-cracked",
            "/assets/game/v1/arena/floor-tile-cracked.png",
        ),
        (
            "floor-scorched",
            "/assets/game/v1/arena/floor-tile-scorched.png",
        ),
        ("floor-worn", "/assets/game/v1/arena/floor-tile-worn.png"),
        ("wall-block", "/assets/game/v1/arena/wall-block.png"),
        ("wall-corner", "/assets/game/v1/arena/wall-corner.png"),
        (
            "entrance-marker",
            "/assets/game/v1/arena/entrance-marker.png",
        ),
        ("spawn-marker", "/assets/game/v1/arena/spawn-marker.png"),
        ("buildable-wall", "/assets/game/v1/arena/buildable-wall.png"),
        ("floor-crack", "/assets/game/v1/arena/floor-crack.png"),
        ("scorch-mark", "/assets/game/v1/arena/scorch-mark.png"),
        ("crate", "/assets/game/v1/breakables/crate.png"),
        ("barrel", "/assets/game/v1/breakables/barrel.png"),
        (
            "placed-barrel",
            "/assets/game/v1/breakables/placed-barrel.png",
        ),
        ("weapon.pistol", "/assets/game/v1/weapons/pistol.png"),
        ("weapon.shotgun", "/assets/game/v1/weapons/shotgun.png"),
        ("weapon.grenade", "/assets/game/v1/weapons/grenade.png"),
        (
            "projectile.pistol-round",
            "/assets/game/v1/projectiles/pistol-round.png",
        ),
        (
            "projectile.shotgun-pellet",
            "/assets/game/v1/projectiles/shotgun-pellet.png",
        ),
        (
            "projectile.grenade",
            "/assets/game/v1/projectiles/grenade.png",
        ),
        ("pickup.health", "/assets/game/v1/pickups/health.png"),
        ("pickup.ammo", "/assets/game/v1/pickups/ammo.png"),
        ("pickup.shotgun", "/assets/game/v1/pickups/shotgun.png"),
        ("pickup.grenades", "/assets/game/v1/pickups/grenades.png"),
        (
            "effect.explosion-core",
            "/assets/game/v1/effects/explosion-core.png",
        ),
        (
            "effect.ground-shadow",
            "/assets/game/v1/effects/ground-shadow.png",
        ),
        ("effect.hit-spark", "/assets/game/v1/effects/hit-spark.png"),
        (
            "effect.muzzle-flash",
            "/assets/game/v1/effects/muzzle-flash.png",
        ),
        (
            "effect.blast-ring",
            "/assets/game/v1/effects/blast-ring.png",
        ),
        (
            "effect.revive-pulse",
            "/assets/game/v1/effects/revive-pulse.png",
        ),
        ("ui.downed-marker", "/assets/game/v1/ui/downed-marker.png"),
        ("ui.wave-marker", "/assets/game/v1/ui/wave-marker.png"),
        (
            "ui.local-player-marker",
            "/assets/game/v1/ui/local-player-marker.png",
        ),
        (
            "ui.remote-player-marker",
            "/assets/game/v1/ui/remote-player-marker.png",
        ),
        (
            "ui.player-nameplate",
            "/assets/game/v1/ui/player-nameplate.png",
        ),
        ("ui.health-bar", "/assets/game/v1/ui/health-bar.png"),
        ("ui.ammo-pips", "/assets/game/v1/ui/ammo-pips.png"),
        ("ui.danger-marker", "/assets/game/v1/ui/danger-marker.png"),
        ("ui.status-chevron", "/assets/game/v1/ui/status-chevron.png"),
    ]
    .into_iter()
    .map(|(id, path)| PresentationProofAsset {
        id: id.to_owned(),
        path: path.to_owned(),
    })
    .collect::<Vec<_>>();

    for slot in 1..=16 {
        for direction in PRESENTATION_ACTOR_DIRECTIONS {
            assets.push(PresentationProofAsset {
                id: format!("player.p{slot:02}.{direction}"),
                path: format!("/assets/game/v1/characters/player-p{slot:02}-{direction}.png"),
            });
        }
    }

    for (alias, slot) in [("player.host", 1), ("player.guest", 2)] {
        for direction in PRESENTATION_ACTOR_DIRECTIONS {
            assets.push(PresentationProofAsset {
                id: format!("{alias}.{direction}"),
                path: format!("/assets/game/v1/characters/player-p{slot:02}-{direction}.png"),
            });
        }
    }

    for enemy_kind in ["zombie", "brute", "runner"] {
        for direction in PRESENTATION_ACTOR_DIRECTIONS {
            assets.push(PresentationProofAsset {
                id: format!("enemy.{enemy_kind}.{direction}"),
                path: format!("/assets/game/v1/characters/enemy-{enemy_kind}-{direction}.png"),
            });
        }
    }

    assets
}

fn presentation_terrain_tiles(focused: bool) -> Vec<PresentationProofTile> {
    let tile_count =
        (PRESENTATION_ARENA_HALF_EXTENT * 2.0 / PRESENTATION_TERRAIN_TILE_SIZE).ceil() as u32;
    let start = -PRESENTATION_ARENA_HALF_EXTENT + PRESENTATION_TERRAIN_TILE_SIZE / 2.0;
    let mut tiles = Vec::with_capacity((tile_count * tile_count) as usize);

    for y in 0..tile_count {
        for x in 0..tile_count {
            let hash = presentation_tile_hash(x, y);
            tiles.push(PresentationProofTile {
                id: format!("arena-floor:{x}:{y}"),
                x: start + x as f32 * PRESENTATION_TERRAIN_TILE_SIZE,
                y: start + y as f32 * PRESENTATION_TERRAIN_TILE_SIZE,
                size: PRESENTATION_TERRAIN_TILE_SIZE,
                asset_id: presentation_tile_asset_id(hash).to_owned(),
                rotation: ((hash >> 3) % 4) as f32 * core::f32::consts::FRAC_PI_2,
                alpha: if focused { 1.0 } else { 0.62 },
                z_index: -1000,
            });
        }
    }

    tiles
}

fn presentation_floor_decals(focused: bool) -> Vec<PresentationProofSprite> {
    vec![
        presentation_sprite(
            "floor-decal:crack-west",
            "floor-decal",
            "floor-crack",
            [-7.5, -3.75],
            [2.4, 2.4],
            PRESENTATION_CENTER_ANCHOR,
            0.0,
            if focused { 0.58 } else { 0.36 },
            -900,
        ),
        presentation_sprite(
            "floor-decal:crack-south",
            "floor-decal",
            "floor-crack",
            [4.25, 9.25],
            [2.1, 2.1],
            PRESENTATION_CENTER_ANCHOR,
            core::f32::consts::FRAC_PI_2,
            if focused { 0.52 } else { 0.32 },
            -900,
        ),
        presentation_sprite(
            "floor-decal:scorch-north",
            "floor-decal",
            "scorch-mark",
            [8.5, -7.0],
            [2.8, 2.8],
            PRESENTATION_CENTER_ANCHOR,
            0.0,
            if focused { 0.64 } else { 0.4 },
            -890,
        ),
        presentation_sprite(
            "floor-decal:scorch-mid",
            "floor-decal",
            "scorch-mark",
            [-2.75, 5.5],
            [2.3, 2.3],
            PRESENTATION_CENTER_ANCHOR,
            core::f32::consts::PI,
            if focused { 0.54 } else { 0.34 },
            -890,
        ),
    ]
}

fn presentation_static_props(focused: bool) -> Vec<PresentationProofSprite> {
    [
        (
            "arena-corner:north-west",
            [-PRESENTATION_WALL_CENTER, -PRESENTATION_WALL_CENTER],
            0.0,
        ),
        (
            "arena-corner:north-east",
            [PRESENTATION_WALL_CENTER, -PRESENTATION_WALL_CENTER],
            core::f32::consts::FRAC_PI_2,
        ),
        (
            "arena-corner:south-east",
            [PRESENTATION_WALL_CENTER, PRESENTATION_WALL_CENTER],
            core::f32::consts::PI,
        ),
        (
            "arena-corner:south-west",
            [-PRESENTATION_WALL_CENTER, PRESENTATION_WALL_CENTER],
            core::f32::consts::PI + core::f32::consts::FRAC_PI_2,
        ),
    ]
    .into_iter()
    .map(|(id, position, rotation)| {
        presentation_sprite(
            id,
            "arena-corner",
            "wall-corner",
            position,
            [1.35, 1.35],
            PRESENTATION_CENTER_ANCHOR,
            rotation,
            if focused { 1.0 } else { 0.62 },
            presentation_world_depth(position[1], 5.0),
        )
    })
    .collect()
}

fn presentation_arena_object_sprites(
    arena_objects: &[PresentationArenaObjectSnapshot],
    focused: bool,
) -> Vec<PresentationProofSprite> {
    let mut sprites: Vec<_> = arena_objects
        .iter()
        .filter(|arena_object| arena_object.status != "destroyed")
        .map(|arena_object| presentation_arena_object_sprite(arena_object, focused))
        .collect();

    sprites.sort_by(|left, right| {
        left.z_index
            .cmp(&right.z_index)
            .then_with(|| left.id.cmp(&right.id))
    });
    sprites
}

fn presentation_combat_sprites(
    combat: &PresentationCombatState,
    focused: bool,
) -> Vec<PresentationProofSprite> {
    let mut sprites = Vec::new();

    for pickup in combat.pickups.iter().filter(|pickup| pickup.available) {
        let z_index = presentation_world_depth(pickup.position[1], 6.0);
        sprites.push(presentation_sprite(
            &format!("pickup:{}", pickup.id),
            "pickup",
            presentation_pickup_asset_id(&pickup.kind),
            pickup.position,
            [1.12, 1.12],
            PRESENTATION_PICKUP_ANCHOR,
            0.0,
            if focused { 1.0 } else { 0.62 },
            z_index,
        ));
    }

    for projectile in &combat.projectiles {
        let z_index = presentation_world_depth(projectile.position[1], 18.0);
        sprites.push(presentation_sprite(
            &format!("projectile:{}", projectile.id),
            "projectile",
            presentation_projectile_asset_id(&projectile.kind),
            projectile.position,
            presentation_projectile_size(projectile),
            PRESENTATION_CENTER_ANCHOR,
            presentation_vector_angle(projectile.velocity),
            if focused { 1.0 } else { 0.62 },
            z_index,
        ));

        if let Some(radius) = projectile.blast_radius {
            let fuse_progress = presentation_ratio(
                projectile.age_ticks as f32,
                projectile.lifetime_ticks.max(1) as f32,
            );
            let mut blast = presentation_sprite(
                &format!("ui:grenade-blast:{}", projectile.id),
                "ui-marker",
                "ui.wave-marker",
                projectile.position,
                [radius * 2.0, radius * 2.0],
                PRESENTATION_CENTER_ANCHOR,
                0.0,
                0.16 + fuse_progress * 0.18,
                presentation_ui_depth(projectile.position[1], 8.0),
            );
            blast.progress = Some(fuse_progress);
            sprites.push(blast);
        }
    }

    let player_positions = combat
        .players
        .iter()
        .map(|player| (player.id.clone(), player.position))
        .collect::<HashMap<_, _>>();

    for enemy in combat
        .enemies
        .iter()
        .filter(|enemy| enemy.status != "defeated")
    {
        let direction = presentation_actor_direction(presentation_enemy_facing(enemy));
        let scale = match enemy.kind.as_str() {
            "brute" => 1.5,
            "runner" => 1.16,
            _ => 1.28,
        };
        let mut enemy_sprite = presentation_sprite(
            &format!("enemy:{}", enemy.id),
            "enemy",
            &format!(
                "enemy.{}.{}",
                presentation_enemy_kind(&enemy.kind),
                direction
            ),
            enemy.position,
            [scale, scale],
            PRESENTATION_FOOT_ANCHOR,
            0.0,
            presentation_enemy_alpha(enemy, combat.tick, focused),
            presentation_world_depth(enemy.position[1], 12.0),
        );
        enemy_sprite.label = Some(enemy.kind.clone());
        sprites.push(enemy_sprite);

        if enemy.status == "spawning" {
            let mut warning = presentation_sprite(
                &format!("effect:spawn-warning:{}", enemy.id),
                "effect",
                "ui.wave-marker",
                enemy.position,
                [1.4, 1.4],
                PRESENTATION_CENTER_ANCHOR,
                0.0,
                if focused { 0.48 } else { 0.28 },
                presentation_world_depth(enemy.position[1], 2.0),
            );
            warning.tint = Some(0xff6674);
            sprites.push(warning);
        }
    }

    for (index, player) in combat.players.iter().enumerate() {
        let direction = presentation_actor_direction(player.aim_direction);
        let player_asset_id = presentation_player_asset_id(&player.id, index, direction);
        let alpha = if player.status == "down" { 0.62 } else { 1.0 };
        sprites.push(presentation_sprite(
            &format!("player:{}", player.id),
            "player",
            &player_asset_id,
            player.position,
            [1.46, 1.46],
            PRESENTATION_FOOT_ANCHOR,
            0.0,
            if focused { alpha } else { alpha * 0.62 },
            presentation_world_depth(player.position[1], 14.0),
        ));

        sprites.extend(presentation_player_hud_sprites(
            player,
            index,
            combat,
            player_positions
                .get(&player.id)
                .copied()
                .unwrap_or(player.position),
            focused,
        ));
    }

    sprites.extend(presentation_event_effect_sprites(combat, focused));

    sprites.sort_by(|left, right| {
        left.z_index
            .cmp(&right.z_index)
            .then_with(|| left.id.cmp(&right.id))
    });
    sprites
}

fn presentation_arena_object_sprite(
    arena_object: &PresentationArenaObjectSnapshot,
    focused: bool,
) -> PresentationProofSprite {
    let anchor = if matches!(arena_object.kind.as_str(), "entrance" | "spawn") {
        PRESENTATION_CENTER_ANCHOR
    } else {
        PRESENTATION_PROP_ANCHOR
    };
    let z_index = if matches!(arena_object.kind.as_str(), "entrance" | "spawn") {
        presentation_world_depth(arena_object.position[1], 1.0)
    } else {
        presentation_world_depth(arena_object.position[1] + arena_object.size[1] * 0.5, 8.0)
    };

    presentation_sprite(
        &format!("arena-object:{}", arena_object.id),
        &arena_object.kind,
        presentation_arena_object_asset_id(arena_object),
        arena_object.position,
        arena_object.size,
        anchor,
        0.0,
        if focused {
            if arena_object.solid {
                1.0
            } else {
                0.88
            }
        } else {
            0.62
        },
        z_index,
    )
}

fn presentation_sprite(
    id: &str,
    kind: &str,
    asset_id: &str,
    position: [f32; 2],
    size: [f32; 2],
    anchor: [f32; 2],
    rotation: f32,
    alpha: f32,
    z_index: i32,
) -> PresentationProofSprite {
    PresentationProofSprite {
        id: id.to_owned(),
        kind: kind.to_owned(),
        asset_id: asset_id.to_owned(),
        x: position[0],
        y: position[1],
        width: size[0],
        height: size[1],
        anchor_x: anchor[0],
        anchor_y: anchor[1],
        rotation,
        alpha,
        z_index,
        label: None,
        progress: None,
        tint: None,
    }
}

fn presentation_arena_object_asset_id(arena_object: &PresentationArenaObjectSnapshot) -> &str {
    match arena_object.kind.as_str() {
        "barrel" if arena_object.id.contains("-barrel-build-") => "placed-barrel",
        "barrel" => "barrel",
        "crate" => "crate",
        "entrance" => "entrance-marker",
        "spawn" => "spawn-marker",
        "wall" if arena_object.id.contains("-wall-build-") => "buildable-wall",
        "wall" => "wall-block",
        _ => "wall-block",
    }
}

fn presentation_player_hud_sprites(
    player: &PresentationPlayerSnapshot,
    index: usize,
    combat: &PresentationCombatState,
    position: [f32; 2],
    focused: bool,
) -> Vec<PresentationProofSprite> {
    let mut sprites = Vec::new();
    let label = combat
        .player_labels
        .get(&player.id)
        .cloned()
        .unwrap_or_else(|| format!("P{}", index + 1));
    let local = combat.local_player_ids.iter().any(|id| id == &player.id);

    let mut nameplate = presentation_sprite(
        &format!("ui:nameplate:{}", player.id),
        "nameplate",
        "ui.player-nameplate",
        [position[0], position[1] - 1.42],
        [1.55, 0.42],
        PRESENTATION_CENTER_ANCHOR,
        0.0,
        if focused { 0.92 } else { 0.56 },
        presentation_ui_depth(position[1], 36.0),
    );
    nameplate.label = Some(label);
    sprites.push(nameplate);

    let marker_asset = if local {
        "ui.local-player-marker"
    } else {
        "ui.remote-player-marker"
    };
    sprites.push(presentation_sprite(
        &format!("ui:marker:{}", player.id),
        "ui-marker",
        marker_asset,
        [position[0] - 0.64, position[1] - 1.42],
        [0.34, 0.34],
        PRESENTATION_CENTER_ANCHOR,
        0.0,
        if focused { 0.96 } else { 0.58 },
        presentation_ui_depth(position[1], 37.0),
    ));

    if player.status == "alive" {
        let mut health = presentation_sprite(
            &format!("ui:health:{}", player.id),
            "ui-marker",
            "ui.health-bar",
            [position[0], position[1] - 1.86],
            [1.18, 0.18],
            PRESENTATION_CENTER_ANCHOR,
            0.0,
            if focused { 0.96 } else { 0.58 },
            presentation_ui_depth(position[1], 34.0),
        );
        health.progress = Some(presentation_ratio(
            player.health.max(0) as f32,
            player.max_health.max(1) as f32,
        ));
        sprites.push(health);

        let mut weapon = presentation_sprite(
            &format!("ui:weapon:{}", player.id),
            "ui-marker",
            presentation_weapon_asset_id(&player.current_weapon),
            [position[0] + 0.76, position[1] - 1.68],
            [0.46, 0.46],
            PRESENTATION_CENTER_ANCHOR,
            0.0,
            if focused { 0.98 } else { 0.58 },
            presentation_ui_depth(position[1], 35.0),
        );
        weapon.progress = player.weapons.get(&player.current_weapon).map(|weapon| {
            if weapon.cooldown_ticks_remaining > 0 {
                0.0
            } else {
                1.0
            }
        });
        sprites.push(weapon);

        let mut ammo = presentation_sprite(
            &format!("ui:ammo:{}", player.id),
            "ui-marker",
            "ui.ammo-pips",
            [position[0] - 0.76, position[1] - 1.68],
            [0.46, 0.46],
            PRESENTATION_CENTER_ANCHOR,
            0.0,
            if focused { 0.98 } else { 0.58 },
            presentation_ui_depth(position[1], 35.0),
        );
        ammo.progress = Some(presentation_ammo_ratio(player));
        sprites.push(ammo);
    } else {
        sprites.push(presentation_sprite(
            &format!("ui:downed:{}", player.id),
            "ui-marker",
            "ui.downed-marker",
            [position[0], position[1] - 1.0],
            [0.52, 0.52],
            PRESENTATION_CENTER_ANCHOR,
            0.0,
            if focused { 1.0 } else { 0.62 },
            presentation_ui_depth(position[1], 30.0),
        ));

        if let Some(progress) = player.revive_progress {
            let mut revive = presentation_sprite(
                &format!("ui:revive:{}", player.id),
                "ui-marker",
                "ui.wave-marker",
                position,
                [1.08 + progress * 0.7, 1.08 + progress * 0.7],
                PRESENTATION_CENTER_ANCHOR,
                0.0,
                if player.revive_blocked {
                    0.24
                } else {
                    0.18 + progress * 0.26
                },
                presentation_ui_depth(position[1], 26.0),
            );
            revive.progress = Some(progress);
            revive.tint = Some(if player.revive_blocked {
                0xff7a68
            } else if progress > 0.0 {
                0xf4c95d
            } else {
                0xb9c7a7
            });
            sprites.push(revive);
        }
    }

    sprites
}

fn presentation_event_effect_sprites(
    combat: &PresentationCombatState,
    focused: bool,
) -> Vec<PresentationProofSprite> {
    combat
        .events
        .iter()
        .filter_map(|event| presentation_event_effect_sprite(event, combat, focused))
        .take(PRESENTATION_EFFECT_LIMIT)
        .collect()
}

fn presentation_event_effect_sprite(
    event: &PresentationEventSnapshot,
    combat: &PresentationCombatState,
    focused: bool,
) -> Option<PresentationProofSprite> {
    let position = presentation_event_position(event, combat)?;
    let (asset_id, kind, size, alpha, tint) = match event.kind.as_str() {
        "weapon-fired" => (
            "effect.muzzle-flash",
            "effect",
            [0.54, 0.28],
            if focused { 0.95 } else { 0.58 },
            Some(0xfff2a8),
        ),
        "explosion" => (
            "effect.explosion-core",
            "effect",
            [event.radius.unwrap_or(1.0).clamp(1.0, 3.2); 2],
            if focused { 0.9 } else { 0.54 },
            None,
        ),
        "pickup-collected" | "player-revived" => (
            "effect.revive-pulse",
            "effect",
            [1.25, 1.25],
            if focused { 0.74 } else { 0.46 },
            Some(0x9fffd0),
        ),
        "player-downed" => (
            "ui.downed-marker",
            "effect",
            [0.9, 0.9],
            if focused { 0.88 } else { 0.52 },
            Some(0xffebe6),
        ),
        "enemy-defeated" | "breakable-destroyed" => (
            "effect.hit-spark",
            "effect",
            [0.82, 0.82],
            if focused { 0.82 } else { 0.5 },
            Some(0xfff0a4),
        ),
        _ => return None,
    };
    let mut sprite = presentation_sprite(
        &format!("effect:{}:{}", event.seq, event.kind),
        kind,
        asset_id,
        position,
        size,
        PRESENTATION_CENTER_ANCHOR,
        presentation_event_rotation(event, combat),
        alpha,
        presentation_world_depth(position[1], 28.0),
    );
    sprite.tint = tint;
    Some(sprite)
}

fn presentation_event_position(
    event: &PresentationEventSnapshot,
    combat: &PresentationCombatState,
) -> Option<[f32; 2]> {
    if let Some(position) = event.position {
        return Some(position);
    }
    if let Some(player_id) = &event.player_id {
        if let Some(player) = combat.players.iter().find(|player| &player.id == player_id) {
            return Some(player.position);
        }
    }
    if let Some(entity_id) = &event.entity_id {
        if let Some(enemy) = combat.enemies.iter().find(|enemy| &enemy.id == entity_id) {
            return Some(enemy.position);
        }
        if let Some(projectile) = combat
            .projectiles
            .iter()
            .find(|projectile| &projectile.id == entity_id)
        {
            return Some(projectile.position);
        }
        if let Some(pickup) = combat.pickups.iter().find(|pickup| &pickup.id == entity_id) {
            return Some(pickup.position);
        }
    }
    Some([0.0, 0.0])
}

fn presentation_event_rotation(
    event: &PresentationEventSnapshot,
    combat: &PresentationCombatState,
) -> f32 {
    if event.kind != "weapon-fired" {
        return 0.0;
    }
    event
        .player_id
        .as_ref()
        .and_then(|player_id| combat.players.iter().find(|player| &player.id == player_id))
        .map(|player| presentation_vector_angle(player.aim_direction))
        .unwrap_or(0.0)
}

fn presentation_player_asset_id(player_id: &str, index: usize, direction: &str) -> String {
    if player_id == "host" {
        return format!("player.host.{direction}");
    }
    if player_id == "guest" {
        return format!("player.guest.{direction}");
    }
    if let Some(slot) = presentation_local_player_slot(player_id) {
        return format!("player.p{slot:02}.{direction}");
    }
    if index < 16 {
        return format!("player.p{:02}.{direction}", index + 1);
    }
    format!("player.guest.{direction}")
}

fn presentation_local_player_slot(player_id: &str) -> Option<usize> {
    let slot = player_id.strip_prefix("player")?.parse::<usize>().ok()?;
    (1..=16).contains(&slot).then_some(slot)
}

fn presentation_enemy_facing(enemy: &PresentationEnemySnapshot) -> [f32; 2] {
    if let Some(target_position) = enemy.target_position {
        return [
            target_position[0] - enemy.position[0],
            target_position[1] - enemy.position[1],
        ];
    }
    if presentation_vector_length(enemy.velocity) > 0.001 {
        return enemy.velocity;
    }
    enemy.knockback_velocity
}

fn presentation_actor_direction(vector: [f32; 2]) -> &'static str {
    if vector[0] == 0.0 && vector[1] == 0.0 {
        return "east";
    }
    let degrees = (vector[1].atan2(vector[0]).to_degrees() + 360.0) % 360.0;
    let index = (degrees / 45.0).round() as usize % PRESENTATION_ACTOR_DIRECTIONS.len();
    PRESENTATION_ACTOR_DIRECTIONS[index]
}

fn presentation_vector_angle(vector: [f32; 2]) -> f32 {
    if vector[0] == 0.0 && vector[1] == 0.0 {
        0.0
    } else {
        vector[1].atan2(vector[0])
    }
}

fn presentation_vector_length(vector: [f32; 2]) -> f32 {
    (vector[0] * vector[0] + vector[1] * vector[1]).sqrt()
}

fn presentation_enemy_kind(kind: &str) -> &str {
    match kind {
        "brute" => "brute",
        "runner" => "runner",
        _ => "zombie",
    }
}

fn presentation_enemy_alpha(enemy: &PresentationEnemySnapshot, tick: u64, focused: bool) -> f32 {
    let base = if enemy.status == "spawning" {
        if let (Some(start), Some(end)) = (enemy.spawn_started_tick, enemy.spawn_activation_tick) {
            0.38 + presentation_ratio(
                tick.saturating_sub(start) as f32,
                end.saturating_sub(start).max(1) as f32,
            ) * 0.42
        } else {
            0.48
        }
    } else {
        1.0
    };
    if focused {
        base
    } else {
        base * 0.62
    }
}

fn presentation_projectile_asset_id(kind: &str) -> &str {
    match kind {
        "grenade" => "projectile.grenade",
        "shotgun-pellet" => "projectile.shotgun-pellet",
        _ => "projectile.pistol-round",
    }
}

fn presentation_projectile_size(projectile: &PresentationProjectileSnapshot) -> [f32; 2] {
    match projectile.kind.as_str() {
        "grenade" => [0.72, 0.72],
        "shotgun-pellet" => [0.46, 0.46],
        _ => [0.42, 0.42],
    }
}

fn presentation_pickup_asset_id(kind: &str) -> &str {
    match kind {
        "ammo" => "pickup.ammo",
        "shotgun" => "pickup.shotgun",
        "grenades" => "pickup.grenades",
        _ => "pickup.health",
    }
}

fn presentation_weapon_asset_id(kind: &str) -> &str {
    match kind {
        "shotgun" => "weapon.shotgun",
        "grenade" => "weapon.grenade",
        "wall" => "buildable-wall",
        "barrel" => "placed-barrel",
        _ => "weapon.pistol",
    }
}

fn presentation_ammo_ratio(player: &PresentationPlayerSnapshot) -> f32 {
    let Some(weapon) = player.weapons.get(&player.current_weapon) else {
        return 1.0;
    };
    let Some(ammo) = weapon.ammo else {
        return 1.0;
    };
    let full = match player.current_weapon.as_str() {
        "shotgun" => 8.0,
        "grenade" => 3.0,
        "wall" => 6.0,
        "barrel" => 2.0,
        _ => 1.0,
    };
    presentation_ratio(ammo as f32, full)
}

fn presentation_ratio(value: f32, max: f32) -> f32 {
    (value / max.max(1.0)).clamp(0.0, 1.0)
}

fn presentation_ui_depth(y: f32, offset: f32) -> i32 {
    (3000.0 + y * PRESENTATION_WORLD_DEPTH_STEP + offset).round() as i32
}

fn presentation_tile_asset_id(hash: u32) -> &'static str {
    match hash % 4 {
        0 => "floor",
        1 => "floor-cracked",
        2 => "floor-scorched",
        _ => "floor-worn",
    }
}

fn presentation_tile_hash(x: u32, y: u32) -> u32 {
    let mut hash = 2166136261u32;

    hash ^= x + 0x9e3779b9;
    hash = hash.wrapping_mul(16777619);
    hash ^= y + 0x85ebca6b;
    hash = hash.wrapping_mul(16777619);

    hash
}

fn presentation_world_depth(y: f32, offset: f32) -> i32 {
    (PRESENTATION_WORLD_DEPTH_BASE + y * PRESENTATION_WORLD_DEPTH_STEP + offset).round() as i32
}

fn presentation_default_aim_direction() -> [f32; 2] {
    [1.0, 0.0]
}

fn presentation_default_alive_status() -> String {
    "alive".to_owned()
}

fn presentation_default_weapon() -> String {
    "pistol".to_owned()
}

fn presentation_default_max_health() -> i32 {
    100
}

fn presentation_default_enemy_kind() -> String {
    "zombie".to_owned()
}

fn presentation_default_enemy_status() -> String {
    "active".to_owned()
}

fn presentation_default_projectile_lifetime() -> u16 {
    1
}

fn presentation_default_true() -> bool {
    true
}

fn to_json_string<T>(value: &T) -> Result<String, JsValue>
where
    T: Serialize + ?Sized,
{
    serde_json::to_string(value).map_err(|error| JsValue::from_str(&error.to_string()))
}

impl PendingPlayerInputs {
    fn queue(&mut self, input: PlayerInput) {
        let replace = self
            .latest_by_player
            .get(&input.player_id)
            .is_none_or(|current| input.input_seq > current.input_seq);

        if replace {
            self.latest_by_player.insert(input.player_id.clone(), input);
        }
    }

    fn remove_player(&mut self, player_id: &str) {
        self.latest_by_player.remove(player_id);
    }
}

fn contains_player(world: &mut World, player_id: &str) -> bool {
    world
        .query::<&Player>()
        .iter(world)
        .any(|player| player.id == player_id)
}

fn contains_zombie(world: &mut World, zombie_id: &str) -> bool {
    world
        .query::<&Zombie>()
        .iter(world)
        .any(|zombie| zombie.id == zombie_id)
}

fn contains_arena_object(world: &mut World, arena_object_id: &str) -> bool {
    world
        .query::<&ArenaObject>()
        .iter(world)
        .any(|arena_object| arena_object.id == arena_object_id)
}

fn contains_pickup(world: &mut World, pickup_id: &str) -> bool {
    world
        .query::<&Pickup>()
        .iter(world)
        .any(|pickup| pickup.id == pickup_id)
}

fn remove_player(world: &mut World, player_id: &str) -> bool {
    let entity = world
        .query::<(Entity, &Player)>()
        .iter(world)
        .find_map(|(entity, player)| (player.id == player_id).then_some(entity));

    let Some(entity) = entity else {
        return false;
    };

    world
        .resource_mut::<PendingPlayerInputs>()
        .remove_player(player_id);
    world.despawn(entity);
    true
}

fn remove_zombie(world: &mut World, zombie_id: &str) -> bool {
    let entity = world
        .query::<(Entity, &Zombie)>()
        .iter(world)
        .find_map(|(entity, zombie)| (zombie.id == zombie_id).then_some(entity));

    let Some(entity) = entity else {
        return false;
    };

    world.despawn(entity);
    true
}

fn remove_arena_object(world: &mut World, arena_object_id: &str) -> bool {
    let entity = world
        .query::<(Entity, &ArenaObject)>()
        .iter(world)
        .find_map(|(entity, arena_object)| (arena_object.id == arena_object_id).then_some(entity));

    let Some(entity) = entity else {
        return false;
    };

    world.despawn(entity);
    true
}

fn remove_pickup(world: &mut World, pickup_id: &str) -> bool {
    let entity = world
        .query::<(Entity, &Pickup)>()
        .iter(world)
        .find_map(|(entity, pickup)| (pickup.id == pickup_id).then_some(entity));

    let Some(entity) = entity else {
        return false;
    };

    world.despawn(entity);
    true
}

fn reset_gameplay_world(world: &mut World) {
    let entities = world
        .query_filtered::<Entity, Or<(
            With<Player>,
            With<Zombie>,
            With<Projectile>,
            With<ArenaObject>,
            With<Pickup>,
        )>>()
        .iter(world)
        .collect::<Vec<_>>();

    for entity in entities {
        world.despawn(entity);
    }

    *world.resource_mut::<SimulationTick>() = SimulationTick::default();
    *world.resource_mut::<PendingPlayerInputs>() = PendingPlayerInputs::default();
    *world.resource_mut::<ProjectileSequence>() = ProjectileSequence::default();
    *world.resource_mut::<BuildableSequence>() = BuildableSequence::default();
    *world.resource_mut::<MatchProgress>() = MatchProgress::default();
    *world.resource_mut::<GameplayEvents>() = GameplayEvents::default();
    *world.resource_mut::<WaveState>() = WaveState::default();
    *world.resource_mut::<ReceivedGameplaySnapshots>() = ReceivedGameplaySnapshots::default();
    *world.resource_mut::<NetworkGameplaySnapshotBroadcastCursor>() =
        NetworkGameplaySnapshotBroadcastCursor::default();
}

fn create_browser_raw_client_link(
    world: &mut World,
    link_id: String,
    local_port: u16,
    remote_port: u16,
) -> Result<Entity, String> {
    ensure_raw_link_id_available(world, &link_id)?;
    let entity = world
        .spawn((
            BrowserRawLink {
                id: link_id.clone(),
            },
            RawClient,
            Link::default(),
            LocalAddr(browser_raw_addr(local_port)),
            PeerAddr(browser_raw_addr(remote_port)),
            Linked,
        ))
        .id();
    world.flush();

    if let Err(error) = configure_raw_client_link_protocol(world, entity) {
        world.despawn(entity);
        return Err(error);
    }
    world
        .resource_mut::<BrowserRawLinks>()
        .by_id
        .insert(link_id, entity);
    Ok(entity)
}

fn create_browser_raw_server_link(
    world: &mut World,
    server_link_id: String,
    local_port: u16,
) -> Result<Entity, String> {
    ensure_raw_link_id_available(world, &server_link_id)?;
    let entity = world
        .spawn((
            BrowserRawLink {
                id: server_link_id.clone(),
            },
            RawServer,
            Link::default(),
            LocalAddr(browser_raw_addr(local_port)),
            Linked,
        ))
        .id();
    world.flush();

    world
        .resource_mut::<BrowserRawLinks>()
        .by_id
        .insert(server_link_id, entity);
    Ok(entity)
}

fn create_browser_raw_server_peer_link(
    world: &mut World,
    server_link_id: &str,
    peer_link_id: String,
    peer_port: u16,
) -> Result<Entity, String> {
    ensure_raw_link_id_available(world, &peer_link_id)?;
    let server = raw_link_entity(world, server_link_id)?;
    if !world.entity(server).contains::<RawServer>() {
        return Err("Server peer raw links require a raw server link id.".to_owned());
    }

    let entity = world
        .spawn((
            BrowserRawLink {
                id: peer_link_id.clone(),
            },
            LinkOf { server },
            Link::default(),
            PeerAddr(browser_raw_addr(peer_port)),
            Linked,
        ))
        .id();
    world.flush();

    if let Err(error) = configure_raw_server_peer_link_protocol(world, entity) {
        world.despawn(entity);
        return Err(error);
    }
    world
        .resource_mut::<BrowserRawLinks>()
        .by_id
        .insert(peer_link_id, entity);
    Ok(entity)
}

fn configure_raw_client_link_protocol(world: &mut World, entity: Entity) -> Result<(), String> {
    let channel_registry = world
        .remove_resource::<ChannelRegistry>()
        .ok_or_else(|| "Lightyear gameplay channels are not registered.".to_owned())?;
    let result = (|| {
        let mut transport = world.get_mut::<Transport>(entity).ok_or_else(|| {
            "Raw client links require a Lightyear Transport component.".to_owned()
        })?;
        transport.add_sender_from_registry::<GameplayInputChannel>(&channel_registry);
        transport.add_receiver_from_registry::<GameplaySnapshotChannel>(&channel_registry);
        Ok(())
    })();
    world.insert_resource(channel_registry);
    if result.is_ok() {
        refresh_raw_client_link_messages(world, entity);
    }
    result
}

fn configure_raw_server_peer_link_protocol(
    world: &mut World,
    entity: Entity,
) -> Result<(), String> {
    let channel_registry = world
        .remove_resource::<ChannelRegistry>()
        .ok_or_else(|| "Lightyear gameplay channels are not registered.".to_owned())?;
    let result = (|| {
        let mut transport = world.get_mut::<Transport>(entity).ok_or_else(|| {
            "Raw server peer links require a Lightyear Transport component.".to_owned()
        })?;
        transport.add_receiver_from_registry::<GameplayInputChannel>(&channel_registry);
        transport.add_sender_from_registry::<GameplaySnapshotChannel>(&channel_registry);
        Ok(())
    })();
    world.insert_resource(channel_registry);
    if result.is_ok() {
        refresh_raw_server_peer_link_messages(world, entity);
    }
    result
}

fn refresh_raw_client_link_messages(world: &mut World, entity: Entity) {
    world.entity_mut(entity).remove::<(
        MessageSender<PlayerInput>,
        MessageReceiver<GameplaySnapshot>,
    )>();
    world.flush();
    world.entity_mut(entity).insert((
        MessageSender::<PlayerInput>::default(),
        MessageReceiver::<GameplaySnapshot>::default(),
    ));
    world.flush();
}

fn refresh_raw_server_peer_link_messages(world: &mut World, entity: Entity) {
    world.entity_mut(entity).remove::<(
        MessageReceiver<PlayerInput>,
        MessageSender<GameplaySnapshot>,
    )>();
    world.flush();
    world.entity_mut(entity).insert((
        MessageReceiver::<PlayerInput>::default(),
        MessageSender::<GameplaySnapshot>::default(),
    ));
    world.flush();
}

fn mark_browser_raw_link_connected(world: &mut World, entity: Entity) {
    let local_addr = world
        .get::<LocalAddr>(entity)
        .map(|addr| addr.0)
        .expect("browser raw client links must have a local address");

    world.entity_mut(entity).insert((
        Connected,
        LocalId(PeerId::Raw(local_addr)),
        RemoteId(PeerId::Server),
    ));
}

fn mark_browser_raw_server_peer_connected(world: &mut World, entity: Entity) {
    let peer_addr = world
        .get::<PeerAddr>(entity)
        .map(|addr| addr.0)
        .expect("browser raw server peer links must have a peer address");

    world.entity_mut(entity).insert((
        Connected,
        LocalId(PeerId::Server),
        RemoteId(PeerId::Raw(peer_addr)),
        ClientOf,
    ));
}

fn push_inbound_raw_packet(
    world: &mut World,
    link_id: &str,
    packet: Vec<u8>,
) -> Result<(), String> {
    let entity = raw_link_entity(world, link_id)?;
    let mut link = world
        .get_mut::<Link>(entity)
        .ok_or_else(|| format!("Raw link {link_id} is missing its Lightyear Link component."))?;

    link.recv.push_raw(packet.into());
    Ok(())
}

fn queue_outbound_raw_packet(
    world: &mut World,
    link_id: &str,
    packet: Vec<u8>,
) -> Result<(), String> {
    let entity = raw_link_entity(world, link_id)?;
    let mut link = world
        .get_mut::<Link>(entity)
        .ok_or_else(|| format!("Raw link {link_id} is missing its Lightyear Link component."))?;

    link.send(packet.into());
    Ok(())
}

fn queue_network_player_input(
    world: &mut World,
    link_id: &str,
    input: PlayerInput,
) -> Result<(), String> {
    let entity = raw_link_entity(world, link_id)?;
    let mut sender = world
        .get_mut::<MessageSender<PlayerInput>>(entity)
        .ok_or_else(|| {
            format!("Raw link {link_id} cannot send Lightyear gameplay input messages.")
        })?;

    sender.send::<GameplayInputChannel>(input);
    Ok(())
}

fn drain_network_gameplay_snapshots(world: &mut World, link_id: &str) -> Vec<GameplaySnapshot> {
    world
        .resource_mut::<ReceivedGameplaySnapshots>()
        .by_link_id
        .remove(link_id)
        .unwrap_or_default()
}

fn drain_outbound_raw_packets(world: &mut World, link_id: &str) -> Result<Vec<Vec<u8>>, String> {
    let entity = raw_link_entity(world, link_id)?;
    let mut link = world
        .get_mut::<Link>(entity)
        .ok_or_else(|| format!("Raw link {link_id} is missing its Lightyear Link component."))?;

    Ok(link.send.drain().map(|packet| packet.to_vec()).collect())
}

fn raw_link_snapshot(world: &mut World, link_id: &str) -> Result<RawLinkSnapshot, String> {
    let entity = raw_link_entity(world, link_id)?;
    let entity_ref = world.entity(entity);
    let link = entity_ref
        .get::<Link>()
        .ok_or_else(|| format!("Raw link {link_id} is missing its Lightyear Link component."))?;

    Ok(RawLinkSnapshot {
        id: link_id.to_owned(),
        linked: entity_ref.contains::<Linked>(),
        connected: entity_ref.contains::<Connected>(),
        client_of_server: entity_ref.contains::<ClientOf>(),
        inbound_packet_count: link.recv.len(),
        outbound_packet_count: link.send.len(),
    })
}

fn ensure_raw_link_id_available(world: &World, link_id: &str) -> Result<(), String> {
    if world
        .resource::<BrowserRawLinks>()
        .by_id
        .contains_key(link_id)
    {
        return Err(format!("Raw link {link_id} already exists."));
    }

    Ok(())
}

fn raw_link_entity(world: &World, link_id: &str) -> Result<Entity, String> {
    world
        .resource::<BrowserRawLinks>()
        .by_id
        .get(link_id)
        .copied()
        .ok_or_else(|| format!("Raw link {link_id} does not exist."))
}

fn browser_raw_addr(port: u16) -> SocketAddr {
    SocketAddr::from(([127, 0, 0, 1], port))
}

fn receive_network_player_inputs(
    mut pending_inputs: ResMut<PendingPlayerInputs>,
    mut receivers: Query<&mut MessageReceiver<PlayerInput>, With<ClientOf>>,
) {
    for mut receiver in &mut receivers {
        for input in receiver.receive() {
            pending_inputs.queue(input);
        }
    }
}

fn broadcast_network_gameplay_snapshots(world: &mut World) {
    if world.resource::<SimulationTick>().0 == 0 {
        return;
    }

    let mut peers = world
        .query_filtered::<(Entity, &BrowserRawLink), (
            With<ClientOf>,
            With<Connected>,
            With<MessageSender<GameplaySnapshot>>,
        )>()
        .iter(world)
        .map(|(entity, link)| (link.id.clone(), entity))
        .collect::<Vec<_>>();

    if peers.is_empty() {
        return;
    }

    peers.sort_unstable_by(|left, right| left.0.cmp(&right.0));

    let peer_count = peers.len();
    let send_count = peer_count.min(NETWORK_GAMEPLAY_SNAPSHOT_PEERS_PER_TICK);
    let start_index = {
        let mut cursor = world.resource_mut::<NetworkGameplaySnapshotBroadcastCursor>();
        let start_index = cursor.next_index % peer_count;
        cursor.next_index = (start_index + send_count) % peer_count;
        start_index
    };
    let recipients = (0..send_count)
        .map(|offset| peers[(start_index + offset) % peer_count].1)
        .collect::<Vec<_>>();
    let gameplay_snapshot = snapshot(world);

    for entity in recipients {
        let Some(mut sender) = world.get_mut::<MessageSender<GameplaySnapshot>>(entity) else {
            continue;
        };

        sender.send::<GameplaySnapshotChannel>(gameplay_snapshot.clone());
    }
}

fn collect_network_gameplay_snapshots(
    mut received_snapshots: ResMut<ReceivedGameplaySnapshots>,
    mut receivers: Query<(&BrowserRawLink, &mut MessageReceiver<GameplaySnapshot>)>,
) {
    for (link, mut receiver) in &mut receivers {
        for gameplay_snapshot in receiver.receive() {
            received_snapshots
                .by_link_id
                .entry(link.id.clone())
                .or_default()
                .push(gameplay_snapshot);
        }
    }
}

fn advance_tick(mut tick: ResMut<SimulationTick>) {
    tick.0 += 1;
}

fn clear_gameplay_events(mut events: ResMut<GameplayEvents>) {
    events.current_tick.clear();
}

fn advance_wave_spawns(
    mut commands: Commands,
    tick: Res<SimulationTick>,
    mut wave_state: ResMut<WaveState>,
    mut gameplay_events: ResMut<GameplayEvents>,
    arena_objects: Query<(&ArenaObject, &Position)>,
    zombies: Query<&Zombie>,
) {
    let entrances = entrance_positions_from_query(&arena_objects);
    if wave_state.phase == "pending" && !entrances.is_empty() {
        start_wave(&mut wave_state, 1, tick.0);
        push_basic_gameplay_event(
            &mut gameplay_events,
            tick.0,
            "wave-started",
            Some(format!("wave-{}", wave_state.wave)),
            None,
        );
    }

    if wave_state.phase == "intermission" {
        wave_state.intermission_ticks_remaining =
            wave_state.intermission_ticks_remaining.saturating_sub(1);

        if wave_state.intermission_ticks_remaining > 0 {
            return;
        }

        let next_wave = wave_state.wave + 1;
        start_wave(&mut wave_state, next_wave, tick.0);
        push_basic_gameplay_event(
            &mut gameplay_events,
            tick.0,
            "wave-started",
            Some(format!("wave-{next_wave}")),
            None,
        );
    }

    if wave_state.phase != "spawning"
        || entrances.is_empty()
        || wave_state.spawned >= wave_state.budget
        || tick.0 < wave_state.next_spawn_tick.unwrap_or(u64::MAX)
        || current_wave_pressure_count(&zombies, wave_state.wave) >= wave_state.active_enemy_cap
    {
        return;
    }

    let spawn_number = wave_state.spawned + 1;
    let entrance_index = wave_state.entrance_index as usize % entrances.len();
    let position = entrances[entrance_index];
    let kind = wave_enemy_kind(wave_state.wave, spawn_number);
    let id = format!("wave-{}-{}-{}", wave_state.wave, kind, spawn_number);

    commands.spawn((
        create_zombie(
            id,
            kind,
            "spawning",
            Some(wave_state.wave),
            Some(tick.0),
            Some(tick.0 + ENEMY_SPAWN_WARNING_TICKS),
        ),
        Position(position),
        Velocity(Vec2::ZERO),
        KnockbackVelocity(Vec2::ZERO),
    ));

    wave_state.spawned += 1;
    wave_state.entrance_index = (entrance_index as u32 + 1) % entrances.len() as u32;
    wave_state.next_spawn_tick = if wave_state.spawned >= wave_state.budget {
        None
    } else {
        Some(tick.0 + wave_state.spawn_every_ticks)
    };
}

fn activate_spawning_zombies(tick: Res<SimulationTick>, mut zombies: Query<&mut Zombie>) {
    for mut zombie in &mut zombies {
        if zombie.status == "spawning"
            && zombie
                .spawn_activation_tick
                .is_some_and(|activation_tick| tick.0 >= activation_tick)
        {
            zombie.status = "active".to_owned();
            zombie.attack_cooldown_ticks_remaining = ENEMY_CONTACT_GRACE_TICKS;
        }
    }
}

fn apply_player_inputs(
    inputs: Res<PendingPlayerInputs>,
    mut players: Query<(
        &Player,
        &mut MovementIntent,
        &mut AimDirection,
        &mut InputCursor,
        &mut FireIntent,
        &mut PlayerWeapons,
    )>,
) {
    for (player, mut movement, mut aim, mut cursor, mut fire, mut weapons) in &mut players {
        let Some(input) = inputs.latest_by_player.get(&player.id) else {
            continue;
        };

        if input.input_seq <= cursor.last_input_seq {
            continue;
        }

        cursor.last_input_seq = input.input_seq;

        if player.status != "alive" {
            movement.0 = Vec2::ZERO;
            fire.0 = false;
            continue;
        }

        movement.0 = normalized_or_zero(Vec2::from_array(input.movement));

        let next_aim = normalized_or_zero(Vec2::from_array(input.aim));
        if next_aim != Vec2::ZERO {
            aim.0 = next_aim;
        }

        apply_weapon_switch(&mut weapons, &input.switch_weapon);
        fire.0 = input.firing;
    }
}

fn tick_weapon_cooldowns(mut players: Query<&mut PlayerWeapons>) {
    for mut weapons in &mut players {
        decrement_weapon_cooldown(&mut weapons.pistol);
        decrement_weapon_cooldown(&mut weapons.shotgun);
        decrement_weapon_cooldown(&mut weapons.grenade);
        decrement_weapon_cooldown(&mut weapons.wall);
        decrement_weapon_cooldown(&mut weapons.barrel);
    }
}

fn fire_weapons(
    mut commands: Commands,
    tick: Res<SimulationTick>,
    mut projectile_sequence: ResMut<ProjectileSequence>,
    mut buildable_sequence: ResMut<BuildableSequence>,
    arena_objects: Query<(&ArenaObject, &Position, &Size), Without<Player>>,
    zombies: Query<(&Zombie, &Position), Without<Player>>,
    mut players: ParamSet<(
        Query<(
            &Player,
            &Position,
            &AimDirection,
            &FireIntent,
            &mut PlayerWeapons,
        )>,
        Query<(&Player, &Position)>,
    )>,
) {
    let placement_rects = collect_placement_rects(&arena_objects);
    let player_positions = players
        .p1()
        .iter()
        .filter(|(player, _)| player.status == "alive")
        .map(|(player, position)| (player.id.clone(), position.0))
        .collect::<Vec<_>>();
    let enemy_positions = zombies
        .iter()
        .filter(|(zombie, _)| zombie.status != "defeated" && zombie.health > 0)
        .map(|(_, position)| position.0)
        .collect::<Vec<_>>();
    let mut player_weapons = players.p0();

    for (player, position, aim, fire, mut weapons) in &mut player_weapons {
        if player.status != "alive" || !fire.0 {
            continue;
        }

        if is_buildable_weapon(&weapons.current_weapon) {
            place_player_buildable(
                &mut commands,
                &player.id,
                position.0,
                aim.0,
                tick.0,
                &mut buildable_sequence,
                &mut weapons,
                &placement_rects,
                &player_positions,
                &enemy_positions,
            );
            continue;
        }

        for projectile in fire_player_weapon(
            &player.id,
            position.0,
            aim.0,
            tick.0,
            &mut projectile_sequence,
            &mut weapons,
        ) {
            commands.spawn(projectile);
        }
    }
}

fn apply_weapon_switch(weapons: &mut PlayerWeapons, switch_weapon: &str) {
    match switch_weapon {
        "next" => {
            if let Some(weapon) = adjacent_available_weapon(weapons, 1) {
                weapons.current_weapon = weapon.to_owned();
            }
        }
        "previous" => {
            if let Some(weapon) = adjacent_available_weapon(weapons, -1) {
                weapons.current_weapon = weapon.to_owned();
            }
        }
        "pistol" | "shotgun" | "grenade" | "wall" | "barrel"
            if weapon_available(weapons, switch_weapon) =>
        {
            weapons.current_weapon = switch_weapon.to_owned();
        }
        _ => {}
    }
}

fn adjacent_available_weapon(weapons: &PlayerWeapons, direction: i32) -> Option<&'static str> {
    let weapon_order = ["pistol", "shotgun", "grenade", "wall", "barrel"];
    let current_index = weapon_order
        .iter()
        .position(|weapon| *weapon == weapons.current_weapon)
        .unwrap_or(0) as i32;

    for offset in 1..=weapon_order.len() as i32 {
        let index = (current_index + direction * offset).rem_euclid(weapon_order.len() as i32);
        let weapon = weapon_order[index as usize];

        if weapon_available(weapons, weapon) {
            return Some(weapon);
        }
    }

    None
}

fn weapon_available(weapons: &PlayerWeapons, weapon_kind: &str) -> bool {
    match weapon_kind {
        "pistol" => weapons.pistol.available,
        "shotgun" => weapons.shotgun.available,
        "grenade" => weapons.grenade.available,
        "wall" => weapons.wall.available,
        "barrel" => weapons.barrel.available,
        _ => false,
    }
}

fn weapon_state_mut<'a>(
    weapons: &'a mut PlayerWeapons,
    weapon_kind: &str,
) -> Option<&'a mut PlayerWeaponState> {
    match weapon_kind {
        "pistol" => Some(&mut weapons.pistol),
        "shotgun" => Some(&mut weapons.shotgun),
        "grenade" => Some(&mut weapons.grenade),
        "wall" => Some(&mut weapons.wall),
        "barrel" => Some(&mut weapons.barrel),
        _ => None,
    }
}

fn decrement_weapon_cooldown(weapon: &mut PlayerWeaponState) {
    weapon.cooldown_ticks_remaining = weapon.cooldown_ticks_remaining.saturating_sub(1);
}

#[allow(clippy::too_many_arguments)]
fn place_player_buildable(
    commands: &mut Commands,
    owner_player_id: &str,
    player_position: Vec2,
    aim: Vec2,
    tick: u64,
    buildable_sequence: &mut BuildableSequence,
    weapons: &mut PlayerWeapons,
    placement_rects: &[SolidRect],
    player_positions: &[(String, Vec2)],
    enemy_positions: &[Vec2],
) -> bool {
    let weapon_kind = weapons.current_weapon.clone();
    let Some(weapon) = weapon_state_mut(weapons, &weapon_kind) else {
        return false;
    };

    if !weapon.available || weapon.cooldown_ticks_remaining > 0 || weapon.ammo == Some(0) {
        return false;
    }

    let Some((arena_kind, size)) = buildable_arena_object(&weapon_kind) else {
        return false;
    };
    let direction = non_zero_direction(aim);
    let position = player_position + direction * BUILDABLE_PLACE_DISTANCE;
    let candidate = rect_from_center_size(position, size);

    if !buildable_rect_in_arena(candidate)
        || placement_rects
            .iter()
            .any(|rect| rect_intersects_rect(candidate, *rect))
        || player_positions.iter().any(|(_, player_position)| {
            circle_bounds_intersects_rect(*player_position, ACTOR_COLLISION_RADIUS, candidate)
        })
        || enemy_positions.iter().any(|enemy_position| {
            circle_bounds_intersects_rect(*enemy_position, ACTOR_COLLISION_RADIUS, candidate)
        })
    {
        return false;
    }

    if let Some(ammo) = weapon.ammo.as_mut() {
        *ammo = ammo.saturating_sub(1);
    }
    weapon.cooldown_ticks_remaining = weapon_cooldown_ticks(&weapon_kind);
    buildable_sequence.0 += 1;
    let id = format!(
        "{owner_player_id}-{arena_kind}-build-{tick}-{}",
        buildable_sequence.0
    );

    commands.spawn((
        ArenaObject {
            id,
            kind: arena_kind.to_owned(),
            status: "intact".to_owned(),
            solid: true,
            body_mode: "fixed".to_owned(),
            gameplay_relevant: true,
            damage: 15,
            health: 100,
            max_health: 100,
        },
        Position(position),
        Size(size),
        Velocity(Vec2::ZERO),
        KnockbackVelocity(Vec2::ZERO),
    ));

    true
}

fn is_buildable_weapon(weapon_kind: &str) -> bool {
    matches!(weapon_kind, "wall" | "barrel")
}

fn buildable_arena_object(weapon_kind: &str) -> Option<(&'static str, Vec2)> {
    match weapon_kind {
        "wall" => Some(("wall", Vec2::from_array(BUILDABLE_WALL_SIZE))),
        "barrel" => Some(("barrel", Vec2::from_array(BUILDABLE_BARREL_SIZE))),
        _ => None,
    }
}

fn fire_player_weapon(
    owner_player_id: &str,
    position: Vec2,
    direction: Vec2,
    tick: u64,
    projectile_sequence: &mut ProjectileSequence,
    weapons: &mut PlayerWeapons,
) -> Vec<(Projectile, Position, Velocity)> {
    let weapon_kind = weapons.current_weapon.clone();
    let Some(weapon) = weapon_state_mut(weapons, &weapon_kind) else {
        return Vec::new();
    };

    if !weapon.available || weapon.cooldown_ticks_remaining > 0 || weapon.ammo == Some(0) {
        return Vec::new();
    }

    if let Some(ammo) = weapon.ammo.as_mut() {
        *ammo = ammo.saturating_sub(1);
    }
    weapon.cooldown_ticks_remaining = weapon_cooldown_ticks(&weapon_kind);

    create_weapon_projectiles(
        owner_player_id,
        &weapon_kind,
        position,
        direction,
        tick,
        projectile_sequence,
    )
}

fn weapon_cooldown_ticks(weapon_kind: &str) -> u16 {
    match weapon_kind {
        "shotgun" => SHOTGUN_COOLDOWN_TICKS,
        "grenade" => GRENADE_COOLDOWN_TICKS,
        "wall" => BUILD_WALL_COOLDOWN_TICKS,
        "barrel" => BUILD_BARREL_COOLDOWN_TICKS,
        _ => PISTOL_COOLDOWN_TICKS,
    }
}

fn create_weapon_projectiles(
    owner_player_id: &str,
    weapon_kind: &str,
    position: Vec2,
    direction: Vec2,
    tick: u64,
    projectile_sequence: &mut ProjectileSequence,
) -> Vec<(Projectile, Position, Velocity)> {
    let spawn_position = weapon_projectile_spawn_position(weapon_kind, position, direction);

    match weapon_kind {
        "shotgun" => SHOTGUN_SPREAD_ANGLES
            .iter()
            .map(|angle| {
                create_projectile(
                    owner_player_id,
                    "shotgun-pellet",
                    spawn_position,
                    rotate_vector(direction, *angle),
                    SHOTGUN_PROJECTILE_SPEED,
                    SHOTGUN_DAMAGE,
                    SHOTGUN_KNOCKBACK_IMPULSE,
                    None,
                    SHOTGUN_PROJECTILE_LIFETIME_TICKS,
                    tick,
                    projectile_sequence,
                )
            })
            .collect(),
        "grenade" => vec![create_projectile(
            owner_player_id,
            "grenade",
            spawn_position,
            direction,
            GRENADE_PROJECTILE_SPEED,
            GRENADE_DAMAGE,
            GRENADE_KNOCKBACK_IMPULSE,
            Some(GRENADE_BLAST_RADIUS),
            GRENADE_PROJECTILE_LIFETIME_TICKS,
            tick,
            projectile_sequence,
        )],
        _ => vec![create_projectile(
            owner_player_id,
            "pistol-round",
            spawn_position,
            direction,
            PISTOL_PROJECTILE_SPEED,
            PISTOL_DAMAGE,
            PISTOL_KNOCKBACK_IMPULSE,
            None,
            PISTOL_PROJECTILE_LIFETIME_TICKS,
            tick,
            projectile_sequence,
        )],
    }
}

#[allow(clippy::too_many_arguments)]
fn create_projectile(
    owner_player_id: &str,
    kind: &str,
    position: Vec2,
    direction: Vec2,
    speed: f32,
    damage: u32,
    knockback_impulse: f32,
    blast_radius: Option<f32>,
    lifetime_ticks: u16,
    tick: u64,
    projectile_sequence: &mut ProjectileSequence,
) -> (Projectile, Position, Velocity) {
    projectile_sequence.0 += 1;

    (
        Projectile {
            id: format!("{owner_player_id}-{kind}-{tick}-{}", projectile_sequence.0),
            kind: kind.to_owned(),
            owner_id: owner_player_id.to_owned(),
            damage,
            knockback_impulse,
            blast_radius,
            age_ticks: 0,
            lifetime_ticks,
        },
        Position(position),
        Velocity(direction * speed),
    )
}

fn weapon_projectile_spawn_position(weapon_kind: &str, position: Vec2, direction: Vec2) -> Vec2 {
    let forward_offset = match weapon_kind {
        "shotgun" => SHOTGUN_PROJECTILE_SPAWN_FORWARD_OFFSET,
        "grenade" => GRENADE_PROJECTILE_SPAWN_FORWARD_OFFSET,
        _ => PISTOL_PROJECTILE_SPAWN_FORWARD_OFFSET,
    };

    position + direction * forward_offset
}

fn rotate_vector(vector: Vec2, radians: f32) -> Vec2 {
    let (sin, cos) = radians.sin_cos();

    Vec2::new(
        vector.x * cos - vector.y * sin,
        vector.x * sin + vector.y * cos,
    )
}

fn move_players(
    arena_objects: Query<(&ArenaObject, &Position, &Size), Without<Player>>,
    mut players: Query<
        (&Player, &mut Position, &MovementIntent),
        (With<Player>, Without<ArenaObject>),
    >,
) {
    let solid_rects = collect_solid_rects(&arena_objects);

    for (player, mut position, movement) in &mut players {
        if player.status != "alive" {
            continue;
        }

        position.0 = move_with_solid_rects(
            position.0,
            movement.0 * PLAYER_SPEED * FIXED_TIMESTEP,
            ACTOR_COLLISION_RADIUS,
            &solid_rects,
        );
    }
}

fn collect_pickups(
    mut commands: Commands,
    tick: Res<SimulationTick>,
    mut gameplay_events: ResMut<GameplayEvents>,
    mut players: Query<(&mut Player, &Position, &mut PlayerWeapons), Without<Pickup>>,
    pickups: Query<(Entity, &Pickup, &Position), Without<Player>>,
) {
    for (pickup_entity, pickup, pickup_position) in &pickups {
        if !pickup.available {
            continue;
        }

        let Some((mut player, _, mut weapons)) =
            players.iter_mut().find(|(player, player_position, _)| {
                player.status == "alive"
                    && player_position.0.distance_squared(pickup_position.0)
                        <= PICKUP_COLLECT_RADIUS * PICKUP_COLLECT_RADIUS
            })
        else {
            continue;
        };

        apply_pickup(&mut player, &mut weapons, pickup);
        let seq = next_gameplay_event_seq(&mut gameplay_events);
        gameplay_events.current_tick.push(GameplayEvent {
            seq,
            tick: tick.0,
            kind: "pickup-collected".to_owned(),
            entity_id: Some(pickup.id.clone()),
            player_id: Some(player.id.clone()),
            reviver_player_id: None,
            position: Some(pickup_position.0.to_array()),
            radius: None,
            damage: None,
            knockback_impulse: None,
            affected_entity_ids: Vec::new(),
            spawned_entity_ids: Vec::new(),
        });
        commands.entity(pickup_entity).despawn();
    }
}

fn apply_pickup(player: &mut Player, weapons: &mut PlayerWeapons, pickup: &Pickup) {
    match pickup.kind.as_str() {
        "health" => {
            player.health = (player.health + pickup.amount as i32).min(player.max_health);
        }
        "ammo" => {
            refill_limited_weapons(weapons, pickup.amount);
        }
        "shotgun" => {
            add_weapon_ammo(&mut weapons.shotgun, pickup.amount);
        }
        "grenades" => {
            add_weapon_ammo(&mut weapons.grenade, pickup.amount);
        }
        _ => {}
    }
}

fn refill_limited_weapons(weapons: &mut PlayerWeapons, amount: u32) {
    if weapons.shotgun.available {
        add_weapon_ammo(&mut weapons.shotgun, amount);
    }

    if weapons.grenade.available {
        add_weapon_ammo(&mut weapons.grenade, (amount / 6).max(1));
    }
}

fn add_weapon_ammo(weapon: &mut PlayerWeaponState, amount: u32) {
    weapon.available = true;
    weapon.ammo = Some(
        weapon
            .ammo
            .unwrap_or(0)
            .saturating_add(amount.min(u16::MAX as u32) as u16),
    );
}

fn move_projectiles(
    mut commands: Commands,
    tick: Res<SimulationTick>,
    mut players: Query<
        (
            Entity,
            &mut Player,
            &Position,
            &mut MovementIntent,
            &mut FireIntent,
            &mut KnockbackVelocity,
        ),
        (Without<Projectile>, Without<Zombie>, Without<ArenaObject>),
    >,
    mut arena_objects: Query<
        (
            Entity,
            &mut ArenaObject,
            &Position,
            &Size,
            &mut Velocity,
            &mut KnockbackVelocity,
        ),
        (Without<Projectile>, Without<Zombie>, Without<Player>),
    >,
    mut wave_state: ResMut<WaveState>,
    mut match_progress: ResMut<MatchProgress>,
    mut gameplay_events: ResMut<GameplayEvents>,
    mut projectiles: Query<
        (Entity, &mut Projectile, &mut Position, &mut Velocity),
        (Without<ArenaObject>, Without<Zombie>, Without<Player>),
    >,
    mut zombies: Query<
        (
            Entity,
            &mut Zombie,
            &Position,
            &mut Velocity,
            &mut KnockbackVelocity,
        ),
        (Without<Projectile>, Without<Player>),
    >,
) {
    let wall_rects = collect_projectile_wall_rects(&mut arena_objects);

    for (entity, mut projectile, mut position, mut velocity) in &mut projectiles {
        if projectile.age_ticks >= projectile.lifetime_ticks {
            if projectile.kind == "grenade" {
                explode_grenade(
                    &mut commands,
                    entity,
                    &projectile,
                    position.0,
                    tick.0,
                    &mut zombies,
                    &mut players,
                    &mut arena_objects,
                    &mut wave_state,
                    &mut match_progress,
                    &mut gameplay_events,
                );
            } else {
                commands.entity(entity).despawn();
            }
            continue;
        }

        projectile.age_ticks += 1;
        let next_position = position.0 + velocity.0 * FIXED_TIMESTEP;

        let hit = projectile_hit(
            position.0,
            next_position,
            &wall_rects,
            &mut arena_objects,
            &mut zombies,
        );

        if projectile.kind == "grenade" {
            if let Some(hit) = hit {
                bounce_grenade(&mut velocity.0, hit);
            } else {
                position.0 = next_position;
            }

            if projectile.age_ticks >= projectile.lifetime_ticks {
                explode_grenade(
                    &mut commands,
                    entity,
                    &projectile,
                    position.0,
                    tick.0,
                    &mut zombies,
                    &mut players,
                    &mut arena_objects,
                    &mut wave_state,
                    &mut match_progress,
                    &mut gameplay_events,
                );
            }
            continue;
        }

        match hit {
            Some(ProjectileHit::Wall) => {
                commands.entity(entity).despawn();
            }
            Some(ProjectileHit::ArenaObject(arena_object_entity)) => {
                let mut destroyed_breakable = None;
                if let Ok((
                    _,
                    mut arena_object,
                    arena_object_position,
                    _,
                    mut arena_object_velocity,
                    mut arena_object_knockback,
                )) = arena_objects.get_mut(arena_object_entity)
                {
                    let destroyed = damage_arena_object(
                        &mut arena_object,
                        &mut arena_object_velocity,
                        &mut arena_object_knockback,
                        projectile.damage,
                        projectile.knockback_impulse,
                        velocity.0,
                    );
                    if destroyed {
                        destroyed_breakable = Some((
                            arena_object.id.clone(),
                            arena_object.kind.clone(),
                            arena_object_position.0,
                        ));
                    }
                }

                if let Some((destroyed_id, destroyed_kind, destroyed_position)) =
                    destroyed_breakable
                {
                    push_breakable_destroyed_event(
                        &mut gameplay_events,
                        tick.0,
                        destroyed_id.clone(),
                    );
                    if destroyed_kind == "crate" {
                        spawn_crate_rewards(
                            &mut commands,
                            &destroyed_id,
                            destroyed_position,
                            tick.0,
                        );
                    } else if destroyed_kind == "barrel" {
                        apply_explosion(
                            &mut commands,
                            Some(destroyed_id),
                            destroyed_position,
                            projectile.blast_radius.unwrap_or(2.6),
                            projectile.damage,
                            projectile.knockback_impulse,
                            tick.0,
                            &mut zombies,
                            &mut players,
                            &mut arena_objects,
                            &mut wave_state,
                            &mut match_progress,
                            &mut gameplay_events,
                        );
                    }
                }
                commands.entity(entity).despawn();
            }
            Some(ProjectileHit::Zombie(zombie_entity)) => {
                if let Ok((
                    _,
                    mut zombie,
                    zombie_position,
                    mut zombie_velocity,
                    mut knockback_velocity,
                )) = zombies.get_mut(zombie_entity)
                {
                    damage_zombie(
                        &mut commands,
                        &mut zombie,
                        zombie_position.0,
                        &mut zombie_velocity,
                        &mut knockback_velocity,
                        projectile.damage,
                        projectile.knockback_impulse,
                        velocity.0,
                        &mut wave_state,
                        &mut match_progress,
                        tick.0,
                        &mut gameplay_events,
                    );
                }
                commands.entity(entity).despawn();
            }
            None => {
                position.0 = next_position;

                if projectile.age_ticks >= projectile.lifetime_ticks {
                    commands.entity(entity).despawn();
                }
            }
        }
    }
}

fn move_zombies(
    players: Query<(&Player, &Position), (Without<Zombie>, Without<ArenaObject>)>,
    arena_objects: Query<(&ArenaObject, &Position, &Size), (Without<Player>, Without<Zombie>)>,
    mut zombies: Query<
        (&mut Zombie, &mut Position, &mut Velocity),
        (With<Zombie>, Without<Player>, Without<ArenaObject>),
    >,
) {
    let player_positions = players
        .iter()
        .filter(|(player, _)| player.status == "alive")
        .map(|(player, position)| (player.id.clone(), position.0))
        .collect::<Vec<_>>();
    let solid_rects = collect_solid_rects(&arena_objects);

    for (mut zombie, mut zombie_position, mut velocity) in &mut zombies {
        if zombie.status != "active" {
            zombie.target_player_id = None;
            velocity.0 = Vec2::ZERO;
            continue;
        }

        zombie.attack_cooldown_ticks_remaining =
            zombie.attack_cooldown_ticks_remaining.saturating_sub(1);

        let Some((target_player_id, target)) = nearest_player(zombie_position.0, &player_positions)
        else {
            zombie.target_player_id = None;
            velocity.0 = Vec2::ZERO;
            continue;
        };

        zombie.target_player_id = Some(target_player_id);
        velocity.0 = normalized_or_zero(target - zombie_position.0) * zombie.movement_speed;
        zombie_position.0 = move_with_solid_rects(
            zombie_position.0,
            velocity.0 * FIXED_TIMESTEP,
            ACTOR_COLLISION_RADIUS,
            &solid_rects,
        );
    }
}

fn resolve_enemy_contact_attacks(
    tick: Res<SimulationTick>,
    mut gameplay_events: ResMut<GameplayEvents>,
    mut zombies: Query<(&mut Zombie, &Position), Without<Player>>,
    mut players: ParamSet<(
        Query<(Entity, &Player, &Position), Without<Zombie>>,
        Query<
            (
                &mut Player,
                &mut MovementIntent,
                &mut FireIntent,
                &mut KnockbackVelocity,
            ),
            Without<Zombie>,
        >,
    )>,
) {
    let alive_players = players
        .p0()
        .iter()
        .filter(|(_, player, _)| player.status == "alive")
        .map(|(entity, player, position)| (entity, player.id.clone(), position.0))
        .collect::<Vec<_>>();

    for (mut zombie, zombie_position) in &mut zombies {
        if zombie.status != "active"
            || zombie.health <= 0
            || zombie.attack_cooldown_ticks_remaining > 0
        {
            continue;
        }

        let Some((player_entity, _, player_position)) =
            nearest_contact_alive_player(zombie_position.0, zombie.contact_radius, &alive_players)
        else {
            continue;
        };

        let mut player_query = players.p1();
        let Ok((mut player, mut movement, mut fire, mut knockback_velocity)) =
            player_query.get_mut(player_entity)
        else {
            continue;
        };

        if player.status != "alive"
            || !within_contact_radius(zombie_position.0, player_position, zombie.contact_radius)
        {
            continue;
        }

        let knockback_direction = contact_knockback_direction(zombie_position.0, player_position);

        zombie.attack_cooldown_ticks_remaining = zombie.attack_cooldown_ticks;
        player.health = (player.health - zombie.contact_damage as i32).max(0);
        knockback_velocity.0 = knockback_direction * zombie.contact_knockback_impulse;

        if player.health == 0 {
            player.status = "down".to_owned();
            movement.0 = Vec2::ZERO;
            fire.0 = false;
            push_basic_gameplay_event(
                &mut gameplay_events,
                tick.0,
                "player-downed",
                None,
                Some(player.id.clone()),
            );
        }
    }
}

fn advance_revives(
    mut commands: Commands,
    tick: Res<SimulationTick>,
    mut gameplay_events: ResMut<GameplayEvents>,
    enemies: Query<(&Zombie, &Position), Without<Player>>,
    mut players: ParamSet<(
        Query<(&Player, &Position), Without<Zombie>>,
        Query<
            (
                Entity,
                &mut Player,
                &Position,
                &mut MovementIntent,
                &mut FireIntent,
                &mut KnockbackVelocity,
                Option<&PlayerRevive>,
            ),
            Without<Zombie>,
        >,
    )>,
) {
    let alive_players = players
        .p0()
        .iter()
        .filter(|(player, _)| player.status == "alive")
        .map(|(player, position)| (player.id.clone(), position.0))
        .collect::<Vec<_>>();
    let active_enemies = enemies
        .iter()
        .filter(|(enemy, _)| enemy.status == "active")
        .map(|(enemy, position)| (enemy.id.clone(), position.0))
        .collect::<Vec<_>>();

    for (entity, mut player, position, mut movement, mut fire, mut knockback_velocity, revive) in
        &mut players.p1()
    {
        if player.status != "down" {
            commands.entity(entity).remove::<PlayerRevive>();
            continue;
        }

        if let Some((enemy_id, _)) = active_enemies.iter().find(|(_, enemy_position)| {
            within_radius(position.0, *enemy_position, REVIVE_COMBAT_BLOCK_RADIUS)
        }) {
            commands.entity(entity).insert(PlayerRevive {
                reviver_player_id: None,
                progress_ticks: 0,
                required_ticks: REVIVE_REQUIRED_TICKS,
                radius: REVIVE_RADIUS,
                combat_block_radius: REVIVE_COMBAT_BLOCK_RADIUS,
                blocked_by_enemy_id: Some(enemy_id.clone()),
            });
            continue;
        }

        let reviver_player_id = alive_players
            .iter()
            .find(|(player_id, player_position)| {
                player_id != &player.id
                    && within_radius(position.0, *player_position, REVIVE_RADIUS)
            })
            .map(|(player_id, _)| player_id.clone());

        let Some(reviver_player_id) = reviver_player_id else {
            commands.entity(entity).insert(PlayerRevive {
                reviver_player_id: None,
                progress_ticks: 0,
                required_ticks: REVIVE_REQUIRED_TICKS,
                radius: REVIVE_RADIUS,
                combat_block_radius: REVIVE_COMBAT_BLOCK_RADIUS,
                blocked_by_enemy_id: None,
            });
            continue;
        };

        let progress_ticks = revive
            .filter(|revive| revive.reviver_player_id.as_ref() == Some(&reviver_player_id))
            .map_or(1, |revive| revive.progress_ticks.saturating_add(1));

        if progress_ticks >= REVIVE_REQUIRED_TICKS {
            player.status = "alive".to_owned();
            player.health = REVIVE_HEALTH.min(player.max_health);
            movement.0 = Vec2::ZERO;
            fire.0 = false;
            knockback_velocity.0 = Vec2::ZERO;
            commands.entity(entity).remove::<PlayerRevive>();
            push_player_revived_event(
                &mut gameplay_events,
                tick.0,
                player.id.clone(),
                reviver_player_id,
            );
            continue;
        }

        commands.entity(entity).insert(PlayerRevive {
            reviver_player_id: Some(reviver_player_id),
            progress_ticks,
            required_ticks: REVIVE_REQUIRED_TICKS,
            radius: REVIVE_RADIUS,
            combat_block_radius: REVIVE_COMBAT_BLOCK_RADIUS,
            blocked_by_enemy_id: None,
        });
    }
}

fn fail_match_if_no_revive_can_complete(
    tick: Res<SimulationTick>,
    mut match_progress: ResMut<MatchProgress>,
    mut wave_state: ResMut<WaveState>,
    mut zombies: Query<(&mut Zombie, &mut Velocity)>,
    players: Query<&Player>,
) {
    if match_progress.lifecycle != "running"
        || players.is_empty()
        || players.iter().any(|player| player.status == "alive")
    {
        return;
    }

    for (mut zombie, mut velocity) in &mut zombies {
        if zombie.status == "active" {
            velocity.0 = Vec2::ZERO;
            zombie.target_player_id = None;
        }
    }

    wave_state.phase = "failed".to_owned();
    wave_state.next_spawn_tick = None;
    wave_state.intermission_ticks_remaining = 0;
    match_progress.lifecycle = "ended".to_owned();
    match_progress.ended_at_tick = Some(tick.0);
    match_progress.result = Some(MatchResultSnapshot {
        score: match_progress.score,
        wave_reached: wave_state.wave,
        survival_ticks: tick
            .0
            .saturating_sub(match_progress.started_at_tick.unwrap_or_default()),
        enemies_defeated: match_progress.enemy_defeat_count,
    });
}

fn clear_wave_if_complete(
    mut commands: Commands,
    tick: Res<SimulationTick>,
    mut wave_state: ResMut<WaveState>,
    mut match_progress: ResMut<MatchProgress>,
    mut gameplay_events: ResMut<GameplayEvents>,
    arena_objects: Query<(&ArenaObject, &Position)>,
    zombies: Query<&Zombie>,
) {
    if wave_state.phase != "spawning"
        || wave_state.budget == 0
        || wave_state.spawned < wave_state.budget
        || current_wave_pressure_count(&zombies, wave_state.wave) > 0
    {
        return;
    }

    let wave = wave_state.wave;
    match_progress.score += wave * 100;
    wave_state.phase = "intermission".to_owned();
    wave_state.next_spawn_tick = None;
    wave_state.intermission_ticks_remaining = wave_intermission_ticks(wave);
    if let Some(position) = spawn_marker_position(&arena_objects) {
        spawn_wave_clear_pickup(&mut commands, wave, position);
    }
    push_basic_gameplay_event(
        &mut gameplay_events,
        tick.0,
        "wave-cleared",
        Some(format!("wave-{wave}")),
        None,
    );
}

fn projectile_hit(
    start: Vec2,
    end: Vec2,
    wall_rects: &[SolidRect],
    arena_objects: &mut Query<
        (
            Entity,
            &mut ArenaObject,
            &Position,
            &Size,
            &mut Velocity,
            &mut KnockbackVelocity,
        ),
        (Without<Projectile>, Without<Zombie>, Without<Player>),
    >,
    zombies: &mut Query<
        (
            Entity,
            &mut Zombie,
            &Position,
            &mut Velocity,
            &mut KnockbackVelocity,
        ),
        (Without<Projectile>, Without<Player>),
    >,
) -> Option<ProjectileHit> {
    let mut nearest_hit = None;

    for rect in wall_rects {
        if let Some(fraction) = segment_rect_hit_fraction(start, end, *rect) {
            nearest_projectile_hit(&mut nearest_hit, fraction, ProjectileHit::Wall);
        }
    }

    for (entity, arena_object, position, size, _, _) in arena_objects.iter_mut() {
        if !arena_object_takes_projectile_damage(&arena_object) {
            continue;
        }

        let Some(rect) = solid_rect(&arena_object, position, size) else {
            continue;
        };

        if let Some(fraction) = segment_rect_hit_fraction(start, end, rect) {
            nearest_projectile_hit(
                &mut nearest_hit,
                fraction,
                ProjectileHit::ArenaObject(entity),
            );
        }
    }

    for (entity, zombie, position, _, _) in zombies.iter_mut() {
        if zombie.status != "active" || zombie.health <= 0 {
            continue;
        }

        if let Some(fraction) =
            segment_circle_hit_fraction(start, end, position.0, zombie.contact_radius)
        {
            nearest_projectile_hit(&mut nearest_hit, fraction, ProjectileHit::Zombie(entity));
        }
    }

    nearest_hit.map(|(_, hit)| hit)
}

fn damage_zombie(
    commands: &mut Commands,
    zombie: &mut Zombie,
    zombie_position: Vec2,
    velocity: &mut Velocity,
    knockback_velocity: &mut KnockbackVelocity,
    damage: u32,
    knockback_impulse: f32,
    projectile_velocity: Vec2,
    wave_state: &mut WaveState,
    match_progress: &mut MatchProgress,
    tick: u64,
    gameplay_events: &mut GameplayEvents,
) {
    zombie.health = zombie.health.saturating_sub(damage as i32);
    knockback_velocity.0 = normalized_or_zero(projectile_velocity) * knockback_impulse;

    if zombie.health > 0 {
        return;
    }

    zombie.status = "defeated".to_owned();
    zombie.health = 0;
    zombie.target_player_id = None;
    velocity.0 = Vec2::ZERO;

    match_progress.enemy_defeat_count += 1;
    match_progress.score += zombie.score_value;
    spawn_enemy_defeat_pickup(
        commands,
        &zombie.id,
        zombie_position,
        match_progress.enemy_defeat_count,
    );

    if zombie.wave_number == Some(wave_state.wave) {
        wave_state.defeated += 1;
    }

    push_basic_gameplay_event(
        gameplay_events,
        tick,
        "enemy-defeated",
        Some(zombie.id.clone()),
        None,
    );
}

fn spawn_enemy_defeat_pickup(
    commands: &mut Commands,
    enemy_id: &str,
    position: Vec2,
    enemy_defeat_count: u32,
) {
    if enemy_defeat_count == 0 || enemy_defeat_count % 5 != 0 {
        return;
    }

    let (kind, amount) = enemy_defeat_pickup_payload(enemy_defeat_count);
    commands.spawn((
        Pickup {
            id: format!("{enemy_id}-drop"),
            kind: kind.to_owned(),
            amount,
            available: true,
        },
        Position(position),
    ));
}

fn enemy_defeat_pickup_payload(enemy_defeat_count: u32) -> (&'static str, u32) {
    if (enemy_defeat_count / 5) % 2 == 1 {
        ("ammo", 12)
    } else {
        ("health", 25)
    }
}

fn spawn_wave_clear_pickup(commands: &mut Commands, wave: u32, position: Vec2) {
    let (kind, amount) = wave_clear_pickup_payload(wave);
    commands.spawn((
        Pickup {
            id: format!("wave-{wave}-intermission-pickup"),
            kind: kind.to_owned(),
            amount,
            available: true,
        },
        Position(position),
    ));
}

fn wave_clear_pickup_payload(wave: u32) -> (&'static str, u32) {
    match wave.saturating_sub(1) % 4 {
        0 => ("shotgun", 6),
        1 => ("ammo", 12),
        2 => ("grenades", 2),
        _ => ("health", 25),
    }
}

fn bounce_grenade(velocity: &mut Vec2, hit: ProjectileHit) {
    match hit {
        ProjectileHit::Zombie(_) => {
            velocity.x *= -GRENADE_BOUNCE_DAMPING;
            velocity.y *= -GRENADE_BOUNCE_DAMPING;
        }
        ProjectileHit::ArenaObject(_) | ProjectileHit::Wall => {
            if velocity.x.abs() >= velocity.y.abs() {
                velocity.x *= -GRENADE_BOUNCE_DAMPING;
                velocity.y *= GRENADE_BOUNCE_DAMPING;
            } else {
                velocity.x *= GRENADE_BOUNCE_DAMPING;
                velocity.y *= -GRENADE_BOUNCE_DAMPING;
            }
        }
    }
}

#[allow(clippy::too_many_arguments)]
fn explode_grenade(
    commands: &mut Commands,
    entity: Entity,
    projectile: &Projectile,
    position: Vec2,
    tick: u64,
    zombies: &mut Query<
        (
            Entity,
            &mut Zombie,
            &Position,
            &mut Velocity,
            &mut KnockbackVelocity,
        ),
        (Without<Projectile>, Without<Player>),
    >,
    players: &mut Query<
        (
            Entity,
            &mut Player,
            &Position,
            &mut MovementIntent,
            &mut FireIntent,
            &mut KnockbackVelocity,
        ),
        (Without<Projectile>, Without<Zombie>, Without<ArenaObject>),
    >,
    arena_objects: &mut Query<
        (
            Entity,
            &mut ArenaObject,
            &Position,
            &Size,
            &mut Velocity,
            &mut KnockbackVelocity,
        ),
        (Without<Projectile>, Without<Zombie>, Without<Player>),
    >,
    wave_state: &mut WaveState,
    match_progress: &mut MatchProgress,
    gameplay_events: &mut GameplayEvents,
) {
    let Some(radius) = projectile.blast_radius else {
        commands.entity(entity).despawn();
        return;
    };
    apply_explosion(
        commands,
        Some(projectile.id.clone()),
        position,
        radius,
        projectile.damage,
        projectile.knockback_impulse,
        tick,
        zombies,
        players,
        arena_objects,
        wave_state,
        match_progress,
        gameplay_events,
    );
    commands.entity(entity).despawn();
}

#[allow(clippy::too_many_arguments)]
fn apply_explosion(
    commands: &mut Commands,
    entity_id: Option<String>,
    position: Vec2,
    radius: f32,
    damage: u32,
    knockback_impulse: f32,
    tick: u64,
    zombies: &mut Query<
        (
            Entity,
            &mut Zombie,
            &Position,
            &mut Velocity,
            &mut KnockbackVelocity,
        ),
        (Without<Projectile>, Without<Player>),
    >,
    players: &mut Query<
        (
            Entity,
            &mut Player,
            &Position,
            &mut MovementIntent,
            &mut FireIntent,
            &mut KnockbackVelocity,
        ),
        (Without<Projectile>, Without<Zombie>, Without<ArenaObject>),
    >,
    arena_objects: &mut Query<
        (
            Entity,
            &mut ArenaObject,
            &Position,
            &Size,
            &mut Velocity,
            &mut KnockbackVelocity,
        ),
        (Without<Projectile>, Without<Zombie>, Without<Player>),
    >,
    wave_state: &mut WaveState,
    match_progress: &mut MatchProgress,
    gameplay_events: &mut GameplayEvents,
) {
    let mut affected_entity_ids = Vec::new();
    let mut spawned_entity_ids = Vec::new();
    let mut destroyed_breakables = Vec::new();

    for (_, mut zombie, zombie_position, mut zombie_velocity, mut zombie_knockback) in
        zombies.iter_mut()
    {
        if zombie.status != "active" || zombie.health <= 0 {
            continue;
        }

        if !within_radius(position, zombie_position.0, radius) {
            continue;
        }

        affected_entity_ids.push(zombie.id.clone());
        let knockback_direction = non_zero_direction(zombie_position.0 - position);
        damage_zombie(
            commands,
            &mut zombie,
            zombie_position.0,
            &mut zombie_velocity,
            &mut zombie_knockback,
            damage,
            knockback_impulse,
            knockback_direction,
            wave_state,
            match_progress,
            tick,
            gameplay_events,
        );
    }

    for (entity, mut player, player_position, mut movement, mut fire, mut player_knockback) in
        players.iter_mut()
    {
        if player.status != "alive" || !within_radius(position, player_position.0, radius) {
            continue;
        }

        affected_entity_ids.push(player.id.clone());
        let knockback_direction = non_zero_direction(player_position.0 - position);
        player.health = (player.health - damage as i32).max(0);
        player_knockback.0 = knockback_direction * knockback_impulse;

        if player.health == 0 {
            player.status = "down".to_owned();
            movement.0 = Vec2::ZERO;
            fire.0 = false;
            commands.entity(entity).remove::<PlayerRevive>();
            push_basic_gameplay_event(
                gameplay_events,
                tick,
                "player-downed",
                None,
                Some(player.id.clone()),
            );
        }
    }

    for (
        _,
        mut arena_object,
        arena_object_position,
        _,
        mut arena_object_velocity,
        mut arena_object_knockback,
    ) in arena_objects.iter_mut()
    {
        if !arena_object_takes_projectile_damage(&arena_object)
            || !within_radius(position, arena_object_position.0, radius)
        {
            continue;
        }

        affected_entity_ids.push(arena_object.id.clone());
        let breakable_impulse = non_zero_direction(arena_object_position.0 - position);
        if damage_arena_object(
            &mut arena_object,
            &mut arena_object_velocity,
            &mut arena_object_knockback,
            damage,
            knockback_impulse,
            breakable_impulse,
        ) {
            destroyed_breakables.push((
                arena_object.id.clone(),
                arena_object.kind.clone(),
                arena_object_position.0,
            ));
        }
    }

    for (id, kind, breakable_position) in destroyed_breakables {
        push_breakable_destroyed_event(gameplay_events, tick, id.clone());
        if kind == "crate" {
            spawned_entity_ids.extend(spawn_crate_rewards(commands, &id, breakable_position, tick));
        }
    }

    push_explosion_event(
        gameplay_events,
        tick,
        entity_id,
        position,
        radius,
        damage,
        knockback_impulse,
        affected_entity_ids,
        spawned_entity_ids,
    );
}

#[allow(clippy::too_many_arguments)]
fn push_explosion_event(
    gameplay_events: &mut GameplayEvents,
    tick: u64,
    entity_id: Option<String>,
    position: Vec2,
    radius: f32,
    damage: u32,
    knockback_impulse: f32,
    affected_entity_ids: Vec<String>,
    spawned_entity_ids: Vec<String>,
) {
    let seq = next_gameplay_event_seq(gameplay_events);
    gameplay_events.current_tick.push(GameplayEvent {
        seq,
        tick,
        kind: "explosion".to_owned(),
        entity_id,
        player_id: None,
        reviver_player_id: None,
        position: Some(position.to_array()),
        radius: Some(radius),
        damage: Some(damage),
        knockback_impulse: Some(knockback_impulse),
        affected_entity_ids,
        spawned_entity_ids,
    });
}

fn push_breakable_destroyed_event(
    gameplay_events: &mut GameplayEvents,
    tick: u64,
    entity_id: String,
) {
    push_basic_gameplay_event(
        gameplay_events,
        tick,
        "breakable-destroyed",
        Some(entity_id),
        None,
    );
}

fn push_player_revived_event(
    gameplay_events: &mut GameplayEvents,
    tick: u64,
    player_id: String,
    reviver_player_id: String,
) {
    let seq = next_gameplay_event_seq(gameplay_events);
    gameplay_events.current_tick.push(GameplayEvent {
        seq,
        tick,
        kind: "player-revived".to_owned(),
        entity_id: None,
        player_id: Some(player_id),
        reviver_player_id: Some(reviver_player_id),
        position: None,
        radius: None,
        damage: None,
        knockback_impulse: None,
        affected_entity_ids: Vec::new(),
        spawned_entity_ids: Vec::new(),
    });
}

fn push_basic_gameplay_event(
    gameplay_events: &mut GameplayEvents,
    tick: u64,
    kind: &str,
    entity_id: Option<String>,
    player_id: Option<String>,
) {
    let seq = next_gameplay_event_seq(gameplay_events);
    gameplay_events.current_tick.push(GameplayEvent {
        seq,
        tick,
        kind: kind.to_owned(),
        entity_id,
        player_id,
        reviver_player_id: None,
        position: None,
        radius: None,
        damage: None,
        knockback_impulse: None,
        affected_entity_ids: Vec::new(),
        spawned_entity_ids: Vec::new(),
    });
}

fn next_gameplay_event_seq(gameplay_events: &mut GameplayEvents) -> u32 {
    gameplay_events.next_seq += 1;
    gameplay_events.next_seq
}

fn damage_arena_object(
    arena_object: &mut ArenaObject,
    velocity: &mut Velocity,
    knockback_velocity: &mut KnockbackVelocity,
    damage: u32,
    knockback_impulse: f32,
    impulse: Vec2,
) -> bool {
    arena_object.health = arena_object.health.saturating_sub(damage);
    knockback_velocity.0 = non_zero_direction(impulse) * knockback_impulse;

    if arena_object.health > 0 {
        return false;
    }

    arena_object.status = "destroyed".to_owned();
    arena_object.solid = false;
    velocity.0 = Vec2::ZERO;
    true
}

fn spawn_crate_rewards(
    commands: &mut Commands,
    arena_object_id: &str,
    position: Vec2,
    tick: u64,
) -> Vec<String> {
    let (kind, amount) = crate_pickup_payload(arena_object_id, tick);
    commands.spawn((
        Pickup {
            id: format!("{arena_object_id}-loot"),
            kind: kind.to_owned(),
            amount,
            available: true,
        },
        Position(position),
    ));

    Vec::new()
}

fn crate_pickup_payload(arena_object_id: &str, tick: u64) -> (&'static str, u32) {
    let seed = arena_object_id.bytes().fold(tick as u32, |seed, byte| {
        seed.wrapping_mul(31).wrapping_add(byte as u32)
    });

    match seed % 4 {
        0 => ("health", 25),
        1 => ("ammo", 12),
        2 => ("shotgun", 6),
        _ => ("grenades", 2),
    }
}

fn within_radius(a: Vec2, b: Vec2, radius: f32) -> bool {
    a.distance_squared(b) <= radius * radius
}

fn collect_projectile_wall_rects(
    arena_objects: &mut Query<
        (
            Entity,
            &mut ArenaObject,
            &Position,
            &Size,
            &mut Velocity,
            &mut KnockbackVelocity,
        ),
        (Without<Projectile>, Without<Zombie>, Without<Player>),
    >,
) -> Vec<SolidRect> {
    arena_objects
        .iter_mut()
        .filter_map(|(_, arena_object, position, size, _, _)| {
            arena_object_blocks_projectiles(&arena_object)
                .then(|| solid_rect(&arena_object, position, size))
                .flatten()
        })
        .collect()
}

fn arena_object_blocks_projectiles(arena_object: &ArenaObject) -> bool {
    arena_object.solid && arena_object.kind == "wall" && arena_object.status == "intact"
}

fn arena_object_takes_projectile_damage(arena_object: &ArenaObject) -> bool {
    arena_object.status == "intact"
        && arena_object.health > 0
        && matches!(arena_object.kind.as_str(), "crate" | "barrel")
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum ProjectileHit {
    Wall,
    ArenaObject(Entity),
    Zombie(Entity),
}

fn nearest_projectile_hit(
    nearest_hit: &mut Option<(f32, ProjectileHit)>,
    fraction: f32,
    hit: ProjectileHit,
) {
    if nearest_hit.is_none_or(|(nearest_fraction, _)| fraction < nearest_fraction) {
        *nearest_hit = Some((fraction, hit));
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
struct SolidRect {
    min: Vec2,
    max: Vec2,
}

fn collect_solid_rects(
    arena_objects: &Query<(&ArenaObject, &Position, &Size), impl QueryFilter>,
) -> Vec<SolidRect> {
    arena_objects
        .iter()
        .filter_map(|(arena_object, position, size)| solid_rect(arena_object, position, size))
        .collect()
}

fn collect_placement_rects(
    arena_objects: &Query<(&ArenaObject, &Position, &Size), impl QueryFilter>,
) -> Vec<SolidRect> {
    arena_objects
        .iter()
        .filter(|(arena_object, _, _)| arena_object.status == "intact")
        .map(|(_, position, size)| rect_from_center_size(position.0, size.0))
        .collect()
}

fn solid_rect(arena_object: &ArenaObject, position: &Position, size: &Size) -> Option<SolidRect> {
    if !arena_object.solid || arena_object.status != "intact" {
        return None;
    }

    Some(rect_from_center_size(position.0, size.0))
}

fn rect_from_center_size(position: Vec2, size: Vec2) -> SolidRect {
    let half_size = Vec2::new(size.x.abs() * 0.5, size.y.abs() * 0.5);

    SolidRect {
        min: position - half_size,
        max: position + half_size,
    }
}

fn buildable_rect_in_arena(rect: SolidRect) -> bool {
    rect.min.x >= -BUILDABLE_ARENA_HALF_EXTENT
        && rect.max.x <= BUILDABLE_ARENA_HALF_EXTENT
        && rect.min.y >= -BUILDABLE_ARENA_HALF_EXTENT
        && rect.max.y <= BUILDABLE_ARENA_HALF_EXTENT
}

fn move_with_solid_rects(
    position: Vec2,
    delta: Vec2,
    radius: f32,
    solid_rects: &[SolidRect],
) -> Vec2 {
    let after_x = move_axis_with_solid_rects(position, delta.x, true, radius, solid_rects);
    move_axis_with_solid_rects(after_x, delta.y, false, radius, solid_rects)
}

fn move_axis_with_solid_rects(
    position: Vec2,
    delta: f32,
    horizontal: bool,
    radius: f32,
    solid_rects: &[SolidRect],
) -> Vec2 {
    if delta == 0.0 {
        return position;
    }

    let mut next = position;
    if horizontal {
        next.x += delta;
    } else {
        next.y += delta;
    }

    for rect in solid_rects {
        if !circle_bounds_intersects_rect(next, radius, *rect) {
            continue;
        }

        if horizontal {
            next.x = if delta > 0.0 {
                next.x.min(rect.min.x - radius)
            } else {
                next.x.max(rect.max.x + radius)
            };
        } else {
            next.y = if delta > 0.0 {
                next.y.min(rect.min.y - radius)
            } else {
                next.y.max(rect.max.y + radius)
            };
        }
    }

    next
}

fn circle_bounds_intersects_rect(position: Vec2, radius: f32, rect: SolidRect) -> bool {
    position.x + radius > rect.min.x
        && position.x - radius < rect.max.x
        && position.y + radius > rect.min.y
        && position.y - radius < rect.max.y
}

fn rect_intersects_rect(left: SolidRect, right: SolidRect) -> bool {
    left.max.x > right.min.x
        && left.min.x < right.max.x
        && left.max.y > right.min.y
        && left.min.y < right.max.y
}

fn segment_rect_hit_fraction(start: Vec2, end: Vec2, rect: SolidRect) -> Option<f32> {
    let delta = end - start;
    let mut t_min: f32 = 0.0;
    let mut t_max: f32 = 1.0;

    for (origin, direction, min, max) in [
        (start.x, delta.x, rect.min.x, rect.max.x),
        (start.y, delta.y, rect.min.y, rect.max.y),
    ] {
        if direction.abs() <= f32::EPSILON {
            if origin < min || origin > max {
                return None;
            }
            continue;
        }

        let inverse = 1.0 / direction;
        let mut near = (min - origin) * inverse;
        let mut far = (max - origin) * inverse;
        if near > far {
            std::mem::swap(&mut near, &mut far);
        }

        t_min = t_min.max(near);
        t_max = t_max.min(far);
        if t_min > t_max {
            return None;
        }
    }

    Some(t_min.max(0.0))
}

fn segment_circle_hit_fraction(start: Vec2, end: Vec2, center: Vec2, radius: f32) -> Option<f32> {
    let delta = end - start;
    let offset = start - center;
    let radius_squared = radius * radius;
    let a = delta.length_squared();

    if a <= f32::EPSILON {
        return (offset.length_squared() <= radius_squared).then_some(0.0);
    }

    if offset.length_squared() <= radius_squared {
        return Some(0.0);
    }

    let b = 2.0 * offset.dot(delta);
    let c = offset.length_squared() - radius_squared;
    let discriminant = b * b - 4.0 * a * c;

    if discriminant < 0.0 {
        return None;
    }

    let root = discriminant.sqrt();
    let near = (-b - root) / (2.0 * a);
    let far = (-b + root) / (2.0 * a);

    [near, far]
        .into_iter()
        .filter(|fraction| (0.0..=1.0).contains(fraction))
        .min_by(|left, right| left.total_cmp(right))
}

fn nearest_player(origin: Vec2, candidates: &[(String, Vec2)]) -> Option<(String, Vec2)> {
    candidates
        .iter()
        .min_by(|(_, left), (_, right)| {
            origin
                .distance_squared(*left)
                .total_cmp(&origin.distance_squared(*right))
        })
        .map(|(player_id, position)| (player_id.clone(), *position))
}

fn nearest_contact_alive_player(
    origin: Vec2,
    contact_radius: f32,
    candidates: &[(Entity, String, Vec2)],
) -> Option<(Entity, String, Vec2)> {
    let contact_radius_squared = contact_radius * contact_radius;

    candidates
        .iter()
        .filter(|(_, _, position)| origin.distance_squared(*position) <= contact_radius_squared)
        .min_by(|(_, _, left), (_, _, right)| {
            origin
                .distance_squared(*left)
                .total_cmp(&origin.distance_squared(*right))
        })
        .map(|(entity, player_id, position)| (*entity, player_id.clone(), *position))
}

fn within_contact_radius(enemy_position: Vec2, player_position: Vec2, contact_radius: f32) -> bool {
    enemy_position.distance_squared(player_position) <= contact_radius * contact_radius
}

fn contact_knockback_direction(enemy_position: Vec2, player_position: Vec2) -> Vec2 {
    let direction = normalized_or_zero(player_position - enemy_position);

    if direction == Vec2::ZERO {
        Vec2::X
    } else {
        direction
    }
}

fn normalized_or_zero(vector: Vec2) -> Vec2 {
    if vector.length_squared() <= f32::EPSILON {
        Vec2::ZERO
    } else {
        vector.normalize()
    }
}

fn non_zero_direction(vector: Vec2) -> Vec2 {
    let direction = normalized_or_zero(vector);

    if direction == Vec2::ZERO {
        Vec2::X
    } else {
        direction
    }
}

fn read_body_mode(body_mode: Option<&str>) -> &'static str {
    match body_mode {
        Some("dynamic") => "dynamic",
        _ => "fixed",
    }
}

fn read_pickup_kind(kind: &str) -> &'static str {
    match kind {
        "health" => "health",
        "ammo" => "ammo",
        "shotgun" => "shotgun",
        "grenades" => "grenades",
        _ => "health",
    }
}

fn create_zombie(
    id: String,
    kind: &str,
    status: &str,
    wave_number: Option<u32>,
    spawn_started_tick: Option<u64>,
    spawn_activation_tick: Option<u64>,
) -> Zombie {
    let kind = read_enemy_kind(kind);
    let max_health = enemy_max_health(kind);
    let movement_speed = enemy_movement_speed(kind);

    Zombie {
        id,
        kind: kind.to_owned(),
        status: read_enemy_status(status).to_owned(),
        wave_number,
        spawn_started_tick,
        spawn_activation_tick,
        health: max_health,
        max_health,
        movement_speed,
        contact_damage: enemy_contact_damage(kind),
        contact_radius: enemy_contact_radius(kind),
        attack_cooldown_ticks: enemy_attack_cooldown_ticks(kind),
        attack_cooldown_ticks_remaining: 0,
        contact_knockback_impulse: enemy_contact_knockback_impulse(kind),
        score_value: enemy_score_value(kind),
        target_player_id: None,
    }
}

fn read_enemy_kind(kind: &str) -> &'static str {
    match kind {
        "brute" => "brute",
        "runner" => "runner",
        _ => "zombie",
    }
}

fn read_enemy_status(status: &str) -> &'static str {
    match status {
        "spawning" => "spawning",
        "defeated" => "defeated",
        _ => "active",
    }
}

fn enemy_max_health(kind: &str) -> i32 {
    match kind {
        "brute" => BRUTE_HEALTH,
        "runner" => RUNNER_HEALTH,
        _ => ZOMBIE_HEALTH,
    }
}

fn enemy_movement_speed(kind: &str) -> f32 {
    match kind {
        "brute" => BRUTE_SPEED,
        "runner" => RUNNER_SPEED,
        _ => ZOMBIE_SPEED,
    }
}

fn enemy_contact_damage(kind: &str) -> u32 {
    match kind {
        "brute" => BRUTE_CONTACT_DAMAGE,
        "runner" => RUNNER_CONTACT_DAMAGE,
        _ => ZOMBIE_CONTACT_DAMAGE,
    }
}

fn enemy_contact_radius(kind: &str) -> f32 {
    match kind {
        "brute" => BRUTE_CONTACT_RADIUS,
        "runner" => RUNNER_CONTACT_RADIUS,
        _ => ZOMBIE_CONTACT_RADIUS,
    }
}

fn enemy_attack_cooldown_ticks(kind: &str) -> u32 {
    match kind {
        "brute" => BRUTE_ATTACK_COOLDOWN_TICKS,
        "runner" => RUNNER_ATTACK_COOLDOWN_TICKS,
        _ => ZOMBIE_ATTACK_COOLDOWN_TICKS,
    }
}

fn enemy_contact_knockback_impulse(kind: &str) -> f32 {
    match kind {
        "brute" => BRUTE_CONTACT_KNOCKBACK_IMPULSE,
        "runner" => RUNNER_CONTACT_KNOCKBACK_IMPULSE,
        _ => ZOMBIE_CONTACT_KNOCKBACK_IMPULSE,
    }
}

fn enemy_score_value(kind: &str) -> u32 {
    match kind {
        "brute" => BRUTE_SCORE_VALUE,
        "runner" => RUNNER_SCORE_VALUE,
        _ => ZOMBIE_SCORE_VALUE,
    }
}

fn non_negative_u32(value: i32) -> Option<u32> {
    (value >= 0).then_some(value as u32)
}

fn non_negative_u64(value: i32) -> Option<u64> {
    (value >= 0).then_some(value as u64)
}

fn entrance_positions(world: &mut World) -> Vec<Vec2> {
    world
        .query::<(&ArenaObject, &Position)>()
        .iter(world)
        .filter_map(|(arena_object, position)| {
            (arena_object.kind == "entrance").then_some(position.0)
        })
        .collect()
}

fn entrance_positions_from_query(arena_objects: &Query<(&ArenaObject, &Position)>) -> Vec<Vec2> {
    arena_objects
        .iter()
        .filter_map(|(arena_object, position)| {
            (arena_object.kind == "entrance").then_some(position.0)
        })
        .collect()
}

fn spawn_marker_position(arena_objects: &Query<(&ArenaObject, &Position)>) -> Option<Vec2> {
    arena_objects
        .iter()
        .find_map(|(arena_object, position)| (arena_object.kind == "spawn").then_some(position.0))
}

fn start_wave(wave_state: &mut WaveState, wave: u32, tick: u64) {
    wave_state.wave = wave;
    wave_state.phase = "spawning".to_owned();
    wave_state.budget = wave_budget(wave);
    wave_state.spawned = 0;
    wave_state.defeated = 0;
    wave_state.active_enemy_cap = wave_active_enemy_cap(wave);
    wave_state.spawn_every_ticks = wave_spawn_every_ticks(wave);
    wave_state.next_spawn_tick = Some(tick);
    wave_state.intermission_ticks_remaining = 0;
}

fn current_wave_pressure_count(zombies: &Query<&Zombie>, wave: u32) -> u32 {
    zombies
        .iter()
        .filter(|zombie| zombie.wave_number == Some(wave) && zombie.status != "defeated")
        .count() as u32
}

fn wave_budget(wave: u32) -> u32 {
    WAVE_INITIAL_BUDGET + wave.saturating_sub(1) * WAVE_BUDGET_INCREASE
}

fn wave_active_enemy_cap(wave: u32) -> u32 {
    let increases = wave.saturating_sub(1) / WAVE_ACTIVE_ENEMY_CAP_INCREASE_EVERY;

    (WAVE_INITIAL_ACTIVE_ENEMY_CAP + increases * WAVE_ACTIVE_ENEMY_CAP_INCREASE)
        .min(WAVE_MAX_ACTIVE_ENEMY_CAP)
}

fn wave_spawn_every_ticks(wave: u32) -> u64 {
    WAVE_INITIAL_SPAWN_EVERY_TICKS
        .saturating_sub(wave.saturating_sub(1) as u64 * WAVE_SPAWN_EVERY_REDUCTION)
        .max(WAVE_MIN_SPAWN_EVERY_TICKS)
}

fn wave_intermission_ticks(wave: u32) -> u32 {
    WAVE_INITIAL_INTERMISSION_TICKS
        .saturating_sub(wave.saturating_sub(1) * WAVE_INTERMISSION_REDUCTION)
        .max(WAVE_MIN_INTERMISSION_TICKS)
}

fn wave_enemy_kind(wave: u32, spawn_number: u32) -> &'static str {
    if wave >= 3 && spawn_number % 5 == 0 {
        "brute"
    } else if wave >= 4 && spawn_number % 4 == 0 {
        "runner"
    } else {
        "zombie"
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn guest_input_moves_the_existing_player_slot() {
        let mut app = build_headless_gameplay_app();
        spawn_player(app.world_mut(), "online-1", PlayerSource::Guest, [0.0, 0.0]);

        queue_player_input(
            app.world_mut(),
            PlayerInput {
                player_id: "online-1".to_owned(),
                input_seq: 1,
                movement: [1.0, 0.0],
                aim: [1.0, 0.0],
                firing: false,
                switch_weapon: "none".to_owned(),
            },
        );

        app.update();

        let snapshot = snapshot(app.world_mut());
        assert_eq!(snapshot.players[0].id, "online-1");
        assert!(snapshot.players[0].position[0] > 0.08);
        assert_eq!(snapshot.players[0].position[1], 0.0);
        assert_eq!(snapshot.players[0].movement_intent, [1.0, 0.0]);
        assert_eq!(snapshot.players[0].aim_direction, [1.0, 0.0]);
        assert!(!snapshot.players[0].firing);
        assert_eq!(snapshot.players[0].last_input_seq, 1);
    }

    #[test]
    fn stale_guest_input_cannot_replace_newer_input() {
        let mut app = build_headless_gameplay_app();
        spawn_player(app.world_mut(), "online-1", PlayerSource::Guest, [0.0, 0.0]);

        queue_player_input(
            app.world_mut(),
            PlayerInput {
                player_id: "online-1".to_owned(),
                input_seq: 2,
                movement: [1.0, 0.0],
                aim: [1.0, 0.0],
                firing: false,
                switch_weapon: "none".to_owned(),
            },
        );
        queue_player_input(
            app.world_mut(),
            PlayerInput {
                player_id: "online-1".to_owned(),
                input_seq: 1,
                movement: [-1.0, 0.0],
                aim: [-1.0, 0.0],
                firing: false,
                switch_weapon: "none".to_owned(),
            },
        );

        app.update();

        let snapshot = snapshot(app.world_mut());
        assert!(snapshot.players[0].position[0] > 0.08);
        assert_eq!(snapshot.players[0].movement_intent, [1.0, 0.0]);
        assert_eq!(snapshot.players[0].last_input_seq, 2);
    }

    #[test]
    fn zombies_pursue_players_on_the_fixed_tick() {
        let mut app = build_headless_gameplay_app();
        spawn_player(
            app.world_mut(),
            "player1",
            PlayerSource::HostLocal,
            [0.0, 0.0],
        );
        spawn_zombie(app.world_mut(), "zombie-1", [2.0, 0.0]);

        app.update();

        let snapshot = snapshot(app.world_mut());
        assert!(snapshot.zombies[0].position[0] < 2.0);
        assert_eq!(snapshot.zombies[0].position[1], 0.0);
    }

    #[test]
    fn wave_spawns_zombies_from_arena_entrances() {
        let mut app = build_headless_gameplay_app();
        spawn_player(
            app.world_mut(),
            "player1",
            PlayerSource::HostLocal,
            [0.0, 0.0],
        );
        spawn_arena_object(
            app.world_mut(),
            ArenaObjectRegistration {
                id: "entrance-east".to_owned(),
                kind: "entrance".to_owned(),
                position: [6.0, 0.0],
                size: [0.8, 2.0],
                solid: false,
                body_mode: None,
                damage: None,
                health: None,
                max_health: None,
            },
        );

        app.update();

        let spawning_snapshot = snapshot(app.world_mut());
        let spawning_zombie = spawning_snapshot
            .zombies
            .first()
            .expect("wave zombie spawned");

        assert_eq!(spawning_snapshot.wave_state.wave, 1);
        assert_eq!(spawning_snapshot.wave_state.phase, "spawning");
        assert_eq!(spawning_snapshot.wave_state.budget, WAVE_INITIAL_BUDGET);
        assert_eq!(spawning_snapshot.wave_state.spawned, 1);
        assert_eq!(spawning_snapshot.wave_state.entrances, vec![[6.0, 0.0]]);
        assert_eq!(spawning_zombie.id, "wave-1-zombie-1");
        assert_eq!(spawning_zombie.kind, "zombie");
        assert_eq!(spawning_zombie.status, "spawning");
        assert_eq!(spawning_zombie.wave_number, Some(1));
        assert_eq!(spawning_zombie.spawn_started_tick, Some(1));
        assert_eq!(
            spawning_zombie.spawn_activation_tick,
            Some(1 + ENEMY_SPAWN_WARNING_TICKS)
        );
        assert_eq!(spawning_zombie.position, [6.0, 0.0]);

        for _ in 0..ENEMY_SPAWN_WARNING_TICKS {
            app.update();
        }

        let active_snapshot = snapshot(app.world_mut());

        assert_eq!(active_snapshot.zombies[0].status, "active");
        assert!(active_snapshot.zombies[0].position[0] < 6.0);
    }

    #[test]
    fn wave_clears_then_next_wave_starts_after_intermission() {
        let mut app = build_headless_gameplay_app();
        spawn_player(
            app.world_mut(),
            "player1",
            PlayerSource::HostLocal,
            [0.0, 0.0],
        );
        spawn_arena_object(
            app.world_mut(),
            ArenaObjectRegistration {
                id: "entrance-east".to_owned(),
                kind: "entrance".to_owned(),
                position: [6.0, 0.0],
                size: [0.8, 2.0],
                solid: false,
                body_mode: None,
                damage: None,
                health: None,
                max_health: None,
            },
        );

        app.update();
        {
            let mut wave_state = app.world_mut().resource_mut::<WaveState>();
            wave_state.budget = 1;
            wave_state.spawned = 1;
            wave_state.defeated = 1;
        }
        {
            let world = app.world_mut();
            let mut zombies = world.query::<&mut Zombie>();
            for mut zombie in zombies.iter_mut(world) {
                zombie.status = "defeated".to_owned();
            }
        }

        app.update();
        let cleared_snapshot = snapshot(app.world_mut());

        assert_eq!(cleared_snapshot.score, 100);
        assert_eq!(cleared_snapshot.wave_state.phase, "intermission");
        assert_eq!(
            cleared_snapshot.wave_state.intermission_ticks_remaining,
            WAVE_INITIAL_INTERMISSION_TICKS
        );
        assert!(cleared_snapshot.events.iter().any(|event| {
            event.kind == "wave-cleared" && event.entity_id.as_deref() == Some("wave-1")
        }));

        app.world_mut()
            .resource_mut::<WaveState>()
            .intermission_ticks_remaining = 1;
        app.update();
        let next_wave_snapshot = snapshot(app.world_mut());

        assert_eq!(next_wave_snapshot.wave_state.wave, 2);
        assert_eq!(next_wave_snapshot.wave_state.phase, "spawning");
        assert_eq!(
            next_wave_snapshot.wave_state.budget,
            WAVE_INITIAL_BUDGET + 4
        );
        assert_eq!(next_wave_snapshot.wave_state.spawned, 1);
        assert_eq!(next_wave_snapshot.wave_state.spawn_every_ticks, 46);
        assert!(next_wave_snapshot.events.iter().any(|event| {
            event.kind == "wave-started" && event.entity_id.as_deref() == Some("wave-2")
        }));
    }

    #[test]
    fn later_waves_spawn_canonical_enemy_mixes_and_stats() {
        let mut brute_app = build_headless_gameplay_app();
        spawn_arena_object(
            brute_app.world_mut(),
            ArenaObjectRegistration {
                id: "entrance-east".to_owned(),
                kind: "entrance".to_owned(),
                position: [6.0, 0.0],
                size: [0.8, 2.0],
                solid: false,
                body_mode: None,
                damage: None,
                health: None,
                max_health: None,
            },
        );
        {
            let mut wave_state = brute_app.world_mut().resource_mut::<WaveState>();
            start_wave(&mut wave_state, 3, 1);
            wave_state.spawned = 4;
        }

        brute_app.update();
        let brute = snapshot(brute_app.world_mut())
            .zombies
            .into_iter()
            .find(|zombie| zombie.kind == "brute")
            .expect("wave 3 fifth spawn is a brute");

        assert_eq!(brute.id, "wave-3-brute-5");
        assert_eq!(brute.health, BRUTE_HEALTH);
        assert_eq!(brute.max_health, BRUTE_HEALTH);
        assert_eq!(brute.movement_speed, BRUTE_SPEED);
        assert_eq!(brute.contact_damage, BRUTE_CONTACT_DAMAGE);
        assert_eq!(brute.contact_radius, BRUTE_CONTACT_RADIUS);
        assert_eq!(brute.attack_cooldown_ticks, BRUTE_ATTACK_COOLDOWN_TICKS);
        assert_eq!(
            brute.contact_knockback_impulse,
            BRUTE_CONTACT_KNOCKBACK_IMPULSE
        );
        assert_eq!(brute.score_value, BRUTE_SCORE_VALUE);

        let mut runner_app = build_headless_gameplay_app();
        spawn_arena_object(
            runner_app.world_mut(),
            ArenaObjectRegistration {
                id: "entrance-east".to_owned(),
                kind: "entrance".to_owned(),
                position: [6.0, 0.0],
                size: [0.8, 2.0],
                solid: false,
                body_mode: None,
                damage: None,
                health: None,
                max_health: None,
            },
        );
        {
            let mut wave_state = runner_app.world_mut().resource_mut::<WaveState>();
            start_wave(&mut wave_state, 4, 1);
            wave_state.spawned = 3;
        }

        runner_app.update();
        let runner = snapshot(runner_app.world_mut())
            .zombies
            .into_iter()
            .find(|zombie| zombie.kind == "runner")
            .expect("wave 4 fourth spawn is a runner");

        assert_eq!(runner.id, "wave-4-runner-4");
        assert_eq!(runner.health, RUNNER_HEALTH);
        assert_eq!(runner.max_health, RUNNER_HEALTH);
        assert_eq!(runner.movement_speed, RUNNER_SPEED);
        assert_eq!(runner.contact_damage, RUNNER_CONTACT_DAMAGE);
        assert_eq!(runner.contact_radius, RUNNER_CONTACT_RADIUS);
        assert_eq!(runner.attack_cooldown_ticks, RUNNER_ATTACK_COOLDOWN_TICKS);
        assert_eq!(
            runner.contact_knockback_impulse,
            RUNNER_CONTACT_KNOCKBACK_IMPULSE
        );
        assert_eq!(runner.score_value, RUNNER_SCORE_VALUE);
    }

    #[test]
    fn solid_arena_objects_block_players_zombies_and_projectiles() {
        let mut app = build_headless_gameplay_app();
        spawn_player(
            app.world_mut(),
            "player1",
            PlayerSource::HostLocal,
            [0.0, 0.0],
        );
        spawn_zombie(app.world_mut(), "zombie-1", [1.0, 0.0]);
        spawn_arena_object(
            app.world_mut(),
            ArenaObjectRegistration {
                id: "wall-east".to_owned(),
                kind: "wall".to_owned(),
                position: [0.7, 0.0],
                size: [0.2, 2.0],
                solid: true,
                body_mode: None,
                damage: None,
                health: None,
                max_health: None,
            },
        );

        queue_player_input(
            app.world_mut(),
            PlayerInput {
                player_id: "player1".to_owned(),
                input_seq: 1,
                movement: [1.0, 0.0],
                aim: [1.0, 0.0],
                firing: true,
                switch_weapon: "none".to_owned(),
            },
        );

        for _ in 0..10 {
            app.update();
        }

        let snapshot = snapshot(app.world_mut());
        assert_eq!(snapshot.arena_objects[0].id, "wall-east");
        assert_eq!(snapshot.arena_objects[0].body_mode, "fixed");
        assert!(snapshot.players[0].position[0] <= 0.28);
        assert!(snapshot.zombies[0].position[0] >= 1.0);
        assert!(snapshot.projectiles.is_empty());
    }

    #[test]
    fn projectiles_destroy_crates_and_spawn_pickup_without_fragments() {
        let mut app = build_headless_gameplay_app();
        spawn_player(
            app.world_mut(),
            "player1",
            PlayerSource::HostLocal,
            [0.0, 0.0],
        );
        spawn_arena_object(
            app.world_mut(),
            ArenaObjectRegistration {
                id: "crate-1".to_owned(),
                kind: "crate".to_owned(),
                position: [0.8, 0.0],
                size: [1.0, 1.0],
                solid: true,
                body_mode: None,
                damage: None,
                health: Some(20),
                max_health: Some(20),
            },
        );

        queue_player_input(
            app.world_mut(),
            PlayerInput {
                player_id: "player1".to_owned(),
                input_seq: 1,
                movement: [0.0, 0.0],
                aim: [1.0, 0.0],
                firing: true,
                switch_weapon: "none".to_owned(),
            },
        );

        app.update();
        let snapshot = snapshot(app.world_mut());
        let crate_object = snapshot
            .arena_objects
            .iter()
            .find(|arena_object| arena_object.id == "crate-1")
            .expect("destroyed crate remains in snapshot");

        assert!(snapshot.projectiles.is_empty());
        assert_eq!(crate_object.status, "destroyed");
        assert_eq!(crate_object.health, 0);
        assert!(!crate_object.solid);
        assert_eq!(snapshot.pickups.len(), 1);
        assert_eq!(snapshot.pickups[0].id, "crate-1-loot");
        assert_eq!(snapshot.pickups[0].position, crate_object.position);
        assert_eq!(
            snapshot
                .arena_objects
                .iter()
                .map(|arena_object| arena_object.id.as_str())
                .collect::<Vec<_>>(),
            vec!["crate-1"]
        );
        assert!(snapshot.events.iter().any(|event| {
            event.kind == "breakable-destroyed" && event.entity_id.as_deref() == Some("crate-1")
        }));
    }

    #[test]
    fn every_fifth_enemy_defeat_spawns_reward_pickup() {
        let mut app = build_headless_gameplay_app();
        spawn_player(
            app.world_mut(),
            "player1",
            PlayerSource::HostLocal,
            [0.0, 0.0],
        );
        let mut zombie = create_zombie(
            "wave-1-zombie-5".to_owned(),
            "zombie",
            "active",
            Some(1),
            None,
            None,
        );
        zombie.health = PISTOL_DAMAGE as i32;
        spawn_zombie_entity(app.world_mut(), zombie, [1.3, 0.0]);
        app.world_mut()
            .resource_mut::<MatchProgress>()
            .enemy_defeat_count = 4;

        queue_player_input(
            app.world_mut(),
            PlayerInput {
                player_id: "player1".to_owned(),
                input_seq: 1,
                movement: [0.0, 0.0],
                aim: [1.0, 0.0],
                firing: true,
                switch_weapon: "none".to_owned(),
            },
        );

        app.update();
        let reward_snapshot = snapshot(app.world_mut());

        assert_eq!(reward_snapshot.enemy_defeat_count, 5);
        assert_eq!(reward_snapshot.pickups.len(), 1);
        assert_eq!(reward_snapshot.pickups[0].id, "wave-1-zombie-5-drop");
        assert_eq!(reward_snapshot.pickups[0].kind, "ammo");
        assert_eq!(reward_snapshot.pickups[0].amount, 12);
        assert_eq!(reward_snapshot.pickups[0].position, [1.3, 0.0]);

        app.update();
        assert_eq!(
            snapshot(app.world_mut())
                .pickups
                .iter()
                .filter(|pickup| pickup.id == "wave-1-zombie-5-drop")
                .count(),
            1
        );
    }

    #[test]
    fn wave_clear_spawns_intermission_pickup_at_spawn_marker() {
        let mut app = build_headless_gameplay_app();
        spawn_arena_object(
            app.world_mut(),
            ArenaObjectRegistration {
                id: "entrance-east".to_owned(),
                kind: "entrance".to_owned(),
                position: [6.0, 0.0],
                size: [0.8, 2.0],
                solid: false,
                body_mode: None,
                damage: None,
                health: None,
                max_health: None,
            },
        );
        spawn_arena_object(
            app.world_mut(),
            ArenaObjectRegistration {
                id: "spawn-center".to_owned(),
                kind: "spawn".to_owned(),
                position: [2.0, -1.0],
                size: [3.2, 3.0],
                solid: false,
                body_mode: None,
                damage: None,
                health: None,
                max_health: None,
            },
        );

        app.update();
        {
            let mut wave_state = app.world_mut().resource_mut::<WaveState>();
            wave_state.budget = 1;
            wave_state.spawned = 1;
            wave_state.defeated = 1;
        }
        {
            let world = app.world_mut();
            let mut zombies = world.query::<&mut Zombie>();
            for mut zombie in zombies.iter_mut(world) {
                zombie.status = "defeated".to_owned();
            }
        }

        app.update();
        let intermission_snapshot = snapshot(app.world_mut());

        assert_eq!(wave_clear_pickup_payload(1), ("shotgun", 6));
        assert_eq!(wave_clear_pickup_payload(2), ("ammo", 12));
        assert_eq!(wave_clear_pickup_payload(3), ("grenades", 2));
        assert_eq!(wave_clear_pickup_payload(4), ("health", 25));
        assert_eq!(intermission_snapshot.wave_state.phase, "intermission");
        assert_eq!(intermission_snapshot.pickups.len(), 1);
        assert_eq!(
            intermission_snapshot.pickups[0].id,
            "wave-1-intermission-pickup"
        );
        assert_eq!(intermission_snapshot.pickups[0].kind, "shotgun");
        assert_eq!(intermission_snapshot.pickups[0].position, [2.0, -1.0]);

        app.update();
        assert_eq!(
            snapshot(app.world_mut())
                .pickups
                .iter()
                .filter(|pickup| pickup.id == "wave-1-intermission-pickup")
                .count(),
            1
        );
    }

    #[test]
    fn grenade_explosions_damage_breakables_without_fragments() {
        let mut app = build_headless_gameplay_app();
        spawn_zombie(app.world_mut(), "zombie-1", [1.0, 0.0]);
        spawn_arena_object(
            app.world_mut(),
            ArenaObjectRegistration {
                id: "crate-1".to_owned(),
                kind: "crate".to_owned(),
                position: [1.2, 0.0],
                size: [1.0, 1.0],
                solid: true,
                body_mode: None,
                damage: None,
                health: Some(20),
                max_health: Some(20),
            },
        );
        app.world_mut().spawn((
            Projectile {
                id: "grenade-1".to_owned(),
                kind: "grenade".to_owned(),
                owner_id: "player1".to_owned(),
                damage: GRENADE_DAMAGE,
                knockback_impulse: GRENADE_KNOCKBACK_IMPULSE,
                blast_radius: Some(GRENADE_BLAST_RADIUS),
                age_ticks: 0,
                lifetime_ticks: 1,
            },
            Position(Vec2::ZERO),
            Velocity(Vec2::ZERO),
        ));

        app.update();
        let snapshot = snapshot(app.world_mut());
        let explosion = snapshot
            .events
            .iter()
            .find(|event| event.kind == "explosion")
            .expect("explosion event emitted");

        assert_eq!(
            snapshot
                .zombies
                .iter()
                .find(|zombie| zombie.id == "zombie-1")
                .expect("zombie remains in snapshot")
                .status,
            "defeated"
        );
        assert_eq!(
            snapshot
                .arena_objects
                .iter()
                .find(|arena_object| arena_object.id == "crate-1")
                .expect("crate remains in snapshot")
                .status,
            "destroyed"
        );
        assert_eq!(snapshot.pickups[0].id, "crate-1-loot");
        assert_eq!(explosion.entity_id.as_deref(), Some("grenade-1"));
        assert_eq!(explosion.affected_entity_ids, vec!["zombie-1", "crate-1"]);
        assert!(explosion.spawned_entity_ids.is_empty());
    }

    #[test]
    fn grenade_explosions_damage_and_down_alive_players() {
        let mut app = build_headless_gameplay_app();
        spawn_player_with_health(
            app.world_mut(),
            "player1",
            PlayerSource::HostLocal,
            [1.0, 0.0],
            GRENADE_DAMAGE as i32,
            DEFAULT_PLAYER_HEALTH,
        );
        spawn_player(
            app.world_mut(),
            "player2",
            PlayerSource::HostLocal,
            [4.0, 0.0],
        );
        spawn_player_with_health(
            app.world_mut(),
            "player3",
            PlayerSource::HostLocal,
            [0.5, 0.0],
            0,
            DEFAULT_PLAYER_HEALTH,
        );
        app.world_mut()
            .query::<(&Player, &mut MovementIntent, &mut FireIntent)>()
            .iter_mut(app.world_mut())
            .for_each(|(player, mut movement, mut fire)| {
                if player.id == "player1" {
                    movement.0 = Vec2::X;
                    fire.0 = true;
                }
            });
        app.world_mut().spawn((
            Projectile {
                id: "grenade-1".to_owned(),
                kind: "grenade".to_owned(),
                owner_id: "player1".to_owned(),
                damage: GRENADE_DAMAGE,
                knockback_impulse: GRENADE_KNOCKBACK_IMPULSE,
                blast_radius: Some(GRENADE_BLAST_RADIUS),
                age_ticks: 0,
                lifetime_ticks: 0,
            },
            Position(Vec2::ZERO),
            Velocity(Vec2::ZERO),
        ));

        app.update();
        let snapshot = snapshot(app.world_mut());
        let player1 = snapshot
            .players
            .iter()
            .find(|player| player.id == "player1")
            .expect("blast target remains in snapshot");
        let player2 = snapshot
            .players
            .iter()
            .find(|player| player.id == "player2")
            .expect("outside player remains in snapshot");
        let player3 = snapshot
            .players
            .iter()
            .find(|player| player.id == "player3")
            .expect("already downed player remains in snapshot");
        let explosion = snapshot
            .events
            .iter()
            .find(|event| event.kind == "explosion")
            .expect("grenade explosion emitted");

        assert_eq!(player1.status, "down");
        assert_eq!(player1.health, 0);
        assert_eq!(player1.movement_intent, [0.0, 0.0]);
        assert!(!player1.firing);
        assert_eq!(player1.knockback_velocity, [GRENADE_KNOCKBACK_IMPULSE, 0.0]);
        assert_eq!(
            player1
                .revive
                .as_ref()
                .expect("new revive state starts after downing")
                .progress_ticks,
            0
        );
        assert_eq!(player2.status, "alive");
        assert_eq!(player2.health, DEFAULT_PLAYER_HEALTH);
        assert_eq!(player2.knockback_velocity, [0.0, 0.0]);
        assert_eq!(player3.status, "down");
        assert_eq!(player3.health, 0);
        assert_eq!(player3.knockback_velocity, [0.0, 0.0]);
        assert_eq!(explosion.affected_entity_ids, vec!["player1"]);
        assert!(snapshot.events.iter().any(|event| {
            event.kind == "player-downed" && event.player_id.as_deref() == Some("player1")
        }));
        assert_eq!(snapshot.match_state.lifecycle, "running");
    }

    #[test]
    fn destroyed_barrels_emit_explosions_without_persistent_fragments() {
        let mut app = build_headless_gameplay_app();
        spawn_player_with_health(
            app.world_mut(),
            "player1",
            PlayerSource::HostLocal,
            [0.0, 1.0],
            DEFAULT_PLAYER_HEALTH,
            DEFAULT_PLAYER_HEALTH,
        );
        spawn_zombie(app.world_mut(), "zombie-1", [1.0, 0.0]);
        spawn_arena_object(
            app.world_mut(),
            ArenaObjectRegistration {
                id: "barrel-1".to_owned(),
                kind: "barrel".to_owned(),
                position: [0.0, 0.0],
                size: [1.0, 1.0],
                solid: true,
                body_mode: None,
                damage: None,
                health: Some(20),
                max_health: Some(20),
            },
        );
        app.world_mut().spawn((
            Projectile {
                id: "test-round".to_owned(),
                kind: "pistol-round".to_owned(),
                owner_id: "player1".to_owned(),
                damage: GRENADE_DAMAGE,
                knockback_impulse: GRENADE_KNOCKBACK_IMPULSE,
                blast_radius: None,
                age_ticks: 0,
                lifetime_ticks: 4,
            },
            Position(Vec2::ZERO),
            Velocity(Vec2::ZERO),
        ));

        app.update();
        let snapshot = snapshot(app.world_mut());
        let explosion = snapshot
            .events
            .iter()
            .find(|event| event.kind == "explosion")
            .expect("barrel explosion emitted");

        assert_eq!(
            snapshot
                .arena_objects
                .iter()
                .find(|arena_object| arena_object.id == "barrel-1")
                .expect("barrel remains in snapshot")
                .status,
            "destroyed"
        );
        assert_eq!(
            snapshot
                .zombies
                .iter()
                .find(|zombie| zombie.id == "zombie-1")
                .expect("zombie remains in snapshot")
                .status,
            "defeated"
        );
        let player = snapshot
            .players
            .iter()
            .find(|player| player.id == "player1")
            .expect("player remains in snapshot");
        assert_eq!(player.status, "alive");
        assert_eq!(player.health, DEFAULT_PLAYER_HEALTH - GRENADE_DAMAGE as i32);
        assert_eq!(player.knockback_velocity, [0.0, GRENADE_KNOCKBACK_IMPULSE]);
        assert_eq!(explosion.entity_id.as_deref(), Some("barrel-1"));
        assert_eq!(explosion.affected_entity_ids, vec!["zombie-1", "player1"]);
        assert!(snapshot.pickups.is_empty());
        assert_eq!(
            snapshot
                .arena_objects
                .iter()
                .map(|arena_object| arena_object.id.as_str())
                .collect::<Vec<_>>(),
            vec!["barrel-1"]
        );
    }

    #[test]
    fn removes_and_resets_arena_objects() {
        let mut app = build_headless_gameplay_app();
        spawn_arena_object(
            app.world_mut(),
            ArenaObjectRegistration {
                id: "crate-1".to_owned(),
                kind: "crate".to_owned(),
                position: [0.0, 0.0],
                size: [1.0, 1.0],
                solid: true,
                body_mode: Some("dynamic".to_owned()),
                damage: Some(4),
                health: Some(12),
                max_health: Some(12),
            },
        );

        let populated_snapshot = snapshot(app.world_mut());
        assert_eq!(populated_snapshot.arena_objects.len(), 1);
        assert_eq!(populated_snapshot.arena_objects[0].body_mode, "dynamic");
        assert_eq!(populated_snapshot.arena_objects[0].damage, 4);
        assert_eq!(populated_snapshot.arena_objects[0].health, 12);

        assert!(remove_arena_object(app.world_mut(), "crate-1"));
        assert!(snapshot(app.world_mut()).arena_objects.is_empty());

        spawn_arena_object(
            app.world_mut(),
            ArenaObjectRegistration {
                id: "wall-north".to_owned(),
                kind: "wall".to_owned(),
                position: [0.0, -1.0],
                size: [2.0, 0.2],
                solid: true,
                body_mode: None,
                damage: None,
                health: None,
                max_health: None,
            },
        );
        reset_gameplay_world(app.world_mut());
        assert!(snapshot(app.world_mut()).arena_objects.is_empty());
    }

    #[test]
    fn removes_players_zombies_and_pending_player_inputs() {
        let mut app = build_headless_gameplay_app();
        spawn_player(app.world_mut(), "online-1", PlayerSource::Guest, [0.0, 0.0]);
        spawn_zombie(app.world_mut(), "zombie-1", [2.0, 0.0]);

        queue_player_input(
            app.world_mut(),
            PlayerInput {
                player_id: "online-1".to_owned(),
                input_seq: 5,
                movement: [1.0, 0.0],
                aim: [1.0, 0.0],
                firing: false,
                switch_weapon: "none".to_owned(),
            },
        );

        assert!(remove_player(app.world_mut(), "online-1"));
        assert!(remove_zombie(app.world_mut(), "zombie-1"));
        spawn_player(app.world_mut(), "online-1", PlayerSource::Guest, [0.0, 0.0]);
        app.update();

        let snapshot = snapshot(app.world_mut());
        assert_eq!(snapshot.players[0].position, [0.0, 0.0]);
        assert_eq!(snapshot.players[0].last_input_seq, 0);
        assert!(snapshot.zombies.is_empty());
    }

    #[test]
    fn shooting_spawns_and_advances_projectiles() {
        let mut app = build_headless_gameplay_app();
        spawn_player(app.world_mut(), "online-1", PlayerSource::Guest, [0.0, 0.0]);

        queue_player_input(
            app.world_mut(),
            PlayerInput {
                player_id: "online-1".to_owned(),
                input_seq: 1,
                movement: [0.0, 0.0],
                aim: [1.0, 0.0],
                firing: true,
                switch_weapon: "none".to_owned(),
            },
        );

        app.update();
        let first_snapshot = snapshot(app.world_mut());
        assert_eq!(first_snapshot.projectiles.len(), 1);
        assert_eq!(
            first_snapshot.projectiles[0].id,
            "online-1-pistol-round-1-1"
        );
        assert_eq!(first_snapshot.projectiles[0].kind, "pistol-round");
        assert_eq!(first_snapshot.projectiles[0].owner_id, "online-1");
        assert_eq!(first_snapshot.projectiles[0].damage, PISTOL_DAMAGE);
        assert_eq!(
            first_snapshot.projectiles[0].knockback_impulse,
            PISTOL_KNOCKBACK_IMPULSE
        );
        assert_eq!(first_snapshot.projectiles[0].age_ticks, 1);
        assert_eq!(
            first_snapshot.projectiles[0].lifetime_ticks,
            PISTOL_PROJECTILE_LIFETIME_TICKS
        );

        app.update();
        let next_snapshot = snapshot(app.world_mut());
        assert_eq!(next_snapshot.projectiles.len(), 1);
        assert!(
            next_snapshot.projectiles[0].position[0] > first_snapshot.projectiles[0].position[0]
        );
    }

    #[test]
    fn weapon_switching_updates_snapshot_state_and_fires_shotgun_pellets() {
        let mut app = build_headless_gameplay_app();
        spawn_player_with_weapon_state(
            app.world_mut(),
            "online-1",
            PlayerSource::Guest,
            [0.0, 0.0],
            DEFAULT_PLAYER_HEALTH,
            DEFAULT_PLAYER_HEALTH,
            "shotgun",
        );

        queue_player_input(
            app.world_mut(),
            PlayerInput {
                player_id: "online-1".to_owned(),
                input_seq: 1,
                movement: [0.0, 0.0],
                aim: [1.0, 0.0],
                firing: false,
                switch_weapon: "previous".to_owned(),
            },
        );
        app.update();
        let pistol_snapshot = snapshot(app.world_mut());
        assert_eq!(pistol_snapshot.players[0].current_weapon, "pistol");

        queue_player_input(
            app.world_mut(),
            PlayerInput {
                player_id: "online-1".to_owned(),
                input_seq: 2,
                movement: [0.0, 0.0],
                aim: [1.0, 0.0],
                firing: true,
                switch_weapon: "next".to_owned(),
            },
        );
        app.update();
        let shotgun_snapshot = snapshot(app.world_mut());
        let player = &shotgun_snapshot.players[0];

        assert_eq!(player.current_weapon, "shotgun");
        assert_eq!(player.weapons.shotgun.ammo, Some(SHOTGUN_STARTING_AMMO - 1));
        assert_eq!(
            player.weapons.shotgun.cooldown_ticks_remaining,
            SHOTGUN_COOLDOWN_TICKS
        );
        assert_eq!(
            shotgun_snapshot.projectiles.len(),
            SHOTGUN_SPREAD_ANGLES.len()
        );
        assert!(shotgun_snapshot
            .projectiles
            .iter()
            .all(|projectile| projectile.kind == "shotgun-pellet"
                && projectile.damage == SHOTGUN_DAMAGE
                && projectile.lifetime_ticks == SHOTGUN_PROJECTILE_LIFETIME_TICKS));
    }

    #[test]
    fn grenade_firing_consumes_ammo_and_spawns_blast_projectile() {
        let mut app = build_headless_gameplay_app();
        spawn_player_with_weapon_state(
            app.world_mut(),
            "online-1",
            PlayerSource::Guest,
            [0.0, 0.0],
            DEFAULT_PLAYER_HEALTH,
            DEFAULT_PLAYER_HEALTH,
            "grenade",
        );

        queue_player_input(
            app.world_mut(),
            PlayerInput {
                player_id: "online-1".to_owned(),
                input_seq: 1,
                movement: [0.0, 0.0],
                aim: [1.0, 0.0],
                firing: true,
                switch_weapon: "none".to_owned(),
            },
        );
        app.update();
        let snapshot = snapshot(app.world_mut());
        let player = &snapshot.players[0];

        assert_eq!(player.current_weapon, "grenade");
        assert_eq!(player.weapons.grenade.ammo, Some(GRENADE_STARTING_AMMO - 1));
        assert_eq!(
            player.weapons.grenade.cooldown_ticks_remaining,
            GRENADE_COOLDOWN_TICKS
        );
        assert_eq!(snapshot.projectiles.len(), 1);
        assert_eq!(snapshot.projectiles[0].kind, "grenade");
        assert_eq!(snapshot.projectiles[0].damage, GRENADE_DAMAGE);
        assert_eq!(
            snapshot.projectiles[0].blast_radius,
            Some(GRENADE_BLAST_RADIUS)
        );
        assert_eq!(
            snapshot.projectiles[0].lifetime_ticks,
            GRENADE_PROJECTILE_LIFETIME_TICKS
        );
    }

    #[test]
    fn wall_fire_places_solid_buildable_and_consumes_one_use() {
        let mut app = build_headless_gameplay_app();
        spawn_player_with_weapon_state(
            app.world_mut(),
            "online-1",
            PlayerSource::Guest,
            [0.0, 0.0],
            DEFAULT_PLAYER_HEALTH,
            DEFAULT_PLAYER_HEALTH,
            "wall",
        );

        queue_player_input(
            app.world_mut(),
            PlayerInput {
                player_id: "online-1".to_owned(),
                input_seq: 1,
                movement: [0.0, 0.0],
                aim: [1.0, 0.0],
                firing: true,
                switch_weapon: "none".to_owned(),
            },
        );
        app.update();
        let snapshot = snapshot(app.world_mut());
        let player = &snapshot.players[0];
        let wall = snapshot
            .arena_objects
            .iter()
            .find(|arena_object| arena_object.kind == "wall")
            .expect("wall buildable was placed");

        assert!(snapshot.projectiles.is_empty());
        assert_eq!(player.current_weapon, "wall");
        assert_eq!(player.weapons.wall.ammo, Some(BUILD_WALL_STARTING_USES - 1));
        assert_eq!(
            player.weapons.wall.cooldown_ticks_remaining,
            BUILD_WALL_COOLDOWN_TICKS
        );
        assert_eq!(wall.id, "online-1-wall-build-1-1");
        assert_eq!(wall.status, "intact");
        assert!(wall.solid);
        assert_eq!(wall.position, [BUILDABLE_PLACE_DISTANCE, 0.0]);
        assert_eq!(wall.size, BUILDABLE_WALL_SIZE);
    }

    #[test]
    fn blocked_buildable_placement_does_not_consume_use_or_cooldown() {
        let mut app = build_headless_gameplay_app();
        spawn_player_with_weapon_state(
            app.world_mut(),
            "online-1",
            PlayerSource::Guest,
            [0.0, 0.0],
            DEFAULT_PLAYER_HEALTH,
            DEFAULT_PLAYER_HEALTH,
            "wall",
        );
        spawn_arena_object(
            app.world_mut(),
            ArenaObjectRegistration {
                id: "existing-wall".to_owned(),
                kind: "wall".to_owned(),
                position: [BUILDABLE_PLACE_DISTANCE, 0.0],
                size: BUILDABLE_WALL_SIZE,
                solid: true,
                body_mode: None,
                damage: None,
                health: None,
                max_health: None,
            },
        );

        queue_player_input(
            app.world_mut(),
            PlayerInput {
                player_id: "online-1".to_owned(),
                input_seq: 1,
                movement: [0.0, 0.0],
                aim: [1.0, 0.0],
                firing: true,
                switch_weapon: "none".to_owned(),
            },
        );
        app.update();
        let snapshot = snapshot(app.world_mut());
        let player = &snapshot.players[0];

        assert_eq!(snapshot.arena_objects.len(), 1);
        assert_eq!(snapshot.arena_objects[0].id, "existing-wall");
        assert_eq!(player.weapons.wall.ammo, Some(BUILD_WALL_STARTING_USES));
        assert_eq!(player.weapons.wall.cooldown_ticks_remaining, 0);
    }

    #[test]
    fn barrel_fire_places_explosive_buildable_and_consumes_one_use() {
        let mut app = build_headless_gameplay_app();
        spawn_player_with_weapon_state(
            app.world_mut(),
            "online-1",
            PlayerSource::Guest,
            [0.0, 0.0],
            DEFAULT_PLAYER_HEALTH,
            DEFAULT_PLAYER_HEALTH,
            "barrel",
        );

        queue_player_input(
            app.world_mut(),
            PlayerInput {
                player_id: "online-1".to_owned(),
                input_seq: 1,
                movement: [0.0, 0.0],
                aim: [0.0, 1.0],
                firing: true,
                switch_weapon: "none".to_owned(),
            },
        );
        app.update();
        let snapshot = snapshot(app.world_mut());
        let player = &snapshot.players[0];
        let barrel = snapshot
            .arena_objects
            .iter()
            .find(|arena_object| arena_object.kind == "barrel")
            .expect("barrel buildable was placed");

        assert!(snapshot.projectiles.is_empty());
        assert_eq!(player.current_weapon, "barrel");
        assert_eq!(
            player.weapons.barrel.ammo,
            Some(BUILD_BARREL_STARTING_USES - 1)
        );
        assert_eq!(
            player.weapons.barrel.cooldown_ticks_remaining,
            BUILD_BARREL_COOLDOWN_TICKS
        );
        assert_eq!(barrel.id, "online-1-barrel-build-1-1");
        assert!(barrel.solid);
        assert_eq!(barrel.position, [0.0, BUILDABLE_PLACE_DISTANCE]);
        assert_eq!(barrel.size, BUILDABLE_BARREL_SIZE);
    }

    #[test]
    fn grenade_projectiles_bounce_before_fuse_expiry() {
        let mut app = build_headless_gameplay_app();
        spawn_arena_object(
            app.world_mut(),
            ArenaObjectRegistration {
                id: "wall-east".to_owned(),
                kind: "wall".to_owned(),
                position: [0.1, 0.0],
                size: [0.2, 2.0],
                solid: true,
                body_mode: None,
                damage: None,
                health: None,
                max_health: None,
            },
        );
        app.world_mut().spawn((
            Projectile {
                id: "grenade-1".to_owned(),
                kind: "grenade".to_owned(),
                owner_id: "player1".to_owned(),
                damage: GRENADE_DAMAGE,
                knockback_impulse: GRENADE_KNOCKBACK_IMPULSE,
                blast_radius: Some(GRENADE_BLAST_RADIUS),
                age_ticks: 0,
                lifetime_ticks: GRENADE_PROJECTILE_LIFETIME_TICKS,
            },
            Position(Vec2::ZERO),
            Velocity(Vec2::X * GRENADE_PROJECTILE_SPEED),
        ));

        app.update();
        let snapshot = snapshot(app.world_mut());

        assert_eq!(snapshot.projectiles.len(), 1);
        assert_eq!(snapshot.projectiles[0].kind, "grenade");
        assert!(snapshot.projectiles[0].velocity[0] < 0.0);
        assert!(snapshot.events.is_empty());
    }

    #[test]
    fn grenade_projectiles_explode_on_fuse_expiry() {
        let mut app = build_headless_gameplay_app();
        let mut zombie = create_zombie(
            "wave-1-zombie-1".to_owned(),
            "zombie",
            "active",
            Some(1),
            None,
            None,
        );
        zombie.health = GRENADE_DAMAGE as i32;
        spawn_zombie_entity(app.world_mut(), zombie, [1.0, 0.0]);
        {
            let mut wave_state = app.world_mut().resource_mut::<WaveState>();
            start_wave(&mut wave_state, 1, 0);
            wave_state.spawned = 1;
        }
        app.world_mut().spawn((
            Projectile {
                id: "grenade-1".to_owned(),
                kind: "grenade".to_owned(),
                owner_id: "player1".to_owned(),
                damage: GRENADE_DAMAGE,
                knockback_impulse: GRENADE_KNOCKBACK_IMPULSE,
                blast_radius: Some(GRENADE_BLAST_RADIUS),
                age_ticks: 0,
                lifetime_ticks: 2,
            },
            Position(Vec2::ZERO),
            Velocity(Vec2::ZERO),
        ));

        app.update();
        assert_eq!(snapshot(app.world_mut()).projectiles.len(), 1);
        app.update();
        let snapshot = snapshot(app.world_mut());
        let zombie = snapshot
            .zombies
            .iter()
            .find(|candidate| candidate.id == "wave-1-zombie-1")
            .expect("zombie remains in defeated snapshot");

        assert!(snapshot.projectiles.is_empty());
        assert_eq!(zombie.status, "defeated");
        assert_eq!(zombie.health, 0);
        assert_eq!(zombie.knockback_velocity, [GRENADE_KNOCKBACK_IMPULSE, 0.0]);
        assert_eq!(snapshot.score, ZOMBIE_SCORE_VALUE);
        assert_eq!(snapshot.wave_state.defeated, 1);
        assert_eq!(snapshot.events.len(), 2);
        assert_eq!(snapshot.events[0].kind, "enemy-defeated");
        assert_eq!(
            snapshot.events[0].entity_id.as_deref(),
            Some("wave-1-zombie-1")
        );
        assert_eq!(snapshot.events[1].kind, "explosion");
        assert_eq!(snapshot.events[1].tick, 2);
        assert_eq!(snapshot.events[1].entity_id.as_deref(), Some("grenade-1"));
        assert_eq!(snapshot.events[1].position, Some([0.0, 0.0]));
        assert_eq!(snapshot.events[1].radius, Some(GRENADE_BLAST_RADIUS));
        assert_eq!(snapshot.events[1].damage, Some(GRENADE_DAMAGE));
        assert_eq!(
            snapshot.events[1].knockback_impulse,
            Some(GRENADE_KNOCKBACK_IMPULSE)
        );
        assert_eq!(
            snapshot.events[1].affected_entity_ids,
            vec!["wave-1-zombie-1".to_owned()]
        );
    }

    #[test]
    fn alive_players_collect_pickups_and_receive_rewards() {
        let mut app = build_headless_gameplay_app();
        spawn_player_with_weapon_state(
            app.world_mut(),
            "player1",
            PlayerSource::HostLocal,
            [0.0, 0.0],
            60,
            DEFAULT_PLAYER_HEALTH,
            "grenade",
        );
        for registration in [
            PickupRegistration {
                id: "health-1".to_owned(),
                kind: "health".to_owned(),
                position: [0.2, 0.0],
                amount: 25,
            },
            PickupRegistration {
                id: "shotgun-1".to_owned(),
                kind: "shotgun".to_owned(),
                position: [0.3, 0.0],
                amount: 6,
            },
            PickupRegistration {
                id: "grenades-1".to_owned(),
                kind: "grenades".to_owned(),
                position: [0.4, 0.0],
                amount: 2,
            },
            PickupRegistration {
                id: "ammo-1".to_owned(),
                kind: "ammo".to_owned(),
                position: [0.5, 0.0],
                amount: 6,
            },
        ] {
            spawn_pickup(app.world_mut(), registration);
        }

        app.update();
        let snapshot = snapshot(app.world_mut());
        let player = &snapshot.players[0];

        assert!(snapshot.pickups.is_empty());
        assert_eq!(player.health, 85);
        assert_eq!(player.weapons.shotgun.available, true);
        assert_eq!(player.weapons.shotgun.ammo, Some(12));
        assert_eq!(player.weapons.grenade.ammo, Some(6));
        assert_eq!(snapshot.events.len(), 4);
        assert!(snapshot
            .events
            .iter()
            .all(|event| event.kind == "pickup-collected"
                && event.player_id.as_deref() == Some("player1")));
    }

    #[test]
    fn downed_players_do_not_collect_pickups() {
        let mut app = build_headless_gameplay_app();
        spawn_player_with_health(
            app.world_mut(),
            "player1",
            PlayerSource::HostLocal,
            [0.0, 0.0],
            0,
            DEFAULT_PLAYER_HEALTH,
        );
        spawn_pickup(
            app.world_mut(),
            PickupRegistration {
                id: "health-1".to_owned(),
                kind: "health".to_owned(),
                position: [0.0, 0.0],
                amount: 25,
            },
        );

        app.update();
        let snapshot = snapshot(app.world_mut());

        assert_eq!(snapshot.players[0].health, 0);
        assert_eq!(snapshot.pickups.len(), 1);
        assert!(snapshot.events.is_empty());
    }

    #[test]
    fn removes_and_resets_pickups() {
        let mut app = build_headless_gameplay_app();
        spawn_pickup(
            app.world_mut(),
            PickupRegistration {
                id: "pickup-1".to_owned(),
                kind: "health".to_owned(),
                position: [0.0, 0.0],
                amount: 25,
            },
        );

        let populated_snapshot = snapshot(app.world_mut());
        assert_eq!(populated_snapshot.pickups.len(), 1);
        assert_eq!(populated_snapshot.pickups[0].id, "pickup-1");
        assert!(populated_snapshot.pickups[0].available);

        assert!(remove_pickup(app.world_mut(), "pickup-1"));
        assert!(snapshot(app.world_mut()).pickups.is_empty());

        spawn_pickup(
            app.world_mut(),
            PickupRegistration {
                id: "pickup-2".to_owned(),
                kind: "shotgun".to_owned(),
                position: [1.0, 0.0],
                amount: 6,
            },
        );
        reset_gameplay_world(app.world_mut());
        assert!(snapshot(app.world_mut()).pickups.is_empty());
    }

    #[test]
    fn pistol_projectiles_damage_and_defeat_active_zombies() {
        let mut app = build_headless_gameplay_app();
        spawn_player(
            app.world_mut(),
            "player1",
            PlayerSource::HostLocal,
            [0.0, 0.0],
        );

        let mut zombie = create_zombie(
            "wave-1-zombie-1".to_owned(),
            "zombie",
            "active",
            Some(1),
            None,
            None,
        );
        zombie.health = PISTOL_DAMAGE as i32;
        spawn_zombie_entity(app.world_mut(), zombie, [1.3, 0.0]);

        {
            let mut wave_state = app.world_mut().resource_mut::<WaveState>();
            start_wave(&mut wave_state, 1, 0);
            wave_state.spawned = 1;
        }

        queue_player_input(
            app.world_mut(),
            PlayerInput {
                player_id: "player1".to_owned(),
                input_seq: 1,
                movement: [0.0, 0.0],
                aim: [1.0, 0.0],
                firing: true,
                switch_weapon: "none".to_owned(),
            },
        );

        app.update();

        let snapshot = snapshot(app.world_mut());
        let zombie = snapshot
            .zombies
            .iter()
            .find(|candidate| candidate.id == "wave-1-zombie-1")
            .expect("zombie remains in defeated snapshot");

        assert!(snapshot.projectiles.is_empty());
        assert_eq!(zombie.status, "defeated");
        assert_eq!(zombie.health, 0);
        assert_eq!(zombie.knockback_velocity, [PISTOL_KNOCKBACK_IMPULSE, 0.0]);
        assert_eq!(snapshot.score, ZOMBIE_SCORE_VALUE);
        assert_eq!(snapshot.enemy_defeat_count, 1);
        assert_eq!(snapshot.wave_state.defeated, 1);
    }

    #[test]
    fn active_zombies_damage_and_down_players_on_contact() {
        let mut app = build_headless_gameplay_app();
        spawn_player_with_health(
            app.world_mut(),
            "player1",
            PlayerSource::HostLocal,
            [0.0, 0.0],
            ZOMBIE_CONTACT_DAMAGE as i32,
            DEFAULT_PLAYER_HEALTH,
        );
        spawn_zombie(app.world_mut(), "zombie-1", [0.5, 0.0]);

        queue_player_input(
            app.world_mut(),
            PlayerInput {
                player_id: "player1".to_owned(),
                input_seq: 1,
                movement: [1.0, 0.0],
                aim: [1.0, 0.0],
                firing: true,
                switch_weapon: "none".to_owned(),
            },
        );

        app.update();

        let downed_snapshot = snapshot(app.world_mut());
        let player = &downed_snapshot.players[0];
        let zombie = &downed_snapshot.zombies[0];

        assert_eq!(player.status, "down");
        assert_eq!(player.health, 0);
        assert_eq!(player.movement_intent, [0.0, 0.0]);
        assert!(!player.firing);
        assert_eq!(
            player.knockback_velocity,
            [-ZOMBIE_CONTACT_KNOCKBACK_IMPULSE, 0.0]
        );
        assert_eq!(
            zombie.attack_cooldown_ticks_remaining,
            ZOMBIE_ATTACK_COOLDOWN_TICKS
        );
        assert_eq!(zombie.target_player_id, None);
        assert_eq!(downed_snapshot.match_state.lifecycle, "ended");

        queue_player_input(
            app.world_mut(),
            PlayerInput {
                player_id: "player1".to_owned(),
                input_seq: 2,
                movement: [1.0, 0.0],
                aim: [1.0, 0.0],
                firing: true,
                switch_weapon: "none".to_owned(),
            },
        );

        app.update();

        let ignored_input_snapshot = snapshot(app.world_mut());
        let player_after_input = &ignored_input_snapshot.players[0];
        let zombie_after_input = &ignored_input_snapshot.zombies[0];

        assert_eq!(player_after_input.status, "down");
        assert_eq!(player_after_input.movement_intent, [0.0, 0.0]);
        assert!(!player_after_input.firing);
        assert_eq!(player_after_input.last_input_seq, 2);
        assert_eq!(zombie_after_input.target_player_id, None);
    }

    #[test]
    fn downed_players_are_revived_by_nearby_alive_teammates() {
        let mut app = build_headless_gameplay_app();
        spawn_player_with_health(
            app.world_mut(),
            "player1",
            PlayerSource::HostLocal,
            [0.0, 0.0],
            0,
            DEFAULT_PLAYER_HEALTH,
        );
        spawn_player(
            app.world_mut(),
            "player2",
            PlayerSource::HostLocal,
            [1.0, 0.0],
        );

        app.update();
        let progress_snapshot = snapshot(app.world_mut());
        let revive = progress_snapshot.players[0]
            .revive
            .as_ref()
            .expect("downed player tracks revive progress");
        assert_eq!(revive.reviver_player_id.as_deref(), Some("player2"));
        assert_eq!(revive.progress_ticks, 1);
        assert_eq!(revive.required_ticks, REVIVE_REQUIRED_TICKS);
        assert_eq!(revive.radius, REVIVE_RADIUS);
        assert_eq!(revive.combat_block_radius, REVIVE_COMBAT_BLOCK_RADIUS);
        assert_eq!(revive.blocked_by_enemy_id, None);

        for _ in 1..REVIVE_REQUIRED_TICKS {
            app.update();
        }

        let revived_snapshot = snapshot(app.world_mut());
        let player = &revived_snapshot.players[0];
        assert_eq!(player.status, "alive");
        assert_eq!(player.health, REVIVE_HEALTH);
        assert_eq!(player.revive, None);
        assert_eq!(player.movement_intent, [0.0, 0.0]);
        assert!(!player.firing);
        assert_eq!(player.knockback_velocity, [0.0, 0.0]);
        assert!(revived_snapshot.events.iter().any(|event| {
            event.kind == "player-revived"
                && event.player_id.as_deref() == Some("player1")
                && event.reviver_player_id.as_deref() == Some("player2")
        }));
    }

    #[test]
    fn revive_progress_resets_without_same_reviver_or_when_combat_blocked() {
        let mut app = build_headless_gameplay_app();
        spawn_player_with_health(
            app.world_mut(),
            "player1",
            PlayerSource::HostLocal,
            [0.0, 0.0],
            0,
            DEFAULT_PLAYER_HEALTH,
        );
        spawn_player(
            app.world_mut(),
            "player2",
            PlayerSource::HostLocal,
            [1.0, 0.0],
        );
        spawn_player(
            app.world_mut(),
            "player3",
            PlayerSource::HostLocal,
            [4.0, 0.0],
        );
        spawn_zombie(app.world_mut(), "zombie-1", [2.0, 0.0]);

        app.update();
        let blocked_snapshot = snapshot(app.world_mut());
        let blocked_revive = blocked_snapshot.players[0]
            .revive
            .as_ref()
            .expect("combat block is exposed");
        assert_eq!(blocked_revive.reviver_player_id, None);
        assert_eq!(blocked_revive.progress_ticks, 0);
        assert_eq!(
            blocked_revive.blocked_by_enemy_id.as_deref(),
            Some("zombie-1")
        );

        app.world_mut()
            .query::<&mut Zombie>()
            .iter_mut(app.world_mut())
            .for_each(|mut zombie| zombie.status = "defeated".to_owned());
        app.update();
        let started_snapshot = snapshot(app.world_mut());
        assert_eq!(
            started_snapshot.players[0]
                .revive
                .as_ref()
                .expect("revive starts after combat clears")
                .progress_ticks,
            1,
        );

        app.world_mut()
            .query::<(&Player, &mut Position)>()
            .iter_mut(app.world_mut())
            .for_each(|(player, mut position)| {
                if player.id == "player2" {
                    position.0 = Vec2::new(4.0, 0.0);
                } else if player.id == "player3" {
                    position.0 = Vec2::new(1.0, 0.0);
                }
            });
        app.update();
        let changed_reviver_snapshot = snapshot(app.world_mut());
        let changed_reviver = changed_reviver_snapshot.players[0]
            .revive
            .as_ref()
            .expect("new reviver starts new progress");
        assert_eq!(
            changed_reviver.reviver_player_id.as_deref(),
            Some("player3")
        );
        assert_eq!(changed_reviver.progress_ticks, 1);

        app.world_mut()
            .query::<(&mut Player, &mut Position)>()
            .iter_mut(app.world_mut())
            .for_each(|(mut player, mut position)| {
                if player.id == "player3" {
                    player.status = "down".to_owned();
                    player.health = 0;
                    position.0 = Vec2::new(4.0, 0.0);
                }
            });
        app.update();
        let no_reviver_snapshot = snapshot(app.world_mut());
        let no_reviver = no_reviver_snapshot.players[0]
            .revive
            .as_ref()
            .expect("revive state remains visible without a reviver");
        assert_eq!(no_reviver.reviver_player_id, None);
        assert_eq!(no_reviver.progress_ticks, 0);
        assert_eq!(no_reviver.blocked_by_enemy_id, None);
    }

    #[test]
    fn all_downed_players_fail_the_match_with_run_result() {
        let mut app = build_headless_gameplay_app();
        spawn_player_with_health(
            app.world_mut(),
            "player1",
            PlayerSource::HostLocal,
            [0.0, 0.0],
            0,
            DEFAULT_PLAYER_HEALTH,
        );
        spawn_zombie(app.world_mut(), "zombie-1", [3.0, 0.0]);
        {
            let mut wave_state = app.world_mut().resource_mut::<WaveState>();
            start_wave(&mut wave_state, 2, 0);
            wave_state.spawned = 3;
            wave_state.defeated = 1;
        }
        {
            let mut match_progress = app.world_mut().resource_mut::<MatchProgress>();
            match_progress.score = 125;
            match_progress.enemy_defeat_count = 5;
        }

        app.update();

        let failed_snapshot = snapshot(app.world_mut());
        assert_eq!(failed_snapshot.match_state.lifecycle, "ended");
        assert_eq!(failed_snapshot.match_state.ended_at_tick, Some(1));
        assert_eq!(
            failed_snapshot.match_state.result,
            Some(MatchResultSnapshot {
                score: 125,
                wave_reached: 2,
                survival_ticks: 1,
                enemies_defeated: 5,
            }),
        );
        assert_eq!(failed_snapshot.wave_state.phase, "failed");
        assert_eq!(failed_snapshot.zombies[0].target_player_id, None);
        assert_eq!(failed_snapshot.zombies[0].velocity, [0.0, 0.0]);
    }

    #[test]
    fn lightyear_client_server_boundary_builds() {
        let mut app = build_lightyear_gameplay_app();
        spawn_player(app.world_mut(), "online-1", PlayerSource::Guest, [0.0, 0.0]);

        let snapshot = snapshot(app.world_mut());
        assert_eq!(snapshot.players[0].id, "online-1");
    }

    #[test]
    fn browser_raw_client_link_connects_and_buffers_packets() {
        let mut app = build_lightyear_gameplay_app();
        create_browser_raw_client_link(app.world_mut(), "guest-link".to_owned(), 41001, 40000)
            .expect("raw client link");

        app.update();

        let connected = raw_link_snapshot(app.world_mut(), "guest-link").expect("raw link status");
        assert_eq!(
            connected,
            RawLinkSnapshot {
                id: "guest-link".to_owned(),
                linked: true,
                connected: true,
                client_of_server: false,
                inbound_packet_count: 0,
                outbound_packet_count: 0,
            }
        );

        push_inbound_raw_packet(app.world_mut(), "guest-link", vec![1, 2, 3])
            .expect("inbound packet");
        queue_outbound_raw_packet(app.world_mut(), "guest-link", vec![4, 5, 6])
            .expect("outbound packet");

        let queued = raw_link_snapshot(app.world_mut(), "guest-link").expect("queued status");
        assert_eq!(queued.inbound_packet_count, 1);
        assert_eq!(queued.outbound_packet_count, 1);
        assert_eq!(
            drain_outbound_raw_packets(app.world_mut(), "guest-link").expect("drained packets"),
            vec![vec![4, 5, 6]]
        );
        assert_eq!(
            raw_link_snapshot(app.world_mut(), "guest-link")
                .expect("drained status")
                .outbound_packet_count,
            0
        );
    }

    #[test]
    fn browser_raw_server_peer_link_connects_through_lightyear_raw_connection() {
        let mut app = build_lightyear_gameplay_app();
        create_browser_raw_server_link(app.world_mut(), "host-server".to_owned(), 40000)
            .expect("raw server");
        create_browser_raw_server_peer_link(
            app.world_mut(),
            "host-server",
            "guest-peer-link".to_owned(),
            41001,
        )
        .expect("raw server peer");

        app.update();

        let server = raw_link_snapshot(app.world_mut(), "host-server").expect("server status");
        let peer = raw_link_snapshot(app.world_mut(), "guest-peer-link").expect("peer status");

        assert!(server.linked);
        assert!(peer.linked);
        assert!(peer.connected);
        assert!(peer.client_of_server);
    }

    #[test]
    fn lightyear_raw_links_send_gameplay_input_and_snapshots() {
        let mut host = build_lightyear_gameplay_app();
        let mut guest = build_lightyear_gameplay_app();
        spawn_player_with_weapon_state(
            host.world_mut(),
            "online-1",
            PlayerSource::Guest,
            [0.0, 0.0],
            DEFAULT_PLAYER_HEALTH,
            DEFAULT_PLAYER_HEALTH,
            "shotgun",
        );
        create_browser_raw_server_link(host.world_mut(), "host-server".to_owned(), 40000)
            .expect("raw server");
        create_browser_raw_server_peer_link(
            host.world_mut(),
            "host-server",
            "guest-peer-link".to_owned(),
            41001,
        )
        .expect("raw server peer");
        create_browser_raw_client_link(guest.world_mut(), "guest-link".to_owned(), 41001, 40000)
            .expect("raw client");
        host.update();
        guest.update();
        drain_outbound_raw_packets(host.world_mut(), "guest-peer-link")
            .expect("discard initial host packets");
        let guest_link_entity = raw_link_entity(guest.world(), "guest-link").expect("guest link");
        let guest_link_snapshot =
            raw_link_snapshot(guest.world_mut(), "guest-link").expect("guest link snapshot");
        assert!(guest_link_snapshot.linked);
        assert!(guest_link_snapshot.connected);
        let guest_transport = guest
            .world()
            .get::<Transport>(guest_link_entity)
            .expect("guest transport");
        assert!(guest_transport.has_sender::<GameplayInputChannel>());
        assert!(guest
            .world()
            .get::<MessageSender<PlayerInput>>(guest_link_entity)
            .is_some());

        queue_network_player_input(
            guest.world_mut(),
            "guest-link",
            PlayerInput {
                player_id: "online-1".to_owned(),
                input_seq: 1,
                movement: [1.0, 0.0],
                aim: [1.0, 0.0],
                firing: true,
                switch_weapon: "previous".to_owned(),
            },
        )
        .expect("network input");
        guest.update();
        pump_raw_packets(&mut guest, "guest-link", &mut host, "guest-peer-link");

        host.update();
        let host_snapshot = snapshot(host.world_mut());
        let host_player = &host_snapshot.players[0];
        assert_eq!(host_player.last_input_seq, 1);
        assert_eq!(host_player.current_weapon, "pistol");
        assert!(host_player.position[0] > 0.08);
        assert!(host_player.firing);

        pump_raw_packets(&mut host, "guest-peer-link", &mut guest, "guest-link");
        guest.update();
        let received_snapshots = drain_network_gameplay_snapshots(guest.world_mut(), "guest-link");
        let received_snapshot = received_snapshots
            .last()
            .expect("guest should receive host gameplay snapshot");
        let received_player = &received_snapshot.players[0];
        assert_eq!(received_snapshot.tick, host_snapshot.tick);
        assert_eq!(received_player.id, "online-1");
        assert_eq!(received_player.last_input_seq, 1);
        assert!(received_player.position[0] > 0.08);
    }

    fn pump_raw_packets(
        source: &mut App,
        source_link_id: &str,
        target: &mut App,
        target_link_id: &str,
    ) {
        let packets =
            drain_outbound_raw_packets(source.world_mut(), source_link_id).expect("source packets");
        assert!(!packets.is_empty());
        for packet in packets {
            push_inbound_raw_packet(target.world_mut(), target_link_id, packet)
                .expect("target inbound packet");
        }
    }
}
