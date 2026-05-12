use crate::constants::*;
use crate::geometry::{segment_bounds_hit_fraction, Vector};
use crate::simulation::GameSimulation;
use crate::state::{
    ArenaObjectRegistration, EnemyRegistration, GameCoreConfig, PickupRegistration,
    PlayerInputCommand, PlayerRegistration, ProjectileRegistration,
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
    assert_eq!(snapshot.pickups.len(), 1);

    let pickup = snapshot.pickups.first().expect("crate loot spawned");

    assert_eq!(pickup.id, "crate-east-loot");
    assert_eq!(pickup.position.x, crate_object.position.x);
    assert_eq!(pickup.position.y, crate_object.position.y);
    assert!(pickup.available);
    assert!(pickup.amount > 0);
    assert!(matches!(
        pickup.kind.as_str(),
        "health" | "ammo" | "shotgun" | "grenades"
    ));
    assert!(step.events.iter().any(|event| {
        event.kind == "breakable-destroyed" && event.entity_id.as_deref() == Some("crate-east")
    }));
}

#[test]
fn active_enemies_damage_and_down_players_on_contact_cooldown() {
    let mut simulation = GameSimulation::new(GameCoreConfig {
        match_id: "rust-core-enemy-contact-test".to_string(),
        players: vec![PlayerRegistration {
            id: "player1".to_string(),
            seat: "player1".to_string(),
            position: Vector { x: 0.0, y: 0.0 },
            aim_direction: None,
            current_weapon: None,
            health: Some(20),
            max_health: Some(20),
            movement_speed: None,
        }],
        enemies: vec![EnemyRegistration {
            id: "zombie-1".to_string(),
            kind: "zombie".to_string(),
            status: Some("active".to_string()),
            position: Vector { x: 0.6, y: 0.0 },
            spawn_started_tick: None,
            spawn_activation_tick: None,
            health: None,
            max_health: None,
            movement_speed: Some(0.0),
            contact_damage: Some(10),
            contact_radius: Some(3.0),
            attack_cooldown_ticks: Some(3),
            attack_cooldown_ticks_remaining: Some(0),
            contact_knockback_impulse: Some(2.0),
            score_value: None,
            wave_number: None,
            target_player_id: None,
        }],
        arena_objects: Vec::new(),
        projectiles: Vec::new(),
        pickups: Vec::new(),
    });

    simulation.start();
    simulation.step_ticks(1);

    let damaged_snapshot = simulation.snapshot();
    let damaged_player = damaged_snapshot.players.first().expect("player exists");
    let enemy = damaged_snapshot.enemies.first().expect("enemy exists");

    assert_eq!(damaged_player.health, 10);
    assert_eq!(damaged_player.status, "alive");
    assert_eq!(enemy.attack_cooldown_ticks_remaining, 3);

    simulation.step_ticks(2);

    let cooldown_snapshot = simulation.snapshot();
    let cooldown_player = cooldown_snapshot.players.first().expect("player exists");

    assert_eq!(cooldown_player.health, 10);

    simulation.step_ticks(1);

    let step = simulation.last_step.clone();
    let downed_snapshot = simulation.snapshot();
    let downed_player = downed_snapshot.players.first().expect("player exists");
    let enemy = downed_snapshot.enemies.first().expect("enemy exists");

    assert_eq!(downed_player.health, 0);
    assert_eq!(downed_player.status, "down");
    assert_eq!(enemy.attack_cooldown_ticks_remaining, 3);
    assert!(step.events.iter().any(|event| {
        event.kind == "player-downed" && event.player_id.as_deref() == Some("player1")
    }));

    simulation.step_ticks(1);

    let untargeted_snapshot = simulation.snapshot();
    let enemy = untargeted_snapshot.enemies.first().expect("enemy exists");

    assert_eq!(enemy.target_player_id, None);
}

#[test]
fn alive_players_collect_pickups_and_receive_rewards() {
    let mut simulation = GameSimulation::new(GameCoreConfig {
        match_id: "rust-core-pickup-collection-test".to_string(),
        players: vec![PlayerRegistration {
            id: "player1".to_string(),
            seat: "player1".to_string(),
            position: Vector { x: 0.0, y: 0.0 },
            aim_direction: None,
            current_weapon: None,
            health: Some(60),
            max_health: Some(100),
            movement_speed: None,
        }],
        enemies: Vec::new(),
        arena_objects: Vec::new(),
        projectiles: Vec::new(),
        pickups: vec![
            PickupRegistration {
                id: "health-1".to_string(),
                kind: "health".to_string(),
                position: Vector { x: 0.2, y: 0.0 },
                amount: 25,
            },
            PickupRegistration {
                id: "shotgun-1".to_string(),
                kind: "shotgun".to_string(),
                position: Vector { x: 0.4, y: 0.0 },
                amount: 6,
            },
        ],
    });

    simulation.start();
    simulation.step_ticks(1);

    let step = simulation.last_step.clone();
    let snapshot = simulation.snapshot();
    let player = snapshot.players.first().expect("player exists");

    assert_eq!(snapshot.pickups.len(), 0);
    assert_eq!(player.health, 85);
    assert!(player.weapons.shotgun.available);
    assert_eq!(player.weapons.shotgun.ammo, Some(6));
    assert!(step.events.iter().any(|event| {
        event.kind == "pickup-collected"
            && event.entity_id.as_deref() == Some("health-1")
            && event.player_id.as_deref() == Some("player1")
    }));
    assert!(step.events.iter().any(|event| {
        event.kind == "pickup-collected"
            && event.entity_id.as_deref() == Some("shotgun-1")
            && event.player_id.as_deref() == Some("player1")
    }));
}

