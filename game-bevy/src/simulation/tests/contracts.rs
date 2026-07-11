use std::fmt::Debug;

use serde::{de::DeserializeOwned, Deserialize, Serialize};
use serde_json::{json, Value};

use crate::simulation::*;

use super::support::*;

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

fn assert_bincode_round_trip<T>(value: &T)
where
    T: Debug + DeserializeOwned + PartialEq + Serialize,
{
    let config = bincode::config::standard();
    let encoded = bincode::serde::encode_to_vec(value, config).unwrap();
    let (decoded, bytes_read): (T, usize) =
        bincode::serde::decode_from_slice(&encoded, config).unwrap();
    assert_eq!(&decoded, value);
    assert_eq!(bytes_read, encoded.len());
}

fn assert_json_round_trip<T>(value: &T)
where
    T: Debug + DeserializeOwned + PartialEq + Serialize,
{
    let encoded = serde_json::to_string(value).unwrap();
    let decoded: T = serde_json::from_str(&encoded).unwrap();
    assert_eq!(&decoded, value);
}

fn canonical_event_kinds() -> Vec<GameplayEventKind> {
    let result = MatchResult {
        reason: MatchEndReason::HostEnded,
        score: 10,
        wave_reached: 1,
        survival_time_ticks: 60,
        enemy_defeats: 1,
    };
    vec![
        GameplayEventKind::WeaponFire(WeaponFireEvent {
            player_id: PlayerId::from("player-1"),
            weapon_id: WeaponId::Sidearm,
            spawned_entity_ids: vec![StableId(2)],
        }),
        GameplayEventKind::Damage(DamageEvent {
            source_id: Some(StableId(2)),
            source_player_id: Some(PlayerId::from("player-1")),
            target_id: StableId(3),
            amount: 25,
            remaining_health: 25,
        }),
        GameplayEventKind::Explosion(ExplosionEvent {
            source_id: StableId(4),
            owner_player_id: Some(PlayerId::from("player-1")),
            position: Vector2 { x: 0.0, y: 0.0 },
            radius: 2.0,
            damage: 70,
            knockback: 1.0,
            affected_ids: vec![StableId(3)],
        }),
        GameplayEventKind::Pickup(PickupEvent {
            player_id: PlayerId::from("player-1"),
            pickup_id: StableId(5),
            weapon_id: Some(WeaponId::Barricade),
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
            restored_health: 35,
        }),
        GameplayEventKind::MatchEnd(MatchEndEvent { result }),
    ]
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
    assert_eq!(snapshot_json["players"][0]["id"], "11");
    assert_eq!(
        snapshot_json["lastAppliedInputs"][0]["sequence"],
        ABOVE_JAVASCRIPT_SAFE_INTEGER.to_string()
    );
    assert_eq!(snapshot_json["enemies"][0]["id"], "12");
    assert_eq!(snapshot_json["enemies"][0]["activationTick"], "31");

    let event_json = serde_json::to_value(&output.events[0]).unwrap();
    assert_eq!(event_json["eventId"], "1");
    assert_eq!(event_json["hostTick"], "0");
}

