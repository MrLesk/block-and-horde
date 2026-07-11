use bevy_ecs::{entity::Entity, world::World};

use super::super::{
    collision::first_solid_circle_collision,
    combat::{damage_arena_object, damage_player, DamageSource},
    components::{ArenaObject, Enemy, Player, Spatial},
    contracts::{EnemyStatus, PlayerId, PlayerStatus, StableId},
    definitions::{
        PLAYER_RADIUS, ZOMBIE_CONTACT_COOLDOWN_TICKS, ZOMBIE_CONTACT_DAMAGE, ZOMBIE_RADIUS,
        ZOMBIE_SPEED_PER_TICK, ZOMBIE_STRUCTURE_DAMAGE,
    },
    deterministic::{squared_distance, Direction, Position},
    geometry::circles_materially_overlap,
    state::{sorted_entities_with, MatchState},
};

pub(super) fn enemy_system(world: &mut World) {
    let host_tick = world.resource::<MatchState>().host_tick;
    for (enemy_id, enemy_entity) in sorted_entities_with::<Enemy>(world) {
        activate_and_tick_cooldown(world, enemy_entity, host_tick);
        let Some(enemy) = world.get::<Enemy>(enemy_entity) else {
            continue;
        };
        if enemy.status != EnemyStatus::Active {
            continue;
        }
        let Some(enemy_position) = world
            .get::<Spatial>(enemy_entity)
            .map(|spatial| spatial.position)
        else {
            continue;
        };
        let Some((_, _, target_player_id, target_position)) =
            nearest_alive_player(world, enemy_position)
        else {
            if let Some(mut enemy) = world.get_mut::<Enemy>(enemy_entity) {
                enemy.target_player_id = None;
            }
            continue;
        };
        if let Some(mut enemy) = world.get_mut::<Enemy>(enemy_entity) {
            enemy.target_player_id = Some(target_player_id);
        }

        let candidate = enemy_position
            .offset(
                Direction::between(enemy_position, target_position),
                ZOMBIE_SPEED_PER_TICK,
            )
            .clamped_to_arena(ZOMBIE_RADIUS);
        if let Some((object_id, object_entity)) =
            first_solid_circle_collision(world, candidate, ZOMBIE_RADIUS)
        {
            attack_blocking_object(world, enemy_id, enemy_entity, object_id, object_entity);
            continue;
        }
        if let Some((player_id, player_entity)) =
            first_alive_player_collision(world, candidate, ZOMBIE_RADIUS)
        {
            attack_player(world, enemy_id, enemy_entity, player_id, player_entity);
            continue;
        }
        if let Some(mut spatial) = world.get_mut::<Spatial>(enemy_entity) {
            spatial.position = candidate;
        }
    }
}

fn activate_and_tick_cooldown(world: &mut World, entity: Entity, host_tick: u64) {
    let Some(mut enemy) = world.get_mut::<Enemy>(entity) else {
        return;
    };
    if enemy.status == EnemyStatus::Spawning && host_tick >= enemy.activation_tick {
        enemy.status = EnemyStatus::Active;
    }
    if enemy.status == EnemyStatus::Active {
        enemy.contact_cooldown_ticks_remaining =
            enemy.contact_cooldown_ticks_remaining.saturating_sub(1);
    }
}

fn nearest_alive_player(
    world: &World,
    enemy_position: Position,
) -> Option<(StableId, Entity, PlayerId, Position)> {
    sorted_entities_with::<Player>(world)
        .into_iter()
        .filter_map(|(stable_id, entity)| {
            let player = world.get::<Player>(entity)?;
            let spatial = world.get::<Spatial>(entity)?;
            (player.status == PlayerStatus::Alive).then(|| {
                (
                    stable_id,
                    entity,
                    player.player_id.clone(),
                    spatial.position,
                )
            })
        })
        .min_by_key(|(stable_id, _, _, position)| {
            (squared_distance(enemy_position, *position), *stable_id)
        })
}

fn first_alive_player_collision(
    world: &World,
    center: Position,
    radius: i32,
) -> Option<(StableId, Entity)> {
    sorted_entities_with::<Player>(world)
        .into_iter()
        .find(|(_, entity)| {
            world
                .get::<Player>(*entity)
                .is_some_and(|player| player.status == PlayerStatus::Alive)
                && world.get::<Spatial>(*entity).is_some_and(|spatial| {
                    circles_materially_overlap(center, radius, spatial.position, PLAYER_RADIUS)
                })
        })
}

fn attack_blocking_object(
    world: &mut World,
    enemy_id: StableId,
    enemy_entity: Entity,
    object_id: StableId,
    object_entity: Entity,
) {
    let can_attack = world
        .get::<Enemy>(enemy_entity)
        .is_some_and(|enemy| enemy.contact_cooldown_ticks_remaining == 0);
    let destructible = world
        .get::<ArenaObject>(object_entity)
        .is_some_and(|object| object.destructible);
    if !can_attack || !destructible {
        return;
    }
    damage_arena_object(
        world,
        object_id,
        object_entity,
        ZOMBIE_STRUCTURE_DAMAGE,
        &DamageSource {
            stable_id: enemy_id,
            player_id: None,
        },
    );
    if let Some(mut enemy) = world.get_mut::<Enemy>(enemy_entity) {
        enemy.contact_cooldown_ticks_remaining = ZOMBIE_CONTACT_COOLDOWN_TICKS;
    }
}

fn attack_player(
    world: &mut World,
    enemy_id: StableId,
    enemy_entity: Entity,
    player_id: StableId,
    player_entity: Entity,
) {
    let can_attack = world
        .get::<Enemy>(enemy_entity)
        .is_some_and(|enemy| enemy.contact_cooldown_ticks_remaining == 0);
    if !can_attack {
        return;
    }
    damage_player(
        world,
        player_id,
        player_entity,
        ZOMBIE_CONTACT_DAMAGE,
        &DamageSource {
            stable_id: enemy_id,
            player_id: None,
        },
    );
    if let Some(mut enemy) = world.get_mut::<Enemy>(enemy_entity) {
        enemy.contact_cooldown_ticks_remaining = ZOMBIE_CONTACT_COOLDOWN_TICKS;
    }
}
