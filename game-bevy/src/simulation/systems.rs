use bevy_app::{App, Update};
use bevy_ecs::{entity::Entity, prelude::World, schedule::IntoScheduleConfigs};

use super::{
    components::{Enemy, Player, Projectile, Spatial, StableEntity},
    contracts::{
        DamageEvent, EnemyDefeatEvent, EnemyKind, EnemyStatus, GameplayEventKind, MatchEndEvent,
        MatchEndReason, MatchPhase, MatchResult, PlayerDownEvent, PlayerStatus, StableId,
        WaveStatus, WaveTransitionEvent, WeaponFireEvent, WeaponId, WeaponSwitchIntent,
    },
    definitions::{
        ARENA_HALF_EXTENT, ENEMY_SPAWN_WARNING_TICKS, ENTRANCE_POSITIONS, ENTRANCE_SEED_DOMAIN,
        PLAYER_RADIUS, PLAYER_SPEED_PER_TICK, PROJECTILE_LIFETIME_TICKS, PROJECTILE_RADIUS,
        SIDEARM_COOLDOWN_TICKS, SIDEARM_DAMAGE, SIDEARM_MUZZLE_OFFSET,
        SIDEARM_PROJECTILE_SPEED_PER_TICK, WAVE_ONE_SPAWN_INTERVAL_TICKS,
        ZOMBIE_CONTACT_COOLDOWN_TICKS, ZOMBIE_CONTACT_DAMAGE, ZOMBIE_MAX_HEALTH, ZOMBIE_RADIUS,
        ZOMBIE_SCORE, ZOMBIE_SPEED_PER_TICK,
    },
    deterministic::{deterministic_choice, overlaps, Direction, Position},
    state::{
        allocate_stable_id, despawn_stable_entity, emit_event, register_stable_entity,
        EntityRegistry, MatchState,
    },
};

pub(crate) fn configure_app(app: &mut App) {
    app.add_systems(
        Update,
        (
            advance_tick_system,
            apply_inputs_system,
            cooldown_system,
            player_action_system,
            projectile_system,
            wave_spawn_system,
            enemy_system,
            wave_status_system,
            match_failure_system,
        )
            .chain(),
    );
}

fn advance_tick_system(world: &mut World) {
    let mut state = world.resource_mut::<MatchState>();
    if state.phase != MatchPhase::Running {
        return;
    }
    state.host_tick = state.host_tick.wrapping_add(1);
    state.survival_time_ticks = state.survival_time_ticks.wrapping_add(1);
}

fn apply_inputs_system(world: &mut World) {
    if world.resource::<MatchState>().phase != MatchPhase::Running {
        return;
    }

    for (_, entity) in sorted_entities_with::<Player>(world) {
        let player = world.get_mut::<Player>(entity);
        let Some(mut player) = player else {
            continue;
        };
        while let Some(input) = player.queued_inputs.pop_front() {
            player.last_applied_sequence = Some(input.sequence);
            player.movement = input.movement;
            if !input.aim.is_zero() {
                player.aim = input.aim;
            }
            player.fire = input.fire;
            if matches!(
                input.weapon_switch,
                WeaponSwitchIntent::None
                    | WeaponSwitchIntent::Next
                    | WeaponSwitchIntent::Previous
                    | WeaponSwitchIntent::Sidearm
            ) {
                player.selected_weapon_id = WeaponId::Sidearm;
            }
        }
    }
}

fn cooldown_system(world: &mut World) {
    if world.resource::<MatchState>().phase != MatchPhase::Running {
        return;
    }

    for (_, entity) in sorted_entities_with::<Player>(world) {
        if let Some(mut player) = world.get_mut::<Player>(entity) {
            player.cooldown_ticks_remaining = player.cooldown_ticks_remaining.saturating_sub(1);
        }
    }
}

