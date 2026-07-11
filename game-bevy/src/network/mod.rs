use std::{collections::BTreeSet, fmt};

use serde::{Deserialize, Serialize};

use crate::simulation::{
    limits::{
        ACTIVE_BUILD_OBJECTS_MAXIMUM, MAX_ACTIVE_ENEMIES, MAX_ACTIVE_PICKUPS,
        MAX_ACTIVE_PROJECTILES, MAX_BINARY_INPUT_BYTES, MAX_BINARY_STATE_BYTES,
    },
    ArenaObjectStatus, GameplaySnapshot, PlayerInput, StableId, Vector2,
};

pub const CONTROL_CHANNEL_LABEL: &str = "bh-control-v1";
pub const STATE_CHANNEL_LABEL: &str = "bh-state-v1";
pub const STATE_CHANNEL_ORDERED: bool = false;
pub const STATE_CHANNEL_MAX_RETRANSMITS: u16 = 0;
pub const CONNECTION_DEADLINE_SECONDS: u16 = 20;
pub const CLOUDFLARE_STUN_URL: &str = "stun:stun.cloudflare.com:3478";

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum StatePacketKind {
    Input,
    Snapshot,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum CodecError {
    PayloadTooLarge {
        maximum: usize,
        actual: usize,
    },
    Decode,
    Encode,
    WrongPacketKind {
        expected: StatePacketKind,
        actual: StatePacketKind,
    },
    InvalidPayload,
}

impl fmt::Display for CodecError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::PayloadTooLarge { maximum, actual } => {
                write!(formatter, "payload is {actual} bytes; maximum is {maximum}")
            }
            Self::Decode => formatter.write_str("payload could not be decoded"),
            Self::Encode => formatter.write_str("payload could not be encoded"),
            Self::WrongPacketKind { expected, actual } => {
                write!(
                    formatter,
                    "expected {expected:?} packet, received {actual:?}"
                )
            }
            Self::InvalidPayload => formatter.write_str("payload contains invalid values"),
        }
    }
}

impl std::error::Error for CodecError {}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
enum StatePacket {
    Input(PlayerInput),
    Snapshot(Box<GameplaySnapshot>),
}

impl StatePacket {
    fn kind(&self) -> StatePacketKind {
        match self {
            Self::Input(_) => StatePacketKind::Input,
            Self::Snapshot(_) => StatePacketKind::Snapshot,
        }
    }
}

pub fn encode_player_input(input: &PlayerInput) -> Result<Vec<u8>, CodecError> {
    validate_input(input)?;
    encode_packet(StatePacket::Input(input.clone()), MAX_BINARY_INPUT_BYTES)
}

pub fn decode_player_input(bytes: &[u8]) -> Result<PlayerInput, CodecError> {
    let packet = decode_packet::<MAX_BINARY_INPUT_BYTES>(bytes)?;
    let actual = packet.kind();
    let StatePacket::Input(input) = packet else {
        return Err(CodecError::WrongPacketKind {
            expected: StatePacketKind::Input,
            actual,
        });
    };
    validate_input(&input)?;
    Ok(input)
}

pub fn encode_gameplay_snapshot(snapshot: &GameplaySnapshot) -> Result<Vec<u8>, CodecError> {
    validate_snapshot(snapshot)?;
    encode_packet(
        StatePacket::Snapshot(Box::new(snapshot.clone())),
        MAX_BINARY_STATE_BYTES,
    )
}

pub fn decode_gameplay_snapshot(bytes: &[u8]) -> Result<GameplaySnapshot, CodecError> {
    let packet = decode_packet::<MAX_BINARY_STATE_BYTES>(bytes)?;
    let actual = packet.kind();
    let StatePacket::Snapshot(snapshot) = packet else {
        return Err(CodecError::WrongPacketKind {
            expected: StatePacketKind::Snapshot,
            actual,
        });
    };
    validate_snapshot(&snapshot)?;
    Ok(*snapshot)
}

