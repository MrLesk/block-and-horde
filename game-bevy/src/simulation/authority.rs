use std::{fmt, mem};

use bevy_app::App;
use bevy_ecs::world::World;

use super::{
    arena::spawn_canonical_arena,
    components::{Enemy, Knockback, Player, QueuedInput, ReviveState, Spatial, StableEntity},
    contracts::{
        GameplayEvent, GameplayEventKind, GameplaySnapshot, InputSourceId, MatchEndReason,
        MatchPhase, PlayerId, PlayerInput, PlayerRegistration, PlayerStatus, StableId, StepOutput,
        Vector2, WaveStatus, WaveTransitionEvent, WeaponId,
    },
    definitions::{MAX_ID_LENGTH, PLAYER_MAX_HEALTH, PLAYER_RADIUS, SNAPSHOT_INTERVAL_TICKS},
    deterministic::{player_spawn_position, Direction},
    inventory::starting_inventory,
    limits::{MAX_QUEUED_INPUTS_PER_PLAYER, MAX_WEB_STEP_TICKS},
    navigation::NavigationGrid,
    snapshot::build_snapshot,
    state::{
        allocate_stable_id, despawn_stable_entity, emit_event, register_stable_entity,
        sorted_entities_with, EntityRegistry, EventBuffer, ExplosionQueue, MatchState,
        StableCounters,
    },
    systems::{configure_app, finish_match, reset_revives_for_removed_player},
};

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum SimulationError {
    InvalidPhase {
        operation: &'static str,
        phase: MatchPhase,
    },
    NoRegisteredPlayers,
    InvalidIdentifier(&'static str),
    PlayerAlreadyRegistered(PlayerId),
    InputSourceAlreadyRegistered(InputSourceId),
    PlayerNotRegistered(PlayerId),
    UnauthorizedInput {
        source_id: InputSourceId,
        player_id: PlayerId,
    },
    StaleInput {
        player_id: PlayerId,
        received: u64,
        last_received: u64,
    },
    InvalidVector(&'static str),
    InputQueueFull(PlayerId),
    StepLimitExceeded(u32),
}

impl fmt::Display for SimulationError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InvalidPhase { operation, phase } => {
                write!(
                    formatter,
                    "cannot {operation} while match phase is {phase:?}"
                )
            }
            Self::NoRegisteredPlayers => {
                write!(formatter, "at least one player must be registered")
            }
            Self::InvalidIdentifier(field) => {
                write!(formatter, "{field} is not a valid identifier")
            }
            Self::PlayerAlreadyRegistered(player_id) => {
                write!(formatter, "player {} is already registered", player_id.0)
            }
            Self::InputSourceAlreadyRegistered(source_id) => {
                write!(
                    formatter,
                    "input source {} is already registered",
                    source_id.0
                )
            }
            Self::PlayerNotRegistered(player_id) => {
                write!(formatter, "player {} is not registered", player_id.0)
            }
            Self::UnauthorizedInput {
                source_id,
                player_id,
            } => write!(
                formatter,
                "input source {} is not authorized for player {}",
                source_id.0, player_id.0
            ),
            Self::StaleInput {
                player_id,
                received,
                last_received,
            } => write!(
                formatter,
                "input sequence {received} for player {} is not newer than {last_received}",
                player_id.0
            ),
            Self::InvalidVector(field) => write!(
                formatter,
                "{field} must contain finite values from -1 through 1"
            ),
            Self::InputQueueFull(player_id) => {
                write!(formatter, "input queue is full for player {}", player_id.0)
            }
            Self::StepLimitExceeded(ticks) => write!(
                formatter,
                "cannot advance {ticks} ticks in one call; maximum is {MAX_WEB_STEP_TICKS}"
            ),
        }
    }
}

impl std::error::Error for SimulationError {}

pub struct MatchAuthority {
    pub(crate) app: App,
    publications: Vec<GameplaySnapshot>,
}

impl MatchAuthority {
    pub fn new(root_seed: u64) -> Self {
        Self {
            app: build_app(root_seed, 0),
            publications: Vec::new(),
        }
    }

