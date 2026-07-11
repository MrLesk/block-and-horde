use crate::simulation::*;

use super::support::*;

#[test]
fn solid_objects_block_players_enemies_and_projectiles_and_alive_players_block_each_other() {
    let mut player_block = started_authority(900);
    player_block.disable_waves_for_test();
    player_block.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 0.0, y: 0.0 }, 100);
    player_block.spawn_arena_object_for_test(
        ArenaObjectKind::StaticWall,
        Vector2 { x: 0.8, y: 0.0 },
        0,
        200,
        1_250,
        None,
        true,
        false,
        false,
        None,
        None,
    );
    player_block
        .queue_input(
            &InputSourceId::from("source-1"),
            player_input(
                "player-1",
                1,
                Vector2 { x: 1.0, y: 0.0 },
                Vector2 { x: 1.0, y: 0.0 },
                false,
            ),
        )
        .unwrap();
    player_block.advance_ticks(5).unwrap();
    assert_eq!(player_block.snapshot().players[0].position.x, 0.09);

    let mut player_collision = MatchAuthority::new(901);
    player_collision.register_player(registration(1)).unwrap();
    player_collision.register_player(registration(2)).unwrap();
    player_collision.start().unwrap();
    player_collision.disable_waves_for_test();
    player_collision.set_player_for_test(
        &PlayerId::from("player-1"),
        Vector2 { x: 0.0, y: 0.0 },
        100,
    );
    player_collision.set_player_for_test(
        &PlayerId::from("player-2"),
        Vector2 { x: 0.8, y: 0.0 },
        100,
    );
    player_collision
        .queue_input(
            &InputSourceId::from("source-1"),
            player_input(
                "player-1",
                1,
                Vector2 { x: 1.0, y: 0.0 },
                Vector2 { x: 1.0, y: 0.0 },
                false,
            ),
        )
        .unwrap();
    player_collision.advance_ticks(1).unwrap();
    assert_eq!(
        find_player(&player_collision.snapshot(), "player-1")
            .position
            .x,
        0.0
    );

    let mut projectile_block = started_authority(902);
    projectile_block.disable_waves_for_test();
    projectile_block.drain_events();
    projectile_block.set_player_for_test(
        &PlayerId::from("player-1"),
        Vector2 { x: 0.0, y: 0.0 },
        100,
    );
    let wall_id = projectile_block.spawn_arena_object_for_test(
        ArenaObjectKind::StaticWall,
        Vector2 { x: 2.0, y: 0.0 },
        0,
        200,
        1_250,
        None,
        true,
        false,
        false,
        None,
        None,
    );
    projectile_block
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
    projectile_block.advance_ticks(6).unwrap();
    assert!(projectile_block.snapshot().projectiles.is_empty());
    assert!(projectile_block
        .drain_events()
        .iter()
        .all(|event| !matches!(
            &event.kind,
            GameplayEventKind::Damage(damage) if damage.target_id == wall_id
        )));

    let mut enemy_block = started_authority(903);
    enemy_block.disable_waves_for_test();
    enemy_block.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 5.0, y: 0.0 }, 100);
    let barricade_id = enemy_block.spawn_arena_object_for_test(
        ArenaObjectKind::Barricade,
        Vector2 { x: 1.0, y: 0.0 },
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
    let enemy_id =
        enemy_block.spawn_zombie_for_test(Vector2 { x: 0.0, y: 0.0 }, EnemyStatus::Active);
    enemy_block.advance_ticks(10).unwrap();
    let snapshot = enemy_block.snapshot();
    assert!(
        snapshot
            .enemies
            .iter()
            .find(|enemy| enemy.id == enemy_id)
            .unwrap()
            .position
            .x
            < 0.4
    );
    assert_eq!(
        snapshot
            .arena_objects
            .iter()
            .find(|object| object.id == barricade_id)
            .unwrap()
            .health,
        Some(100)
    );
}

