use bevy_ecs::{entity::Entity, world::World};

use super::super::{
    collision::arena_object_box,
    combat::{
        damage_arena_object, damage_enemy, damage_player, queue_weapon_explosion, DamageSource,
    },
    components::{ArenaObject, Enemy, Player, Projectile, Spatial},
    contracts::{ArenaObjectStatus, EnemyStatus, PlayerStatus, ProjectileKind, StableId},
    definitions::ARENA_HALF_EXTENT,
    geometry::{swept_circle_against_box, swept_circle_against_circle, SweepHitTime},
    state::{despawn_stable_entity, sorted_entities_with, EntityRegistry},
};

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum ProjectileHitKind {
    Player,
    Enemy,
    ArenaObject,
}

#[derive(Clone, Copy)]
struct ProjectileHit {
    time: SweepHitTime,
    target_id: StableId,
    entity: Entity,
    kind: ProjectileHitKind,
    solid: bool,
}

pub(super) fn projectile_system(world: &mut World) {
    for (projectile_id, projectile_entity) in sorted_entities_with::<Projectile>(world) {
        let Some(mut projectile) = world.get::<Projectile>(projectile_entity).cloned() else {
            continue;
        };
        projectile.lifetime_ticks_remaining = projectile.lifetime_ticks_remaining.saturating_sub(1);
        projectile.fuse_ticks_remaining = projectile
            .fuse_ticks_remaining
            .map(|remaining| remaining.saturating_sub(1));
        if let Some(mut state) = world.get_mut::<Projectile>(projectile_entity) {
            state.lifetime_ticks_remaining = projectile.lifetime_ticks_remaining;
            state.fuse_ticks_remaining = projectile.fuse_ticks_remaining;
        }
        let Some((previous_position, projectile_radius)) = world
            .get::<Spatial>(projectile_entity)
            .map(|spatial| (spatial.position, spatial.radius))
        else {
            continue;
        };

        if projectile.fuse_ticks_remaining == Some(0) {
            explode_projectile(
                world,
                projectile_id,
                projectile_entity,
                &projectile,
                previous_position,
            );
            continue;
        }
        if projectile.lifetime_ticks_remaining == 0 {
            if projectile.kind == ProjectileKind::BreachRound {
                explode_projectile(
                    world,
                    projectile_id,
                    projectile_entity,
                    &projectile,
                    previous_position,
                );
            } else {
                despawn_stable_entity(world, projectile_id, projectile_entity);
            }
            continue;
        }
        if projectile.stopped {
            continue;
        }

        let next_position =
            previous_position.offset(projectile.direction, projectile.speed_per_tick);
        let outside =
            next_position.x.abs() > ARENA_HALF_EXTENT || next_position.y.abs() > ARENA_HALF_EXTENT;
        if outside {
            match projectile.kind {
                ProjectileKind::Grenade => {
                    if let Some(mut state) = world.get_mut::<Projectile>(projectile_entity) {
                        state.stopped = true;
                    }
                }
                ProjectileKind::BreachRound => explode_projectile(
                    world,
                    projectile_id,
                    projectile_entity,
                    &projectile,
                    previous_position,
                ),
                _ => despawn_stable_entity(world, projectile_id, projectile_entity),
            }
            continue;
        }

        let hits = projectile_hits(
            world,
            &projectile,
            projectile_radius,
            previous_position,
            next_position,
        );
        match projectile.kind {
            ProjectileKind::Grenade => {
                if let Some(hit) = hits
                    .iter()
                    .find(|hit| hit.kind == ProjectileHitKind::ArenaObject && hit.solid)
                {
                    set_projectile_position(
                        world,
                        projectile_entity,
                        hit.time.position_between(previous_position, next_position),
                    );
                    if let Some(mut state) = world.get_mut::<Projectile>(projectile_entity) {
                        state.stopped = true;
                    }
                } else {
                    set_projectile_position(world, projectile_entity, next_position);
                }
            }
            ProjectileKind::BreachRound => {
                let impact = hits
                    .iter()
                    .find(|hit| hit.solid || hit.kind == ProjectileHitKind::Enemy);
                if let Some(hit) = impact {
                    explode_projectile(
                        world,
                        projectile_id,
                        projectile_entity,
                        &projectile,
                        hit.time.position_between(previous_position, next_position),
                    );
                } else {
                    detonate_crossed_non_solid_objects(world, projectile_id, &projectile, &hits);
                    set_projectile_position(world, projectile_entity, next_position);
                }
            }
            ProjectileKind::Bolt => {
                process_penetrating_hits(
                    world,
                    projectile_id,
                    projectile_entity,
                    &mut projectile,
                    &hits,
                );
                if world.get::<Projectile>(projectile_entity).is_some() {
                    set_projectile_position(world, projectile_entity, next_position);
                }
            }
            _ => {
                if let Some(hit) = hits.first().copied() {
                    apply_direct_hit(world, projectile_id, &projectile, hit);
                    despawn_stable_entity(world, projectile_id, projectile_entity);
                } else {
                    set_projectile_position(world, projectile_entity, next_position);
                }
            }
        }
    }
}

