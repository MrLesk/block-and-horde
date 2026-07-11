use bevy_ecs::{prelude::Resource, world::World};
use serde::Deserialize;
use serde_json::json;

use super::{
    components::{Enemy, Knockback, Player, ReviveState, Spatial, StableEntity},
    contracts::{EnemyKind, EnemyStatus, MatchPhase, PlayerId, Vector2, WeaponId},
    definitions::{enemy_tuning, scaled_enemy_health, MILESTONES, WORLD_UNITS_PER_METER},
    deterministic::Position,
    limits::MAX_ACTIVE_ENEMIES,
    momentum::apply_milestone_unlocks,
    placement::attempt_placement_at,
    state::{
        active_enemy_count, allocate_stable_id, register_stable_entity, sorted_entities_with,
        EntityRegistry, MatchState,
    },
    MatchAuthority, SimulationError,
};

/// Sandbox-only controls consulted by the wave systems. Absent in production
/// builds; absent as a resource until the first `setWaveSpawning` command.
#[derive(Resource, Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct DevControls {
    pub wave_spawning: bool,
}

pub(crate) fn wave_spawning_enabled(world: &World) -> bool {
    world
        .get_resource::<DevControls>()
        .is_none_or(|controls| controls.wave_spawning)
}

#[derive(Clone, Debug, Deserialize, PartialEq)]
#[serde(tag = "type", rename_all = "camelCase", deny_unknown_fields)]
pub enum DevCommand {
    #[serde(rename_all = "camelCase")]
    SpawnEnemy {
        kind: EnemyKind,
        position: Vector2,
    },
    #[serde(rename_all = "camelCase")]
    PlaceObject {
        kind: WeaponId,
        position: Vector2,
        orientation_steps: u8,
    },
    #[serde(rename_all = "camelCase")]
    MovePlayer {
        player_id: PlayerId,
        position: Vector2,
    },
    #[serde(rename_all = "camelCase")]
    GrantCredits {
        credits: u32,
    },
    HealPlayers,
    #[serde(rename_all = "camelCase")]
    SetWaveSpawning {
        enabled: bool,
    },
}

impl MatchAuthority {
    pub fn dev_command(&mut self, command: DevCommand) -> Result<String, SimulationError> {
        let world = self.app.world_mut();
        let phase = world.resource::<MatchState>().phase;
        if !matches!(phase, MatchPhase::Running | MatchPhase::Paused) {
            return Err(SimulationError::InvalidPhase {
                operation: "apply a dev command",
                phase,
            });
        }
        let outcome = match command {
            DevCommand::SpawnEnemy { kind, position } => spawn_enemy(world, kind, position)?,
            DevCommand::PlaceObject {
                kind,
                position,
                orientation_steps,
            } => place_object(world, kind, position, orientation_steps)?,
            DevCommand::MovePlayer {
                player_id,
                position,
            } => move_player(world, player_id, position)?,
            DevCommand::GrantCredits { credits } => grant_credits(world, credits),
            DevCommand::HealPlayers => heal_players(world),
            DevCommand::SetWaveSpawning { enabled } => {
                world.insert_resource(DevControls {
                    wave_spawning: enabled,
                });
                json!({ "ok": true })
            }
        };
        Ok(outcome.to_string())
    }
}

fn spawn_enemy(
    world: &mut World,
    kind: EnemyKind,
    position: Vector2,
) -> Result<serde_json::Value, SimulationError> {
    let position = world_position(position)?;
    if active_enemy_count(world) >= MAX_ACTIVE_ENEMIES {
        return Ok(json!({ "rejected": "enemyLimit" }));
    }
    let tuning = enemy_tuning(kind);
    let (host_tick, wave_number) = {
        let state = world.resource::<MatchState>();
        (state.host_tick, state.wave_number)
    };
    let maximum_health = scaled_enemy_health(kind, wave_number);
    let enemy_id = allocate_stable_id(world);
    let entity = world
        .spawn((
            StableEntity(enemy_id),
            Spatial {
                position: position.clamped_to_arena(tuning.radius),
                radius: tuning.radius,
            },
            Enemy {
                kind,
                health: maximum_health,
                maximum_health,
                status: EnemyStatus::Active,
                activation_tick: host_tick,
                target_player_id: None,
                contact_cooldown_ticks_remaining: 0,
            },
            Knockback::default(),
        ))
        .id();
    register_stable_entity(world, enemy_id, entity);
    Ok(json!({ "enemyId": enemy_id }))
}

