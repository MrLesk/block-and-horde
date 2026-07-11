use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use super::*;

fn registration(index: usize) -> PlayerRegistration {
    PlayerRegistration {
        player_id: PlayerId(format!("player-{index}")),
        input_source_id: InputSourceId(format!("source-{index}")),
    }
}

fn player_input(
    player_id: &str,
    sequence: u64,
    movement: Vector2,
    aim: Vector2,
    fire: bool,
) -> PlayerInput {
    PlayerInput {
        player_id: PlayerId::from(player_id),
        sequence,
        movement,
        aim,
        fire,
        weapon_switch: WeaponSwitchIntent::None,
    }
}

fn started_authority(seed: u64) -> MatchAuthority {
    let mut authority = MatchAuthority::new(seed);
    authority.register_player(registration(1)).unwrap();
    authority.start().unwrap();
    authority
}

fn serialized_values<T: Serialize>(values: &[T]) -> Vec<String> {
    values
        .iter()
        .map(|value| {
            serde_json::to_string(value)
                .unwrap()
                .trim_matches('"')
                .to_owned()
        })
        .collect()
}

#[test]
fn public_contracts_use_camel_case_and_deny_unknown_fields() {
    let input = player_input(
        "player-1",
        7,
        Vector2 { x: 1.0, y: 0.0 },
        Vector2 { x: 0.0, y: -1.0 },
        true,
    );
    let encoded = serde_json::to_value(&input).unwrap();
    assert_eq!(
        encoded,
        json!({
            "playerId": "player-1",
            "sequence": "7",
            "movement": { "x": 1.0, "y": 0.0 },
            "aim": { "x": 0.0, "y": -1.0 },
            "fire": true,
            "weaponSwitch": "none"
        })
    );

    let with_unknown = json!({
        "playerId": "player-1",
        "sequence": "7",
        "movement": { "x": 1.0, "y": 0.0 },
        "aim": { "x": 0.0, "y": -1.0 },
        "fire": true,
        "weaponSwitch": "none",
        "legacyInput": true
    });
    assert!(serde_json::from_value::<PlayerInput>(with_unknown).is_err());

    let nested_unknown = json!({
        "playerId": "player-1",
        "sequence": "7",
        "movement": { "x": 1.0, "y": 0.0, "z": 0.0 },
        "aim": { "x": 0.0, "y": -1.0 },
        "fire": true,
        "weaponSwitch": "none"
    });
    assert!(serde_json::from_value::<PlayerInput>(nested_unknown).is_err());

    let mut authority = started_authority(9);
    let mut snapshot = serde_json::to_value(authority.snapshot()).unwrap();
    snapshot
        .as_object_mut()
        .unwrap()
        .insert("presentationEntity".to_owned(), Value::Null);
    assert!(serde_json::from_value::<GameplaySnapshot>(snapshot).is_err());
    assert_eq!(authority.snapshot().run_progress, RunProgress::default());

    let event = authority.drain_events().remove(0);
    let mut event_with_unknown = serde_json::to_value(event).unwrap();
    event_with_unknown["kind"]
        .as_object_mut()
        .unwrap()
        .insert("legacyKind".to_owned(), Value::Bool(true));
    assert!(serde_json::from_value::<GameplayEvent>(event_with_unknown).is_err());
}

