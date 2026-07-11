use bevy_ecs::{entity::Entity, world::World};

use super::super::{
    collision::first_solid_circle_collision,
    combat::{damage_arena_object, damage_player, DamageSource},
    components::{ArenaObject, Enemy, Player, Projectile, Spatial, StableEntity},
    contracts::{EnemyKind, EnemyStatus, PlayerId, PlayerStatus, ProjectileKind, StableId},
    definitions::{
        enemy_tuning, PLAYER_RADIUS, SPITTER_MAXIMUM_RANGE, SPITTER_MINIMUM_RANGE,
        SPITTER_PROJECTILE_DAMAGE, SPITTER_PROJECTILE_LIFETIME_TICKS, SPITTER_PROJECTILE_RADIUS,
        SPITTER_PROJECTILE_SPEED_PER_TICK,
    },
    deterministic::{squared_distance, Direction, Position},
    geometry::circles_materially_overlap,
    limits::MAX_ACTIVE_PROJECTILES,
    navigation::{first_blocking_structure, has_line_of_sight, next_waypoint},
    state::{
        active_projectile_count, allocate_stable_id, register_stable_entity, sorted_entities_with,
        MatchState,
    },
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
        let kind = enemy.kind;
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

        if kind == EnemyKind::Spitter {
            update_spitter(
                world,
                enemy_id,
                enemy_entity,
                enemy_position,
                target_position,
            );
        } else {
            update_melee_enemy(
                world,
                enemy_id,
                enemy_entity,
                enemy_position,
                target_position,
            );
        }
    }
}

fn update_melee_enemy(
    world: &mut World,
    enemy_id: StableId,
    enemy_entity: Entity,
    enemy_position: Position,
    target_position: Position,
) {
    let Some(enemy) = world.get::<Enemy>(enemy_entity) else {
        return;
    };
    let tuning = *enemy_tuning(enemy.kind);
    if has_line_of_sight(world, enemy_position, target_position, tuning.radius) {
        move_or_attack(
            world,
            enemy_id,
            enemy_entity,
            enemy_position,
            target_position,
            tuning.speed_per_tick,
            tuning.radius,
        );
        return;
    }
    if let Some(waypoint) = next_waypoint(
        world,
        enemy_position,
        target_position,
        enemy.kind,
        tuning.radius,
    ) {
        let candidate = enemy_position.offset(
            Direction::between(enemy_position, waypoint),
            tuning.speed_per_tick,
        );
        try_move_enemy(world, enemy_entity, candidate, tuning.radius);
        return;
    }
    if let Some((_, entity)) =
        first_blocking_structure(world, enemy_position, target_position, tuning.radius)
    {
        if let Some(destination) = world.get::<Spatial>(entity).map(|spatial| spatial.position) {
            move_or_attack(
                world,
                enemy_id,
                enemy_entity,
                enemy_position,
                destination,
                tuning.speed_per_tick,
                tuning.radius,
            );
        }
    }
}

fn update_spitter(
    world: &mut World,
    enemy_id: StableId,
    enemy_entity: Entity,
    enemy_position: Position,
    target_position: Position,
) {
    let visible = has_line_of_sight(
        world,
        enemy_position,
        target_position,
        SPITTER_PROJECTILE_RADIUS,
    );
    let distance = squared_distance(enemy_position, target_position);
    let minimum_squared = i64::from(SPITTER_MINIMUM_RANGE).pow(2) as u64;
    let maximum_squared = i64::from(SPITTER_MAXIMUM_RANGE).pow(2) as u64;

    if visible && (minimum_squared..=maximum_squared).contains(&distance) {
        fire_spit(
            world,
            enemy_id,
            enemy_entity,
            enemy_position,
            target_position,
        );
        return;
    }
    if visible && distance < minimum_squared {
        let tuning = *enemy_tuning(EnemyKind::Spitter);
        let retreat = enemy_position.offset(
            Direction::between(target_position, enemy_position),
            tuning.speed_per_tick,
        );
        try_move_enemy(world, enemy_entity, retreat, tuning.radius);
        return;
    }
    if !visible {
        if let Some((_, blocker_entity)) = first_blocking_structure(
            world,
            enemy_position,
            target_position,
            SPITTER_PROJECTILE_RADIUS,
        ) {
            if let Some(blocker_position) = world
                .get::<Spatial>(blocker_entity)
                .map(|spatial| spatial.position)
            {
                let blocker_distance = squared_distance(enemy_position, blocker_position);
                if blocker_distance <= maximum_squared {
                    fire_spit(
                        world,
                        enemy_id,
                        enemy_entity,
                        enemy_position,
                        blocker_position,
                    );
                } else {
                    let tuning = *enemy_tuning(EnemyKind::Spitter);
                    move_or_attack(
                        world,
                        enemy_id,
                        enemy_entity,
                        enemy_position,
                        blocker_position,
                        tuning.speed_per_tick,
                        tuning.radius,
                    );
                }
                return;
            }
        }
    }

    if visible && distance > maximum_squared {
        let tuning = *enemy_tuning(EnemyKind::Spitter);
        if has_line_of_sight(world, enemy_position, target_position, tuning.radius) {
            let candidate = enemy_position.offset(
                Direction::between(enemy_position, target_position),
                tuning.speed_per_tick,
            );
            try_move_enemy(world, enemy_entity, candidate, tuning.radius);
        } else if let Some(waypoint) = next_waypoint(
            world,
            enemy_position,
            target_position,
            EnemyKind::Spitter,
            tuning.radius,
        ) {
            let candidate = enemy_position.offset(
                Direction::between(enemy_position, waypoint),
                tuning.speed_per_tick,
            );
            try_move_enemy(world, enemy_entity, candidate, tuning.radius);
        } else if let Some((_, blocker_entity)) =
            first_blocking_structure(world, enemy_position, target_position, tuning.radius)
        {
            if let Some(blocker_position) = world
                .get::<Spatial>(blocker_entity)
                .map(|spatial| spatial.position)
            {
                move_or_attack(
                    world,
                    enemy_id,
                    enemy_entity,
                    enemy_position,
                    blocker_position,
                    tuning.speed_per_tick,
                    tuning.radius,
                );
            }
        }
        return;
    }

    let tuning = *enemy_tuning(EnemyKind::Spitter);
    if let Some(destination) = next_waypoint(
        world,
        enemy_position,
        target_position,
        EnemyKind::Spitter,
        tuning.radius,
    ) {
        move_or_attack(
            world,
            enemy_id,
            enemy_entity,
            enemy_position,
            destination,
            tuning.speed_per_tick,
            tuning.radius,
        );
    }
}

