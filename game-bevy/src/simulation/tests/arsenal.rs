use crate::simulation::*;

use super::support::*;

#[test]
fn item_milestones_unlock_full_capacity_and_scattergun_fires_a_fixed_five_pellet_fan() {
    let mut authority = started_authority(1_100);
    authority.disable_waves_for_test();
    authority.grant_milestone_for_test(MilestoneId::Scattergun);
    authority.drain_events();

    let unlocked = inventory_item(&authority, WeaponId::Scattergun);
    assert!(unlocked.unlocked);
    assert_eq!(unlocked.ammo_or_uses, unlocked.capacity);
    assert_eq!(unlocked.capacity, Some(24));

    fire_weapon(&mut authority, WeaponSwitchIntent::Scattergun, 1);
    let snapshot = authority.snapshot();
    let pellets = snapshot
        .projectiles
        .iter()
        .filter(|projectile| projectile.projectile_kind == ProjectileKind::ScattergunPellet)
        .collect::<Vec<_>>();
    assert_eq!(pellets.len(), 5);
    assert_eq!(
        pellets
            .iter()
            .map(|projectile| projectile.velocity.y)
            .collect::<Vec<_>>(),
        [-5.740254, -1.98801, 0.0, 1.98801, 5.740254]
    );
    assert!(pellets.iter().all(|projectile| {
        projectile.owner_player_id == Some(PlayerId::from("player-1"))
            && projectile.owner_enemy_id.is_none()
            && projectile.weapon_id == Some(WeaponId::Scattergun)
            && projectile.lifetime_ticks_remaining == 29
    }));
    let item = inventory_item(&authority, WeaponId::Scattergun);
    assert_eq!(item.ammo_or_uses, Some(23));
    assert_eq!(item.cooldown_ticks_remaining, 42);
    assert!(authority.drain_events().iter().any(|event| matches!(
        &event.kind,
        GameplayEventKind::WeaponFire(fire)
            if fire.weapon_id == WeaponId::Scattergun
                && fire.spawned_entity_ids.len() == 5
    )));
}

#[test]
fn grenade_moves_stops_at_a_solid_and_explodes_on_exactly_fuse_tick_forty_five() {
    let mut authority = started_authority(1_101);
    authority.disable_waves_for_test();
    authority.grant_milestone_for_test(MilestoneId::Grenade);
    authority.drain_events();
    authority.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 0.0, y: 0.0 }, 100);
    authority.spawn_arena_object_for_test(
        ArenaObjectKind::StaticWall,
        Vector2 { x: 2.0, y: 0.0 },
        0,
        200,
        1_000,
        None,
        true,
        false,
        false,
        None,
        None,
    );

    fire_weapon(&mut authority, WeaponSwitchIntent::Grenade, 1);
    authority.advance_ticks(7).unwrap();
    let grenade = authority
        .snapshot()
        .projectiles
        .into_iter()
        .find(|projectile| projectile.projectile_kind == ProjectileKind::Grenade)
        .unwrap();
    assert!(grenade.stopped);
    assert_eq!(grenade.position.x, 1.699);
    assert_eq!(grenade.fuse_ticks_remaining, Some(37));
    assert!(authority
        .drain_events()
        .iter()
        .all(|event| !matches!(event.kind, GameplayEventKind::Explosion(_))));

    authority.advance_ticks(37).unwrap();
    assert!(authority.snapshot().projectiles.is_empty());
    let explosions = authority
        .drain_events()
        .into_iter()
        .filter(|event| matches!(event.kind, GameplayEventKind::Explosion(_)))
        .collect::<Vec<_>>();
    assert_eq!(explosions.len(), 1);
    assert_eq!(explosions[0].host_tick, 45);
    let item = inventory_item(&authority, WeaponId::Grenade);
    assert_eq!(item.ammo_or_uses, Some(5));
    assert_eq!(item.cooldown_ticks_remaining, 28);
}

#[test]
fn grenade_crosses_an_enemy_without_impact_damage_or_shortening_its_fuse() {
    let mut authority = started_authority(1_108);
    authority.disable_waves_for_test();
    authority.grant_milestone_for_test(MilestoneId::Grenade);
    authority.drain_events();
    authority.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 0.0, y: 0.0 }, 100);
    let enemy = authority.spawn_zombie_for_test(Vector2 { x: 2.0, y: 0.0 }, EnemyStatus::Active);

    fire_weapon(&mut authority, WeaponSwitchIntent::Grenade, 1);
    authority.advance_ticks(10).unwrap();
    let snapshot = authority.snapshot();
    let grenade = snapshot
        .projectiles
        .iter()
        .find(|projectile| projectile.projectile_kind == ProjectileKind::Grenade)
        .unwrap();
    assert!(!grenade.stopped);
    assert_eq!(grenade.fuse_ticks_remaining, Some(34));
    assert_eq!(
        snapshot
            .enemies
            .iter()
            .find(|candidate| candidate.id == enemy)
            .unwrap()
            .health,
        50
    );
    assert!(authority.drain_events().iter().all(|event| !matches!(
        &event.kind,
        GameplayEventKind::Damage(damage) if damage.target_id == enemy
    )));
}

