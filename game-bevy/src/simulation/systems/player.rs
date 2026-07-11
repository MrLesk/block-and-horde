use bevy_ecs::{entity::Entity, world::World};

use super::super::{
    collision::{first_active_actor_circle_collision, first_solid_circle_collision},
    combat::{queue_explosion, DamageSource},
    components::{ArenaObject, Player, Projectile, Spatial, StableEntity},
    contracts::{
        ArenaObjectKind, ArenaObjectStatus, GameplayEventKind, MilestoneId, PlacementRejectedEvent,
        PlayerId, PlayerStatus, StableId, WeaponFireEvent, WeaponId,
    },
    definitions::{
        weapon_tuning, PLAYER_RADIUS, PLAYER_SPEED_PER_TICK, PROJECTILE_RADIUS,
        SCATTERGUN_SPREAD_DENOMINATOR, SCATTERGUN_SPREAD_OFFSETS, SIDEARM_MUZZLE_OFFSET,
    },
    deterministic::Direction,
    inventory,
    limits::MAX_ACTIVE_PROJECTILES,
    momentum::has_milestone,
    placement::attempt_placement,
    state::{
        active_projectile_count, allocate_stable_id, emit_event, register_stable_entity,
        sorted_entities_with,
    },
};

pub(super) fn player_system(world: &mut World) {
    move_players(world);
    perform_actions(world);
    remember_fire_state(world);
}

fn move_players(world: &mut World) {
    for (_, entity) in sorted_entities_with::<Player>(world) {
        let Some(player) = world.get::<Player>(entity) else {
            continue;
        };
        if player.status != PlayerStatus::Alive || player.movement.is_zero() {
            continue;
        }
        let movement = player.movement;
        let Some(position) = world.get::<Spatial>(entity).map(|spatial| spatial.position) else {
            continue;
        };
        let candidate = position
            .offset(movement, PLAYER_SPEED_PER_TICK)
            .clamped_to_arena(PLAYER_RADIUS);
        if first_solid_circle_collision(world, candidate, PLAYER_RADIUS).is_some()
            || first_active_actor_circle_collision(world, candidate, PLAYER_RADIUS, Some(entity))
                .is_some()
        {
            continue;
        }
        if let Some(mut spatial) = world.get_mut::<Spatial>(entity) {
            spatial.position = candidate;
        }
    }
}

fn perform_actions(world: &mut World) {
    for (_, player_entity) in sorted_entities_with::<Player>(world) {
        let action = world.get::<Player>(player_entity).and_then(|player| {
            let fire_pressed = player.fire && !player.fire_was_down;
            (player.status == PlayerStatus::Alive && player.fire).then(|| {
                (
                    player.player_id.clone(),
                    player.selected_weapon_id,
                    player.aim,
                    fire_pressed,
                )
            })
        });
        let Some((player_id, weapon_id, aim, fire_pressed)) = action else {
            continue;
        };

        if weapon_id == WeaponId::RemoteCharge {
            if fire_pressed {
                perform_remote_charge_action(world, player_entity, player_id);
            }
            continue;
        }
        let can_use = world
            .get::<Player>(player_entity)
            .is_some_and(|player| inventory::can_use(&player.inventory, weapon_id));
        if !can_use {
            continue;
        }

        match weapon_id {
            WeaponId::Sidearm
            | WeaponId::Scattergun
            | WeaponId::Grenade
            | WeaponId::Repeater
            | WeaponId::BoltDriver
            | WeaponId::BreachLauncher => {
                let requested = usize::from(weapon_tuning(weapon_id).projectiles_per_action);
                let active = active_projectile_count(world);
                if active.saturating_add(requested) > MAX_ACTIVE_PROJECTILES {
                    continue;
                }
                let projectile_ids =
                    fire_projectiles(world, player_entity, player_id.clone(), weapon_id, aim);
                spend_action(world, player_entity, weapon_id);
                emit_weapon_fire(world, player_id, weapon_id, projectile_ids);
            }
            WeaponId::Barricade | WeaponId::VolatileDrum | WeaponId::TripCharge => {
                match attempt_placement(world, player_entity, weapon_id) {
                    Ok(object_id) => {
                        spend_action(world, player_entity, weapon_id);
                        emit_weapon_fire(world, player_id, weapon_id, vec![object_id]);
                    }
                    Err(reason) => emit_event(
                        world,
                        GameplayEventKind::PlacementRejected(PlacementRejectedEvent {
                            player_id,
                            weapon_id,
                            reason,
                        }),
                    ),
                }
            }
            WeaponId::RemoteCharge => unreachable!("remote charge handled before match"),
        }
    }
}

