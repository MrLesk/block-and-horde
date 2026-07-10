use serde::Serialize;
use wasm_bindgen::prelude::*;

use crate::{network, simulation};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RuntimeContract {
    simulation_hz: u16,
    snapshot_hz: u16,
    control_channel: &'static str,
    state_channel: &'static str,
}

#[wasm_bindgen(js_name = runtimeContract)]
pub fn runtime_contract() -> String {
    serde_json::to_string(&RuntimeContract {
        simulation_hz: simulation::SIMULATION_HZ,
        snapshot_hz: simulation::SNAPSHOT_HZ,
        control_channel: network::CONTROL_CHANNEL_LABEL,
        state_channel: network::STATE_CHANNEL_LABEL,
    })
    .expect("static runtime contract serializes")
}
