use bevy_ecs::{entity::Entity, world::World};

use super::super::{
    collision::arena_object_box,
    combat::{
        damage_arena_object, damage_enemy, damage_player, destroy_arena_object, DamageSource,
    },
    components::{ArenaObject, Enemy, Knockback, Player, Spatial},
    contracts::{
        ArenaObjectStatus, DamageEvent, EnemyStatus, ExplosionEvent, GameplayEventKind,
        PlayerStatus, StableId,
    },
    definitions::{KNOCKBACK_DURATION_TICKS, MAX_KNOCKBACK_PER_TICK, WORLD_UNITS_PER_METER},
    deterministic::{Direction, Position},
    geometry::{circle_materially_overlaps_box, circles_materially_overlap},
    state::{emit_event, EntityRegistry, ExplosionQueue, ExplosionRequest},
};

pub(super) fn explosion_system(world: &mut World) {
    loop {
        let next = world.resource_mut::<ExplosionQueue>().requests.pop_first();
        let Some((source_id, request)) = next else {
            break;
        };
        process_explosion(world, source_id, request);
    }
}

fn process_explosion(world: &mut World, source_id: StableId, request: ExplosionRequest) {
    if request.destroy_source_object {
        let Some(source_entity) = world
            .resource::<EntityRegistry>()
            .entities
            .get(&source_id)
            .copied()
        else {
            return;
        };
        let valid_source = world
            .get::<ArenaObject>(source_entity)
            .is_some_and(|object| {
                object.status == ArenaObjectStatus::Active && object.volatile && object.destructible
            });
        if !valid_source {
            return;
        }
        if let Some(trigger_damage) = request.trigger_damage {
            emit_event(
                world,
                GameplayEventKind::Damage(DamageEvent {
                    source_id: request.trigger_source_id,
                    source_player_id: request.owner_player_id.clone(),
                    target_id: source_id,
                    amount: trigger_damage,
                    remaining_health: 0,
                }),
            );
        }
        destroy_arena_object(world, source_id, source_entity, request.trigger_source_id);
    }

    let position = request.position;
    let affected = affected_entities(world, source_id, position, request.radius);
    emit_event(
        world,
        GameplayEventKind::Explosion(ExplosionEvent {
            source_id,
            owner_player_id: request.owner_player_id.clone(),
            position: position.to_public(),
            radius: request.radius as f32 / WORLD_UNITS_PER_METER as f32,
            damage: request.damage,
            knockback: (request.knockback_per_tick * i32::from(KNOCKBACK_DURATION_TICKS)) as f32
                / WORLD_UNITS_PER_METER as f32,
            affected_ids: affected.iter().map(|(stable_id, _)| *stable_id).collect(),
        }),
    );

    let source = DamageSource {
        stable_id: source_id,
        player_id: request.owner_player_id,
    };
    for (target_id, target_entity) in affected {
        let target_position = world
            .get::<Spatial>(target_entity)
            .map(|spatial| spatial.position);
        if world.get::<Player>(target_entity).is_some() {
            if let Some(target_position) = target_position {
                apply_knockback(
                    world,
                    target_entity,
                    position,
                    target_position,
                    request.knockback_per_tick,
                );
            }
            damage_player(world, target_id, target_entity, request.damage, &source);
        } else if world.get::<Enemy>(target_entity).is_some() {
            if let Some(target_position) = target_position {
                apply_knockback(
                    world,
                    target_entity,
                    position,
                    target_position,
                    request.knockback_per_tick,
                );
            }
            damage_enemy(world, target_id, target_entity, request.damage, &source);
        } else if world.get::<ArenaObject>(target_entity).is_some() {
            damage_arena_object(world, target_id, target_entity, request.damage, &source);
        }
    }
}

fn affected_entities(
    world: &World,
    source_id: StableId,
    position: Position,
    radius: i32,
) -> Vec<(StableId, Entity)> {
    world
        .resource::<EntityRegistry>()
        .entities
        .iter()
        .filter_map(|(stable_id, entity)| {
            if *stable_id == source_id {
                return None;
            }
            let spatial = world.get::<Spatial>(*entity)?;
            if let Some(player) = world.get::<Player>(*entity) {
                return (player.status == PlayerStatus::Alive
                    && circles_materially_overlap(
                        position,
                        radius,
                        spatial.position,
                        spatial.radius,
                    ))
                .then_some((*stable_id, *entity));
            }
            if let Some(enemy) = world.get::<Enemy>(*entity) {
                return (enemy.status == EnemyStatus::Active
                    && circles_materially_overlap(
                        position,
                        radius,
                        spatial.position,
                        spatial.radius,
                    ))
                .then_some((*stable_id, *entity));
            }
            let object = world.get::<ArenaObject>(*entity)?;
            (object.status == ArenaObjectStatus::Active
                && object.destructible
                && circle_materially_overlaps_box(
                    position,
                    radius,
                    arena_object_box(spatial, object),
                ))
            .then_some((*stable_id, *entity))
        })
        .collect()
}

fn apply_knockback(
    world: &mut World,
    entity: Entity,
    explosion_position: Position,
    target_position: Position,
    knockback_per_tick: i32,
) {
    let direction = if explosion_position == target_position {
        Direction::RIGHT
    } else {
        Direction::between(explosion_position, target_position)
    };
    let x = direction.x * knockback_per_tick / super::super::definitions::INPUT_UNITS;
    let y = direction.y * knockback_per_tick / super::super::definitions::INPUT_UNITS;
    if let Some(mut knockback) = world.get_mut::<Knockback>(entity) {
        knockback.x_per_tick =
            (knockback.x_per_tick + x).clamp(-MAX_KNOCKBACK_PER_TICK, MAX_KNOCKBACK_PER_TICK);
        knockback.y_per_tick =
            (knockback.y_per_tick + y).clamp(-MAX_KNOCKBACK_PER_TICK, MAX_KNOCKBACK_PER_TICK);
        knockback.ticks_remaining = knockback.ticks_remaining.max(KNOCKBACK_DURATION_TICKS);
    }
}
