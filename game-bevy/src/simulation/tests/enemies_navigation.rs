use crate::simulation::*;

use super::support::*;

#[test]
fn enemy_roles_use_centralized_health_speed_and_ranged_behavior() {
    for (kind, expected_health, expected_x) in [
        (EnemyKind::Zombie, 50, 0.042),
        (EnemyKind::Runner, 30, 0.075),
        (EnemyKind::Brute, 150, 0.028),
    ] {
        let mut authority = started_authority(1_200 + kind as u64);
        authority.disable_waves_for_test();
        authority.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 5.0, y: 0.0 }, 100);
        let enemy =
            authority.spawn_enemy_for_test(kind, Vector2 { x: 0.0, y: 0.0 }, EnemyStatus::Active);
        authority.advance_ticks(1).unwrap();
        let enemy = authority
            .snapshot()
            .enemies
            .into_iter()
            .find(|candidate| candidate.id == enemy)
            .unwrap();
        assert_eq!(enemy.maximum_health, expected_health);
        assert_eq!(enemy.position.x, expected_x);
    }

    let mut band = started_authority(1_204);
    band.disable_waves_for_test();
    band.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 5.0, y: 0.0 }, 100);
    let spitter = band.spawn_enemy_for_test(
        EnemyKind::Spitter,
        Vector2 { x: 0.0, y: 0.0 },
        EnemyStatus::Active,
    );
    band.advance_ticks(1).unwrap();
    let snapshot = band.snapshot();
    assert_eq!(
        snapshot
            .enemies
            .iter()
            .find(|enemy| enemy.id == spitter)
            .unwrap()
            .position
            .x,
        0.0
    );
    let spit = snapshot
        .projectiles
        .iter()
        .find(|projectile| projectile.projectile_kind == ProjectileKind::Spit)
        .unwrap();
    assert_eq!(spit.owner_enemy_id, Some(spitter));
    assert!(spit.owner_player_id.is_none());
    assert!(spit.weapon_id.is_none());
    band.advance_ticks(20).unwrap();
    assert_eq!(band.snapshot().players[0].health, 85);

    let mut retreat = started_authority(1_205);
    retreat.disable_waves_for_test();
    retreat.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 3.0, y: 0.0 }, 100);
    let spitter = retreat.spawn_enemy_for_test(
        EnemyKind::Spitter,
        Vector2 { x: 0.0, y: 0.0 },
        EnemyStatus::Active,
    );
    retreat.advance_ticks(1).unwrap();
    assert_eq!(
        retreat
            .snapshot()
            .enemies
            .iter()
            .find(|enemy| enemy.id == spitter)
            .unwrap()
            .position
            .x,
        -0.035
    );

    let mut approach = started_authority(1_206);
    approach.disable_waves_for_test();
    approach.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 8.0, y: 0.0 }, 100);
    let spitter = approach.spawn_enemy_for_test(
        EnemyKind::Spitter,
        Vector2 { x: 0.0, y: 0.0 },
        EnemyStatus::Active,
    );
    approach.advance_ticks(1).unwrap();
    assert_eq!(
        approach
            .snapshot()
            .enemies
            .iter()
            .find(|enemy| enemy.id == spitter)
            .unwrap()
            .position
            .x,
        0.035
    );
}

#[test]
fn runner_has_no_structure_bonus_and_brute_structure_damage_is_exactly_double_contact_damage() {
    let runner_health = structure_health_after_first_attack(EnemyKind::Runner, 8);
    let brute_health = structure_health_after_first_attack(EnemyKind::Brute, 10);
    assert_eq!(runner_health, 188);
    assert_eq!(brute_health, 130);
}