fn move_or_attack(
    world: &mut World,
    enemy_id: StableId,
    enemy_entity: Entity,
    enemy_position: Position,
    destination: Position,
    speed_per_tick: i32,
    radius: i32,
) {
    let candidate = enemy_position
        .offset(
            Direction::between(enemy_position, destination),
            speed_per_tick,
        )
        .clamped_to_arena(radius);
    if let Some((object_id, object_entity)) = first_solid_circle_collision(world, candidate, radius)
    {
        attack_blocking_object(world, enemy_id, enemy_entity, object_id, object_entity);
        return;
    }
    if let Some((player_id, player_entity)) = first_alive_player_collision(world, candidate, radius)
    {
        attack_player(world, enemy_id, enemy_entity, player_id, player_entity);
        return;
    }
    try_move_enemy(world, enemy_entity, candidate, radius);
}

fn try_move_enemy(world: &mut World, enemy_entity: Entity, candidate: Position, radius: i32) {
    let candidate = candidate.clamped_to_arena(radius);
    if first_solid_circle_collision(world, candidate, radius).is_some()
        || first_alive_player_collision(world, candidate, radius).is_some()
    {
        return;
    }
    if let Some(mut spatial) = world.get_mut::<Spatial>(enemy_entity) {
        spatial.position = candidate;
    }
}

fn fire_spit(
    world: &mut World,
    enemy_id: StableId,
    enemy_entity: Entity,
    position: Position,
    target_position: Position,
) {
    let can_attack = world
        .get::<Enemy>(enemy_entity)
        .is_some_and(|enemy| enemy.contact_cooldown_ticks_remaining == 0);
    if !can_attack || active_projectile_count(world) >= MAX_ACTIVE_PROJECTILES {
        return;
    }
    let direction = Direction::between(position, target_position);
    let projectile_id = allocate_stable_id(world);
    let projectile_entity = world
        .spawn((
            StableEntity(projectile_id),
            Spatial {
                position: position.offset(
                    direction,
                    enemy_tuning(EnemyKind::Spitter).radius + SPITTER_PROJECTILE_RADIUS,
                ),
                radius: SPITTER_PROJECTILE_RADIUS,
            },
            Projectile {
                kind: ProjectileKind::Spit,
                owner_player_id: None,
                owner_enemy_id: Some(enemy_id),
                weapon_id: None,
                direction,
                speed_per_tick: SPITTER_PROJECTILE_SPEED_PER_TICK,
                damage: SPITTER_PROJECTILE_DAMAGE,
                lifetime_ticks_remaining: SPITTER_PROJECTILE_LIFETIME_TICKS,
                fuse_ticks_remaining: None,
                penetrates_enemies: false,
                hit_enemy_ids: Vec::new(),
                stopped: false,
            },
        ))
        .id();
    register_stable_entity(world, projectile_id, projectile_entity);
    if let Some(mut enemy) = world.get_mut::<Enemy>(enemy_entity) {
        enemy.contact_cooldown_ticks_remaining =
            enemy_tuning(EnemyKind::Spitter).attack_cooldown_ticks;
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
    let Some(enemy) = world.get::<Enemy>(enemy_entity) else {
        return;
    };
    let tuning = *enemy_tuning(enemy.kind);
    let can_attack = enemy.contact_cooldown_ticks_remaining == 0;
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
        tuning.structure_damage,
        &DamageSource {
            stable_id: enemy_id,
            player_id: None,
        },
    );
    if let Some(mut enemy) = world.get_mut::<Enemy>(enemy_entity) {
        enemy.contact_cooldown_ticks_remaining = tuning.attack_cooldown_ticks;
    }
}

fn attack_player(
    world: &mut World,
    enemy_id: StableId,
    enemy_entity: Entity,
    player_id: StableId,
    player_entity: Entity,
) {
    let Some(enemy) = world.get::<Enemy>(enemy_entity) else {
        return;
    };
    let tuning = *enemy_tuning(enemy.kind);
    if enemy.contact_cooldown_ticks_remaining != 0 {
        return;
    }
    damage_player(
        world,
        player_id,
        player_entity,
        tuning.contact_damage,
        &DamageSource {
            stable_id: enemy_id,
            player_id: None,
        },
    );
    if let Some(mut enemy) = world.get_mut::<Enemy>(enemy_entity) {
        enemy.contact_cooldown_ticks_remaining = tuning.attack_cooldown_ticks;
    }
}