#[test]
fn scattergun_pellets_apply_the_centralized_definition_damage() {
    let mut authority = started_authority(1_109);
    authority.disable_waves_for_test();
    authority.grant_milestone_for_test(MilestoneId::Scattergun);
    authority.drain_events();
    authority.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 0.0, y: 0.0 }, 100);
    let enemy = authority.spawn_zombie_for_test(Vector2 { x: 3.0, y: 0.0 }, EnemyStatus::Active);
    authority.set_enemy_health_for_test(enemy, 200);
    let damage = authority
        .snapshot()
        .weapon_definitions
        .into_iter()
        .find(|definition| definition.id == WeaponId::Scattergun)
        .unwrap()
        .damage;

    fire_weapon(&mut authority, WeaponSwitchIntent::Scattergun, 1);
    authority.advance_ticks(10).unwrap();
    let hits = authority
        .drain_events()
        .into_iter()
        .filter_map(|event| match event.kind {
            GameplayEventKind::Damage(event) if event.target_id == enemy => Some(event),
            _ => None,
        })
        .collect::<Vec<_>>();
    assert!(!hits.is_empty());
    assert!(hits.iter().all(|hit| hit.amount == damage));
    assert_eq!(
        authority
            .snapshot()
            .enemies
            .iter()
            .find(|candidate| candidate.id == enemy)
            .unwrap()
            .health,
        200 - u16::try_from(hits.len()).unwrap() * damage
    );
}

#[test]
fn repeater_hold_fire_uses_exact_six_tick_cooldown_and_one_round_per_action() {
    let mut authority = started_authority(1_102);
    authority.disable_waves_for_test();
    authority.grant_milestone_for_test(MilestoneId::Repeater);
    authority.drain_events();

    fire_weapon(&mut authority, WeaponSwitchIntent::Repeater, 1);
    authority.advance_ticks(12).unwrap();
    let fire_ticks = authority
        .drain_events()
        .into_iter()
        .filter_map(|event| match event.kind {
            GameplayEventKind::WeaponFire(fire) if fire.weapon_id == WeaponId::Repeater => {
                assert_eq!(fire.spawned_entity_ids.len(), 1);
                Some(event.host_tick)
            }
            _ => None,
        })
        .collect::<Vec<_>>();
    assert_eq!(fire_ticks, [1, 7, 13]);
    let item = inventory_item(&authority, WeaponId::Repeater);
    assert_eq!(item.ammo_or_uses, Some(117));
    assert_eq!(item.cooldown_ticks_remaining, 6);
}

#[test]
fn trip_charge_is_non_solid_armed_on_placement_and_proximity_detonates_it() {
    let mut authority = started_authority(1_103);
    authority.disable_waves_for_test();
    authority.grant_milestone_for_test(MilestoneId::TripCharge);
    authority.drain_events();
    authority.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 5.0, y: 0.0 }, 100);

    fire_weapon(&mut authority, WeaponSwitchIntent::TripCharge, 1);
    let charge = authority
        .snapshot()
        .arena_objects
        .into_iter()
        .find(|object| object.kind == ArenaObjectKind::TripCharge)
        .unwrap();
    assert!(!charge.solid);
    assert_eq!(charge.charge_trigger, Some(ChargeTrigger::EnemyProximity));
    assert_eq!(charge.trigger_radius, Some(1.25));
    assert_eq!(
        inventory_item(&authority, WeaponId::TripCharge).ammo_or_uses,
        Some(3)
    );
    assert_eq!(
        inventory_item(&authority, WeaponId::TripCharge).cooldown_ticks_remaining,
        30
    );

    authority.spawn_zombie_for_test(charge.position, EnemyStatus::Active);
    authority.advance_ticks(1).unwrap();
    let destroyed = authority
        .snapshot()
        .arena_objects
        .into_iter()
        .find(|object| object.id == charge.id)
        .unwrap();
    assert_eq!(destroyed.status, ArenaObjectStatus::Destroyed);
    assert!(authority.drain_events().iter().any(|event| matches!(
        &event.kind,
        GameplayEventKind::Explosion(explosion)
            if explosion.source_id == charge.id
                && explosion.owner_player_id == Some(PlayerId::from("player-1"))
    )));
}

