use crate::{
    network::{decode_gameplay_snapshot, encode_gameplay_snapshot},
    simulation::{limits::*, *},
};

use super::support::*;

#[test]
fn entity_registry_counts_follow_spawn_despawn_and_restart_exactly() {
    let mut authority = started_authority(900);
    authority.disable_waves_for_test();
    assert_eq!(authority.active_enemy_count_for_test(), 0);
    assert_eq!(authority.active_projectile_count_for_test(), 0);
    assert_eq!(authority.active_pickup_count_for_test(), 0);

    let enemy = authority.spawn_zombie_for_test(Vector2 { x: 5.0, y: 5.0 }, EnemyStatus::Active);
    authority.spawn_projectile_for_test(
        Vector2 { x: 0.0, y: 0.0 },
        Vector2 { x: 1.0, y: 0.0 },
        400,
        25,
    );
    let pickup =
        authority.spawn_pickup_for_test(PickupKind::Health, Vector2 { x: 8.0, y: 8.0 }, 35);
    assert_eq!(authority.active_enemy_count_for_test(), 1);
    assert_eq!(authority.active_projectile_count_for_test(), 1);
    assert_eq!(authority.active_pickup_count_for_test(), 1);
    let snapshot = authority.snapshot();
    assert_eq!(
        snapshot.enemies.len(),
        authority.active_enemy_count_for_test()
    );
    assert_eq!(
        snapshot.projectiles.len(),
        authority.active_projectile_count_for_test()
    );
    assert_eq!(
        snapshot.pickups.len(),
        authority.active_pickup_count_for_test()
    );

    authority.remove_enemy_for_test(enemy);
    authority.remove_first_projectile_for_test();
    authority.remove_pickup_for_test(pickup);
    assert_eq!(authority.active_enemy_count_for_test(), 0);
    assert_eq!(authority.active_projectile_count_for_test(), 0);
    assert_eq!(authority.active_pickup_count_for_test(), 0);

    authority.spawn_zombie_for_test(Vector2 { x: 5.0, y: 5.0 }, EnemyStatus::Active);
    authority.spawn_projectile_for_test(
        Vector2 { x: 0.0, y: 0.0 },
        Vector2 { x: 1.0, y: 0.0 },
        400,
        25,
    );
    authority.spawn_pickup_for_test(PickupKind::Health, Vector2 { x: 8.0, y: 8.0 }, 35);
    authority.end().unwrap();
    authority.restart().unwrap();
    assert_eq!(authority.active_enemy_count_for_test(), 0);
    assert_eq!(authority.active_projectile_count_for_test(), 0);
    assert_eq!(authority.active_pickup_count_for_test(), 0);
    assert!(authority.snapshot().enemies.is_empty());
    assert!(authority.snapshot().projectiles.is_empty());
    assert!(authority.snapshot().pickups.is_empty());
}

#[test]
fn player_projectile_capacity_reserves_the_entire_action_atomically() {
    let mut authority = started_authority(901);
    authority.disable_waves_for_test();
    authority.grant_milestone_for_test(MilestoneId::Scattergun);
    authority.set_inventory_for_test(
        &PlayerId::from("player-1"),
        WeaponId::Scattergun,
        true,
        Some(24),
        0,
    );
    authority.drain_events();
    while authority.active_projectile_count_for_test() < MAX_ACTIVE_PROJECTILES - 4 {
        authority.spawn_projectile_for_test(
            Vector2 { x: -10.0, y: -10.0 },
            Vector2 { x: 0.0, y: 0.0 },
            0,
            0,
        );
    }
    authority
        .queue_input(
            &InputSourceId::from("source-1"),
            player_input_with_switch(
                "player-1",
                1,
                Vector2 { x: 0.0, y: 0.0 },
                Vector2 { x: 1.0, y: 0.0 },
                true,
                WeaponSwitchIntent::Scattergun,
            ),
        )
        .unwrap();
    authority.advance_ticks(1).unwrap();

    assert_eq!(
        authority.active_projectile_count_for_test(),
        MAX_ACTIVE_PROJECTILES - 4
    );
    let snapshot = authority.snapshot();
    let item = snapshot.players[0]
        .inventory
        .iter()
        .find(|item| item.weapon_id == WeaponId::Scattergun)
        .unwrap();
    assert_eq!(item.ammo_or_uses, Some(24));
    assert_eq!(item.cooldown_ticks_remaining, 0);
    assert!(authority.drain_events().iter().all(|event| !matches!(
        &event.kind,
        GameplayEventKind::WeaponFire(value) if value.weapon_id == WeaponId::Scattergun
    )));

    authority.remove_first_projectile_for_test();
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
    authority
        .queue_input(
            &InputSourceId::from("source-1"),
            player_input(
                "player-1",
                3,
                Vector2 { x: 0.0, y: 0.0 },
                Vector2 { x: 1.0, y: 0.0 },
                true,
            ),
        )
        .unwrap();
    authority.advance_ticks(1).unwrap();
    assert_eq!(
        authority.active_projectile_count_for_test(),
        MAX_ACTIVE_PROJECTILES
    );
    let snapshot = authority.snapshot();
    let item = snapshot.players[0]
        .inventory
        .iter()
        .find(|item| item.weapon_id == WeaponId::Scattergun)
        .unwrap();
    assert_eq!(item.ammo_or_uses, Some(23));
    assert!(item.cooldown_ticks_remaining > 0);
}