fn encode_packet(packet: StatePacket, maximum: usize) -> Result<Vec<u8>, CodecError> {
    let encoded = bincode::serde::encode_to_vec(packet, bincode::config::standard())
        .map_err(|_| CodecError::Encode)?;
    ensure_size(encoded.len(), maximum)?;
    Ok(encoded)
}

fn decode_packet<const LIMIT: usize>(bytes: &[u8]) -> Result<StatePacket, CodecError> {
    ensure_size(bytes.len(), LIMIT)?;
    let (packet, read): (StatePacket, usize) =
        bincode::serde::decode_from_slice(bytes, bincode::config::standard().with_limit::<LIMIT>())
            .map_err(|_| CodecError::Decode)?;
    if read != bytes.len() {
        return Err(CodecError::Decode);
    }
    Ok(packet)
}

fn ensure_size(actual: usize, maximum: usize) -> Result<(), CodecError> {
    if actual > maximum {
        Err(CodecError::PayloadTooLarge { maximum, actual })
    } else {
        Ok(())
    }
}

fn validate_input(input: &PlayerInput) -> Result<(), CodecError> {
    crate::simulation::validate_identifier(&input.player_id.0, "playerId")
        .map_err(|_| CodecError::InvalidPayload)?;
    crate::simulation::validate_vector(input.movement, "movement")
        .map_err(|_| CodecError::InvalidPayload)?;
    crate::simulation::validate_vector(input.aim, "aim").map_err(|_| CodecError::InvalidPayload)
}

fn validate_snapshot(snapshot: &GameplaySnapshot) -> Result<(), CodecError> {
    crate::simulation::validate_identifier(&snapshot.match_id.0, "matchId")
        .map_err(|_| CodecError::InvalidPayload)?;
    if snapshot.projectiles.len() > MAX_ACTIVE_PROJECTILES
        || snapshot.pickups.len() > MAX_ACTIVE_PICKUPS
        || snapshot
            .arena_objects
            .iter()
            .filter(|object| object.player_built && object.status == ArenaObjectStatus::Active)
            .count()
            > ACTIVE_BUILD_OBJECTS_MAXIMUM
        || snapshot.enemies.len() > MAX_ACTIVE_ENEMIES
    {
        return Err(CodecError::InvalidPayload);
    }

    let mut stable_ids = BTreeSet::new();
    for acknowledgement in &snapshot.last_applied_inputs {
        validate_public_id(&acknowledgement.player_id.0)?;
    }
    for definition in &snapshot.weapon_definitions {
        validate_nonnegative_finite(definition.projectile_speed_per_second)?;
        validate_optional_nonnegative_finite(definition.explosion_radius)?;
        validate_optional_nonnegative_finite(definition.explosion_knockback)?;
        validate_optional_nonnegative_finite(definition.trigger_radius)?;
    }
    for player in &snapshot.players {
        validate_stable_id(player.id, &mut stable_ids)?;
        validate_public_id(&player.player_id.0)?;
        validate_finite(player.position)?;
        crate::simulation::validate_vector(player.aim, "aim")
            .map_err(|_| CodecError::InvalidPayload)?;
        if player.health > player.maximum_health {
            return Err(CodecError::InvalidPayload);
        }
        if let Some(revive) = &player.revive {
            if let Some(reviver) = &revive.reviver_player_id {
                validate_public_id(&reviver.0)?;
            }
            if revive.progress_ticks > revive.required_ticks {
                return Err(CodecError::InvalidPayload);
            }
        }
    }
    for enemy in &snapshot.enemies {
        validate_stable_id(enemy.id, &mut stable_ids)?;
        validate_finite(enemy.position)?;
        if enemy.health > enemy.maximum_health {
            return Err(CodecError::InvalidPayload);
        }
        if let Some(target) = &enemy.target_player_id {
            validate_public_id(&target.0)?;
        }
    }
    for projectile in &snapshot.projectiles {
        validate_stable_id(projectile.id, &mut stable_ids)?;
        validate_finite(projectile.position)?;
        validate_finite(projectile.velocity)?;
        if let Some(owner) = &projectile.owner_player_id {
            validate_public_id(&owner.0)?;
        }
        if projectile.owner_enemy_id.is_some_and(|id| id.0 == 0) {
            return Err(CodecError::InvalidPayload);
        }
    }
    for pickup in &snapshot.pickups {
        validate_stable_id(pickup.id, &mut stable_ids)?;
        validate_finite(pickup.position)?;
    }
    for object in &snapshot.arena_objects {
        validate_stable_id(object.id, &mut stable_ids)?;
        validate_finite(object.position)?;
        validate_nonnegative_finite(object.half_extents.x)?;
        validate_nonnegative_finite(object.half_extents.y)?;
        if object.orientation_steps > 7
            || matches!((object.health, object.maximum_health), (Some(a), Some(b)) if a > b)
        {
            return Err(CodecError::InvalidPayload);
        }
        if let Some(endpoints) = object.endpoints {
            validate_finite(endpoints[0])?;
            validate_finite(endpoints[1])?;
        }
        validate_optional_nonnegative_finite(object.trigger_radius)?;
        if let Some(owner) = &object.owner_player_id {
            validate_public_id(&owner.0)?;
        }
    }
    crate::simulation::validate_snapshot_semantics(snapshot).map_err(|_| CodecError::InvalidPayload)
}

