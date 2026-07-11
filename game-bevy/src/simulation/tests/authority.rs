use crate::simulation::*;

use super::support::*;

#[test]
fn invalid_stale_unauthorized_and_unregistered_inputs_do_not_mutate_state() {
    let mut authority = MatchAuthority::new(14);
    authority.register_player(registration(1)).unwrap();
    authority.register_player(registration(2)).unwrap();
    authority.start().unwrap();
    authority.drain_events();
    let before = authority.snapshot();
    let initial_position = before
        .players
        .iter()
        .find(|player| player.player_id == PlayerId::from("player-1"))
        .unwrap()
        .position;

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

    authority.advance_ticks(1).unwrap();
    let after_rejections = authority.snapshot();
    let player = after_rejections
        .players
        .iter()
        .find(|player| player.player_id == PlayerId::from("player-1"))
        .unwrap();
    assert_eq!(player.position, initial_position);
    assert!(after_rejections
        .last_applied_inputs
        .iter()
        .all(|acknowledgement| acknowledgement.player_id != PlayerId::from("player-1")));

    authority
        .queue_input(
            &InputSourceId::from("source-1"),
            player_input(
                "player-1",
                1,
                Vector2 { x: 1.0, y: 0.0 },
                Vector2 { x: 1.0, y: 0.0 },
                false,
            ),
        )
        .unwrap();
    authority.advance_ticks(1).unwrap();
    let after_valid = authority.snapshot();
    let player = after_valid
        .players
        .iter()
        .find(|player| player.player_id == PlayerId::from("player-1"))
        .unwrap();
    assert_eq!(player.position.x, -1_785.0 / 1_000.0);
    assert_eq!(
        after_valid.last_applied_inputs[0],
        AppliedInputSequence {
            player_id: PlayerId::from("player-1"),
            sequence: 1,
        }
    );

    assert_eq!(
        authority.queue_input(
            &InputSourceId::from("source-1"),
            player_input(
                "player-1",
                1,
                Vector2 { x: -1.0, y: 0.0 },
                Vector2 { x: -1.0, y: 0.0 },
                false,
            ),
        ),
        Err(SimulationError::StaleInput {
            player_id: PlayerId::from("player-1"),
            received: 1,
            last_received: 1,
        })
    );
    authority.advance_ticks(1).unwrap();
    let after_stale = authority.snapshot();
    let player = after_stale
        .players
        .iter()
        .find(|player| player.player_id == PlayerId::from("player-1"))
        .unwrap();
    assert_eq!(player.position.x, -1_695.0 / 1_000.0);
    assert_eq!(after_stale.last_applied_inputs[0].sequence, 1);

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
    authority.advance_ticks(1).unwrap();
    let after_next_valid = authority.snapshot();
    let player = after_next_valid
        .players
        .iter()
        .find(|player| player.player_id == PlayerId::from("player-1"))
        .unwrap();
    assert_eq!(player.position.x, -1_695.0 / 1_000.0);
    assert_eq!(after_next_valid.last_applied_inputs[0].sequence, 2);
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
    assert_eq!(output.publications.len(), 2);
    assert_eq!(output.publications[0].match_id, first_run.match_id);
    assert_eq!(output.publications[1].match_id, restarted.match_id);
    assert_eq!(output.publications[1].snapshot_sequence, 1);
    assert!(output
        .events
        .windows(2)
        .all(|events| events[0].event_id < events[1].event_id));
    assert!(matches!(
        output.events.as_slice(),
        [
            GameplayEvent {
                event_id: EventId(1),
                kind: GameplayEventKind::WaveTransition(_),
                ..
            },
            GameplayEvent {
                event_id: EventId(2),
                kind: GameplayEventKind::MatchEnd(_),
                ..
            },
            GameplayEvent {
                event_id: EventId(3),
                kind: GameplayEventKind::WaveTransition(_),
                ..
            }
        ]
    ));
}

#[test]
fn rejected_public_commands_preserve_pending_output_and_authority_state() {
    use crate::simulation::limits::MAX_WEB_STEP_TICKS;

    let mut authority = started_authority(9_010);
    let before = authority.snapshot();
    assert!(matches!(
        authority.start(),
        Err(SimulationError::InvalidPhase { .. })
    ));
    assert_eq!(authority.snapshot(), before);
    let output = authority.drain_output();
    assert!(matches!(
        output.events.as_slice(),
        [GameplayEvent {
            event_id: EventId(1),
            kind: GameplayEventKind::WaveTransition(_),
            ..
        }]
    ));
    assert_eq!(authority.drain_output(), StepOutput::default());

    assert_eq!(
        authority.step_ticks(MAX_WEB_STEP_TICKS + 1),
        Err(SimulationError::StepLimitExceeded(MAX_WEB_STEP_TICKS + 1))
    );
    assert_eq!(authority.snapshot(), before);
    assert_eq!(authority.drain_output(), StepOutput::default());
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

    let next = authority.step_ticks(2).unwrap();
    assert_eq!(
        next.publications
            .iter()
            .map(|snapshot| (snapshot.host_tick, snapshot.snapshot_sequence))
            .collect::<Vec<_>>(),
        [(9, 3)]
    );
    assert!(authority.step_ticks(0).unwrap().publications.is_empty());
}