#[test]
fn spitter_capacity_does_not_spawn_or_start_cooldown() {
    let mut authority = started_authority(902);
    authority.disable_waves_for_test();
    authority.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 0.0, y: 0.0 }, 100);
    let spitter = authority.spawn_enemy_for_test(
        EnemyKind::Spitter,
        Vector2 { x: 6.0, y: 0.0 },
        EnemyStatus::Active,
    );
    while authority.active_projectile_count_for_test() < MAX_ACTIVE_PROJECTILES {
        authority.spawn_projectile_for_test(
            Vector2 { x: -10.0, y: -10.0 },
            Vector2 { x: 0.0, y: 0.0 },
            0,
            0,
        );
    }
    authority.advance_ticks(1).unwrap();
    assert_eq!(
        authority.active_projectile_count_for_test(),
        MAX_ACTIVE_PROJECTILES
    );
    assert_eq!(authority.enemy_cooldown_for_test(spitter), 0);
}

#[test]
fn pickup_capacity_suppresses_new_drops_without_culling_existing_pickups() {
    let mut authority = started_authority(903);
    authority.disable_waves_for_test();
    let mut pickup_ids = Vec::new();
    for index in 0..MAX_ACTIVE_PICKUPS {
        pickup_ids.push(authority.spawn_pickup_for_test(
            PickupKind::Health,
            Vector2 {
                x: 8.0 + (index % 8) as f32 * 0.01,
                y: 8.0 + (index / 8) as f32 * 0.01,
            },
            1,
        ));
    }
    let crate_id = authority.spawn_arena_object_for_test(
        ArenaObjectKind::Crate,
        Vector2 { x: 5.0, y: 5.0 },
        0,
        400,
        400,
        Some(1),
        true,
        false,
        false,
        None,
        Some(PickupKind::Health),
    );
    authority.destroy_arena_object_for_test(crate_id);
    assert_eq!(authority.active_pickup_count_for_test(), MAX_ACTIVE_PICKUPS);
    assert!(pickup_ids.iter().all(|id| authority
        .snapshot()
        .pickups
        .iter()
        .any(|pickup| pickup.id == *id)));

    authority.remove_pickup_for_test(pickup_ids[0]);
    let second_crate = authority.spawn_arena_object_for_test(
        ArenaObjectKind::Crate,
        Vector2 { x: 6.0, y: 5.0 },
        0,
        400,
        400,
        Some(1),
        true,
        false,
        false,
        None,
        Some(PickupKind::Health),
    );
    authority.destroy_arena_object_for_test(second_crate);
    assert_eq!(authority.active_pickup_count_for_test(), MAX_ACTIVE_PICKUPS);
}

#[test]
fn supported_one_hundred_peer_entity_fixture_fits_the_binary_state_budget() {
    let mut authority = MatchAuthority::new(904);
    for index in 1..=100 {
        authority.register_player(registration(index)).unwrap();
    }
    authority.start().unwrap();
    authority.disable_waves_for_test();
    authority.set_wave_for_test(100, WaveStatus::Active, 0, u64::MAX, None);
    for index in 0..96 {
        authority.spawn_enemy_for_test(
            EnemyKind::Zombie,
            Vector2 {
                x: -10.0 + (index % 16) as f32,
                y: -8.0 + (index / 16) as f32,
            },
            EnemyStatus::Active,
        );
    }
    for _ in 0..MAX_ACTIVE_PROJECTILES {
        authority.spawn_projectile_for_test(
            Vector2 { x: 0.0, y: 0.0 },
            Vector2 { x: 1.0, y: 0.0 },
            400,
            25,
        );
    }
    for _ in 0..MAX_ACTIVE_PICKUPS {
        authority.spawn_pickup_for_test(PickupKind::Health, Vector2 { x: 8.0, y: 8.0 }, 35);
    }
    authority.fill_player_built_budget_for_test();

    let snapshot = authority.snapshot();
    assert_eq!(snapshot.players.len(), 100);
    assert_eq!(snapshot.enemies.len(), 96);
    assert_eq!(snapshot.wave.number, 100);
    assert_eq!(snapshot.wave.active_enemies, 96);
    assert!(snapshot
        .enemies
        .iter()
        .all(|enemy| enemy.maximum_health == 150 && enemy.health == 150));
    assert_eq!(snapshot.projectiles.len(), MAX_ACTIVE_PROJECTILES);
    assert_eq!(snapshot.pickups.len(), MAX_ACTIVE_PICKUPS);
    assert_eq!(authority.active_player_built_count_for_test(), 256);
    let encoded = encode_gameplay_snapshot(&snapshot).unwrap();
    eprintln!(
        "supported 100-peer snapshot encoded bytes: {}",
        encoded.len()
    );
    assert!(encoded.len() <= MAX_BINARY_STATE_BYTES);
    assert_eq!(decode_gameplay_snapshot(&encoded).unwrap(), snapshot);
}