#[test]
fn swept_projectiles_hit_point_blank_and_high_speed_diagonal_solids() {
    let mut point_blank = started_authority(904);
    point_blank.disable_waves_for_test();
    point_blank.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 0.4, y: 0.0 }, 100);
    point_blank.spawn_arena_object_for_test(
        ArenaObjectKind::StaticWall,
        Vector2 { x: 1.0, y: 0.0 },
        0,
        200,
        1_250,
        None,
        true,
        false,
        false,
        None,
        None,
    );
    point_blank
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
    point_blank.advance_ticks(1).unwrap();
    assert!(point_blank.snapshot().projectiles.is_empty());

    let mut diagonal = started_authority(905);
    diagonal.disable_waves_for_test();
    let barricade_id = diagonal.spawn_arena_object_for_test(
        ArenaObjectKind::Barricade,
        Vector2 { x: 0.0, y: 0.0 },
        0,
        200,
        800,
        Some(100),
        true,
        false,
        false,
        None,
        None,
    );
    diagonal.spawn_projectile_for_test(
        Vector2 { x: -3.0, y: -3.0 },
        Vector2 { x: 1.0, y: 1.0 },
        8_500,
        25,
    );
    diagonal.advance_ticks(1).unwrap();
    let barricade = diagonal
        .snapshot()
        .arena_objects
        .into_iter()
        .find(|object| object.id == barricade_id)
        .unwrap();
    assert_eq!(barricade.health, Some(75));
    assert!(diagonal.snapshot().projectiles.is_empty());
}

#[test]
fn swept_projectiles_resolve_nearest_hit_then_stable_id_ties() {
    let mut nearest = started_authority(906);
    nearest.disable_waves_for_test();
    nearest.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 8.0, y: 0.0 }, 100);
    let enemy_id = nearest.spawn_zombie_for_test(Vector2 { x: 3.0, y: 0.0 }, EnemyStatus::Active);
    let barricade_id = nearest.spawn_arena_object_for_test(
        ArenaObjectKind::Barricade,
        Vector2 { x: 1.0, y: 0.0 },
        0,
        200,
        800,
        Some(100),
        true,
        false,
        false,
        None,
        None,
    );
    nearest.spawn_projectile_for_test(
        Vector2 { x: 0.0, y: 0.0 },
        Vector2 { x: 1.0, y: 0.0 },
        3_000,
        25,
    );
    nearest.advance_ticks(1).unwrap();
    let snapshot = nearest.snapshot();
    assert_eq!(
        snapshot
            .arena_objects
            .iter()
            .find(|object| object.id == barricade_id)
            .unwrap()
            .health,
        Some(75)
    );
    assert_eq!(
        snapshot
            .enemies
            .iter()
            .find(|enemy| enemy.id == enemy_id)
            .unwrap()
            .health,
        50
    );

    let mut tie = started_authority(907);
    tie.disable_waves_for_test();
    tie.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 8.0, y: 0.0 }, 100);
    let lower_id = tie.spawn_zombie_for_test(Vector2 { x: 1.5, y: 0.0 }, EnemyStatus::Active);
    let higher_id = tie.spawn_zombie_for_test(Vector2 { x: 1.5, y: 0.0 }, EnemyStatus::Active);
    assert!(lower_id < higher_id);
    tie.spawn_projectile_for_test(
        Vector2 { x: 0.0, y: 0.0 },
        Vector2 { x: 1.0, y: 0.0 },
        2_000,
        25,
    );
    tie.advance_ticks(1).unwrap();
    let snapshot = tie.snapshot();
    assert_eq!(
        snapshot
            .enemies
            .iter()
            .find(|enemy| enemy.id == lower_id)
            .unwrap()
            .health,
        25
    );
    assert_eq!(
        snapshot
            .enemies
            .iter()
            .find(|enemy| enemy.id == higher_id)
            .unwrap()
            .health,
        50
    );
}