#[test]
fn registers_and_removes_all_authority_entity_kinds() {
    let mut simulation = GameSimulation::new(GameCoreConfig {
        match_id: "rust-core-registration-test".to_string(),
        players: Vec::new(),
        enemies: Vec::new(),
        arena_objects: Vec::new(),
        projectiles: Vec::new(),
        pickups: Vec::new(),
    });

    simulation.register_player(PlayerRegistration {
        id: "player1".to_string(),
        seat: "player1".to_string(),
        position: Vector { x: 0.0, y: 0.0 },
        aim_direction: None,
        current_weapon: None,
        health: None,
        max_health: None,
        movement_speed: None,
    });
    simulation.register_enemy(EnemyRegistration {
        id: "enemy-1".to_string(),
        kind: "zombie".to_string(),
        status: Some("active".to_string()),
        position: Vector { x: 2.0, y: 0.0 },
        spawn_started_tick: None,
        spawn_activation_tick: None,
        health: None,
        max_health: None,
        movement_speed: None,
        contact_damage: None,
        contact_radius: None,
        attack_cooldown_ticks: None,
        attack_cooldown_ticks_remaining: None,
        contact_knockback_impulse: None,
        score_value: None,
        wave_number: None,
        target_player_id: None,
    });
    simulation.register_arena_object(ArenaObjectRegistration {
        id: "crate-1".to_string(),
        kind: "crate".to_string(),
        position: Vector { x: 3.0, y: 0.0 },
        size: Vector { x: 1.0, y: 1.0 },
        solid: true,
        body_mode: None,
        damage: None,
        health: Some(20),
        max_health: Some(20),
    });
    simulation.register_projectile(ProjectileRegistration {
        id: "projectile-1".to_string(),
        kind: "pistol-round".to_string(),
        owner_player_id: "player1".to_string(),
        position: Vector { x: 0.0, y: 0.0 },
        velocity: Vector { x: 1.0, y: 0.0 },
        damage: 1,
        knockback_impulse: 1.0,
        blast_radius: None,
        lifetime_ticks: 5,
    });
    simulation.register_pickup(PickupRegistration {
        id: "pickup-1".to_string(),
        kind: "health".to_string(),
        position: Vector { x: 0.0, y: 1.0 },
        amount: 25,
    });

    let populated = simulation.snapshot();
    assert_eq!(populated.players.len(), 1);
    assert_eq!(populated.enemies.len(), 1);
    assert_eq!(populated.arena_objects.len(), 1);
    assert_eq!(populated.projectiles.len(), 1);
    assert_eq!(populated.pickups.len(), 1);

    simulation.remove_entity("projectile", "projectile-1");
    simulation.remove_entity("pickup", "pickup-1");
    simulation.remove_entity("arena-object", "crate-1");
    simulation.remove_entity("enemy", "enemy-1");
    simulation.remove_entity("player", "player1");

    let emptied = simulation.snapshot();
    assert!(emptied.players.is_empty());
    assert!(emptied.enemies.is_empty());
    assert!(emptied.arena_objects.is_empty());
    assert!(emptied.projectiles.is_empty());
    assert!(emptied.pickups.is_empty());
}