    pub fn register_player(
        &mut self,
        registration: PlayerRegistration,
    ) -> Result<StableId, SimulationError> {
        ensure_phase(self.app.world(), "register a player", MatchPhase::Lobby)?;
        validate_identifier(&registration.player_id.0, "playerId")?;
        validate_identifier(&registration.input_source_id.0, "inputSourceId")?;
        {
            let registry = self.app.world().resource::<EntityRegistry>();
            if registry.players.contains_key(&registration.player_id) {
                return Err(SimulationError::PlayerAlreadyRegistered(
                    registration.player_id,
                ));
            }
            if registry
                .input_sources
                .contains_key(&registration.input_source_id)
            {
                return Err(SimulationError::InputSourceAlreadyRegistered(
                    registration.input_source_id,
                ));
            }
        }

        let registration_index = self
            .app
            .world()
            .resource::<EntityRegistry>()
            .next_player_registration_index;
        let stable_id = allocate_stable_id(self.app.world_mut());
        let entity = self
            .app
            .world_mut()
            .spawn((
                StableEntity(stable_id),
                Spatial {
                    position: player_spawn_position(registration_index),
                    radius: PLAYER_RADIUS,
                },
                Player {
                    player_id: registration.player_id.clone(),
                    input_source_id: registration.input_source_id.clone(),
                    registration_index,
                    health: PLAYER_MAX_HEALTH,
                    maximum_health: PLAYER_MAX_HEALTH,
                    status: PlayerStatus::Alive,
                    movement: Direction::default(),
                    aim: Direction::RIGHT,
                    fire: false,
                    fire_was_down: false,
                    selected_weapon_id: WeaponId::Sidearm,
                    inventory: starting_inventory(),
                    last_received_sequence: None,
                    last_applied_sequence: None,
                    queued_inputs: Default::default(),
                },
                ReviveState::default(),
                Knockback::default(),
            ))
            .id();
        register_stable_entity(self.app.world_mut(), stable_id, entity);
        let mut registry = self.app.world_mut().resource_mut::<EntityRegistry>();
        registry.next_player_registration_index = registration_index.saturating_add(1);
        registry
            .input_sources
            .insert(registration.input_source_id, registration.player_id.clone());
        registry.players.insert(registration.player_id, entity);
        Ok(stable_id)
    }

    pub fn remove_player(&mut self, player_id: &PlayerId) -> Result<(), SimulationError> {
        validate_identifier(&player_id.0, "playerId")?;
        let (stable_id, entity, source_id) = {
            let registry = self.app.world().resource::<EntityRegistry>();
            let Some(entity) = registry.players.get(player_id).copied() else {
                return Err(SimulationError::PlayerNotRegistered(player_id.clone()));
            };
            let source_id = self
                .app
                .world()
                .get::<Player>(entity)
                .map(|player| player.input_source_id.clone())
                .ok_or_else(|| SimulationError::PlayerNotRegistered(player_id.clone()))?;
            let stable_id = self
                .app
                .world()
                .get::<StableEntity>(entity)
                .map(|stable| stable.0)
                .ok_or_else(|| SimulationError::PlayerNotRegistered(player_id.clone()))?;
            (stable_id, entity, source_id)
        };
        {
            let mut registry = self.app.world_mut().resource_mut::<EntityRegistry>();
            registry.players.remove(player_id);
            registry.input_sources.remove(&source_id);
        }
        despawn_stable_entity(self.app.world_mut(), stable_id, entity);
        reset_revives_for_removed_player(self.app.world_mut(), player_id);

        for (_, enemy_entity) in sorted_entities_with::<Enemy>(self.app.world()) {
            let Some(mut enemy) = self.app.world_mut().get_mut::<Enemy>(enemy_entity) else {
                continue;
            };
            if enemy.target_player_id.as_ref() == Some(player_id) {
                enemy.target_player_id = None;
            }
        }

        let phase = self.app.world().resource::<MatchState>().phase;
        if matches!(phase, MatchPhase::Running | MatchPhase::Paused) {
            let remaining_players = sorted_entities_with::<Player>(self.app.world());
            let end_reason = if remaining_players.is_empty() {
                Some(MatchEndReason::NoPlayersRemaining)
            } else if remaining_players.iter().all(|(_, entity)| {
                self.app
                    .world()
                    .get::<Player>(*entity)
                    .is_none_or(|player| player.status == PlayerStatus::Downed)
            }) {
                Some(MatchEndReason::AllPlayersDown)
            } else {
                None
            };
            if let Some(reason) = end_reason {
                finish_match(self.app.world_mut(), reason);
            }
        }
        Ok(())
    }