fn place_object(
    world: &mut World,
    kind: WeaponId,
    position: Vector2,
    orientation_steps: u8,
) -> Result<serde_json::Value, SimulationError> {
    if !matches!(
        kind,
        WeaponId::Barricade
            | WeaponId::VolatileDrum
            | WeaponId::TripCharge
            | WeaponId::RemoteCharge
    ) {
        return Err(SimulationError::InvalidIdentifier("kind"));
    }
    let center = world_position(position)?;
    let Some((_, player_entity)) = sorted_entities_with::<Player>(world).into_iter().next() else {
        return Err(SimulationError::NoRegisteredPlayers);
    };
    Ok(
        match attempt_placement_at(world, player_entity, kind, center, orientation_steps % 8) {
            Ok(placed_id) => json!({ "placedId": placed_id }),
            Err(reason) => json!({ "rejected": reason }),
        },
    )
}

fn move_player(
    world: &mut World,
    player_id: PlayerId,
    position: Vector2,
) -> Result<serde_json::Value, SimulationError> {
    let position = world_position(position)?;
    let Some(entity) = world
        .resource::<EntityRegistry>()
        .players
        .get(&player_id)
        .copied()
    else {
        return Err(SimulationError::PlayerNotRegistered(player_id));
    };
    let radius = world
        .get::<Spatial>(entity)
        .expect("registered player has a spatial component")
        .radius;
    world
        .get_mut::<Spatial>(entity)
        .expect("registered player has a spatial component")
        .position = position.clamped_to_arena(radius);
    *world
        .get_mut::<Knockback>(entity)
        .expect("registered player has a knockback component") = Knockback::default();
    Ok(json!({ "ok": true }))
}

fn grant_credits(world: &mut World, credits: u32) -> serde_json::Value {
    let newly_unlocked = {
        let mut state = world.resource_mut::<MatchState>();
        state.run_progress.momentum_credits =
            state.run_progress.momentum_credits.saturating_add(credits);
        let newly_unlocked = MILESTONES
            .iter()
            .filter(|milestone| {
                milestone.credits <= state.run_progress.momentum_credits
                    && !state
                        .run_progress
                        .unlocked_milestone_ids
                        .contains(&milestone.id)
            })
            .map(|milestone| milestone.id)
            .collect::<Vec<_>>();
        state
            .run_progress
            .unlocked_milestone_ids
            .extend(newly_unlocked.iter().copied());
        newly_unlocked
    };
    apply_milestone_unlocks(world, &newly_unlocked);
    json!({ "unlockedMilestoneIds": newly_unlocked })
}

fn heal_players(world: &mut World) -> serde_json::Value {
    for (_, entity) in sorted_entities_with::<Player>(world) {
        {
            let mut player = world
                .get_mut::<Player>(entity)
                .expect("registered player component exists");
            player.health = player.maximum_health;
            player.status = super::contracts::PlayerStatus::Alive;
        }
        *world
            .get_mut::<ReviveState>(entity)
            .expect("registered player has a revive component") = ReviveState::default();
        *world
            .get_mut::<Knockback>(entity)
            .expect("registered player has a knockback component") = Knockback::default();
    }
    json!({ "ok": true })
}

fn world_position(position: Vector2) -> Result<Position, SimulationError> {
    if !position.x.is_finite() || !position.y.is_finite() {
        return Err(SimulationError::InvalidVector("position"));
    }
    Ok(Position::new(
        (position.x * WORLD_UNITS_PER_METER as f32).round() as i32,
        (position.y * WORLD_UNITS_PER_METER as f32).round() as i32,
    ))
}

#[cfg(test)]
mod tests {
    use super::super::contracts::{
        ArenaObjectKind, MilestoneId, PlayerRegistration, PlayerStatus, WaveStatus,
    };
    use super::super::{GameplaySnapshot, InputSourceId};
    use super::*;

    fn running_authority() -> MatchAuthority {
        let mut authority = MatchAuthority::new(4242);
        authority
            .register_player(PlayerRegistration {
                player_id: PlayerId::from("player-1"),
                input_source_id: InputSourceId::from("source-1"),
            })
            .unwrap();
        authority.start().unwrap();
        authority
            .dev_command(DevCommand::SetWaveSpawning { enabled: false })
            .unwrap();
        authority
    }

    fn step(authority: &mut MatchAuthority, ticks: u32) {
        let mut remaining = ticks;
        while remaining > 0 {
            let chunk = remaining.min(120);
            authority.step_ticks(chunk).unwrap();
            remaining -= chunk;
        }
    }

