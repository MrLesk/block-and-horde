use crate::simulation::*;

use super::support::*;

#[test]
fn one_sixteen_and_beyond_sixteen_fighters_share_deterministic_authority_without_a_seat_cap() {
    for fighter_count in [1, 16, 17] {
        let mut first = MatchAuthority::new(800 + fighter_count as u64);
        let mut second = MatchAuthority::new(800 + fighter_count as u64);
        for index in 1..=fighter_count {
            assert_eq!(
                first.register_player(registration(index)).unwrap(),
                second.register_player(registration(index)).unwrap()
            );
        }
        first.start().unwrap();
        second.start().unwrap();
        for authority in [&mut first, &mut second] {
            authority.disable_waves_for_test();
            authority.drain_events();
            authority.set_player_state_for_test(
                &PlayerId::from("player-1"),
                Vector2 { x: 5.0, y: 0.0 },
                0,
                PlayerStatus::Downed,
            );
            if fighter_count > 1 {
                authority.set_player_for_test(
                    &PlayerId::from("player-2"),
                    Vector2 { x: 6.0, y: 0.0 },
                    100,
                );
                authority.advance_ticks(180).unwrap();
            } else {
                authority.advance_ticks(1).unwrap();
            }
        }
        assert_eq!(first.snapshot(), second.snapshot());
        assert_eq!(first.snapshot().players.len(), fighter_count);
        if fighter_count == 1 {
            assert_eq!(first.snapshot().phase, MatchPhase::Results);
        } else {
            let revived = &first.snapshot().players[0];
            assert_eq!(revived.status, PlayerStatus::Alive);
            assert_eq!(revived.health, 35);
        }
    }
}

#[test]
fn revive_completes_on_exactly_tick_one_eighty_with_stable_reviver_and_health_event() {
    let mut authority = revive_authority(810, 3);
    authority.set_player_for_test(&PlayerId::from("player-2"), Vector2 { x: 1.0, y: 0.0 }, 100);
    authority.set_player_for_test(
        &PlayerId::from("player-3"),
        Vector2 { x: -1.0, y: 0.0 },
        100,
    );

    authority.advance_ticks(179).unwrap();
    let before = authority.snapshot();
    let downed = player(&before, "player-1");
    assert_eq!(downed.status, PlayerStatus::Downed);
    assert_eq!(downed.revive.as_ref().unwrap().progress_ticks, 179);
    assert_eq!(
        downed.revive.as_ref().unwrap().reviver_player_id,
        Some(PlayerId::from("player-2"))
    );
    assert!(authority
        .drain_events()
        .iter()
        .all(|event| !matches!(event.kind, GameplayEventKind::PlayerRevive(_))));

    let output = authority.step_ticks(1).unwrap();
    let revived = player(&authority.snapshot(), "player-1").clone();
    assert_eq!(revived.status, PlayerStatus::Alive);
    assert_eq!(revived.health, 35);
    assert_eq!(revived.revive, None);
    assert!(output.events.iter().any(|event| matches!(
        &event.kind,
        GameplayEventKind::PlayerRevive(revive)
            if event.host_tick == 180
                && revive.player_id == PlayerId::from("player-1")
                && revive.reviver_player_id == PlayerId::from("player-2")
                && revive.restored_health == 35
    )));
}

#[test]
fn revive_radius_enemy_block_removal_and_downed_reviver_each_reset_progress() {
    let mut radius = revive_authority(811, 2);
    radius.set_player_for_test(
        &PlayerId::from("player-2"),
        Vector2 { x: 1.25, y: 0.0 },
        100,
    );
    radius.advance_ticks(20).unwrap();
    assert_eq!(revive_progress(&radius, "player-1"), 20);
    radius.set_player_for_test(
        &PlayerId::from("player-2"),
        Vector2 { x: 1.251, y: 0.0 },
        100,
    );
    radius.advance_ticks(1).unwrap();
    assert_eq!(revive_progress(&radius, "player-1"), 0);

    radius.set_player_for_test(&PlayerId::from("player-2"), Vector2 { x: 1.0, y: 0.0 }, 100);
    radius.advance_ticks(20).unwrap();
    let enemy = radius.spawn_zombie_for_test(Vector2 { x: 2.25, y: 0.0 }, EnemyStatus::Active);
    radius.advance_ticks(1).unwrap();
    assert_eq!(revive_progress(&radius, "player-1"), 0);
    radius.set_enemy_for_test(enemy, Vector2 { x: 8.0, y: 8.0 }, EnemyStatus::Spawning);
    radius.advance_ticks(180).unwrap();
    assert_eq!(player(&radius.snapshot(), "player-1").health, 35);

    let mut removed = revive_authority(812, 3);
    removed.set_player_for_test(&PlayerId::from("player-2"), Vector2 { x: 1.0, y: 0.0 }, 100);
    removed.set_player_for_test(&PlayerId::from("player-3"), Vector2 { x: 8.0, y: 0.0 }, 100);
    removed.advance_ticks(10).unwrap();
    removed.remove_player(&PlayerId::from("player-2")).unwrap();
    assert_eq!(revive_progress(&removed, "player-1"), 0);

    let mut downed_reviver = revive_authority(813, 3);
    downed_reviver.set_player_for_test(
        &PlayerId::from("player-2"),
        Vector2 { x: 1.0, y: 0.0 },
        100,
    );
    downed_reviver.set_player_for_test(
        &PlayerId::from("player-3"),
        Vector2 { x: 8.0, y: 0.0 },
        100,
    );
    downed_reviver.advance_ticks(10).unwrap();
    downed_reviver.set_player_state_for_test(
        &PlayerId::from("player-2"),
        Vector2 { x: 1.0, y: 0.0 },
        0,
        PlayerStatus::Downed,
    );
    downed_reviver.advance_ticks(1).unwrap();
    assert_eq!(revive_progress(&downed_reviver, "player-1"), 0);
}