fn validate_public_id(value: &str) -> Result<(), CodecError> {
    crate::simulation::validate_identifier(value, "id").map_err(|_| CodecError::InvalidPayload)
}

fn validate_stable_id(id: StableId, ids: &mut BTreeSet<StableId>) -> Result<(), CodecError> {
    if id.0 == 0 || !ids.insert(id) {
        Err(CodecError::InvalidPayload)
    } else {
        Ok(())
    }
}

fn validate_finite(vector: Vector2) -> Result<(), CodecError> {
    if vector.x.is_finite() && vector.y.is_finite() {
        Ok(())
    } else {
        Err(CodecError::InvalidPayload)
    }
}

fn validate_nonnegative_finite(value: f32) -> Result<(), CodecError> {
    if value.is_finite() && value >= 0.0 {
        Ok(())
    } else {
        Err(CodecError::InvalidPayload)
    }
}

fn validate_optional_nonnegative_finite(value: Option<f32>) -> Result<(), CodecError> {
    value.map_or(Ok(()), validate_nonnegative_finite)
}

#[cfg(test)]
mod tests {
    use crate::simulation::{
        AppliedInputSequence, ArenaObjectKind, ChargeTrigger, EnemyKind, EnemyStatus,
        InputSourceId, MatchAuthority, MatchEndReason, MatchPhase, MilestoneId, PickupKind,
        PlayerId, PlayerRegistration, PlayerStatus, ProjectileKind, ReviveSnapshot, WaveStatus,
        WeaponId, WeaponSwitchIntent,
    };

    use super::*;

    fn input() -> PlayerInput {
        PlayerInput {
            player_id: PlayerId::from("player-1"),
            sequence: 9_007_199_254_740_993,
            movement: Vector2 { x: 1.0, y: 0.0 },
            aim: Vector2 { x: 0.0, y: -1.0 },
            fire: true,
            weapon_switch: WeaponSwitchIntent::Scattergun,
        }
    }

    fn authority() -> MatchAuthority {
        let mut authority = MatchAuthority::new(8);
        authority
            .register_player(PlayerRegistration {
                player_id: PlayerId::from("player-1"),
                input_source_id: InputSourceId::from("source-1"),
            })
            .unwrap();
        authority.start().unwrap();
        authority
    }