#[test]
fn spitter_attacks_a_blocking_structure_and_its_spit_detonates_volatile_objects() {
    let mut authority = started_authority(1_207);
    authority.disable_waves_for_test();
    authority.drain_events();
    authority.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 5.0, y: 0.0 }, 100);
    let drum = authority.spawn_arena_object_for_test(
        ArenaObjectKind::ArenaDrum,
        Vector2 { x: 2.0, y: 0.0 },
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
    authority.spawn_enemy_for_test(
        EnemyKind::Spitter,
        Vector2 { x: 0.0, y: 0.0 },
        EnemyStatus::Active,
    );

    authority.advance_ticks(8).unwrap();
    assert_eq!(
        authority
            .snapshot()
            .arena_objects
            .iter()
            .find(|object| object.id == drum)
            .unwrap()
            .status,
        ArenaObjectStatus::Destroyed
    );
    assert!(authority.drain_events().iter().any(|event| matches!(
        &event.kind,
        GameplayEventKind::Explosion(explosion)
            if explosion.source_id == drum && explosion.owner_player_id.is_none()
    )));
}

#[test]
fn navigation_rebuilds_only_for_blocking_topology_changes() {
    let mut authority = started_authority(1_208);
    authority.disable_waves_for_test();
    authority.advance_ticks(1).unwrap();
    let initial_revision = authority.navigation_revision_for_test();
    assert_eq!(initial_revision, 1);

    authority.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 5.0, y: 5.0 }, 90);
    authority.advance_ticks(3).unwrap();
    assert_eq!(authority.navigation_revision_for_test(), initial_revision);

    authority.spawn_arena_object_for_test(
        ArenaObjectKind::TripCharge,
        Vector2 { x: -5.0, y: -5.0 },
        0,
        250,
        250,
        Some(20),
        false,
        true,
        true,
        Some(PlayerId::from("player-1")),
        None,
    );
    authority.advance_ticks(1).unwrap();
    assert_eq!(authority.navigation_revision_for_test(), initial_revision);

    let wall = authority.spawn_arena_object_for_test(
        ArenaObjectKind::Barricade,
        Vector2 { x: 3.0, y: 0.0 },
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
    authority.advance_ticks(1).unwrap();
    assert_eq!(
        authority.navigation_revision_for_test(),
        initial_revision + 1
    );

    authority.spawn_projectile_for_test(
        Vector2 { x: 2.0, y: 0.0 },
        Vector2 { x: 1.0, y: 0.0 },
        500,
        25,
    );
    authority.advance_ticks(2).unwrap();
    assert_eq!(
        authority
            .snapshot()
            .arena_objects
            .iter()
            .find(|object| object.id == wall)
            .unwrap()
            .health,
        Some(75)
    );
    assert_eq!(
        authority.navigation_revision_for_test(),
        initial_revision + 1
    );

    authority.spawn_projectile_for_test(
        Vector2 { x: 2.0, y: 0.0 },
        Vector2 { x: 1.0, y: 0.0 },
        500,
        100,
    );
    authority.advance_ticks(2).unwrap();
    assert_eq!(
        authority
            .snapshot()
            .arena_objects
            .iter()
            .find(|object| object.id == wall)
            .unwrap()
            .status,
        ArenaObjectStatus::Destroyed
    );
    assert_eq!(
        authority.navigation_revision_for_test(),
        initial_revision + 2
    );
}

#[test]
fn open_routes_are_used_while_a_sealed_layout_selects_and_attacks_the_first_blocker() {
    let mut open = started_authority(1_209);
    open.disable_waves_for_test();
    open.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 5.0, y: 0.0 }, 100);
    let short_wall = open.spawn_arena_object_for_test(
        ArenaObjectKind::Barricade,
        Vector2 { x: 1.0, y: 0.0 },
        0,
        200,
        1_250,
        Some(100),
        true,
        false,
        true,
        None,
        None,
    );
    let runner = open.spawn_enemy_for_test(
        EnemyKind::Runner,
        Vector2 { x: 0.0, y: 0.0 },
        EnemyStatus::Active,
    );
    open.advance_ticks(30).unwrap();
    let snapshot = open.snapshot();
    assert_eq!(
        snapshot
            .arena_objects
            .iter()
            .find(|object| object.id == short_wall)
            .unwrap()
            .health,
        Some(100)
    );
    assert_ne!(
        snapshot
            .enemies
            .iter()
            .find(|enemy| enemy.id == runner)
            .unwrap()
            .position
            .y,
        0.0
    );

    let mut sealed = started_authority(1_210);
    sealed.disable_waves_for_test();
    sealed.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 5.0, y: 0.0 }, 100);
    let blocker = sealed.spawn_arena_object_for_test(
        ArenaObjectKind::Barricade,
        Vector2 { x: 1.0, y: 0.0 },
        0,
        200,
        12_000,
        Some(100),
        true,
        false,
        true,
        None,
        None,
    );
    sealed.spawn_zombie_for_test(Vector2 { x: 0.0, y: 0.0 }, EnemyStatus::Active);
    sealed.advance_ticks(10).unwrap();
    assert_eq!(
        sealed
            .snapshot()
            .arena_objects
            .iter()
            .find(|object| object.id == blocker)
            .unwrap()
            .health,
        Some(80)
    );
}

