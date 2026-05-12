use crate::constants::{
    CRATE_DEBRIS_PIECES, FIXED_DELTA_MS, GRENADE_BOUNCE_DAMPING,
    GRENADE_EXPLOSION_DAMAGE_SCALE_BRUTE, GRENADE_EXPLOSION_DAMAGE_SCALE_RUNNER,
    MAX_DYNAMIC_BODIES, MAX_GAMEPLAY_DEBRIS,
};
use crate::geometry::{
    normalize, segment_bounds_hit_fraction, segment_circle_hit_fraction, Vector,
};
use crate::simulation::GameSimulation;
use crate::state::{ArenaObjectState, PickupState, ProjectileState};

impl GameSimulation {
    pub(crate) fn advance_projectiles(&mut self) {
        let fixed_delta_seconds = (FIXED_DELTA_MS / 1000.0) as f32;
        let mut next_projectiles = Vec::new();
        let mut defeated_enemy_ids = Vec::new();
        let mut destroyed_arena_object_ids = Vec::new();
        let mut explosion_events = Vec::new();
        let mut spawned_pickups = Vec::new();
        let mut spawned_debris = Vec::new();

        for mut projectile in std::mem::take(&mut self.state.entities.projectiles) {
            let previous_position = projectile.position;

            projectile.age_ticks += 1;
            projectile.position.x += projectile.velocity.x * fixed_delta_seconds;
            projectile.position.y += projectile.velocity.y * fixed_delta_seconds;

            let hit = self.projectile_hit(previous_position, projectile.position);

            if projectile.kind == "grenade" {
                if projectile.age_ticks >= projectile.lifetime_ticks {
                    let explosion = self.apply_explosion(
                        Some(projectile.id.clone()),
                        projectile.position,
                        projectile.blast_radius.unwrap_or(0.0),
                        projectile.damage,
                        projectile.knockback_impulse,
                        spawned_debris.len() as u32,
                    );
                    defeated_enemy_ids.extend(explosion.defeated_enemy_ids);
                    destroyed_arena_object_ids.extend(explosion.destroyed_arena_object_ids);
                    spawned_pickups.extend(explosion.spawned_pickups);
                    spawned_debris.extend(explosion.spawned_debris);
                    explosion_events.push(explosion.event);
                    continue;
                }

                if hit.is_some() {
                    projectile.position = previous_position;
                    bounce_grenade(&mut projectile, hit.as_ref());
                }

                next_projectiles.push(projectile);
                continue;
            }

            match hit {
                Some(ProjectileHit::Wall) => {
                    projectile.age_ticks = projectile.lifetime_ticks;
                }
                Some(ProjectileHit::Enemy(index)) => {
                    if self.damage_enemy(
                        index,
                        projectile.damage,
                        projectile.knockback_impulse,
                        projectile.velocity,
                    ) {
                        defeated_enemy_ids.push(self.state.entities.enemies[index].id.clone());
                    }
                    projectile.age_ticks = projectile.lifetime_ticks;
                }
                Some(ProjectileHit::ArenaObject(index)) => {
                    if self.damage_arena_object(
                        index,
                        projectile.damage,
                        projectile.knockback_impulse,
                        projectile.velocity,
                    ) {
                        let arena_object_id = self.state.entities.arena_objects[index].id.clone();
                        let arena_object_kind =
                            self.state.entities.arena_objects[index].kind.clone();
                        let arena_object_position =
                            self.state.entities.arena_objects[index].position;

                        destroyed_arena_object_ids.push(arena_object_id.clone());
                        if arena_object_kind == "crate" {
                            let arena_object = &self.state.entities.arena_objects[index];
                            spawned_pickups.push(crate_pickup(arena_object, self.state.clock.tick));
                            spawned_debris.extend(self.crate_debris(
                                arena_object,
                                projectile.velocity,
                                spawned_debris.len() as u32,
                            ));
                        }
                        if arena_object_kind == "barrel" {
                            let explosion = self.apply_explosion(
                                Some(arena_object_id.clone()),
                                arena_object_position,
                                projectile.blast_radius.unwrap_or(2.6),
                                projectile.damage,
                                projectile.knockback_impulse,
                                spawned_debris.len() as u32,
                            );
                            defeated_enemy_ids.extend(explosion.defeated_enemy_ids);
                            destroyed_arena_object_ids.extend(explosion.destroyed_arena_object_ids);
                            spawned_pickups.extend(explosion.spawned_pickups);
                            spawned_debris.extend(explosion.spawned_debris);
                            explosion_events.push(explosion.event);
                        }
                        self.physics.remove_arena_object(&arena_object_id);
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
        self.state.entities.pickups.extend(spawned_pickups);
        for debris in spawned_debris {
            self.physics.register_arena_object(&debris);
            self.physics
                .set_arena_object_velocity(&debris.id, debris.velocity);
            self.state.entities.arena_objects.push(debris);
        }

        for enemy_id in defeated_enemy_ids {
            self.emit_gameplay_event("enemy-defeated", Some(enemy_id), None);
        }

        for arena_object_id in destroyed_arena_object_ids {
            self.emit_gameplay_event("breakable-destroyed", Some(arena_object_id), None);
        }

        for event in explosion_events {
            self.emit_explosion_event(
                event.entity_id,
                event.position,
                event.radius,
                event.damage,
                event.knockback_impulse,
                event.affected_entity_ids,
                event.spawned_entity_ids,
            );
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

    fn damage_enemy(
        &mut self,
        index: usize,
        damage: u32,
        knockback_impulse: f32,
        velocity: Vector,
    ) -> bool {
        let enemy = &mut self.state.entities.enemies[index];
        enemy.health = enemy.health.saturating_sub(damage as i32);
        enemy.knockback_velocity = normalize(velocity);
        enemy.knockback_velocity.x *= knockback_impulse;
        enemy.knockback_velocity.y *= knockback_impulse;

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

    fn damage_arena_object(
        &mut self,
        index: usize,
        damage: u32,
        knockback_impulse: f32,
        velocity: Vector,
    ) -> bool {
        let arena_object = &mut self.state.entities.arena_objects[index];
        arena_object.health = arena_object.health.saturating_sub(damage as i32);
        arena_object.knockback_velocity = normalize(velocity);
        arena_object.knockback_velocity.x *= knockback_impulse;
        arena_object.knockback_velocity.y *= knockback_impulse;

        if arena_object.health > 0 {
            return false;
        }

        arena_object.status = "destroyed";
        arena_object.health = 0;
        arena_object.solid = false;
        arena_object.velocity = Vector::default();

        true
    }

    fn apply_explosion(
        &mut self,
        entity_id: Option<String>,
        position: Vector,
        radius: f32,
        damage: u32,
        knockback_impulse: f32,
        pending_debris_count: u32,
    ) -> ExplosionApplication {
        let mut affected_entity_ids = Vec::new();
        let mut defeated_enemy_ids = Vec::new();
        let mut destroyed_arena_object_ids = Vec::new();
        let mut spawned_pickups = Vec::new();
        let mut spawned_debris = Vec::new();
        let enemy_indices: Vec<usize> = self
            .state
            .entities
            .enemies
            .iter()
            .enumerate()
            .filter(|(_, enemy)| {
                enemy.status == "active" && within_radius(position, enemy.position, radius)
            })
            .map(|(index, _)| index)
            .collect();

        for index in enemy_indices {
            let enemy = &self.state.entities.enemies[index];
            let scaled_damage = scaled_explosion_damage(enemy.kind.as_str(), damage);
            let velocity = Vector {
                x: enemy.position.x - position.x,
                y: enemy.position.y - position.y,
            };
            let enemy_id = enemy.id.clone();

            affected_entity_ids.push(enemy_id.clone());
            if self.damage_enemy(index, scaled_damage, knockback_impulse, velocity) {
                defeated_enemy_ids.push(enemy_id);
            }
        }

        let arena_object_indices: Vec<usize> = self
            .state
            .entities
            .arena_objects
            .iter()
            .enumerate()
            .filter(|(_, arena_object)| {
                arena_object_takes_projectile_damage(arena_object)
                    && within_radius(position, arena_object.position, radius)
            })
            .map(|(index, _)| index)
            .collect();

        for index in arena_object_indices {
            let arena_object = &self.state.entities.arena_objects[index];
            let velocity = Vector {
                x: arena_object.position.x - position.x,
                y: arena_object.position.y - position.y,
            };
            let arena_object_id = arena_object.id.clone();

            affected_entity_ids.push(arena_object_id.clone());
            if self.damage_arena_object(index, damage, knockback_impulse, velocity) {
                let arena_object = &self.state.entities.arena_objects[index];
                destroyed_arena_object_ids.push(arena_object_id);
                self.physics.remove_arena_object(&arena_object.id);
                if arena_object.kind == "crate" {
                    spawned_pickups.push(crate_pickup(arena_object, self.state.clock.tick));
                    spawned_debris.extend(self.crate_debris(
                        arena_object,
                        velocity,
                        pending_debris_count + spawned_debris.len() as u32,
                    ));
                }
            }
        }

        let spawned_entity_ids = spawned_debris
            .iter()
            .map(|arena_object| arena_object.id.clone())
            .collect();

        ExplosionApplication {
            event: PendingExplosionEvent {
                entity_id,
                position,
                radius,
                damage,
                knockback_impulse,
                affected_entity_ids,
                spawned_entity_ids,
            },
            defeated_enemy_ids,
            destroyed_arena_object_ids,
            spawned_pickups,
            spawned_debris,
        }
    }

    fn crate_debris(
        &self,
        arena_object: &ArenaObjectState,
        impulse: Vector,
        pending_debris_count: u32,
    ) -> Vec<ArenaObjectState> {
        let existing_debris = self
            .state
            .entities
            .arena_objects
            .iter()
            .filter(|arena_object| {
                arena_object.kind == "debris" && arena_object.status != "destroyed"
            })
            .count() as u32;
        let dynamic_bodies = self.dynamic_body_count();
        let available_debris =
            MAX_GAMEPLAY_DEBRIS.saturating_sub(existing_debris + pending_debris_count);
        let available_dynamic_bodies =
            MAX_DYNAMIC_BODIES.saturating_sub(dynamic_bodies + pending_debris_count);
        let debris_count = CRATE_DEBRIS_PIECES
            .min(available_debris)
            .min(available_dynamic_bodies);
        let base_direction = non_zero_direction(impulse);

        (0..debris_count)
            .map(|index| {
                let direction = rotate_by_quarter(base_direction, index);
                ArenaObjectState {
                    id: format!(
                        "{}-debris-{}-{}",
                        arena_object.id,
                        self.state.clock.tick,
                        index + 1
                    ),
                    kind: "debris".to_string(),
                    status: "intact",
                    position: Vector {
                        x: arena_object.position.x + direction.x * 0.28,
                        y: arena_object.position.y + direction.y * 0.28,
                    },
                    size: Vector { x: 0.42, y: 0.42 },
                    velocity: Vector {
                        x: direction.x * 3.4,
                        y: direction.y * 3.4,
                    },
                    knockback_velocity: Vector::default(),
                    solid: true,
                    body_mode: "dynamic",
                    gameplay_relevant: true,
                    damage: 0,
                    health: 20,
                    max_health: 20,
                }
            })
            .collect()
    }

    fn dynamic_body_count(&self) -> u32 {
        (self
            .state
            .entities
            .players
            .iter()
            .filter(|player| player.status == "alive")
            .count()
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
                    arena_object.body_mode == "dynamic" && arena_object.status != "destroyed"
                })
                .count()) as u32
    }
}

#[derive(Clone, Debug)]
enum ProjectileHit {
    Wall,
    Enemy(usize),
    ArenaObject(usize),
}

struct ExplosionApplication {
    event: PendingExplosionEvent,
    defeated_enemy_ids: Vec<String>,
    destroyed_arena_object_ids: Vec<String>,
    spawned_pickups: Vec<PickupState>,
    spawned_debris: Vec<ArenaObjectState>,
}

struct PendingExplosionEvent {
    entity_id: Option<String>,
    position: Vector,
    radius: f32,
    damage: u32,
    knockback_impulse: f32,
    affected_entity_ids: Vec<String>,
    spawned_entity_ids: Vec<String>,
}

fn bounce_grenade(projectile: &mut ProjectileState, hit: Option<&ProjectileHit>) {
    match hit {
        Some(ProjectileHit::Enemy(_)) => {
            projectile.velocity.x *= -GRENADE_BOUNCE_DAMPING;
            projectile.velocity.y *= -GRENADE_BOUNCE_DAMPING;
        }
        _ => {
            if projectile.velocity.x.abs() >= projectile.velocity.y.abs() {
                projectile.velocity.x *= -GRENADE_BOUNCE_DAMPING;
                projectile.velocity.y *= GRENADE_BOUNCE_DAMPING;
            } else {
                projectile.velocity.x *= GRENADE_BOUNCE_DAMPING;
                projectile.velocity.y *= -GRENADE_BOUNCE_DAMPING;
            }
        }
    }
}

fn scaled_explosion_damage(enemy_kind: &str, damage: u32) -> u32 {
    match enemy_kind {
        "brute" => (damage as f32 * GRENADE_EXPLOSION_DAMAGE_SCALE_BRUTE).round() as u32,
        "runner" => (damage as f32 * GRENADE_EXPLOSION_DAMAGE_SCALE_RUNNER).round() as u32,
        _ => damage,
    }
}

fn within_radius(a: Vector, b: Vector, radius: f32) -> bool {
    let x = a.x - b.x;
    let y = a.y - b.y;

    x * x + y * y <= radius * radius
}

fn non_zero_direction(vector: Vector) -> Vector {
    let normalized = normalize(vector);

    if normalized.x == 0.0 && normalized.y == 0.0 {
        Vector { x: 1.0, y: 0.0 }
    } else {
        normalized
    }
}

fn rotate_by_quarter(vector: Vector, index: u32) -> Vector {
    match index % 4 {
        1 => Vector {
            x: -vector.y,
            y: vector.x,
        },
        2 => Vector {
            x: -vector.x,
            y: -vector.y,
        },
        3 => Vector {
            x: vector.y,
            y: -vector.x,
        },
        _ => vector,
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

fn crate_pickup(arena_object: &ArenaObjectState, tick: u32) -> PickupState {
    let (kind, amount) = crate_pickup_payload(&arena_object.id, tick);

    PickupState {
        id: format!("{}-loot", arena_object.id),
        kind: kind.to_string(),
        position: arena_object.position,
        amount,
        available: true,
    }
}

fn crate_pickup_payload(arena_object_id: &str, tick: u32) -> (&'static str, u32) {
    let seed = arena_object_id.bytes().fold(tick, |seed, byte| {
        seed.wrapping_mul(31).wrapping_add(byte as u32)
    });

    match seed % 4 {
        0 => ("health", 25),
        1 => ("ammo", 12),
        2 => ("shotgun", 6),
        _ => ("grenades", 2),
    }
}
