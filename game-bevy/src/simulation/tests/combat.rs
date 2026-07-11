use crate::simulation::*;

use super::support::*;

#[test]
fn sidearm_cooldown_projectiles_damage_and_defeat_zombies_without_friendly_fire() {
    let mut authority = MatchAuthority::new(21);
    authority.register_player(registration(1)).unwrap();
    authority.register_player(registration(2)).unwrap();
    authority.start().unwrap();
    authority.drain_events();
    authority.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 0.0, y: 0.0 }, 100);
    authority.set_player_for_test(&PlayerId::from("player-2"), Vector2 { x: 5.0, y: 5.0 }, 100);
    let zombie_id =
        authority.spawn_zombie_for_test(Vector2 { x: 2.2, y: 0.0 }, EnemyStatus::Active);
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
    let events = authority.drain_events();
    let fire_ticks = events
        .iter()
        .filter_map(|event| {
            matches!(event.kind, GameplayEventKind::WeaponFire(_)).then_some(event.host_tick)
        })
        .collect::<Vec<_>>();
    assert_eq!(fire_ticks, [1, 13]);
    assert_eq!(
        events
            .iter()
            .filter(|event| matches!(
                &event.kind,
                GameplayEventKind::Damage(event) if event.target_id == zombie_id
            ))
            .count(),
        2
    );
    assert!(events.iter().any(|event| matches!(
        &event.kind,
        GameplayEventKind::EnemyDefeat(event) if event.enemy_id == zombie_id
    )));
    let snapshot = authority.snapshot();
    assert!(snapshot.enemies.iter().all(|enemy| enemy.id != zombie_id));
    assert_eq!(snapshot.score, 100);
    assert_eq!(
        snapshot
            .players
            .iter()
            .find(|player| player.player_id == PlayerId::from("player-2"))
            .unwrap()
            .health,
        100
    );
}

#[test]
fn direct_player_projectiles_ignore_other_players() {
    let mut authority = MatchAuthority::new(24);
    authority.register_player(registration(1)).unwrap();
    authority.register_player(registration(2)).unwrap();
    authority.start().unwrap();
    authority.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 0.0, y: 0.0 }, 100);
    authority.set_player_for_test(&PlayerId::from("player-2"), Vector2 { x: 1.0, y: 0.0 }, 100);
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
    authority.advance_ticks(6).unwrap();
    let player = authority
        .snapshot()
        .players
        .into_iter()
        .find(|player| player.player_id == PlayerId::from("player-2"))
        .unwrap();
    assert_eq!(player.health, 100);
    assert_eq!(player.status, PlayerStatus::Alive);
}

#[test]
fn zombies_pursue_the_nearest_alive_player_with_a_stable_tie_break() {
    let mut authority = MatchAuthority::new(22);
    authority.register_player(registration(1)).unwrap();
    authority.register_player(registration(2)).unwrap();
    authority.start().unwrap();
    authority.drain_events();
    authority.set_player_for_test(
        &PlayerId::from("player-1"),
        Vector2 { x: -2.0, y: 0.0 },
        100,
    );
    authority.set_player_for_test(&PlayerId::from("player-2"), Vector2 { x: 2.0, y: 0.0 }, 100);
    let zombie_id =
        authority.spawn_zombie_for_test(Vector2 { x: 0.0, y: 0.0 }, EnemyStatus::Active);
    authority.advance_ticks(1).unwrap();
    let zombie = authority
        .snapshot()
        .enemies
        .into_iter()
        .find(|enemy| enemy.id == zombie_id)
        .unwrap();
    assert_eq!(zombie.target_player_id, Some(PlayerId::from("player-1")));
    assert_eq!(zombie.position.x, -42.0 / 1_000.0);
}

