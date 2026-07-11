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
    Ok(())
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
        InputSourceId, MatchAuthority, PlayerId, PlayerRegistration, WeaponSwitchIntent,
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
}
