use std::collections::VecDeque;

use bevy_ecs::prelude::Component;

use super::{
    contracts::{
        ArenaObjectKind, ArenaObjectStatus, ChargeTrigger, EnemyKind, EnemyStatus, InputSourceId,
        PickupKind, PlayerId, PlayerStatus, ProjectileKind, StableId, WeaponId, WeaponSwitchIntent,
    },
    deterministic::{Direction, Position},
    inventory::InventoryItemState,
};

#[derive(Component, Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct StableEntity(pub StableId);

#[derive(Component, Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct Spatial {
    pub position: Position,
    pub radius: i32,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct QueuedInput {
    pub sequence: u64,
    pub movement: Direction,
    pub aim: Direction,
    pub fire: bool,
    pub weapon_switch: WeaponSwitchIntent,
}

#[derive(Component, Clone, Debug, Eq, PartialEq)]
pub(crate) struct Player {
    pub player_id: PlayerId,
    pub input_source_id: InputSourceId,
    pub registration_index: usize,
    pub health: u16,
    pub maximum_health: u16,
    pub status: PlayerStatus,
    pub movement: Direction,
    pub aim: Direction,
    pub fire: bool,
    pub fire_was_down: bool,
    pub selected_weapon_id: WeaponId,
    pub inventory: Vec<InventoryItemState>,
    pub last_received_sequence: Option<u64>,
    pub last_applied_sequence: Option<u64>,
    pub queued_inputs: VecDeque<QueuedInput>,
}

#[derive(Component, Clone, Debug, Default, Eq, PartialEq)]
pub(crate) struct ReviveState {
    pub reviver_player_id: Option<PlayerId>,
    pub progress_ticks: u16,
}

#[derive(Component, Clone, Copy, Debug, Default, Eq, PartialEq)]
pub(crate) struct Knockback {
    pub x_per_tick: i32,
    pub y_per_tick: i32,
    pub ticks_remaining: u16,
}

#[derive(Component, Clone, Debug, Eq, PartialEq)]
pub(crate) struct Enemy {
    pub kind: EnemyKind,
    pub health: u16,
    pub maximum_health: u16,
    pub status: EnemyStatus,
    pub activation_tick: u64,
    pub target_player_id: Option<PlayerId>,
    pub contact_cooldown_ticks_remaining: u16,
}

#[derive(Component, Clone, Debug, Eq, PartialEq)]
pub(crate) struct Projectile {
    pub kind: ProjectileKind,
    pub owner_player_id: Option<PlayerId>,
    pub owner_enemy_id: Option<StableId>,
    pub weapon_id: Option<WeaponId>,
    pub direction: Direction,
    pub speed_per_tick: i32,
    pub damage: u16,
    pub lifetime_ticks_remaining: u16,
    pub fuse_ticks_remaining: Option<u16>,
    pub penetrates_enemies: bool,
    pub hit_enemy_ids: Vec<StableId>,
    pub stopped: bool,
}

#[derive(Component, Clone, Debug, Eq, PartialEq)]
pub(crate) struct ArenaObject {
    pub kind: ArenaObjectKind,
    pub orientation_steps: u8,
    pub half_normal: i32,
    pub half_tangent: i32,
    pub solid: bool,
    pub destructible: bool,
    pub volatile: bool,
    pub health: Option<u16>,
    pub maximum_health: Option<u16>,
    pub player_built: bool,
    pub owner_player_id: Option<PlayerId>,
    pub charge_trigger: Option<ChargeTrigger>,
    pub trigger_radius: Option<i32>,
    pub drop_kind: Option<PickupKind>,
    pub status: ArenaObjectStatus,
}

#[derive(Component, Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct Pickup {
    pub kind: PickupKind,
    pub amount: u16,
}
