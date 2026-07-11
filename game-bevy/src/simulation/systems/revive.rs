use bevy_ecs::{entity::Entity, world::World};

use super::super::{
    components::{Enemy, Knockback, Player, ReviveState, Spatial},
    contracts::{EnemyStatus, GameplayEventKind, PlayerReviveEvent, PlayerStatus},
    definitions::{REVIVE_BLOCK_RADIUS, REVIVE_HEALTH, REVIVE_RADIUS, REVIVE_REQUIRED_TICKS},
    deterministic::squared_distance,
    state::{emit_event, sorted_entities_with},
};

pub(super) fn revive_system(world: &mut World) {
    let downed = sorted_entities_with::<Player>(world)
        .into_iter()
        .filter(|(_, entity)| {
            world
                .get::<Player>(*entity)
                .is_some_and(|player| player.status == PlayerStatus::Downed)
        })
        .collect::<Vec<_>>();
    for (_, downed_entity) in downed {
        advance_revive(world, downed_entity);
    }
}

fn advance_revive(world: &mut World, downed_entity: Entity) {
    let Some(downed_position) = world
        .get::<Spatial>(downed_entity)
        .map(|spatial| spatial.position)
    else {
        return;
    };
    let blocked = sorted_entities_with::<Enemy>(world)
        .into_iter()
        .any(|(_, entity)| {
            world
                .get::<Enemy>(entity)
                .is_some_and(|enemy| enemy.status == EnemyStatus::Active)
                && world.get::<Spatial>(entity).is_some_and(|spatial| {
                    squared_distance(downed_position, spatial.position)
                        <= squared_radius(REVIVE_BLOCK_RADIUS)
                })
        });
    if blocked {
        reset_revive(world, downed_entity);
        return;
    }

    let reviver =
        sorted_entities_with::<Player>(world)
            .into_iter()
            .find_map(|(stable_id, entity)| {
                if entity == downed_entity {
                    return None;
                }
                let player = world.get::<Player>(entity)?;
                let spatial = world.get::<Spatial>(entity)?;
                (player.status == PlayerStatus::Alive
                    && squared_distance(downed_position, spatial.position)
                        <= squared_radius(REVIVE_RADIUS))
                .then(|| (stable_id, player.player_id.clone()))
            });
    let Some((_, reviver_player_id)) = reviver else {
        reset_revive(world, downed_entity);
        return;
    };

    let completed = {
        let Some(mut revive) = world.get_mut::<ReviveState>(downed_entity) else {
            return;
        };
        if revive.reviver_player_id.as_ref() == Some(&reviver_player_id) {
            revive.progress_ticks = revive.progress_ticks.saturating_add(1);
        } else {
            revive.reviver_player_id = Some(reviver_player_id.clone());
            revive.progress_ticks = 1;
        }
        revive.progress_ticks >= REVIVE_REQUIRED_TICKS
    };
    if !completed {
        return;
    }

    let revived_player_id = {
        let Some(mut player) = world.get_mut::<Player>(downed_entity) else {
            return;
        };
        player.status = PlayerStatus::Alive;
        player.health = REVIVE_HEALTH.min(player.maximum_health);
        player.movement = Default::default();
        player.fire = false;
        player.fire_was_down = false;
        player.player_id.clone()
    };
    reset_revive(world, downed_entity);
    if let Some(mut knockback) = world.get_mut::<Knockback>(downed_entity) {
        *knockback = Knockback::default();
    }
    emit_event(
        world,
        GameplayEventKind::PlayerRevive(PlayerReviveEvent {
            player_id: revived_player_id,
            reviver_player_id,
            restored_health: REVIVE_HEALTH,
        }),
    );
}

pub(crate) fn reset_revives_for_removed_player(
    world: &mut World,
    removed_player_id: &super::super::contracts::PlayerId,
) {
    for (_, entity) in sorted_entities_with::<ReviveState>(world) {
        let should_reset = world
            .get::<ReviveState>(entity)
            .is_some_and(|revive| revive.reviver_player_id.as_ref() == Some(removed_player_id));
        if should_reset {
            reset_revive(world, entity);
        }
    }
}

fn reset_revive(world: &mut World, entity: Entity) {
    if let Some(mut revive) = world.get_mut::<ReviveState>(entity) {
        *revive = ReviveState::default();
    }
}

fn squared_radius(radius: i32) -> u64 {
    (i64::from(radius) * i64::from(radius)) as u64
}
