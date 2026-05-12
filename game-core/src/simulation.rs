use std::collections::HashMap;

use crate::constants::{FIXED_DELTA_MS, TICK_RATE};
use crate::enemies::create_enemy;
use crate::geometry::{normalize, read_aim_direction, Vector};
use crate::physics::PhysicsWorld;
use crate::state::*;
use crate::weapons::{
    apply_weapon_switch, decrement_weapon_cooldown, fire_player_weapon, WeaponDefinitions,
};

pub(crate) struct GameSimulation {
    pub(crate) state: SimulationState,
    pub(crate) command_queue: Vec<PlayerInputCommand>,
    pub(crate) events: Vec<SimulationEvent>,
    pub(crate) event_seq: u32,
    pub(crate) projectile_seq: u32,
    pub(crate) last_outbound_snapshot_bytes: u32,
    pub(crate) outbound_snapshot_count: u32,
    pub(crate) snapshot_seq: u32,
    pub(crate) last_step: SimulationStepResult,
    pub(crate) peer_count: u32,
    pub(crate) render_frame_duration_ms: Vec<f64>,
    pub(crate) physics: PhysicsWorld,
}

impl GameSimulation {
    pub(crate) fn new(config: GameCoreConfig) -> GameSimulation {
        let state = initial_state(&config);
        let physics = PhysicsWorld::new(&state);

        GameSimulation {
            state,
            command_queue: Vec::new(),
            events: Vec::new(),
            event_seq: 0,
            projectile_seq: 0,
            last_outbound_snapshot_bytes: 0,
            outbound_snapshot_count: 0,
            snapshot_seq: 0,
            last_step: SimulationStepResult::default(),
            peer_count: 0,
            render_frame_duration_ms: Vec::new(),
            physics,
        }
    }

    pub(crate) fn start(&mut self) {
        if self.state.match_state.lifecycle == Lifecycle::Running {
            return;
        }

        self.state.match_state.lifecycle = Lifecycle::Running;
        if self.state.match_state.wave == 0 {
            self.start_wave(1);
        }
        self.state.match_state.started_at_tick = Some(self.state.clock.tick);
        self.state.match_state.paused_at_tick = None;
        self.emit("match-started");
    }

    pub(crate) fn pause(&mut self) {
        if self.state.match_state.lifecycle != Lifecycle::Running {
            return;
        }

        self.state.match_state.lifecycle = Lifecycle::Paused;
        self.state.match_state.paused_at_tick = Some(self.state.clock.tick);
        self.emit("match-paused");
    }

    pub(crate) fn resume(&mut self) {
        if self.state.match_state.lifecycle != Lifecycle::Paused {
            return;
        }

        self.state.match_state.lifecycle = Lifecycle::Running;
        self.state.match_state.paused_at_tick = None;
        self.emit("match-resumed");
    }

    pub(crate) fn end(&mut self) {
        if self.state.match_state.lifecycle == Lifecycle::Ended {
            return;
        }

        self.state.match_state.lifecycle = Lifecycle::Ended;
        self.state.match_state.ended_at_tick = Some(self.state.clock.tick);
        self.state.match_state.paused_at_tick = None;
        self.state.match_state.result = Some(SimulationRunResult {
            score: self.state.match_state.score,
            wave_reached: self.state.match_state.wave,
            survival_ticks: self.state.clock.tick.saturating_sub(
                self.state
                    .match_state
                    .started_at_tick
                    .unwrap_or(self.state.clock.tick),
            ),
            enemies_defeated: self.state.match_state.enemy_defeat_count,
        });
        self.emit("match-ended");
    }

    pub(crate) fn queue_command(&mut self, command: PlayerInputCommand) {
        self.command_queue.push(command);
    }

    pub(crate) fn record_render_frame(&mut self, elapsed_ms: f64) {
        if elapsed_ms.is_finite() && elapsed_ms > 0.0 {
            self.render_frame_duration_ms.push(elapsed_ms);
            if self.render_frame_duration_ms.len() > 120 {
                self.render_frame_duration_ms.remove(0);
            }
        }
    }

    pub(crate) fn record_peer_count(&mut self, peer_count: u32) {
        self.peer_count = peer_count;
    }

    pub(crate) fn record_outbound_snapshot(
        &mut self,
        snapshot_bytes: u32,
        count_toward_rate: bool,
    ) {
        self.last_outbound_snapshot_bytes = snapshot_bytes;
        if count_toward_rate {
            self.outbound_snapshot_count += 1;
        }
    }