#[test]
fn zombie_contact_downs_the_last_player_and_ends_the_match() {
    let mut authority = started_authority(23);
    authority.drain_events();
    authority.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 0.0, y: 0.0 }, 20);
    let zombie_id =
        authority.spawn_zombie_for_test(Vector2 { x: 1.0, y: 0.0 }, EnemyStatus::Active);
    let output = authority.step_ticks(4).unwrap();
    let snapshot = authority.snapshot();
    assert_eq!(snapshot.phase, MatchPhase::Results);
    assert_eq!(snapshot.players[0].status, PlayerStatus::Downed);
    assert_eq!(snapshot.players[0].health, 0);
    assert_eq!(
        snapshot.result.as_ref().unwrap().reason,
        MatchEndReason::AllPlayersDown
    );
    let event_kinds = output
        .events
        .iter()
        .filter_map(|event| match &event.kind {
            GameplayEventKind::Damage(event) if event.source_id == Some(zombie_id) => {
                Some("damage")
            }
            GameplayEventKind::PlayerDown(event) if event.source_id == zombie_id => Some("down"),
            GameplayEventKind::MatchEnd(_) => Some("end"),
            _ => None,
        })
        .collect::<Vec<_>>();
    assert_eq!(event_kinds, ["damage", "down", "end"]);
    assert!(output
        .events
        .iter()
        .filter(|event| matches!(
            event.kind,
            GameplayEventKind::Damage(_)
                | GameplayEventKind::PlayerDown(_)
                | GameplayEventKind::MatchEnd(_)
        ))
        .all(|event| event.host_tick == 3));
}

#[test]
fn wave_one_spawning_is_seeded_readable_and_zombies_only() {
    let mut first = started_authority(500);
    let mut second = started_authority(500);
    first.advance_ticks(166).unwrap();
    second.advance_ticks(166).unwrap();
    let first_output = first.drain_output();
    let second_output = second.drain_output();
    assert_eq!(first_output, second_output);
    assert_eq!(first.snapshot(), second.snapshot());

    let snapshot = first.snapshot();
    assert_eq!(snapshot.wave.number, 1);
    assert_eq!(snapshot.wave.remaining_to_spawn, 0);
    assert_eq!(snapshot.wave.status, WaveStatus::Active);
    assert_eq!(snapshot.enemies.len(), 4);
    assert!(snapshot
        .enemies
        .iter()
        .all(|enemy| enemy.kind == EnemyKind::Zombie && enemy.status == EnemyStatus::Active));

    let mut spawning = started_authority(500);
    let mut entrance_positions = Vec::new();
    for ticks in [1, 45, 45, 45] {
        spawning.advance_ticks(ticks).unwrap();
        entrance_positions.push(
            spawning
                .snapshot()
                .enemies
                .into_iter()
                .max_by_key(|enemy| enemy.id)
                .unwrap()
                .position,
        );
    }
    assert_eq!(
        entrance_positions,
        [
            Vector2 { x: 0.0, y: -11.55 },
            Vector2 { x: 0.0, y: 11.55 },
            Vector2 { x: 11.55, y: 0.0 },
            Vector2 { x: 0.0, y: -11.55 },
        ]
    );

    let mut warning = started_authority(500);
    warning.advance_ticks(1).unwrap();
    let enemy = &warning.snapshot().enemies[0];
    assert_eq!(enemy.status, EnemyStatus::Spawning);
    assert_eq!(enemy.activation_tick, 31);
}

#[test]
fn snapshots_expose_all_centralized_weapon_definitions_in_contract_order() {
    let mut authority = started_authority(1);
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
    authority.advance_ticks(1).unwrap();
    let snapshot = authority.snapshot();
    assert_eq!(snapshot.weapon_definitions.len(), 10);
    assert_eq!(
        snapshot
            .weapon_definitions
            .iter()
            .map(|definition| definition.id)
            .collect::<Vec<_>>(),
        WeaponId::ALL
    );
    let sidearm = &snapshot.weapon_definitions[0];
    assert!(sidearm.starting_unlocked);
    assert!(sidearm.unlimited_ammo);
    assert_eq!(sidearm.cooldown_ticks, 12);
    assert_eq!(sidearm.damage, 25);
    assert_eq!(sidearm.projectile_speed_per_second, 24.0);
    assert_eq!(
        sidearm.projectile_speed_per_second,
        snapshot.projectiles[0].velocity.x
    );
}