fn player_action_system(world: &mut World) {
    if world.resource::<MatchState>().phase != MatchPhase::Running {
        return;
    }

    let players = sorted_entities_with::<Player>(world);
    for (_, entity) in &players {
        let Some(player) = world.get::<Player>(*entity) else {
            continue;
        };
        if player.status != PlayerStatus::Alive {
            continue;
        }
        let movement = player.movement;
        if !movement.is_zero() {
            let Some(spatial) = world.get::<Spatial>(*entity) else {
                continue;
            };
            let position = spatial
                .position
                .offset(movement, PLAYER_SPEED_PER_TICK)
                .clamped_to_arena(PLAYER_RADIUS);
            if let Some(mut spatial) = world.get_mut::<Spatial>(*entity) {
                spatial.position = position;
            }
        }
    }

    let mut shots = Vec::new();
    for (stable_id, entity) in players {
        let Some(player) = world.get::<Player>(entity) else {
            continue;
        };
        if player.status == PlayerStatus::Alive
            && player.fire
            && player.selected_weapon_id == WeaponId::Sidearm
            && player.cooldown_ticks_remaining == 0
        {
            let position = world
                .get::<Spatial>(entity)
                .map(|spatial| spatial.position)
                .unwrap_or(Position::ZERO);
            shots.push((
                stable_id,
                entity,
                player.player_id.clone(),
                position,
                player.aim,
            ));
        }
    }

    for (_, player_entity, player_id, position, aim) in shots {
        if let Some(mut player) = world.get_mut::<Player>(player_entity) {
            player.cooldown_ticks_remaining = SIDEARM_COOLDOWN_TICKS;
        }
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
                    weapon_id: WeaponId::Sidearm,
                    direction: aim,
                    speed_per_tick: SIDEARM_PROJECTILE_SPEED_PER_TICK,
                    damage: SIDEARM_DAMAGE,
                    lifetime_ticks_remaining: PROJECTILE_LIFETIME_TICKS,
                },
            ))
            .id();
        register_stable_entity(world, projectile_id, projectile_entity);
        emit_event(
            world,
            GameplayEventKind::WeaponFire(WeaponFireEvent {
                player_id,
                weapon_id: WeaponId::Sidearm,
                projectile_ids: vec![projectile_id],
            }),
        );
    }
}

fn projectile_system(world: &mut World) {
    if world.resource::<MatchState>().phase != MatchPhase::Running {
        return;
    }

    let projectiles = sorted_entities_with::<Projectile>(world);
    for (projectile_id, projectile_entity) in projectiles {
        let Some(projectile) = world.get::<Projectile>(projectile_entity) else {
            continue;
        };
        let direction = projectile.direction;
        let speed_per_tick = projectile.speed_per_tick;
        let damage = projectile.damage;
        let owner_player_id = projectile.owner_player_id.clone();

        if let Some(mut projectile) = world.get_mut::<Projectile>(projectile_entity) {
            projectile.lifetime_ticks_remaining =
                projectile.lifetime_ticks_remaining.saturating_sub(1);
        }
        let Some(spatial) = world.get::<Spatial>(projectile_entity) else {
            continue;
        };
        let position = spatial.position.offset(direction, speed_per_tick);
        if let Some(mut spatial) = world.get_mut::<Spatial>(projectile_entity) {
            spatial.position = position;
        }

        let expired = world
            .get::<Projectile>(projectile_entity)
            .is_none_or(|projectile| projectile.lifetime_ticks_remaining == 0);
        let outside = position.x.abs() > ARENA_HALF_EXTENT || position.y.abs() > ARENA_HALF_EXTENT;
        if expired || outside {
            despawn_stable_entity(world, projectile_id, projectile_entity);
            continue;
        }

        let hit = sorted_entities_with::<Enemy>(world)
            .into_iter()
            .find(|(_, enemy_entity)| {
                let Some(enemy) = world.get::<Enemy>(*enemy_entity) else {
                    return false;
                };
                if enemy.status != EnemyStatus::Active {
                    return false;
                }
                let Some(enemy_spatial) = world.get::<Spatial>(*enemy_entity) else {
                    return false;
                };
                overlaps(
                    position,
                    PROJECTILE_RADIUS,
                    enemy_spatial.position,
                    enemy_spatial.radius,
                )
            });

        let Some((enemy_id, enemy_entity)) = hit else {
            continue;
        };
        let remaining_health = if let Some(mut enemy) = world.get_mut::<Enemy>(enemy_entity) {
            enemy.health = enemy.health.saturating_sub(damage);
            enemy.health
        } else {
            continue;
        };
        emit_event(
            world,
            GameplayEventKind::Damage(DamageEvent {
                source_id: Some(projectile_id),
                target_id: enemy_id,
                amount: damage,
                remaining_health,
            }),
        );
        despawn_stable_entity(world, projectile_id, projectile_entity);

        if remaining_health == 0 {
            despawn_stable_entity(world, enemy_id, enemy_entity);
            {
                let mut state = world.resource_mut::<MatchState>();
                state.score = state.score.saturating_add(ZOMBIE_SCORE);
                state.enemy_defeats = state.enemy_defeats.saturating_add(1);
            }
            emit_event(
                world,
                GameplayEventKind::EnemyDefeat(EnemyDefeatEvent {
                    enemy_id,
                    player_id: Some(owner_player_id),
                    score_awarded: ZOMBIE_SCORE,
                    momentum_credits_awarded: 0,
                }),
            );
        }
    }
}

