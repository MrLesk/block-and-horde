use std::collections::VecDeque;

use bevy_ecs::prelude::Component;

use super::{
    contracts::{
        ArenaObjectKind, ArenaObjectStatus, EnemyKind, EnemyStatus, InputSourceId, PickupKind,
        PlayerId, PlayerStatus, StableId, WeaponId, WeaponSwitchIntent,
    },
    deterministic::{Direction, Position},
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
    pub selected_weapon_id: WeaponId,
    pub cooldown_ticks_remaining: u16,
    pub last_received_sequence: Option<u64>,
    pub last_applied_sequence: Option<u64>,
    pub queued_inputs: VecDeque<QueuedInput>,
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
    pub owner_player_id: PlayerId,
    pub weapon_id: WeaponId,
    pub direction: Direction,
    pub speed_per_tick: i32,
    pub damage: u16,
    pub lifetime_ticks_remaining: u16,
}

#[derive(Component, Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct ArenaObject {
    pub kind: ArenaObjectKind,
    pub half_width: i32,
    pub half_height: i32,
    pub health: Option<u16>,
    pub status: ArenaObjectStatus,
}

#[derive(Component, Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct Pickup {
    pub kind: PickupKind,
    pub amount: u16,
}