    fn rich_snapshot() -> GameplaySnapshot {
        let mut authority = MatchAuthority::new(81);
        for index in 1..=2 {
            authority
                .register_player(PlayerRegistration {
                    player_id: PlayerId(format!("player-{index}")),
                    input_source_id: InputSourceId(format!("source-{index}")),
                })
                .unwrap();
        }
        authority.start().unwrap();
        authority.disable_waves_for_test();
        authority.set_wave_for_test(1, WaveStatus::Active, 0, u64::MAX, None);
        authority.spawn_enemy_for_test(
            EnemyKind::Zombie,
            Vector2 { x: 4.0, y: 4.0 },
            EnemyStatus::Active,
        );
        authority.spawn_projectile_for_test(
            Vector2 { x: 1.0, y: 1.0 },
            Vector2 { x: 1.0, y: 0.0 },
            400,
            25,
        );
        authority.spawn_pickup_for_test(PickupKind::Health, Vector2 { x: 8.0, y: 8.0 }, 35);
        authority.spawn_pickup_for_test(PickupKind::Ammunition, Vector2 { x: 8.5, y: 8.0 }, 8);
        authority.spawn_pickup_for_test(PickupKind::BuildUses, Vector2 { x: 9.0, y: 8.0 }, 2);
        authority.spawn_arena_object_for_test(
            ArenaObjectKind::Barricade,
            Vector2 { x: 6.0, y: 6.0 },
            0,
            200,
            1_250,
            Some(100),
            true,
            false,
            true,
            Some(PlayerId::from("player-1")),
            None,
        );
        authority.spawn_arena_object_for_test(
            ArenaObjectKind::TripCharge,
            Vector2 { x: 7.0, y: 6.0 },
            0,
            250,
            250,
            Some(20),
            false,
            true,
            true,
            Some(PlayerId::from("player-1")),
            None,
        );
        authority.spawn_arena_object_for_test(
            ArenaObjectKind::VolatileDrum,
            Vector2 { x: 8.0, y: 6.0 },
            0,
            450,
            450,
            Some(40),
            true,
            true,
            true,
            Some(PlayerId::from("player-1")),
            None,
        );
        authority.spawn_arena_object_for_test(
            ArenaObjectKind::RemoteCharge,
            Vector2 { x: 9.0, y: 6.0 },
            0,
            250,
            250,
            Some(20),
            false,
            true,
            true,
            Some(PlayerId::from("player-1")),
            None,
        );
        authority.snapshot()
    }

    fn assert_snapshot_rejected(snapshot: GameplaySnapshot) {
        assert_eq!(
            encode_gameplay_snapshot(&snapshot),
            Err(CodecError::InvalidPayload)
        );
        let bytes = bincode::serde::encode_to_vec(
            StatePacket::Snapshot(Box::new(snapshot)),
            bincode::config::standard(),
        )
        .unwrap();
        assert_eq!(
            decode_gameplay_snapshot(&bytes),
            Err(CodecError::InvalidPayload)
        );
    }

    #[test]
    fn direct_binary_packets_round_trip_and_reject_wrong_direction() {
        let input = input();
        let input_bytes = encode_player_input(&input).unwrap();
        assert_eq!(decode_player_input(&input_bytes).unwrap(), input);

        let mut authority = authority();
        let output = authority.step_ticks(3).unwrap();
        let snapshot = output.publications[0].clone();
        let snapshot_bytes = encode_gameplay_snapshot(&snapshot).unwrap();
        assert_eq!(decode_gameplay_snapshot(&snapshot_bytes).unwrap(), snapshot);
        assert_eq!(
            decode_player_input(&snapshot_bytes),
            Err(CodecError::WrongPacketKind {
                expected: StatePacketKind::Input,
                actual: StatePacketKind::Snapshot,
            })
        );
    }