    fn snapshot(authority: &MatchAuthority) -> GameplaySnapshot {
        authority.snapshot()
    }

    #[test]
    fn dev_commands_require_a_running_or_paused_match() {
        let mut authority = MatchAuthority::new(1);
        authority
            .register_player(PlayerRegistration {
                player_id: PlayerId::from("player-1"),
                input_source_id: InputSourceId::from("source-1"),
            })
            .unwrap();
        assert!(matches!(
            authority.dev_command(DevCommand::HealPlayers),
            Err(SimulationError::InvalidPhase { .. })
        ));
    }

    #[test]
    fn disabled_wave_spawning_keeps_the_arena_empty_until_reenabled() {
        let mut authority = running_authority();
        step(&mut authority, 360);
        assert!(snapshot(&authority).enemies.is_empty());

        authority
            .dev_command(DevCommand::SetWaveSpawning { enabled: true })
            .unwrap();
        step(&mut authority, 60);
        assert!(!snapshot(&authority).enemies.is_empty());
    }

    #[test]
    fn spawned_enemies_are_immediately_active_at_the_requested_position() {
        let mut authority = running_authority();
        let outcome = authority
            .dev_command(DevCommand::SpawnEnemy {
                kind: EnemyKind::Brute,
                position: Vector2 { x: 6.0, y: -4.0 },
            })
            .unwrap();
        assert!(outcome.contains("enemyId"));

        let snapshot = snapshot(&authority);
        let brute = &snapshot.enemies[0];
        assert_eq!(brute.kind, EnemyKind::Brute);
        assert_eq!(brute.status, super::super::contracts::EnemyStatus::Active);
        assert!((brute.position.x - 6.0).abs() < 0.01);
        assert!((brute.position.y + 4.0).abs() < 0.01);
        assert_eq!(snapshot.wave.status, WaveStatus::Spawning);
    }

    #[test]
    fn placement_commands_use_real_placement_validation() {
        let mut authority = running_authority();
        let placed = authority
            .dev_command(DevCommand::PlaceObject {
                kind: WeaponId::Barricade,
                position: Vector2 { x: -4.0, y: -6.5 },
                orientation_steps: 2,
            })
            .unwrap();
        assert!(placed.contains("placedId"));
        let overlapping = authority
            .dev_command(DevCommand::PlaceObject {
                kind: WeaponId::Barricade,
                position: Vector2 { x: -4.0, y: -6.5 },
                orientation_steps: 2,
            })
            .unwrap();
        assert_eq!(overlapping, r#"{"rejected":"overlap"}"#);

        let barricade = snapshot(&authority)
            .arena_objects
            .into_iter()
            .find(|object| object.kind == ArenaObjectKind::Barricade)
            .unwrap();
        assert!(barricade.player_built);
        assert_eq!(barricade.orientation_steps, 2);
    }

    #[test]
    fn credits_movement_and_healing_apply_canonical_rules() {
        let mut authority = running_authority();
        let unlocked = authority
            .dev_command(DevCommand::GrantCredits { credits: 12 })
            .unwrap();
        assert!(unlocked.contains("scattergun"));
        let snapshot_after_credits = snapshot(&authority);
        assert_eq!(snapshot_after_credits.run_progress.momentum_credits, 12);
        assert!(snapshot_after_credits
            .run_progress
            .unlocked_milestone_ids
            .contains(&MilestoneId::Scattergun));

        authority
            .dev_command(DevCommand::MovePlayer {
                player_id: PlayerId::from("player-1"),
                position: Vector2 { x: 8.0, y: 8.0 },
            })
            .unwrap();
        let moved = snapshot(&authority).players[0].position;
        assert!((moved.x - 8.0).abs() < 0.01);
        assert!((moved.y - 8.0).abs() < 0.01);

        authority
            .dev_command(DevCommand::SpawnEnemy {
                kind: EnemyKind::Zombie,
                position: Vector2 { x: 8.5, y: 8.0 },
            })
            .unwrap();
        step(&mut authority, 240);
        let hurt = snapshot(&authority).players[0].clone();
        assert!(hurt.health < hurt.maximum_health);

        authority.dev_command(DevCommand::HealPlayers).unwrap();
        let healed = snapshot(&authority).players[0].clone();
        assert_eq!(healed.health, healed.maximum_health);
        assert_eq!(healed.status, PlayerStatus::Alive);
    }
}
