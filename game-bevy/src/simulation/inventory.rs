use super::{
    contracts::{InventoryItemSnapshot, PickupKind, WeaponId, WeaponSwitchIntent},
    definitions::{effective_cooldown_ticks, weapon_tuning, weapon_tunings},
};

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct InventoryItemState {
    pub weapon_id: WeaponId,
    pub unlocked: bool,
    pub ammo_or_uses: Option<u16>,
    pub capacity: Option<u16>,
    pub cooldown_ticks_remaining: u16,
}

pub(crate) fn starting_inventory() -> Vec<InventoryItemState> {
    weapon_tunings()
        .iter()
        .map(|definition| InventoryItemState {
            weapon_id: definition.id,
            unlocked: definition.starting_unlocked,
            ammo_or_uses: definition.starting_ammo_or_uses,
            capacity: definition.capacity,
            cooldown_ticks_remaining: 0,
        })
        .collect()
}

pub(crate) fn snapshots(items: &[InventoryItemState]) -> Vec<InventoryItemSnapshot> {
    items
        .iter()
        .map(|item| InventoryItemSnapshot {
            weapon_id: item.weapon_id,
            unlocked: item.unlocked,
            ammo_or_uses: item.ammo_or_uses,
            capacity: item.capacity,
            cooldown_ticks_remaining: item.cooldown_ticks_remaining,
        })
        .collect()
}

pub(crate) fn tick_cooldowns(items: &mut [InventoryItemState]) {
    for item in items {
        item.cooldown_ticks_remaining = item.cooldown_ticks_remaining.saturating_sub(1);
    }
}

pub(crate) fn apply_switch(
    selected: WeaponId,
    intent: WeaponSwitchIntent,
    items: &[InventoryItemState],
) -> WeaponId {
    match intent {
        WeaponSwitchIntent::None => selected,
        WeaponSwitchIntent::Next => cycle(selected, items, 1),
        WeaponSwitchIntent::Previous => cycle(selected, items, -1),
        direct => direct_weapon(direct)
            .filter(|weapon_id| item(items, *weapon_id).unlocked)
            .unwrap_or(selected),
    }
}

pub(crate) fn can_use(items: &[InventoryItemState], weapon_id: WeaponId) -> bool {
    let item = item(items, weapon_id);
    ready(items, weapon_id) && item.ammo_or_uses.is_none_or(|remaining| remaining > 0)
}

pub(crate) fn ready(items: &[InventoryItemState], weapon_id: WeaponId) -> bool {
    let item = item(items, weapon_id);
    item.unlocked && item.cooldown_ticks_remaining == 0
}

pub(crate) fn spend_and_start_cooldown(
    items: &mut [InventoryItemState],
    weapon_id: WeaponId,
    rapid_handling: bool,
) {
    let item = item_mut(items, weapon_id);
    if let Some(remaining) = &mut item.ammo_or_uses {
        *remaining = remaining.saturating_sub(1);
    }
    start_cooldown(items, weapon_id, rapid_handling);
}

pub(crate) fn start_cooldown(
    items: &mut [InventoryItemState],
    weapon_id: WeaponId,
    rapid_handling: bool,
) {
    item_mut(items, weapon_id).cooldown_ticks_remaining =
        effective_cooldown_ticks(weapon_tuning(weapon_id).cooldown_ticks, rapid_handling);
}

pub(crate) fn unlock_full(items: &mut [InventoryItemState], weapon_id: WeaponId) {
    let item = item_mut(items, weapon_id);
    item.unlocked = true;
    item.ammo_or_uses = item.capacity;
}

pub(crate) fn refill(
    items: &mut [InventoryItemState],
    kind: PickupKind,
    amount: u16,
) -> Option<(WeaponId, u16)> {
    let expected_build_item = match kind {
        PickupKind::Ammunition => false,
        PickupKind::BuildUses => true,
        PickupKind::Health => return None,
    };

    for item in items {
        if !item.unlocked || is_build_item(item.weapon_id) != expected_build_item {
            continue;
        }
        let (Some(current), Some(capacity)) = (item.ammo_or_uses, item.capacity) else {
            continue;
        };
        if current >= capacity {
            continue;
        }
        let restored = amount.min(capacity - current);
        item.ammo_or_uses = Some(current + restored);
        return Some((item.weapon_id, restored));
    }
    None
}

pub(crate) fn item(items: &[InventoryItemState], weapon_id: WeaponId) -> &InventoryItemState {
    &items[weapon_id.index()]
}

pub(crate) fn item_mut(
    items: &mut [InventoryItemState],
    weapon_id: WeaponId,
) -> &mut InventoryItemState {
    &mut items[weapon_id.index()]
}

fn cycle(selected: WeaponId, items: &[InventoryItemState], direction: isize) -> WeaponId {
    let count = WeaponId::ALL.len() as isize;
    for offset in 1..=count {
        let index = (selected.index() as isize + direction * offset).rem_euclid(count) as usize;
        if items[index].unlocked {
            return items[index].weapon_id;
        }
    }
    selected
}

fn direct_weapon(intent: WeaponSwitchIntent) -> Option<WeaponId> {
    match intent {
        WeaponSwitchIntent::None | WeaponSwitchIntent::Next | WeaponSwitchIntent::Previous => None,
        WeaponSwitchIntent::Sidearm => Some(WeaponId::Sidearm),
        WeaponSwitchIntent::Scattergun => Some(WeaponId::Scattergun),
        WeaponSwitchIntent::Grenade => Some(WeaponId::Grenade),
        WeaponSwitchIntent::Repeater => Some(WeaponId::Repeater),
        WeaponSwitchIntent::Barricade => Some(WeaponId::Barricade),
        WeaponSwitchIntent::VolatileDrum => Some(WeaponId::VolatileDrum),
        WeaponSwitchIntent::TripCharge => Some(WeaponId::TripCharge),
        WeaponSwitchIntent::BoltDriver => Some(WeaponId::BoltDriver),
        WeaponSwitchIntent::RemoteCharge => Some(WeaponId::RemoteCharge),
        WeaponSwitchIntent::BreachLauncher => Some(WeaponId::BreachLauncher),
    }
}

fn is_build_item(weapon_id: WeaponId) -> bool {
    matches!(
        weapon_id,
        WeaponId::Barricade
            | WeaponId::VolatileDrum
            | WeaponId::TripCharge
            | WeaponId::RemoteCharge
    )
}