    #[test]
    fn binary_decoder_rejects_trailing_oversize_unknown_and_invalid_values() {
        let mut trailing = encode_player_input(&input()).unwrap();
        trailing.push(0);
        assert_eq!(decode_player_input(&trailing), Err(CodecError::Decode));

        assert_eq!(
            decode_player_input(&vec![0; MAX_BINARY_INPUT_BYTES + 1]),
            Err(CodecError::PayloadTooLarge {
                maximum: MAX_BINARY_INPUT_BYTES,
                actual: MAX_BINARY_INPUT_BYTES + 1,
            })
        );
        assert_eq!(decode_player_input(&[99]), Err(CodecError::Decode));
        assert_eq!(
            decode_gameplay_snapshot(&vec![0; MAX_BINARY_STATE_BYTES + 1]),
            Err(CodecError::PayloadTooLarge {
                maximum: MAX_BINARY_STATE_BYTES,
                actual: MAX_BINARY_STATE_BYTES + 1,
            })
        );

        let mut unknown_enum = encode_player_input(&input()).unwrap();
        *unknown_enum.last_mut().unwrap() = 99;
        assert_eq!(decode_player_input(&unknown_enum), Err(CodecError::Decode));

        let mut invalid = input();
        invalid.movement.x = f32::NAN;
        let bytes =
            bincode::serde::encode_to_vec(StatePacket::Input(invalid), bincode::config::standard())
                .unwrap();
        assert_eq!(decode_player_input(&bytes), Err(CodecError::InvalidPayload));

        let mut invalid_snapshot = authority().snapshot();
        invalid_snapshot.players[0].id = StableId(0);
        let bytes = bincode::serde::encode_to_vec(
            StatePacket::Snapshot(Box::new(invalid_snapshot)),
            bincode::config::standard(),
        )
        .unwrap();
        assert_eq!(
            decode_gameplay_snapshot(&bytes),
            Err(CodecError::InvalidPayload)
        );
    }

