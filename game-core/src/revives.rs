use crate::constants::{
    REVIVE_COMBAT_BLOCK_RADIUS, REVIVE_HEALTH, REVIVE_RADIUS, REVIVE_REQUIRED_TICKS,
};
use crate::geometry::Vector;
use crate::simulation::GameSimulation;
use crate::state::{Lifecycle, PlayerReviveState};

impl GameSimulation {
    pub(crate) fn advance_revives(&mut self) {
        let alive_players: Vec<(String, Vector)> = self
            .state
            .entities
            .players
            .iter()
            .filter(|player| player.status == "alive")
            .map(|player| (player.id.clone(), player.position))
            .collect();
        let active_enemies: Vec<(String, Vector)> = self
            .state
            .entities
            .enemies
            .iter()
            .filter(|enemy| enemy.status == "active")
            .map(|enemy| (enemy.id.clone(), enemy.position))
            .collect();
        let mut completed_players = Vec::new();

        for player in &mut self.state.entities.players {
            if player.status != "down" {
                player.revive = None;
                continue;
            }

            let blocked_by_enemy_id = active_enemies
                .iter()
                .find(|(_, position)| {
                    within_radius(player.position, *position, REVIVE_COMBAT_BLOCK_RADIUS)
                })
                .map(|(enemy_id, _)| enemy_id.clone());

            if let Some(enemy_id) = blocked_by_enemy_id {
                player.revive = Some(PlayerReviveState {
                    reviver_player_id: None,
                    progress_ticks: 0,
                    required_ticks: REVIVE_REQUIRED_TICKS,
                    radius: REVIVE_RADIUS,
                    combat_block_radius: REVIVE_COMBAT_BLOCK_RADIUS,
                    blocked_by_enemy_id: Some(enemy_id),
                });
                continue;
            }

            let reviver_player_id = alive_players
                .iter()
                .find(|(player_id, position)| {
                    player_id != &player.id
                        && within_radius(player.position, *position, REVIVE_RADIUS)
                })
                .map(|(player_id, _)| player_id.clone());

            let Some(reviver_player_id) = reviver_player_id else {
                player.revive = Some(PlayerReviveState {
                    reviver_player_id: None,
                    progress_ticks: 0,
                    required_ticks: REVIVE_REQUIRED_TICKS,
                    radius: REVIVE_RADIUS,
                    combat_block_radius: REVIVE_COMBAT_BLOCK_RADIUS,
                    blocked_by_enemy_id: None,
                });
                continue;
            };

            let progress_ticks = player
                .revive
                .as_ref()
                .filter(|revive| revive.reviver_player_id.as_ref() == Some(&reviver_player_id))
                .map_or(1, |revive| revive.progress_ticks.saturating_add(1));

            if progress_ticks >= REVIVE_REQUIRED_TICKS {
                completed_players.push((player.id.clone(), Some(reviver_player_id)));
                continue;
            }

            player.revive = Some(PlayerReviveState {
                reviver_player_id: Some(reviver_player_id),
                progress_ticks,
                required_ticks: REVIVE_REQUIRED_TICKS,
                radius: REVIVE_RADIUS,
                combat_block_radius: REVIVE_COMBAT_BLOCK_RADIUS,
                blocked_by_enemy_id: None,
            });
        }

        for (player_id, reviver_player_id) in completed_players {
            let Some(player) = self
                .state
                .entities
                .players
                .iter_mut()
                .find(|player| player.id == player_id)
            else {
                continue;
            };

            player.status = "alive";
            player.health = REVIVE_HEALTH.min(player.max_health);
            player.velocity = Vector::default();
            player.knockback_velocity = Vector::default();
            player.movement_intent = Vector::default();
            player.firing = false;
            player.revive = None;
            self.physics.register_player(player);
            self.emit_player_revived_event(player_id, reviver_player_id);
        }
    }

    pub(crate) fn fail_match_if_no_revive_can_complete(&mut self) {
        if self.state.match_state.lifecycle != Lifecycle::Running
            || self.state.entities.players.is_empty()
            || self
                .state
                .entities
                .players
                .iter()
                .any(|player| player.status == "alive")
        {
            return;
        }

        for enemy in &mut self.state.entities.enemies {
            if enemy.status == "active" {
                enemy.velocity = Vector::default();
                enemy.target_player_id = None;
            }
        }
        self.state.match_state.wave_state.phase = "failed";
        self.end();
    }
}

fn within_radius(a: Vector, b: Vector, radius: f32) -> bool {
    let x = a.x - b.x;
    let y = a.y - b.y;

    x * x + y * y <= radius * radius
}