#[test]
fn human_readable_u64_contract_is_lossless_canonical_and_rejects_numbers() {
    const ABOVE_JAVASCRIPT_SAFE_INTEGER: u64 = 9_007_199_254_740_993;

    let input = player_input(
        "player-1",
        ABOVE_JAVASCRIPT_SAFE_INTEGER,
        Vector2 { x: 0.0, y: 0.0 },
        Vector2 { x: 1.0, y: 0.0 },
        false,
    );
    let encoded = serde_json::to_string(&input).unwrap();
    assert!(encoded.contains(r#""sequence":"9007199254740993""#));
    assert_eq!(
        serde_json::from_str::<PlayerInput>(&encoded)
            .unwrap()
            .sequence,
        ABOVE_JAVASCRIPT_SAFE_INTEGER
    );

    let numeric_sequence = json!({
        "playerId": "player-1",
        "sequence": ABOVE_JAVASCRIPT_SAFE_INTEGER,
        "movement": { "x": 0.0, "y": 0.0 },
        "aim": { "x": 1.0, "y": 0.0 },
        "fire": false,
        "weaponSwitch": "none"
    });
    assert!(serde_json::from_value::<PlayerInput>(numeric_sequence).is_err());

    for invalid in ["", "00", "01", "+1", "-1", "18446744073709551616"] {
        let input = json!({
            "playerId": "player-1",
            "sequence": invalid,
            "movement": { "x": 0.0, "y": 0.0 },
            "aim": { "x": 1.0, "y": 0.0 },
            "fire": false,
            "weaponSwitch": "none"
        });
        assert!(serde_json::from_value::<PlayerInput>(input).is_err());
    }

    assert_eq!(
        serde_json::to_string(&StableId(ABOVE_JAVASCRIPT_SAFE_INTEGER)).unwrap(),
        r#""9007199254740993""#
    );
    assert_eq!(
        serde_json::to_string(&EventId(ABOVE_JAVASCRIPT_SAFE_INTEGER)).unwrap(),
        r#""9007199254740993""#
    );

    let progress = RunProgress {
        momentum_credits: 0,
        chain_count: 0,
        last_defeat_tick: Some(ABOVE_JAVASCRIPT_SAFE_INTEGER),
        unlocked_milestone_ids: Vec::new(),
    };
    let progress_json = serde_json::to_string(&progress).unwrap();
    assert!(progress_json.contains(r#""lastDefeatTick":"9007199254740993""#));
    assert_eq!(
        serde_json::from_str::<RunProgress>(&progress_json)
            .unwrap()
            .last_defeat_tick,
        Some(ABOVE_JAVASCRIPT_SAFE_INTEGER)
    );

    let result = MatchResult {
        reason: MatchEndReason::HostEnded,
        score: u64::MAX,
        wave_reached: 1,
        survival_time_ticks: ABOVE_JAVASCRIPT_SAFE_INTEGER,
        enemy_defeats: 1,
    };
    let result_json = serde_json::to_string(&result).unwrap();
    assert!(result_json.contains(r#""score":"18446744073709551615""#));
    assert!(result_json.contains(r#""survivalTimeTicks":"9007199254740993""#));
    assert_eq!(
        serde_json::from_str::<MatchResult>(&result_json).unwrap(),
        result
    );

    let event = GameplayEvent {
        event_id: EventId(ABOVE_JAVASCRIPT_SAFE_INTEGER),
        host_tick: ABOVE_JAVASCRIPT_SAFE_INTEGER,
        kind: GameplayEventKind::MatchEnd(MatchEndEvent {
            result: result.clone(),
        }),
    };
    let event_json = serde_json::to_string(&event).unwrap();
    assert!(event_json.contains(r#""eventId":"9007199254740993""#));
    assert!(event_json.contains(r#""hostTick":"9007199254740993""#));
    assert_eq!(
        serde_json::from_str::<GameplayEvent>(&event_json).unwrap(),
        event
    );
}

#[test]
fn snapshots_and_events_emit_every_public_u64_as_json_strings() {
    const ABOVE_JAVASCRIPT_SAFE_INTEGER: u64 = 9_007_199_254_740_993;
    const EXPECTED_RUN_SEED: u64 = 11_677_519_910_397_623_013;

    let mut authority = started_authority(501);
    authority
        .queue_input(
            &InputSourceId::from("source-1"),
            player_input(
                "player-1",
                ABOVE_JAVASCRIPT_SAFE_INTEGER,
                Vector2 { x: 0.0, y: 0.0 },
                Vector2 { x: 1.0, y: 0.0 },
                false,
            ),
        )
        .unwrap();
    let output = authority.step_ticks(3).unwrap();
    let snapshot = &output.publications[0];
    assert_eq!(snapshot.run_seed, EXPECTED_RUN_SEED);
    let snapshot_text = serde_json::to_string(snapshot).unwrap();
    assert!(snapshot_text.contains(r#""runSeed":"11677519910397623013""#));
    let snapshot_json: Value = serde_json::from_str(&snapshot_text).unwrap();
    assert_eq!(snapshot_json["runSeed"], "11677519910397623013");
    assert_eq!(snapshot_json["hostTick"], "3");
    assert_eq!(snapshot_json["snapshotSequence"], "1");
    assert_eq!(snapshot_json["score"], "0");
    assert_eq!(snapshot_json["survivalTimeTicks"], "3");
    assert_eq!(snapshot_json["players"][0]["id"], "6");
    assert_eq!(
        snapshot_json["lastAppliedInputs"][0]["sequence"],
        ABOVE_JAVASCRIPT_SAFE_INTEGER.to_string()
    );
    assert_eq!(snapshot_json["enemies"][0]["id"], "7");
    assert_eq!(snapshot_json["enemies"][0]["activationTick"], "31");

    let event_json = serde_json::to_value(&output.events[0]).unwrap();
    assert_eq!(event_json["eventId"], "1");
    assert_eq!(event_json["hostTick"], "0");
}

#[test]
fn non_human_readable_serialization_keeps_native_u64_values() {
    const VALUE: u64 = 9_007_199_254_740_993;

    #[derive(Debug, Deserialize, PartialEq, Serialize)]
    struct WireOption(#[serde(with = "super::wire_u64::option")] Option<u64>);

    let config = bincode::config::standard();
    let stable_id_bytes = bincode::serde::encode_to_vec(StableId(VALUE), config).unwrap();
    let raw_u64_bytes = bincode::serde::encode_to_vec(VALUE, config).unwrap();
    assert_eq!(stable_id_bytes, raw_u64_bytes);
    let (stable_id, bytes_read): (StableId, usize) =
        bincode::serde::decode_from_slice(&stable_id_bytes, config).unwrap();
    assert_eq!(stable_id, StableId(VALUE));
    assert_eq!(bytes_read, stable_id_bytes.len());

    let wire_option_bytes = bincode::serde::encode_to_vec(WireOption(Some(VALUE)), config).unwrap();
    let raw_option_bytes = bincode::serde::encode_to_vec(Some(VALUE), config).unwrap();
    assert_eq!(wire_option_bytes, raw_option_bytes);
    let (wire_option, bytes_read): (WireOption, usize) =
        bincode::serde::decode_from_slice(&wire_option_bytes, config).unwrap();
    assert_eq!(wire_option, WireOption(Some(VALUE)));
    assert_eq!(bytes_read, wire_option_bytes.len());
}

#[test]
fn every_canonical_enum_value_has_its_exact_wire_spelling() {
    assert_eq!(
        serialized_values(&WeaponId::ALL),
        [
            "sidearm",
            "scattergun",
            "grenade",
            "repeater",
            "barricade",
            "volatileDrum",
            "tripCharge",
            "boltDriver",
            "remoteCharge",
            "breachLauncher",
        ]
    );
    assert_eq!(
        serialized_values(&WeaponSwitchIntent::ALL),
        [
            "none",
            "next",
            "previous",
            "sidearm",
            "scattergun",
            "grenade",
            "repeater",
            "barricade",
            "volatileDrum",
            "tripCharge",
            "boltDriver",
            "remoteCharge",
            "breachLauncher",
        ]
    );
    assert_eq!(
        serialized_values(&EnemyKind::ALL),
        ["zombie", "runner", "brute", "spitter"]
    );
    assert_eq!(
        serialized_values(&ArenaObjectKind::ALL),
        [
            "staticWall",
            "entrance",
            "spawnMarker",
            "crate",
            "arenaDrum",
            "barricade",
            "volatileDrum",
            "tripCharge",
            "remoteCharge",
        ]
    );
    assert_eq!(
        serialized_values(&PlacementRejectedReason::ALL),
        [
            "outOfBounds",
            "overlap",
            "spawnFootprint",
            "actorBlocked",
            "buildLimit",
        ]
    );
    assert_eq!(
        serialized_values(&[
            MatchPhase::Lobby,
            MatchPhase::Running,
            MatchPhase::Paused,
            MatchPhase::Results,
        ]),
        ["lobby", "running", "paused", "results"]
    );
    assert_eq!(
        serialized_values(&[PlayerStatus::Alive, PlayerStatus::Downed]),
        ["alive", "downed"]
    );
    assert_eq!(
        serialized_values(&[EnemyStatus::Spawning, EnemyStatus::Active]),
        ["spawning", "active"]
    );
    assert_eq!(
        serialized_values(&[
            WaveStatus::Spawning,
            WaveStatus::Active,
            WaveStatus::Cleared
        ]),
        ["spawning", "active", "cleared"]
    );
    assert_eq!(
        serialized_values(&[ArenaObjectStatus::Active, ArenaObjectStatus::Destroyed]),
        ["active", "destroyed"]
    );
    assert_eq!(
        serialized_values(&[
            PickupKind::Health,
            PickupKind::Ammunition,
            PickupKind::BuildUses,
        ]),
        ["health", "ammunition", "buildUses"]
    );
    assert_eq!(
        serialized_values(&[
            WeaponActionKind::Projectile,
            WeaponActionKind::Thrown,
            WeaponActionKind::Placement,
            WeaponActionKind::Triggered,
        ]),
        ["projectile", "thrown", "placement", "triggered"]
    );
    assert_eq!(
        serialized_values(&[
            MilestoneId::Scattergun,
            MilestoneId::Grenade,
            MilestoneId::Repeater,
            MilestoneId::TripCharge,
            MilestoneId::BoltDriver,
            MilestoneId::RemoteCharge,
            MilestoneId::BreachLauncher,
            MilestoneId::ReinforcedBarricades,
            MilestoneId::ExpandedSupplies,
            MilestoneId::Overpressure,
            MilestoneId::RapidHandling,
        ]),
        [
            "scattergun",
            "grenade",
            "repeater",
            "tripCharge",
            "boltDriver",
            "remoteCharge",
            "breachLauncher",
            "reinforcedBarricades",
            "expandedSupplies",
            "overpressure",
            "rapidHandling",
        ]
    );
    assert_eq!(
        serialized_values(&[MatchEndReason::AllPlayersDown, MatchEndReason::HostEnded,]),
        ["allPlayersDown", "hostEnded"]
    );
    assert_eq!(
        serde_json::to_string(&ConnectionOutcome::NetworkNotSupported).unwrap(),
        "\"network-not-supported\""
    );
    assert!(serde_json::from_str::<WeaponId>("\"laser\"").is_err());
}

#[test]
fn gameplay_event_contract_covers_every_canonical_event_kind() {
    let result = MatchResult {
        reason: MatchEndReason::HostEnded,
        score: 10,
        wave_reached: 1,
        survival_time_ticks: 60,
        enemy_defeats: 1,
    };
    let kinds = vec![
        GameplayEventKind::WeaponFire(WeaponFireEvent {
            player_id: PlayerId::from("player-1"),
            weapon_id: WeaponId::Sidearm,
            projectile_ids: vec![StableId(2)],
        }),
        GameplayEventKind::Damage(DamageEvent {
            source_id: Some(StableId(2)),
            target_id: StableId(3),
            amount: 25,
            remaining_health: 25,
        }),
        GameplayEventKind::Explosion(ExplosionEvent {
            source_id: StableId(4),
            position: Vector2 { x: 0.0, y: 0.0 },
            radius: 2.0,
            damage: 70,
            knockback: 1.0,
            affected_ids: vec![StableId(3)],
        }),
        GameplayEventKind::Pickup(PickupEvent {
            player_id: PlayerId::from("player-1"),
            pickup_id: StableId(5),
            amount: 1,
        }),
        GameplayEventKind::PlacementRejected(PlacementRejectedEvent {
            player_id: PlayerId::from("player-1"),
            weapon_id: WeaponId::Barricade,
            reason: PlacementRejectedReason::Overlap,
        }),
        GameplayEventKind::StructureDestruction(StructureDestructionEvent {
            structure_id: StableId(6),
            source_id: Some(StableId(3)),
        }),
        GameplayEventKind::EnemyDefeat(EnemyDefeatEvent {
            enemy_id: StableId(3),
            player_id: Some(PlayerId::from("player-1")),
            score_awarded: 100,
            momentum_credits_awarded: 0,
        }),
        GameplayEventKind::MilestoneUnlock(MilestoneUnlockEvent {
            milestone_id: MilestoneId::Scattergun,
        }),
        GameplayEventKind::WaveTransition(WaveTransitionEvent {
            wave: 1,
            status: WaveStatus::Active,
        }),
        GameplayEventKind::PlayerDown(PlayerDownEvent {
            player_id: PlayerId::from("player-1"),
            source_id: StableId(3),
        }),
        GameplayEventKind::PlayerRevive(PlayerReviveEvent {
            player_id: PlayerId::from("player-1"),
            reviver_player_id: PlayerId::from("player-2"),
        }),
        GameplayEventKind::MatchEnd(MatchEndEvent { result }),
    ];
    assert_eq!(
        kinds
            .iter()
            .map(|kind| {
                serde_json::to_value(kind).unwrap()["type"]
                    .as_str()
                    .unwrap()
                    .to_owned()
            })
            .collect::<Vec<_>>(),
        [
            "weaponFire",
            "damage",
            "explosion",
            "pickup",
            "placementRejected",
            "structureDestruction",
            "enemyDefeat",
            "milestoneUnlock",
            "waveTransition",
            "playerDown",
            "playerRevive",
            "matchEnd",
        ]
    );
    assert_eq!(
        serde_json::to_value(&kinds[6]).unwrap()["data"]["scoreAwarded"],
        "100"
    );
    assert_eq!(
        serde_json::to_value(&kinds[11]).unwrap()["data"]["result"]["score"],
        "10"
    );
}

#[test]
fn invalid_stale_unauthorized_and_unregistered_inputs_do_not_mutate_state() {
    let mut authority = MatchAuthority::new(14);
    authority.register_player(registration(1)).unwrap();
    authority.register_player(registration(2)).unwrap();
    authority.start().unwrap();
    authority.drain_events();
    let before = authority.snapshot();

    let invalid = player_input(
        "player-1",
        99,
        Vector2 {
            x: f32::NAN,
            y: 0.0,
        },
        Vector2 { x: 1.0, y: 0.0 },
        false,
    );
    assert_eq!(
        authority.queue_input(&InputSourceId::from("source-1"), invalid),
        Err(SimulationError::InvalidVector("movement"))
    );
    assert_eq!(authority.snapshot(), before);

    let invalid_aim = player_input(
        "player-1",
        66,
        Vector2 { x: 0.0, y: 0.0 },
        Vector2 {
            x: f32::INFINITY,
            y: 0.0,
        },
        false,
    );
    assert_eq!(
        authority.queue_input(&InputSourceId::from("source-1"), invalid_aim),
        Err(SimulationError::InvalidVector("aim"))
    );
    assert_eq!(authority.snapshot(), before);

    authority
        .queue_input(
            &InputSourceId::from("source-2"),
            player_input(
                "player-2",
                0,
                Vector2 { x: 0.0, y: 0.0 },
                Vector2 { x: 1.0, y: 0.0 },
                false,
            ),
        )
        .unwrap();
    assert_eq!(authority.snapshot(), before);

    let out_of_range = player_input(
        "player-1",
        88,
        Vector2 { x: 1.01, y: 0.0 },
        Vector2 { x: 1.0, y: 0.0 },
        false,
    );
    assert_eq!(
        authority.queue_input(&InputSourceId::from("source-1"), out_of_range),
        Err(SimulationError::InvalidVector("movement"))
    );
    assert_eq!(authority.snapshot(), before);

    let mismatch = player_input(
        "player-1",
        77,
        Vector2 { x: 0.0, y: 0.0 },
        Vector2 { x: 1.0, y: 0.0 },
        false,
    );
    assert_eq!(
        authority.queue_input(&InputSourceId::from("source-2"), mismatch),
        Err(SimulationError::UnauthorizedInput {
            source_id: InputSourceId::from("source-2"),
            player_id: PlayerId::from("player-1"),
        })
    );
    assert_eq!(authority.snapshot(), before);

    let unregistered = player_input(
        "player-3",
        1,
        Vector2 { x: 0.0, y: 0.0 },
        Vector2 { x: 1.0, y: 0.0 },
        false,
    );
    assert_eq!(
        authority.queue_input(&InputSourceId::from("source-3"), unregistered),
        Err(SimulationError::PlayerNotRegistered(PlayerId::from(
            "player-3"
        )))
    );
    assert_eq!(authority.snapshot(), before);

    let valid = player_input(
        "player-1",
        1,
        Vector2 { x: 0.0, y: 0.0 },
        Vector2 { x: 1.0, y: 0.0 },
        false,
    );
    authority
        .queue_input(&InputSourceId::from("source-1"), valid.clone())
        .unwrap();
    assert_eq!(
        authority.queue_input(&InputSourceId::from("source-1"), valid),
        Err(SimulationError::StaleInput {
            player_id: PlayerId::from("player-1"),
            received: 1,
            last_received: 1,
        })
    );
    assert_eq!(authority.snapshot(), before);
    authority
        .queue_input(
            &InputSourceId::from("source-1"),
            player_input(
                "player-1",
                2,
                Vector2 { x: 0.0, y: 0.0 },
                Vector2 { x: 1.0, y: 0.0 },
                false,
            ),
        )
        .unwrap();
}

#[test]
fn movement_is_normalized_and_clamped_to_the_square_arena() {
    let mut authority = started_authority(3);
    authority
        .queue_input(
            &InputSourceId::from("source-1"),
            player_input(
                "player-1",
                1,
                Vector2 { x: 1.0, y: 1.0 },
                Vector2 { x: 1.0, y: 0.0 },
                false,
            ),
        )
        .unwrap();
    authority.advance_ticks(1).unwrap();
    let position = authority.snapshot().players[0].position;
    assert_eq!(position.x, -1_812.0 / 1_000.0);
    assert_eq!(position.y, -1_812.0 / 1_000.0);

    authority.set_player_for_test(
        &PlayerId::from("player-1"),
        Vector2 { x: 11.54, y: 0.0 },
        100,
    );
    authority
        .queue_input(
            &InputSourceId::from("source-1"),
            player_input(
                "player-1",
                2,
                Vector2 { x: 1.0, y: 0.0 },
                Vector2 { x: 1.0, y: 0.0 },
                false,
            ),
        )
        .unwrap();
    authority.advance_ticks(1).unwrap();
    assert_eq!(authority.snapshot().players[0].position.x, 11.55);
}

#[test]
fn sidearm_cooldown_projectiles_damage_and_defeat_zombies_without_friendly_fire() {
    let mut authority = MatchAuthority::new(21);
    authority.register_player(registration(1)).unwrap();
    authority.register_player(registration(2)).unwrap();
    authority.start().unwrap();
    authority.drain_events();
    authority.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 0.0, y: 0.0 }, 100);
    authority.set_player_for_test(&PlayerId::from("player-2"), Vector2 { x: 5.0, y: 5.0 }, 100);
    let zombie_id =
        authority.spawn_zombie_for_test(Vector2 { x: 2.2, y: 0.0 }, EnemyStatus::Active);
    authority
        .queue_input(
            &InputSourceId::from("source-1"),
            player_input(
                "player-1",
                1,
                Vector2 { x: 0.0, y: 0.0 },
                Vector2 { x: 1.0, y: 0.0 },
                true,
            ),
        )
        .unwrap();

    authority.advance_ticks(18).unwrap();
    let events = authority.drain_events();
    let fire_ticks = events
        .iter()
        .filter_map(|event| {
            matches!(event.kind, GameplayEventKind::WeaponFire(_)).then_some(event.host_tick)
        })
        .collect::<Vec<_>>();
    assert_eq!(fire_ticks, [1, 13]);
    assert_eq!(
        events
            .iter()
            .filter(|event| matches!(
                &event.kind,
                GameplayEventKind::Damage(event) if event.target_id == zombie_id
            ))
            .count(),
        2
    );
    assert!(events.iter().any(|event| matches!(
        &event.kind,
        GameplayEventKind::EnemyDefeat(event) if event.enemy_id == zombie_id
    )));
    let snapshot = authority.snapshot();
    assert!(snapshot.enemies.iter().all(|enemy| enemy.id != zombie_id));
    assert_eq!(snapshot.score, 100);
    assert_eq!(
        snapshot
            .players
            .iter()
            .find(|player| player.player_id == PlayerId::from("player-2"))
            .unwrap()
            .health,
        100
    );
}

#[test]
fn direct_player_projectiles_ignore_other_players() {
    let mut authority = MatchAuthority::new(24);
    authority.register_player(registration(1)).unwrap();
    authority.register_player(registration(2)).unwrap();
    authority.start().unwrap();
    authority.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 0.0, y: 0.0 }, 100);
    authority.set_player_for_test(&PlayerId::from("player-2"), Vector2 { x: 1.0, y: 0.0 }, 100);
    authority
        .queue_input(
            &InputSourceId::from("source-1"),
            player_input(
                "player-1",
                1,
                Vector2 { x: 0.0, y: 0.0 },
                Vector2 { x: 1.0, y: 0.0 },
                true,
            ),
        )
        .unwrap();
    authority.advance_ticks(6).unwrap();
    let player = authority
        .snapshot()
        .players
        .into_iter()
        .find(|player| player.player_id == PlayerId::from("player-2"))
        .unwrap();
    assert_eq!(player.health, 100);
    assert_eq!(player.status, PlayerStatus::Alive);
}

#[test]
fn zombies_pursue_the_nearest_alive_player_with_a_stable_tie_break() {
    let mut authority = MatchAuthority::new(22);
    authority.register_player(registration(1)).unwrap();
    authority.register_player(registration(2)).unwrap();
    authority.start().unwrap();
    authority.drain_events();
    authority.set_player_for_test(
        &PlayerId::from("player-1"),
        Vector2 { x: -2.0, y: 0.0 },
        100,
    );
    authority.set_player_for_test(&PlayerId::from("player-2"), Vector2 { x: 2.0, y: 0.0 }, 100);
    let zombie_id =
        authority.spawn_zombie_for_test(Vector2 { x: 0.0, y: 0.0 }, EnemyStatus::Active);
    authority.advance_ticks(1).unwrap();
    let zombie = authority
        .snapshot()
        .enemies
        .into_iter()
        .find(|enemy| enemy.id == zombie_id)
        .unwrap();
    assert_eq!(zombie.target_player_id, Some(PlayerId::from("player-1")));
    assert_eq!(zombie.position.x, -42.0 / 1_000.0);
}

#[test]
fn zombie_contact_downs_the_last_player_and_ends_the_match() {
    let mut authority = started_authority(23);
    authority.drain_events();
    authority.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 0.0, y: 0.0 }, 20);
    let zombie_id =
        authority.spawn_zombie_for_test(Vector2 { x: 1.0, y: 0.0 }, EnemyStatus::Active);
    let output = authority.step_ticks(4).unwrap();
    let snapshot = authority.snapshot();
    assert_eq!(snapshot.phase, MatchPhase::Results);
    assert_eq!(snapshot.players[0].status, PlayerStatus::Downed);
    assert_eq!(snapshot.players[0].health, 0);
    assert_eq!(
        snapshot.result.as_ref().unwrap().reason,
        MatchEndReason::AllPlayersDown
    );
    let event_kinds = output
        .events
        .iter()
        .filter_map(|event| match &event.kind {
            GameplayEventKind::Damage(event) if event.source_id == Some(zombie_id) => {
                Some("damage")
            }
            GameplayEventKind::PlayerDown(event) if event.source_id == zombie_id => Some("down"),
            GameplayEventKind::MatchEnd(_) => Some("end"),
            _ => None,
        })
        .collect::<Vec<_>>();
    assert_eq!(event_kinds, ["damage", "down", "end"]);
    assert!(output
        .events
        .iter()
        .filter(|event| matches!(
            event.kind,
            GameplayEventKind::Damage(_)
                | GameplayEventKind::PlayerDown(_)
                | GameplayEventKind::MatchEnd(_)
        ))
        .all(|event| event.host_tick == 3));
}

#[test]
fn wave_one_spawning_is_seeded_readable_and_zombies_only() {
    let mut first = started_authority(500);
    let mut second = started_authority(500);
    let first_output = first.step_ticks(166).unwrap();
    let second_output = second.step_ticks(166).unwrap();
    assert_eq!(first_output, second_output);
    assert_eq!(first.snapshot(), second.snapshot());

    let snapshot = first.snapshot();
    assert_eq!(snapshot.wave.number, 1);
    assert_eq!(snapshot.wave.remaining_to_spawn, 0);
    assert_eq!(snapshot.wave.status, WaveStatus::Active);
    assert_eq!(snapshot.enemies.len(), 4);
    assert!(snapshot
        .enemies
        .iter()
        .all(|enemy| enemy.kind == EnemyKind::Zombie && enemy.status == EnemyStatus::Active));

    let mut warning = started_authority(500);
    warning.advance_ticks(1).unwrap();
    let enemy = &warning.snapshot().enemies[0];
    assert_eq!(enemy.status, EnemyStatus::Spawning);
    assert_eq!(enemy.activation_tick, 31);
}

#[test]
fn identical_seed_registration_and_inputs_replay_exactly() {
    let mut first = MatchAuthority::new(77);
    let mut second = MatchAuthority::new(77);
    for index in 1..=2 {
        let expected = first.register_player(registration(index)).unwrap();
        assert_eq!(
            second.register_player(registration(index)).unwrap(),
            expected
        );
    }
    first.start().unwrap();
    second.start().unwrap();
    for authority in [&mut first, &mut second] {
        authority
            .queue_input(
                &InputSourceId::from("source-1"),
                player_input(
                    "player-1",
                    1,
                    Vector2 { x: 0.4, y: -0.8 },
                    Vector2 { x: 1.0, y: 0.0 },
                    true,
                ),
            )
            .unwrap();
        authority
            .queue_input(
                &InputSourceId::from("source-2"),
                player_input(
                    "player-2",
                    1,
                    Vector2 { x: -1.0, y: 0.0 },
                    Vector2 { x: 0.0, y: 1.0 },
                    false,
                ),
            )
            .unwrap();
    }
    assert_eq!(
        first.step_ticks(30).unwrap(),
        second.step_ticks(30).unwrap()
    );
    assert_eq!(first.snapshot(), second.snapshot());

    let different = MatchAuthority::new(78).snapshot();
    assert_ne!(first.snapshot().run_seed, different.run_seed);
    assert_ne!(first.snapshot().match_id, different.match_id);
}

#[test]
fn pause_end_and_restart_preserve_players_but_create_a_new_run() {
    let mut authority = started_authority(90);
    authority.advance_ticks(3).unwrap();
    let first_run = authority.snapshot();
    let first_player_id = first_run.players[0].id;
    authority.pause().unwrap();
    let paused = authority.snapshot();
    assert_eq!(paused.phase, MatchPhase::Paused);
    assert!(matches!(
        authority.advance_ticks(1),
        Err(SimulationError::InvalidPhase { .. })
    ));
    assert_eq!(authority.snapshot(), paused);
    authority.resume().unwrap();
    authority.advance_ticks(1).unwrap();
    authority.end().unwrap();
    assert_eq!(authority.snapshot().phase, MatchPhase::Results);
    authority.restart().unwrap();

    let restarted = authority.snapshot();
    assert_eq!(restarted.phase, MatchPhase::Lobby);
    assert_eq!(restarted.host_tick, 0);
    assert_eq!(restarted.snapshot_sequence, 0);
    assert_eq!(restarted.score, 0);
    assert_eq!(restarted.run_progress, RunProgress::default());
    assert_eq!(restarted.players.len(), 1);
    assert_eq!(restarted.players[0].id, first_player_id);
    assert_ne!(restarted.run_seed, first_run.run_seed);
    assert_ne!(restarted.match_id, first_run.match_id);

    authority.start().unwrap();
    let output = authority.step_ticks(3).unwrap();
    assert_eq!(output.publications.len(), 1);
    assert_eq!(output.publications[0].snapshot_sequence, 1);
}

#[test]
fn snapshots_publish_exactly_every_three_ticks_and_inspection_is_pure() {
    let mut authority = started_authority(100);
    let first = authority.snapshot();
    let second = authority.snapshot();
    assert_eq!(first.snapshot_sequence, 0);
    assert_eq!(first, second);

    let output = authority.step_ticks(7).unwrap();
    assert_eq!(
        output
            .publications
            .iter()
            .map(|snapshot| (snapshot.host_tick, snapshot.snapshot_sequence))
            .collect::<Vec<_>>(),
        [(3, 1), (6, 2)]
    );
    let inspected = authority.snapshot();
    assert_eq!(inspected.host_tick, 7);
    assert_eq!(inspected.snapshot_sequence, 2);
    assert_eq!(authority.snapshot().snapshot_sequence, 2);
}

#[test]
fn authority_has_no_online_fighter_admission_cap_at_sixteen() {
    let mut authority = MatchAuthority::new(33);
    for index in 1..=17 {
        authority.register_player(registration(index)).unwrap();
    }
    assert_eq!(authority.snapshot().players.len(), 17);
    authority.start().unwrap();
    assert_eq!(authority.snapshot().players.len(), 17);
}

#[test]
fn registered_players_can_be_removed_without_disturbing_remaining_authority_state() {
    let mut authority = MatchAuthority::new(34);
    for index in 1..=3 {
        authority.register_player(registration(index)).unwrap();
    }
    authority
        .remove_player(&PlayerId::from("player-2"))
        .unwrap();
    assert_eq!(
        authority
            .snapshot()
            .players
            .iter()
            .map(|player| player.player_id.clone())
            .collect::<Vec<_>>(),
        [PlayerId::from("player-1"), PlayerId::from("player-3")]
    );
    authority.start().unwrap();
    authority
        .remove_player(&PlayerId::from("player-3"))
        .unwrap();
    authority.advance_ticks(3).unwrap();
    let snapshot = authority.snapshot();
    assert_eq!(snapshot.phase, MatchPhase::Running);
    assert_eq!(snapshot.players.len(), 1);
    assert_eq!(snapshot.players[0].player_id, PlayerId::from("player-1"));
}

#[test]
fn snapshots_expose_all_centralized_weapon_definitions_in_contract_order() {
    let snapshot = MatchAuthority::new(1).snapshot();
    assert_eq!(snapshot.weapon_definitions.len(), 10);
    assert_eq!(
        snapshot
            .weapon_definitions
            .iter()
            .map(|definition| definition.id)
            .collect::<Vec<_>>(),
        WeaponId::ALL
    );
    let sidearm = &snapshot.weapon_definitions[0];
    assert!(sidearm.starting_unlocked);
    assert!(sidearm.unlimited_ammo);
    assert_eq!(sidearm.cooldown_ticks, 12);
    assert_eq!(sidearm.damage, 25);
}
