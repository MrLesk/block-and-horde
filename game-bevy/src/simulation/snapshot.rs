use bevy_ecs::world::World;

use super::{
    collision::arena_object_box,
    components::{ArenaObject, Enemy, Pickup, Player, Projectile, ReviveState, Spatial},
    contracts::{
        AppliedInputSequence, ArenaObjectKind, ArenaObjectSnapshot, EnemySnapshot, EnemyStatus,
        GameplaySnapshot, PickupSnapshot, PlayerSnapshot, PlayerStatus, ProjectileSnapshot,
        ReviveSnapshot, Vector2, WaveSnapshot,
    },
    definitions::{
        weapon_definitions, REVIVE_REQUIRED_TICKS, SIMULATION_HZ, WORLD_UNITS_PER_METER,
    },
    inventory,
    momentum::has_milestone,
    state::{sorted_entities_with, EntityRegistry, MatchState},
};

pub(crate) fn build_snapshot(world: &World) -> GameplaySnapshot {
    let state = world.resource::<MatchState>();
    let mut players = Vec::new();
    let mut enemies = Vec::new();
    let mut projectiles = Vec::new();
    let mut pickups = Vec::new();
    let mut arena_objects = Vec::new();

    for (stable_id, entity) in &world.resource::<EntityRegistry>().entities {
        let stable_id = *stable_id;
        let entity = *entity;
        let Some(spatial) = world.get::<Spatial>(entity) else {
            continue;
        };
        if let Some(player) = world.get::<Player>(entity) {
            let revive = (player.status == PlayerStatus::Downed).then(|| {
                let revive = world
                    .get::<ReviveState>(entity)
                    .cloned()
                    .unwrap_or_default();
                ReviveSnapshot {
                    reviver_player_id: revive.reviver_player_id,
                    progress_ticks: revive.progress_ticks,
                    required_ticks: REVIVE_REQUIRED_TICKS,
                }
            });
            players.push(PlayerSnapshot {
                id: stable_id,
                player_id: player.player_id.clone(),
                position: spatial.position.to_public(),
                aim: player.aim.to_public(),
                health: player.health,
                maximum_health: player.maximum_health,
                status: player.status,
                selected_weapon_id: player.selected_weapon_id,
                inventory: inventory::snapshots(&player.inventory),
                revive,
            });
        } else if let Some(enemy) = world.get::<Enemy>(entity) {
            enemies.push(EnemySnapshot {
                id: stable_id,
                kind: enemy.kind,
                position: spatial.position.to_public(),
                health: enemy.health,
                maximum_health: enemy.maximum_health,
                status: enemy.status,
                activation_tick: enemy.activation_tick,
                target_player_id: enemy.target_player_id.clone(),
            });
        } else if let Some(projectile) = world.get::<Projectile>(entity) {
            projectiles.push(ProjectileSnapshot {
                id: stable_id,
                projectile_kind: projectile.kind,
                owner_player_id: projectile.owner_player_id.clone(),
                owner_enemy_id: projectile.owner_enemy_id,
                weapon_id: projectile.weapon_id,
                position: spatial.position.to_public(),
                velocity: projectile
                    .direction
                    .velocity_per_second(projectile.speed_per_tick, SIMULATION_HZ),
                damage: projectile.damage,
                lifetime_ticks_remaining: projectile.lifetime_ticks_remaining,
                fuse_ticks_remaining: projectile.fuse_ticks_remaining,
                penetrates_enemies: projectile.penetrates_enemies,
                stopped: projectile.stopped,
            });
        } else if let Some(pickup) = world.get::<Pickup>(entity) {
            pickups.push(PickupSnapshot {
                id: stable_id,
                kind: pickup.kind,
                position: spatial.position.to_public(),
                amount: pickup.amount,
            });
        } else if let Some(object) = world.get::<ArenaObject>(entity) {
            let geometry = arena_object_box(spatial, object);
            arena_objects.push(ArenaObjectSnapshot {
                id: stable_id,
                kind: object.kind,
                position: spatial.position.to_public(),
                orientation_steps: object.orientation_steps,
                half_extents: Vector2 {
                    x: object.half_normal as f32 / WORLD_UNITS_PER_METER as f32,
                    y: object.half_tangent as f32 / WORLD_UNITS_PER_METER as f32,
                },
                endpoints: (object.kind == ArenaObjectKind::Barricade)
                    .then(|| geometry.endpoints().map(|endpoint| endpoint.to_public())),
                solid: object.solid,
                destructible: object.destructible,
                health: object.health,
                maximum_health: object.maximum_health,
                player_built: object.player_built,
                owner_player_id: object.owner_player_id.clone(),
                charge_trigger: object.charge_trigger,
                trigger_radius: object
                    .trigger_radius
                    .map(|radius| radius as f32 / WORLD_UNITS_PER_METER as f32),
                status: object.status,
            });
        }
    }

    let last_applied_inputs = sorted_entities_with::<Player>(world)
        .into_iter()
        .filter_map(|(_, entity)| {
            let player = world.get::<Player>(entity)?;
            Some(AppliedInputSequence {
                player_id: player.player_id.clone(),
                sequence: player.last_applied_sequence?,
            })
        })
        .collect::<Vec<_>>();
    let active_enemies = enemies
        .iter()
        .filter(|enemy| enemy.status == EnemyStatus::Active)
        .count() as u16;

    GameplaySnapshot {
        match_id: state.match_id.clone(),
        run_seed: state.run_seed,
        host_tick: state.host_tick,
        snapshot_sequence: state.snapshot_sequence,
        phase: state.phase,
        last_applied_inputs,
        wave: WaveSnapshot {
            number: state.wave_number,
            status: state.wave_status,
            remaining_to_spawn: state.remaining_to_spawn,
            active_enemies,
        },
        score: state.score,
        survival_time_ticks: state.survival_time_ticks,
        run_progress: state.run_progress.clone(),
        weapon_definitions: weapon_definitions(
            has_milestone(world, super::contracts::MilestoneId::RapidHandling),
            has_milestone(world, super::contracts::MilestoneId::Overpressure),
        ),
        players,
        enemies,
        projectiles,
        pickups,
        arena_objects,
        result: state.result.clone(),
    }
}
