use serde::{de::Error, Deserialize, Deserializer, Serializer};

pub fn serialize<S>(value: &u64, serializer: S) -> Result<S::Ok, S::Error>
where
    S: Serializer,
{
    if serializer.is_human_readable() {
        serializer.serialize_str(&value.to_string())
    } else {
        serializer.serialize_u64(*value)
    }
}

pub fn deserialize<'de, D>(deserializer: D) -> Result<u64, D::Error>
where
    D: Deserializer<'de>,
{
    if deserializer.is_human_readable() {
        let value = String::deserialize(deserializer)?;
        parse_canonical_decimal(&value)
    } else {
        u64::deserialize(deserializer)
    }
}

fn parse_canonical_decimal<E>(value: &str) -> Result<u64, E>
where
    E: Error,
{
    let canonical = value == "0"
        || (!value.starts_with('0')
            && !value.is_empty()
            && value.bytes().all(|character| character.is_ascii_digit()));
    if !canonical {
        return Err(E::custom(
            "expected a canonical unsigned 64-bit decimal string",
        ));
    }
    value
        .parse()
        .map_err(|_| E::custom("unsigned 64-bit decimal string is out of range"))
}

pub mod option {
    use serde::{Deserialize, Deserializer, Serialize, Serializer};

    pub fn serialize<S>(value: &Option<u64>, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: Serializer,
    {
        if serializer.is_human_readable() {
            match value {
                Some(value) => serializer.serialize_some(&value.to_string()),
                None => serializer.serialize_none(),
            }
        } else {
            value.serialize(serializer)
        }
    }

    pub fn deserialize<'de, D>(deserializer: D) -> Result<Option<u64>, D::Error>
    where
        D: Deserializer<'de>,
    {
        if deserializer.is_human_readable() {
            Option::<String>::deserialize(deserializer)?
                .map(|value| super::parse_canonical_decimal(&value))
                .transpose()
        } else {
            Option::<u64>::deserialize(deserializer)
        }
    }
}
