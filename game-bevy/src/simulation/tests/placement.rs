use crate::simulation::*;

use super::support::*;

#[test]
fn barricade_aim_is_face_normal_in_all_eight_steps_and_long_edge_is_across_aim() {
    let aims = [
        Vector2 { x: 1.0, y: 0.0 },
        Vector2 { x: 1.0, y: 1.0 },
        Vector2 { x: 0.0, y: 1.0 },
        Vector2 { x: -1.0, y: 1.0 },
        Vector2 { x: -1.0, y: 0.0 },
        Vector2 { x: -1.0, y: -1.0 },
        Vector2 { x: 0.0, y: -1.0 },
        Vector2 { x: 1.0, y: -1.0 },
    ];
    for (expected_steps, aim) in aims.into_iter().enumerate() {
        let mut authority = started_authority(700 + expected_steps as u64);
        authority.disable_waves_for_test();
        authority.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 5.0, y: 0.0 }, 100);
        fire_tool(&mut authority, 1, aim, WeaponSwitchIntent::Barricade);
        let object = authority
            .snapshot()
            .arena_objects
            .into_iter()
            .find(|object| object.player_built)
            .unwrap();
        assert_eq!(object.orientation_steps, expected_steps as u8);
        assert_eq!(object.half_extents, Vector2 { x: 0.2, y: 1.25 });
        let endpoints = object.endpoints.unwrap();
        let edge = Vector2 {
            x: endpoints[1].x - endpoints[0].x,
            y: endpoints[1].y - endpoints[0].y,
        };
        assert!((edge.x * aim.x + edge.y * aim.y).abs() < 0.002);
    }
}

#[test]
fn barricade_snap_threshold_tie_break_and_connected_endpoint_touch_are_deterministic() {
    let mut at_threshold = builder_at(710, Vector2 { x: 3.2, y: 2.75 });
    at_threshold.spawn_arena_object_for_test(
        ArenaObjectKind::Barricade,
        Vector2 { x: 5.0, y: 0.0 },
        0,
        200,
        1_250,
        Some(100),
        true,
        false,
        false,
        None,
        None,
    );
    fire_tool(
        &mut at_threshold,
        1,
        Vector2 { x: 1.0, y: 0.0 },
        WeaponSwitchIntent::Barricade,
    );
    let snapped = newest_player_built(&at_threshold);
    assert_eq!(snapped.position, Vector2 { x: 5.0, y: 2.5 });
    assert_eq!(snapped.endpoints.unwrap()[0], Vector2 { x: 5.0, y: 1.25 });

    let mut outside_threshold = builder_at(711, Vector2 { x: 3.2, y: 2.751 });
    outside_threshold.spawn_arena_object_for_test(
        ArenaObjectKind::Barricade,
        Vector2 { x: 5.0, y: 0.0 },
        0,
        200,
        1_250,
        Some(100),
        true,
        false,
        false,
        None,
        None,
    );
    fire_tool(
        &mut outside_threshold,
        1,
        Vector2 { x: 1.0, y: 0.0 },
        WeaponSwitchIntent::Barricade,
    );
    assert_eq!(newest_player_built(&outside_threshold).position.y, 2.751);

    let mut tie = builder_at(712, Vector2 { x: 3.2, y: 2.5 });
    let lower_id = tie.spawn_arena_object_for_test(
        ArenaObjectKind::Barricade,
        Vector2 { x: 4.8, y: 0.0 },
        0,
        200,
        1_250,
        Some(100),
        true,
        false,
        false,
        None,
        None,
    );
    let higher_id = tie.spawn_arena_object_for_test(
        ArenaObjectKind::Barricade,
        Vector2 { x: 5.2, y: 0.0 },
        0,
        200,
        1_250,
        Some(100),
        true,
        false,
        false,
        None,
        None,
    );
    assert!(lower_id < higher_id);
    fire_tool(
        &mut tie,
        1,
        Vector2 { x: 1.0, y: 0.0 },
        WeaponSwitchIntent::Barricade,
    );
    assert_eq!(newest_player_built(&tie).position.x, 4.8);

    let mut corner = builder_at(713, Vector2 { x: 3.75, y: -0.55 });
    corner.spawn_arena_object_for_test(
        ArenaObjectKind::Barricade,
        Vector2 { x: 5.0, y: 0.0 },
        0,
        200,
        1_250,
        Some(100),
        true,
        false,
        false,
        None,
        None,
    );
    fire_tool(
        &mut corner,
        1,
        Vector2 { x: 0.0, y: 1.0 },
        WeaponSwitchIntent::Barricade,
    );
    assert_eq!(corner.active_player_built_count_for_test(), 1);
    assert!(corner
        .drain_events()
        .iter()
        .all(|event| !matches!(event.kind, GameplayEventKind::PlacementRejected(_))));
}