#[test]
fn role_clearance_grids_route_a_runner_through_a_narrow_gap_while_a_brute_attacks_it() {
    let mut runner_authority = narrow_gap_authority(1_211);
    let runner = runner_authority.spawn_enemy_for_test(
        EnemyKind::Runner,
        Vector2 { x: -5.5, y: 0.5 },
        EnemyStatus::Active,
    );
    runner_authority.advance_ticks(100).unwrap();
    let runner_snapshot = runner_authority.snapshot();
    let runner_position = runner_snapshot
        .enemies
        .iter()
        .find(|enemy| enemy.id == runner)
        .unwrap()
        .position;
    assert!(
        runner_position.x > 0.5,
        "runner position: {runner_position:?}"
    );
    assert!(runner_snapshot
        .arena_objects
        .iter()
        .filter(|object| object.player_built)
        .all(|object| object.health == Some(200)));

    let mut brute_authority = narrow_gap_authority(1_212);
    let initial_revision = brute_authority.navigation_revision_for_test();
    brute_authority.spawn_enemy_for_test(
        EnemyKind::Brute,
        Vector2 { x: -5.5, y: 0.5 },
        EnemyStatus::Active,
    );
    brute_authority.advance_ticks(400).unwrap();
    assert!(brute_authority
        .snapshot()
        .arena_objects
        .iter()
        .filter(|object| object.player_built)
        .any(|object| object.health.is_some_and(|health| health < 200)));
    assert_eq!(
        brute_authority.navigation_revision_for_test(),
        initial_revision
    );
}

#[test]
fn distant_spitter_routes_by_body_clearance_or_attacks_a_sealed_gap_blocker() {
    let mut open = spitter_gap_authority(1_213, false);
    let open_spitter = open.spawn_enemy_for_test(
        EnemyKind::Spitter,
        Vector2 { x: -5.5, y: 0.5 },
        EnemyStatus::Active,
    );
    open.advance_ticks(240).unwrap();
    let open_snapshot = open.snapshot();
    let open_position = open_snapshot
        .enemies
        .iter()
        .find(|enemy| enemy.id == open_spitter)
        .unwrap()
        .position;
    assert!(
        open_position.x > 0.5,
        "open Spitter position: {open_position:?}"
    );
    assert!(open_snapshot
        .arena_objects
        .iter()
        .filter(|object| object.player_built)
        .all(|object| object.health == Some(200)));

    let mut sealed = spitter_gap_authority(1_214, true);
    let first_blocker = sealed
        .snapshot()
        .arena_objects
        .into_iter()
        .filter(|object| object.player_built)
        .min_by_key(|object| object.id)
        .unwrap()
        .id;
    sealed.spawn_enemy_for_test(
        EnemyKind::Spitter,
        Vector2 { x: -5.5, y: 0.5 },
        EnemyStatus::Active,
    );
    sealed.advance_ticks(500).unwrap();
    let sealed_snapshot = sealed.snapshot();
    assert!(sealed_snapshot
        .arena_objects
        .iter()
        .find(|object| object.id == first_blocker)
        .unwrap()
        .health
        .is_some_and(|health| health < 200));
}