    pub(crate) fn register_player(&mut self, registration: PlayerRegistration) -> PlayerState {
        let player = create_player(&registration);

        self.physics.register_player(&player);
        self.state.entities.players.push(player.clone());
        self.emit_entity_event("entity-registered", "player", player.id.clone());

        player
    }

    pub(crate) fn register_enemy(&mut self, registration: EnemyRegistration) -> EnemyState {
        let enemy = create_enemy(&registration);

        if enemy.status == "active" {
            self.physics.register_enemy(&enemy);
        }
        self.state.entities.enemies.push(enemy.clone());
        self.emit_entity_event("entity-registered", "enemy", enemy.id.clone());

        enemy
    }

    pub(crate) fn register_arena_object(
        &mut self,
        registration: ArenaObjectRegistration,
    ) -> ArenaObjectState {
        let arena_object = create_arena_object(&registration);

        if arena_object.solid {
            self.physics.register_arena_object(&arena_object);
            self.physics
                .set_arena_object_velocity(&arena_object.id, arena_object.velocity);
        }
        if arena_object.kind == "entrance" {
            self.state
                .match_state
                .wave_state
                .entrances
                .push(arena_object.position);
        }
        self.state.entities.arena_objects.push(arena_object.clone());
        self.emit_entity_event("entity-registered", "arena-object", arena_object.id.clone());

        arena_object
    }

    pub(crate) fn register_projectile(
        &mut self,
        registration: ProjectileRegistration,
    ) -> ProjectileState {
        let projectile = create_projectile_state(&registration);

        self.state.entities.projectiles.push(projectile.clone());
        self.emit_entity_event("entity-registered", "projectile", projectile.id.clone());

        projectile
    }

    pub(crate) fn register_pickup(&mut self, registration: PickupRegistration) -> PickupState {
        let pickup = create_pickup(&registration);

        self.state.entities.pickups.push(pickup.clone());
        self.emit_entity_event("entity-registered", "pickup", pickup.id.clone());

        pickup
    }

    pub(crate) fn remove_entity(&mut self, entity_type: &str, entity_id: &str) {
        match entity_type {
            "player" => {
                let Some(index) = self
                    .state
                    .entities
                    .players
                    .iter()
                    .position(|player| player.id == entity_id)
                else {
                    return;
                };

                let player = self.state.entities.players.remove(index);
                self.physics.remove_player(&player.id);
                self.emit_entity_event("entity-removed", "player", player.id);
            }
            "enemy" => {
                let Some(index) = self
                    .state
                    .entities
                    .enemies
                    .iter()
                    .position(|enemy| enemy.id == entity_id)
                else {
                    return;
                };

                let enemy = self.state.entities.enemies.remove(index);
                self.physics.remove_enemy(&enemy.id);
                self.emit_entity_event("entity-removed", "enemy", enemy.id);
            }
            "arena-object" => {
                let Some(index) = self
                    .state
                    .entities
                    .arena_objects
                    .iter()
                    .position(|arena_object| arena_object.id == entity_id)
                else {
                    return;
                };

                let arena_object = self.state.entities.arena_objects.remove(index);
                self.physics.remove_arena_object(&arena_object.id);
                self.state
                    .match_state
                    .wave_state
                    .entrances
                    .retain(|position| *position != arena_object.position);
                self.emit_entity_event("entity-removed", "arena-object", arena_object.id);
            }
            "projectile" => {
                let Some(index) = self
                    .state
                    .entities
                    .projectiles
                    .iter()
                    .position(|projectile| projectile.id == entity_id)
                else {
                    return;
                };

                let projectile = self.state.entities.projectiles.remove(index);
                self.emit_entity_event("entity-removed", "projectile", projectile.id);
            }
            "pickup" => {
                let Some(index) = self
                    .state
                    .entities
                    .pickups
                    .iter()
                    .position(|pickup| pickup.id == entity_id)
                else {
                    return;
                };

                let pickup = self.state.entities.pickups.remove(index);
                self.emit_entity_event("entity-removed", "pickup", pickup.id);
            }
            _ => {}
        }
    }