#[test]
fn downed_players_are_revived_by_nearby_alive_teammates() {
    let mut simulation = GameSimulation::new(GameCoreConfig {
        match_id: "rust-core-revive-test".to_string(),
        players: vec![
            PlayerRegistration {
                id: "player1".to_string(),
                seat: "player1".to_string(),
                position: Vector { x: 0.0, y: 0.0 },
                aim_direction: None,
                current_weapon: None,
                health: Some(10),
                max_health: Some(100),
                movement_speed: None,
            },
            PlayerRegistration {
                id: "player2".to_string(),
                seat: "player2".to_string(),
                position: Vector { x: 0.6, y: 0.0 },
                aim_direction: None,
                current_weapon: None,
                health: None,
                max_health: None,
                movement_speed: None,
            },
        ],
        enemies: vec![EnemyRegistration {
            id: "zombie-1".to_string(),
            kind: "zombie".to_string(),
            status: Some("active".to_string()),
            position: Vector { x: 0.2, y: 0.0 },
            spawn_started_tick: None,
            spawn_activation_tick: None,
            health: None,
            max_health: None,
            movement_speed: Some(0.0),
            contact_damage: Some(10),
            contact_radius: Some(1.0),
            attack_cooldown_ticks: Some(60),
            attack_cooldown_ticks_remaining: Some(0),
            contact_knockback_impulse: Some(0.0),
            score_value: None,
            wave_number: None,
            target_player_id: None,
        }],
        arena_objects: Vec::new(),
        projectiles: Vec::new(),
        pickups: Vec::new(),
    });

    simulation.start();
    simulation.step_ticks(1);
    simulation.remove_entity("enemy", "zombie-1");
    simulation.step_ticks(REVIVE_REQUIRED_TICKS);

    let step = simulation.last_step.clone();
    let snapshot = simulation.snapshot();
    let player = snapshot
        .players
        .iter()
        .find(|player| player.id == "player1")
        .expect("revived player remains");

    assert_eq!(player.status, "alive");
    assert_eq!(player.health, REVIVE_HEALTH);
    assert_eq!(player.revive, None);
    assert!(step.events.iter().any(|event| {
        event.kind == "player-revived"
            && event.player_id.as_deref() == Some("player1")
            && event.reviver_player_id.as_deref() == Some("player2")
    }));
}

#[test]
fn grenade_fuse_explosions_damage_entities_and_spawn_crate_debris() {
    let mut simulation = GameSimulation::new(GameCoreConfig {
        match_id: "rust-core-grenade-test".to_string(),
        players: vec![PlayerRegistration {
            id: "player1".to_string(),
            seat: "player1".to_string(),
            position: Vector { x: -4.0, y: 0.0 },
            aim_direction: None,
            current_weapon: None,
            health: None,
            max_health: None,
            movement_speed: None,
        }],
        enemies: vec![EnemyRegistration {
            id: "zombie-1".to_string(),
            kind: "zombie".to_string(),
            status: Some("active".to_string()),
            position: Vector { x: 0.8, y: 0.0 },
            spawn_started_tick: None,
            spawn_activation_tick: None,
            health: None,
            max_health: None,
            movement_speed: Some(0.0),
            contact_damage: None,
            contact_radius: None,
            attack_cooldown_ticks: None,
            attack_cooldown_ticks_remaining: None,
            contact_knockback_impulse: None,
            score_value: None,
            wave_number: None,
            target_player_id: None,
        }],
        arena_objects: vec![ArenaObjectRegistration {
            id: "crate-1".to_string(),
            kind: "crate".to_string(),
            position: Vector { x: 1.2, y: 0.0 },
            size: Vector { x: 1.0, y: 1.0 },
            solid: true,
            body_mode: None,
            damage: None,
            health: Some(20),
            max_health: Some(20),
        }],
        projectiles: vec![ProjectileRegistration {
            id: "grenade-1".to_string(),
            kind: "grenade".to_string(),
            owner_player_id: "player1".to_string(),
            position: Vector { x: 0.0, y: 0.0 },
            velocity: Vector { x: 0.0, y: 0.0 },
            damage: GRENADE_DAMAGE,
            knockback_impulse: GRENADE_KNOCKBACK_IMPULSE,
            blast_radius: Some(GRENADE_BLAST_RADIUS),
            lifetime_ticks: 2,
        }],
        pickups: Vec::new(),
    });

    simulation.start();
    simulation.step_ticks(2);

    let step = simulation.last_step.clone();
    let snapshot = simulation.snapshot();
    let zombie = snapshot
        .enemies
        .iter()
        .find(|enemy| enemy.id == "zombie-1")
        .expect("zombie remains in defeated snapshot");
    let crate_object = snapshot
        .arena_objects
        .iter()
        .find(|arena_object| arena_object.id == "crate-1")
        .expect("crate remains in destroyed snapshot");

    assert!(snapshot.projectiles.is_empty());
    assert_eq!(zombie.status, "defeated");
    assert_eq!(crate_object.status, "destroyed");
    assert!(snapshot
        .pickups
        .iter()
        .any(|pickup| pickup.id == "crate-1-loot"));
    assert_eq!(
        snapshot
            .arena_objects
            .iter()
            .filter(|arena_object| arena_object.kind == "debris")
            .count(),
        CRATE_DEBRIS_PIECES as usize
    );
    assert!(step.events.iter().any(|event| {
        event.kind == "explosion"
            && event.entity_id.as_deref() == Some("grenade-1")
            && event.radius == Some(GRENADE_BLAST_RADIUS)
            && event
                .affected_entity_ids
                .as_ref()
                .is_some_and(|ids| ids.contains(&"zombie-1".to_string()))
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
