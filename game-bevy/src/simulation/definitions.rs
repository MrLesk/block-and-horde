use super::contracts::{
    ArenaObjectKind, EnemyKind, MilestoneId, PickupKind, ProjectileKind, WeaponActionKind,
    WeaponDefinition, WeaponId,
};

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

pub const RUNNER_MAX_HEALTH: u16 = 30;
pub const RUNNER_RADIUS: i32 = 375;
pub const RUNNER_SPEED_PER_TICK: i32 = 75;
pub const RUNNER_CONTACT_DAMAGE: u16 = 12;
pub const RUNNER_CONTACT_COOLDOWN_TICKS: u16 = 36;
pub const RUNNER_SCORE: u64 = 150;
pub const RUNNER_STRUCTURE_DAMAGE: u16 = RUNNER_CONTACT_DAMAGE;

pub const BRUTE_MAX_HEALTH: u16 = 150;
pub const BRUTE_RADIUS: i32 = 600;
pub const BRUTE_SPEED_PER_TICK: i32 = 28;
pub const BRUTE_CONTACT_DAMAGE: u16 = 35;
pub const BRUTE_CONTACT_COOLDOWN_TICKS: u16 = 75;
pub const BRUTE_SCORE: u64 = 300;
pub const BRUTE_STRUCTURE_DAMAGE: u16 = BRUTE_CONTACT_DAMAGE * 2;

pub const SPITTER_MAX_HEALTH: u16 = 45;
pub const SPITTER_RADIUS: i32 = 425;
pub const SPITTER_SPEED_PER_TICK: i32 = 35;
pub const SPITTER_CONTACT_DAMAGE: u16 = 10;
pub const SPITTER_ATTACK_COOLDOWN_TICKS: u16 = 90;
pub const SPITTER_SCORE: u64 = 200;
pub const SPITTER_STRUCTURE_DAMAGE: u16 = 15;
pub const SPITTER_PROJECTILE_DAMAGE: u16 = 15;
pub const SPITTER_PROJECTILE_SPEED_PER_TICK: i32 = 240;
pub const SPITTER_PROJECTILE_RADIUS: i32 = 120;
pub const SPITTER_PROJECTILE_LIFETIME_TICKS: u16 = 90;
pub const SPITTER_MINIMUM_RANGE: i32 = 4_000;
pub const SPITTER_MAXIMUM_RANGE: i32 = 7_500;

pub const WAVE_ONE_FIRST_SPAWN_TICK: u64 = 1;
pub const WAVE_ONE_SPAWN_INTERVAL_TICKS: u64 = 45;
pub const ENEMY_SPAWN_WARNING_TICKS: u64 = 30;
pub const WAVE_INTERMISSION_TICKS: u64 = 120;
pub const WAVE_BASE_BUDGET: u16 = 4;
pub const WAVE_BUDGET_INCREASE: u16 = 2;
pub const WAVE_BUDGET_MAXIMUM: u16 = 96;
pub const WAVE_SPAWN_INTERVAL_DECREASE_TICKS: u64 = 2;
pub const WAVE_SPAWN_INTERVAL_MINIMUM_TICKS: u64 = 15;
pub const MAX_ACTIVE_ENEMIES: usize = 128;
pub const ENEMY_HEALTH_INCREASE_PERCENT_PER_WAVE: u32 = 5;
pub const ENEMY_HEALTH_PERCENT_MAXIMUM: u32 = 300;
pub const ENEMY_MIX_ROLL_SIZE: usize = 100;
pub const RUNNER_WEIGHT_BASE: u32 = 18;
pub const RUNNER_WEIGHT_MAXIMUM: u32 = 35;
pub const BRUTE_WEIGHT_BASE: u32 = 8;
pub const BRUTE_WEIGHT_MAXIMUM: u32 = 25;
pub const SPITTER_WEIGHT_BASE: u32 = 4;
pub const SPITTER_WEIGHT_MAXIMUM: u32 = 20;
pub const NAVIGATION_CELL_SIZE: i32 = 1_000;
pub const NAVIGATION_GRID_WIDTH: usize = (ARENA_HALF_EXTENT * 2 / NAVIGATION_CELL_SIZE) as usize;

pub const PROJECTILE_RADIUS: i32 = 100;
pub const PROJECTILE_LIFETIME_TICKS: u16 = 90;
pub const SIDEARM_COOLDOWN_TICKS: u16 = 12;
pub const SIDEARM_DAMAGE: u16 = 25;
pub const SIDEARM_PROJECTILE_SPEED_PER_TICK: i32 = 400;
pub const SIDEARM_MUZZLE_OFFSET: i32 = PLAYER_RADIUS + PROJECTILE_RADIUS;
pub const SCATTERGUN_PELLET_COUNT: u8 = 5;
pub const SCATTERGUN_SPREAD_DENOMINATOR: i32 = 10;
pub const SCATTERGUN_SPREAD_OFFSETS: [i32; 5] = [-3, -1, 0, 1, 3];
pub const GRENADE_FUSE_TICKS: u16 = 45;
pub const BREACH_PROJECTILE_LIFETIME_TICKS: u16 = 30;