    #[test]
    fn snapshot_semantics_reject_every_redundant_or_impossible_shape() {
        let baseline = rich_snapshot();
        encode_gameplay_snapshot(&baseline).unwrap();

        let mut invalid = baseline.clone();
        invalid.weapon_definitions.pop();
        assert_snapshot_rejected(invalid);
        let mut invalid = baseline.clone();
        invalid.weapon_definitions.swap(0, 1);
        assert_snapshot_rejected(invalid);
        let mut invalid = baseline.clone();
        invalid.weapon_definitions[0].damage += 1;
        assert_snapshot_rejected(invalid);

        let mut invalid = baseline.clone();
        invalid.players[1].player_id = invalid.players[0].player_id.clone();
        assert_snapshot_rejected(invalid);
        let mut invalid = baseline.clone();
        invalid.last_applied_inputs = vec![
            AppliedInputSequence {
                player_id: PlayerId::from("player-1"),
                sequence: 1,
            },
            AppliedInputSequence {
                player_id: PlayerId::from("player-1"),
                sequence: 2,
            },
        ];
        assert_snapshot_rejected(invalid);
        let mut invalid = baseline.clone();
        invalid.last_applied_inputs.push(AppliedInputSequence {
            player_id: PlayerId::from("missing-player"),
            sequence: 1,
        });
        assert_snapshot_rejected(invalid);

        let mut invalid = baseline.clone();
        invalid.players[0].inventory.pop();
        assert_snapshot_rejected(invalid);
        let mut invalid = baseline.clone();
        invalid.players[0].inventory.swap(0, 1);
        assert_snapshot_rejected(invalid);
        let mut invalid = baseline.clone();
        invalid.players[0].inventory[1].unlocked = true;
        assert_snapshot_rejected(invalid);
        let mut invalid = baseline.clone();
        invalid.players[0].inventory[4].ammo_or_uses = Some(7);
        assert_snapshot_rejected(invalid);
        let mut invalid = baseline.clone();
        invalid.players[0].inventory[0].capacity = Some(1);
        assert_snapshot_rejected(invalid);
        let mut invalid = baseline.clone();
        invalid.players[0].inventory[0].cooldown_ticks_remaining = 13;
        assert_snapshot_rejected(invalid);
        let mut invalid = baseline.clone();
        invalid.players[0].selected_weapon_id = WeaponId::Scattergun;
        assert_snapshot_rejected(invalid);

        let mut invalid = baseline.clone();
        invalid.run_progress.momentum_credits = 12;
        assert_snapshot_rejected(invalid);
        let mut invalid = baseline.clone();
        invalid.run_progress.momentum_credits = 12;
        invalid.run_progress.chain_count = 1;
        invalid.run_progress.last_defeat_tick = Some(0);
        invalid.run_progress.unlocked_milestone_ids =
            vec![MilestoneId::Scattergun, MilestoneId::Scattergun];
        assert_snapshot_rejected(invalid);

        let mut invalid = baseline.clone();
        invalid.players[0].status = PlayerStatus::Downed;
        invalid.players[0].health = 0;
        assert_snapshot_rejected(invalid);

        let mut default_progress = baseline.clone();
        default_progress.players[0].status = PlayerStatus::Downed;
        default_progress.players[0].health = 0;
        default_progress.players[0].revive = Some(ReviveSnapshot {
            reviver_player_id: None,
            progress_ticks: 0,
            required_ticks: 180,
        });
        let encoded = encode_gameplay_snapshot(&default_progress).unwrap();
        assert_eq!(
            decode_gameplay_snapshot(&encoded).unwrap(),
            default_progress
        );

        let mut active_progress = baseline.clone();
        active_progress.players[0].status = PlayerStatus::Downed;
        active_progress.players[0].health = 0;
        active_progress.players[0].revive = Some(ReviveSnapshot {
            reviver_player_id: Some(PlayerId::from("player-2")),
            progress_ticks: 1,
            required_ticks: 180,
        });
        let encoded = encode_gameplay_snapshot(&active_progress).unwrap();
        assert_eq!(decode_gameplay_snapshot(&encoded).unwrap(), active_progress);

        let mut invalid = default_progress.clone();
        invalid.players[0].revive.as_mut().unwrap().progress_ticks = 1;
        assert_snapshot_rejected(invalid);
        let mut invalid = active_progress.clone();
        invalid.players[0].revive.as_mut().unwrap().progress_ticks = 0;
        assert_snapshot_rejected(invalid);

        let mut invalid = baseline.clone();
        invalid.players[0].status = PlayerStatus::Downed;
        invalid.players[0].health = 0;
        invalid.players[0].revive = Some(ReviveSnapshot {
            reviver_player_id: Some(PlayerId::from("missing-player")),
            progress_ticks: 1,
            required_ticks: 180,
        });
        assert_snapshot_rejected(invalid);

        let mut invalid = baseline.clone();
        invalid.wave.active_enemies = 0;
        assert_snapshot_rejected(invalid);
        let mut invalid = baseline.clone();
        invalid.wave.number = 0;
        assert_snapshot_rejected(invalid);
        let mut invalid = baseline.clone();
        invalid.wave.remaining_to_spawn = u16::MAX;
        assert_snapshot_rejected(invalid);
        let mut invalid = baseline.clone();
        invalid.wave.status = WaveStatus::Spawning;
        invalid.wave.remaining_to_spawn = 4;
        assert_snapshot_rejected(invalid);
        let mut invalid = baseline.clone();
        invalid.wave.status = WaveStatus::Cleared;
        assert_snapshot_rejected(invalid);
        let mut invalid = baseline.clone();
        invalid.wave.status = WaveStatus::Spawning;
        assert_snapshot_rejected(invalid);
        let mut invalid = baseline.clone();
        invalid.enemies[0].target_player_id = Some(PlayerId::from("missing-player"));
        assert_snapshot_rejected(invalid);
        let mut invalid = baseline.clone();
        invalid.enemies[0].health = 0;
        assert_snapshot_rejected(invalid);
        let mut invalid = baseline.clone();
        invalid.enemies[0].maximum_health += 1;
        assert_snapshot_rejected(invalid);
        let mut invalid = baseline.clone();
        invalid.enemies[0].activation_tick = invalid.host_tick + 1;
        assert_snapshot_rejected(invalid);
        let mut invalid = baseline.clone();
        invalid.enemies[0].status = EnemyStatus::Spawning;
        invalid.enemies[0].activation_tick = invalid.host_tick;
        invalid.wave.status = WaveStatus::Spawning;
        assert_snapshot_rejected(invalid);
        for (wave, kind) in [
            (1, EnemyKind::Runner),
            (2, EnemyKind::Brute),
            (3, EnemyKind::Spitter),
        ] {
            let mut invalid = baseline.clone();
            invalid.wave.number = wave;
            invalid.enemies[0].kind = kind;
            let maximum = crate::simulation::scaled_enemy_health(kind, wave);
            invalid.enemies[0].maximum_health = maximum;
            invalid.enemies[0].health = maximum;
            assert_snapshot_rejected(invalid);
        }

        let mut invalid = baseline.clone();
        invalid.projectiles[0].weapon_id = Some(WeaponId::Repeater);
        assert_snapshot_rejected(invalid);
        let mut invalid = baseline.clone();
        invalid.projectiles[0].owner_enemy_id = Some(StableId(99));
        assert_snapshot_rejected(invalid);
        let mut invalid = baseline.clone();
        invalid.projectiles[0].fuse_ticks_remaining = Some(1);
        assert_snapshot_rejected(invalid);
        let mut invalid = baseline.clone();
        invalid.projectiles[0].penetrates_enemies = true;
        assert_snapshot_rejected(invalid);
        let mut invalid = baseline.clone();
        invalid.projectiles[0].stopped = true;
        assert_snapshot_rejected(invalid);
        let mut invalid = baseline.clone();
        invalid.projectiles[0].damage = 0;
        assert_snapshot_rejected(invalid);
        let mut invalid = baseline.clone();
        invalid.projectiles[0].velocity = Vector2 { x: 1_000.0, y: 0.0 };
        assert_snapshot_rejected(invalid);
        let mut invalid = baseline.clone();
        invalid.projectiles[0].projectile_kind = ProjectileKind::Spit;
        assert_snapshot_rejected(invalid);

        for index in 0..baseline.pickups.len() {
            let mut invalid = baseline.clone();
            invalid.pickups[index].amount += 1;
            assert_snapshot_rejected(invalid);
        }
        let mut invalid = baseline.clone();
        let barricade = invalid
            .arena_objects
            .iter_mut()
            .find(|object| object.kind == ArenaObjectKind::Barricade)
            .unwrap();
        barricade.health = Some(0);
        assert_snapshot_rejected(invalid);
        let mut invalid = baseline.clone();
        let barricade = invalid
            .arena_objects
            .iter_mut()
            .find(|object| object.kind == ArenaObjectKind::Barricade)
            .unwrap();
        barricade.endpoints = None;
        assert_snapshot_rejected(invalid);
        let mut invalid = baseline.clone();
        invalid.arena_objects[0].charge_trigger = Some(ChargeTrigger::Remote);
        assert_snapshot_rejected(invalid);
        let mut invalid = baseline.clone();
        invalid.arena_objects[0].destructible = true;
        assert_snapshot_rejected(invalid);
        for kind in [
            ArenaObjectKind::Barricade,
            ArenaObjectKind::VolatileDrum,
            ArenaObjectKind::TripCharge,
            ArenaObjectKind::RemoteCharge,
            ArenaObjectKind::Crate,
            ArenaObjectKind::ArenaDrum,
            ArenaObjectKind::SpawnMarker,
            ArenaObjectKind::Entrance,
        ] {
            let mut invalid = baseline.clone();
            invalid
                .arena_objects
                .iter_mut()
                .find(|object| object.kind == kind)
                .unwrap()
                .half_extents
                .x += 0.01;
            assert_snapshot_rejected(invalid);
        }
        let mut invalid = baseline.clone();
        let trip_charge = invalid
            .arena_objects
            .iter_mut()
            .find(|object| object.kind == ArenaObjectKind::TripCharge)
            .unwrap();
        trip_charge.trigger_radius = Some(1.0);
        assert_snapshot_rejected(invalid);

        let mut invalid = baseline.clone();
        invalid.phase = MatchPhase::Results;
        assert_snapshot_rejected(invalid);
    }