#[test]
fn placement_reasons_follow_boundary_solid_actor_spawn_budget_precedence_without_spending() {
    let mut out_of_bounds = builder_at(720, Vector2 { x: 10.5, y: 0.0 });
    out_of_bounds.spawn_arena_object_for_test(
        ArenaObjectKind::StaticWall,
        Vector2 { x: 12.3, y: 0.0 },
        0,
        500,
        500,
        None,
        true,
        false,
        false,
        None,
        None,
    );
    out_of_bounds.fill_player_built_budget_for_test();
    assert_rejection(&mut out_of_bounds, PlacementRejectedReason::OutOfBounds);

    let mut overlap = two_player_builder(721, Vector2 { x: 0.0, y: 0.0 });
    overlap.set_player_for_test(&PlayerId::from("player-2"), Vector2 { x: 1.8, y: 0.0 }, 100);
    overlap.spawn_arena_object_for_test(
        ArenaObjectKind::StaticWall,
        Vector2 { x: 1.8, y: 0.0 },
        0,
        500,
        500,
        None,
        true,
        false,
        false,
        None,
        None,
    );
    overlap.fill_player_built_budget_for_test();
    assert_rejection(&mut overlap, PlacementRejectedReason::Overlap);

    let mut actor = two_player_builder(722, Vector2 { x: 0.0, y: 0.0 });
    actor.set_player_for_test(&PlayerId::from("player-2"), Vector2 { x: 1.8, y: 0.0 }, 100);
    actor.fill_player_built_budget_for_test();
    assert_rejection(&mut actor, PlacementRejectedReason::ActorBlocked);

    let mut spawn = builder_at(723, Vector2 { x: 0.0, y: 0.0 });
    spawn.fill_player_built_budget_for_test();
    assert_rejection(&mut spawn, PlacementRejectedReason::SpawnFootprint);

    let mut build_limit = builder_at(724, Vector2 { x: 5.0, y: 0.0 });
    build_limit.fill_player_built_budget_for_test();
    assert_rejection(&mut build_limit, PlacementRejectedReason::BuildLimit);
}

#[test]
fn build_budget_is_twenty_four_per_registered_fighter_capped_at_two_fifty_six() {
    for (fighters, expected) in [(1, 24), (16, 256), (17, 256)] {
        let mut authority = MatchAuthority::new(730 + fighters as u64);
        for index in 1..=fighters {
            authority.register_player(registration(index)).unwrap();
        }
        authority.start().unwrap();
        assert_eq!(authority.active_build_budget_for_test(), expected);
    }
}

#[test]
fn every_active_player_built_kind_uses_the_shared_build_budget_and_destruction_releases_it() {
    let mut authority = builder_at(734, Vector2 { x: 5.0, y: 0.0 });
    let mut ids = Vec::new();
    for (index, (kind, solid, volatile)) in [
        (ArenaObjectKind::Barricade, true, false),
        (ArenaObjectKind::VolatileDrum, true, true),
        (ArenaObjectKind::TripCharge, false, true),
        (ArenaObjectKind::RemoteCharge, false, true),
    ]
    .into_iter()
    .enumerate()
    {
        ids.push(authority.spawn_arena_object_for_test(
            kind,
            Vector2 {
                x: -10.0 + index as f32 * 3.0,
                y: -8.0,
            },
            0,
            200,
            200,
            Some(20),
            solid,
            volatile,
            true,
            Some(PlayerId::from("player-1")),
            None,
        ));
    }

    assert_eq!(authority.active_player_built_count_for_test(), 4);
    authority.spawn_projectile_for_test(
        Vector2 { x: -4.8, y: -8.0 },
        Vector2 { x: 1.0, y: 0.0 },
        1_000,
        25,
    );
    authority.advance_ticks(1).unwrap();

    assert_eq!(authority.active_player_built_count_for_test(), 3);
    assert_eq!(
        authority
            .snapshot()
            .arena_objects
            .iter()
            .find(|object| object.id == ids[2])
            .unwrap()
            .status,
        ArenaObjectStatus::Destroyed
    );
}

