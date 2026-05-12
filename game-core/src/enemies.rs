use crate::constants::*;
use crate::geometry::{normalize, Vector};
use crate::simulation::GameSimulation;
use crate::state::{EnemyRegistration, EnemyState, PlayerState};

impl GameSimulation {
    pub(crate) fn prepare_enemy_physics(&mut self) {
        let alive_players: Vec<(String, Vector)> = self
            .state
            .entities
            .players
            .iter()
            .filter(|player| player.status == "alive")
            .map(|player| (player.id.clone(), player.position))
            .collect();
        let active_enemy_positions: Vec<(String, Vector)> = self
            .state
            .entities
            .enemies
            .iter()
            .filter(|enemy| enemy.status == "active")
            .map(|enemy| (enemy.id.clone(), enemy.position))
            .collect();
        let solid_objects: Vec<(Vector, Vector)> = self
            .state
            .entities
            .arena_objects
            .iter()
            .filter(|arena_object| arena_object.solid && arena_object.status == "intact")
            .map(|arena_object| (arena_object.position, arena_object.size))
            .collect();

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
            let direct_pursuit = normalize(Vector {
                x: target_position.x - enemy.position.x,
                y: target_position.y - enemy.position.y,
            });
            let separation = enemy_separation(&enemy.id, enemy.position, &active_enemy_positions);
            let obstacle_bias = enemy_obstacle_bias(enemy.position, direct_pursuit, &solid_objects);
            let direction = normalize(Vector {
                x: direct_pursuit.x + separation.x + obstacle_bias.x,
                y: direct_pursuit.y + separation.y + obstacle_bias.y,
            });
            enemy.velocity = Vector {
                x: direction.x * enemy.movement_speed,
                y: direction.y * enemy.movement_speed,
            };
            self.physics.register_enemy(enemy);
            self.physics.set_enemy_velocity(&enemy.id, enemy.velocity);
        }
    }

    pub(crate) fn sync_enemy_physics_state(&mut self) {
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

    pub(crate) fn resolve_enemy_contact_attacks(&mut self) {
        let attacks: Vec<(usize, usize)> = self
            .state
            .entities
            .enemies
            .iter()
            .enumerate()
            .filter(|(_, enemy)| {
                enemy.status == "active"
                    && enemy.health > 0
                    && enemy.attack_cooldown_ticks_remaining == 0
            })
            .filter_map(|(enemy_index, enemy)| {
                nearest_contact_alive_player_index(
                    enemy.position,
                    enemy.contact_radius,
                    &self.state.entities.players,
                )
                .map(|player_index| (enemy_index, player_index))
            })
            .collect();
        let mut downed_player_ids = Vec::new();

        for (enemy_index, player_index) in attacks {
            let enemy = &mut self.state.entities.enemies[enemy_index];
            let player = &mut self.state.entities.players[player_index];

            if enemy.status != "active"
                || enemy.health <= 0
                || enemy.attack_cooldown_ticks_remaining > 0
                || player.status != "alive"
                || !within_contact_radius(enemy.position, player.position, enemy.contact_radius)
            {
                continue;
            }

            let knockback_direction = contact_knockback_direction(enemy.position, player.position);

            enemy.attack_cooldown_ticks_remaining = enemy.attack_cooldown_ticks;
            player.health = (player.health - enemy.contact_damage as i32).max(0);
            player.knockback_velocity = Vector {
                x: knockback_direction.x * enemy.contact_knockback_impulse,
                y: knockback_direction.y * enemy.contact_knockback_impulse,
            };

            if player.health == 0 {
                player.status = "down";
                player.velocity = Vector::default();
                player.movement_intent = Vector::default();
                player.firing = false;
                player.revive = None;
                downed_player_ids.push(player.id.clone());
            }
        }

        for player_id in downed_player_ids {
            self.physics.remove_player(&player_id);
            self.emit_gameplay_event("player-downed", None, Some(player_id));
        }
    }
}