    pub fn start(&mut self) -> Result<(), SimulationError> {
        ensure_phase(self.app.world(), "start", MatchPhase::Lobby)?;
        if self
            .app
            .world()
            .resource::<EntityRegistry>()
            .players
            .is_empty()
        {
            return Err(SimulationError::NoRegisteredPlayers);
        }

        let mut players = sorted_entities_with::<Player>(self.app.world())
            .into_iter()
            .filter_map(|(_, entity)| {
                self.app
                    .world()
                    .get::<Player>(entity)
                    .map(|player| (player.registration_index, entity))
            })
            .collect::<Vec<_>>();
        players.sort_unstable_by_key(|(registration_index, _)| *registration_index);
        for (registration_index, entity) in players {
            if let Some(mut player) = self.app.world_mut().get_mut::<Player>(entity) {
                player.health = player.maximum_health;
                player.status = PlayerStatus::Alive;
                player.movement = Direction::default();
                player.aim = Direction::RIGHT;
                player.fire = false;
                player.fire_was_down = false;
                player.selected_weapon_id = WeaponId::Sidearm;
                player.inventory = starting_inventory();
                player.last_received_sequence = None;
                player.last_applied_sequence = None;
                player.queued_inputs.clear();
            }
            if let Some(mut spatial) = self.app.world_mut().get_mut::<Spatial>(entity) {
                spatial.position = player_spawn_position(registration_index);
            }
            if let Some(mut revive) = self.app.world_mut().get_mut::<ReviveState>(entity) {
                *revive = ReviveState::default();
            }
            if let Some(mut knockback) = self.app.world_mut().get_mut::<Knockback>(entity) {
                *knockback = Knockback::default();
            }
        }
        self.app.world_mut().resource_mut::<MatchState>().phase = MatchPhase::Running;
        emit_event(
            self.app.world_mut(),
            GameplayEventKind::WaveTransition(WaveTransitionEvent {
                wave: 1,
                status: WaveStatus::Spawning,
            }),
        );
        Ok(())
    }

    pub fn pause(&mut self) -> Result<(), SimulationError> {
        ensure_phase(self.app.world(), "pause", MatchPhase::Running)?;
        self.app.world_mut().resource_mut::<MatchState>().phase = MatchPhase::Paused;
        Ok(())
    }

    pub fn resume(&mut self) -> Result<(), SimulationError> {
        ensure_phase(self.app.world(), "resume", MatchPhase::Paused)?;
        self.app.world_mut().resource_mut::<MatchState>().phase = MatchPhase::Running;
        Ok(())
    }

    pub fn end(&mut self) -> Result<(), SimulationError> {
        let phase = self.app.world().resource::<MatchState>().phase;
        if !matches!(phase, MatchPhase::Running | MatchPhase::Paused) {
            return Err(SimulationError::InvalidPhase {
                operation: "end",
                phase,
            });
        }
        finish_match(self.app.world_mut(), MatchEndReason::HostEnded);
        Ok(())
    }

    pub fn restart(&mut self) -> Result<(), SimulationError> {
        ensure_phase(self.app.world(), "restart", MatchPhase::Results)?;
        let pending_events =
            mem::take(&mut self.app.world_mut().resource_mut::<EventBuffer>().events);
        let next_event_id = self.app.world().resource::<StableCounters>().next_event_id;
        let mut registrations = sorted_entities_with::<Player>(self.app.world())
            .into_iter()
            .filter_map(|(_, entity)| {
                let player = self.app.world().get::<Player>(entity)?;
                Some((
                    player.registration_index,
                    PlayerRegistration {
                        player_id: player.player_id.clone(),
                        input_source_id: player.input_source_id.clone(),
                    },
                ))
            })
            .collect::<Vec<_>>();
        registrations.sort_unstable_by_key(|(registration_index, _)| *registration_index);
        let state = self.app.world().resource::<MatchState>();
        let root_seed = state.root_seed;
        let run_index = state.run_index.wrapping_add(1);
        self.app = build_app(root_seed, run_index);
        self.app
            .world_mut()
            .resource_mut::<StableCounters>()
            .next_event_id = next_event_id;
        self.app.world_mut().resource_mut::<EventBuffer>().events = pending_events;
        for (_, registration) in registrations {
            self.register_player(registration)?;
        }
        Ok(())
    }

