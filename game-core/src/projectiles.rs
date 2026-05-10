use crate::constants::FIXED_DELTA_MS;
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
        let mut spawned_pickups = Vec::new();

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
                        if arena_object.kind == "crate" {
                            spawned_pickups.push(crate_pickup(arena_object, self.state.clock.tick));
                        }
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
        self.state.entities.pickups.extend(spawned_pickups);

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
}

#[derive(Clone, Debug)]
enum ProjectileHit {
    Wall,
    Enemy(usize),
    ArenaObject(usize),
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
