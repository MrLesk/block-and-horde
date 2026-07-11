use serde::{ser::SerializeStruct, Deserialize, Deserializer, Serialize, Serializer};

use super::contracts::{
    DamageEvent, EnemyDefeatEvent, ExplosionEvent, GameplayEventKind, MatchEndEvent,
    MilestoneUnlockEvent, PickupEvent, PlacementRejectedEvent, PlayerDownEvent, PlayerReviveEvent,
    StructureDestructionEvent, WaveTransitionEvent, WeaponFireEvent,
};

pub fn serialize<S>(value: &GameplayEventKind, serializer: S) -> Result<S::Ok, S::Error>
where
    S: Serializer,
{
    if serializer.is_human_readable() {
        match value {
            GameplayEventKind::WeaponFire(data) => {
                serialize_human_readable(serializer, "weaponFire", data)
            }
            GameplayEventKind::Damage(data) => serialize_human_readable(serializer, "damage", data),
            GameplayEventKind::Explosion(data) => {
                serialize_human_readable(serializer, "explosion", data)
            }
            GameplayEventKind::Pickup(data) => serialize_human_readable(serializer, "pickup", data),
            GameplayEventKind::PlacementRejected(data) => {
                serialize_human_readable(serializer, "placementRejected", data)
            }
            GameplayEventKind::StructureDestruction(data) => {
                serialize_human_readable(serializer, "structureDestruction", data)
            }
            GameplayEventKind::EnemyDefeat(data) => {
                serialize_human_readable(serializer, "enemyDefeat", data)
            }
            GameplayEventKind::MilestoneUnlock(data) => {
                serialize_human_readable(serializer, "milestoneUnlock", data)
            }
            GameplayEventKind::WaveTransition(data) => {
                serialize_human_readable(serializer, "waveTransition", data)
            }
            GameplayEventKind::PlayerDown(data) => {
                serialize_human_readable(serializer, "playerDown", data)
            }
            GameplayEventKind::PlayerRevive(data) => {
                serialize_human_readable(serializer, "playerRevive", data)
            }
            GameplayEventKind::MatchEnd(data) => {
                serialize_human_readable(serializer, "matchEnd", data)
            }
        }
    } else {
        match value {
            GameplayEventKind::WeaponFire(data) => {
                serializer.serialize_newtype_variant("GameplayEventKind", 0, "WeaponFire", data)
            }
            GameplayEventKind::Damage(data) => {
                serializer.serialize_newtype_variant("GameplayEventKind", 1, "Damage", data)
            }
            GameplayEventKind::Explosion(data) => {
                serializer.serialize_newtype_variant("GameplayEventKind", 2, "Explosion", data)
            }
            GameplayEventKind::Pickup(data) => {
                serializer.serialize_newtype_variant("GameplayEventKind", 3, "Pickup", data)
            }
            GameplayEventKind::PlacementRejected(data) => serializer.serialize_newtype_variant(
                "GameplayEventKind",
                4,
                "PlacementRejected",
                data,
            ),
            GameplayEventKind::StructureDestruction(data) => serializer.serialize_newtype_variant(
                "GameplayEventKind",
                5,
                "StructureDestruction",
                data,
            ),
            GameplayEventKind::EnemyDefeat(data) => {
                serializer.serialize_newtype_variant("GameplayEventKind", 6, "EnemyDefeat", data)
            }
            GameplayEventKind::MilestoneUnlock(data) => serializer.serialize_newtype_variant(
                "GameplayEventKind",
                7,
                "MilestoneUnlock",
                data,
            ),
            GameplayEventKind::WaveTransition(data) => {
                serializer.serialize_newtype_variant("GameplayEventKind", 8, "WaveTransition", data)
            }
            GameplayEventKind::PlayerDown(data) => {
                serializer.serialize_newtype_variant("GameplayEventKind", 9, "PlayerDown", data)
            }
            GameplayEventKind::PlayerRevive(data) => {
                serializer.serialize_newtype_variant("GameplayEventKind", 10, "PlayerRevive", data)
            }
            GameplayEventKind::MatchEnd(data) => {
                serializer.serialize_newtype_variant("GameplayEventKind", 11, "MatchEnd", data)
            }
        }
    }
}

