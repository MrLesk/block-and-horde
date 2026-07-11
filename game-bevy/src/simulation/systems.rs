mod charge;
mod enemy;
mod explosion;
mod motion;
mod pickup;
mod player;
mod projectile;
mod revive;
mod wave;

pub(crate) use revive::reset_revives_for_removed_player;
#[cfg(test)]
pub(crate) use wave::enemy_kind_for_spawn;

use bevy_app::{App, Update};
use bevy_ecs::{prelude::World, schedule::IntoScheduleConfigs};

use super::{
    components::Player,
    contracts::{
        GameplayEventKind, MatchEndEvent, MatchEndReason, MatchPhase, MatchResult, PlayerStatus,
    },
    inventory, navigation,
    state::{emit_event, sorted_entities_with, MatchState},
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
            wave::wave_transition_system,
            wave::wave_spawn_system,
            navigation::rebuild_system,
            enemy::enemy_system,
            charge::trip_charge_system,
            explosion::explosion_system,
            revive::revive_system,
            pickup::pickup_system,
            wave::wave_status_system,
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
