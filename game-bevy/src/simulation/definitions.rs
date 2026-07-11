use super::contracts::{ArenaObjectKind, PickupKind, WeaponActionKind, WeaponDefinition, WeaponId};

pub const SIMULATION_HZ: u16 = 60;
pub const SNAPSHOT_HZ: u16 = 20;
pub const SNAPSHOT_INTERVAL_TICKS: u64 = (SIMULATION_HZ / SNAPSHOT_HZ) as u64;

pub const MAX_ID_LENGTH: usize = 64;
pub const MAX_STEP_TICKS: u32 = 3_600;

pub const WORLD_UNITS_PER_METER: i32 = 1_000;
pub const INPUT_UNITS: i32 = 10_000;
pub const ARENA_HALF_EXTENT: i32 = 12_000;

pub const PLAYER_MAX_HEALTH: u16 = 100;
pub const PLAYER_RADIUS: i32 = 450;
pub const PLAYER_SPEED_PER_TICK: i32 = 90;
pub const PLAYER_SPAWN_COLUMNS: i32 = 4;
pub const PLAYER_SPAWN_SPACING: i32 = 1_250;
pub const PLAYER_SPAWN_ORIGIN: i32 = -1_875;
pub const REVIVE_RADIUS: i32 = 1_250;
pub const REVIVE_BLOCK_RADIUS: i32 = 2_250;
pub const REVIVE_REQUIRED_TICKS: u16 = 180;
pub const REVIVE_HEALTH: u16 = 35;

pub const ZOMBIE_MAX_HEALTH: u16 = 50;
pub const ZOMBIE_RADIUS: i32 = 450;
pub const ZOMBIE_SPEED_PER_TICK: i32 = 42;
pub const ZOMBIE_CONTACT_DAMAGE: u16 = 20;
pub const ZOMBIE_CONTACT_COOLDOWN_TICKS: u16 = 60;
pub const ZOMBIE_SCORE: u64 = 100;
pub const ZOMBIE_STRUCTURE_DAMAGE: u16 = 20;

pub const WAVE_ONE_ZOMBIES: u16 = 4;
pub const WAVE_ONE_FIRST_SPAWN_TICK: u64 = 1;
pub const WAVE_ONE_SPAWN_INTERVAL_TICKS: u64 = 45;
pub const ENEMY_SPAWN_WARNING_TICKS: u64 = 30;

pub const PROJECTILE_RADIUS: i32 = 100;
pub const PROJECTILE_LIFETIME_TICKS: u16 = 90;
pub const SIDEARM_COOLDOWN_TICKS: u16 = 12;
pub const SIDEARM_DAMAGE: u16 = 25;
pub const SIDEARM_PROJECTILE_SPEED_PER_TICK: i32 = 400;
pub const SIDEARM_MUZZLE_OFFSET: i32 = PLAYER_RADIUS + PROJECTILE_RADIUS;

pub const BARRICADE_HALF_THICKNESS: i32 = 200;
pub const BARRICADE_HALF_LENGTH: i32 = 1_250;
pub const BARRICADE_PLACEMENT_DISTANCE: i32 = 1_800;
pub const BARRICADE_MAX_HEALTH: u16 = 100;
pub const BARRICADE_SNAP_DISTANCE: i32 = 250;
pub const VOLATILE_DRUM_HALF_EXTENT: i32 = 450;
pub const VOLATILE_DRUM_PLACEMENT_DISTANCE: i32 = 1_400;
pub const VOLATILE_DRUM_MAX_HEALTH: u16 = 40;
pub const ACTIVE_BUILD_OBJECTS_PER_FIGHTER: usize = 24;
pub const ACTIVE_BUILD_OBJECTS_MAXIMUM: usize = 256;

pub const CRATE_MAX_HEALTH: u16 = 50;
pub const ARENA_DRUM_MAX_HEALTH: u16 = 40;
pub const PICKUP_RADIUS: i32 = 300;
pub const HEALTH_PICKUP_AMOUNT: u16 = 35;
pub const AMMUNITION_PICKUP_AMOUNT: u16 = 8;
pub const BUILD_USES_PICKUP_AMOUNT: u16 = 2;

pub const EXPLOSION_RADIUS: i32 = 2_500;
pub const EXPLOSION_DAMAGE: u16 = 70;
pub const EXPLOSION_KNOCKBACK_PER_TICK: i32 = 180;
pub const KNOCKBACK_DURATION_TICKS: u16 = 6;
pub const MAX_KNOCKBACK_PER_TICK: i32 = 300;

pub const MATCH_SEED_DOMAIN: u64 = 0x4248_2d4d_4154_4348;
pub const RUN_SEED_DOMAIN: u64 = 0x4248_2d52_554e_5345;
pub const ENTRANCE_SEED_DOMAIN: u64 = 0x4248_2d45_4e54_5259;

