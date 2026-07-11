use bevy_ecs::world::World;

use super::{
    components::{ArenaObject, Player},
    contracts::{
        ArenaObjectKind, ArenaObjectStatus, EnemyKind, GameplayEventKind, MilestoneId,
        MilestoneUnlockEvent,
    },
    definitions::{
        effective_cooldown_ticks, enemy_tuning, BARRICADE_MAX_HEALTH, MILESTONES,
        MOMENTUM_BONUS_GROUP_SIZE, MOMENTUM_BONUS_MAXIMUM, MOMENTUM_CHAIN_WINDOW_TICKS,
    },
    inventory,
    state::{emit_event, sorted_entities_with, MatchState},
};

pub(crate) struct DefeatProgress {
    pub score_awarded: u64,
    pub momentum_credits_awarded: u32,
    pub unlocked_milestones: Vec<MilestoneId>,
}

pub(crate) fn record_enemy_defeat(world: &mut World, kind: EnemyKind) -> DefeatProgress {
    let host_tick = world.resource::<MatchState>().host_tick;
    let tuning = enemy_tuning(kind);
    let (unlocked_milestones, momentum_credits_awarded) = {
        let mut state = world.resource_mut::<MatchState>();
        let extends_chain = state
            .run_progress
            .last_defeat_tick
            .is_some_and(|last| host_tick.saturating_sub(last) <= MOMENTUM_CHAIN_WINDOW_TICKS);
        state.run_progress.chain_count = if extends_chain {
            state.run_progress.chain_count.saturating_add(1)
        } else {
            1
        };
        let chain_bonus = state
            .run_progress
            .chain_count
            .saturating_sub(1)
            .saturating_div(MOMENTUM_BONUS_GROUP_SIZE)
            .min(MOMENTUM_BONUS_MAXIMUM);
        let awarded = tuning.momentum_credits.saturating_add(chain_bonus);
        state.run_progress.momentum_credits =
            state.run_progress.momentum_credits.saturating_add(awarded);
        state.run_progress.last_defeat_tick = Some(host_tick);
        state.score = state.score.saturating_add(tuning.score);
        state.enemy_defeats = state.enemy_defeats.saturating_add(1);

        let newly_unlocked = MILESTONES
            .iter()
            .filter(|milestone| {
                milestone.credits <= state.run_progress.momentum_credits
                    && !state
                        .run_progress
                        .unlocked_milestone_ids
                        .contains(&milestone.id)
            })
            .map(|milestone| milestone.id)
            .collect::<Vec<_>>();
        state
            .run_progress
            .unlocked_milestone_ids
            .extend(newly_unlocked.iter().copied());
        (newly_unlocked, awarded)
    };

    DefeatProgress {
        score_awarded: tuning.score,
        momentum_credits_awarded,
        unlocked_milestones,
    }
}

pub(crate) fn apply_milestone_unlocks(world: &mut World, milestones: &[MilestoneId]) {
    for milestone_id in milestones {
        if let Some(weapon_id) = MILESTONES
            .iter()
            .find(|definition| definition.id == *milestone_id)
            .and_then(|definition| definition.weapon_id)
        {
            for (_, entity) in sorted_entities_with::<Player>(world) {
                if let Some(mut player) = world.get_mut::<Player>(entity) {
                    inventory::unlock_full(&mut player.inventory, weapon_id);
                }
            }
        }
        if *milestone_id == MilestoneId::ReinforcedBarricades {
            reinforce_active_barricades(world);
        }
        if *milestone_id == MilestoneId::RapidHandling {
            reduce_active_cooldowns(world);
        }
        emit_event(
            world,
            GameplayEventKind::MilestoneUnlock(MilestoneUnlockEvent {
                milestone_id: *milestone_id,
            }),
        );
    }
}

fn reduce_active_cooldowns(world: &mut World) {
    for (_, entity) in sorted_entities_with::<Player>(world) {
        let Some(mut player) = world.get_mut::<Player>(entity) else {
            continue;
        };
        for item in &mut player.inventory {
            if item.cooldown_ticks_remaining > 0 {
                item.cooldown_ticks_remaining =
                    effective_cooldown_ticks(item.cooldown_ticks_remaining, true);
            }
        }
    }
}

pub(crate) fn has_milestone(world: &World, milestone_id: MilestoneId) -> bool {
    world
        .resource::<MatchState>()
        .run_progress
        .unlocked_milestone_ids
        .contains(&milestone_id)
}

fn reinforce_active_barricades(world: &mut World) {
    let health_increase = BARRICADE_MAX_HEALTH / 2;
    for (_, entity) in sorted_entities_with::<ArenaObject>(world) {
        let Some(mut object) = world.get_mut::<ArenaObject>(entity) else {
            continue;
        };
        if object.kind != ArenaObjectKind::Barricade || object.status != ArenaObjectStatus::Active {
            continue;
        }
        object.maximum_health = object
            .maximum_health
            .map(|maximum| maximum.saturating_add(health_increase));
        object.health = object
            .health
            .map(|health| health.saturating_add(health_increase));
    }
}