fn enemy_separation(enemy_id: &str, position: Vector, enemies: &[(String, Vector)]) -> Vector {
    let mut separation = Vector::default();

    for (other_enemy_id, other_position) in enemies {
        if other_enemy_id == enemy_id {
            continue;
        }

        let offset = Vector {
            x: position.x - other_position.x,
            y: position.y - other_position.y,
        };
        let distance_squared = offset.x * offset.x + offset.y * offset.y;

        if distance_squared <= f32::EPSILON
            || distance_squared > ENEMY_SEPARATION_RADIUS * ENEMY_SEPARATION_RADIUS
        {
            continue;
        }

        let distance = distance_squared.sqrt();
        let weight = ((ENEMY_SEPARATION_RADIUS - distance) / ENEMY_SEPARATION_RADIUS)
            .min(ENEMY_SEPARATION_WEIGHT_CAP);
        separation.x += offset.x / distance * weight;
        separation.y += offset.y / distance * weight;
    }

    let normalized = normalize(separation);
    let magnitude = (separation.x * separation.x + separation.y * separation.y)
        .sqrt()
        .min(ENEMY_SEPARATION_WEIGHT_CAP);

    Vector {
        x: normalized.x * magnitude,
        y: normalized.y * magnitude,
    }
}

fn enemy_obstacle_bias(
    position: Vector,
    direction: Vector,
    objects: &[(Vector, Vector)],
) -> Vector {
    if direction.x == 0.0 && direction.y == 0.0 {
        return Vector::default();
    }

    let lookahead = Vector {
        x: position.x + direction.x * ENEMY_OBSTACLE_LOOKAHEAD,
        y: position.y + direction.y * ENEMY_OBSTACLE_LOOKAHEAD,
    };

    for (object_position, size) in objects {
        if !point_inside_padded_bounds(lookahead, *object_position, *size, ENEMY_OBSTACLE_PADDING) {
            continue;
        }

        let clearance = normalize(Vector {
            x: lookahead.x - object_position.x,
            y: lookahead.y - object_position.y,
        });
        let tangent = Vector {
            x: -direction.y,
            y: direction.x,
        };

        return Vector {
            x: tangent.x * 0.45 + clearance.x * 0.35,
            y: tangent.y * 0.45 + clearance.y * 0.35,
        };
    }

    Vector::default()
}

fn point_inside_padded_bounds(point: Vector, position: Vector, size: Vector, padding: f32) -> bool {
    point.x >= position.x - size.x / 2.0 - padding
        && point.x <= position.x + size.x / 2.0 + padding
        && point.y >= position.y - size.y / 2.0 - padding
        && point.y <= position.y + size.y / 2.0 + padding
}

pub(crate) fn create_enemy(registration: &EnemyRegistration) -> EnemyState {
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

fn nearest_contact_alive_player_index(
    position: Vector,
    contact_radius: f32,
    players: &[PlayerState],
) -> Option<usize> {
    let contact_radius_squared = contact_radius * contact_radius;

    players
        .iter()
        .enumerate()
        .filter(|(_, player)| {
            player.status == "alive"
                && squared_distance(position, player.position) <= contact_radius_squared
        })
        .min_by(|(_, left), (_, right)| {
            squared_distance(position, left.position)
                .total_cmp(&squared_distance(position, right.position))
        })
        .map(|(index, _)| index)
}

fn within_contact_radius(
    enemy_position: Vector,
    player_position: Vector,
    contact_radius: f32,
) -> bool {
    squared_distance(enemy_position, player_position) <= contact_radius * contact_radius
}

fn contact_knockback_direction(enemy_position: Vector, player_position: Vector) -> Vector {
    let direction = normalize(Vector {
        x: player_position.x - enemy_position.x,
        y: player_position.y - enemy_position.y,
    });

    if direction.x == 0.0 && direction.y == 0.0 {
        Vector { x: 1.0, y: 0.0 }
    } else {
        direction
    }
}