#[test]
fn player_projectiles_damage_and_destroy_barricades_without_refunds_and_collision_leaves_budget() {
    let mut authority = started_authority(910);
    authority.disable_waves_for_test();
    authority.drain_events();
    authority.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 3.2, y: 0.0 }, 100);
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
    let first_id = authority
        .snapshot()
        .arena_objects
        .iter()
        .find(|object| object.player_built)
        .unwrap()
        .id;
    assert_eq!(authority.active_player_built_count_for_test(), 1);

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
    authority.advance_ticks(45).unwrap();
    let destroyed = authority
        .snapshot()
        .arena_objects
        .into_iter()
        .find(|object| object.id == first_id)
        .unwrap();
    assert_eq!(destroyed.status, ArenaObjectStatus::Destroyed);
    assert_eq!(destroyed.health, Some(0));
    assert_eq!(authority.active_player_built_count_for_test(), 0);
    assert_eq!(barricade_uses(&authority), 5);
    assert!(authority.drain_events().iter().any(|event| matches!(
        &event.kind,
        GameplayEventKind::StructureDestruction(destruction)
            if destruction.structure_id == first_id
    )));

    authority
        .queue_input(
            &InputSourceId::from("source-1"),
            player_input_with_switch(
                "player-1",
                3,
                Vector2 { x: 0.0, y: 0.0 },
                Vector2 { x: 1.0, y: 0.0 },
                true,
                WeaponSwitchIntent::Barricade,
            ),
        )
        .unwrap();
    authority.advance_ticks(1).unwrap();
    assert_eq!(authority.active_player_built_count_for_test(), 1);
    assert_eq!(barricade_uses(&authority), 4);
}

#[test]
fn volatile_drums_block_movement_and_any_enemy_attack_detonates_them() {
    let mut blocked = started_authority(920);
    blocked.disable_waves_for_test();
    blocked.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 0.0, y: 0.0 }, 100);
    blocked.spawn_arena_object_for_test(
        ArenaObjectKind::VolatileDrum,
        Vector2 { x: 0.9, y: 0.0 },
        0,
        450,
        450,
        Some(40),
        true,
        true,
        true,
        Some(PlayerId::from("player-1")),
        None,
    );
    blocked
        .queue_input(
            &InputSourceId::from("source-1"),
            player_input(
                "player-1",
                1,
                Vector2 { x: 1.0, y: 0.0 },
                Vector2 { x: 1.0, y: 0.0 },
                false,
            ),
        )
        .unwrap();
    blocked.advance_ticks(5).unwrap();
    assert_eq!(blocked.snapshot().players[0].position.x, 0.0);

    let mut enemy_attack = started_authority(921);
    enemy_attack.disable_waves_for_test();
    enemy_attack.drain_events();
    enemy_attack.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 5.0, y: 0.0 }, 100);
    let drum_id = enemy_attack.spawn_arena_object_for_test(
        ArenaObjectKind::ArenaDrum,
        Vector2 { x: 1.0, y: 0.0 },
        0,
        450,
        12_000,
        Some(40),
        true,
        true,
        false,
        None,
        None,
    );
    enemy_attack.spawn_zombie_for_test(Vector2 { x: 0.0, y: 0.0 }, EnemyStatus::Active);
    enemy_attack.advance_ticks(4).unwrap();
    assert_eq!(
        enemy_attack
            .snapshot()
            .arena_objects
            .iter()
            .find(|object| object.id == drum_id)
            .unwrap()
            .status,
        ArenaObjectStatus::Destroyed
    );
    assert!(enemy_attack.drain_events().iter().any(|event| matches!(
        &event.kind,
        GameplayEventKind::Explosion(explosion)
            if explosion.source_id == drum_id && explosion.owner_player_id.is_none()
    )));
}

#[test]
fn projectile_detonation_applies_environmental_damage_and_bounded_knockback_to_players_and_enemies()
{
    let mut authority = started_authority(930);
    authority.disable_waves_for_test();
    authority.drain_events();
    authority.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 0.0, y: 0.0 }, 100);
    let drum_id = authority.spawn_arena_object_for_test(
        ArenaObjectKind::VolatileDrum,
        Vector2 { x: 2.2, y: 0.0 },
        0,
        450,
        450,
        Some(40),
        true,
        true,
        true,
        Some(PlayerId::from("player-1")),
        None,
    );
    let enemy_id = authority.spawn_zombie_for_test(Vector2 { x: 4.0, y: 0.0 }, EnemyStatus::Active);
    authority.set_enemy_health_for_test(enemy_id, 100);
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
    authority.advance_ticks(4).unwrap();
    let snapshot = authority.snapshot();
    assert_eq!(snapshot.players[0].health, 30);
    assert!(snapshot.players[0].position.x < 0.0);
    let enemy = snapshot
        .enemies
        .iter()
        .find(|enemy| enemy.id == enemy_id)
        .unwrap();
    assert_eq!(enemy.health, 30);
    assert!(enemy.position.x > 4.0);
    let events = authority.drain_events();
    assert!(events.iter().any(|event| matches!(
        &event.kind,
        GameplayEventKind::Explosion(explosion)
            if explosion.source_id == drum_id
                && explosion.owner_player_id == Some(PlayerId::from("player-1"))
    )));
    assert!(events.iter().any(|event| matches!(
        &event.kind,
        GameplayEventKind::Damage(damage)
            if damage.target_id == enemy_id
                && damage.source_player_id == Some(PlayerId::from("player-1"))
    )));
}

