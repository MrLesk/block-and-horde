use crate::simulation::*;

use super::support::*;

#[test]
fn momentum_uses_exact_role_credits_window_boundaries_bonus_steps_cap_and_reset() {
    for (kind, credits, score) in [
        (EnemyKind::Zombie, 1, 100),
        (EnemyKind::Runner, 2, 150),
        (EnemyKind::Spitter, 3, 200),
        (EnemyKind::Brute, 4, 300),
    ] {
        let mut authority = started_authority(1_300 + credits as u64);
        authority.disable_waves_for_test();
        let (awarded, _) = authority.record_enemy_defeat_for_test(kind, 10);
        assert_eq!(awarded, credits);
        assert_eq!(authority.snapshot().score, score);
        assert_eq!(authority.snapshot().run_progress.momentum_credits, credits);
    }

    let mut boundary = started_authority(1_305);
    boundary.disable_waves_for_test();
    assert_eq!(
        boundary
            .record_enemy_defeat_for_test(EnemyKind::Zombie, 10)
            .0,
        1
    );
    assert_eq!(
        boundary
            .record_enemy_defeat_for_test(EnemyKind::Zombie, 190)
            .0,
        1
    );
    assert_eq!(boundary.snapshot().run_progress.chain_count, 2);
    assert_eq!(
        boundary
            .record_enemy_defeat_for_test(EnemyKind::Zombie, 371)
            .0,
        1
    );
    assert_eq!(boundary.snapshot().run_progress.chain_count, 1);
    assert_eq!(boundary.snapshot().run_progress.momentum_credits, 3);

    let mut bonuses = started_authority(1_306);
    bonuses.disable_waves_for_test();
    let awards = (1..=30)
        .map(|tick| {
            bonuses
                .record_enemy_defeat_for_test(EnemyKind::Zombie, tick)
                .0
        })
        .collect::<Vec<_>>();
    assert_eq!(&awards[0..5], &[1, 1, 1, 1, 1]);
    assert_eq!(&awards[5..10], &[2, 2, 2, 2, 2]);
    assert_eq!(&awards[10..15], &[3, 3, 3, 3, 3]);
    assert_eq!(&awards[15..20], &[4, 4, 4, 4, 4]);
    assert_eq!(&awards[20..25], &[5, 5, 5, 5, 5]);
    assert_eq!(&awards[25..30], &[5, 5, 5, 5, 5]);
    assert_eq!(bonuses.snapshot().run_progress.momentum_credits, 100);
}