    #[test]
    fn milestone_results_and_orphan_attribution_remain_valid() {
        let mut authority = authority();
        authority.disable_waves_for_test();
        let mut tick = 1;
        while authority.snapshot().run_progress.momentum_credits < 620 {
            authority.record_enemy_defeat_for_test(EnemyKind::Brute, tick);
            tick += 1;
        }
        authority.end().unwrap();
        let results = authority.snapshot();
        assert_eq!(results.phase, MatchPhase::Results);
        assert_eq!(
            decode_gameplay_snapshot(&encode_gameplay_snapshot(&results).unwrap()).unwrap(),
            results
        );
        let mut invalid_results = results.clone();
        invalid_results.result.as_mut().unwrap().score += 1;
        assert_snapshot_rejected(invalid_results);
        authority
            .remove_player(&PlayerId::from("player-1"))
            .unwrap();
        encode_gameplay_snapshot(&authority.snapshot()).unwrap();

        let mut orphan = rich_snapshot();
        orphan.projectiles[0].owner_player_id = Some(PlayerId::from("departed-player"));
        let barricade = orphan
            .arena_objects
            .iter_mut()
            .find(|object| object.kind == ArenaObjectKind::Barricade)
            .unwrap();
        barricade.owner_player_id = Some(PlayerId::from("departed-player"));
        encode_gameplay_snapshot(&orphan).unwrap();

        orphan.projectiles[0].projectile_kind = ProjectileKind::Spit;
        orphan.projectiles[0].owner_player_id = None;
        orphan.projectiles[0].owner_enemy_id = Some(StableId(999_999));
        orphan.projectiles[0].weapon_id = None;
        orphan.projectiles[0].damage = 15;
        orphan.projectiles[0].lifetime_ticks_remaining = 90;
        orphan.projectiles[0].velocity = Vector2 { x: 14.4, y: 0.0 };
        encode_gameplay_snapshot(&orphan).unwrap();
    }