#[test]
fn multi_drum_chains_process_once_in_stable_order_with_sorted_affected_ids() {
    let mut authority = started_authority(940);
    authority.disable_waves_for_test();
    authority.drain_events();
    authority.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 0.0, y: 0.0 }, 100);
    let first = spawn_test_drum(&mut authority, 2.2);
    let second = spawn_test_drum(&mut authority, 4.0);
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
    authority.advance_ticks(5).unwrap();
    let events = authority.drain_events();
    let explosions = events
        .iter()
        .filter_map(|event| match &event.kind {
            GameplayEventKind::Explosion(explosion) => Some(explosion),
            _ => None,
        })
        .collect::<Vec<_>>();
    assert_eq!(
        explosions
            .iter()
            .map(|explosion| explosion.source_id)
            .collect::<Vec<_>>(),
        [first, second]
    );
    assert!(explosions.iter().all(|explosion| {
        explosion.owner_player_id == Some(PlayerId::from("player-1"))
            && explosion.affected_ids.windows(2).all(|ids| ids[0] < ids[1])
    }));
    assert_eq!(
        events
            .iter()
            .filter(|event| matches!(event.kind, GameplayEventKind::Explosion(_)))
            .count(),
        2
    );
}

#[test]
fn environmental_explosion_emits_player_down_and_attributed_enemy_defeat_events() {
    let mut authority = MatchAuthority::new(950);
    authority.register_player(registration(1)).unwrap();
    authority.register_player(registration(2)).unwrap();
    authority.start().unwrap();
    authority.disable_waves_for_test();
    authority.drain_events();
    authority.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 0.0, y: 0.0 }, 70);
    authority.set_player_for_test(
        &PlayerId::from("player-2"),
        Vector2 { x: 10.0, y: 0.0 },
        100,
    );
    let drum_id = spawn_test_drum(&mut authority, 2.2);
    let enemy_id = authority.spawn_zombie_for_test(Vector2 { x: 4.0, y: 0.0 }, EnemyStatus::Active);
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
    authority.advance_ticks(3).unwrap();
    let snapshot = authority.snapshot();
    assert_eq!(snapshot.phase, MatchPhase::Running);
    assert_eq!(
        find_player(&snapshot, "player-1").status,
        PlayerStatus::Downed
    );
    assert!(snapshot.enemies.iter().all(|enemy| enemy.id != enemy_id));
    let events = authority.drain_events();
    assert!(events.iter().any(|event| matches!(
        &event.kind,
        GameplayEventKind::PlayerDown(down)
            if down.player_id == PlayerId::from("player-1") && down.source_id == drum_id
    )));
    assert!(events.iter().any(|event| matches!(
        &event.kind,
        GameplayEventKind::EnemyDefeat(defeat)
            if defeat.enemy_id == enemy_id
                && defeat.player_id == Some(PlayerId::from("player-1"))
    )));
}

fn spawn_test_drum(authority: &mut MatchAuthority, x: f32) -> StableId {
    authority.spawn_arena_object_for_test(
        ArenaObjectKind::VolatileDrum,
        Vector2 { x, y: 0.0 },
        0,
        450,
        450,
        Some(40),
        true,
        true,
        true,
        Some(PlayerId::from("player-1")),
        None,
    )
}

fn barricade_uses(authority: &MatchAuthority) -> u16 {
    authority.snapshot().players[0]
        .inventory
        .iter()
        .find(|item| item.weapon_id == WeaponId::Barricade)
        .unwrap()
        .ammo_or_uses
        .unwrap()
}

fn find_player<'a>(snapshot: &'a GameplaySnapshot, player_id: &str) -> &'a PlayerSnapshot {
    snapshot
        .players
        .iter()
        .find(|player| player.player_id == PlayerId::from(player_id))
        .unwrap()
}