pub const ENTRANCE_POSITIONS: [(i32, i32); 4] = [
    (0, -ARENA_HALF_EXTENT + ZOMBIE_RADIUS),
    (ARENA_HALF_EXTENT - ZOMBIE_RADIUS, 0),
    (0, ARENA_HALF_EXTENT - ZOMBIE_RADIUS),
    (-ARENA_HALF_EXTENT + ZOMBIE_RADIUS, 0),
];

#[derive(Clone, Copy)]
pub struct ArenaDefinition {
    pub kind: ArenaObjectKind,
    pub x: i32,
    pub y: i32,
    pub orientation_steps: u8,
    pub half_normal: i32,
    pub half_tangent: i32,
    pub solid: bool,
    pub destructible: bool,
    pub volatile: bool,
    pub maximum_health: Option<u16>,
    pub drop_kind: Option<PickupKind>,
}

pub const ARENA_OBJECTS: [ArenaDefinition; 9] = [
    ArenaDefinition {
        kind: ArenaObjectKind::Entrance,
        x: ENTRANCE_POSITIONS[0].0,
        y: ENTRANCE_POSITIONS[0].1,
        orientation_steps: 0,
        half_normal: 900,
        half_tangent: 450,
        solid: false,
        destructible: false,
        volatile: false,
        maximum_health: None,
        drop_kind: None,
    },
    ArenaDefinition {
        kind: ArenaObjectKind::Entrance,
        x: ENTRANCE_POSITIONS[1].0,
        y: ENTRANCE_POSITIONS[1].1,
        orientation_steps: 0,
        half_normal: 450,
        half_tangent: 900,
        solid: false,
        destructible: false,
        volatile: false,
        maximum_health: None,
        drop_kind: None,
    },
    ArenaDefinition {
        kind: ArenaObjectKind::Entrance,
        x: ENTRANCE_POSITIONS[2].0,
        y: ENTRANCE_POSITIONS[2].1,
        orientation_steps: 0,
        half_normal: 900,
        half_tangent: 450,
        solid: false,
        destructible: false,
        volatile: false,
        maximum_health: None,
        drop_kind: None,
    },
    ArenaDefinition {
        kind: ArenaObjectKind::Entrance,
        x: ENTRANCE_POSITIONS[3].0,
        y: ENTRANCE_POSITIONS[3].1,
        orientation_steps: 0,
        half_normal: 450,
        half_tangent: 900,
        solid: false,
        destructible: false,
        volatile: false,
        maximum_health: None,
        drop_kind: None,
    },
    ArenaDefinition {
        kind: ArenaObjectKind::SpawnMarker,
        x: 0,
        y: 0,
        orientation_steps: 0,
        half_normal: 2_500,
        half_tangent: 2_500,
        solid: false,
        destructible: false,
        volatile: false,
        maximum_health: None,
        drop_kind: None,
    },
    ArenaDefinition {
        kind: ArenaObjectKind::Crate,
        x: -7_000,
        y: -5_000,
        orientation_steps: 0,
        half_normal: 600,
        half_tangent: 600,
        solid: true,
        destructible: true,
        volatile: false,
        maximum_health: Some(CRATE_MAX_HEALTH),
        drop_kind: Some(PickupKind::Health),
    },
    ArenaDefinition {
        kind: ArenaObjectKind::Crate,
        x: 7_000,
        y: 5_000,
        orientation_steps: 0,
        half_normal: 600,
        half_tangent: 600,
        solid: true,
        destructible: true,
        volatile: false,
        maximum_health: Some(CRATE_MAX_HEALTH),
        drop_kind: Some(PickupKind::BuildUses),
    },
    ArenaDefinition {
        kind: ArenaObjectKind::ArenaDrum,
        x: -7_000,
        y: 5_000,
        orientation_steps: 0,
        half_normal: 450,
        half_tangent: 450,
        solid: true,
        destructible: true,
        volatile: true,
        maximum_health: Some(ARENA_DRUM_MAX_HEALTH),
        drop_kind: None,
    },
    ArenaDefinition {
        kind: ArenaObjectKind::ArenaDrum,
        x: 7_000,
        y: -5_000,
        orientation_steps: 0,
        half_normal: 450,
        half_tangent: 450,
        solid: true,
        destructible: true,
        volatile: true,
        maximum_health: Some(ARENA_DRUM_MAX_HEALTH),
        drop_kind: None,
    },
];

#[derive(Clone, Copy)]
pub(crate) struct WeaponTuning {
    pub id: WeaponId,
    pub player_name: &'static str,
    pub action_kind: WeaponActionKind,
    pub starting_unlocked: bool,
    pub unlimited_ammo: bool,
    pub starting_ammo_or_uses: Option<u16>,
    pub capacity: Option<u16>,
    pub cooldown_ticks: u16,
    pub damage: u16,
    pub projectile_speed_per_tick: i32,
}