pub const BARRICADE_HALF_THICKNESS: i32 = 200;
pub const BARRICADE_HALF_LENGTH: i32 = 1_250;
pub const BARRICADE_PLACEMENT_DISTANCE: i32 = 1_800;
pub const BARRICADE_MAX_HEALTH: u16 = 100;
pub const BARRICADE_SNAP_DISTANCE: i32 = 250;
pub const VOLATILE_DRUM_HALF_EXTENT: i32 = 450;
pub const VOLATILE_DRUM_PLACEMENT_DISTANCE: i32 = 1_400;
pub const VOLATILE_DRUM_MAX_HEALTH: u16 = 40;
pub const CHARGE_HALF_EXTENT: i32 = 250;
pub const CHARGE_PLACEMENT_DISTANCE: i32 = 1_400;
pub const CHARGE_MAX_HEALTH: u16 = 20;
pub const TRIP_CHARGE_TRIGGER_RADIUS: i32 = 1_250;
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
pub const ENEMY_KIND_SEED_DOMAIN: u64 = 0x4248_2d45_4e4d_594b;

pub const MOMENTUM_CHAIN_WINDOW_TICKS: u64 = 180;
pub const MOMENTUM_BONUS_GROUP_SIZE: u32 = 5;
pub const MOMENTUM_BONUS_MAXIMUM: u32 = 4;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct EnemyTuning {
    pub kind: EnemyKind,
    pub maximum_health: u16,
    pub radius: i32,
    pub speed_per_tick: i32,
    pub contact_damage: u16,
    pub attack_cooldown_ticks: u16,
    pub structure_damage: u16,
    pub score: u64,
    pub momentum_credits: u32,
}

pub const ENEMY_TUNING: [EnemyTuning; 4] = [
    EnemyTuning {
        kind: EnemyKind::Zombie,
        maximum_health: ZOMBIE_MAX_HEALTH,
        radius: ZOMBIE_RADIUS,
        speed_per_tick: ZOMBIE_SPEED_PER_TICK,
        contact_damage: ZOMBIE_CONTACT_DAMAGE,
        attack_cooldown_ticks: ZOMBIE_CONTACT_COOLDOWN_TICKS,
        structure_damage: ZOMBIE_STRUCTURE_DAMAGE,
        score: ZOMBIE_SCORE,
        momentum_credits: 1,
    },
    EnemyTuning {
        kind: EnemyKind::Runner,
        maximum_health: RUNNER_MAX_HEALTH,
        radius: RUNNER_RADIUS,
        speed_per_tick: RUNNER_SPEED_PER_TICK,
        contact_damage: RUNNER_CONTACT_DAMAGE,
        attack_cooldown_ticks: RUNNER_CONTACT_COOLDOWN_TICKS,
        structure_damage: RUNNER_STRUCTURE_DAMAGE,
        score: RUNNER_SCORE,
        momentum_credits: 2,
    },
    EnemyTuning {
        kind: EnemyKind::Brute,
        maximum_health: BRUTE_MAX_HEALTH,
        radius: BRUTE_RADIUS,
        speed_per_tick: BRUTE_SPEED_PER_TICK,
        contact_damage: BRUTE_CONTACT_DAMAGE,
        attack_cooldown_ticks: BRUTE_CONTACT_COOLDOWN_TICKS,
        structure_damage: BRUTE_STRUCTURE_DAMAGE,
        score: BRUTE_SCORE,
        momentum_credits: 4,
    },
    EnemyTuning {
        kind: EnemyKind::Spitter,
        maximum_health: SPITTER_MAX_HEALTH,
        radius: SPITTER_RADIUS,
        speed_per_tick: SPITTER_SPEED_PER_TICK,
        contact_damage: SPITTER_CONTACT_DAMAGE,
        attack_cooldown_ticks: SPITTER_ATTACK_COOLDOWN_TICKS,
        structure_damage: SPITTER_STRUCTURE_DAMAGE,
        score: SPITTER_SCORE,
        momentum_credits: 3,
    },
];

pub(crate) fn enemy_tuning(kind: EnemyKind) -> &'static EnemyTuning {
    &ENEMY_TUNING[match kind {
        EnemyKind::Zombie => 0,
        EnemyKind::Runner => 1,
        EnemyKind::Brute => 2,
        EnemyKind::Spitter => 3,
    }]
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct MilestoneDefinition {
    pub credits: u32,
    pub id: MilestoneId,
    pub weapon_id: Option<WeaponId>,
}

