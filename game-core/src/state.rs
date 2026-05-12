use std::collections::HashMap;

use serde::{Deserialize, Serialize};

use crate::constants::*;
use crate::enemies::create_enemy;
use crate::geometry::Vector;
use crate::weapons::{weapon_available, WeaponDefinitions};

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct GameCoreConfig {
    pub(crate) match_id: String,
    #[serde(default)]
    pub(crate) players: Vec<PlayerRegistration>,
    #[serde(default)]
    pub(crate) enemies: Vec<EnemyRegistration>,
    #[serde(default)]
    pub(crate) arena_objects: Vec<ArenaObjectRegistration>,
    #[serde(default)]
    pub(crate) projectiles: Vec<ProjectileRegistration>,
    #[serde(default)]
    pub(crate) pickups: Vec<PickupRegistration>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PlayerRegistration {
    pub(crate) id: String,
    pub(crate) seat: String,
    pub(crate) position: Vector,
    #[serde(default)]
    pub(crate) aim_direction: Option<Vector>,
    #[serde(default)]
    pub(crate) current_weapon: Option<String>,
    #[serde(default)]
    pub(crate) health: Option<i32>,
    #[serde(default)]
    pub(crate) max_health: Option<i32>,
    #[serde(default)]
    pub(crate) movement_speed: Option<f32>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ArenaObjectRegistration {
    pub(crate) id: String,
    pub(crate) kind: String,
    pub(crate) position: Vector,
    pub(crate) size: Vector,
    pub(crate) solid: bool,
    #[serde(default)]
    pub(crate) body_mode: Option<String>,
    #[serde(default)]
    pub(crate) damage: Option<u32>,
    #[serde(default)]
    pub(crate) health: Option<i32>,
    #[serde(default)]
    pub(crate) max_health: Option<i32>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct EnemyRegistration {
    pub(crate) id: String,
    pub(crate) kind: String,
    #[serde(default)]
    pub(crate) status: Option<String>,
    pub(crate) position: Vector,
    #[serde(default)]
    pub(crate) spawn_started_tick: Option<Option<u32>>,
    #[serde(default)]
    pub(crate) spawn_activation_tick: Option<Option<u32>>,
    #[serde(default)]
    pub(crate) health: Option<i32>,
    #[serde(default)]
    pub(crate) max_health: Option<i32>,
    #[serde(default)]
    pub(crate) movement_speed: Option<f32>,
    #[serde(default)]
    pub(crate) contact_damage: Option<u32>,
    #[serde(default)]
    pub(crate) contact_radius: Option<f32>,
    #[serde(default)]
    pub(crate) attack_cooldown_ticks: Option<u32>,
    #[serde(default)]
    pub(crate) attack_cooldown_ticks_remaining: Option<u32>,
    #[serde(default)]
    pub(crate) contact_knockback_impulse: Option<f32>,
    #[serde(default)]
    pub(crate) score_value: Option<u32>,
    #[serde(default)]
    pub(crate) wave_number: Option<Option<u32>>,
    #[serde(default)]
    pub(crate) target_player_id: Option<Option<String>>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ProjectileRegistration {
    pub(crate) id: String,
    pub(crate) kind: String,
    pub(crate) owner_player_id: String,
    pub(crate) position: Vector,
    pub(crate) velocity: Vector,
    pub(crate) damage: u32,
    pub(crate) knockback_impulse: f32,
    pub(crate) blast_radius: Option<f32>,
    pub(crate) lifetime_ticks: u32,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PickupRegistration {
    pub(crate) id: String,
    pub(crate) kind: String,
    pub(crate) position: Vector,
    pub(crate) amount: u32,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PlayerInputCommand {
    pub(crate) kind: String,
    pub(crate) player_id: String,
    pub(crate) input_seq: u32,
    pub(crate) movement: Vector,
    pub(crate) aim: Vector,
    pub(crate) firing: bool,
    pub(crate) switch_weapon: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SimulationInspection {
    pub(crate) state: SerializableSimulationState,
    pub(crate) queued_commands: Vec<PlayerInputCommand>,
    pub(crate) events: Vec<SimulationEvent>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SerializableSimulationState {
    pub(crate) clock: ClockState,
    #[serde(rename = "match")]
    pub(crate) match_state: MatchState,
    pub(crate) entities: SerializableEntityRegistry,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SerializableEntityRegistry {
    pub(crate) players: HashMap<String, PlayerState>,
    pub(crate) enemies: HashMap<String, EnemyState>,
    pub(crate) arena_objects: HashMap<String, ArenaObjectState>,
    pub(crate) projectiles: HashMap<String, ProjectileState>,
    pub(crate) pickups: HashMap<String, PickupState>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SimulationState {
    pub(crate) clock: ClockState,
    #[serde(rename = "match")]
    pub(crate) match_state: MatchState,
    pub(crate) entities: EntityRegistry,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ClockState {
    pub(crate) tick: u32,
    pub(crate) tick_rate: u32,
    pub(crate) fixed_delta_ms: f64,
    pub(crate) elapsed_ms: f64,
    pub(crate) accumulator_ms: f64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct MatchState {
    pub(crate) id: String,
    pub(crate) lifecycle: Lifecycle,
    pub(crate) wave: u32,
    pub(crate) wave_state: WaveState,
    pub(crate) score: u32,
    pub(crate) enemy_defeat_count: u32,
    pub(crate) started_at_tick: Option<u32>,
    pub(crate) paused_at_tick: Option<u32>,
    pub(crate) ended_at_tick: Option<u32>,
    pub(crate) result: Option<SimulationRunResult>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum Lifecycle {
    Lobby,
    Running,
    Paused,
    Ended,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SimulationRunResult {
    pub(crate) score: u32,
    pub(crate) wave_reached: u32,
    pub(crate) survival_ticks: u32,
    pub(crate) enemies_defeated: u32,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct WaveState {
    pub(crate) wave: u32,
    pub(crate) phase: &'static str,
    pub(crate) budget: u32,
    pub(crate) spawned: u32,
    pub(crate) defeated: u32,
    pub(crate) active_enemy_cap: u32,
    pub(crate) spawn_every_ticks: u32,
    pub(crate) next_spawn_tick: Option<u32>,
    pub(crate) intermission_ticks_remaining: u32,
    pub(crate) entrance_index: u32,
    pub(crate) entrances: Vec<Vector>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct EntityRegistry {
    pub(crate) players: Vec<PlayerState>,
    pub(crate) enemies: Vec<EnemyState>,
    pub(crate) arena_objects: Vec<ArenaObjectState>,
    pub(crate) projectiles: Vec<ProjectileState>,
    pub(crate) pickups: Vec<PickupState>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct EmptyEntity {}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PlayerReviveState {
    pub(crate) reviver_player_id: Option<String>,
    pub(crate) progress_ticks: u32,
    pub(crate) required_ticks: u32,
    pub(crate) radius: f32,
    pub(crate) combat_block_radius: f32,
    pub(crate) blocked_by_enemy_id: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PlayerState {
    pub(crate) id: String,
    pub(crate) seat: String,
    pub(crate) status: &'static str,
    pub(crate) position: Vector,
    pub(crate) velocity: Vector,
    pub(crate) knockback_velocity: Vector,
    pub(crate) movement_intent: Vector,
    pub(crate) aim_direction: Vector,
    pub(crate) firing: bool,
    pub(crate) current_weapon: String,
    pub(crate) weapons: PlayerWeaponInventory,
    pub(crate) health: i32,
    pub(crate) max_health: i32,
    pub(crate) revive: Option<PlayerReviveState>,
    pub(crate) movement_speed: f32,
    pub(crate) last_input_seq: u32,
    pub(crate) last_input_tick: Option<u32>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PlayerWeaponInventory {
    pub(crate) pistol: PlayerWeaponState,
    pub(crate) shotgun: PlayerWeaponState,
    pub(crate) grenade: PlayerWeaponState,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PlayerWeaponState {
    pub(crate) available: bool,
    pub(crate) ammo: Option<u32>,
    pub(crate) cooldown_ticks_remaining: u32,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ArenaObjectState {
    pub(crate) id: String,
    pub(crate) kind: String,
    pub(crate) status: &'static str,
    pub(crate) position: Vector,
    pub(crate) size: Vector,
    pub(crate) velocity: Vector,
    pub(crate) knockback_velocity: Vector,
    pub(crate) solid: bool,
    pub(crate) body_mode: &'static str,
    pub(crate) gameplay_relevant: bool,
    pub(crate) damage: u32,
    pub(crate) health: i32,
    pub(crate) max_health: i32,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct EnemyState {
    pub(crate) id: String,
    pub(crate) kind: String,
    pub(crate) status: &'static str,
    pub(crate) wave_number: Option<u32>,
    pub(crate) spawn_started_tick: Option<u32>,
    pub(crate) spawn_activation_tick: Option<u32>,
    pub(crate) position: Vector,
    pub(crate) velocity: Vector,
    pub(crate) knockback_velocity: Vector,
    pub(crate) health: i32,
    pub(crate) max_health: i32,
    pub(crate) movement_speed: f32,
    pub(crate) contact_damage: u32,
    pub(crate) contact_radius: f32,
    pub(crate) attack_cooldown_ticks: u32,
    pub(crate) attack_cooldown_ticks_remaining: u32,
    pub(crate) contact_knockback_impulse: f32,
    pub(crate) score_value: u32,
    pub(crate) target_player_id: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ProjectileState {
    pub(crate) id: String,
    pub(crate) kind: String,
    pub(crate) owner_player_id: String,
    pub(crate) position: Vector,
    pub(crate) velocity: Vector,
    pub(crate) damage: u32,
    pub(crate) knockback_impulse: f32,
    pub(crate) blast_radius: Option<f32>,
    pub(crate) age_ticks: u32,
    pub(crate) lifetime_ticks: u32,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PickupState {
    pub(crate) id: String,
    pub(crate) kind: String,
    pub(crate) position: Vector,
    pub(crate) amount: u32,
    pub(crate) available: bool,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SimulationSnapshot {
    pub(crate) match_id: String,
    pub(crate) snapshot_seq: u32,
    pub(crate) tick: u32,
    pub(crate) tick_rate: u32,
    pub(crate) lifecycle: Lifecycle,
    pub(crate) health: SimulationHealthSnapshot,
    pub(crate) weapon_definitions: WeaponDefinitions,
    pub(crate) input_seq_by_player: HashMap<String, u32>,
    #[serde(rename = "match")]
    pub(crate) match_state: MatchState,
    pub(crate) players: Vec<PlayerState>,
    pub(crate) enemies: Vec<EnemyState>,
    pub(crate) arena_objects: Vec<ArenaObjectState>,
    pub(crate) projectiles: Vec<ProjectileState>,
    pub(crate) pickups: Vec<PickupState>,
}

#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SimulationHealthSnapshot {
    pub(crate) metrics: SimulationHealthMetrics,
    pub(crate) issues: Vec<EmptyEntity>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SimulationHealthMetrics {
    pub(crate) average_tick_duration_ms: u32,
    pub(crate) worst_tick_duration_ms: u32,
    pub(crate) render_frame_rate: Option<u32>,
    pub(crate) dynamic_body_count: u32,
    pub(crate) active_enemy_count: u32,
    pub(crate) projectile_count: u32,
    pub(crate) gameplay_debris_count: u32,
    pub(crate) peer_count: u32,
    pub(crate) outbound_snapshot_rate: u32,
    pub(crate) last_outbound_snapshot_bytes: u32,
}

impl Default for SimulationHealthMetrics {
    fn default() -> Self {
        SimulationHealthMetrics {
            average_tick_duration_ms: 0,
            worst_tick_duration_ms: 0,
            render_frame_rate: None,
            dynamic_body_count: 0,
            active_enemy_count: 0,
            projectile_count: 0,
            gameplay_debris_count: 0,
            peer_count: 0,
            outbound_snapshot_rate: 0,
            last_outbound_snapshot_bytes: 0,
        }
    }
}
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SimulationEvent {
    pub(crate) seq: u32,
    pub(crate) tick: u32,
    pub(crate) kind: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) entity_type: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) entity_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) player_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) input_seq: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) reviver_player_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) position: Option<Vector>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) radius: Option<f32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) damage: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) knockback_impulse: Option<f32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) affected_entity_ids: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) spawned_entity_ids: Option<Vec<String>>,
}

#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SimulationStepResult {
    pub(crate) tick: u32,
    pub(crate) ticks_advanced: u32,
    pub(crate) events: Vec<SimulationEvent>,
}

pub(crate) fn initial_state(config: &GameCoreConfig) -> SimulationState {
    SimulationState {
        clock: ClockState {
            tick: 0,
            tick_rate: TICK_RATE,
            fixed_delta_ms: FIXED_DELTA_MS,
            elapsed_ms: 0.0,
            accumulator_ms: 0.0,
        },
        match_state: MatchState {
            id: config.match_id.clone(),
            lifecycle: Lifecycle::Lobby,
            wave: 0,
            wave_state: WaveState {
                wave: 0,
                phase: "pending",
                budget: 0,
                spawned: 0,
                defeated: 0,
                active_enemy_cap: 0,
                spawn_every_ticks: 0,
                next_spawn_tick: None,
                intermission_ticks_remaining: 0,
                entrance_index: 0,
                entrances: config
                    .arena_objects
                    .iter()
                    .filter(|arena_object| arena_object.kind == "entrance")
                    .map(|arena_object| arena_object.position)
                    .collect(),
            },
            score: 0,
            enemy_defeat_count: 0,
            started_at_tick: None,
            paused_at_tick: None,
            ended_at_tick: None,
            result: None,
        },
        entities: EntityRegistry {
            players: config.players.iter().map(create_player).collect(),
            enemies: config.enemies.iter().map(create_enemy).collect(),
            arena_objects: config
                .arena_objects
                .iter()
                .map(create_arena_object)
                .collect(),
            projectiles: config
                .projectiles
                .iter()
                .map(create_projectile_state)
                .collect(),
            pickups: config.pickups.iter().map(create_pickup).collect(),
        },
    }
}

pub(crate) fn create_player(registration: &PlayerRegistration) -> PlayerState {
    let max_health = registration.max_health.unwrap_or(DEFAULT_PLAYER_HEALTH);
    let health = registration.health.unwrap_or(max_health);
    let mut weapons = PlayerWeaponInventory {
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
    };
    let requested_weapon = registration.current_weapon.as_deref().unwrap_or("pistol");

    if requested_weapon == "shotgun" {
        weapons.shotgun.available = true;
        weapons.shotgun.ammo = Some(6);
    }
    if requested_weapon == "grenade" {
        weapons.grenade.available = true;
        weapons.grenade.ammo = Some(3);
    }

    PlayerState {
        id: registration.id.clone(),
        seat: registration.seat.clone(),
        status: "alive",
        position: registration.position,
        velocity: Vector::default(),
        knockback_velocity: Vector::default(),
        movement_intent: Vector::default(),
        aim_direction: registration
            .aim_direction
            .unwrap_or(Vector { x: 1.0, y: 0.0 }),
        firing: false,
        current_weapon: if weapon_available(&weapons, requested_weapon) {
            requested_weapon.to_string()
        } else {
            "pistol".to_string()
        },
        weapons,
        health,
        max_health,
        revive: None,
        movement_speed: registration
            .movement_speed
            .unwrap_or(DEFAULT_PLAYER_MOVEMENT_SPEED),
        last_input_seq: 0,
        last_input_tick: None,
    }
}

pub(crate) fn create_arena_object(registration: &ArenaObjectRegistration) -> ArenaObjectState {
    let max_health = registration.max_health.unwrap_or(100);

    ArenaObjectState {
        id: registration.id.clone(),
        kind: registration.kind.clone(),
        status: "intact",
        position: registration.position,
        size: registration.size,
        velocity: Vector::default(),
        knockback_velocity: Vector::default(),
        solid: registration.solid,
        body_mode: read_body_mode(registration.body_mode.as_deref()),
        gameplay_relevant: true,
        damage: registration.damage.unwrap_or(15),
        health: registration.health.unwrap_or(max_health),
        max_health,
    }
}
pub(crate) fn create_projectile_state(registration: &ProjectileRegistration) -> ProjectileState {
    ProjectileState {
        id: registration.id.clone(),
        kind: read_projectile_kind(&registration.kind).to_string(),
        owner_player_id: registration.owner_player_id.clone(),
        position: registration.position,
        velocity: registration.velocity,
        damage: registration.damage,
        knockback_impulse: registration.knockback_impulse,
        blast_radius: registration.blast_radius,
        age_ticks: 0,
        lifetime_ticks: registration.lifetime_ticks,
    }
}

pub(crate) fn create_pickup(registration: &PickupRegistration) -> PickupState {
    PickupState {
        id: registration.id.clone(),
        kind: read_pickup_kind(&registration.kind).to_string(),
        position: registration.position,
        amount: registration.amount,
        available: true,
    }
}
fn read_body_mode(body_mode: Option<&str>) -> &'static str {
    match body_mode {
        Some("dynamic") => "dynamic",
        _ => "fixed",
    }
}

fn read_projectile_kind(kind: &str) -> &'static str {
    match kind {
        "shotgun-pellet" => "shotgun-pellet",
        "grenade" => "grenade",
        _ => "pistol-round",
    }
}

fn read_pickup_kind(kind: &str) -> &'static str {
    match kind {
        "ammo" => "ammo",
        "shotgun" => "shotgun",
        "grenades" => "grenades",
        _ => "health",
    }
}