    #[test]
    fn every_production_phase_and_result_shape_round_trips() {
        let round_trip = |snapshot: GameplaySnapshot| {
            let encoded = encode_gameplay_snapshot(&snapshot).unwrap();
            assert_eq!(decode_gameplay_snapshot(&encoded).unwrap(), snapshot);
        };

        round_trip(MatchAuthority::new(701).snapshot());

        let mut spawning = authority();
        round_trip(spawning.snapshot());
        spawning.advance_ticks(1).unwrap();
        assert!(spawning
            .snapshot()
            .enemies
            .iter()
            .any(|enemy| enemy.status == EnemyStatus::Spawning));
        round_trip(spawning.snapshot());

        round_trip(rich_snapshot());

        let mut cleared = authority();
        cleared.disable_waves_for_test();
        round_trip(cleared.snapshot());

        let mut host_ended = authority();
        host_ended.end().unwrap();
        let host_results = host_ended.snapshot();
        round_trip(host_results.clone());
        let mut invalid = host_results.clone();
        invalid.result.as_mut().unwrap().reason = MatchEndReason::NoPlayersRemaining;
        assert_snapshot_rejected(invalid);
        let mut invalid = host_results;
        invalid.result.as_mut().unwrap().reason = MatchEndReason::AllPlayersDown;
        assert_snapshot_rejected(invalid);
        host_ended
            .remove_player(&PlayerId::from("player-1"))
            .unwrap();
        round_trip(host_ended.snapshot());

        let mut no_players = authority();
        no_players
            .remove_player(&PlayerId::from("player-1"))
            .unwrap();
        assert_eq!(
            no_players.snapshot().result.as_ref().unwrap().reason,
            MatchEndReason::NoPlayersRemaining
        );
        round_trip(no_players.snapshot());

        let mut all_down = authority();
        all_down.disable_waves_for_test();
        all_down.set_player_state_for_test(
            &PlayerId::from("player-1"),
            Vector2 { x: 0.0, y: 0.0 },
            0,
            PlayerStatus::Downed,
        );
        all_down.advance_ticks(1).unwrap();
        assert_eq!(
            all_down.snapshot().result.as_ref().unwrap().reason,
            MatchEndReason::AllPlayersDown
        );
        round_trip(all_down.snapshot());
    }
}