pub const MILESTONES: [MilestoneDefinition; 11] = [
    MilestoneDefinition {
        credits: 12,
        id: MilestoneId::Scattergun,
        weapon_id: Some(WeaponId::Scattergun),
    },
    MilestoneDefinition {
        credits: 30,
        id: MilestoneId::Grenade,
        weapon_id: Some(WeaponId::Grenade),
    },
    MilestoneDefinition {
        credits: 55,
        id: MilestoneId::Repeater,
        weapon_id: Some(WeaponId::Repeater),
    },
    MilestoneDefinition {
        credits: 85,
        id: MilestoneId::TripCharge,
        weapon_id: Some(WeaponId::TripCharge),
    },
    MilestoneDefinition {
        credits: 125,
        id: MilestoneId::BoltDriver,
        weapon_id: Some(WeaponId::BoltDriver),
    },
    MilestoneDefinition {
        credits: 175,
        id: MilestoneId::RemoteCharge,
        weapon_id: Some(WeaponId::RemoteCharge),
    },
    MilestoneDefinition {
        credits: 240,
        id: MilestoneId::BreachLauncher,
        weapon_id: Some(WeaponId::BreachLauncher),
    },
    MilestoneDefinition {
        credits: 320,
        id: MilestoneId::ReinforcedBarricades,
        weapon_id: None,
    },
    MilestoneDefinition {
        credits: 400,
        id: MilestoneId::ExpandedSupplies,
        weapon_id: None,
    },
    MilestoneDefinition {
        credits: 500,
        id: MilestoneId::Overpressure,
        weapon_id: None,
    },
    MilestoneDefinition {
        credits: 620,
        id: MilestoneId::RapidHandling,
        weapon_id: None,
    },
];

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

pub const ARENA_OBJECTS: [ArenaDefinition; 10] = [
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
        kind: ArenaObjectKind::Crate,
        x: 0,
        y: 7_500,
        orientation_steps: 0,
        half_normal: 600,
        half_tangent: 600,
        solid: true,
        destructible: true,
        volatile: false,
        maximum_health: Some(CRATE_MAX_HEALTH),
        drop_kind: Some(PickupKind::Ammunition),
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
    pub projectile_kind: Option<ProjectileKind>,
    pub projectiles_per_action: u8,
    pub projectile_lifetime_ticks: Option<u16>,
    pub explosion_radius: Option<i32>,
    pub explosion_knockback_per_tick: Option<i32>,
    pub trigger_radius: Option<i32>,
    pub penetrates_enemies: bool,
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
        projectile_kind: Some(ProjectileKind::SidearmRound),
        projectiles_per_action: 1,
        projectile_lifetime_ticks: Some(PROJECTILE_LIFETIME_TICKS),
        explosion_radius: None,
        explosion_knockback_per_tick: None,
        trigger_radius: None,
        penetrates_enemies: false,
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
        projectile_kind: Some(ProjectileKind::ScattergunPellet),
        projectiles_per_action: SCATTERGUN_PELLET_COUNT,
        projectile_lifetime_ticks: Some(30),
        explosion_radius: None,
        explosion_knockback_per_tick: None,
        trigger_radius: None,
        penetrates_enemies: false,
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
        projectile_kind: Some(ProjectileKind::Grenade),
        projectiles_per_action: 1,
        projectile_lifetime_ticks: Some(GRENADE_FUSE_TICKS),
        explosion_radius: Some(EXPLOSION_RADIUS),
        explosion_knockback_per_tick: Some(EXPLOSION_KNOCKBACK_PER_TICK),
        trigger_radius: None,
        penetrates_enemies: false,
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
        projectile_kind: Some(ProjectileKind::RepeaterRound),
        projectiles_per_action: 1,
        projectile_lifetime_ticks: Some(PROJECTILE_LIFETIME_TICKS),
        explosion_radius: None,
        explosion_knockback_per_tick: None,
        trigger_radius: None,
        penetrates_enemies: false,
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
        projectile_kind: None,
        projectiles_per_action: 0,
        projectile_lifetime_ticks: None,
        explosion_radius: None,
        explosion_knockback_per_tick: None,
        trigger_radius: None,
        penetrates_enemies: false,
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
        projectile_kind: None,
        projectiles_per_action: 0,
        projectile_lifetime_ticks: None,
        explosion_radius: Some(EXPLOSION_RADIUS),
        explosion_knockback_per_tick: Some(EXPLOSION_KNOCKBACK_PER_TICK),
        trigger_radius: None,
        penetrates_enemies: false,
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
        projectile_kind: None,
        projectiles_per_action: 0,
        projectile_lifetime_ticks: None,
        explosion_radius: Some(2_200),
        explosion_knockback_per_tick: Some(200),
        trigger_radius: Some(TRIP_CHARGE_TRIGGER_RADIUS),
        penetrates_enemies: false,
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
        projectile_kind: Some(ProjectileKind::Bolt),
        projectiles_per_action: 1,
        projectile_lifetime_ticks: Some(PROJECTILE_LIFETIME_TICKS),
        explosion_radius: None,
        explosion_knockback_per_tick: None,
        trigger_radius: None,
        penetrates_enemies: true,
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
        projectile_kind: None,
        projectiles_per_action: 0,
        projectile_lifetime_ticks: None,
        explosion_radius: Some(2_600),
        explosion_knockback_per_tick: Some(220),
        trigger_radius: None,
        penetrates_enemies: false,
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
        projectile_kind: Some(ProjectileKind::BreachRound),
        projectiles_per_action: 1,
        projectile_lifetime_ticks: Some(BREACH_PROJECTILE_LIFETIME_TICKS),
        explosion_radius: Some(2_200),
        explosion_knockback_per_tick: Some(220),
        trigger_radius: None,
        penetrates_enemies: false,
    },
];

