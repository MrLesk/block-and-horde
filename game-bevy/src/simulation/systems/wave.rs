use bevy_ecs::world::World;

use super::super::{
    components::{Enemy, Knockback, Spatial, StableEntity},
    contracts::{EnemyKind, EnemyStatus, GameplayEventKind, WaveStatus, WaveTransitionEvent},
    definitions::{
        enemy_tuning, scaled_enemy_health, wave_budget, wave_spawn_interval, ARENA_HALF_EXTENT,
        BRUTE_WEIGHT_BASE, BRUTE_WEIGHT_MAXIMUM, ENEMY_KIND_SEED_DOMAIN, ENEMY_MIX_ROLL_SIZE,
        ENEMY_SPAWN_WARNING_TICKS, ENTRANCE_POSITIONS, ENTRANCE_SEED_DOMAIN, RUNNER_WEIGHT_BASE,
        RUNNER_WEIGHT_MAXIMUM, SPITTER_WEIGHT_BASE, SPITTER_WEIGHT_MAXIMUM,
        WAVE_INTERMISSION_TICKS,
    },
    deterministic::{deterministic_choice, Position},
    limits::MAX_ACTIVE_ENEMIES,
    state::{
        active_enemy_count, allocate_stable_id, emit_event, register_stable_entity,
        sorted_entities_with, MatchState,
    },
};

pub(super) fn wave_transition_system(world: &mut World) {
    let should_start = {
        let state = world.resource::<MatchState>();
        state.wave_status == WaveStatus::Cleared
            && state
                .next_wave_tick
                .is_some_and(|tick| state.host_tick >= tick)
    };
    if !should_start {
        return;
    }
    let wave = {
        let mut state = world.resource_mut::<MatchState>();
        state.wave_number = state.wave_number.saturating_add(1);
        state.wave_status = WaveStatus::Spawning;
        state.remaining_to_spawn = wave_budget(state.wave_number);
        state.wave_spawn_index = 0;
        state.next_spawn_tick = state.host_tick;
        state.next_wave_tick = None;
        state.wave_number
    };
    emit_event(
        world,
        GameplayEventKind::WaveTransition(WaveTransitionEvent {
            wave,
            status: WaveStatus::Spawning,
        }),
    );
}

pub(super) fn wave_spawn_system(world: &mut World) {
    #[cfg(feature = "dev-harness")]
    if !super::super::dev_harness::wave_spawning_enabled(world) {
        return;
    }
    let active_count = active_enemy_count(world);
    let (host_tick, run_seed, spawn_counter, wave, wave_spawn_index, should_spawn) = {
        let state = world.resource::<MatchState>();
        (
            state.host_tick,
            state.run_seed,
            state.spawn_counter,
            state.wave_number,
            state.wave_spawn_index,
            state.remaining_to_spawn > 0
                && state.host_tick >= state.next_spawn_tick
                && active_count < MAX_ACTIVE_ENEMIES,
        )
    };
    if !should_spawn {
        return;
    }

    let kind = enemy_kind_for_spawn(run_seed, wave, wave_spawn_index);
    let tuning = enemy_tuning(kind);
    let entrance_index = deterministic_choice(
        run_seed,
        ENTRANCE_SEED_DOMAIN,
        spawn_counter,
        ENTRANCE_POSITIONS.len(),
    );
    let position = entrance_position(entrance_index, tuning.radius);
    let maximum_health = scaled_enemy_health(kind, wave);
    let enemy_id = allocate_stable_id(world);
    let enemy_entity = world
        .spawn((
            StableEntity(enemy_id),
            Spatial {
                position,
                radius: tuning.radius,
            },
            Enemy {
                kind,
                health: maximum_health,
                maximum_health,
                status: EnemyStatus::Spawning,
                activation_tick: host_tick + ENEMY_SPAWN_WARNING_TICKS,
                target_player_id: None,
                contact_cooldown_ticks_remaining: 0,
            },
            Knockback::default(),
        ))
        .id();
    register_stable_entity(world, enemy_id, enemy_entity);

    let mut state = world.resource_mut::<MatchState>();
    state.remaining_to_spawn = state.remaining_to_spawn.saturating_sub(1);
    state.spawn_counter = state.spawn_counter.wrapping_add(1);
    state.wave_spawn_index = state.wave_spawn_index.saturating_add(1);
    state.next_spawn_tick = state
        .next_spawn_tick
        .saturating_add(wave_spawn_interval(wave));
}

pub(super) fn wave_status_system(world: &mut World) {
    if world.resource::<MatchState>().remaining_to_spawn > 0 {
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
            if next_status == WaveStatus::Cleared {
                state.next_wave_tick =
                    Some(state.host_tick.saturating_add(WAVE_INTERMISSION_TICKS));
            }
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

pub(crate) fn enemy_kind_for_spawn(seed: u64, wave: u32, index: u16) -> EnemyKind {
    match (wave, index) {
        (1, _) => return EnemyKind::Zombie,
        (2, 0) => return EnemyKind::Runner,
        (3, 0) => return EnemyKind::Brute,
        (4, 0) => return EnemyKind::Spitter,
        _ => {}
    }
    let wave_local_counter = (u64::from(wave) << 32) | u64::from(index);
    let choice = deterministic_choice(
        seed,
        ENEMY_KIND_SEED_DOMAIN,
        wave_local_counter,
        ENEMY_MIX_ROLL_SIZE,
    ) as u32;
    let runner_weight = (RUNNER_WEIGHT_BASE + wave).min(RUNNER_WEIGHT_MAXIMUM);
    let brute_weight = if wave >= 3 {
        (BRUTE_WEIGHT_BASE + wave).min(BRUTE_WEIGHT_MAXIMUM)
    } else {
        0
    };
    let spitter_weight = if wave >= 4 {
        (SPITTER_WEIGHT_BASE + wave).min(SPITTER_WEIGHT_MAXIMUM)
    } else {
        0
    };
    if choice < spitter_weight {
        EnemyKind::Spitter
    } else if choice < spitter_weight + brute_weight {
        EnemyKind::Brute
    } else if choice < spitter_weight + brute_weight + runner_weight {
        EnemyKind::Runner
    } else {
        EnemyKind::Zombie
    }
}

fn entrance_position(index: usize, radius: i32) -> Position {
    let edge = ARENA_HALF_EXTENT - radius;
    match index {
        0 => Position::new(0, -edge),
        1 => Position::new(edge, 0),
        2 => Position::new(0, edge),
        _ => Position::new(-edge, 0),
    }
}
