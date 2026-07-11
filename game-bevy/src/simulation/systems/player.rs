use bevy_ecs::world::World;

use super::super::{
    collision::{first_active_actor_circle_collision, first_solid_circle_collision},
    components::{Player, Projectile, Spatial, StableEntity},
    contracts::{
        GameplayEventKind, PlacementRejectedEvent, PlayerStatus, WeaponFireEvent, WeaponId,
    },
    definitions::{
        PLAYER_RADIUS, PLAYER_SPEED_PER_TICK, PROJECTILE_LIFETIME_TICKS, PROJECTILE_RADIUS,
        SIDEARM_MUZZLE_OFFSET,
    },
    inventory,
    placement::attempt_placement,
    state::{allocate_stable_id, emit_event, register_stable_entity, sorted_entities_with},
};

pub(super) fn player_system(world: &mut World) {
    move_players(world);
    perform_actions(world);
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
    for (_, entity) in sorted_entities_with::<Player>(world) {
        let action = world.get::<Player>(entity).and_then(|player| {
            (player.status == PlayerStatus::Alive
                && player.fire
                && inventory::can_use(&player.inventory, player.selected_weapon_id))
            .then(|| {
                (
                    player.player_id.clone(),
                    player.selected_weapon_id,
                    player.aim,
                )
            })
        });
        let Some((player_id, weapon_id, aim)) = action else {
            continue;
        };
        match weapon_id {
            WeaponId::Sidearm => {
                let tuning = super::super::definitions::weapon_tuning(WeaponId::Sidearm);
                let position = world
                    .get::<Spatial>(entity)
                    .map(|spatial| spatial.position)
                    .expect("player spatial exists");
                let projectile_id = allocate_stable_id(world);
                let projectile_entity = world
                    .spawn((
                        StableEntity(projectile_id),
                        Spatial {
                            position: position.offset(aim, SIDEARM_MUZZLE_OFFSET),
                            radius: PROJECTILE_RADIUS,
                        },
                        Projectile {
                            owner_player_id: player_id.clone(),
                            weapon_id,
                            direction: aim,
                            speed_per_tick: tuning.projectile_speed_per_tick,
                            damage: tuning.damage,
                            lifetime_ticks_remaining: PROJECTILE_LIFETIME_TICKS,
                        },
                    ))
                    .id();
                register_stable_entity(world, projectile_id, projectile_entity);
                if let Some(mut player) = world.get_mut::<Player>(entity) {
                    inventory::spend_and_start_cooldown(&mut player.inventory, weapon_id);
                }
                emit_event(
                    world,
                    GameplayEventKind::WeaponFire(WeaponFireEvent {
                        player_id,
                        weapon_id,
                        projectile_ids: vec![projectile_id],
                    }),
                );
            }
            WeaponId::Barricade | WeaponId::VolatileDrum => {
                match attempt_placement(world, entity, weapon_id) {
                    Ok(_) => {
                        if let Some(mut player) = world.get_mut::<Player>(entity) {
                            inventory::spend_and_start_cooldown(&mut player.inventory, weapon_id);
                        }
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
            _ => {}
        }
    }
}