pub(crate) fn weapon_tunings() -> &'static [WeaponTuning; 10] {
    &WEAPON_TUNING
}

pub(crate) fn weapon_tuning(id: WeaponId) -> &'static WeaponTuning {
    &WEAPON_TUNING[id.index()]
}

pub fn weapon_definitions(rapid_handling: bool, overpressure: bool) -> Vec<WeaponDefinition> {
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
            cooldown_ticks: effective_cooldown_ticks(definition.cooldown_ticks, rapid_handling),
            damage: definition.damage,
            projectile_speed_per_second: projectile_speed_per_second(
                definition.projectile_speed_per_tick,
            ),
            projectiles_per_action: definition.projectiles_per_action,
            projectile_lifetime_ticks: definition.projectile_lifetime_ticks,
            explosion_radius: definition.explosion_radius.map(|radius| {
                let radius = if overpressure {
                    radius.saturating_mul(6) / 5
                } else {
                    radius
                };
                radius as f32 / WORLD_UNITS_PER_METER as f32
            }),
            explosion_knockback: definition.explosion_knockback_per_tick.map(|knockback| {
                let knockback = if overpressure {
                    knockback.saturating_mul(6) / 5
                } else {
                    knockback
                };
                (knockback * i32::from(KNOCKBACK_DURATION_TICKS)) as f32
                    / WORLD_UNITS_PER_METER as f32
            }),
            trigger_radius: definition
                .trigger_radius
                .map(|radius| radius as f32 / WORLD_UNITS_PER_METER as f32),
            penetrates_enemies: definition.penetrates_enemies,
        })
        .collect()
}

pub(crate) fn effective_cooldown_ticks(base: u16, rapid_handling: bool) -> u16 {
    if rapid_handling {
        (base.saturating_mul(4) / 5).max(1)
    } else {
        base
    }
}

pub(crate) fn effective_pickup_amount(base: u16, expanded_supplies: bool) -> u16 {
    if expanded_supplies {
        base.saturating_mul(3) / 2
    } else {
        base
    }
}

pub(crate) fn wave_budget(wave: u32) -> u16 {
    let increase = wave
        .saturating_sub(1)
        .saturating_mul(u32::from(WAVE_BUDGET_INCREASE));
    u32::from(WAVE_BASE_BUDGET)
        .saturating_add(increase)
        .min(u32::from(WAVE_BUDGET_MAXIMUM)) as u16
}

pub(crate) fn wave_spawn_interval(wave: u32) -> u64 {
    WAVE_ONE_SPAWN_INTERVAL_TICKS
        .saturating_sub(
            u64::from(wave.saturating_sub(1)).saturating_mul(WAVE_SPAWN_INTERVAL_DECREASE_TICKS),
        )
        .max(WAVE_SPAWN_INTERVAL_MINIMUM_TICKS)
}

pub(crate) fn scaled_enemy_health(kind: EnemyKind, wave: u32) -> u16 {
    let percent = 100_u32
        .saturating_add(
            wave.saturating_sub(1)
                .saturating_mul(ENEMY_HEALTH_INCREASE_PERCENT_PER_WAVE),
        )
        .min(ENEMY_HEALTH_PERCENT_MAXIMUM);
    u32::from(enemy_tuning(kind).maximum_health)
        .saturating_mul(percent)
        .saturating_div(100)
        .min(u32::from(u16::MAX)) as u16
}

fn projectile_speed_per_second(speed_per_tick: i32) -> f32 {
    speed_per_tick as f32 * f32::from(SIMULATION_HZ) / WORLD_UNITS_PER_METER as f32
}
