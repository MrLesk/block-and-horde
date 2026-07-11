use crate::simulation::*;

use super::support::*;

#[test]
fn starting_inventory_is_canonical_and_contains_six_three_and_unlimited() {
    let authority = started_authority(600);
    let player = &authority.snapshot().players[0];
    assert_eq!(
        player
            .inventory
            .iter()
            .map(|item| item.weapon_id)
            .collect::<Vec<_>>(),
        WeaponId::ALL
    );
    let sidearm = inventory_item(player, WeaponId::Sidearm);
    assert!(sidearm.unlocked);
    assert_eq!(sidearm.ammo_or_uses, None);
    assert_eq!(sidearm.capacity, None);
    assert_eq!(sidearm.cooldown_ticks_remaining, 0);
    let barricade = inventory_item(player, WeaponId::Barricade);
    assert!(barricade.unlocked);
    assert_eq!(barricade.ammo_or_uses, Some(6));
    assert_eq!(barricade.capacity, Some(6));
    let drum = inventory_item(player, WeaponId::VolatileDrum);
    assert!(drum.unlocked);
    assert_eq!(drum.ammo_or_uses, Some(3));
    assert_eq!(drum.capacity, Some(3));
    for item in &player.inventory {
        if !matches!(
            item.weapon_id,
            WeaponId::Sidearm | WeaponId::Barricade | WeaponId::VolatileDrum
        ) {
            assert!(!item.unlocked);
            assert_eq!(item.ammo_or_uses, Some(0));
            assert!(item.capacity.is_some());
        }
    }
}

#[test]
fn next_previous_and_direct_selection_only_choose_unlocked_items() {
    let mut authority = started_authority(601);
    let cases = [
        (WeaponSwitchIntent::Next, WeaponId::Barricade),
        (WeaponSwitchIntent::Next, WeaponId::VolatileDrum),
        (WeaponSwitchIntent::Next, WeaponId::Sidearm),
        (WeaponSwitchIntent::Previous, WeaponId::VolatileDrum),
        (WeaponSwitchIntent::Scattergun, WeaponId::VolatileDrum),
        (WeaponSwitchIntent::Barricade, WeaponId::Barricade),
    ];
    for (index, (intent, expected)) in cases.into_iter().enumerate() {
        authority
            .queue_input(
                &InputSourceId::from("source-1"),
                player_input_with_switch(
                    "player-1",
                    index as u64 + 1,
                    Vector2 { x: 0.0, y: 0.0 },
                    Vector2 { x: 1.0, y: 0.0 },
                    false,
                    intent,
                ),
            )
            .unwrap();
        authority.advance_ticks(1).unwrap();
        assert_eq!(authority.snapshot().players[0].selected_weapon_id, expected);
    }
}

#[test]
fn restart_restores_inventory_selection_uses_and_per_item_cooldowns() {
    let mut authority = started_authority(602);
    authority.disable_waves_for_test();
    authority.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 5.0, y: 0.0 }, 100);
    authority
        .queue_input(
            &InputSourceId::from("source-1"),
            player_input_with_switch(
                "player-1",
                1,
                Vector2 { x: 0.0, y: 0.0 },
                Vector2 { x: 1.0, y: 0.0 },
                true,
                WeaponSwitchIntent::Barricade,
            ),
        )
        .unwrap();
    authority.advance_ticks(1).unwrap();
    let placed = authority.snapshot();
    let barricade = inventory_item(&placed.players[0], WeaponId::Barricade);
    assert_eq!(barricade.ammo_or_uses, Some(5));
    assert_eq!(barricade.cooldown_ticks_remaining, 30);
    assert_eq!(
        inventory_item(&placed.players[0], WeaponId::Sidearm).cooldown_ticks_remaining,
        0
    );

    authority.end().unwrap();
    authority.restart().unwrap();
    let restarted = authority.snapshot();
    assert_eq!(restarted.players[0].selected_weapon_id, WeaponId::Sidearm);
    assert_eq!(
        inventory_item(&restarted.players[0], WeaponId::Barricade).ammo_or_uses,
        Some(6)
    );
    assert!(restarted.players[0]
        .inventory
        .iter()
        .all(|item| item.cooldown_ticks_remaining == 0));
}

fn inventory_item(player: &PlayerSnapshot, weapon_id: WeaponId) -> &InventoryItemSnapshot {
    player
        .inventory
        .iter()
        .find(|item| item.weapon_id == weapon_id)
        .unwrap()
}
