use std::collections::HashMap;

use rapier2d::prelude::*;
use serde::{Deserialize, Serialize};
use wasm_bindgen::prelude::*;

const TICK_RATE: u32 = 60;
const FIXED_DELTA_MS: f64 = 1000.0 / TICK_RATE as f64;
const DEFAULT_PLAYER_HEALTH: i32 = 100;
const DEFAULT_PLAYER_MOVEMENT_SPEED: f32 = 5.2;
const PLAYER_RADIUS: f32 = 0.35;
// Keep muzzle offsets aligned with app/game/rendering/render-frame.ts.
const PLAYER_WEAPON_MODEL_SCALE: f32 = 1.46;
const PLAYER_WEAPON_SIDE_OFFSET: f32 = 0.31 * PLAYER_WEAPON_MODEL_SCALE;
const MUZZLE_FLASH_MODEL_HALF_LENGTH: f32 = 0.38;
const PISTOL_PROJECTILE_SPAWN_FORWARD_OFFSET: f32 =
    1.16 * PLAYER_WEAPON_MODEL_SCALE + MUZZLE_FLASH_MODEL_HALF_LENGTH * 0.22;
const SHOTGUN_PROJECTILE_SPAWN_FORWARD_OFFSET: f32 =
    1.5 * PLAYER_WEAPON_MODEL_SCALE + MUZZLE_FLASH_MODEL_HALF_LENGTH * 0.48;
const GRENADE_PROJECTILE_SPAWN_FORWARD_OFFSET: f32 = 0.58;
const PISTOL_COOLDOWN_TICKS: u32 = 18;
const PISTOL_PROJECTILE_SPEED: f32 = 18.0;
const PISTOL_PROJECTILE_LIFETIME_TICKS: u32 = 45;
const PISTOL_DAMAGE: u32 = 20;
const PISTOL_KNOCKBACK_IMPULSE: f32 = 22.0;
const SHOTGUN_COOLDOWN_TICKS: u32 = 42;
const SHOTGUN_PROJECTILE_SPEED: f32 = 14.0;
const SHOTGUN_PROJECTILE_LIFETIME_TICKS: u32 = 18;
const SHOTGUN_DAMAGE: u32 = 16;
const SHOTGUN_KNOCKBACK_IMPULSE: f32 = 42.0;
const SHOTGUN_SPREAD_ANGLES: [f32; 5] = [
    -std::f32::consts::PI / 12.0,
    -std::f32::consts::PI / 24.0,
    0.0,
    std::f32::consts::PI / 24.0,
    std::f32::consts::PI / 12.0,
];
const GRENADE_COOLDOWN_TICKS: u32 = 60;
const GRENADE_PROJECTILE_SPEED: f32 = 8.0;
const GRENADE_PROJECTILE_LIFETIME_TICKS: u32 = 90;
const GRENADE_DAMAGE: u32 = 80;
const GRENADE_KNOCKBACK_IMPULSE: f32 = 120.0;
const GRENADE_BLAST_RADIUS: f32 = 3.0;

#[wasm_bindgen]
pub struct GameCoreAuthority {
    inner: Authority,
}

#[wasm_bindgen]
impl GameCoreAuthority {
    #[wasm_bindgen(constructor)]
    pub fn new(config: JsValue) -> Result<GameCoreAuthority, JsValue> {
        let config = serde_wasm_bindgen::from_value(config)?;

        Ok(GameCoreAuthority {
            inner: Authority::new(config),
        })
    }

    pub fn start(&mut self) {
        self.inner.start();
    }

    pub fn pause(&mut self) {
        self.inner.pause();
    }

    pub fn resume(&mut self) {
        self.inner.resume();
    }

    pub fn end(&mut self) {
        self.inner.end();
    }

    pub fn reset(&mut self, config: JsValue) -> Result<(), JsValue> {
        let config = serde_wasm_bindgen::from_value(config)?;
        self.inner = Authority::new(config);
        Ok(())
    }

    #[wasm_bindgen(js_name = queueCommand)]
    pub fn queue_command(&mut self, command: JsValue) -> Result<(), JsValue> {
        let command = serde_wasm_bindgen::from_value(command)?;
        self.inner.queue_command(command);
        Ok(())
    }

    #[wasm_bindgen(js_name = recordRenderFrame)]
    pub fn record_render_frame(&mut self, elapsed_ms: f64) {
        self.inner.record_render_frame(elapsed_ms);
    }

    #[wasm_bindgen(js_name = recordPeerCount)]
    pub fn record_peer_count(&mut self, peer_count: u32) {
        self.inner.record_peer_count(peer_count);
    }

    #[wasm_bindgen(js_name = recordOutboundSnapshot)]
    pub fn record_outbound_snapshot(
        &mut self,
        snapshot_bytes: u32,
        _published_at_ms: Option<f64>,
        count_toward_rate: Option<bool>,
    ) {
        self.inner
            .record_outbound_snapshot(snapshot_bytes, count_toward_rate.unwrap_or(true));
    }

    #[wasm_bindgen(js_name = registerPlayer)]
    pub fn register_player(&mut self, registration: JsValue) -> Result<JsValue, JsValue> {
        let registration = serde_wasm_bindgen::from_value(registration)?;
        let player = self.inner.register_player(registration);

        to_js_value(&player)
    }

    #[wasm_bindgen(js_name = removeEntity)]
    pub fn remove_entity(&mut self, entity_type: String, entity_id: String) {
        self.inner.remove_entity(&entity_type, &entity_id);
    }

    pub fn step(&mut self, elapsed_ms: f64) -> Result<JsValue, JsValue> {
        self.inner.step(elapsed_ms);
        to_js_value(&self.inner.last_step)
    }

