use crate::constants::*;
use crate::enemies::create_enemy;
use crate::simulation::GameSimulation;
use crate::state::{EnemyRegistration, EnemyState};

impl GameSimulation {
    pub(crate) fn advance_wave_state(&mut self) {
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
    pub(crate) fn clear_wave_if_complete(&mut self) {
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

    pub(crate) fn start_wave(&mut self, wave: u32) {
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