fn perform_remote_charge_action(world: &mut World, player_entity: Entity, player_id: PlayerId) {
    let ready = world
        .get::<Player>(player_entity)
        .is_some_and(|player| inventory::ready(&player.inventory, WeaponId::RemoteCharge));
    if !ready {
        return;
    }
    let active_charges = sorted_entities_with::<ArenaObject>(world)
        .into_iter()
        .filter(|(_, entity)| {
            world.get::<ArenaObject>(*entity).is_some_and(|object| {
                object.kind == ArenaObjectKind::RemoteCharge
                    && object.status == ArenaObjectStatus::Active
                    && object.owner_player_id.as_ref() == Some(&player_id)
            })
        })
        .collect::<Vec<_>>();
    if active_charges.is_empty() {
        let can_place = world
            .get::<Player>(player_entity)
            .is_some_and(|player| inventory::can_use(&player.inventory, WeaponId::RemoteCharge));
        if !can_place {
            return;
        }
        match attempt_placement(world, player_entity, WeaponId::RemoteCharge) {
            Ok(object_id) => {
                spend_action(world, player_entity, WeaponId::RemoteCharge);
                emit_weapon_fire(world, player_id, WeaponId::RemoteCharge, vec![object_id]);
            }
            Err(reason) => emit_event(
                world,
                GameplayEventKind::PlacementRejected(PlacementRejectedEvent {
                    player_id,
                    weapon_id: WeaponId::RemoteCharge,
                    reason,
                }),
            ),
        }
        return;
    }

    let ids = active_charges
        .iter()
        .map(|(stable_id, _)| *stable_id)
        .collect::<Vec<_>>();
    let damage = weapon_tuning(WeaponId::RemoteCharge).damage;
    for (stable_id, _) in active_charges {
        queue_explosion(
            world,
            stable_id,
            damage,
            DamageSource {
                stable_id,
                player_id: Some(player_id.clone()),
            },
        );
    }
    let rapid_handling = has_milestone(world, MilestoneId::RapidHandling);
    if let Some(mut player) = world.get_mut::<Player>(player_entity) {
        inventory::start_cooldown(
            &mut player.inventory,
            WeaponId::RemoteCharge,
            rapid_handling,
        );
    }
    emit_weapon_fire(world, player_id, WeaponId::RemoteCharge, ids);
}

fn fire_projectiles(
    world: &mut World,
    player_entity: Entity,
    player_id: PlayerId,
    weapon_id: WeaponId,
    aim: Direction,
) -> Vec<StableId> {
    let tuning = weapon_tuning(weapon_id);
    let position = world
        .get::<Spatial>(player_entity)
        .map(|spatial| spatial.position)
        .expect("player spatial exists");
    let directions = if weapon_id == WeaponId::Scattergun {
        SCATTERGUN_SPREAD_OFFSETS
            .into_iter()
            .map(|offset| aim.spread(offset, SCATTERGUN_SPREAD_DENOMINATOR))
            .collect::<Vec<_>>()
    } else {
        vec![aim]
    };
    directions
        .into_iter()
        .map(|direction| {
            let projectile_id = allocate_stable_id(world);
            let projectile_entity = world
                .spawn((
                    StableEntity(projectile_id),
                    Spatial {
                        position: position.offset(direction, SIDEARM_MUZZLE_OFFSET),
                        radius: PROJECTILE_RADIUS,
                    },
                    Projectile {
                        kind: tuning
                            .projectile_kind
                            .expect("projectile action defines kind"),
                        owner_player_id: Some(player_id.clone()),
                        owner_enemy_id: None,
                        weapon_id: Some(weapon_id),
                        direction,
                        speed_per_tick: tuning.projectile_speed_per_tick,
                        damage: tuning.damage,
                        lifetime_ticks_remaining: tuning
                            .projectile_lifetime_ticks
                            .expect("projectile action defines lifetime"),
                        fuse_ticks_remaining: (weapon_id == WeaponId::Grenade)
                            .then_some(tuning.projectile_lifetime_ticks.expect("grenade fuse")),
                        penetrates_enemies: tuning.penetrates_enemies,
                        hit_enemy_ids: Vec::new(),
                        stopped: false,
                    },
                ))
                .id();
            register_stable_entity(world, projectile_id, projectile_entity);
            projectile_id
        })
        .collect()
}

fn spend_action(world: &mut World, player_entity: Entity, weapon_id: WeaponId) {
    let rapid_handling = has_milestone(world, MilestoneId::RapidHandling);
    if let Some(mut player) = world.get_mut::<Player>(player_entity) {
        inventory::spend_and_start_cooldown(&mut player.inventory, weapon_id, rapid_handling);
    }
}

fn emit_weapon_fire(
    world: &mut World,
    player_id: PlayerId,
    weapon_id: WeaponId,
    spawned_entity_ids: Vec<StableId>,
) {
    emit_event(
        world,
        GameplayEventKind::WeaponFire(WeaponFireEvent {
            player_id,
            weapon_id,
            spawned_entity_ids,
        }),
    );
}

fn remember_fire_state(world: &mut World) {
    for (_, entity) in sorted_entities_with::<Player>(world) {
        if let Some(mut player) = world.get_mut::<Player>(entity) {
            player.fire_was_down = player.fire;
        }
    }
}