#[test]
fn all_four_build_tools_reject_at_the_shared_cap_without_spending_or_cooldown() {
    for (index, (weapon_id, switch, milestone)) in [
        (WeaponId::Barricade, WeaponSwitchIntent::Barricade, None),
        (
            WeaponId::VolatileDrum,
            WeaponSwitchIntent::VolatileDrum,
            None,
        ),
        (
            WeaponId::TripCharge,
            WeaponSwitchIntent::TripCharge,
            Some(MilestoneId::TripCharge),
        ),
        (
            WeaponId::RemoteCharge,
            WeaponSwitchIntent::RemoteCharge,
            Some(MilestoneId::RemoteCharge),
        ),
    ]
    .into_iter()
    .enumerate()
    {
        let mut authority = builder_at(750 + index as u64, Vector2 { x: 5.0, y: 0.0 });
        if let Some(milestone) = milestone {
            authority.grant_milestone_for_test(milestone);
            authority.drain_events();
        }
        authority.fill_player_built_budget_for_test();
        let before = inventory_item(&authority, weapon_id);
        fire_tool(&mut authority, 1, Vector2 { x: 1.0, y: 0.0 }, switch);
        let after = inventory_item(&authority, weapon_id);
        assert_eq!(after.ammo_or_uses, before.ammo_or_uses);
        assert_eq!(after.cooldown_ticks_remaining, 0);
        assert!(authority.drain_events().iter().any(|event| matches!(
            &event.kind,
            GameplayEventKind::PlacementRejected(rejection)
                if rejection.weapon_id == weapon_id
                    && rejection.reason == PlacementRejectedReason::BuildLimit
        )));
    }
}

#[test]
fn volatile_drum_uses_normal_selection_fire_and_rejected_tools_do_not_spend() {
    let mut accepted = builder_at(735, Vector2 { x: 5.0, y: 0.0 });
    fire_tool(
        &mut accepted,
        1,
        Vector2 { x: 1.0, y: 0.0 },
        WeaponSwitchIntent::VolatileDrum,
    );
    let snapshot = accepted.snapshot();
    let drum = snapshot
        .arena_objects
        .iter()
        .find(|object| object.player_built)
        .unwrap();
    assert_eq!(drum.kind, ArenaObjectKind::VolatileDrum);
    assert!(drum.solid && drum.destructible);
    assert_eq!(drum.health, Some(40));
    assert_eq!(drum.maximum_health, Some(40));
    assert_eq!(drum.owner_player_id, Some(PlayerId::from("player-1")));
    let item = snapshot.players[0]
        .inventory
        .iter()
        .find(|item| item.weapon_id == WeaponId::VolatileDrum)
        .unwrap();
    assert_eq!(item.ammo_or_uses, Some(2));
    assert_eq!(item.cooldown_ticks_remaining, 45);

    let mut rejected = builder_at(736, Vector2 { x: 0.0, y: 0.0 });
    fire_tool(
        &mut rejected,
        1,
        Vector2 { x: 1.0, y: 0.0 },
        WeaponSwitchIntent::VolatileDrum,
    );
    let snapshot = rejected.snapshot();
    let item = snapshot.players[0]
        .inventory
        .iter()
        .find(|item| item.weapon_id == WeaponId::VolatileDrum)
        .unwrap();
    assert_eq!(item.ammo_or_uses, Some(3));
    assert_eq!(item.cooldown_ticks_remaining, 0);
    assert!(rejected.drain_events().iter().any(|event| matches!(
        &event.kind,
        GameplayEventKind::PlacementRejected(rejection)
            if rejection.reason == PlacementRejectedReason::SpawnFootprint
    )));
}

#[test]
fn downed_players_and_spawning_enemies_are_not_hidden_placement_blockers() {
    let mut authority = two_player_builder(737, Vector2 { x: 3.2, y: 0.0 });
    authority.set_player_state_for_test(
        &PlayerId::from("player-2"),
        Vector2 { x: 5.0, y: 0.0 },
        0,
        PlayerStatus::Downed,
    );
    authority.spawn_zombie_for_test(Vector2 { x: 5.0, y: 0.0 }, EnemyStatus::Spawning);
    fire_tool(
        &mut authority,
        1,
        Vector2 { x: 1.0, y: 0.0 },
        WeaponSwitchIntent::Barricade,
    );
    assert_eq!(authority.active_player_built_count_for_test(), 1);
    assert!(authority
        .drain_events()
        .iter()
        .all(|event| !matches!(event.kind, GameplayEventKind::PlacementRejected(_))));
}