    pub(crate) fn step(&mut self, elapsed_ms: f64) {
        if elapsed_ms < 0.0 || self.state.match_state.lifecycle != Lifecycle::Running {
            self.last_step = self.step_result(0, self.events.len());
            return;
        }

        let event_start = self.events.len();
        self.state.clock.accumulator_ms += elapsed_ms;
        let ticks_to_run = (self.state.clock.accumulator_ms / FIXED_DELTA_MS).floor() as u32;
        self.state.clock.accumulator_ms -= ticks_to_run as f64 * FIXED_DELTA_MS;

        if self.state.clock.accumulator_ms.abs() < f64::EPSILON {
            self.state.clock.accumulator_ms = 0.0;
        }

        self.advance_ticks(ticks_to_run);
        self.last_step = self.step_result(ticks_to_run, event_start);
    }

    pub(crate) fn step_ticks(&mut self, tick_count: u32) {
        if self.state.match_state.lifecycle != Lifecycle::Running {
            self.last_step = self.step_result(0, self.events.len());
            return;
        }

        let event_start = self.events.len();
        self.advance_ticks(tick_count);
        self.last_step = self.step_result(tick_count, event_start);
    }

    fn advance_ticks(&mut self, tick_count: u32) {
        for _ in 0..tick_count {
            self.state.clock.tick += 1;
            self.state.clock.elapsed_ms = self.state.clock.tick as f64 * FIXED_DELTA_MS;
            self.tick_weapon_cooldowns();
            self.advance_wave_state();
            self.advance_projectiles();
            self.apply_queued_commands();
            self.prepare_physics();
            self.physics.step();
            self.sync_physics_state();
            self.resolve_enemy_contact_attacks();
            self.advance_revives();
            self.fail_match_if_no_revive_can_complete();
            self.collect_pickups();
            self.clear_wave_if_complete();

            if self.state.match_state.lifecycle != Lifecycle::Running {
                return;
            }
        }
    }

    fn apply_queued_commands(&mut self) {
        let mut newest_by_player: HashMap<String, PlayerInputCommand> = HashMap::new();

        for command in self.command_queue.drain(..) {
            newest_by_player
                .entry(command.player_id.clone())
                .and_modify(|current| {
                    if command.input_seq > current.input_seq {
                        *current = command.clone();
                    }
                })
                .or_insert(command);
        }

        let mut applied_inputs = Vec::new();
        let mut fired_weapons = Vec::new();
        let mut spawned_projectiles = Vec::new();

        for command in newest_by_player.into_values() {
            if let Some(player) = self
                .state
                .entities
                .players
                .iter_mut()
                .find(|player| player.id == command.player_id)
            {
                player.last_input_seq = command.input_seq;
                player.last_input_tick = Some(self.state.clock.tick);
                player.movement_intent = normalize(command.movement);
                player.aim_direction = read_aim_direction(command.aim, player.aim_direction);
                player.firing = command.firing;

                if player.status != "alive" {
                    player.movement_intent = Vector::default();
                    player.firing = false;
                    applied_inputs.push((player.id.clone(), command.input_seq));
                    continue;
                }

                apply_weapon_switch(player, &command.switch_weapon);
                if player.firing {
                    if let Some(result) =
                        fire_player_weapon(player, self.state.clock.tick, &mut self.projectile_seq)
                    {
                        fired_weapons.push((player.id.clone(), result.weapon_kind));
                        spawned_projectiles.extend(result.projectiles);
                    }
                }
                applied_inputs.push((player.id.clone(), command.input_seq));
            }
        }

        self.state.entities.projectiles.extend(spawned_projectiles);

        for (player_id, input_seq) in applied_inputs {
            self.emit_player_input_applied(player_id, input_seq);
        }

        for (player_id, weapon_kind) in fired_weapons {
            self.emit_gameplay_event("weapon-fired", Some(weapon_kind), Some(player_id));
        }
    }

    fn tick_weapon_cooldowns(&mut self) {
        for player in &mut self.state.entities.players {
            decrement_weapon_cooldown(&mut player.weapons.pistol);
            decrement_weapon_cooldown(&mut player.weapons.shotgun);
            decrement_weapon_cooldown(&mut player.weapons.grenade);
        }
    }
    fn prepare_physics(&mut self) {
        for player in &self.state.entities.players {
            if player.status != "alive" {
                continue;
            }

            let velocity = Vector {
                x: player.movement_intent.x * player.movement_speed,
                y: player.movement_intent.y * player.movement_speed,
            };

            self.physics.set_player_velocity(&player.id, velocity);
        }

        self.prepare_enemy_physics();
    }

    fn sync_physics_state(&mut self) {
        for player in &mut self.state.entities.players {
            if let Some(body_state) = self.physics.player_body_state(&player.id) {
                player.position = body_state.position;
                player.velocity = body_state.velocity;
            }
        }

        self.sync_enemy_physics_state();
        self.sync_arena_object_physics_state();
    }