const WEAPON_TUNING: [WeaponTuning; 10] = [
    WeaponTuning {
        id: WeaponId::Sidearm,
        player_name: "Sidearm",
        action_kind: WeaponActionKind::Projectile,
        starting_unlocked: true,
        unlimited_ammo: true,
        starting_ammo_or_uses: None,
        capacity: None,
        cooldown_ticks: SIDEARM_COOLDOWN_TICKS,
        damage: SIDEARM_DAMAGE,
        projectile_speed_per_tick: SIDEARM_PROJECTILE_SPEED_PER_TICK,
    },
    WeaponTuning {
        id: WeaponId::Scattergun,
        player_name: "Scattergun",
        action_kind: WeaponActionKind::Projectile,
        starting_unlocked: false,
        unlimited_ammo: false,
        starting_ammo_or_uses: Some(0),
        capacity: Some(24),
        cooldown_ticks: 42,
        damage: 12,
        projectile_speed_per_tick: 333,
    },
    WeaponTuning {
        id: WeaponId::Grenade,
        player_name: "Grenade",
        action_kind: WeaponActionKind::Thrown,
        starting_unlocked: false,
        unlimited_ammo: false,
        starting_ammo_or_uses: Some(0),
        capacity: Some(6),
        cooldown_ticks: 72,
        damage: 70,
        projectile_speed_per_tick: 150,
    },
    WeaponTuning {
        id: WeaponId::Repeater,
        player_name: "Repeater",
        action_kind: WeaponActionKind::Projectile,
        starting_unlocked: false,
        unlimited_ammo: false,
        starting_ammo_or_uses: Some(0),
        capacity: Some(120),
        cooldown_ticks: 6,
        damage: 14,
        projectile_speed_per_tick: 500,
    },
    WeaponTuning {
        id: WeaponId::Barricade,
        player_name: "Barricade",
        action_kind: WeaponActionKind::Placement,
        starting_unlocked: true,
        unlimited_ammo: false,
        starting_ammo_or_uses: Some(6),
        capacity: Some(6),
        cooldown_ticks: 30,
        damage: 0,
        projectile_speed_per_tick: 0,
    },
    WeaponTuning {
        id: WeaponId::VolatileDrum,
        player_name: "Volatile Drum",
        action_kind: WeaponActionKind::Placement,
        starting_unlocked: true,
        unlimited_ammo: false,
        starting_ammo_or_uses: Some(3),
        capacity: Some(3),
        cooldown_ticks: 45,
        damage: 70,
        projectile_speed_per_tick: 0,
    },
    WeaponTuning {
        id: WeaponId::TripCharge,
        player_name: "Trip Charge",
        action_kind: WeaponActionKind::Triggered,
        starting_unlocked: false,
        unlimited_ammo: false,
        starting_ammo_or_uses: Some(0),
        capacity: Some(4),
        cooldown_ticks: 30,
        damage: 80,
        projectile_speed_per_tick: 0,
    },
    WeaponTuning {
        id: WeaponId::BoltDriver,
        player_name: "Bolt Driver",
        action_kind: WeaponActionKind::Projectile,
        starting_unlocked: false,
        unlimited_ammo: false,
        starting_ammo_or_uses: Some(0),
        capacity: Some(10),
        cooldown_ticks: 60,
        damage: 100,
        projectile_speed_per_tick: 533,
    },
    WeaponTuning {
        id: WeaponId::RemoteCharge,
        player_name: "Remote Charge",
        action_kind: WeaponActionKind::Triggered,
        starting_unlocked: false,
        unlimited_ammo: false,
        starting_ammo_or_uses: Some(0),
        capacity: Some(4),
        cooldown_ticks: 30,
        damage: 90,
        projectile_speed_per_tick: 0,
    },
    WeaponTuning {
        id: WeaponId::BreachLauncher,
        player_name: "Breach Launcher",
        action_kind: WeaponActionKind::Projectile,
        starting_unlocked: false,
        unlimited_ammo: false,
        starting_ammo_or_uses: Some(0),
        capacity: Some(8),
        cooldown_ticks: 54,
        damage: 85,
        projectile_speed_per_tick: 300,
    },
];

pub(crate) fn weapon_tunings() -> &'static [WeaponTuning; 10] {
    &WEAPON_TUNING
}

pub(crate) fn weapon_tuning(id: WeaponId) -> &'static WeaponTuning {
    &WEAPON_TUNING[id.index()]
}

pub fn weapon_definitions() -> Vec<WeaponDefinition> {
    WEAPON_TUNING
        .iter()
        .map(|definition| WeaponDefinition {
            id: definition.id,
            player_name: definition.player_name.to_owned(),
            action_kind: definition.action_kind,
            starting_unlocked: definition.starting_unlocked,
            unlimited_ammo: definition.unlimited_ammo,
            starting_ammo_or_uses: definition.starting_ammo_or_uses,
            capacity: definition.capacity,
            cooldown_ticks: definition.cooldown_ticks,
            damage: definition.damage,
            projectile_speed_per_second: projectile_speed_per_second(
                definition.projectile_speed_per_tick,
            ),
        })
        .collect()
}

fn projectile_speed_per_second(speed_per_tick: i32) -> f32 {
    speed_per_tick as f32 * f32::from(SIMULATION_HZ) / WORLD_UNITS_PER_METER as f32
}