#[test]
fn downed_fighters_cannot_move_fire_place_collect_or_block_enemy_pursuit() {
    let mut authority = revive_authority(820, 2);
    authority.set_player_for_test(&PlayerId::from("player-2"), Vector2 { x: 5.0, y: 0.0 }, 100);
    let pickup_id =
        authority.spawn_pickup_for_test(PickupKind::Health, Vector2 { x: 0.0, y: 0.0 }, 35);
    let enemy_id =
        authority.spawn_zombie_for_test(Vector2 { x: -1.0, y: 0.0 }, EnemyStatus::Active);
    authority
        .queue_input(
            &InputSourceId::from("source-1"),
            player_input_with_switch(
                "player-1",
                1,
                Vector2 { x: 1.0, y: 0.0 },
                Vector2 { x: 1.0, y: 0.0 },
                true,
                WeaponSwitchIntent::Barricade,
            ),
        )
        .unwrap();
    authority.advance_ticks(48).unwrap();
    let snapshot = authority.snapshot();
    assert_eq!(
        player(&snapshot, "player-1").position,
        Vector2 { x: 0.0, y: 0.0 }
    );
    assert!(snapshot.projectiles.is_empty());
    assert!(snapshot
        .arena_objects
        .iter()
        .all(|object| !object.player_built));
    assert!(snapshot.pickups.iter().any(|pickup| pickup.id == pickup_id));
    assert!(
        snapshot
            .enemies
            .iter()
            .find(|enemy| enemy.id == enemy_id)
            .unwrap()
            .position
            .x
            > 0.9
    );
}

#[test]
fn removing_the_last_living_reviver_ends_running_and_paused_matches_and_resets_revive() {
    for paused in [false, true] {
        let mut authority = revive_authority(if paused { 822 } else { 821 }, 2);
        authority.set_player_for_test(&PlayerId::from("player-2"), Vector2 { x: 1.0, y: 0.0 }, 100);
        authority.advance_ticks(10).unwrap();
        assert_eq!(revive_progress(&authority, "player-1"), 10);
        if paused {
            authority.pause().unwrap();
        }

        authority
            .remove_player(&PlayerId::from("player-2"))
            .unwrap();
        let snapshot = authority.snapshot();
        assert_eq!(snapshot.phase, MatchPhase::Results);
        assert_eq!(snapshot.players.len(), 1);
        assert_eq!(
            snapshot.result.as_ref().unwrap().reason,
            MatchEndReason::AllPlayersDown
        );
        let revive = player(&snapshot, "player-1").revive.as_ref().unwrap();
        assert_eq!(revive.reviver_player_id, None);
        assert_eq!(revive.progress_ticks, 0);
        assert!(authority.drain_events().iter().any(|event| matches!(
            &event.kind,
            GameplayEventKind::MatchEnd(MatchEndEvent { result })
                if result.reason == MatchEndReason::AllPlayersDown
        )));
    }
}

#[test]
fn all_players_down_fails_once_and_restart_restores_survival_and_inventory_state() {
    let mut authority = revive_authority(830, 2);
    authority.set_inventory_for_test(
        &PlayerId::from("player-2"),
        WeaponId::Barricade,
        true,
        Some(1),
        9,
    );
    authority.set_player_state_for_test(
        &PlayerId::from("player-2"),
        Vector2 { x: 2.0, y: 0.0 },
        0,
        PlayerStatus::Downed,
    );
    let output = authority.step_ticks(1).unwrap();
    assert_eq!(authority.snapshot().phase, MatchPhase::Results);
    assert_eq!(
        authority.snapshot().result.as_ref().unwrap().reason,
        MatchEndReason::AllPlayersDown
    );
    assert_eq!(
        output
            .events
            .iter()
            .filter(|event| matches!(event.kind, GameplayEventKind::MatchEnd(_)))
            .count(),
        1
    );

    authority.restart().unwrap();
    let restarted = authority.snapshot();
    assert_eq!(restarted.phase, MatchPhase::Lobby);
    assert!(restarted
        .players
        .iter()
        .all(|player| player.status == PlayerStatus::Alive && player.health == 100));
    let barricade = player(&restarted, "player-2")
        .inventory
        .iter()
        .find(|item| item.weapon_id == WeaponId::Barricade)
        .unwrap();
    assert_eq!(barricade.ammo_or_uses, Some(6));
    assert_eq!(barricade.cooldown_ticks_remaining, 0);
}

fn revive_authority(seed: u64, fighter_count: usize) -> MatchAuthority {
    let mut authority = MatchAuthority::new(seed);
    for index in 1..=fighter_count {
        authority.register_player(registration(index)).unwrap();
    }
    authority.start().unwrap();
    authority.disable_waves_for_test();
    authority.drain_events();
    authority.set_player_state_for_test(
        &PlayerId::from("player-1"),
        Vector2 { x: 0.0, y: 0.0 },
        0,
        PlayerStatus::Downed,
    );
    authority
}

fn player<'a>(snapshot: &'a GameplaySnapshot, player_id: &str) -> &'a PlayerSnapshot {
    snapshot
        .players
        .iter()
        .find(|player| player.player_id == PlayerId::from(player_id))
        .unwrap()
}

fn revive_progress(authority: &MatchAuthority, player_id: &str) -> u16 {
    player(&authority.snapshot(), player_id)
        .revive
        .as_ref()
        .unwrap()
        .progress_ticks
}