#[test]
fn every_milestone_unlocks_in_order_fills_items_and_applies_all_team_effects() {
    let mut authority = MatchAuthority::new(1_307);
    authority.register_player(registration(1)).unwrap();
    authority.register_player(registration(2)).unwrap();
    authority.start().unwrap();
    authority.disable_waves_for_test();
    authority.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 5.0, y: 0.0 }, 100);
    authority.set_player_for_test(
        &PlayerId::from("player-2"),
        Vector2 { x: -5.0, y: 0.0 },
        100,
    );
    let existing_barricade = authority.spawn_arena_object_for_test(
        ArenaObjectKind::Barricade,
        Vector2 { x: -5.0, y: 0.0 },
        0,
        200,
        1_250,
        Some(100),
        true,
        false,
        true,
        Some(PlayerId::from("player-1")),
        None,
    );
    authority.set_arena_object_health_for_test(existing_barricade, 75);

    let milestones = [
        (12, MilestoneId::Scattergun, Some(WeaponId::Scattergun)),
        (30, MilestoneId::Grenade, Some(WeaponId::Grenade)),
        (55, MilestoneId::Repeater, Some(WeaponId::Repeater)),
        (85, MilestoneId::TripCharge, Some(WeaponId::TripCharge)),
        (125, MilestoneId::BoltDriver, Some(WeaponId::BoltDriver)),
        (175, MilestoneId::RemoteCharge, Some(WeaponId::RemoteCharge)),
        (
            240,
            MilestoneId::BreachLauncher,
            Some(WeaponId::BreachLauncher),
        ),
        (320, MilestoneId::ReinforcedBarricades, None),
        (400, MilestoneId::ExpandedSupplies, None),
        (500, MilestoneId::Overpressure, None),
        (620, MilestoneId::RapidHandling, None),
    ];
    for (index, (credits, milestone_id, weapon_id)) in milestones.into_iter().enumerate() {
        authority.set_run_progress_for_test(credits - 1, 0, None);
        if milestone_id == MilestoneId::RapidHandling {
            authority.set_inventory_for_test(
                &PlayerId::from("player-1"),
                WeaponId::Sidearm,
                true,
                None,
                12,
            );
            authority.set_inventory_for_test(
                &PlayerId::from("player-2"),
                WeaponId::Sidearm,
                true,
                None,
                10,
            );
        }
        let (_, unlocked) =
            authority.record_enemy_defeat_for_test(EnemyKind::Zombie, 1_000 + index as u64 * 200);
        assert_eq!(unlocked.last(), Some(&milestone_id));
        assert!(authority
            .snapshot()
            .run_progress
            .unlocked_milestone_ids
            .contains(&milestone_id));
        if let Some(weapon_id) = weapon_id {
            for player_id in ["player-1", "player-2"] {
                let item = inventory_item_for(&authority, player_id, weapon_id);
                assert!(item.unlocked);
                assert_eq!(item.ammo_or_uses, item.capacity);
            }
        }
    }
    assert_eq!(
        inventory_item(&authority, WeaponId::Sidearm).cooldown_ticks_remaining,
        9
    );
    assert_eq!(
        inventory_item_for(&authority, "player-2", WeaponId::Sidearm).cooldown_ticks_remaining,
        8
    );
    authority.set_inventory_for_test(
        &PlayerId::from("player-1"),
        WeaponId::Sidearm,
        true,
        None,
        0,
    );

    let reinforced = authority
        .snapshot()
        .arena_objects
        .into_iter()
        .find(|object| object.id == existing_barricade)
        .unwrap();
    assert_eq!(reinforced.maximum_health, Some(150));
    assert_eq!(reinforced.health, Some(125));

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
    assert!(authority.snapshot().arena_objects.iter().any(|object| {
        object.kind == ArenaObjectKind::Barricade
            && object.id != existing_barricade
            && object.maximum_health == Some(150)
    }));

    authority.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 5.0, y: 0.0 }, 10);
    authority.spawn_pickup_for_test(PickupKind::Health, Vector2 { x: 5.0, y: 0.0 }, 35);
    authority.advance_ticks(1).unwrap();
    assert_eq!(authority.snapshot().players[0].health, 62);
    authority.set_inventory_for_test(
        &PlayerId::from("player-1"),
        WeaponId::Scattergun,
        true,
        Some(0),
        0,
    );
    authority.spawn_pickup_for_test(PickupKind::Ammunition, Vector2 { x: 5.0, y: 0.0 }, 8);
    authority.advance_ticks(1).unwrap();
    assert_eq!(
        inventory_item(&authority, WeaponId::Scattergun).ammo_or_uses,
        Some(12)
    );
    authority.set_inventory_for_test(
        &PlayerId::from("player-1"),
        WeaponId::Barricade,
        true,
        Some(0),
        0,
    );
    authority.spawn_pickup_for_test(PickupKind::BuildUses, Vector2 { x: 5.0, y: 0.0 }, 2);
    authority.advance_ticks(1).unwrap();
    assert_eq!(
        inventory_item(&authority, WeaponId::Barricade).ammo_or_uses,
        Some(3)
    );

    authority.set_player_for_test(&PlayerId::from("player-2"), Vector2 { x: -5.0, y: 0.0 }, 95);
    authority.spawn_pickup_for_test(PickupKind::Health, Vector2 { x: -5.0, y: 0.0 }, 35);
    authority.advance_ticks(1).unwrap();
    assert_eq!(
        authority
            .snapshot()
            .players
            .iter()
            .find(|player| player.player_id == PlayerId::from("player-2"))
            .unwrap()
            .health,
        100
    );

    let grenade = authority
        .snapshot()
        .weapon_definitions
        .into_iter()
        .find(|definition| definition.id == WeaponId::Grenade)
        .unwrap();
    assert_eq!(grenade.explosion_radius, Some(3.0));
    assert_eq!(grenade.explosion_knockback, Some(1.296));
    assert_eq!(grenade.damage, 70);
    let sidearm = authority
        .snapshot()
        .weapon_definitions
        .into_iter()
        .find(|definition| definition.id == WeaponId::Sidearm)
        .unwrap();
    assert_eq!(sidearm.cooldown_ticks, 9);
    assert_eq!(
        crate::simulation::definitions::effective_cooldown_ticks(1, true),
        1
    );

    authority.drain_events();
    let drum = authority.spawn_arena_object_for_test(
        ArenaObjectKind::ArenaDrum,
        Vector2 { x: 0.0, y: 0.0 },
        0,
        450,
        450,
        Some(40),
        true,
        true,
        false,
        None,
        None,
    );
    authority.spawn_projectile_for_test(
        Vector2 { x: -1.0, y: 0.0 },
        Vector2 { x: 1.0, y: 0.0 },
        500,
        25,
    );
    authority.advance_ticks(2).unwrap();
    let explosion = authority
        .drain_events()
        .into_iter()
        .find_map(|event| match event.kind {
            GameplayEventKind::Explosion(explosion) if explosion.source_id == drum => {
                Some(explosion)
            }
            _ => None,
        })
        .unwrap();
    assert_eq!(explosion.radius, 3.0);
    assert_eq!(explosion.knockback, 1.296);
    assert_eq!(explosion.damage, 70);

    authority
        .queue_input(
            &InputSourceId::from("source-1"),
            player_input_with_switch(
                "player-1",
                2,
                Vector2 { x: 0.0, y: 0.0 },
                Vector2 { x: 1.0, y: 0.0 },
                true,
                WeaponSwitchIntent::Sidearm,
            ),
        )
        .unwrap();
    authority.advance_ticks(1).unwrap();
    assert_eq!(
        inventory_item(&authority, WeaponId::Sidearm).cooldown_ticks_remaining,
        9
    );

    authority.end().unwrap();
    authority.restart().unwrap();
    let restarted = authority.snapshot();
    assert_eq!(restarted.run_progress, RunProgress::default());
    assert!(!inventory_item(&authority, WeaponId::Scattergun).unlocked);
    assert_eq!(
        restarted
            .weapon_definitions
            .iter()
            .find(|definition| definition.id == WeaponId::Sidearm)
            .unwrap()
            .cooldown_ticks,
        12
    );
    assert!(restarted
        .arena_objects
        .iter()
        .all(|object| !object.player_built));
}