fn wave_spawn_system(world: &mut World) {
    if world.resource::<MatchState>().phase != MatchPhase::Running {
        return;
    }

    let (host_tick, run_seed, spawn_counter, should_spawn) = {
        let state = world.resource::<MatchState>();
        (
            state.host_tick,
            state.run_seed,
            state.spawn_counter,
            state.remaining_to_spawn > 0 && state.host_tick >= state.next_spawn_tick,
        )
    };
    if !should_spawn {
        return;
    }

    let entrance_index = deterministic_choice(
        run_seed,
        ENTRANCE_SEED_DOMAIN,
        spawn_counter,
        ENTRANCE_POSITIONS.len(),
    );
    let (x, y) = ENTRANCE_POSITIONS[entrance_index];
    let enemy_id = allocate_stable_id(world);
    let enemy_entity = world
        .spawn((
            StableEntity(enemy_id),
            Spatial {
                position: Position::new(x, y),
                radius: ZOMBIE_RADIUS,
            },
            Enemy {
                kind: EnemyKind::Zombie,
                health: ZOMBIE_MAX_HEALTH,
                maximum_health: ZOMBIE_MAX_HEALTH,
                status: EnemyStatus::Spawning,
                activation_tick: host_tick + ENEMY_SPAWN_WARNING_TICKS,
                target_player_id: None,
                contact_cooldown_ticks_remaining: 0,
            },
        ))
        .id();
    register_stable_entity(world, enemy_id, enemy_entity);

    let mut state = world.resource_mut::<MatchState>();
    state.remaining_to_spawn = state.remaining_to_spawn.saturating_sub(1);
    state.spawn_counter = state.spawn_counter.wrapping_add(1);
    state.next_spawn_tick = state
        .next_spawn_tick
        .saturating_add(WAVE_ONE_SPAWN_INTERVAL_TICKS);
}

fn enemy_system(world: &mut World) {
    if world.resource::<MatchState>().phase != MatchPhase::Running {
        return;
    }

    let host_tick = world.resource::<MatchState>().host_tick;
    let enemies = sorted_entities_with::<Enemy>(world);
    for (enemy_id, enemy_entity) in enemies {
        let Some(enemy) = world.get::<Enemy>(enemy_entity) else {
            continue;
        };
        if enemy.status == EnemyStatus::Spawning && host_tick >= enemy.activation_tick {
            if let Some(mut enemy) = world.get_mut::<Enemy>(enemy_entity) {
                enemy.status = EnemyStatus::Active;
            }
        }
        let Some(enemy) = world.get::<Enemy>(enemy_entity) else {
            continue;
        };
        if enemy.status != EnemyStatus::Active {
            continue;
        }
        if let Some(mut enemy) = world.get_mut::<Enemy>(enemy_entity) {
            enemy.contact_cooldown_ticks_remaining =
                enemy.contact_cooldown_ticks_remaining.saturating_sub(1);
        }

        let Some(enemy_position) = world
            .get::<Spatial>(enemy_entity)
            .map(|spatial| spatial.position)
        else {
            continue;
        };
        let target = alive_players(world)
            .into_iter()
            .min_by_key(|(stable_id, _, _, position)| {
                (
                    super::deterministic::squared_distance(enemy_position, *position),
                    *stable_id,
                )
            });
        let Some((player_stable_id, player_entity, player_id, player_position)) = target else {
            if let Some(mut enemy) = world.get_mut::<Enemy>(enemy_entity) {
                enemy.target_player_id = None;
            }
            continue;
        };
        if let Some(mut enemy) = world.get_mut::<Enemy>(enemy_entity) {
            enemy.target_player_id = Some(player_id.clone());
        }

        let direction = Direction::between(enemy_position, player_position);
        let new_position = enemy_position
            .offset(direction, ZOMBIE_SPEED_PER_TICK)
            .clamped_to_arena(ZOMBIE_RADIUS);
        if let Some(mut spatial) = world.get_mut::<Spatial>(enemy_entity) {
            spatial.position = new_position;
        }

        let can_attack = world
            .get::<Enemy>(enemy_entity)
            .is_some_and(|enemy| enemy.contact_cooldown_ticks_remaining == 0);
        let player_is_alive = world
            .get::<Player>(player_entity)
            .is_some_and(|player| player.status == PlayerStatus::Alive);
        if !can_attack
            || !player_is_alive
            || !overlaps(new_position, ZOMBIE_RADIUS, player_position, PLAYER_RADIUS)
        {
            continue;
        }

        let remaining_health = if let Some(mut player) = world.get_mut::<Player>(player_entity) {
            player.health = player.health.saturating_sub(ZOMBIE_CONTACT_DAMAGE);
            player.health
        } else {
            continue;
        };
        if let Some(mut enemy) = world.get_mut::<Enemy>(enemy_entity) {
            enemy.contact_cooldown_ticks_remaining = ZOMBIE_CONTACT_COOLDOWN_TICKS;
        }
        emit_event(
            world,
            GameplayEventKind::Damage(DamageEvent {
                source_id: Some(enemy_id),
                target_id: player_stable_id,
                amount: ZOMBIE_CONTACT_DAMAGE,
                remaining_health,
            }),
        );

        if remaining_health == 0 {
            if let Some(mut player) = world.get_mut::<Player>(player_entity) {
                player.status = PlayerStatus::Downed;
                player.movement = Direction::default();
                player.fire = false;
            }
            emit_event(
                world,
                GameplayEventKind::PlayerDown(PlayerDownEvent {
                    player_id,
                    source_id: enemy_id,
                }),
            );
        }
    }
}

