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
const WAVE_INITIAL_BUDGET: u32 = 6;
const WAVE_BUDGET_INCREASE: u32 = 4;
const WAVE_INITIAL_ACTIVE_ENEMY_CAP: u32 = 8;
const WAVE_ACTIVE_ENEMY_CAP_INCREASE: u32 = 2;
const WAVE_ACTIVE_ENEMY_CAP_INCREASE_EVERY: u32 = 2;
const WAVE_MAX_ACTIVE_ENEMY_CAP: u32 = 24;
const WAVE_INITIAL_SPAWN_EVERY_TICKS: u32 = 50;
const WAVE_SPAWN_EVERY_REDUCTION: u32 = 4;
const WAVE_MIN_SPAWN_EVERY_TICKS: u32 = 20;
const WAVE_INITIAL_INTERMISSION_TICKS: u32 = 240;
const WAVE_INTERMISSION_REDUCTION: u32 = 15;
const WAVE_MIN_INTERMISSION_TICKS: u32 = 90;
const ENEMY_SPAWN_WARNING_TICKS: u32 = 30;
const ENEMY_CONTACT_GRACE_TICKS: u32 = 12;
const ZOMBIE_HEALTH: i32 = 60;
const ZOMBIE_MOVEMENT_SPEED: f32 = 1.45;
const ZOMBIE_CONTACT_DAMAGE: u32 = 10;
const ZOMBIE_CONTACT_RADIUS: f32 = 0.82;
const ZOMBIE_ATTACK_COOLDOWN_TICKS: u32 = 36;
const ZOMBIE_CONTACT_KNOCKBACK_IMPULSE: f32 = 3.0;
const ZOMBIE_SCORE_VALUE: u32 = 25;
const BRUTE_HEALTH: i32 = 140;
const BRUTE_MOVEMENT_SPEED: f32 = 1.15;
const BRUTE_CONTACT_DAMAGE: u32 = 22;
const BRUTE_CONTACT_RADIUS: f32 = 0.9;
const BRUTE_ATTACK_COOLDOWN_TICKS: u32 = 48;
const BRUTE_CONTACT_KNOCKBACK_IMPULSE: f32 = 5.0;
const BRUTE_SCORE_VALUE: u32 = 75;
const RUNNER_HEALTH: i32 = 45;
const RUNNER_MOVEMENT_SPEED: f32 = 2.35;
const RUNNER_CONTACT_DAMAGE: u32 = 8;
const RUNNER_CONTACT_RADIUS: f32 = 0.74;
const RUNNER_ATTACK_COOLDOWN_TICKS: u32 = 30;
const RUNNER_CONTACT_KNOCKBACK_IMPULSE: f32 = 2.4;
const RUNNER_SCORE_VALUE: u32 = 35;
const ENEMY_PHYSICS_RADIUS_SCALE: f32 = 0.42;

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
            self.start_wave(1);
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
            self.advance_wave_state();
            self.advance_projectiles();
            self.apply_queued_commands();
            self.prepare_physics();
            self.physics.step();
            self.sync_physics_state();
            self.clear_wave_if_complete();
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

    fn advance_wave_state(&mut self) {
        if self.state.match_state.wave_state.phase == "intermission" {
            let remaining = self
                .state
                .match_state
                .wave_state
                .intermission_ticks_remaining
                .saturating_sub(1);
            self.state
                .match_state
                .wave_state
                .intermission_ticks_remaining = remaining;

            if remaining == 0 {
                self.start_wave(self.state.match_state.wave + 1);
            }

            return;
        }

        if self.state.match_state.wave_state.phase != "spawning"
            || self.state.match_state.wave_state.entrances.is_empty()
            || self.state.match_state.wave_state.spawned >= self.state.match_state.wave_state.budget
            || self.state.clock.tick
                < self
                    .state
                    .match_state
                    .wave_state
                    .next_spawn_tick
                    .unwrap_or(u32::MAX)
            || self.current_wave_pressure_count()
                >= self.state.match_state.wave_state.active_enemy_cap
        {
            return;
        }

        let enemy = self.create_wave_enemy();
        self.state.entities.enemies.push(enemy);

        if self.state.match_state.wave_state.spawned >= self.state.match_state.wave_state.budget {
            self.state.match_state.wave_state.next_spawn_tick = None;
        } else {
            self.state.match_state.wave_state.next_spawn_tick =
                Some(self.state.clock.tick + self.state.match_state.wave_state.spawn_every_ticks);
        }
    }

    fn create_wave_enemy(&mut self) -> EnemyState {
        let spawn_number = self.state.match_state.wave_state.spawned + 1;
        let entrance_index = self.state.match_state.wave_state.entrance_index as usize
            % self.state.match_state.wave_state.entrances.len();
        let position = self.state.match_state.wave_state.entrances[entrance_index];
        let kind = wave_enemy_kind(self.state.match_state.wave, spawn_number);

        self.state.match_state.wave_state.spawned += 1;
        self.state.match_state.wave_state.entrance_index =
            (entrance_index as u32 + 1) % self.state.match_state.wave_state.entrances.len() as u32;

        create_enemy(&EnemyRegistration {
            id: format!(
                "wave-{}-{}-{}",
                self.state.match_state.wave, kind, spawn_number
            ),
            kind: kind.to_string(),
            status: Some("spawning".to_string()),
            position,
            spawn_started_tick: Some(Some(self.state.clock.tick)),
            spawn_activation_tick: Some(Some(self.state.clock.tick + ENEMY_SPAWN_WARNING_TICKS)),
            health: None,
            max_health: None,
            movement_speed: None,
            contact_damage: None,
            contact_radius: None,
            attack_cooldown_ticks: None,
            attack_cooldown_ticks_remaining: None,
            contact_knockback_impulse: None,
            score_value: None,
            wave_number: Some(Some(self.state.match_state.wave)),
            target_player_id: Some(None),
        })
    }

    fn advance_projectiles(&mut self) {
        let fixed_delta_seconds = (FIXED_DELTA_MS / 1000.0) as f32;
        let mut next_projectiles = Vec::new();
        let mut defeated_enemy_ids = Vec::new();
        let mut destroyed_arena_object_ids = Vec::new();

        for mut projectile in std::mem::take(&mut self.state.entities.projectiles) {
            let previous_position = projectile.position;

            projectile.age_ticks += 1;
            projectile.position.x += projectile.velocity.x * fixed_delta_seconds;
            projectile.position.y += projectile.velocity.y * fixed_delta_seconds;

            let hit = self.projectile_hit(previous_position, projectile.position);

            match hit {
                Some(ProjectileHit::Wall) => {
                    projectile.age_ticks = projectile.lifetime_ticks;
                }
                Some(ProjectileHit::Enemy(index)) => {
                    if self.damage_enemy(index, &projectile) {
                        defeated_enemy_ids.push(self.state.entities.enemies[index].id.clone());
                    }
                    projectile.age_ticks = projectile.lifetime_ticks;
                }
                Some(ProjectileHit::ArenaObject(index)) => {
                    if self.damage_arena_object(index, &projectile) {
                        let arena_object = &self.state.entities.arena_objects[index];
                        destroyed_arena_object_ids.push(arena_object.id.clone());
                        self.physics.remove_arena_object(&arena_object.id);
                    }
                    projectile.age_ticks = projectile.lifetime_ticks;
                }
                None => {}
            }

            if projectile.age_ticks < projectile.lifetime_ticks {
                next_projectiles.push(projectile);
            }
        }

        self.state.entities.projectiles = next_projectiles;

        for enemy_id in defeated_enemy_ids {
            self.emit_gameplay_event("enemy-defeated", Some(enemy_id), None);
        }

        for arena_object_id in destroyed_arena_object_ids {
            self.emit_gameplay_event("breakable-destroyed", Some(arena_object_id), None);
        }
    }

    fn projectile_hit(&self, start: Vector, end: Vector) -> Option<ProjectileHit> {
        let mut nearest_hit: Option<(f32, ProjectileHit)> = None;

        for arena_object in &self.state.entities.arena_objects {
            if arena_object_blocks_projectiles(arena_object) {
                if let Some(fraction) = segment_arena_object_hit_fraction(start, end, arena_object)
                {
                    nearest_projectile_hit(&mut nearest_hit, fraction, ProjectileHit::Wall);
                }
            }
        }

        for (index, arena_object) in self.state.entities.arena_objects.iter().enumerate() {
            if arena_object_takes_projectile_damage(arena_object) {
                if let Some(fraction) = segment_arena_object_hit_fraction(start, end, arena_object)
                {
                    nearest_projectile_hit(
                        &mut nearest_hit,
                        fraction,
                        ProjectileHit::ArenaObject(index),
                    );
                }
            }
        }

        for (index, enemy) in self.state.entities.enemies.iter().enumerate() {
            if enemy.status == "active" && enemy.health > 0 {
                if let Some(fraction) =
                    segment_circle_hit_fraction(start, end, enemy.position, enemy.contact_radius)
                {
                    nearest_projectile_hit(&mut nearest_hit, fraction, ProjectileHit::Enemy(index));
                }
            }
        }

        nearest_hit.map(|(_, hit)| hit)
    }

    fn damage_enemy(&mut self, index: usize, projectile: &ProjectileState) -> bool {
        let enemy = &mut self.state.entities.enemies[index];
        enemy.health = enemy.health.saturating_sub(projectile.damage as i32);
        enemy.knockback_velocity = normalize(projectile.velocity);
        enemy.knockback_velocity.x *= projectile.knockback_impulse;
        enemy.knockback_velocity.y *= projectile.knockback_impulse;

        if enemy.health > 0 {
            return false;
        }

        enemy.status = "defeated";
        enemy.health = 0;
        enemy.velocity = Vector::default();
        enemy.target_player_id = None;
        self.state.match_state.enemy_defeat_count += 1;
        self.state.match_state.score += enemy.score_value;

        if enemy.wave_number == Some(self.state.match_state.wave) {
            self.state.match_state.wave_state.defeated += 1;
        }

        self.physics.remove_enemy(&enemy.id);

        true
    }

    fn damage_arena_object(&mut self, index: usize, projectile: &ProjectileState) -> bool {
        let arena_object = &mut self.state.entities.arena_objects[index];
        arena_object.health = arena_object.health.saturating_sub(projectile.damage as i32);
        arena_object.knockback_velocity = normalize(projectile.velocity);
        arena_object.knockback_velocity.x *= projectile.knockback_impulse;
        arena_object.knockback_velocity.y *= projectile.knockback_impulse;

        if arena_object.health > 0 {
            return false;
        }

        arena_object.status = "destroyed";
        arena_object.health = 0;
        arena_object.solid = false;
        arena_object.velocity = Vector::default();

        true
    }

    fn prepare_physics(&mut self) {
        let alive_players: Vec<(String, Vector)> = self
            .state
            .entities
            .players
            .iter()
            .filter(|player| player.status == "alive")
            .map(|player| (player.id.clone(), player.position))
            .collect();

        for player in &self.state.entities.players {
            let velocity = Vector {
                x: player.movement_intent.x * player.movement_speed,
                y: player.movement_intent.y * player.movement_speed,
            };

            self.physics.set_player_velocity(&player.id, velocity);
        }

        for enemy in &mut self.state.entities.enemies {
            if enemy.status == "spawning"
                && enemy
                    .spawn_activation_tick
                    .is_some_and(|tick| tick <= self.state.clock.tick)
            {
                enemy.status = "active";
                enemy.attack_cooldown_ticks_remaining = ENEMY_CONTACT_GRACE_TICKS;
                self.physics.register_enemy(enemy);
            }

            if enemy.status != "active" {
                enemy.velocity = Vector::default();
                continue;
            }

            if enemy.attack_cooldown_ticks_remaining > 0 {
                enemy.attack_cooldown_ticks_remaining -= 1;
            }

            let Some((target_player_id, target_position)) =
                nearest_alive_player(enemy.position, &alive_players)
            else {
                enemy.velocity = Vector::default();
                enemy.target_player_id = None;
                self.physics.set_enemy_velocity(&enemy.id, enemy.velocity);
                continue;
            };

            enemy.target_player_id = Some(target_player_id);
            let direction = normalize(Vector {
                x: target_position.x - enemy.position.x,
                y: target_position.y - enemy.position.y,
            });
            enemy.velocity = Vector {
                x: direction.x * enemy.movement_speed,
                y: direction.y * enemy.movement_speed,
            };
            self.physics.register_enemy(enemy);
            self.physics.set_enemy_velocity(&enemy.id, enemy.velocity);
        }
    }

    fn sync_physics_state(&mut self) {
        for player in &mut self.state.entities.players {
            if let Some(body_state) = self.physics.player_body_state(&player.id) {
                player.position = body_state.position;
                player.velocity = body_state.velocity;
            }
        }

        for enemy in &mut self.state.entities.enemies {
            if enemy.status != "active" {
                continue;
            }

            if let Some(body_state) = self.physics.enemy_body_state(&enemy.id) {
                enemy.position = body_state.position;
                enemy.velocity = body_state.velocity;
            }
        }
    }

    fn clear_wave_if_complete(&mut self) {
        if self.state.match_state.wave_state.phase != "spawning"
            || self.state.match_state.wave_state.budget == 0
            || self.state.match_state.wave_state.spawned < self.state.match_state.wave_state.budget
            || self.current_wave_pressure_count() > 0
        {
            return;
        }

        let wave = self.state.match_state.wave;
        self.state.match_state.score += wave * 100;
        self.state.match_state.wave_state.phase = "intermission";
        self.state.match_state.wave_state.next_spawn_tick = None;
        self.state
            .match_state
            .wave_state
            .intermission_ticks_remaining = wave_intermission_ticks(wave);
        self.emit_gameplay_event("wave-cleared", Some(format!("wave-{wave}")), None);
    }

    fn current_wave_pressure_count(&self) -> u32 {
        self.state
            .entities
            .enemies
            .iter()
            .filter(|enemy| {
                enemy.wave_number == Some(self.state.match_state.wave) && enemy.status != "defeated"
            })
            .count() as u32
    }

    fn start_wave(&mut self, wave: u32) {
        self.state.match_state.wave = wave;
        self.state.match_state.wave_state.wave = wave;
        self.state.match_state.wave_state.phase = "spawning";
        self.state.match_state.wave_state.budget = wave_budget(wave);
        self.state.match_state.wave_state.spawned = 0;
        self.state.match_state.wave_state.defeated = 0;
        self.state.match_state.wave_state.active_enemy_cap = wave_active_enemy_cap(wave);
        self.state.match_state.wave_state.spawn_every_ticks = wave_spawn_every_ticks(wave);
        self.state.match_state.wave_state.next_spawn_tick =
            if self.state.match_state.wave_state.entrances.is_empty() {
                None
            } else {
                Some(self.state.clock.tick + 1)
            };
        self.state
            .match_state
            .wave_state
            .intermission_ticks_remaining = 0;
        self.emit_gameplay_event("wave-started", Some(format!("wave-{wave}")), None);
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
            enemies: self.state.entities.enemies.clone(),
            arena_objects: self.state.entities.arena_objects.clone(),
            projectiles: self.state.entities.projectiles.clone(),
            pickups: self.state.entities.pickups.clone(),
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
                    + self.state.entities.projectiles.len())
                    as u32,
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
    enemy_bodies: HashMap<String, RigidBodyHandle>,
    arena_object_bodies: HashMap<String, RigidBodyHandle>,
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
            enemy_bodies: HashMap::new(),
            arena_object_bodies: HashMap::new(),
        };

        for player in &state.entities.players {
            world.register_player(player);
        }

        for arena_object in &state.entities.arena_objects {
            if arena_object.solid {
                world.register_arena_object(arena_object);
            }
        }

        for enemy in &state.entities.enemies {
            if enemy.status == "active" {
                world.register_enemy(enemy);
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
        if self.arena_object_bodies.contains_key(&arena_object.id) {
            return;
        }

        let body = RigidBodyBuilder::fixed()
            .translation(vector![arena_object.position.x, arena_object.position.y].into())
            .build();
        let handle = self.bodies.insert(body);
        let collider =
            ColliderBuilder::cuboid(arena_object.size.x / 2.0, arena_object.size.y / 2.0).build();

        self.colliders
            .insert_with_parent(collider, handle, &mut self.bodies);
        self.arena_object_bodies
            .insert(arena_object.id.clone(), handle);
    }

    fn remove_arena_object(&mut self, arena_object_id: &str) {
        if let Some(handle) = self.arena_object_bodies.remove(arena_object_id) {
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

    fn register_enemy(&mut self, enemy: &EnemyState) {
        if self.enemy_bodies.contains_key(&enemy.id) {
            return;
        }

        let body = RigidBodyBuilder::dynamic()
            .translation(vector![enemy.position.x, enemy.position.y].into())
            .lock_rotations()
            .gravity_scale(0.0)
            .linear_damping(0.0)
            .ccd_enabled(true)
            .build();
        let handle = self.bodies.insert(body);
        let collider =
            ColliderBuilder::ball(enemy.contact_radius * ENEMY_PHYSICS_RADIUS_SCALE).build();

        self.colliders
            .insert_with_parent(collider, handle, &mut self.bodies);
        self.enemy_bodies.insert(enemy.id.clone(), handle);
    }

    fn remove_enemy(&mut self, enemy_id: &str) {
        if let Some(handle) = self.enemy_bodies.remove(enemy_id) {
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

    fn set_player_velocity(&mut self, player_id: &str, velocity: Vector) {
        if let Some(handle) = self.player_bodies.get(player_id) {
            if let Some(body) = self.bodies.get_mut(*handle) {
                body.set_linvel(vector![velocity.x, velocity.y].into(), true);
            }
        }
    }

    fn set_enemy_velocity(&mut self, enemy_id: &str, velocity: Vector) {
        if let Some(handle) = self.enemy_bodies.get(enemy_id) {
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

    fn enemy_body_state(&self, enemy_id: &str) -> Option<BodyState> {
        let handle = self.enemy_bodies.get(enemy_id)?;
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
    enemies: Vec<EnemyRegistration>,
    #[serde(default)]
    arena_objects: Vec<ArenaObjectRegistration>,
    #[serde(default)]
    projectiles: Vec<ProjectileRegistration>,
    #[serde(default)]
    pickups: Vec<PickupRegistration>,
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
    #[serde(default)]
    body_mode: Option<String>,
    #[serde(default)]
    damage: Option<u32>,
    #[serde(default)]
    health: Option<i32>,
    #[serde(default)]
    max_health: Option<i32>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct EnemyRegistration {
    id: String,
    kind: String,
    #[serde(default)]
    status: Option<String>,
    position: Vector,
    #[serde(default)]
    spawn_started_tick: Option<Option<u32>>,
    #[serde(default)]
    spawn_activation_tick: Option<Option<u32>>,
    #[serde(default)]
    health: Option<i32>,
    #[serde(default)]
    max_health: Option<i32>,
    #[serde(default)]
    movement_speed: Option<f32>,
    #[serde(default)]
    contact_damage: Option<u32>,
    #[serde(default)]
    contact_radius: Option<f32>,
    #[serde(default)]
    attack_cooldown_ticks: Option<u32>,
    #[serde(default)]
    attack_cooldown_ticks_remaining: Option<u32>,
    #[serde(default)]
    contact_knockback_impulse: Option<f32>,
    #[serde(default)]
    score_value: Option<u32>,
    #[serde(default)]
    wave_number: Option<Option<u32>>,
    #[serde(default)]
    target_player_id: Option<Option<String>>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ProjectileRegistration {
    id: String,
    kind: String,
    owner_player_id: String,
    position: Vector,
    velocity: Vector,
    damage: u32,
    knockback_impulse: f32,
    blast_radius: Option<f32>,
    lifetime_ticks: u32,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PickupRegistration {
    id: String,
    kind: String,
    position: Vector,
    amount: u32,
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
    enemies: HashMap<String, EnemyState>,
    arena_objects: HashMap<String, ArenaObjectState>,
    projectiles: HashMap<String, ProjectileState>,
    pickups: HashMap<String, PickupState>,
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
    enemies: Vec<EnemyState>,
    arena_objects: Vec<ArenaObjectState>,
    projectiles: Vec<ProjectileState>,
    pickups: Vec<PickupState>,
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
struct EnemyState {
    id: String,
    kind: String,
    status: &'static str,
    wave_number: Option<u32>,
    spawn_started_tick: Option<u32>,
    spawn_activation_tick: Option<u32>,
    position: Vector,
    velocity: Vector,
    knockback_velocity: Vector,
    health: i32,
    max_health: i32,
    movement_speed: f32,
    contact_damage: u32,
    contact_radius: f32,
    attack_cooldown_ticks: u32,
    attack_cooldown_ticks_remaining: u32,
    contact_knockback_impulse: f32,
    score_value: u32,
    target_player_id: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct ProjectileState {
    id: String,
    kind: String,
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
struct PickupState {
    id: String,
    kind: String,
    position: Vector,
    amount: u32,
    available: bool,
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
    enemies: Vec<EnemyState>,
    arena_objects: Vec<ArenaObjectState>,
    projectiles: Vec<ProjectileState>,
    pickups: Vec<PickupState>,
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
                entrances: config
                    .arena_objects
                    .iter()
                    .filter(|arena_object| arena_object.kind == "entrance")
                    .map(|arena_object| arena_object.position)
                    .collect(),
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
            enemies: config.enemies.iter().map(create_enemy).collect(),
            arena_objects: config
                .arena_objects
                .iter()
                .map(create_arena_object)
                .collect(),
            projectiles: config
                .projectiles
                .iter()
                .map(create_projectile_state)
                .collect(),
            pickups: config.pickups.iter().map(create_pickup).collect(),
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
    let max_health = registration.max_health.unwrap_or(100);

    ArenaObjectState {
        id: registration.id.clone(),
        kind: registration.kind.clone(),
        status: "intact",
        position: registration.position,
        size: registration.size,
        velocity: Vector::default(),
        knockback_velocity: Vector::default(),
        solid: registration.solid,
        body_mode: read_body_mode(registration.body_mode.as_deref()),
        gameplay_relevant: true,
        damage: registration.damage.unwrap_or(15),
        health: registration.health.unwrap_or(max_health),
        max_health,
    }
}

fn create_enemy(registration: &EnemyRegistration) -> EnemyState {
    let defaults = enemy_defaults(&registration.kind);
    let max_health = registration.max_health.unwrap_or(defaults.max_health);

    EnemyState {
        id: registration.id.clone(),
        kind: read_enemy_kind(&registration.kind).to_string(),
        status: read_enemy_status(registration.status.as_deref()),
        wave_number: registration.wave_number.unwrap_or(None),
        spawn_started_tick: registration.spawn_started_tick.unwrap_or(None),
        spawn_activation_tick: registration.spawn_activation_tick.unwrap_or(None),
        position: registration.position,
        velocity: Vector::default(),
        knockback_velocity: Vector::default(),
        health: registration.health.unwrap_or(max_health),
        max_health,
        movement_speed: registration
            .movement_speed
            .unwrap_or(defaults.movement_speed),
        contact_damage: registration
            .contact_damage
            .unwrap_or(defaults.contact_damage),
        contact_radius: registration
            .contact_radius
            .unwrap_or(defaults.contact_radius),
        attack_cooldown_ticks: registration
            .attack_cooldown_ticks
            .unwrap_or(defaults.attack_cooldown_ticks),
        attack_cooldown_ticks_remaining: registration.attack_cooldown_ticks_remaining.unwrap_or(0),
        contact_knockback_impulse: registration
            .contact_knockback_impulse
            .unwrap_or(defaults.contact_knockback_impulse),
        score_value: registration.score_value.unwrap_or(defaults.score_value),
        target_player_id: registration.target_player_id.clone().unwrap_or(None),
    }
}

fn create_projectile_state(registration: &ProjectileRegistration) -> ProjectileState {
    ProjectileState {
        id: registration.id.clone(),
        kind: read_projectile_kind(&registration.kind).to_string(),
        owner_player_id: registration.owner_player_id.clone(),
        position: registration.position,
        velocity: registration.velocity,
        damage: registration.damage,
        knockback_impulse: registration.knockback_impulse,
        blast_radius: registration.blast_radius,
        age_ticks: 0,
        lifetime_ticks: registration.lifetime_ticks,
    }
}

fn create_pickup(registration: &PickupRegistration) -> PickupState {
    PickupState {
        id: registration.id.clone(),
        kind: read_pickup_kind(&registration.kind).to_string(),
        position: registration.position,
        amount: registration.amount,
        available: true,
    }
}

struct EnemyDefaults {
    max_health: i32,
    movement_speed: f32,
    contact_damage: u32,
    contact_radius: f32,
    attack_cooldown_ticks: u32,
    contact_knockback_impulse: f32,
    score_value: u32,
}

fn enemy_defaults(kind: &str) -> EnemyDefaults {
    match kind {
        "brute" => EnemyDefaults {
            max_health: BRUTE_HEALTH,
            movement_speed: BRUTE_MOVEMENT_SPEED,
            contact_damage: BRUTE_CONTACT_DAMAGE,
            contact_radius: BRUTE_CONTACT_RADIUS,
            attack_cooldown_ticks: BRUTE_ATTACK_COOLDOWN_TICKS,
            contact_knockback_impulse: BRUTE_CONTACT_KNOCKBACK_IMPULSE,
            score_value: BRUTE_SCORE_VALUE,
        },
        "runner" => EnemyDefaults {
            max_health: RUNNER_HEALTH,
            movement_speed: RUNNER_MOVEMENT_SPEED,
            contact_damage: RUNNER_CONTACT_DAMAGE,
            contact_radius: RUNNER_CONTACT_RADIUS,
            attack_cooldown_ticks: RUNNER_ATTACK_COOLDOWN_TICKS,
            contact_knockback_impulse: RUNNER_CONTACT_KNOCKBACK_IMPULSE,
            score_value: RUNNER_SCORE_VALUE,
        },
        _ => EnemyDefaults {
            max_health: ZOMBIE_HEALTH,
            movement_speed: ZOMBIE_MOVEMENT_SPEED,
            contact_damage: ZOMBIE_CONTACT_DAMAGE,
            contact_radius: ZOMBIE_CONTACT_RADIUS,
            attack_cooldown_ticks: ZOMBIE_ATTACK_COOLDOWN_TICKS,
            contact_knockback_impulse: ZOMBIE_CONTACT_KNOCKBACK_IMPULSE,
            score_value: ZOMBIE_SCORE_VALUE,
        },
    }
}

fn read_enemy_kind(kind: &str) -> &'static str {
    match kind {
        "brute" => "brute",
        "runner" => "runner",
        _ => "zombie",
    }
}

fn read_enemy_status(status: Option<&str>) -> &'static str {
    match status {
        Some("spawning") => "spawning",
        Some("defeated") => "defeated",
        _ => "active",
    }
}

fn read_body_mode(body_mode: Option<&str>) -> &'static str {
    match body_mode {
        Some("dynamic") => "dynamic",
        _ => "fixed",
    }
}

fn read_projectile_kind(kind: &str) -> &'static str {
    match kind {
        "shotgun-pellet" => "shotgun-pellet",
        "grenade" => "grenade",
        _ => "pistol-round",
    }
}

fn read_pickup_kind(kind: &str) -> &'static str {
    match kind {
        "ammo" => "ammo",
        "shotgun" => "shotgun",
        "grenades" => "grenades",
        _ => "health",
    }
}

#[derive(Clone, Debug)]
enum ProjectileHit {
    Wall,
    Enemy(usize),
    ArenaObject(usize),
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
        kind: kind.to_string(),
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

fn arena_object_takes_projectile_damage(arena_object: &ArenaObjectState) -> bool {
    arena_object.status == "intact"
        && arena_object.health > 0
        && matches!(arena_object.kind.as_str(), "crate" | "barrel" | "debris")
}

fn nearest_projectile_hit(
    nearest_hit: &mut Option<(f32, ProjectileHit)>,
    fraction: f32,
    hit: ProjectileHit,
) {
    if nearest_hit
        .as_ref()
        .is_none_or(|(nearest_fraction, _)| fraction < *nearest_fraction)
    {
        *nearest_hit = Some((fraction, hit));
    }
}

fn segment_arena_object_hit_fraction(
    start: Vector,
    end: Vector,
    arena_object: &ArenaObjectState,
) -> Option<f32> {
    segment_bounds_hit_fraction(start, end, arena_object.position, arena_object.size)
}

fn segment_bounds_hit_fraction(
    start: Vector,
    end: Vector,
    position: Vector,
    size: Vector,
) -> Option<f32> {
    let min = Vector {
        x: position.x - size.x / 2.0,
        y: position.y - size.y / 2.0,
    };
    let max = Vector {
        x: position.x + size.x / 2.0,
        y: position.y + size.y / 2.0,
    };
    let delta = Vector {
        x: end.x - start.x,
        y: end.y - start.y,
    };
    let Some((x_min, x_max)) = clipped_segment_axis(start.x, delta.x, min.x, max.x) else {
        return None;
    };
    let Some((y_min, y_max)) = clipped_segment_axis(start.y, delta.y, min.y, max.y) else {
        return None;
    };

    let entry = x_min.max(y_min).max(0.0);
    let exit = x_max.min(y_max).min(1.0);

    if entry <= exit {
        Some(entry)
    } else {
        None
    }
}

fn segment_circle_hit_fraction(
    start: Vector,
    end: Vector,
    center: Vector,
    radius: f32,
) -> Option<f32> {
    let delta = Vector {
        x: end.x - start.x,
        y: end.y - start.y,
    };
    let offset = Vector {
        x: start.x - center.x,
        y: start.y - center.y,
    };
    let a = delta.x * delta.x + delta.y * delta.y;

    if a <= f32::EPSILON {
        return (offset.x * offset.x + offset.y * offset.y <= radius * radius).then_some(0.0);
    }

    let b = 2.0 * (offset.x * delta.x + offset.y * delta.y);
    let c = offset.x * offset.x + offset.y * offset.y - radius * radius;
    let discriminant = b * b - 4.0 * a * c;

    if discriminant < 0.0 {
        return None;
    }

    let root = discriminant.sqrt();
    let first = (-b - root) / (2.0 * a);
    let second = (-b + root) / (2.0 * a);

    [first, second]
        .into_iter()
        .filter(|fraction| (0.0..=1.0).contains(fraction))
        .min_by(|a, b| a.total_cmp(b))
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

fn nearest_alive_player(
    position: Vector,
    alive_players: &[(String, Vector)],
) -> Option<(String, Vector)> {
    alive_players
        .iter()
        .min_by(|(_, left), (_, right)| {
            squared_distance(position, *left).total_cmp(&squared_distance(position, *right))
        })
        .map(|(player_id, player_position)| (player_id.clone(), *player_position))
}

fn squared_distance(left: Vector, right: Vector) -> f32 {
    let x = right.x - left.x;
    let y = right.y - left.y;

    x * x + y * y
}

fn wave_budget(wave: u32) -> u32 {
    WAVE_INITIAL_BUDGET + wave.saturating_sub(1) * WAVE_BUDGET_INCREASE
}

fn wave_active_enemy_cap(wave: u32) -> u32 {
    let increases = wave.saturating_sub(1) / WAVE_ACTIVE_ENEMY_CAP_INCREASE_EVERY;

    (WAVE_INITIAL_ACTIVE_ENEMY_CAP + increases * WAVE_ACTIVE_ENEMY_CAP_INCREASE)
        .min(WAVE_MAX_ACTIVE_ENEMY_CAP)
}

fn wave_spawn_every_ticks(wave: u32) -> u32 {
    WAVE_INITIAL_SPAWN_EVERY_TICKS
        .saturating_sub(wave.saturating_sub(1) * WAVE_SPAWN_EVERY_REDUCTION)
        .max(WAVE_MIN_SPAWN_EVERY_TICKS)
}

fn wave_intermission_ticks(wave: u32) -> u32 {
    WAVE_INITIAL_INTERMISSION_TICKS
        .saturating_sub(wave.saturating_sub(1) * WAVE_INTERMISSION_REDUCTION)
        .max(WAVE_MIN_INTERMISSION_TICKS)
}

fn wave_enemy_kind(wave: u32, spawn_number: u32) -> &'static str {
    if wave >= 3 && spawn_number % 5 == 0 {
        "brute"
    } else if wave >= 4 && spawn_number % 4 == 0 {
        "runner"
    } else {
        "zombie"
    }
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
            enemies: Vec::new(),
            arena_objects: Vec::new(),
            projectiles: Vec::new(),
            pickups: Vec::new(),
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
            enemies: Vec::new(),
            arena_objects: vec![ArenaObjectRegistration {
                id: "wall-east".to_string(),
                kind: "wall".to_string(),
                position: Vector { x: 1.0, y: 0.0 },
                size: Vector { x: 0.5, y: 4.0 },
                solid: true,
                body_mode: None,
                damage: None,
                health: None,
                max_health: None,
            }],
            projectiles: Vec::new(),
            pickups: Vec::new(),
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
            enemies: Vec::new(),
            arena_objects: Vec::new(),
            projectiles: Vec::new(),
            pickups: Vec::new(),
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
            enemies: Vec::new(),
            arena_objects: vec![ArenaObjectRegistration {
                id: "wall-east".to_string(),
                kind: "wall".to_string(),
                position: Vector { x: 2.25, y: 0.0 },
                size: Vector { x: 0.2, y: 3.0 },
                solid: true,
                body_mode: None,
                damage: None,
                health: None,
                max_health: None,
            }],
            projectiles: Vec::new(),
            pickups: Vec::new(),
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
    fn wave_spawns_enemies_from_arena_entrances() {
        let mut authority = Authority::new(GameCoreConfig {
            match_id: "rust-core-wave-spawn-test".to_string(),
            players: vec![PlayerRegistration {
                id: "player1".to_string(),
                seat: "player1".to_string(),
                position: Vector { x: 0.0, y: 0.0 },
                aim_direction: None,
                current_weapon: None,
                health: None,
                max_health: None,
                movement_speed: None,
            }],
            enemies: Vec::new(),
            arena_objects: vec![ArenaObjectRegistration {
                id: "entrance-east".to_string(),
                kind: "entrance".to_string(),
                position: Vector { x: 6.0, y: 0.0 },
                size: Vector { x: 0.8, y: 2.0 },
                solid: false,
                body_mode: None,
                damage: None,
                health: None,
                max_health: None,
            }],
            projectiles: Vec::new(),
            pickups: Vec::new(),
        });

        authority.start();
        authority.step_ticks(1);

        let spawning_snapshot = authority.snapshot();
        let spawning_enemy = spawning_snapshot.enemies.first().expect("enemy spawned");

        assert_eq!(spawning_snapshot.match_state.wave_state.spawned, 1);
        assert_eq!(spawning_enemy.kind, "zombie");
        assert_eq!(spawning_enemy.status, "spawning");
        assert_eq!(spawning_enemy.position.x, 6.0);
        assert_eq!(
            spawning_enemy.spawn_activation_tick,
            Some(1 + ENEMY_SPAWN_WARNING_TICKS)
        );

        authority.step_ticks(ENEMY_SPAWN_WARNING_TICKS);

        let active_snapshot = authority.snapshot();
        let active_enemy = active_snapshot.enemies.first().expect("enemy remains");

        assert_eq!(active_enemy.status, "active");
        assert_eq!(active_snapshot.health.metrics.active_enemy_count, 1);
        assert_eq!(active_enemy.target_player_id.as_deref(), Some("player1"));
    }

    #[test]
    fn firearm_projectiles_damage_breakable_arena_objects() {
        let mut authority = Authority::new(GameCoreConfig {
            match_id: "rust-core-breakable-damage-test".to_string(),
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
            enemies: Vec::new(),
            arena_objects: vec![ArenaObjectRegistration {
                id: "crate-east".to_string(),
                kind: "crate".to_string(),
                position: Vector {
                    x: 2.6,
                    y: PLAYER_WEAPON_SIDE_OFFSET,
                },
                size: Vector { x: 1.0, y: 1.0 },
                solid: true,
                body_mode: None,
                damage: None,
                health: Some(20),
                max_health: Some(20),
            }],
            projectiles: Vec::new(),
            pickups: Vec::new(),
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
        authority.step_ticks(3);

        let step = authority.last_step.clone();
        let snapshot = authority.snapshot();
        let crate_object = snapshot
            .arena_objects
            .iter()
            .find(|arena_object| arena_object.id == "crate-east")
            .expect("crate remains in snapshot");

        assert_eq!(crate_object.status, "destroyed");
        assert_eq!(crate_object.health, 0);
        assert!(!crate_object.solid);
        assert_eq!(snapshot.projectiles.len(), 0);
        assert!(step.events.iter().any(|event| {
            event.kind == "breakable-destroyed" && event.entity_id.as_deref() == Some("crate-east")
        }));
    }

    #[test]
    fn projectile_wall_hits_use_only_the_traveled_segment() {
        assert!(segment_bounds_hit_fraction(
            Vector { x: 0.0, y: 0.0 },
            Vector { x: 1.0, y: 1.0 },
            Vector { x: 10.0, y: 10.0 },
            Vector { x: 1.0, y: 1.0 },
        )
        .is_none());
        assert!(segment_bounds_hit_fraction(
            Vector { x: 0.0, y: 0.0 },
            Vector { x: 10.0, y: 10.0 },
            Vector { x: 10.0, y: 10.0 },
            Vector { x: 1.0, y: 1.0 },
        )
        .is_some());
    }
}