#[test]
fn waves_introduce_roles_scale_health_and_use_centralized_budget_and_spawn_caps() {
    for (wave, budget, allowed, required_first) in [
        (1, 4, vec![EnemyKind::Zombie], EnemyKind::Zombie),
        (
            2,
            6,
            vec![EnemyKind::Zombie, EnemyKind::Runner],
            EnemyKind::Runner,
        ),
        (
            3,
            8,
            vec![EnemyKind::Zombie, EnemyKind::Runner, EnemyKind::Brute],
            EnemyKind::Brute,
        ),
        (4, 10, EnemyKind::ALL.to_vec(), EnemyKind::Spitter),
    ] {
        let mut authority = started_authority(1_400 + wave as u64);
        authority.set_player_for_test(
            &PlayerId::from("player-1"),
            Vector2 { x: 10.0, y: 10.0 },
            60_000,
        );
        authority.set_wave_for_test(wave, WaveStatus::Spawning, budget, 1, None);
        let interval = crate::simulation::definitions::wave_spawn_interval(wave);
        authority
            .advance_ticks(1 + interval as u32 * u32::from(budget - 1) + 30)
            .unwrap();
        let snapshot = authority.snapshot();
        assert_eq!(snapshot.enemies.len(), budget as usize);
        assert!(snapshot
            .enemies
            .iter()
            .all(|enemy| allowed.contains(&enemy.kind)));
        assert_eq!(snapshot.enemies[0].kind, required_first);
        if wave == 4 {
            let spitter = snapshot
                .enemies
                .iter()
                .find(|enemy| enemy.kind == EnemyKind::Spitter)
                .unwrap();
            assert_eq!(spitter.maximum_health, 51);
        }
    }

    assert_eq!(crate::simulation::definitions::wave_budget(100), 128);
    assert_eq!(crate::simulation::definitions::wave_spawn_interval(100), 15);

    let mut capped = started_authority(1_405);
    capped.set_player_for_test(
        &PlayerId::from("player-1"),
        Vector2 { x: 10.0, y: 10.0 },
        60_000,
    );
    capped.set_wave_for_test(100, WaveStatus::Spawning, 1, 1, None);
    let mut ids = Vec::new();
    for index in 0..128 {
        ids.push(capped.spawn_zombie_for_test(
            Vector2 {
                x: -10.0 + (index % 16) as f32,
                y: -10.0 + (index / 16) as f32,
            },
            EnemyStatus::Spawning,
        ));
    }
    capped.advance_ticks(1).unwrap();
    assert_eq!(capped.snapshot().enemies.len(), 128);
    assert_eq!(capped.snapshot().wave.remaining_to_spawn, 1);
    capped.remove_enemy_for_test(ids[0]);
    capped.advance_ticks(1).unwrap();
    assert_eq!(capped.snapshot().enemies.len(), 128);
    assert_eq!(capped.snapshot().wave.remaining_to_spawn, 0);
}

