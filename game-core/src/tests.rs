use crate::constants::*;
use crate::geometry::{segment_bounds_hit_fraction, Vector};
use crate::simulation::GameSimulation;
use crate::state::{
    ArenaObjectRegistration, GameCoreConfig, PlayerInputCommand, PlayerRegistration,
};

#[test]
fn advances_player_with_rapier_owned_physics() {
    let mut simulation = GameSimulation::new(GameCoreConfig {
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

    simulation.start();
    simulation.queue_command(PlayerInputCommand {
        kind: "player-input".to_string(),
        player_id: "player1".to_string(),
        input_seq: 1,
        movement: Vector { x: 1.0, y: 0.0 },
        aim: Vector { x: 1.0, y: 0.0 },
        firing: false,
        switch_weapon: "none".to_string(),
    });
    simulation.step_ticks(10);

    let snapshot = simulation.snapshot();
    let player = snapshot.players.first().expect("player exists");

    assert_eq!(snapshot.tick, 10);
    assert!(player.position.x > 0.9);
    assert_eq!(player.last_input_seq, 1);
}

#[test]
fn fixed_walls_block_player_bodies() {
    let mut simulation = GameSimulation::new(GameCoreConfig {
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

    simulation.start();
    simulation.queue_command(PlayerInputCommand {
        kind: "player-input".to_string(),
        player_id: "player1".to_string(),
        input_seq: 1,
        movement: Vector { x: 1.0, y: 0.0 },
        aim: Vector { x: 1.0, y: 0.0 },
        firing: false,
        switch_weapon: "none".to_string(),
    });
    simulation.step_ticks(30);

    let player = simulation
        .snapshot()
        .players
        .first()
        .expect("player exists")
        .clone();

    assert!(player.position.x < 0.45);
}

#[test]
fn firing_spawns_pistol_projectiles_and_weapon_events() {
    let mut simulation = GameSimulation::new(GameCoreConfig {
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

    simulation.start();
    simulation.queue_command(PlayerInputCommand {
        kind: "player-input".to_string(),
        player_id: "player1".to_string(),
        input_seq: 1,
        movement: Vector { x: 0.0, y: 0.0 },
        aim: Vector { x: 1.0, y: 0.0 },
        firing: true,
        switch_weapon: "none".to_string(),
    });

    let step = {
        simulation.step_ticks(1);
        simulation.last_step.clone()
    };
    let snapshot = simulation.snapshot();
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
    let mut simulation = GameSimulation::new(GameCoreConfig {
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

    simulation.start();
    simulation.queue_command(PlayerInputCommand {
        kind: "player-input".to_string(),
        player_id: "player1".to_string(),
        input_seq: 1,
        movement: Vector { x: 0.0, y: 0.0 },
        aim: Vector { x: 1.0, y: 0.0 },
        firing: true,
        switch_weapon: "none".to_string(),
    });
    simulation.step_ticks(1);

    assert_eq!(simulation.snapshot().projectiles.len(), 1);

    simulation.step_ticks(2);

    assert_eq!(simulation.snapshot().projectiles.len(), 0);
}

#[test]
fn wave_spawns_enemies_from_arena_entrances() {
    let mut simulation = GameSimulation::new(GameCoreConfig {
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

    simulation.start();
    simulation.step_ticks(1);

    let spawning_snapshot = simulation.snapshot();
    let spawning_enemy = spawning_snapshot.enemies.first().expect("enemy spawned");

    assert_eq!(spawning_snapshot.match_state.wave_state.spawned, 1);
    assert_eq!(spawning_enemy.kind, "zombie");
    assert_eq!(spawning_enemy.status, "spawning");
    assert_eq!(spawning_enemy.position.x, 6.0);
    assert_eq!(
        spawning_enemy.spawn_activation_tick,
        Some(1 + ENEMY_SPAWN_WARNING_TICKS)
    );

    simulation.step_ticks(ENEMY_SPAWN_WARNING_TICKS);

    let active_snapshot = simulation.snapshot();
    let active_enemy = active_snapshot.enemies.first().expect("enemy remains");

    assert_eq!(active_enemy.status, "active");
    assert_eq!(active_snapshot.health.metrics.active_enemy_count, 1);
    assert_eq!(active_enemy.target_player_id.as_deref(), Some("player1"));
}

#[test]
fn firearm_projectiles_damage_breakable_arena_objects() {
    let mut simulation = GameSimulation::new(GameCoreConfig {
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

    simulation.start();
    simulation.queue_command(PlayerInputCommand {
        kind: "player-input".to_string(),
        player_id: "player1".to_string(),
        input_seq: 1,
        movement: Vector { x: 0.0, y: 0.0 },
        aim: Vector { x: 1.0, y: 0.0 },
        firing: true,
        switch_weapon: "none".to_string(),
    });
    simulation.step_ticks(1);
    simulation.step_ticks(3);

    let step = simulation.last_step.clone();
    let snapshot = simulation.snapshot();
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