#[test]
fn bolt_driver_penetrates_each_enemy_once_and_stops_on_the_first_solid() {
    let mut authority = started_authority(1_104);
    authority.disable_waves_for_test();
    authority.grant_milestone_for_test(MilestoneId::BoltDriver);
    authority.drain_events();
    authority.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 0.0, y: 0.0 }, 100);
    let first = authority.spawn_zombie_for_test(Vector2 { x: 2.0, y: 0.0 }, EnemyStatus::Active);
    let second = authority.spawn_zombie_for_test(Vector2 { x: 3.0, y: 0.0 }, EnemyStatus::Active);
    let wall = authority.spawn_arena_object_for_test(
        ArenaObjectKind::Barricade,
        Vector2 { x: 4.0, y: 0.0 },
        0,
        200,
        1_000,
        Some(200),
        true,
        false,
        false,
        None,
        None,
    );

    fire_weapon(&mut authority, WeaponSwitchIntent::BoltDriver, 1);
    authority.advance_ticks(8).unwrap();
    let snapshot = authority.snapshot();
    assert!(snapshot
        .enemies
        .iter()
        .all(|enemy| enemy.id != first && enemy.id != second));
    assert!(snapshot.projectiles.is_empty());
    assert_eq!(
        snapshot
            .arena_objects
            .iter()
            .find(|object| object.id == wall)
            .unwrap()
            .health,
        Some(100)
    );
    assert_eq!(
        inventory_item(&authority, WeaponId::BoltDriver).ammo_or_uses,
        Some(9)
    );
    assert_eq!(
        inventory_item(&authority, WeaponId::BoltDriver).cooldown_ticks_remaining,
        52
    );
}

#[test]
fn remote_charge_uses_distinct_presses_and_detonation_spends_no_second_use() {
    let mut authority = started_authority(1_105);
    authority.disable_waves_for_test();
    authority.grant_milestone_for_test(MilestoneId::RemoteCharge);
    authority.drain_events();
    authority.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 5.0, y: 0.0 }, 100);

    fire_weapon(&mut authority, WeaponSwitchIntent::RemoteCharge, 1);
    let charge = authority
        .snapshot()
        .arena_objects
        .into_iter()
        .find(|object| object.kind == ArenaObjectKind::RemoteCharge)
        .unwrap();
    assert_eq!(charge.charge_trigger, Some(ChargeTrigger::Remote));
    assert!(!charge.solid);
    assert_eq!(
        inventory_item(&authority, WeaponId::RemoteCharge).ammo_or_uses,
        Some(3)
    );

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
    authority.advance_ticks(30).unwrap();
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
        inventory_item(&authority, WeaponId::RemoteCharge).ammo_or_uses,
        Some(3)
    );
    assert_eq!(
        inventory_item(&authority, WeaponId::RemoteCharge).cooldown_ticks_remaining,
        30
    );
    let snapshot = authority.snapshot();
    assert_eq!(
        snapshot
            .arena_objects
            .iter()
            .find(|object| object.id == charge.id)
            .unwrap()
            .status,
        ArenaObjectStatus::Destroyed
    );
    assert!(authority.drain_events().iter().any(|event| matches!(
        &event.kind,
        GameplayEventKind::WeaponFire(fire)
            if fire.weapon_id == WeaponId::RemoteCharge
                && fire.spawned_entity_ids == vec![charge.id]
    )));
}