    #[wasm_bindgen(js_name = stepTicks)]
    pub fn step_ticks(&mut self, tick_count: u32) -> Result<JsValue, JsValue> {
        self.inner.step_ticks(tick_count);
        to_js_value(&self.inner.last_step)
    }

    pub fn snapshot(&mut self) -> Result<JsValue, JsValue> {
        to_js_value(&self.inner.snapshot())
    }

    pub fn inspect(&self) -> Result<JsValue, JsValue> {
        to_js_value(&self.inner.inspect())
    }

    #[wasm_bindgen(js_name = drainEvents)]
    pub fn drain_events(&mut self) -> Result<JsValue, JsValue> {
        let events = self.inner.drain_events();

        to_js_value(&events)
    }
}

fn to_js_value<T>(value: &T) -> Result<JsValue, JsValue>
where
    T: Serialize + ?Sized,
{
    value
        .serialize(&serde_wasm_bindgen::Serializer::json_compatible())
        .map_err(|error| JsValue::from_str(&error.to_string()))
}

struct Authority {
    state: SimulationState,
    command_queue: Vec<PlayerInputCommand>,
    events: Vec<SimulationEvent>,
    event_seq: u32,
    projectile_seq: u32,
    last_outbound_snapshot_bytes: u32,
    outbound_snapshot_count: u32,
    snapshot_seq: u32,
    last_step: SimulationStepResult,
    peer_count: u32,
    render_frame_duration_ms: Vec<f64>,
    physics: PhysicsWorld,
}