fn serialize_human_readable<S, T>(
    serializer: S,
    event_type: &'static str,
    data: &T,
) -> Result<S::Ok, S::Error>
where
    S: Serializer,
    T: Serialize,
{
    let mut event = serializer.serialize_struct("GameplayEventKind", 2)?;
    event.serialize_field("type", event_type)?;
    event.serialize_field("data", data)?;
    event.end()
}

pub fn deserialize<'de, D>(deserializer: D) -> Result<GameplayEventKind, D::Error>
where
    D: Deserializer<'de>,
{
    if deserializer.is_human_readable() {
        HumanReadableGameplayEventKind::deserialize(deserializer).map(Into::into)
    } else {
        BinaryGameplayEventKind::deserialize(deserializer).map(Into::into)
    }
}

#[derive(Deserialize)]
#[serde(tag = "type", content = "data", deny_unknown_fields)]
enum HumanReadableGameplayEventKind {
    #[serde(rename = "weaponFire")]
    WeaponFire(WeaponFireEvent),
    #[serde(rename = "damage")]
    Damage(DamageEvent),
    #[serde(rename = "explosion")]
    Explosion(ExplosionEvent),
    #[serde(rename = "pickup")]
    Pickup(PickupEvent),
    #[serde(rename = "placementRejected")]
    PlacementRejected(PlacementRejectedEvent),
    #[serde(rename = "structureDestruction")]
    StructureDestruction(StructureDestructionEvent),
    #[serde(rename = "enemyDefeat")]
    EnemyDefeat(EnemyDefeatEvent),
    #[serde(rename = "milestoneUnlock")]
    MilestoneUnlock(MilestoneUnlockEvent),
    #[serde(rename = "waveTransition")]
    WaveTransition(WaveTransitionEvent),
    #[serde(rename = "playerDown")]
    PlayerDown(PlayerDownEvent),
    #[serde(rename = "playerRevive")]
    PlayerRevive(PlayerReviveEvent),
    #[serde(rename = "matchEnd")]
    MatchEnd(MatchEndEvent),
}

#[derive(Deserialize)]
enum BinaryGameplayEventKind {
    WeaponFire(WeaponFireEvent),
    Damage(DamageEvent),
    Explosion(ExplosionEvent),
    Pickup(PickupEvent),
    PlacementRejected(PlacementRejectedEvent),
    StructureDestruction(StructureDestructionEvent),
    EnemyDefeat(EnemyDefeatEvent),
    MilestoneUnlock(MilestoneUnlockEvent),
    WaveTransition(WaveTransitionEvent),
    PlayerDown(PlayerDownEvent),
    PlayerRevive(PlayerReviveEvent),
    MatchEnd(MatchEndEvent),
}

macro_rules! convert_event_kind {
    ($source:ident) => {
        impl From<$source> for GameplayEventKind {
            fn from(value: $source) -> Self {
                match value {
                    $source::WeaponFire(data) => Self::WeaponFire(data),
                    $source::Damage(data) => Self::Damage(data),
                    $source::Explosion(data) => Self::Explosion(data),
                    $source::Pickup(data) => Self::Pickup(data),
                    $source::PlacementRejected(data) => Self::PlacementRejected(data),
                    $source::StructureDestruction(data) => Self::StructureDestruction(data),
                    $source::EnemyDefeat(data) => Self::EnemyDefeat(data),
                    $source::MilestoneUnlock(data) => Self::MilestoneUnlock(data),
                    $source::WaveTransition(data) => Self::WaveTransition(data),
                    $source::PlayerDown(data) => Self::PlayerDown(data),
                    $source::PlayerRevive(data) => Self::PlayerRevive(data),
                    $source::MatchEnd(data) => Self::MatchEnd(data),
                }
            }
        }
    };
}

convert_event_kind!(HumanReadableGameplayEventKind);
convert_event_kind!(BinaryGameplayEventKind);
