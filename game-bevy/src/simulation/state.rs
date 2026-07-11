use std::collections::BTreeMap;

use bevy_ecs::{entity::Entity, prelude::Resource, world::World};

use super::{
    components::{Enemy, Pickup, Projectile},
    contracts::{
        EventId, GameplayEvent, GameplayEventKind, InputSourceId, MatchId, MatchPhase, MatchResult,
        PlayerId, RunProgress, StableId, WaveStatus,
    },
    definitions::{wave_budget, WAVE_ONE_FIRST_SPAWN_TICK},
    deterministic::{derive_match_id, derive_run_seed, Position},
};

#[derive(Resource, Clone, Debug, PartialEq)]
pub(crate) struct MatchState {
    pub root_seed: u64,
    pub run_index: u64,
    pub match_id: MatchId,
    pub run_seed: u64,
    pub host_tick: u64,
    pub snapshot_sequence: u64,
    pub phase: MatchPhase,
    pub wave_number: u32,
    pub wave_status: WaveStatus,
    pub remaining_to_spawn: u16,
    pub next_spawn_tick: u64,
    pub next_wave_tick: Option<u64>,
    pub spawn_counter: u64,
    pub wave_spawn_index: u16,
    pub score: u64,
    pub survival_time_ticks: u64,
    pub run_progress: RunProgress,
    pub enemy_defeats: u32,
    pub result: Option<MatchResult>,
}

impl MatchState {
    pub fn new(root_seed: u64, run_index: u64) -> Self {
        Self {
            root_seed,
            run_index,
            match_id: derive_match_id(root_seed, run_index),
            run_seed: derive_run_seed(root_seed, run_index),
            host_tick: 0,
            snapshot_sequence: 0,
            phase: MatchPhase::Lobby,
            wave_number: 1,
            wave_status: WaveStatus::Spawning,
            remaining_to_spawn: wave_budget(1),
            next_spawn_tick: WAVE_ONE_FIRST_SPAWN_TICK,
            next_wave_tick: None,
            spawn_counter: 0,
            wave_spawn_index: 0,
            score: 0,
            survival_time_ticks: 0,
            run_progress: RunProgress::default(),
            enemy_defeats: 0,
            result: None,
        }
    }
}

#[derive(Resource, Clone, Debug, Eq, PartialEq)]
pub(crate) struct StableCounters {
    pub next_entity_id: u64,
    pub next_event_id: u64,
}

impl Default for StableCounters {
    fn default() -> Self {
        Self {
            next_entity_id: 1,
            next_event_id: 1,
        }
    }
}

#[derive(Resource, Clone, Debug, Default)]
pub(crate) struct EntityRegistry {
    pub entities: BTreeMap<StableId, Entity>,
    pub players: BTreeMap<PlayerId, Entity>,
    pub input_sources: BTreeMap<InputSourceId, PlayerId>,
    pub next_player_registration_index: usize,
    enemy_count: usize,
    projectile_count: usize,
    pickup_count: usize,
}

#[derive(Resource, Clone, Debug, Default, PartialEq)]
pub(crate) struct EventBuffer {
    pub events: Vec<GameplayEvent>,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct ExplosionRequest {
    pub trigger_source_id: Option<StableId>,
    pub owner_player_id: Option<PlayerId>,
    pub position: Position,
    pub damage: u16,
    pub radius: i32,
    pub knockback_per_tick: i32,
    pub trigger_damage: Option<u16>,
    pub destroy_source_object: bool,
}

#[derive(Resource, Clone, Debug, Default, Eq, PartialEq)]
pub(crate) struct ExplosionQueue {
    pub requests: BTreeMap<StableId, ExplosionRequest>,
}

pub(crate) fn allocate_stable_id(world: &mut World) -> StableId {
    let mut counters = world.resource_mut::<StableCounters>();
    let id = StableId(counters.next_entity_id);
    counters.next_entity_id = counters.next_entity_id.wrapping_add(1);
    id
}

pub(crate) fn register_stable_entity(world: &mut World, stable_id: StableId, entity: Entity) {
    let is_enemy = world.get::<Enemy>(entity).is_some();
    let is_projectile = world.get::<Projectile>(entity).is_some();
    let is_pickup = world.get::<Pickup>(entity).is_some();
    let mut registry = world.resource_mut::<EntityRegistry>();
    assert!(registry.entities.insert(stable_id, entity).is_none());
    registry.enemy_count += usize::from(is_enemy);
    registry.projectile_count += usize::from(is_projectile);
    registry.pickup_count += usize::from(is_pickup);
}

pub(crate) fn despawn_stable_entity(world: &mut World, stable_id: StableId, entity: Entity) {
    let is_enemy = world.get::<Enemy>(entity).is_some();
    let is_projectile = world.get::<Projectile>(entity).is_some();
    let is_pickup = world.get::<Pickup>(entity).is_some();
    {
        let mut registry = world.resource_mut::<EntityRegistry>();
        assert_eq!(registry.entities.remove(&stable_id), Some(entity));
        registry.enemy_count = registry
            .enemy_count
            .checked_sub(usize::from(is_enemy))
            .unwrap();
        registry.projectile_count = registry
            .projectile_count
            .checked_sub(usize::from(is_projectile))
            .unwrap();
        registry.pickup_count = registry
            .pickup_count
            .checked_sub(usize::from(is_pickup))
            .unwrap();
    }
    assert!(world.despawn(entity));
}

pub(crate) fn active_enemy_count(world: &World) -> usize {
    world.resource::<EntityRegistry>().enemy_count
}

pub(crate) fn active_projectile_count(world: &World) -> usize {
    world.resource::<EntityRegistry>().projectile_count
}

pub(crate) fn active_pickup_count(world: &World) -> usize {
    world.resource::<EntityRegistry>().pickup_count
}

pub(crate) fn emit_event(world: &mut World, kind: GameplayEventKind) {
    let host_tick = world.resource::<MatchState>().host_tick;
    let event_id = {
        let mut counters = world.resource_mut::<StableCounters>();
        let event_id = EventId(counters.next_event_id);
        counters.next_event_id = counters.next_event_id.wrapping_add(1);
        event_id
    };
    world
        .resource_mut::<EventBuffer>()
        .events
        .push(GameplayEvent {
            event_id,
            host_tick,
            kind,
        });
}

pub(crate) fn sorted_entities_with<T: bevy_ecs::component::Component>(
    world: &World,
) -> Vec<(StableId, Entity)> {
    world
        .resource::<EntityRegistry>()
        .entities
        .iter()
        .filter_map(|(stable_id, entity)| world.get::<T>(*entity).map(|_| (*stable_id, *entity)))
        .collect()
}