impl Authority {
    fn new(config: GameCoreConfig) -> Authority {
        let state = initial_state(&config);
        let physics = PhysicsWorld::new(&state);

        Authority {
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

    fn start(&mut self) {
        if self.state.match_state.lifecycle == Lifecycle::Running {
            return;
        }

        self.state.match_state.lifecycle = Lifecycle::Running;
        if self.state.match_state.wave == 0 {
            self.state.match_state.wave = 1;
            self.state.match_state.wave_state.wave = 1;
            self.state.match_state.wave_state.phase = "spawning";
            self.state.match_state.wave_state.budget = 6;
            self.state.match_state.wave_state.active_enemy_cap = 8;
            self.state.match_state.wave_state.spawn_every_ticks = 50;
            self.state.match_state.wave_state.next_spawn_tick = Some(self.state.clock.tick + 1);
            self.emit_gameplay_event("wave-started", Some("wave-1".to_string()), None);
        }
        self.state.match_state.started_at_tick = Some(self.state.clock.tick);
        self.state.match_state.paused_at_tick = None;
        self.emit("match-started");
    }

    fn pause(&mut self) {
        if self.state.match_state.lifecycle != Lifecycle::Running {
            return;
        }

        self.state.match_state.lifecycle = Lifecycle::Paused;
        self.state.match_state.paused_at_tick = Some(self.state.clock.tick);
        self.emit("match-paused");
    }

    fn resume(&mut self) {
        if self.state.match_state.lifecycle != Lifecycle::Paused {
            return;
        }

        self.state.match_state.lifecycle = Lifecycle::Running;
        self.state.match_state.paused_at_tick = None;
        self.emit("match-resumed");
    }

    fn end(&mut self) {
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

    fn queue_command(&mut self, command: PlayerInputCommand) {
        self.command_queue.push(command);
    }

    fn record_render_frame(&mut self, elapsed_ms: f64) {
        if elapsed_ms.is_finite() && elapsed_ms > 0.0 {
            self.render_frame_duration_ms.push(elapsed_ms);
            if self.render_frame_duration_ms.len() > 120 {
                self.render_frame_duration_ms.remove(0);
            }
        }
    }

    fn record_peer_count(&mut self, peer_count: u32) {
        self.peer_count = peer_count;
    }

    fn record_outbound_snapshot(&mut self, snapshot_bytes: u32, count_toward_rate: bool) {
        self.last_outbound_snapshot_bytes = snapshot_bytes;
        if count_toward_rate {
            self.outbound_snapshot_count += 1;
        }
    }

    fn register_player(&mut self, registration: PlayerRegistration) -> PlayerState {
        let player = create_player(&registration);

        self.physics.register_player(&player);
        self.state.entities.players.push(player.clone());
        self.emit_entity_event("entity-registered", "player", player.id.clone());

        player
    }

    fn remove_entity(&mut self, entity_type: &str, entity_id: &str) {
        if entity_type != "player" {
            return;
        }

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

    fn step(&mut self, elapsed_ms: f64) {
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

    fn step_ticks(&mut self, tick_count: u32) {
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
            self.advance_projectiles();
            self.apply_queued_commands();
            self.prepare_physics();
            self.physics.step();
            self.sync_physics_state();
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

    fn advance_projectiles(&mut self) {
        let fixed_delta_seconds = (FIXED_DELTA_MS / 1000.0) as f32;
        let projectile_blocking_walls: Vec<WallBounds> = self
            .state
            .entities
            .arena_objects
            .iter()
            .filter(|arena_object| arena_object_blocks_projectiles(arena_object))
            .map(|arena_object| WallBounds {
                position: arena_object.position,
                size: arena_object.size,
            })
            .collect();

        for projectile in &mut self.state.entities.projectiles {
            let previous_position = projectile.position;

            projectile.age_ticks += 1;
            projectile.position.x += projectile.velocity.x * fixed_delta_seconds;
            projectile.position.y += projectile.velocity.y * fixed_delta_seconds;

            if projectile_hits_wall(
                previous_position,
                projectile.position,
                &projectile_blocking_walls,
            ) {
                projectile.age_ticks = projectile.lifetime_ticks;
            }
        }

        self.state
            .entities
            .projectiles
            .retain(|projectile| projectile.age_ticks < projectile.lifetime_ticks);
    }

    fn prepare_physics(&mut self) {
        for player in &self.state.entities.players {
            let velocity = Vector {
                x: player.movement_intent.x * player.movement_speed,
                y: player.movement_intent.y * player.movement_speed,
            };

            self.physics.set_player_velocity(&player.id, velocity);
        }
    }

    fn sync_physics_state(&mut self) {
        for player in &mut self.state.entities.players {
            if let Some(body_state) = self.physics.player_body_state(&player.id) {
                player.position = body_state.position;
                player.velocity = body_state.velocity;
            }
        }
    }

    fn snapshot(&mut self) -> SimulationSnapshot {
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
            enemies: Vec::new(),
            arena_objects: self.state.entities.arena_objects.clone(),
            projectiles: self.state.entities.projectiles.clone(),
            pickups: Vec::new(),
        }
    }

    fn inspect(&self) -> SimulationInspection {
        SimulationInspection {
            state: self.serializable_state(),
            queued_commands: self.command_queue.clone(),
            events: self.events.clone(),
        }
    }

    fn drain_events(&mut self) -> Vec<SimulationEvent> {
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
        });
    }

    fn emit_gameplay_event(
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
                enemies: HashMap::new(),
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
                pickups: HashMap::new(),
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
                    + self.state.entities.projectiles.len())
                    as u32,
                active_enemy_count: 0,
                projectile_count: self.state.entities.projectiles.len() as u32,
                gameplay_debris_count: 0,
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

struct PhysicsWorld {
    pipeline: PhysicsPipeline,
    gravity: rapier2d::math::Vector,
    integration_parameters: IntegrationParameters,
    islands: IslandManager,
    broad_phase: BroadPhaseBvh,
    narrow_phase: NarrowPhase,
    bodies: RigidBodySet,
    colliders: ColliderSet,
    impulse_joints: ImpulseJointSet,
    multibody_joints: MultibodyJointSet,
    ccd_solver: CCDSolver,
    player_bodies: HashMap<String, RigidBodyHandle>,
}

impl PhysicsWorld {
    fn new(state: &SimulationState) -> PhysicsWorld {
        let mut world = PhysicsWorld {
            pipeline: PhysicsPipeline::new(),
            gravity: vector![0.0, 0.0].into(),
            integration_parameters: IntegrationParameters {
                dt: (FIXED_DELTA_MS / 1000.0) as f32,
                ..IntegrationParameters::default()
            },
            islands: IslandManager::new(),
            broad_phase: BroadPhaseBvh::new(),
            narrow_phase: NarrowPhase::new(),
            bodies: RigidBodySet::new(),
            colliders: ColliderSet::new(),
            impulse_joints: ImpulseJointSet::new(),
            multibody_joints: MultibodyJointSet::new(),
            ccd_solver: CCDSolver::new(),
            player_bodies: HashMap::new(),
        };

        for player in &state.entities.players {
            world.register_player(player);
        }

        for arena_object in &state.entities.arena_objects {
            if arena_object.solid {
                world.register_arena_object(arena_object);
            }
        }

        world
    }

    fn register_player(&mut self, player: &PlayerState) {
        let body = RigidBodyBuilder::dynamic()
            .translation(vector![player.position.x, player.position.y].into())
            .lock_rotations()
            .gravity_scale(0.0)
            .linear_damping(0.0)
            .ccd_enabled(true)
            .build();
        let handle = self.bodies.insert(body);
        let collider = ColliderBuilder::ball(PLAYER_RADIUS).build();

        self.colliders
            .insert_with_parent(collider, handle, &mut self.bodies);
        self.player_bodies.insert(player.id.clone(), handle);
    }

    fn remove_player(&mut self, player_id: &str) {
        if let Some(handle) = self.player_bodies.remove(player_id) {
            self.bodies.remove(
                handle,
                &mut self.islands,
                &mut self.colliders,
                &mut self.impulse_joints,
                &mut self.multibody_joints,
                true,
            );
        }
    }

    fn register_arena_object(&mut self, arena_object: &ArenaObjectState) {
        let body = RigidBodyBuilder::fixed()
            .translation(vector![arena_object.position.x, arena_object.position.y].into())
            .build();
        let handle = self.bodies.insert(body);
        let collider =
            ColliderBuilder::cuboid(arena_object.size.x / 2.0, arena_object.size.y / 2.0).build();

        self.colliders
            .insert_with_parent(collider, handle, &mut self.bodies);
    }

    fn set_player_velocity(&mut self, player_id: &str, velocity: Vector) {
        if let Some(handle) = self.player_bodies.get(player_id) {
            if let Some(body) = self.bodies.get_mut(*handle) {
                body.set_linvel(vector![velocity.x, velocity.y].into(), true);
            }
        }
    }

    fn player_body_state(&self, player_id: &str) -> Option<BodyState> {
        let handle = self.player_bodies.get(player_id)?;
        let body = self.bodies.get(*handle)?;
        let position = body.translation();
        let velocity = body.linvel();

        Some(BodyState {
            position: Vector {
                x: position.x,
                y: position.y,
            },
            velocity: Vector {
                x: velocity.x,
                y: velocity.y,
            },
        })
    }

    fn step(&mut self) {
        self.pipeline.step(
            self.gravity,
            &self.integration_parameters,
            &mut self.islands,
            &mut self.broad_phase,
            &mut self.narrow_phase,
            &mut self.bodies,
            &mut self.colliders,
            &mut self.impulse_joints,
            &mut self.multibody_joints,
            &mut self.ccd_solver,
            &(),
            &(),
        );
    }
}

#[derive(Clone)]
struct BodyState {
    position: Vector,
    velocity: Vector,
}

#[derive(Clone, Copy, Debug, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Vector {
    x: f32,
    y: f32,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GameCoreConfig {
    match_id: String,
    #[serde(default)]
    players: Vec<PlayerRegistration>,
    #[serde(default)]
    arena_objects: Vec<ArenaObjectRegistration>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PlayerRegistration {
    id: String,
    seat: String,
    position: Vector,
    #[serde(default)]
    aim_direction: Option<Vector>,
    #[serde(default)]
    current_weapon: Option<String>,
    #[serde(default)]
    health: Option<i32>,
    #[serde(default)]
    max_health: Option<i32>,
    #[serde(default)]
    movement_speed: Option<f32>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ArenaObjectRegistration {
    id: String,
    kind: String,
    position: Vector,
    size: Vector,
    solid: bool,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct PlayerInputCommand {
    kind: String,
    player_id: String,
    input_seq: u32,
    movement: Vector,
    aim: Vector,
    firing: bool,
    switch_weapon: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct SimulationInspection {
    state: SerializableSimulationState,
    queued_commands: Vec<PlayerInputCommand>,
    events: Vec<SimulationEvent>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct SerializableSimulationState {
    clock: ClockState,
    #[serde(rename = "match")]
    match_state: MatchState,
    entities: SerializableEntityRegistry,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct SerializableEntityRegistry {
    players: HashMap<String, PlayerState>,
    enemies: HashMap<String, EmptyEntity>,
    arena_objects: HashMap<String, ArenaObjectState>,
    projectiles: HashMap<String, ProjectileState>,
    pickups: HashMap<String, EmptyEntity>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct SimulationState {
    clock: ClockState,
    #[serde(rename = "match")]
    match_state: MatchState,
    entities: EntityRegistry,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct ClockState {
    tick: u32,
    tick_rate: u32,
    fixed_delta_ms: f64,
    elapsed_ms: f64,
    accumulator_ms: f64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct MatchState {
    id: String,
    lifecycle: Lifecycle,
    wave: u32,
    wave_state: WaveState,
    score: u32,
    enemy_defeat_count: u32,
    started_at_tick: Option<u32>,
    paused_at_tick: Option<u32>,
    ended_at_tick: Option<u32>,
    result: Option<SimulationRunResult>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
enum Lifecycle {
    Lobby,
    Running,
    Paused,
    Ended,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct SimulationRunResult {
    score: u32,
    wave_reached: u32,
    survival_ticks: u32,
    enemies_defeated: u32,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct WaveState {
    wave: u32,
    phase: &'static str,
    budget: u32,
    spawned: u32,
    defeated: u32,
    active_enemy_cap: u32,
    spawn_every_ticks: u32,
    next_spawn_tick: Option<u32>,
    intermission_ticks_remaining: u32,
    entrance_index: u32,
    entrances: Vec<Vector>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct EntityRegistry {
    players: Vec<PlayerState>,
    enemies: Vec<EmptyEntity>,
    arena_objects: Vec<ArenaObjectState>,
    projectiles: Vec<ProjectileState>,
    pickups: Vec<EmptyEntity>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct EmptyEntity {}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct PlayerState {
    id: String,
    seat: String,
    status: &'static str,
    position: Vector,
    velocity: Vector,
    knockback_velocity: Vector,
    movement_intent: Vector,
    aim_direction: Vector,
    firing: bool,
    current_weapon: String,
    weapons: PlayerWeaponInventory,
    health: i32,
    max_health: i32,
    revive: Option<EmptyEntity>,
    movement_speed: f32,
    last_input_seq: u32,
    last_input_tick: Option<u32>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct PlayerWeaponInventory {
    pistol: PlayerWeaponState,
    shotgun: PlayerWeaponState,
    grenade: PlayerWeaponState,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct PlayerWeaponState {
    available: bool,
    ammo: Option<u32>,
    cooldown_ticks_remaining: u32,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct ArenaObjectState {
    id: String,
    kind: String,
    status: &'static str,
    position: Vector,
    size: Vector,
    velocity: Vector,
    knockback_velocity: Vector,
    solid: bool,
    body_mode: &'static str,
    gameplay_relevant: bool,
    damage: u32,
    health: i32,
    max_health: i32,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct ProjectileState {
    id: String,
    kind: &'static str,
    owner_player_id: String,
    position: Vector,
    velocity: Vector,
    damage: u32,
    knockback_impulse: f32,
    blast_radius: Option<f32>,
    age_ticks: u32,
    lifetime_ticks: u32,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct SimulationSnapshot {
    match_id: String,
    snapshot_seq: u32,
    tick: u32,
    tick_rate: u32,
    lifecycle: Lifecycle,
    health: SimulationHealthSnapshot,
    weapon_definitions: WeaponDefinitions,
    input_seq_by_player: HashMap<String, u32>,
    #[serde(rename = "match")]
    match_state: MatchState,
    players: Vec<PlayerState>,
    enemies: Vec<EmptyEntity>,
    arena_objects: Vec<ArenaObjectState>,
    projectiles: Vec<ProjectileState>,
    pickups: Vec<EmptyEntity>,
}

#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
struct SimulationHealthSnapshot {
    metrics: SimulationHealthMetrics,
    issues: Vec<EmptyEntity>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct SimulationHealthMetrics {
    average_tick_duration_ms: u32,
    worst_tick_duration_ms: u32,
    render_frame_rate: Option<u32>,
    dynamic_body_count: u32,
    active_enemy_count: u32,
    projectile_count: u32,
    gameplay_debris_count: u32,
    peer_count: u32,
    outbound_snapshot_rate: u32,
    last_outbound_snapshot_bytes: u32,
}

impl Default for SimulationHealthMetrics {
    fn default() -> Self {
        SimulationHealthMetrics {
            average_tick_duration_ms: 0,
            worst_tick_duration_ms: 0,
            render_frame_rate: None,
            dynamic_body_count: 0,
            active_enemy_count: 0,
            projectile_count: 0,
            gameplay_debris_count: 0,
            peer_count: 0,
            outbound_snapshot_rate: 0,
            last_outbound_snapshot_bytes: 0,
        }
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct WeaponDefinitions {
    pistol: WeaponDefinition,
    shotgun: WeaponDefinition,
    grenade: WeaponDefinition,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct WeaponDefinition {
    cooldown_ticks: u32,
    aim_cue_distance: f32,
    spread_angles: Vec<f32>,
    fuse_ticks: Option<u32>,
    blast_radius: Option<f32>,
}

impl Default for WeaponDefinitions {
    fn default() -> Self {
        WeaponDefinitions {
            pistol: WeaponDefinition {
                cooldown_ticks: PISTOL_COOLDOWN_TICKS,
                aim_cue_distance: 2.2,
                spread_angles: vec![0.0],
                fuse_ticks: None,
                blast_radius: None,
            },
            shotgun: WeaponDefinition {
                cooldown_ticks: SHOTGUN_COOLDOWN_TICKS,
                aim_cue_distance: 1.45,
                spread_angles: SHOTGUN_SPREAD_ANGLES.to_vec(),
                fuse_ticks: None,
                blast_radius: None,
            },
            grenade: WeaponDefinition {
                cooldown_ticks: GRENADE_COOLDOWN_TICKS,
                aim_cue_distance: 3.2,
                spread_angles: vec![0.0],
                fuse_ticks: Some(GRENADE_PROJECTILE_LIFETIME_TICKS),
                blast_radius: Some(GRENADE_BLAST_RADIUS),
            },
        }
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct SimulationEvent {
    seq: u32,
    tick: u32,
    kind: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    entity_type: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    entity_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    player_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    input_seq: Option<u32>,
}

#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
struct SimulationStepResult {
    tick: u32,
    ticks_advanced: u32,
    events: Vec<SimulationEvent>,
}

fn initial_state(config: &GameCoreConfig) -> SimulationState {
    SimulationState {
        clock: ClockState {
            tick: 0,
            tick_rate: TICK_RATE,
            fixed_delta_ms: FIXED_DELTA_MS,
            elapsed_ms: 0.0,
            accumulator_ms: 0.0,
        },
        match_state: MatchState {
            id: config.match_id.clone(),
            lifecycle: Lifecycle::Lobby,
            wave: 0,
            wave_state: WaveState {
                wave: 0,
                phase: "pending",
                budget: 0,
                spawned: 0,
                defeated: 0,
                active_enemy_cap: 0,
                spawn_every_ticks: 0,
                next_spawn_tick: None,
                intermission_ticks_remaining: 0,
                entrance_index: 0,
                entrances: Vec::new(),
            },
            score: 0,
            enemy_defeat_count: 0,
            started_at_tick: None,
            paused_at_tick: None,
            ended_at_tick: None,
            result: None,
        },
        entities: EntityRegistry {
            players: config.players.iter().map(create_player).collect(),
            enemies: Vec::new(),
            arena_objects: config
                .arena_objects
                .iter()
                .map(create_arena_object)
                .collect(),
            projectiles: Vec::new(),
            pickups: Vec::new(),
        },
    }
}

fn create_player(registration: &PlayerRegistration) -> PlayerState {
    let max_health = registration.max_health.unwrap_or(DEFAULT_PLAYER_HEALTH);
    let health = registration.health.unwrap_or(max_health);
    let mut weapons = PlayerWeaponInventory {
        pistol: PlayerWeaponState {
            available: true,
            ammo: None,
            cooldown_ticks_remaining: 0,
        },
        shotgun: PlayerWeaponState {
            available: false,
            ammo: Some(0),
            cooldown_ticks_remaining: 0,
        },
        grenade: PlayerWeaponState {
            available: false,
            ammo: Some(0),
            cooldown_ticks_remaining: 0,
        },
    };
    let requested_weapon = registration.current_weapon.as_deref().unwrap_or("pistol");

    if requested_weapon == "shotgun" {
        weapons.shotgun.available = true;
        weapons.shotgun.ammo = Some(6);
    }
    if requested_weapon == "grenade" {
        weapons.grenade.available = true;
        weapons.grenade.ammo = Some(3);
    }

    PlayerState {
        id: registration.id.clone(),
        seat: registration.seat.clone(),
        status: "alive",
        position: registration.position,
        velocity: Vector::default(),
        knockback_velocity: Vector::default(),
        movement_intent: Vector::default(),
        aim_direction: registration
            .aim_direction
            .unwrap_or(Vector { x: 1.0, y: 0.0 }),
        firing: false,
        current_weapon: if weapon_available(&weapons, requested_weapon) {
            requested_weapon.to_string()
        } else {
            "pistol".to_string()
        },
        weapons,
        health,
        max_health,
        revive: None,
        movement_speed: registration
            .movement_speed
            .unwrap_or(DEFAULT_PLAYER_MOVEMENT_SPEED),
        last_input_seq: 0,
        last_input_tick: None,
    }
}

fn create_arena_object(registration: &ArenaObjectRegistration) -> ArenaObjectState {
    ArenaObjectState {
        id: registration.id.clone(),
        kind: registration.kind.clone(),
        status: "intact",
        position: registration.position,
        size: registration.size,
        velocity: Vector::default(),
        knockback_velocity: Vector::default(),
        solid: registration.solid,
        body_mode: "fixed",
        gameplay_relevant: true,
        damage: 15,
        health: 100,
        max_health: 100,
    }
}

#[derive(Clone, Copy)]
struct WallBounds {
    position: Vector,
    size: Vector,
}

struct WeaponFireResult {
    weapon_kind: String,
    projectiles: Vec<ProjectileState>,
}

fn decrement_weapon_cooldown(weapon: &mut PlayerWeaponState) {
    weapon.cooldown_ticks_remaining = weapon.cooldown_ticks_remaining.saturating_sub(1);
}

fn apply_weapon_switch(player: &mut PlayerState, switch_weapon: &str) {
    match switch_weapon {
        "next" => {
            if let Some(weapon) =
                adjacent_available_weapon(&player.weapons, &player.current_weapon, 1)
            {
                player.current_weapon = weapon.to_string();
            }
        }
        "previous" => {
            if let Some(weapon) =
                adjacent_available_weapon(&player.weapons, &player.current_weapon, -1)
            {
                player.current_weapon = weapon.to_string();
            }
        }
        "pistol" | "shotgun" | "grenade" if weapon_available(&player.weapons, switch_weapon) => {
            player.current_weapon = switch_weapon.to_string();
        }
        _ => {}
    }
}

fn adjacent_available_weapon(
    weapons: &PlayerWeaponInventory,
    current_weapon: &str,
    direction: i32,
) -> Option<&'static str> {
    let weapon_order = ["pistol", "shotgun", "grenade"];
    let current_index = weapon_order
        .iter()
        .position(|weapon| *weapon == current_weapon)
        .unwrap_or(0) as i32;

    for offset in 1..=weapon_order.len() as i32 {
        let index = (current_index + direction * offset).rem_euclid(weapon_order.len() as i32);
        let weapon = weapon_order[index as usize];

        if weapon_available(weapons, weapon) {
            return Some(weapon);
        }
    }

    None
}

fn weapon_available(weapons: &PlayerWeaponInventory, weapon_kind: &str) -> bool {
    match weapon_kind {
        "pistol" => weapons.pistol.available,
        "shotgun" => weapons.shotgun.available,
        "grenade" => weapons.grenade.available,
        _ => false,
    }
}

fn weapon_state_mut<'a>(
    weapons: &'a mut PlayerWeaponInventory,
    weapon_kind: &str,
) -> Option<&'a mut PlayerWeaponState> {
    match weapon_kind {
        "pistol" => Some(&mut weapons.pistol),
        "shotgun" => Some(&mut weapons.shotgun),
        "grenade" => Some(&mut weapons.grenade),
        _ => None,
    }
}

fn fire_player_weapon(
    player: &mut PlayerState,
    tick: u32,
    projectile_seq: &mut u32,
) -> Option<WeaponFireResult> {
    let weapon_kind = player.current_weapon.clone();
    let owner_player_id = player.id.clone();
    let position = player.position;
    let direction = read_aim_direction(player.aim_direction, Vector { x: 1.0, y: 0.0 });
    let weapon = weapon_state_mut(&mut player.weapons, &weapon_kind)?;

    if !weapon.available || weapon.cooldown_ticks_remaining > 0 || weapon.ammo == Some(0) {
        return None;
    }

    if let Some(ammo) = weapon.ammo.as_mut() {
        *ammo = ammo.saturating_sub(1);
    }
    weapon.cooldown_ticks_remaining = weapon_cooldown_ticks(&weapon_kind);

    Some(WeaponFireResult {
        weapon_kind: weapon_kind.clone(),
        projectiles: create_weapon_projectiles(
            &owner_player_id,
            &weapon_kind,
            position,
            direction,
            tick,
            projectile_seq,
        ),
    })
}

fn weapon_cooldown_ticks(weapon_kind: &str) -> u32 {
    match weapon_kind {
        "shotgun" => SHOTGUN_COOLDOWN_TICKS,
        "grenade" => GRENADE_COOLDOWN_TICKS,
        _ => PISTOL_COOLDOWN_TICKS,
    }
}

fn create_weapon_projectiles(
    owner_player_id: &str,
    weapon_kind: &str,
    position: Vector,
    direction: Vector,
    tick: u32,
    projectile_seq: &mut u32,
) -> Vec<ProjectileState> {
    let spawn_position = weapon_projectile_spawn_position(weapon_kind, position, direction);

    match weapon_kind {
        "shotgun" => SHOTGUN_SPREAD_ANGLES
            .iter()
            .map(|angle| {
                create_projectile(
                    owner_player_id,
                    "shotgun-pellet",
                    spawn_position,
                    rotate_vector(direction, *angle),
                    SHOTGUN_PROJECTILE_SPEED,
                    SHOTGUN_DAMAGE,
                    SHOTGUN_KNOCKBACK_IMPULSE,
                    None,
                    SHOTGUN_PROJECTILE_LIFETIME_TICKS,
                    tick,
                    projectile_seq,
                )
            })
            .collect(),
        "grenade" => vec![create_projectile(
            owner_player_id,
            "grenade",
            spawn_position,
            direction,
            GRENADE_PROJECTILE_SPEED,
            GRENADE_DAMAGE,
            GRENADE_KNOCKBACK_IMPULSE,
            Some(GRENADE_BLAST_RADIUS),
            GRENADE_PROJECTILE_LIFETIME_TICKS,
            tick,
            projectile_seq,
        )],
        _ => vec![create_projectile(
            owner_player_id,
            "pistol-round",
            spawn_position,
            direction,
            PISTOL_PROJECTILE_SPEED,
            PISTOL_DAMAGE,
            PISTOL_KNOCKBACK_IMPULSE,
            None,
            PISTOL_PROJECTILE_LIFETIME_TICKS,
            tick,
            projectile_seq,
        )],
    }
}

fn weapon_projectile_spawn_position(
    weapon_kind: &str,
    position: Vector,
    direction: Vector,
) -> Vector {
    let forward_offset = match weapon_kind {
        "shotgun" => SHOTGUN_PROJECTILE_SPAWN_FORWARD_OFFSET,
        "grenade" => GRENADE_PROJECTILE_SPAWN_FORWARD_OFFSET,
        _ => PISTOL_PROJECTILE_SPAWN_FORWARD_OFFSET,
    };
    let side_offset = if weapon_kind == "grenade" {
        0.0
    } else {
        PLAYER_WEAPON_SIDE_OFFSET
    };

    Vector {
        x: position.x + direction.x * forward_offset - direction.y * side_offset,
        y: position.y + direction.y * forward_offset + direction.x * side_offset,
    }
}

#[allow(clippy::too_many_arguments)]
fn create_projectile(
    owner_player_id: &str,
    kind: &'static str,
    position: Vector,
    direction: Vector,
    speed: f32,
    damage: u32,
    knockback_impulse: f32,
    blast_radius: Option<f32>,
    lifetime_ticks: u32,
    tick: u32,
    projectile_seq: &mut u32,
) -> ProjectileState {
    *projectile_seq += 1;

    ProjectileState {
        id: format!("{owner_player_id}-{kind}-{tick}-{}", *projectile_seq),
        kind,
        owner_player_id: owner_player_id.to_string(),
        position,
        velocity: Vector {
            x: direction.x * speed,
            y: direction.y * speed,
        },
        damage,
        knockback_impulse,
        blast_radius,
        age_ticks: 0,
        lifetime_ticks,
    }
}

fn arena_object_blocks_projectiles(arena_object: &ArenaObjectState) -> bool {
    arena_object.solid && arena_object.kind == "wall" && arena_object.status == "intact"
}

fn projectile_hits_wall(start: Vector, end: Vector, walls: &[WallBounds]) -> bool {
    walls
        .iter()
        .any(|wall| segment_intersects_wall_bounds(start, end, *wall))
}

fn segment_intersects_wall_bounds(start: Vector, end: Vector, wall: WallBounds) -> bool {
    let min = Vector {
        x: wall.position.x - wall.size.x / 2.0,
        y: wall.position.y - wall.size.y / 2.0,
    };
    let max = Vector {
        x: wall.position.x + wall.size.x / 2.0,
        y: wall.position.y + wall.size.y / 2.0,
    };
    let delta = Vector {
        x: end.x - start.x,
        y: end.y - start.y,
    };
    let Some((x_min, x_max)) = clipped_segment_axis(start.x, delta.x, min.x, max.x) else {
        return false;
    };
    let Some((y_min, y_max)) = clipped_segment_axis(start.y, delta.y, min.y, max.y) else {
        return false;
    };

    x_min.max(y_min).max(0.0) <= x_max.min(y_max).min(1.0)
}

fn clipped_segment_axis(start: f32, delta: f32, min: f32, max: f32) -> Option<(f32, f32)> {
    if delta.abs() <= f32::EPSILON {
        if start < min || start > max {
            return None;
        }

        return Some((0.0, 1.0));
    }

    let entry = (min - start) / delta;
    let exit = (max - start) / delta;

    Some((entry.min(exit), entry.max(exit)))
}

fn rotate_vector(vector: Vector, radians: f32) -> Vector {
    let sin = radians.sin();
    let cos = radians.cos();

    Vector {
        x: vector.x * cos - vector.y * sin,
        y: vector.x * sin + vector.y * cos,
    }
}

fn normalize(vector: Vector) -> Vector {
    let magnitude = (vector.x.powi(2) + vector.y.powi(2)).sqrt();

    if magnitude <= f32::EPSILON {
        return Vector::default();
    }

    Vector {
        x: vector.x / magnitude,
        y: vector.y / magnitude,
    }
}

fn read_aim_direction(next_aim: Vector, current_aim: Vector) -> Vector {
    let normalized = normalize(next_aim);

    if normalized.x == 0.0 && normalized.y == 0.0 {
        current_aim
    } else {
        normalized
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn advances_player_with_rapier_owned_physics() {
        let mut authority = Authority::new(GameCoreConfig {
            match_id: "rust-core-test".to_string(),
            players: vec![PlayerRegistration {
                id: "player1".to_string(),
                seat: "player1".to_string(),
                position: Vector { x: 0.0, y: 0.0 },
                aim_direction: None,
                current_weapon: None,
                health: None,
                max_health: None,
                movement_speed: Some(6.0),
            }],
            arena_objects: Vec::new(),
        });

        authority.start();
        authority.queue_command(PlayerInputCommand {
            kind: "player-input".to_string(),
            player_id: "player1".to_string(),
            input_seq: 1,
            movement: Vector { x: 1.0, y: 0.0 },
            aim: Vector { x: 1.0, y: 0.0 },
            firing: false,
            switch_weapon: "none".to_string(),
        });
        authority.step_ticks(10);

        let snapshot = authority.snapshot();
        let player = snapshot.players.first().expect("player exists");

        assert_eq!(snapshot.tick, 10);
        assert!(player.position.x > 0.9);
        assert_eq!(player.last_input_seq, 1);
    }

    #[test]
    fn fixed_walls_block_player_bodies() {
        let mut authority = Authority::new(GameCoreConfig {
            match_id: "rust-core-collision-test".to_string(),
            players: vec![PlayerRegistration {
                id: "player1".to_string(),
                seat: "player1".to_string(),
                position: Vector { x: 0.0, y: 0.0 },
                aim_direction: None,
                current_weapon: None,
                health: None,
                max_health: None,
                movement_speed: Some(10.0),
            }],
            arena_objects: vec![ArenaObjectRegistration {
                id: "wall-east".to_string(),
                kind: "wall".to_string(),
                position: Vector { x: 1.0, y: 0.0 },
                size: Vector { x: 0.5, y: 4.0 },
                solid: true,
            }],
        });

        authority.start();
        authority.queue_command(PlayerInputCommand {
            kind: "player-input".to_string(),
            player_id: "player1".to_string(),
            input_seq: 1,
            movement: Vector { x: 1.0, y: 0.0 },
            aim: Vector { x: 1.0, y: 0.0 },
            firing: false,
            switch_weapon: "none".to_string(),
        });
        authority.step_ticks(30);

        let player = authority
            .snapshot()
            .players
            .first()
            .expect("player exists")
            .clone();

        assert!(player.position.x < 0.45);
    }

    #[test]
    fn firing_spawns_pistol_projectiles_and_weapon_events() {
        let mut authority = Authority::new(GameCoreConfig {
            match_id: "rust-core-fire-test".to_string(),
            players: vec![PlayerRegistration {
                id: "player1".to_string(),
                seat: "player1".to_string(),
                position: Vector { x: 0.0, y: 0.0 },
                aim_direction: Some(Vector { x: 1.0, y: 0.0 }),
                current_weapon: None,
                health: None,
                max_health: None,
                movement_speed: None,
            }],
            arena_objects: Vec::new(),
        });

        authority.start();
        authority.queue_command(PlayerInputCommand {
            kind: "player-input".to_string(),
            player_id: "player1".to_string(),
            input_seq: 1,
            movement: Vector { x: 0.0, y: 0.0 },
            aim: Vector { x: 1.0, y: 0.0 },
            firing: true,
            switch_weapon: "none".to_string(),
        });

        let step = {
            authority.step_ticks(1);
            authority.last_step.clone()
        };
        let snapshot = authority.snapshot();
        let projectile = snapshot.projectiles.first().expect("projectile exists");
        let player = snapshot.players.first().expect("player exists");

        assert_eq!(projectile.kind, "pistol-round");
        assert_eq!(projectile.owner_player_id, "player1");
        assert!(
            (projectile.position.x - PISTOL_PROJECTILE_SPAWN_FORWARD_OFFSET).abs() < 0.0001,
            "projectile x was {}",
            projectile.position.x
        );
        assert!(
            (projectile.position.y - PLAYER_WEAPON_SIDE_OFFSET).abs() < 0.0001,
            "projectile y was {}",
            projectile.position.y
        );
        assert!(projectile.velocity.x > 0.0);
        assert_eq!(
            player.weapons.pistol.cooldown_ticks_remaining,
            PISTOL_COOLDOWN_TICKS
        );
        assert!(step.events.iter().any(|event| {
            event.kind == "weapon-fired"
                && event.player_id.as_deref() == Some("player1")
                && event.entity_id.as_deref() == Some("pistol")
        }));
    }

    #[test]
    fn firearm_projectiles_stop_at_solid_arena_walls() {
        let mut authority = Authority::new(GameCoreConfig {
            match_id: "rust-core-projectile-wall-test".to_string(),
            players: vec![PlayerRegistration {
                id: "player1".to_string(),
                seat: "player1".to_string(),
                position: Vector { x: 0.0, y: 0.0 },
                aim_direction: Some(Vector { x: 1.0, y: 0.0 }),
                current_weapon: None,
                health: None,
                max_health: None,
                movement_speed: None,
            }],
            arena_objects: vec![ArenaObjectRegistration {
                id: "wall-east".to_string(),
                kind: "wall".to_string(),
                position: Vector { x: 2.25, y: 0.0 },
                size: Vector { x: 0.2, y: 3.0 },
                solid: true,
            }],
        });

        authority.start();
        authority.queue_command(PlayerInputCommand {
            kind: "player-input".to_string(),
            player_id: "player1".to_string(),
            input_seq: 1,
            movement: Vector { x: 0.0, y: 0.0 },
            aim: Vector { x: 1.0, y: 0.0 },
            firing: true,
            switch_weapon: "none".to_string(),
        });
        authority.step_ticks(1);

        assert_eq!(authority.snapshot().projectiles.len(), 1);

        authority.step_ticks(2);

        assert_eq!(authority.snapshot().projectiles.len(), 0);
    }

    #[test]
    fn projectile_wall_hits_use_only_the_traveled_segment() {
        let wall = WallBounds {
            position: Vector { x: 10.0, y: 10.0 },
            size: Vector { x: 1.0, y: 1.0 },
        };

        assert!(!segment_intersects_wall_bounds(
            Vector { x: 0.0, y: 0.0 },
            Vector { x: 1.0, y: 1.0 },
            wall,
        ));
        assert!(segment_intersects_wall_bounds(
            Vector { x: 0.0, y: 0.0 },
            Vector { x: 10.0, y: 10.0 },
            wall,
        ));
    }
}