    fn sync_arena_object_physics_state(&mut self) {
        for arena_object in &mut self.state.entities.arena_objects {
            if arena_object.body_mode != "dynamic" || arena_object.status != "intact" {
                continue;
            }

            if let Some(body_state) = self.physics.arena_object_body_state(&arena_object.id) {
                arena_object.position = body_state.position;
                arena_object.velocity = body_state.velocity;
            }
        }
    }

    pub(crate) fn snapshot(&mut self) -> SimulationSnapshot {
        self.snapshot_seq += 1;

        SimulationSnapshot {
            match_id: self.state.match_state.id.clone(),
            snapshot_seq: self.snapshot_seq,
            tick: self.state.clock.tick,
            tick_rate: TICK_RATE,
            lifecycle: self.state.match_state.lifecycle,
            health: self.health_snapshot(),
            weapon_definitions: WeaponDefinitions::default(),
            input_seq_by_player: self.input_seq_by_player(),
            match_state: self.state.match_state.clone(),
            players: self.state.entities.players.clone(),
            enemies: self.state.entities.enemies.clone(),
            arena_objects: self.state.entities.arena_objects.clone(),
            projectiles: self.state.entities.projectiles.clone(),
            pickups: self.state.entities.pickups.clone(),
        }
    }

    pub(crate) fn inspect(&self) -> SimulationInspection {
        SimulationInspection {
            state: self.serializable_state(),
            queued_commands: self.command_queue.clone(),
            events: self.events.clone(),
        }
    }

    pub(crate) fn drain_events(&mut self) -> Vec<SimulationEvent> {
        std::mem::take(&mut self.events)
    }

    fn input_seq_by_player(&self) -> HashMap<String, u32> {
        self.state
            .entities
            .players
            .iter()
            .map(|player| (player.id.clone(), player.last_input_seq))
            .collect()
    }

    fn emit(&mut self, kind: &'static str) {
        self.event_seq += 1;
        self.events.push(SimulationEvent {
            seq: self.event_seq,
            tick: self.state.clock.tick,
            kind,
            entity_type: None,
            entity_id: None,
            player_id: None,
            input_seq: None,
            reviver_player_id: None,
            position: None,
            radius: None,
            damage: None,
            knockback_impulse: None,
            affected_entity_ids: None,
            spawned_entity_ids: None,
        });
    }

    fn emit_player_input_applied(&mut self, player_id: String, input_seq: u32) {
        self.event_seq += 1;
        self.events.push(SimulationEvent {
            seq: self.event_seq,
            tick: self.state.clock.tick,
            kind: "player-input-applied",
            entity_type: None,
            entity_id: None,
            player_id: Some(player_id),
            input_seq: Some(input_seq),
            reviver_player_id: None,
            position: None,
            radius: None,
            damage: None,
            knockback_impulse: None,
            affected_entity_ids: None,
            spawned_entity_ids: None,
        });
    }

    fn emit_entity_event(
        &mut self,
        kind: &'static str,
        entity_type: &'static str,
        entity_id: String,
    ) {
        self.event_seq += 1;
        self.events.push(SimulationEvent {
            seq: self.event_seq,
            tick: self.state.clock.tick,
            kind,
            entity_type: Some(entity_type),
            entity_id: Some(entity_id),
            player_id: None,
            input_seq: None,
            reviver_player_id: None,
            position: None,
            radius: None,
            damage: None,
            knockback_impulse: None,
            affected_entity_ids: None,
            spawned_entity_ids: None,
        });
    }

    pub(crate) fn emit_gameplay_event(
        &mut self,
        kind: &'static str,
        entity_id: Option<String>,
        player_id: Option<String>,
    ) {
        self.event_seq += 1;
        self.events.push(SimulationEvent {
            seq: self.event_seq,
            tick: self.state.clock.tick,
            kind,
            entity_type: None,
            entity_id,
            player_id,
            input_seq: None,
            reviver_player_id: None,
            position: None,
            radius: None,
            damage: None,
            knockback_impulse: None,
            affected_entity_ids: None,
            spawned_entity_ids: None,
        });
    }

