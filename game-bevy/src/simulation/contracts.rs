use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Deserialize, Eq, Hash, Ord, PartialEq, PartialOrd, Serialize)]
#[serde(transparent)]
pub struct PlayerId(pub String);

impl From<&str> for PlayerId {
    fn from(value: &str) -> Self {
        Self(value.to_owned())
    }
}

#[derive(Clone, Debug, Deserialize, Eq, Hash, Ord, PartialEq, PartialOrd, Serialize)]
#[serde(transparent)]
pub struct InputSourceId(pub String);

impl From<&str> for InputSourceId {
    fn from(value: &str) -> Self {
        Self(value.to_owned())
    }
}

#[derive(Clone, Debug, Deserialize, Eq, Hash, Ord, PartialEq, PartialOrd, Serialize)]
#[serde(transparent)]
pub struct MatchId(pub String);

#[derive(Clone, Copy, Debug, Deserialize, Eq, Hash, Ord, PartialEq, PartialOrd, Serialize)]
#[serde(transparent)]
pub struct StableId(#[serde(with = "super::wire_u64")] pub u64);

#[derive(Clone, Copy, Debug, Deserialize, Eq, Hash, Ord, PartialEq, PartialOrd, Serialize)]
#[serde(transparent)]
pub struct EventId(#[serde(with = "super::wire_u64")] pub u64);

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Vector2 {
    pub x: f32,
    pub y: f32,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PlayerRegistration {
    pub player_id: PlayerId,
    pub input_source_id: InputSourceId,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, Hash, Ord, PartialEq, PartialOrd, Serialize)]
pub enum WeaponId {
    #[serde(rename = "sidearm")]
    Sidearm,
    #[serde(rename = "scattergun")]
    Scattergun,
    #[serde(rename = "grenade")]
    Grenade,
    #[serde(rename = "repeater")]
    Repeater,
    #[serde(rename = "barricade")]
    Barricade,
    #[serde(rename = "volatileDrum")]
    VolatileDrum,
    #[serde(rename = "tripCharge")]
    TripCharge,
    #[serde(rename = "boltDriver")]
    BoltDriver,
    #[serde(rename = "remoteCharge")]
    RemoteCharge,
    #[serde(rename = "breachLauncher")]
    BreachLauncher,
}

impl WeaponId {
    pub const ALL: [Self; 10] = [
        Self::Sidearm,
        Self::Scattergun,
        Self::Grenade,
        Self::Repeater,
        Self::Barricade,
        Self::VolatileDrum,
        Self::TripCharge,
        Self::BoltDriver,
        Self::RemoteCharge,
        Self::BreachLauncher,
    ];

    pub(crate) fn index(self) -> usize {
        match self {
            Self::Sidearm => 0,
            Self::Scattergun => 1,
            Self::Grenade => 2,
            Self::Repeater => 3,
            Self::Barricade => 4,
            Self::VolatileDrum => 5,
            Self::TripCharge => 6,
            Self::BoltDriver => 7,
            Self::RemoteCharge => 8,
            Self::BreachLauncher => 9,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub enum WeaponSwitchIntent {
    #[serde(rename = "none")]
    None,
    #[serde(rename = "next")]
    Next,
    #[serde(rename = "previous")]
    Previous,
    #[serde(rename = "sidearm")]
    Sidearm,
    #[serde(rename = "scattergun")]
    Scattergun,
    #[serde(rename = "grenade")]
    Grenade,
    #[serde(rename = "repeater")]
    Repeater,
    #[serde(rename = "barricade")]
    Barricade,
    #[serde(rename = "volatileDrum")]
    VolatileDrum,
    #[serde(rename = "tripCharge")]
    TripCharge,
    #[serde(rename = "boltDriver")]
    BoltDriver,
    #[serde(rename = "remoteCharge")]
    RemoteCharge,
    #[serde(rename = "breachLauncher")]
    BreachLauncher,
}

impl WeaponSwitchIntent {
    pub const ALL: [Self; 13] = [
        Self::None,
        Self::Next,
        Self::Previous,
        Self::Sidearm,
        Self::Scattergun,
        Self::Grenade,
        Self::Repeater,
        Self::Barricade,
        Self::VolatileDrum,
        Self::TripCharge,
        Self::BoltDriver,
        Self::RemoteCharge,
        Self::BreachLauncher,
    ];
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PlayerInput {
    pub player_id: PlayerId,
    #[serde(with = "super::wire_u64")]
    pub sequence: u64,
    pub movement: Vector2,
    pub aim: Vector2,
    pub fire: bool,
    pub weapon_switch: WeaponSwitchIntent,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, Hash, Ord, PartialEq, PartialOrd, Serialize)]
pub enum EnemyKind {
    #[serde(rename = "zombie")]
    Zombie,
    #[serde(rename = "runner")]
    Runner,
    #[serde(rename = "brute")]
    Brute,
    #[serde(rename = "spitter")]
    Spitter,
}

impl EnemyKind {
    pub const ALL: [Self; 4] = [Self::Zombie, Self::Runner, Self::Brute, Self::Spitter];
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, Hash, Ord, PartialEq, PartialOrd, Serialize)]
pub enum ArenaObjectKind {
    #[serde(rename = "staticWall")]
    StaticWall,
    #[serde(rename = "entrance")]
    Entrance,
    #[serde(rename = "spawnMarker")]
    SpawnMarker,
    #[serde(rename = "crate")]
    Crate,
    #[serde(rename = "arenaDrum")]
    ArenaDrum,
    #[serde(rename = "barricade")]
    Barricade,
    #[serde(rename = "volatileDrum")]
    VolatileDrum,
    #[serde(rename = "tripCharge")]
    TripCharge,
    #[serde(rename = "remoteCharge")]
    RemoteCharge,
}

impl ArenaObjectKind {
    pub const ALL: [Self; 9] = [
        Self::StaticWall,
        Self::Entrance,
        Self::SpawnMarker,
        Self::Crate,
        Self::ArenaDrum,
        Self::Barricade,
        Self::VolatileDrum,
        Self::TripCharge,
        Self::RemoteCharge,
    ];
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, Hash, Ord, PartialEq, PartialOrd, Serialize)]
pub enum PlacementRejectedReason {
    #[serde(rename = "outOfBounds")]
    OutOfBounds,
    #[serde(rename = "overlap")]
    Overlap,
    #[serde(rename = "actorBlocked")]
    ActorBlocked,
    #[serde(rename = "spawnFootprint")]
    SpawnFootprint,
    #[serde(rename = "buildLimit")]
    BuildLimit,
}

impl PlacementRejectedReason {
    pub const ALL: [Self; 5] = [
        Self::OutOfBounds,
        Self::Overlap,
        Self::ActorBlocked,
        Self::SpawnFootprint,
        Self::BuildLimit,
    ];
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub enum MatchPhase {
    #[serde(rename = "lobby")]
    Lobby,
    #[serde(rename = "running")]
    Running,
    #[serde(rename = "paused")]
    Paused,
    #[serde(rename = "results")]
    Results,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub enum PlayerStatus {
    #[serde(rename = "alive")]
    Alive,
    #[serde(rename = "downed")]
    Downed,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub enum EnemyStatus {
    #[serde(rename = "spawning")]
    Spawning,
    #[serde(rename = "active")]
    Active,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub enum WaveStatus {
    #[serde(rename = "spawning")]
    Spawning,
    #[serde(rename = "active")]
    Active,
    #[serde(rename = "cleared")]
    Cleared,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub enum ArenaObjectStatus {
    #[serde(rename = "active")]
    Active,
    #[serde(rename = "destroyed")]
    Destroyed,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub enum PickupKind {
    #[serde(rename = "health")]
    Health,
    #[serde(rename = "ammunition")]
    Ammunition,
    #[serde(rename = "buildUses")]
    BuildUses,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub enum WeaponActionKind {
    #[serde(rename = "projectile")]
    Projectile,
    #[serde(rename = "thrown")]
    Thrown,
    #[serde(rename = "placement")]
    Placement,
    #[serde(rename = "triggered")]
    Triggered,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub enum ProjectileKind {
    #[serde(rename = "sidearmRound")]
    SidearmRound,
    #[serde(rename = "scattergunPellet")]
    ScattergunPellet,
    #[serde(rename = "grenade")]
    Grenade,
    #[serde(rename = "repeaterRound")]
    RepeaterRound,
    #[serde(rename = "bolt")]
    Bolt,
    #[serde(rename = "breachRound")]
    BreachRound,
    #[serde(rename = "spit")]
    Spit,
}

impl ProjectileKind {
    pub const ALL: [Self; 7] = [
        Self::SidearmRound,
        Self::ScattergunPellet,
        Self::Grenade,
        Self::RepeaterRound,
        Self::Bolt,
        Self::BreachRound,
        Self::Spit,
    ];
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub enum ChargeTrigger {
    #[serde(rename = "enemyProximity")]
    EnemyProximity,
    #[serde(rename = "remote")]
    Remote,
}

impl ChargeTrigger {
    pub const ALL: [Self; 2] = [Self::EnemyProximity, Self::Remote];
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub enum MilestoneId {
    #[serde(rename = "scattergun")]
    Scattergun,
    #[serde(rename = "grenade")]
    Grenade,
    #[serde(rename = "repeater")]
    Repeater,
    #[serde(rename = "tripCharge")]
    TripCharge,
    #[serde(rename = "boltDriver")]
    BoltDriver,
    #[serde(rename = "remoteCharge")]
    RemoteCharge,
    #[serde(rename = "breachLauncher")]
    BreachLauncher,
    #[serde(rename = "reinforcedBarricades")]
    ReinforcedBarricades,
    #[serde(rename = "expandedSupplies")]
    ExpandedSupplies,
    #[serde(rename = "overpressure")]
    Overpressure,
    #[serde(rename = "rapidHandling")]
    RapidHandling,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub enum ConnectionOutcome {
    #[serde(rename = "network-not-supported")]
    NetworkNotSupported,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub enum MatchEndReason {
    #[serde(rename = "allPlayersDown")]
    AllPlayersDown,
    #[serde(rename = "noPlayersRemaining")]
    NoPlayersRemaining,
    #[serde(rename = "hostEnded")]
    HostEnded,
}

#[derive(Clone, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RunProgress {
    pub momentum_credits: u32,
    pub chain_count: u32,
    #[serde(with = "super::wire_u64::option")]
    pub last_defeat_tick: Option<u64>,
    pub unlocked_milestone_ids: Vec<MilestoneId>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WeaponDefinition {
    pub id: WeaponId,
    pub player_name: String,
    pub action_kind: WeaponActionKind,
    pub starting_unlocked: bool,
    pub unlimited_ammo: bool,
    pub starting_ammo_or_uses: Option<u16>,
    pub capacity: Option<u16>,
    pub cooldown_ticks: u16,
    pub damage: u16,
    pub projectile_speed_per_second: f32,
    pub projectiles_per_action: u8,
    pub projectile_lifetime_ticks: Option<u16>,
    pub explosion_radius: Option<f32>,
    pub explosion_knockback: Option<f32>,
    pub trigger_radius: Option<f32>,
    pub penetrates_enemies: bool,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AppliedInputSequence {
    pub player_id: PlayerId,
    #[serde(with = "super::wire_u64")]
    pub sequence: u64,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct InventoryItemSnapshot {
    pub weapon_id: WeaponId,
    pub unlocked: bool,
    pub ammo_or_uses: Option<u16>,
    pub capacity: Option<u16>,
    pub cooldown_ticks_remaining: u16,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ReviveSnapshot {
    pub reviver_player_id: Option<PlayerId>,
    pub progress_ticks: u16,
    pub required_ticks: u16,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PlayerSnapshot {
    pub id: StableId,
    pub player_id: PlayerId,
    pub position: Vector2,
    pub aim: Vector2,
    pub health: u16,
    pub maximum_health: u16,
    pub status: PlayerStatus,
    pub selected_weapon_id: WeaponId,
    pub inventory: Vec<InventoryItemSnapshot>,
    pub revive: Option<ReviveSnapshot>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct EnemySnapshot {
    pub id: StableId,
    pub kind: EnemyKind,
    pub position: Vector2,
    pub health: u16,
    pub maximum_health: u16,
    pub status: EnemyStatus,
    #[serde(with = "super::wire_u64")]
    pub activation_tick: u64,
    pub target_player_id: Option<PlayerId>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ProjectileSnapshot {
    pub id: StableId,
    pub projectile_kind: ProjectileKind,
    pub owner_player_id: Option<PlayerId>,
    pub owner_enemy_id: Option<StableId>,
    pub weapon_id: Option<WeaponId>,
    pub position: Vector2,
    pub velocity: Vector2,
    pub damage: u16,
    pub lifetime_ticks_remaining: u16,
    pub fuse_ticks_remaining: Option<u16>,
    pub penetrates_enemies: bool,
    pub stopped: bool,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PickupSnapshot {
    pub id: StableId,
    pub kind: PickupKind,
    pub position: Vector2,
    pub amount: u16,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ArenaObjectSnapshot {
    pub id: StableId,
    pub kind: ArenaObjectKind,
    pub position: Vector2,
    pub orientation_steps: u8,
    pub half_extents: Vector2,
    pub endpoints: Option<[Vector2; 2]>,
    pub solid: bool,
    pub destructible: bool,
    pub health: Option<u16>,
    pub maximum_health: Option<u16>,
    pub player_built: bool,
    pub owner_player_id: Option<PlayerId>,
    pub charge_trigger: Option<ChargeTrigger>,
    pub trigger_radius: Option<f32>,
    pub status: ArenaObjectStatus,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WaveSnapshot {
    pub number: u32,
    pub status: WaveStatus,
    pub remaining_to_spawn: u16,
    pub active_enemies: u16,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MatchResult {
    pub reason: MatchEndReason,
    #[serde(with = "super::wire_u64")]
    pub score: u64,
    pub wave_reached: u32,
    #[serde(with = "super::wire_u64")]
    pub survival_time_ticks: u64,
    pub enemy_defeats: u32,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct GameplaySnapshot {
    pub match_id: MatchId,
    #[serde(with = "super::wire_u64")]
    pub run_seed: u64,
    #[serde(with = "super::wire_u64")]
    pub host_tick: u64,
    #[serde(with = "super::wire_u64")]
    pub snapshot_sequence: u64,
    pub phase: MatchPhase,
    pub last_applied_inputs: Vec<AppliedInputSequence>,
    pub wave: WaveSnapshot,
    #[serde(with = "super::wire_u64")]
    pub score: u64,
    #[serde(with = "super::wire_u64")]
    pub survival_time_ticks: u64,
    pub run_progress: RunProgress,
    pub weapon_definitions: Vec<WeaponDefinition>,
    pub players: Vec<PlayerSnapshot>,
    pub enemies: Vec<EnemySnapshot>,
    pub projectiles: Vec<ProjectileSnapshot>,
    pub pickups: Vec<PickupSnapshot>,
    pub arena_objects: Vec<ArenaObjectSnapshot>,
    pub result: Option<MatchResult>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WeaponFireEvent {
    pub player_id: PlayerId,
    pub weapon_id: WeaponId,
    pub spawned_entity_ids: Vec<StableId>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DamageEvent {
    pub source_id: Option<StableId>,
    pub source_player_id: Option<PlayerId>,
    pub target_id: StableId,
    pub amount: u16,
    pub remaining_health: u16,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ExplosionEvent {
    pub source_id: StableId,
    pub owner_player_id: Option<PlayerId>,
    pub position: Vector2,
    pub radius: f32,
    pub damage: u16,
    pub knockback: f32,
    pub affected_ids: Vec<StableId>,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PickupEvent {
    pub player_id: PlayerId,
    pub pickup_id: StableId,
    pub weapon_id: Option<WeaponId>,
    pub amount: u16,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PlacementRejectedEvent {
    pub player_id: PlayerId,
    pub weapon_id: WeaponId,
    pub reason: PlacementRejectedReason,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct StructureDestructionEvent {
    pub structure_id: StableId,
    pub source_id: Option<StableId>,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct EnemyDefeatEvent {
    pub enemy_id: StableId,
    pub player_id: Option<PlayerId>,
    #[serde(with = "super::wire_u64")]
    pub score_awarded: u64,
    pub momentum_credits_awarded: u32,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MilestoneUnlockEvent {
    pub milestone_id: MilestoneId,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WaveTransitionEvent {
    pub wave: u32,
    pub status: WaveStatus,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PlayerDownEvent {
    pub player_id: PlayerId,
    pub source_id: StableId,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PlayerReviveEvent {
    pub player_id: PlayerId,
    pub reviver_player_id: PlayerId,
    pub restored_health: u16,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MatchEndEvent {
    pub result: MatchResult,
}

#[derive(Clone, Debug, PartialEq)]
pub enum GameplayEventKind {
    WeaponFire(WeaponFireEvent),
    Damage(DamageEvent),
    Explosion(ExplosionEvent),
    Pickup(PickupEvent),
    PlacementRejected(PlacementRejectedEvent),
    StructureDestruction(StructureDestructionEvent),
    EnemyDefeat(EnemyDefeatEvent),
    MilestoneUnlock(MilestoneUnlockEvent),
    WaveTransition(WaveTransitionEvent),
    PlayerDown(PlayerDownEvent),
    PlayerRevive(PlayerReviveEvent),
    MatchEnd(MatchEndEvent),
}

impl Serialize for GameplayEventKind {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        super::event_serde::serialize(self, serializer)
    }
}

impl<'de> Deserialize<'de> for GameplayEventKind {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: serde::Deserializer<'de>,
    {
        super::event_serde::deserialize(deserializer)
    }
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct GameplayEvent {
    pub event_id: EventId,
    #[serde(with = "super::wire_u64")]
    pub host_tick: u64,
    pub kind: GameplayEventKind,
}

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct StepOutput {
    pub publications: Vec<GameplaySnapshot>,
    pub events: Vec<GameplayEvent>,
}