#[test]
fn remote_detonation_uses_owner_and_stable_order_without_spending_another_use() {
    let mut authority = MatchAuthority::new(1_110);
    authority.register_player(registration(1)).unwrap();
    authority.register_player(registration(2)).unwrap();
    authority.start().unwrap();
    authority.disable_waves_for_test();
    authority.grant_milestone_for_test(MilestoneId::RemoteCharge);
    authority.drain_events();
    let first = authority.spawn_arena_object_for_test(
        ArenaObjectKind::RemoteCharge,
        Vector2 { x: -8.0, y: -8.0 },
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
    let other_player = authority.spawn_arena_object_for_test(
        ArenaObjectKind::RemoteCharge,
        Vector2 { x: 8.0, y: 8.0 },
        0,
        250,
        250,
        Some(20),
        false,
        true,
        true,
        Some(PlayerId::from("player-2")),
        None,
    );
    let second = authority.spawn_arena_object_for_test(
        ArenaObjectKind::RemoteCharge,
        Vector2 { x: -8.0, y: 8.0 },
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

    authority
        .queue_input(
            &InputSourceId::from("source-1"),
            player_input_with_switch(
                "player-1",
                1,
                Vector2 { x: 0.0, y: 0.0 },
                Vector2 { x: 1.0, y: 0.0 },
                true,
                WeaponSwitchIntent::RemoteCharge,
            ),
        )
        .unwrap();
    authority.advance_ticks(1).unwrap();

    let snapshot = authority.snapshot();
    assert_eq!(
        snapshot
            .players
            .iter()
            .find(|player| player.player_id == PlayerId::from("player-1"))
            .unwrap()
            .inventory
            .iter()
            .find(|item| item.weapon_id == WeaponId::RemoteCharge)
            .unwrap()
            .ammo_or_uses,
        Some(4)
    );
    assert_eq!(
        snapshot
            .players
            .iter()
            .find(|player| player.player_id == PlayerId::from("player-1"))
            .unwrap()
            .inventory
            .iter()
            .find(|item| item.weapon_id == WeaponId::RemoteCharge)
            .unwrap()
            .cooldown_ticks_remaining,
        30
    );
    assert_eq!(
        snapshot
            .arena_objects
            .iter()
            .find(|object| object.id == other_player)
            .unwrap()
            .status,
        ArenaObjectStatus::Active
    );
    let events = authority.drain_events();
    let fire_ids = events.iter().find_map(|event| match &event.kind {
        GameplayEventKind::WeaponFire(fire) if fire.weapon_id == WeaponId::RemoteCharge => {
            Some(fire.spawned_entity_ids.clone())
        }
        _ => None,
    });
    assert_eq!(fire_ids, Some(vec![first, second]));
    let explosion_ids = events
        .iter()
        .filter_map(|event| match &event.kind {
            GameplayEventKind::Explosion(explosion) => Some(explosion.source_id),
            _ => None,
        })
        .collect::<Vec<_>>();
    assert_eq!(explosion_ids, vec![first, second]);
}

#[test]
fn breach_launcher_explodes_on_impact_and_on_exact_lifetime_end() {
    let mut impact = started_authority(1_106);
    impact.disable_waves_for_test();
    impact.grant_milestone_for_test(MilestoneId::BreachLauncher);
    impact.drain_events();
    impact.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 0.0, y: 0.0 }, 100);
    let enemy = impact.spawn_zombie_for_test(Vector2 { x: 2.0, y: 0.0 }, EnemyStatus::Active);
    fire_weapon(&mut impact, WeaponSwitchIntent::BreachLauncher, 1);
    impact.advance_ticks(4).unwrap();
    assert!(impact
        .snapshot()
        .enemies
        .iter()
        .all(|candidate| candidate.id != enemy));
    assert!(impact.drain_events().iter().any(|event| matches!(
        &event.kind,
        GameplayEventKind::Explosion(explosion) if explosion.damage == 85
    )));
    assert_eq!(
        inventory_item(&impact, WeaponId::BreachLauncher).ammo_or_uses,
        Some(7)
    );
    assert_eq!(
        inventory_item(&impact, WeaponId::BreachLauncher).cooldown_ticks_remaining,
        50
    );

    let mut lifetime = started_authority(1_107);
    lifetime.disable_waves_for_test();
    lifetime.grant_milestone_for_test(MilestoneId::BreachLauncher);
    lifetime.drain_events();
    fire_weapon(&mut lifetime, WeaponSwitchIntent::BreachLauncher, 1);
    lifetime.advance_ticks(28).unwrap();
    assert!(lifetime
        .drain_events()
        .iter()
        .all(|event| !matches!(event.kind, GameplayEventKind::Explosion(_))));
    lifetime.advance_ticks(1).unwrap();
    let explosion = lifetime
        .drain_events()
        .into_iter()
        .find(|event| matches!(event.kind, GameplayEventKind::Explosion(_)))
        .unwrap();
    assert_eq!(explosion.host_tick, 30);
}

fn fire_weapon(authority: &mut MatchAuthority, switch: WeaponSwitchIntent, sequence: u64) {
    authority
        .queue_input(
            &InputSourceId::from("source-1"),
            player_input_with_switch(
                "player-1",
                sequence,
                Vector2 { x: 0.0, y: 0.0 },
                Vector2 { x: 1.0, y: 0.0 },
                true,
                switch,
            ),
        )
        .unwrap();
    authority.advance_ticks(1).unwrap();
}

fn inventory_item(authority: &MatchAuthority, weapon_id: WeaponId) -> InventoryItemSnapshot {
    authority.snapshot().players[0]
        .inventory
        .iter()
        .find(|item| item.weapon_id == weapon_id)
        .unwrap()
        .clone()
}
