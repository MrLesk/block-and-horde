use crate::simulation::*;

use super::support::*;

#[test]
fn crate_destruction_drops_one_host_authored_pickup_that_an_alive_player_collects() {
    let mut authority = started_authority(1_000);
    authority.disable_waves_for_test();
    authority.drain_events();
    authority.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 0.0, y: 0.0 }, 50);
    let crate_id = authority.spawn_arena_object_for_test(
        ArenaObjectKind::Crate,
        Vector2 { x: 2.2, y: 0.0 },
        0,
        600,
        600,
        Some(50),
        true,
        false,
        false,
        None,
        Some(PickupKind::Health),
    );
    authority
        .queue_input(
            &InputSourceId::from("source-1"),
            player_input(
                "player-1",
                1,
                Vector2 { x: 0.0, y: 0.0 },
                Vector2 { x: 1.0, y: 0.0 },
                true,
            ),
        )
        .unwrap();
    authority.advance_ticks(18).unwrap();
    let broken = authority.snapshot();
    assert_eq!(
        broken
            .arena_objects
            .iter()
            .find(|object| object.id == crate_id)
            .unwrap()
            .status,
        ArenaObjectStatus::Destroyed
    );
    assert_eq!(broken.pickups.len(), 1);
    assert_eq!(broken.pickups[0].kind, PickupKind::Health);
    let pickup_id = broken.pickups[0].id;

    authority.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 2.2, y: 0.0 }, 50);
    authority
        .queue_input(
            &InputSourceId::from("source-1"),
            player_input(
                "player-1",
                2,
                Vector2 { x: 0.0, y: 0.0 },
                Vector2 { x: 1.0, y: 0.0 },
                false,
            ),
        )
        .unwrap();
    authority.advance_ticks(1).unwrap();
    assert_eq!(authority.snapshot().players[0].health, 85);
    assert!(authority.snapshot().pickups.is_empty());
    let events = authority.drain_events();
    assert!(events.iter().any(|event| matches!(
        &event.kind,
        GameplayEventKind::StructureDestruction(destruction)
            if destruction.structure_id == crate_id
    )));
    assert!(events.iter().any(|event| matches!(
        &event.kind,
        GameplayEventKind::Pickup(pickup)
            if pickup.pickup_id == pickup_id
                && pickup.weapon_id.is_none()
                && pickup.amount == 35
    )));
}

#[test]
fn canonical_ammunition_crate_is_destroyed_by_production_fire_and_refills_unlocked_ammo() {
    let mut authority = started_authority(1_002);
    authority.disable_waves_for_test();
    authority.grant_milestone_for_test(MilestoneId::Scattergun);
    authority.set_inventory_for_test(
        &PlayerId::from("player-1"),
        WeaponId::Scattergun,
        true,
        Some(10),
        0,
    );
    authority.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 0.0, y: 5.5 }, 100);
    authority.drain_events();
    let ammunition_crate = authority
        .snapshot()
        .arena_objects
        .into_iter()
        .find(|object| {
            object.kind == ArenaObjectKind::Crate && object.position == Vector2 { x: 0.0, y: 7.5 }
        })
        .unwrap();

    authority
        .queue_input(
            &InputSourceId::from("source-1"),
            player_input(
                "player-1",
                1,
                Vector2 { x: 0.0, y: 0.0 },
                Vector2 { x: 0.0, y: 1.0 },
                true,
            ),
        )
        .unwrap();
    authority.advance_ticks(20).unwrap();
    let broken = authority.snapshot();
    assert_eq!(
        broken
            .arena_objects
            .iter()
            .find(|object| object.id == ammunition_crate.id)
            .unwrap()
            .status,
        ArenaObjectStatus::Destroyed
    );
    assert_eq!(broken.pickups.len(), 1);
    assert_eq!(broken.pickups[0].kind, PickupKind::Ammunition);

    authority.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 0.0, y: 7.5 }, 100);
    authority.advance_ticks(1).unwrap();
    assert_eq!(inventory_amount(&authority, WeaponId::Scattergun), Some(18));
    assert!(authority.snapshot().pickups.is_empty());
}

#[test]
fn pickups_only_refill_alive_unlocked_eligible_inventory_and_cap_at_definitions() {
    let mut authority = started_authority(1_001);
    authority.disable_waves_for_test();
    authority.drain_events();
    authority.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 5.0, y: 0.0 }, 100);
    authority.set_inventory_for_test(
        &PlayerId::from("player-1"),
        WeaponId::Barricade,
        true,
        Some(4),
        0,
    );
    let build_pickup =
        authority.spawn_pickup_for_test(PickupKind::BuildUses, Vector2 { x: 5.0, y: 0.0 }, 8);
    authority.advance_ticks(1).unwrap();
    assert_eq!(inventory_amount(&authority, WeaponId::Barricade), Some(6));
    assert!(authority
        .snapshot()
        .pickups
        .iter()
        .all(|pickup| pickup.id != build_pickup));

    let ammunition =
        authority.spawn_pickup_for_test(PickupKind::Ammunition, Vector2 { x: 5.0, y: 0.0 }, 8);
    authority.advance_ticks(1).unwrap();
    let locked = inventory_item(&authority, WeaponId::Scattergun);
    assert!(!locked.unlocked);
    assert_eq!(locked.ammo_or_uses, Some(0));
    assert!(authority
        .snapshot()
        .pickups
        .iter()
        .any(|pickup| pickup.id == ammunition));

    authority.set_inventory_for_test(
        &PlayerId::from("player-1"),
        WeaponId::Scattergun,
        true,
        Some(20),
        0,
    );
    authority.advance_ticks(1).unwrap();
    assert_eq!(inventory_amount(&authority, WeaponId::Scattergun), Some(24));
    assert!(authority
        .snapshot()
        .pickups
        .iter()
        .all(|pickup| pickup.id != ammunition));
    assert!(authority.drain_events().iter().any(|event| matches!(
        &event.kind,
        GameplayEventKind::Pickup(pickup)
            if pickup.pickup_id == ammunition
                && pickup.weapon_id == Some(WeaponId::Scattergun)
                && pickup.amount == 4
    )));

    let health =
        authority.spawn_pickup_for_test(PickupKind::Health, Vector2 { x: 5.0, y: 0.0 }, 35);
    authority.advance_ticks(1).unwrap();
    assert!(authority
        .snapshot()
        .pickups
        .iter()
        .any(|pickup| pickup.id == health));
    assert_eq!(authority.snapshot().players[0].health, 100);
}

fn inventory_amount(authority: &MatchAuthority, weapon_id: WeaponId) -> Option<u16> {
    inventory_item(authority, weapon_id).ammo_or_uses
}

fn inventory_item(authority: &MatchAuthority, weapon_id: WeaponId) -> InventoryItemSnapshot {
    authority.snapshot().players[0]
        .inventory
        .iter()
        .find(|item| item.weapon_id == weapon_id)
        .unwrap()
        .clone()
}