    pub fn queue_input(
        &mut self,
        source_id: &InputSourceId,
        input: PlayerInput,
    ) -> Result<(), SimulationError> {
        ensure_phase(self.app.world(), "queue input", MatchPhase::Running)?;
        validate_identifier(&source_id.0, "inputSourceId")?;
        validate_identifier(&input.player_id.0, "playerId")?;
        validate_vector(input.movement, "movement")?;
        validate_vector(input.aim, "aim")?;

        let entity = self
            .app
            .world()
            .resource::<EntityRegistry>()
            .players
            .get(&input.player_id)
            .copied()
            .ok_or_else(|| SimulationError::PlayerNotRegistered(input.player_id.clone()))?;
        let player = self
            .app
            .world()
            .get::<Player>(entity)
            .ok_or_else(|| SimulationError::PlayerNotRegistered(input.player_id.clone()))?;
        if &player.input_source_id != source_id {
            return Err(SimulationError::UnauthorizedInput {
                source_id: source_id.clone(),
                player_id: input.player_id,
            });
        }
        if player
            .last_received_sequence
            .is_some_and(|last_received| input.sequence <= last_received)
        {
            return Err(SimulationError::StaleInput {
                player_id: input.player_id,
                received: input.sequence,
                last_received: player.last_received_sequence.expect("checked above"),
            });
        }
        if player.queued_inputs.len() >= MAX_QUEUED_INPUTS_PER_PLAYER {
            return Err(SimulationError::InputQueueFull(input.player_id));
        }

        let queued = QueuedInput {
            sequence: input.sequence,
            movement: Direction::from_input(input.movement),
            aim: Direction::from_input(input.aim),
            fire: input.fire,
            weapon_switch: input.weapon_switch,
        };
        let mut player = self
            .app
            .world_mut()
            .get_mut::<Player>(entity)
            .expect("registered player component exists");
        player.last_received_sequence = Some(input.sequence);
        player.queued_inputs.push_back(queued);
        Ok(())
    }

    pub(crate) fn advance_ticks(&mut self, ticks: u32) -> Result<(), SimulationError> {
        ensure_phase(self.app.world(), "advance ticks", MatchPhase::Running)?;
        for _ in 0..ticks {
            if self.app.world().resource::<MatchState>().phase != MatchPhase::Running {
                break;
            }
            self.app.update();
            let publish = {
                let state = self.app.world().resource::<MatchState>();
                state.host_tick > 0 && state.host_tick.is_multiple_of(SNAPSHOT_INTERVAL_TICKS)
            };
            if publish {
                self.app
                    .world_mut()
                    .resource_mut::<MatchState>()
                    .snapshot_sequence += 1;
                self.publications.push(self.snapshot());
            }
        }
        Ok(())
    }

    pub fn step_ticks(&mut self, ticks: u32) -> Result<StepOutput, SimulationError> {
        if ticks > MAX_WEB_STEP_TICKS {
            return Err(SimulationError::StepLimitExceeded(ticks));
        }
        self.advance_ticks(ticks)?;
        Ok(self.drain_output())
    }

    pub fn snapshot(&self) -> GameplaySnapshot {
        build_snapshot(self.app.world())
    }

    pub fn drain_output(&mut self) -> StepOutput {
        StepOutput {
            publications: self.drain_publications(),
            events: self.drain_events(),
        }
    }

    pub(crate) fn drain_publications(&mut self) -> Vec<GameplaySnapshot> {
        mem::take(&mut self.publications)
    }

    pub(crate) fn drain_events(&mut self) -> Vec<GameplayEvent> {
        mem::take(&mut self.app.world_mut().resource_mut::<EventBuffer>().events)
    }
}

fn build_app(root_seed: u64, run_index: u64) -> App {
    let mut app = App::new();
    app.insert_resource(MatchState::new(root_seed, run_index));
    app.insert_resource(StableCounters::default());
    app.insert_resource(EntityRegistry::default());
    app.insert_resource(EventBuffer::default());
    app.insert_resource(ExplosionQueue::default());
    app.insert_resource(NavigationGrid::default());
    configure_app(&mut app);
    spawn_canonical_arena(app.world_mut());
    app
}

fn ensure_phase(
    world: &World,
    operation: &'static str,
    expected: MatchPhase,
) -> Result<(), SimulationError> {
    let phase = world.resource::<MatchState>().phase;
    if phase == expected {
        Ok(())
    } else {
        Err(SimulationError::InvalidPhase { operation, phase })
    }
}

pub(crate) fn validate_identifier(value: &str, field: &'static str) -> Result<(), SimulationError> {
    if value.is_empty()
        || value.len() > MAX_ID_LENGTH
        || !value.bytes().all(|character| {
            character.is_ascii_alphanumeric() || matches!(character, b'-' | b'_' | b':' | b'.')
        })
    {
        Err(SimulationError::InvalidIdentifier(field))
    } else {
        Ok(())
    }
}

pub(crate) fn validate_vector(vector: Vector2, field: &'static str) -> Result<(), SimulationError> {
    if vector.x.is_finite()
        && vector.y.is_finite()
        && (-1.0..=1.0).contains(&vector.x)
        && (-1.0..=1.0).contains(&vector.y)
    {
        Ok(())
    } else {
        Err(SimulationError::InvalidVector(field))
    }
}
