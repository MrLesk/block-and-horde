pub mod network;
pub mod presentation;
pub mod simulation;
pub mod web;

#[cfg(test)]
mod tests {
    use crate::{network, presentation, simulation, web};

    #[test]
    fn foundation_exposes_the_canonical_runtime_shape() {
        let snapshot = simulation::FoundationSnapshot::at_tick(3);
        let mut app = presentation::foundation_app();
        app.update();

        assert_eq!(simulation::SIMULATION_HZ, 60);
        assert_eq!(simulation::SNAPSHOT_HZ, 20);
        assert_eq!(presentation::host_tick(&snapshot), 3);
        assert_eq!(network::CONTROL_CHANNEL_LABEL, "bh-control-v1");
        assert_eq!(network::STATE_CHANNEL_LABEL, "bh-state-v1");
        assert_eq!(network::CONNECTION_DEADLINE_SECONDS, 20);
        assert!(web::runtime_contract().contains("\"simulationHz\":60"));
    }

    #[test]
    fn foundation_keeps_all_canonical_item_ids() {
        assert_eq!(
            simulation::CANONICAL_ITEM_IDS,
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
    }
}