#[test]
fn non_human_readable_serialization_keeps_native_u64_values() {
    const VALUE: u64 = 9_007_199_254_740_993;

    #[derive(Debug, Deserialize, PartialEq, Serialize)]
    struct WireOption(#[serde(with = "crate::simulation::wire_u64::option")] Option<u64>);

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
fn complete_public_contracts_round_trip_through_binary_serialization() {
    let input = player_input(
        "player-1",
        9_007_199_254_740_993,
        Vector2 { x: 0.5, y: -0.25 },
        Vector2 { x: 1.0, y: 0.0 },
        true,
    );
    let mut authority = started_authority(501);
    authority
        .queue_input(&InputSourceId::from("source-1"), input.clone())
        .unwrap();
    let output = authority.step_ticks(3).unwrap();
    let snapshot = output.publications[0].clone();
    let event = output
        .events
        .iter()
        .find(|event| matches!(event.kind, GameplayEventKind::WeaponFire(_)))
        .unwrap()
        .clone();

    assert_bincode_round_trip(&input);
    assert_bincode_round_trip(&snapshot);
    assert_bincode_round_trip(&event);
    assert_bincode_round_trip(&output);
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
            "actorBlocked",
            "spawnFootprint",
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
        serialized_values(&ProjectileKind::ALL),
        [
            "sidearmRound",
            "scattergunPellet",
            "grenade",
            "repeaterRound",
            "bolt",
            "breachRound",
            "spit",
        ]
    );
    assert_eq!(
        serialized_values(&ChargeTrigger::ALL),
        ["enemyProximity", "remote"]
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
        serialized_values(&[
            MatchEndReason::AllPlayersDown,
            MatchEndReason::NoPlayersRemaining,
            MatchEndReason::HostEnded,
        ]),
        ["allPlayersDown", "noPlayersRemaining", "hostEnded"]
    );
    assert_eq!(
        serde_json::to_string(&ConnectionOutcome::NetworkNotSupported).unwrap(),
        "\"network-not-supported\""
    );
    assert!(serde_json::from_str::<WeaponId>("\"laser\"").is_err());
    assert!(serde_json::from_str::<ProjectileKind>("\"legacyRound\"").is_err());
}

#[test]
fn projectile_and_charge_state_are_direct_strict_and_round_trip_in_json_and_binary() {
    let mut authority = started_authority(1_090);
    authority.disable_waves_for_test();
    authority.grant_milestone_for_test(MilestoneId::TripCharge);
    authority.grant_milestone_for_test(MilestoneId::Grenade);
    authority.drain_events();
    authority.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 5.0, y: 0.0 }, 100);
    authority
        .queue_input(
            &InputSourceId::from("source-1"),
            player_input_with_switch(
                "player-1",
                1,
                Vector2 { x: 0.0, y: 0.0 },
                Vector2 { x: 1.0, y: 0.0 },
                true,
                WeaponSwitchIntent::TripCharge,
            ),
        )
        .unwrap();
    authority.advance_ticks(1).unwrap();
    authority
        .queue_input(
            &InputSourceId::from("source-1"),
            player_input_with_switch(
                "player-1",
                2,
                Vector2 { x: 0.0, y: 0.0 },
                Vector2 { x: 1.0, y: 0.0 },
                true,
                WeaponSwitchIntent::Grenade,
            ),
        )
        .unwrap();
    authority.advance_ticks(1).unwrap();
    let snapshot = authority.snapshot();
    let encoded = serde_json::to_value(&snapshot).unwrap();
    let grenade = encoded["projectiles"]
        .as_array()
        .unwrap()
        .iter()
        .find(|projectile| projectile["projectileKind"] == "grenade")
        .unwrap();
    assert_eq!(grenade["ownerPlayerId"], "player-1");
    assert!(grenade["ownerEnemyId"].is_null());
    assert_eq!(grenade["weaponId"], "grenade");
    assert_eq!(grenade["fuseTicksRemaining"], 44);
    assert_eq!(grenade["penetratesEnemies"], false);
    assert_eq!(grenade["stopped"], false);
    let charge = encoded["arenaObjects"]
        .as_array()
        .unwrap()
        .iter()
        .find(|object| object["kind"] == "tripCharge")
        .unwrap();
    assert_eq!(charge["chargeTrigger"], "enemyProximity");
    assert_eq!(charge["triggerRadius"], 1.25);
    assert_json_round_trip(&snapshot);
    assert_bincode_round_trip(&snapshot);

    let mut unknown_projectile = encoded;
    unknown_projectile["projectiles"][0]["projectileKind"] = json!("legacyRound");
    assert!(serde_json::from_value::<GameplaySnapshot>(unknown_projectile).is_err());
}

#[test]
fn gameplay_event_contract_covers_every_canonical_event_kind() {
    let kinds = canonical_event_kinds();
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

    for (index, kind) in kinds.into_iter().enumerate() {
        let event = GameplayEvent {
            event_id: EventId(index as u64 + 1),
            host_tick: index as u64,
            kind,
        };
        assert_eq!(
            serde_json::from_value::<GameplayEvent>(serde_json::to_value(&event).unwrap()).unwrap(),
            event
        );
        assert_bincode_round_trip(&event);
    }
}

#[test]
fn complete_step_output_round_trips_through_json_with_every_event_shape() {
    let authority = started_authority(502);
    let events = canonical_event_kinds()
        .into_iter()
        .enumerate()
        .map(|(index, kind)| GameplayEvent {
            event_id: EventId(index as u64 + 1),
            host_tick: 9_007_199_254_740_993 + index as u64,
            kind,
        })
        .collect();
    let output = StepOutput {
        publications: vec![authority.snapshot()],
        events,
    };

    assert_json_round_trip(&output);
    let encoded = serde_json::to_value(&output).unwrap();
    for event in encoded["events"].as_array().unwrap() {
        let kind = event["kind"].as_object().unwrap();
        assert_eq!(kind.len(), 2);
        assert!(kind["type"].is_string());
        assert!(kind["data"].is_object());
    }
    assert_eq!(encoded["events"][0]["eventId"], "1");
    assert_eq!(encoded["events"][0]["hostTick"], "9007199254740993");

    let mut with_unknown = encoded;
    with_unknown
        .as_object_mut()
        .unwrap()
        .insert("legacyOutput".to_owned(), Value::Null);
    assert!(serde_json::from_value::<StepOutput>(with_unknown).is_err());
}