fn wave_status_system(world: &mut World) {
    if world.resource::<MatchState>().phase != MatchPhase::Running {
        return;
    }

    let remaining_to_spawn = world.resource::<MatchState>().remaining_to_spawn;
    if remaining_to_spawn > 0 {
        return;
    }
    let enemies = sorted_entities_with::<Enemy>(world);
    let has_spawning = enemies.iter().any(|(_, entity)| {
        world
            .get::<Enemy>(*entity)
            .is_some_and(|enemy| enemy.status == EnemyStatus::Spawning)
    });
    let next_status = if enemies.is_empty() {
        WaveStatus::Cleared
    } else if has_spawning {
        WaveStatus::Spawning
    } else {
        WaveStatus::Active
    };
    let changed = {
        let mut state = world.resource_mut::<MatchState>();
        if state.wave_status == next_status {
            false
        } else {
            state.wave_status = next_status;
            true
        }
    };
    if changed {
        let wave = world.resource::<MatchState>().wave_number;
        emit_event(
            world,
            GameplayEventKind::WaveTransition(WaveTransitionEvent {
                wave,
                status: next_status,
            }),
        );
    }
}

fn match_failure_system(world: &mut World) {
    if world.resource::<MatchState>().phase != MatchPhase::Running {
        return;
    }

    let players = sorted_entities_with::<Player>(world);
    if players.is_empty() {
        finish_match(world, MatchEndReason::NoPlayersRemaining);
        return;
    }
    if players.iter().any(|(_, entity)| {
        world
            .get::<Player>(*entity)
            .is_some_and(|player| player.status == PlayerStatus::Alive)
    }) {
        return;
    }
    finish_match(world, MatchEndReason::AllPlayersDown);
}

pub(crate) fn finish_match(world: &mut World, reason: MatchEndReason) {
    let result = {
        let mut state = world.resource_mut::<MatchState>();
        if state.phase == MatchPhase::Results {
            return;
        }
        let result = MatchResult {
            reason,
            score: state.score,
            wave_reached: state.wave_number,
            survival_time_ticks: state.survival_time_ticks,
            enemy_defeats: state.enemy_defeats,
        };
        state.phase = MatchPhase::Results;
        state.result = Some(result.clone());
        result
    };
    emit_event(world, GameplayEventKind::MatchEnd(MatchEndEvent { result }));
}

pub(crate) fn sorted_entities_with<T: bevy_ecs::component::Component>(
    world: &World,
) -> Vec<(StableId, Entity)> {
    let mut entities = world
        .resource::<EntityRegistry>()
        .entities
        .iter()
        .filter_map(|(stable_id, entity)| world.get::<T>(*entity).map(|_| (*stable_id, *entity)))
        .collect::<Vec<_>>();
    entities.sort_unstable_by_key(|(stable_id, _)| *stable_id);
    entities
}

fn alive_players(world: &World) -> Vec<(StableId, Entity, super::contracts::PlayerId, Position)> {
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
        .collect()
}
