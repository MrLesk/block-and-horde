use serde::{Deserialize, Serialize};
use wasm_bindgen::prelude::*;

use crate::{
    network,
    simulation::{
        GameplaySnapshot, InputSourceId, MatchAuthority, PlayerInput, PlayerRegistration,
    },
};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RuntimeContract {
    simulation_hz: u16,
    snapshot_hz: u16,
    control_channel: &'static str,
    state_channel: &'static str,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct StepPublications {
    publications: Vec<GameplaySnapshot>,
}

#[wasm_bindgen(js_name = runtimeContract)]
pub fn runtime_contract() -> String {
    serde_json::to_string(&RuntimeContract {
        simulation_hz: crate::simulation::SIMULATION_HZ,
        snapshot_hz: crate::simulation::SNAPSHOT_HZ,
        control_channel: network::CONTROL_CHANNEL_LABEL,
        state_channel: network::STATE_CHANNEL_LABEL,
    })
    .expect("static runtime contract serializes")
}

#[wasm_bindgen]
pub struct WasmMatchAuthority {
    authority: MatchAuthority,
}

#[wasm_bindgen(js_name = createMatchAuthority)]
pub fn create_match_authority(root_seed: u64) -> WasmMatchAuthority {
    WasmMatchAuthority {
        authority: MatchAuthority::new(root_seed),
    }
}

#[wasm_bindgen]
impl WasmMatchAuthority {
    #[wasm_bindgen(js_name = registerPlayer)]
    pub fn register_player(&mut self, registration_json: &str) -> Result<String, JsValue> {
        let registration: PlayerRegistration =
            serde_json::from_str(registration_json).map_err(json_error)?;
        let stable_id = self
            .authority
            .register_player(registration)
            .map_err(simulation_error)?;
        serde_json::to_string(&stable_id).map_err(json_error)
    }

    pub fn start(&mut self) -> Result<(), JsValue> {
        self.authority.start().map_err(simulation_error)
    }

    #[wasm_bindgen(js_name = queueInput)]
    pub fn queue_input(&mut self, input_source_id: &str, input_json: &str) -> Result<(), JsValue> {
        let input: PlayerInput = serde_json::from_str(input_json).map_err(json_error)?;
        self.authority
            .queue_input(&InputSourceId::from(input_source_id), input)
            .map_err(simulation_error)
    }

    pub fn step(&mut self, ticks: u32) -> Result<String, JsValue> {
        self.authority
            .advance_ticks(ticks)
            .map_err(simulation_error)?;
        serde_json::to_string(&StepPublications {
            publications: self.authority.drain_publications(),
        })
        .map_err(json_error)
    }

    pub fn snapshot(&self) -> String {
        serde_json::to_string(&self.authority.snapshot()).expect("gameplay snapshot serializes")
    }

    pub fn events(&mut self) -> String {
        serde_json::to_string(&self.authority.drain_events()).expect("gameplay events serialize")
    }

    pub fn restart(&mut self) -> Result<String, JsValue> {
        self.authority.restart().map_err(simulation_error)?;
        Ok(self.snapshot())
    }
}

fn json_error(error: serde_json::Error) -> JsValue {
    JsValue::from_str(&error.to_string())
}

fn simulation_error(error: crate::simulation::SimulationError) -> JsValue {
    JsValue::from_str(&error.to_string())
}

#[cfg(test)]
mod tests {
    use crate::simulation::{GameplayEvent, GameplaySnapshot, MatchPhase};

    use super::*;

    #[test]
    fn native_tests_can_call_the_direct_wasm_authority_surface() {
        let mut authority = create_match_authority(501);
        let stable_id = authority
            .register_player(r#"{"playerId":"player-1","inputSourceId":"source-1"}"#)
            .unwrap();
        assert_eq!(stable_id, r#""6""#);
        authority.start().unwrap();
        authority
            .queue_input(
                "source-1",
                r#"{"playerId":"player-1","sequence":"1","movement":{"x":0.0,"y":0.0},"aim":{"x":1.0,"y":0.0},"fire":false,"weaponSwitch":"none"}"#,
            )
            .unwrap();

        let step_json = authority.step(3).unwrap();
        let step_value: serde_json::Value = serde_json::from_str(&step_json).unwrap();
        assert_eq!(step_value["publications"][0]["hostTick"], "3");
        assert_eq!(step_value["publications"][0]["snapshotSequence"], "1");
        assert!(step_value["publications"][0]["runSeed"].is_string());
        let step: StepPublications = serde_json::from_str(&step_json).unwrap();
        assert_eq!(step.publications.len(), 1);
        assert_eq!(step.publications[0].host_tick, 3);
        assert!(step.publications[0].run_seed > 9_007_199_254_740_992);
        assert_eq!(
            step_value["publications"][0]["runSeed"],
            step.publications[0].run_seed.to_string()
        );
        let snapshot_json = authority.snapshot();
        assert!(
            snapshot_json.contains(&format!(r#""runSeed":"{}""#, step.publications[0].run_seed))
        );
        let snapshot: GameplaySnapshot = serde_json::from_str(&snapshot_json).unwrap();
        assert_eq!(snapshot.phase, MatchPhase::Running);
        assert_eq!(snapshot.last_applied_inputs[0].sequence, 1);
        let events_json = authority.events();
        let events_value: serde_json::Value = serde_json::from_str(&events_json).unwrap();
        assert_eq!(events_value[0]["eventId"], "1");
        assert_eq!(events_value[0]["hostTick"], "0");
        let events: Vec<GameplayEvent> = serde_json::from_str(&events_json).unwrap();
        assert!(!events.is_empty());

        authority.step(1_000).unwrap();
        let results: GameplaySnapshot = serde_json::from_str(&authority.snapshot()).unwrap();
        assert_eq!(results.phase, MatchPhase::Results);
        let restarted: GameplaySnapshot =
            serde_json::from_str(&authority.restart().unwrap()).unwrap();
        assert_eq!(restarted.phase, MatchPhase::Lobby);
        assert_eq!(restarted.host_tick, 0);
        assert_ne!(restarted.run_seed, results.run_seed);
    }
}