#[test]
fn blocked_target_cells_and_blocked_same_cells_fall_back_to_attacking_the_wall() {
    for (seed, kind, wall_x, half_normal, enemy_x, player_x) in [
        (1_215, EnemyKind::Zombie, 1.0, 200, 0.35, 1.65),
        (1_216, EnemyKind::Runner, 0.5, 50, 0.075, 0.925),
    ] {
        let mut authority = started_authority(seed);
        authority.disable_waves_for_test();
        authority.set_player_for_test(
            &PlayerId::from("player-1"),
            Vector2 {
                x: player_x,
                y: 0.5,
            },
            60_000,
        );
        let blocker = authority.spawn_arena_object_for_test(
            ArenaObjectKind::Barricade,
            Vector2 { x: wall_x, y: 0.0 },
            0,
            half_normal,
            12_000,
            Some(200),
            true,
            false,
            true,
            Some(PlayerId::from("player-1")),
            None,
        );
        authority.spawn_enemy_for_test(kind, Vector2 { x: enemy_x, y: 0.5 }, EnemyStatus::Active);

        authority.advance_ticks(3).unwrap();
        let blocker_health = authority
            .snapshot()
            .arena_objects
            .iter()
            .find(|object| object.id == blocker)
            .unwrap()
            .health;
        assert!(
            blocker_health.is_some_and(|health| health < 200),
            "seed {seed} blocker health: {blocker_health:?}"
        );
    }
}

#[test]
fn target_touching_a_wall_routes_around_an_open_end_and_attacks_when_sealed() {
    let mut open = touching_wall_authority(1_218, 2_000);
    let open_blocker = open
        .snapshot()
        .arena_objects
        .iter()
        .find(|object| object.player_built)
        .unwrap()
        .id;
    let open_enemy = open.spawn_zombie_for_test(Vector2 { x: 0.35, y: 0.5 }, EnemyStatus::Active);
    open.advance_ticks(80).unwrap();
    let open_snapshot = open.snapshot();
    assert_eq!(
        open_snapshot
            .arena_objects
            .iter()
            .find(|object| object.id == open_blocker)
            .unwrap()
            .health,
        Some(200)
    );
    assert!(
        (open_snapshot
            .enemies
            .iter()
            .find(|enemy| enemy.id == open_enemy)
            .unwrap()
            .position
            .y
            - 0.5)
            .abs()
            > 1.5
    );

    let mut sealed = touching_wall_authority(1_219, 12_000);
    let sealed_blocker = sealed
        .snapshot()
        .arena_objects
        .iter()
        .find(|object| object.player_built)
        .unwrap()
        .id;
    sealed.spawn_zombie_for_test(Vector2 { x: 0.35, y: 0.5 }, EnemyStatus::Active);
    sealed.advance_ticks(3).unwrap();
    assert!(sealed
        .snapshot()
        .arena_objects
        .iter()
        .find(|object| object.id == sealed_blocker)
        .unwrap()
        .health
        .is_some_and(|health| health < 200));
}

#[test]
fn same_role_enemies_share_one_flow_build_per_tick_and_topology_revision() {
    let mut authority = started_authority(1_217);
    authority.disable_waves_for_test();
    authority.set_player_for_test(
        &PlayerId::from("player-1"),
        Vector2 { x: 5.0, y: 0.0 },
        60_000,
    );
    authority.spawn_arena_object_for_test(
        ArenaObjectKind::Barricade,
        Vector2 { x: 1.0, y: 0.0 },
        0,
        200,
        1_250,
        Some(200),
        true,
        false,
        true,
        Some(PlayerId::from("player-1")),
        None,
    );
    for _ in 0..32 {
        authority.spawn_enemy_for_test(
            EnemyKind::Runner,
            Vector2 { x: 0.0, y: 0.0 },
            EnemyStatus::Active,
        );
    }

    authority.advance_ticks(1).unwrap();
    assert_eq!(authority.navigation_flow_build_count_for_test(), 1);
    let candidate_maximum = authority.navigation_flow_seed_candidate_maximum_for_test();
    let first_seed_checks = authority.navigation_flow_seed_los_check_count_for_test();
    assert!((1..=candidate_maximum).contains(&first_seed_checks));
    let first_revision = authority.navigation_revision_for_test();
    authority.advance_ticks(1).unwrap();
    assert_eq!(authority.navigation_flow_build_count_for_test(), 2);
    let second_seed_checks = authority.navigation_flow_seed_los_check_count_for_test();
    assert!(second_seed_checks - first_seed_checks <= candidate_maximum);
    assert_eq!(authority.navigation_revision_for_test(), first_revision);

    authority.spawn_arena_object_for_test(
        ArenaObjectKind::StaticWall,
        Vector2 { x: -8.0, y: -8.0 },
        0,
        300,
        300,
        None,
        true,
        false,
        false,
        None,
        None,
    );
    authority.advance_ticks(1).unwrap();
    assert_eq!(authority.navigation_revision_for_test(), first_revision + 1);
    assert_eq!(authority.navigation_flow_build_count_for_test(), 3);
    let third_seed_checks = authority.navigation_flow_seed_los_check_count_for_test();
    assert!(third_seed_checks - second_seed_checks <= candidate_maximum);
}