#[test]
fn authority_has_no_player_admission_cap_beyond_one_hundred() {
    let mut authority = MatchAuthority::new(33);
    for index in 1..=101 {
        authority.register_player(registration(index)).unwrap();
    }
    assert_eq!(authority.snapshot().players.len(), 101);
    authority.start().unwrap();
    let snapshot = authority.snapshot();
    assert_eq!(snapshot.players.len(), 101);
    assert_ne!(snapshot.players[0].position, snapshot.players[100].position);
    authority
        .queue_input(
            &InputSourceId::from("source-101"),
            player_input(
                "player-101",
                1,
                Vector2 { x: 1.0, y: 0.0 },
                Vector2 { x: 1.0, y: 0.0 },
                false,
            ),
        )
        .unwrap();
    authority.advance_ticks(1).unwrap();
    assert_ne!(
        authority.snapshot().players[100].position,
        snapshot.players[100].position
    );
}

#[test]
fn full_input_queue_rejects_before_sequence_mutation() {
    use crate::simulation::limits::MAX_QUEUED_INPUTS_PER_PLAYER;

    let mut authority = started_authority(331);
    for sequence in 1..=MAX_QUEUED_INPUTS_PER_PLAYER as u64 {
        authority
            .queue_input(
                &InputSourceId::from("source-1"),
                player_input(
                    "player-1",
                    sequence,
                    Vector2 { x: 0.0, y: 0.0 },
                    Vector2 { x: 1.0, y: 0.0 },
                    false,
                ),
            )
            .unwrap();
    }
    let rejected_sequence = MAX_QUEUED_INPUTS_PER_PLAYER as u64 + 1;
    assert_eq!(
        authority.queue_input(
            &InputSourceId::from("source-1"),
            player_input(
                "player-1",
                rejected_sequence,
                Vector2 { x: 0.0, y: 0.0 },
                Vector2 { x: 1.0, y: 0.0 },
                false,
            ),
        ),
        Err(SimulationError::InputQueueFull(PlayerId::from("player-1")))
    );
    authority.advance_ticks(1).unwrap();
    assert_eq!(
        authority.snapshot().last_applied_inputs[0].sequence,
        MAX_QUEUED_INPUTS_PER_PLAYER as u64
    );
    authority
        .queue_input(
            &InputSourceId::from("source-1"),
            player_input(
                "player-1",
                rejected_sequence,
                Vector2 { x: 0.0, y: 0.0 },
                Vector2 { x: 1.0, y: 0.0 },
                false,
            ),
        )
        .unwrap();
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
    assert_eq!(authority.snapshot().phase, MatchPhase::Lobby);
    assert!(authority.drain_events().is_empty());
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
fn removing_a_targeted_player_clears_enemy_targets_before_the_next_snapshot() {
    let mut authority = MatchAuthority::new(35);
    authority.register_player(registration(1)).unwrap();
    authority.register_player(registration(2)).unwrap();
    authority.start().unwrap();
    authority.drain_events();
    authority.set_player_for_test(&PlayerId::from("player-1"), Vector2 { x: 5.0, y: 0.0 }, 100);
    authority.set_player_for_test(&PlayerId::from("player-2"), Vector2 { x: 0.0, y: 0.0 }, 100);
    let zombie_id =
        authority.spawn_zombie_for_test(Vector2 { x: 2.0, y: 0.0 }, EnemyStatus::Active);
    authority.advance_ticks(1).unwrap();
    assert_eq!(
        authority
            .snapshot()
            .enemies
            .iter()
            .find(|enemy| enemy.id == zombie_id)
            .unwrap()
            .target_player_id,
        Some(PlayerId::from("player-2"))
    );

    authority
        .remove_player(&PlayerId::from("player-2"))
        .unwrap();
    let snapshot = authority.snapshot();
    assert_eq!(snapshot.phase, MatchPhase::Running);
    assert_eq!(
        snapshot
            .enemies
            .iter()
            .find(|enemy| enemy.id == zombie_id)
            .unwrap()
            .target_player_id,
        None
    );
}

#[test]
fn removing_the_final_player_ends_running_and_paused_matches_immediately() {
    for paused in [false, true] {
        let mut authority = started_authority(if paused { 37 } else { 36 });
        authority.drain_events();
        if paused {
            authority.pause().unwrap();
        }

        authority
            .remove_player(&PlayerId::from("player-1"))
            .unwrap();
        let snapshot = authority.snapshot();
        assert_eq!(snapshot.phase, MatchPhase::Results);
        assert!(snapshot.players.is_empty());
        assert_eq!(
            snapshot.result.as_ref().unwrap().reason,
            MatchEndReason::NoPlayersRemaining
        );

        let events = authority.drain_events();
        assert_eq!(events.len(), 1);
        assert_eq!(events[0].host_tick, 0);
        assert!(matches!(
            &events[0].kind,
            GameplayEventKind::MatchEnd(MatchEndEvent { result })
                if result.reason == MatchEndReason::NoPlayersRemaining
        ));
    }
}