fn projectile_hits(
    world: &World,
    projectile: &Projectile,
    radius: i32,
    start: super::super::deterministic::Position,
    end: super::super::deterministic::Position,
) -> Vec<ProjectileHit> {
    let from_enemy = projectile.owner_enemy_id.is_some();
    let mut hits = world
        .resource::<EntityRegistry>()
        .entities
        .iter()
        .filter_map(|(target_id, target_entity)| {
            if from_enemy {
                if let Some(player) = world.get::<Player>(*target_entity) {
                    if player.status != PlayerStatus::Alive {
                        return None;
                    }
                    let spatial = world.get::<Spatial>(*target_entity)?;
                    return swept_circle_against_circle(
                        start,
                        end,
                        radius,
                        spatial.position,
                        spatial.radius,
                    )
                    .map(|time| ProjectileHit {
                        time,
                        target_id: *target_id,
                        entity: *target_entity,
                        kind: ProjectileHitKind::Player,
                        solid: true,
                    });
                }
            } else if let Some(enemy) = world.get::<Enemy>(*target_entity) {
                if enemy.status != EnemyStatus::Active
                    || projectile.hit_enemy_ids.contains(target_id)
                {
                    return None;
                }
                let spatial = world.get::<Spatial>(*target_entity)?;
                return swept_circle_against_circle(
                    start,
                    end,
                    radius,
                    spatial.position,
                    spatial.radius,
                )
                .map(|time| ProjectileHit {
                    time,
                    target_id: *target_id,
                    entity: *target_entity,
                    kind: ProjectileHitKind::Enemy,
                    solid: true,
                });
            }

            let object = world.get::<ArenaObject>(*target_entity)?;
            if object.status != ArenaObjectStatus::Active || (!object.solid && !object.volatile) {
                return None;
            }
            let spatial = world.get::<Spatial>(*target_entity)?;
            swept_circle_against_box(start, end, radius, arena_object_box(spatial, object)).map(
                |time| ProjectileHit {
                    time,
                    target_id: *target_id,
                    entity: *target_entity,
                    kind: ProjectileHitKind::ArenaObject,
                    solid: object.solid,
                },
            )
        })
        .collect::<Vec<_>>();
    hits.sort_unstable_by_key(|hit| (hit.time, hit.target_id));
    hits
}

fn process_penetrating_hits(
    world: &mut World,
    projectile_id: StableId,
    projectile_entity: Entity,
    projectile: &mut Projectile,
    hits: &[ProjectileHit],
) {
    let source = damage_source(projectile_id, projectile);
    let mut stopped = false;
    for hit in hits {
        if stopped {
            break;
        }
        match hit.kind {
            ProjectileHitKind::Enemy => {
                if world.get::<Enemy>(hit.entity).is_some() {
                    damage_enemy(world, hit.target_id, hit.entity, projectile.damage, &source);
                    projectile.hit_enemy_ids.push(hit.target_id);
                }
            }
            ProjectileHitKind::ArenaObject => {
                if world
                    .get::<ArenaObject>(hit.entity)
                    .is_some_and(|object| object.destructible)
                {
                    damage_arena_object(
                        world,
                        hit.target_id,
                        hit.entity,
                        projectile.damage,
                        &source,
                    );
                }
                stopped = hit.solid;
            }
            ProjectileHitKind::Player => {}
        }
    }
    if stopped {
        despawn_stable_entity(world, projectile_id, projectile_entity);
    } else if let Some(mut state) = world.get_mut::<Projectile>(projectile_entity) {
        state.hit_enemy_ids.clone_from(&projectile.hit_enemy_ids);
    }
}

fn apply_direct_hit(
    world: &mut World,
    projectile_id: StableId,
    projectile: &Projectile,
    hit: ProjectileHit,
) {
    let source = damage_source(projectile_id, projectile);
    match hit.kind {
        ProjectileHitKind::Player => {
            damage_player(world, hit.target_id, hit.entity, projectile.damage, &source)
        }
        ProjectileHitKind::Enemy => {
            damage_enemy(world, hit.target_id, hit.entity, projectile.damage, &source)
        }
        ProjectileHitKind::ArenaObject => {
            if world
                .get::<ArenaObject>(hit.entity)
                .is_some_and(|object| object.destructible)
            {
                damage_arena_object(world, hit.target_id, hit.entity, projectile.damage, &source);
            }
        }
    }
}

fn detonate_crossed_non_solid_objects(
    world: &mut World,
    projectile_id: StableId,
    projectile: &Projectile,
    hits: &[ProjectileHit],
) {
    let source = damage_source(projectile_id, projectile);
    for hit in hits
        .iter()
        .filter(|hit| hit.kind == ProjectileHitKind::ArenaObject && !hit.solid)
    {
        if world.get::<ArenaObject>(hit.entity).is_some() {
            damage_arena_object(world, hit.target_id, hit.entity, projectile.damage, &source);
        }
    }
}

fn explode_projectile(
    world: &mut World,
    projectile_id: StableId,
    projectile_entity: Entity,
    projectile: &Projectile,
    position: super::super::deterministic::Position,
) {
    let Some(owner_player_id) = projectile.owner_player_id.clone() else {
        despawn_stable_entity(world, projectile_id, projectile_entity);
        return;
    };
    let weapon_id = projectile
        .weapon_id
        .expect("player explosive projectile has weapon ID");
    queue_weapon_explosion(world, projectile_id, position, owner_player_id, weapon_id);
    despawn_stable_entity(world, projectile_id, projectile_entity);
}

fn damage_source(projectile_id: StableId, projectile: &Projectile) -> DamageSource {
    DamageSource {
        stable_id: projectile_id,
        player_id: projectile.owner_player_id.clone(),
    }
}

fn set_projectile_position(
    world: &mut World,
    projectile_entity: Entity,
    position: super::super::deterministic::Position,
) {
    if let Some(mut spatial) = world.get_mut::<Spatial>(projectile_entity) {
        spatial.position = position;
    }
}