#[test]
fn a_four_wall_sealed_layout_is_accepted_without_path_validation() {
    let mut authority = builder_at(740, Vector2 { x: 3.95, y: 0.0 });
    let placements = [
        (Vector2 { x: 3.95, y: 0.0 }, Vector2 { x: 1.0, y: 0.0 }),
        (Vector2 { x: 6.45, y: 0.0 }, Vector2 { x: 1.0, y: 0.0 }),
        (Vector2 { x: 7.0, y: -3.05 }, Vector2 { x: 0.0, y: 1.0 }),
        (Vector2 { x: 7.0, y: -0.55 }, Vector2 { x: 0.0, y: 1.0 }),
    ];
    let mut sequence = 1;
    for (index, (position, aim)) in placements.into_iter().enumerate() {
        authority.set_player_for_test(&PlayerId::from("player-1"), position, 100);
        fire_tool(
            &mut authority,
            sequence,
            aim,
            if index == 0 {
                WeaponSwitchIntent::Barricade
            } else {
                WeaponSwitchIntent::None
            },
        );
        sequence += 1;
        authority
            .queue_input(
                &InputSourceId::from("source-1"),
                player_input_with_switch(
                    "player-1",
                    sequence,
                    Vector2 { x: 0.0, y: 0.0 },
                    aim,
                    false,
                    WeaponSwitchIntent::None,
                ),
            )
            .unwrap();
        authority.advance_ticks(30).unwrap();
        sequence += 1;
    }
    assert_eq!(authority.active_player_built_count_for_test(), 4);
    assert!(authority
        .drain_events()
        .iter()
        .all(|event| !matches!(event.kind, GameplayEventKind::PlacementRejected(_))));
}

fn builder_at(seed: u64, position: Vector2) -> MatchAuthority {
    let mut authority = started_authority(seed);
    authority.disable_waves_for_test();
    authority.drain_events();
    authority.set_player_for_test(&PlayerId::from("player-1"), position, 100);
    authority
}

fn two_player_builder(seed: u64, first_position: Vector2) -> MatchAuthority {
    let mut authority = MatchAuthority::new(seed);
    authority.register_player(registration(1)).unwrap();
    authority.register_player(registration(2)).unwrap();
    authority.start().unwrap();
    authority.disable_waves_for_test();
    authority.drain_events();
    authority.set_player_for_test(&PlayerId::from("player-1"), first_position, 100);
    authority
}

fn fire_tool(
    authority: &mut MatchAuthority,
    sequence: u64,
    aim: Vector2,
    weapon_switch: WeaponSwitchIntent,
) {
    authority
        .queue_input(
            &InputSourceId::from("source-1"),
            player_input_with_switch(
                "player-1",
                sequence,
                Vector2 { x: 0.0, y: 0.0 },
                aim,
                true,
                weapon_switch,
            ),
        )
        .unwrap();
    authority.advance_ticks(1).unwrap();
}

fn assert_rejection(authority: &mut MatchAuthority, expected: PlacementRejectedReason) {
    fire_tool(
        authority,
        1,
        Vector2 { x: 1.0, y: 0.0 },
        WeaponSwitchIntent::Barricade,
    );
    let snapshot = authority.snapshot();
    let item = snapshot.players[0]
        .inventory
        .iter()
        .find(|item| item.weapon_id == WeaponId::Barricade)
        .unwrap();
    assert_eq!(item.ammo_or_uses, Some(6));
    assert_eq!(item.cooldown_ticks_remaining, 0);
    assert!(authority.drain_events().iter().any(|event| matches!(
        &event.kind,
        GameplayEventKind::PlacementRejected(rejection) if rejection.reason == expected
    )));
}

fn newest_player_built(authority: &MatchAuthority) -> ArenaObjectSnapshot {
    authority
        .snapshot()
        .arena_objects
        .into_iter()
        .filter(|object| object.player_built)
        .max_by_key(|object| object.id)
        .unwrap()
}

fn inventory_item(authority: &MatchAuthority, weapon_id: WeaponId) -> InventoryItemSnapshot {
    authority.snapshot().players[0]
        .inventory
        .iter()
        .find(|item| item.weapon_id == weapon_id)
        .unwrap()
        .clone()
}