fn touching_wall_authority(seed: u64, half_tangent: i32) -> MatchAuthority {
    let mut authority = started_authority(seed);
    authority.disable_waves_for_test();
    authority.set_player_for_test(
        &PlayerId::from("player-1"),
        Vector2 { x: 1.65, y: 0.5 },
        60_000,
    );
    authority.spawn_arena_object_for_test(
        ArenaObjectKind::Barricade,
        Vector2 { x: 1.0, y: 0.0 },
        0,
        200,
        half_tangent,
        Some(200),
        true,
        false,
        true,
        Some(PlayerId::from("player-1")),
        None,
    );
    authority.advance_ticks(1).unwrap();
    authority
}

fn spitter_gap_authority(seed: u64, sealed: bool) -> MatchAuthority {
    let mut authority = started_authority(seed);
    authority.disable_waves_for_test();
    authority.set_player_for_test(
        &PlayerId::from("player-1"),
        Vector2 { x: 8.5, y: 0.5 },
        60_000,
    );
    let (bottom_y, bottom_half, top_y, top_half) = if sealed {
        (-5.875, 6_125, 6.375, 5_625)
    } else {
        (-2.875, 2_625, 3.375, 2_625)
    };
    for (y, half_tangent) in [(bottom_y, bottom_half), (top_y, top_half)] {
        authority.spawn_arena_object_for_test(
            ArenaObjectKind::Barricade,
            Vector2 { x: 0.0, y },
            0,
            200,
            half_tangent,
            Some(200),
            true,
            false,
            true,
            Some(PlayerId::from("player-1")),
            None,
        );
    }
    authority.advance_ticks(1).unwrap();
    authority
}

fn narrow_gap_authority(seed: u64) -> MatchAuthority {
    let mut authority = started_authority(seed);
    authority.disable_waves_for_test();
    authority.set_player_for_test(
        &PlayerId::from("player-1"),
        Vector2 { x: 5.5, y: 0.5 },
        60_000,
    );
    authority.spawn_arena_object_for_test(
        ArenaObjectKind::Barricade,
        Vector2 { x: 0.0, y: -6.0 },
        0,
        200,
        6_000,
        Some(200),
        true,
        false,
        true,
        Some(PlayerId::from("player-1")),
        None,
    );
    authority.spawn_arena_object_for_test(
        ArenaObjectKind::Barricade,
        Vector2 { x: 0.0, y: 6.5 },
        0,
        200,
        5_500,
        Some(200),
        true,
        false,
        true,
        Some(PlayerId::from("player-1")),
        None,
    );
    authority.advance_ticks(1).unwrap();
    authority
}

fn structure_health_after_first_attack(kind: EnemyKind, ticks: u32) -> u16 {
    let mut authority = started_authority(1_220 + kind as u64);
    authority.disable_waves_for_test();
    authority.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 5.0, y: 0.0 }, 100);
    let wall = authority.spawn_arena_object_for_test(
        ArenaObjectKind::Barricade,
        Vector2 { x: 1.0, y: 0.0 },
        0,
        200,
        12_000,
        Some(200),
        true,
        false,
        true,
        None,
        None,
    );
    authority.spawn_enemy_for_test(kind, Vector2 { x: 0.0, y: 0.0 }, EnemyStatus::Active);
    authority.advance_ticks(ticks).unwrap();
    authority
        .snapshot()
        .arena_objects
        .iter()
        .find(|object| object.id == wall)
        .unwrap()
        .health
        .unwrap()
}
