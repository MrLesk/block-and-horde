pub const SIMULATION_HZ: u16 = 60;
pub const SNAPSHOT_HZ: u16 = 20;

pub const CANONICAL_ITEM_IDS: [&str; 10] = [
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
];

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct FoundationSnapshot {
    pub host_tick: u64,
}

impl FoundationSnapshot {
    pub const fn at_tick(host_tick: u64) -> Self {
        Self { host_tick }
    }
}
