mod enemy;
mod explosion;
mod motion;
mod pickup;
mod player;
mod projectile;
mod revive;

pub(crate) use revive::reset_revives_for_removed_player;

use bevy_app::{App, Update};
use bevy_ecs::{prelude::World, schedule::IntoScheduleConfigs};

use super::{
    components::{Enemy, Knockback, Player, Spatial, StableEntity},
    contracts::{
        EnemyKind, EnemyStatus, GameplayEventKind, MatchEndEvent, MatchEndReason, MatchPhase,
        MatchResult, PlayerStatus, WaveStatus, WaveTransitionEvent,
    },
    definitions::{
        ENEMY_SPAWN_WARNING_TICKS, ENTRANCE_POSITIONS, ENTRANCE_SEED_DOMAIN,
        WAVE_ONE_SPAWN_INTERVAL_TICKS, ZOMBIE_MAX_HEALTH, ZOMBIE_RADIUS,
    },
    deterministic::{deterministic_choice, Position},
    inventory,
    state::{
        allocate_stable_id, emit_event, register_stable_entity, sorted_entities_with, MatchState,
    },
};

pub(crate) fn configure_app(app: &mut App) {
    app.add_systems(
        Update,
        (
            advance_tick_system,
            apply_inputs_system,
            cooldown_system,
            motion::knockback_system,
            player::player_system,
            projectile::projectile_system,
            wave_spawn_system,
            enemy::enemy_system,
            explosion::explosion_system,
            revive::revive_system,
            pickup::pickup_system,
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
        let Some(mut player) = world.get_mut::<Player>(entity) else {
            continue;
        };
        while let Some(input) = player.queued_inputs.pop_front() {
            player.last_applied_sequence = Some(input.sequence);
            if player.status == PlayerStatus::Downed {
                player.movement = Default::default();
                player.fire = false;
                continue;
            }
            player.movement = input.movement;
            if !input.aim.is_zero() {
                player.aim = input.aim;
            }
            player.fire = input.fire;
            player.selected_weapon_id = inventory::apply_switch(
                player.selected_weapon_id,
                input.weapon_switch,
                &player.inventory,
            );
        }
    }
}

fn cooldown_system(world: &mut World) {
    if world.resource::<MatchState>().phase != MatchPhase::Running {
        return;
    }
    for (_, entity) in sorted_entities_with::<Player>(world) {
        if let Some(mut player) = world.get_mut::<Player>(entity) {
            inventory::tick_cooldowns(&mut player.inventory);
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
            Knockback::default(),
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

fn wave_status_system(world: &mut World) {
    if world.resource::<MatchState>().phase != MatchPhase::Running {
        return;
    }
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