#[test]
fn wave_roles_use_only_the_run_seed_wave_and_wave_local_index() {
    assert_eq!(
        crate::simulation::systems::enemy_kind_for_spawn(17, 2, 0),
        EnemyKind::Runner
    );
    assert_eq!(
        crate::simulation::systems::enemy_kind_for_spawn(17, 3, 0),
        EnemyKind::Brute
    );
    assert_eq!(
        crate::simulation::systems::enemy_kind_for_spawn(17, 4, 0),
        EnemyKind::Spitter
    );
    let wave_five_first_roles = (0..64)
        .map(|seed| crate::simulation::systems::enemy_kind_for_spawn(seed, 5, 0))
        .collect::<std::collections::BTreeSet<_>>();
    assert!(wave_five_first_roles.len() > 1);

    let mut short_history = started_authority(1_408);
    short_history.set_player_for_test(
        &PlayerId::from("player-1"),
        Vector2 { x: 10.0, y: 10.0 },
        60_000,
    );
    short_history.set_wave_for_test(5, WaveStatus::Spawning, 8, 1, None);
    short_history.set_spawn_counter_for_test(0);

    let mut long_history = started_authority(1_408);
    long_history.set_player_for_test(
        &PlayerId::from("player-1"),
        Vector2 { x: 10.0, y: 10.0 },
        60_000,
    );
    long_history.set_wave_for_test(5, WaveStatus::Spawning, 8, 1, None);
    long_history.set_spawn_counter_for_test(10_000);

    let interval = crate::simulation::definitions::wave_spawn_interval(5);
    for authority in [&mut short_history, &mut long_history] {
        authority
            .advance_ticks(1 + interval as u32 * 7 + 30)
            .unwrap();
    }
    let roles = |authority: &MatchAuthority| {
        authority
            .snapshot()
            .enemies
            .into_iter()
            .map(|enemy| enemy.kind)
            .collect::<Vec<_>>()
    };
    assert_eq!(roles(&short_history), roles(&long_history));
}

#[test]
fn cleared_waves_wait_exactly_one_hundred_twenty_ticks_then_continue_endlessly() {
    let mut authority = started_authority(1_406);
    authority.set_wave_for_test(100, WaveStatus::Active, 0, u64::MAX, None);
    authority.advance_ticks(1).unwrap();
    assert_eq!(authority.snapshot().wave.status, WaveStatus::Cleared);
    assert_eq!(authority.snapshot().wave.number, 100);

    authority.advance_ticks(119).unwrap();
    assert_eq!(authority.snapshot().wave.number, 100);
    assert_eq!(authority.snapshot().wave.status, WaveStatus::Cleared);
    authority.advance_ticks(1).unwrap();
    let snapshot = authority.snapshot();
    assert_eq!(snapshot.wave.number, 101);
    assert_eq!(snapshot.wave.status, WaveStatus::Spawning);
    assert_eq!(
        snapshot.wave.remaining_to_spawn,
        crate::simulation::definitions::wave_budget(101) - 1
    );
    assert_eq!(snapshot.phase, MatchPhase::Running);
}

#[test]
fn mixed_roles_milestones_and_explosives_replay_identically() {
    let mut first = configured_replay_authority(1_407);
    let mut second = configured_replay_authority(1_407);
    for authority in [&mut first, &mut second] {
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
    }
    let first_output = first.step_ticks(40).unwrap();
    let second_output = second.step_ticks(40).unwrap();
    assert_eq!(first_output, second_output);
    assert_eq!(first.snapshot(), second.snapshot());
}

fn configured_replay_authority(seed: u64) -> MatchAuthority {
    let mut authority = started_authority(seed);
    authority.disable_waves_for_test();
    authority.grant_milestone_for_test(MilestoneId::Scattergun);
    authority.grant_milestone_for_test(MilestoneId::Overpressure);
    authority.drain_events();
    authority.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 0.0, y: 0.0 }, 100);
    authority.spawn_enemy_for_test(
        EnemyKind::Runner,
        Vector2 { x: 3.0, y: -1.0 },
        EnemyStatus::Active,
    );
    authority.spawn_enemy_for_test(
        EnemyKind::Brute,
        Vector2 { x: 4.0, y: 1.0 },
        EnemyStatus::Active,
    );
    authority.spawn_enemy_for_test(
        EnemyKind::Spitter,
        Vector2 { x: 6.0, y: 0.0 },
        EnemyStatus::Active,
    );
    authority
}

fn inventory_item(authority: &MatchAuthority, weapon_id: WeaponId) -> InventoryItemSnapshot {
    inventory_item_for(authority, "player-1", weapon_id)
}

fn inventory_item_for(
    authority: &MatchAuthority,
    player_id: &str,
    weapon_id: WeaponId,
) -> InventoryItemSnapshot {
    authority
        .snapshot()
        .players
        .into_iter()
        .find(|player| player.player_id == PlayerId::from(player_id))
        .unwrap()
        .inventory
        .into_iter()
        .find(|item| item.weapon_id == weapon_id)
        .unwrap()
}