    pub(crate) fn emit_explosion_event(
        &mut self,
        entity_id: Option<String>,
        position: Vector,
        radius: f32,
        damage: u32,
        knockback_impulse: f32,
        affected_entity_ids: Vec<String>,
        spawned_entity_ids: Vec<String>,
    ) {
        self.event_seq += 1;
        self.events.push(SimulationEvent {
            seq: self.event_seq,
            tick: self.state.clock.tick,
            kind: "explosion",
            entity_type: None,
            entity_id,
            player_id: None,
            input_seq: None,
            reviver_player_id: None,
            position: Some(position),
            radius: Some(radius),
            damage: Some(damage),
            knockback_impulse: Some(knockback_impulse),
            affected_entity_ids: Some(affected_entity_ids),
            spawned_entity_ids: Some(spawned_entity_ids),
        });
    }

    pub(crate) fn emit_player_revived_event(
        &mut self,
        player_id: String,
        reviver_player_id: Option<String>,
    ) {
        self.event_seq += 1;
        self.events.push(SimulationEvent {
            seq: self.event_seq,
            tick: self.state.clock.tick,
            kind: "player-revived",
            entity_type: None,
            entity_id: None,
            player_id: Some(player_id),
            input_seq: None,
            reviver_player_id,
            position: None,
            radius: None,
            damage: None,
            knockback_impulse: None,
            affected_entity_ids: None,
            spawned_entity_ids: None,
        });
    }

    fn serializable_state(&self) -> SerializableSimulationState {
        SerializableSimulationState {
            clock: self.state.clock.clone(),
            match_state: self.state.match_state.clone(),
            entities: SerializableEntityRegistry {
                players: self
                    .state
                    .entities
                    .players
                    .iter()
                    .map(|player| (player.id.clone(), player.clone()))
                    .collect(),
                enemies: self
                    .state
                    .entities
                    .enemies
                    .iter()
                    .map(|enemy| (enemy.id.clone(), enemy.clone()))
                    .collect(),
                arena_objects: self
                    .state
                    .entities
                    .arena_objects
                    .iter()
                    .map(|arena_object| (arena_object.id.clone(), arena_object.clone()))
                    .collect(),
                projectiles: self
                    .state
                    .entities
                    .projectiles
                    .iter()
                    .map(|projectile| (projectile.id.clone(), projectile.clone()))
                    .collect(),
                pickups: self
                    .state
                    .entities
                    .pickups
                    .iter()
                    .map(|pickup| (pickup.id.clone(), pickup.clone()))
                    .collect(),
            },
        }
    }

    fn health_snapshot(&self) -> SimulationHealthSnapshot {
        SimulationHealthSnapshot {
            metrics: SimulationHealthMetrics {
                average_tick_duration_ms: 0,
                worst_tick_duration_ms: 0,
                render_frame_rate: self.render_frame_rate(),
                dynamic_body_count: (self.state.entities.players.len()
                    + self
                        .state
                        .entities
                        .enemies
                        .iter()
                        .filter(|enemy| enemy.status != "defeated")
                        .count()
                    + self.state.entities.projectiles.len()
                    + self
                        .state
                        .entities
                        .arena_objects
                        .iter()
                        .filter(|arena_object| {
                            arena_object.body_mode == "dynamic"
                                && arena_object.status != "destroyed"
                        })
                        .count()) as u32,
                active_enemy_count: self
                    .state
                    .entities
                    .enemies
                    .iter()
                    .filter(|enemy| enemy.status == "active")
                    .count() as u32,
                projectile_count: self.state.entities.projectiles.len() as u32,
                gameplay_debris_count: self
                    .state
                    .entities
                    .arena_objects
                    .iter()
                    .filter(|arena_object| {
                        arena_object.kind == "debris" && arena_object.status != "destroyed"
                    })
                    .count() as u32,
                peer_count: self.peer_count,
                outbound_snapshot_rate: self.outbound_snapshot_count,
                last_outbound_snapshot_bytes: self.last_outbound_snapshot_bytes,
            },
            issues: Vec::new(),
        }
    }

    fn render_frame_rate(&self) -> Option<u32> {
        if self.render_frame_duration_ms.is_empty() {
            return None;
        }

        let total: f64 = self.render_frame_duration_ms.iter().sum();
        let average = total / self.render_frame_duration_ms.len() as f64;

        if average <= 0.0 {
            None
        } else {
            Some((1000.0 / average).round() as u32)
        }
    }

    fn step_result(&self, ticks_advanced: u32, event_start: usize) -> SimulationStepResult {
        SimulationStepResult {
            tick: self.state.clock.tick,
            ticks_advanced,
            events: self.events[event_start..].to_vec(),
        }
    }
}
