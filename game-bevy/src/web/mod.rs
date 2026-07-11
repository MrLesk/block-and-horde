use lightyear::prelude::Link;
use serde::{de::DeserializeOwned, Serialize};
use wasm_bindgen::prelude::*;

use crate::{
    network, presentation,
    simulation::{
        limits::MAX_WEB_COMMAND_BYTES, GameplaySnapshot, InputSourceId, MatchAuthority, PlayerId,
        PlayerInput, PlayerRegistration, SimulationError,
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

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct PresentationContract {
    canvas_selector: &'static str,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct WebErrorPayload {
    code: &'static str,
    message: &'static str,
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

#[wasm_bindgen(js_name = presentationContract)]
pub fn presentation_contract() -> String {
    serde_json::to_string(&PresentationContract {
        canvas_selector: presentation::GAME_CANVAS_SELECTOR,
    })
    .expect("static presentation contract serializes")
}

#[cfg(target_arch = "wasm32")]
#[wasm_bindgen(js_name = startPresentation)]
pub fn start_presentation() -> Result<(), JsValue> {
    presentation::start()
}

#[cfg(target_arch = "wasm32")]
#[wasm_bindgen(js_name = setPresentationActive)]
pub fn set_presentation_active(active: bool) {
    presentation::set_active(active);
}

#[cfg(target_arch = "wasm32")]
#[wasm_bindgen(js_name = presentationActive)]
pub fn presentation_active() -> bool {
    presentation::active()
}

#[cfg(target_arch = "wasm32")]
#[wasm_bindgen(js_name = presentationDiagnostics)]
pub fn presentation_diagnostics() -> Result<String, JsValue> {
    encode_output(&presentation::diagnostics())
}

#[cfg(target_arch = "wasm32")]
#[wasm_bindgen(js_name = presentSnapshot)]
pub fn present_snapshot(snapshot_json: &str) -> Result<(), JsValue> {
    let snapshot = parse_presentation::<crate::simulation::GameplaySnapshot>(snapshot_json)?;
    presentation::enqueue_update(crate::simulation::StepOutput {
        publications: vec![snapshot],
        events: Vec::new(),
    });
    Ok(())
}

#[cfg(target_arch = "wasm32")]
#[wasm_bindgen(js_name = presentStepOutput)]
pub fn present_step_output(output_json: &str) -> Result<(), JsValue> {
    let output = parse_presentation::<crate::simulation::StepOutput>(output_json)?;
    presentation::enqueue_update(output);
    Ok(())
}

#[cfg(target_arch = "wasm32")]
#[wasm_bindgen(js_name = presentLocalInputPrediction)]
pub fn present_local_input_prediction(input_json: &str) -> Result<(), JsValue> {
    let input = parse_command::<PlayerInput>(input_json)?;
    network::encode_player_input(&input).map_err(codec_error)?;
    presentation::enqueue_prediction(input);
    Ok(())
}

#[cfg(target_arch = "wasm32")]
#[wasm_bindgen(js_name = setPresentationFocus)]
pub fn set_presentation_focus(player_ids_json: &str) -> Result<(), JsValue> {
    let player_ids = parse_presentation::<Vec<PlayerId>>(player_ids_json)?;
    presentation::enqueue_focus(presentation::normalize_focus(player_ids));
    Ok(())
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
pub struct WasmRawLink {
    link: Link,
}

#[wasm_bindgen(js_name = createRawLink)]
pub fn create_raw_link() -> WasmRawLink {
    WasmRawLink {
        link: Link::new(None),
    }
}

#[wasm_bindgen]
impl WasmRawLink {
    #[wasm_bindgen(js_name = pushInbound)]
    pub fn push_inbound(&mut self, packet: &[u8]) {
        self.link.recv.push_raw(packet.to_vec().into());
    }

    #[wasm_bindgen(js_name = takeInbound)]
    pub fn take_inbound(&mut self) -> Result<Vec<u8>, JsValue> {
        self.link
            .recv
            .pop()
            .map(|packet| packet.to_vec())
            .ok_or_else(|| raw_link_empty("inbound"))
    }

    #[wasm_bindgen(js_name = pushOutbound)]
    pub fn push_outbound(&mut self, packet: &[u8]) {
        self.link.send(packet.to_vec().into());
    }

    #[wasm_bindgen(js_name = takeOutbound)]
    pub fn take_outbound(&mut self) -> Result<Vec<u8>, JsValue> {
        self.link
            .send
            .pop()
            .map(|packet| packet.to_vec())
            .ok_or_else(|| raw_link_empty("outbound"))
    }
}

#[wasm_bindgen(js_name = encodePlayerInput)]
pub fn encode_player_input(input_json: &str) -> Result<Vec<u8>, JsValue> {
    let input = parse_command::<PlayerInput>(input_json)?;
    network::encode_player_input(&input).map_err(codec_error)
}

#[wasm_bindgen(js_name = decodePlayerInput)]
pub fn decode_player_input(packet: &[u8]) -> Result<String, JsValue> {
    let input = network::decode_player_input(packet).map_err(codec_error)?;
    encode_output(&input)
}

#[wasm_bindgen(js_name = encodeGameplaySnapshot)]
pub fn encode_gameplay_snapshot(snapshot_json: &str) -> Result<Vec<u8>, JsValue> {
    let snapshot = parse_presentation::<GameplaySnapshot>(snapshot_json)?;
    network::encode_gameplay_snapshot(&snapshot).map_err(codec_error)
}

#[wasm_bindgen(js_name = decodeGameplaySnapshot)]
pub fn decode_gameplay_snapshot(packet: &[u8]) -> Result<String, JsValue> {
    let snapshot = network::decode_gameplay_snapshot(packet).map_err(codec_error)?;
    encode_output(&snapshot)
}

#[wasm_bindgen]
impl WasmMatchAuthority {
    #[wasm_bindgen(js_name = registerPlayer)]
    pub fn register_player(&mut self, registration_json: &str) -> Result<String, JsValue> {
        let registration = parse_command::<PlayerRegistration>(registration_json)?;
        let stable_id = self
            .authority
            .register_player(registration)
            .map_err(simulation_error)?;
        encode_output(&stable_id)
    }

    #[wasm_bindgen(js_name = removePlayer)]
    pub fn remove_player(&mut self, player_id: &str) -> Result<(), JsValue> {
        ensure_command_size(player_id)?;
        self.authority
            .remove_player(&PlayerId::from(player_id))
            .map_err(simulation_error)
    }

    pub fn start(&mut self) -> Result<(), JsValue> {
        self.authority.start().map_err(simulation_error)
    }

    pub fn pause(&mut self) -> Result<(), JsValue> {
        self.authority.pause().map_err(simulation_error)
    }

    pub fn resume(&mut self) -> Result<(), JsValue> {
        self.authority.resume().map_err(simulation_error)
    }

    pub fn end(&mut self) -> Result<(), JsValue> {
        self.authority.end().map_err(simulation_error)
    }

    pub fn restart(&mut self) -> Result<String, JsValue> {
        self.authority.restart().map_err(simulation_error)?;
        self.snapshot()
    }

    #[wasm_bindgen(js_name = queueInput)]
    pub fn queue_input(&mut self, input_source_id: &str, input_json: &str) -> Result<(), JsValue> {
        ensure_command_size(input_source_id)?;
        let input = parse_command::<PlayerInput>(input_json)?;
        self.authority
            .queue_input(&InputSourceId::from(input_source_id), input)
            .map_err(simulation_error)
    }

    pub fn step(&mut self, ticks: u32) -> Result<String, JsValue> {
        let output = self.authority.step_ticks(ticks).map_err(simulation_error)?;
        encode_output(&output)
    }

    #[wasm_bindgen(js_name = drainOutput)]
    pub fn drain_output(&mut self) -> Result<String, JsValue> {
        encode_output(&self.authority.drain_output())
    }

    pub fn snapshot(&self) -> Result<String, JsValue> {
        encode_output(&self.authority.snapshot())
    }

    #[cfg(feature = "dev-harness")]
    #[wasm_bindgen(js_name = devCommand)]
    pub fn dev_command(&mut self, command_json: &str) -> Result<String, JsValue> {
        let command = parse_command::<crate::simulation::DevCommand>(command_json)?;
        self.authority
            .dev_command(command)
            .map_err(simulation_error)
    }
}

fn parse_command<T: DeserializeOwned>(json: &str) -> Result<T, JsValue> {
    ensure_command_size(json)?;
    serde_json::from_str(json).map_err(|_| {
        web_error(WebErrorPayload {
            code: "invalid-command",
            message: "That game command is not valid.",
        })
    })
}

fn parse_presentation<T: DeserializeOwned>(json: &str) -> Result<T, JsValue> {
    serde_json::from_str(json).map_err(|_| {
        web_error(WebErrorPayload {
            code: "invalid-presentation-update",
            message: "The game could not display this update.",
        })
    })
}

fn ensure_command_size(command: &str) -> Result<(), JsValue> {
    command_size_error(command.len()).map_or(Ok(()), |payload| Err(web_error(payload)))
}

fn encode_output<T: Serialize>(value: &T) -> Result<String, JsValue> {
    serde_json::to_string(value).map_err(|_| {
        web_error(WebErrorPayload {
            code: "output-failed",
            message: "The game could not prepare this update.",
        })
    })
}

fn command_size_error(length: usize) -> Option<WebErrorPayload> {
    (length > MAX_WEB_COMMAND_BYTES).then_some(WebErrorPayload {
        code: "command-too-large",
        message: "That game command is too large.",
    })
}

fn simulation_error(error: SimulationError) -> JsValue {
    web_error(simulation_error_payload(&error))
}

fn codec_error(_error: network::CodecError) -> JsValue {
    web_error(WebErrorPayload {
        code: "invalid-state-packet",
        message: "That game update is not valid.",
    })
}

fn raw_link_empty(_direction: &'static str) -> JsValue {
    web_error(WebErrorPayload {
        code: "raw-link-empty",
        message: "That game packet is not available.",
    })
}

fn simulation_error_payload(error: &SimulationError) -> WebErrorPayload {
    match error {
        SimulationError::InvalidPhase { .. } => WebErrorPayload {
            code: "invalid-phase",
            message: "That action is not available right now.",
        },
        SimulationError::NoRegisteredPlayers => WebErrorPayload {
            code: "no-players",
            message: "At least one fighter must be ready.",
        },
        SimulationError::InvalidIdentifier(_) => WebErrorPayload {
            code: "invalid-id",
            message: "That player could not be identified.",
        },
        SimulationError::PlayerAlreadyRegistered(_) => WebErrorPayload {
            code: "player-already-registered",
            message: "That fighter is already in the room.",
        },
        SimulationError::InputSourceAlreadyRegistered(_) => WebErrorPayload {
            code: "input-already-registered",
            message: "Those controls are already assigned.",
        },
        SimulationError::PlayerNotRegistered(_) => WebErrorPayload {
            code: "player-not-found",
            message: "That fighter is no longer in the room.",
        },
        SimulationError::UnauthorizedInput { .. } => WebErrorPayload {
            code: "input-not-authorized",
            message: "Those controls are not assigned to that fighter.",
        },
        SimulationError::StaleInput { .. } => WebErrorPayload {
            code: "stale-input",
            message: "That input is older than the latest input received.",
        },
        SimulationError::InvalidVector(_) => WebErrorPayload {
            code: "invalid-vector",
            message: "That movement or aim input is not valid.",
        },
        SimulationError::InputQueueFull(_) => WebErrorPayload {
            code: "input-queue-full",
            message: "The game is still catching up with that fighter's inputs.",
        },
        SimulationError::StepLimitExceeded(_) => WebErrorPayload {
            code: "step-limit",
            message: "That game update covers too much time.",
        },
    }
}

fn web_error(payload: WebErrorPayload) -> JsValue {
    JsValue::from_str(&serde_json::to_string(&payload).expect("web error payload serializes"))
}

#[cfg(test)]
mod tests {
    use crate::simulation::{GameplaySnapshot, MatchPhase, StepOutput};

    use super::*;

    const REGISTRATION_ONE: &str = r#"{"playerId":"player-1","inputSourceId":"source-1"}"#;
    const REGISTRATION_TWO: &str = r#"{"playerId":"player-2","inputSourceId":"source-2"}"#;

    #[test]
    fn native_tests_cover_every_direct_web_lifecycle_export() {
        let contract: serde_json::Value = serde_json::from_str(&runtime_contract()).unwrap();
        assert_eq!(contract["simulationHz"], 60);
        assert_eq!(contract["snapshotHz"], 20);
        let presentation: serde_json::Value =
            serde_json::from_str(&presentation_contract()).unwrap();
        assert_eq!(presentation["canvasSelector"], "#block-and-horde-canvas");
        let mut authority = create_match_authority(501);
        assert_eq!(
            authority.register_player(REGISTRATION_ONE).unwrap(),
            r#""11""#
        );
        authority.register_player(REGISTRATION_TWO).unwrap();
        authority.start().unwrap();
        let started: StepOutput = serde_json::from_str(&authority.drain_output().unwrap()).unwrap();
        assert_eq!(started.events.len(), 1);
        assert!(matches!(
            started.events[0].kind,
            crate::simulation::GameplayEventKind::WaveTransition(_)
        ));
        authority
            .queue_input(
                "source-1",
                r#"{"playerId":"player-1","sequence":"1","movement":{"x":0.0,"y":0.0},"aim":{"x":1.0,"y":0.0},"fire":false,"weaponSwitch":"none"}"#,
            )
            .unwrap();

        let input_json = r#"{"playerId":"player-1","sequence":"2","movement":{"x":0.0,"y":0.0},"aim":{"x":1.0,"y":0.0},"fire":false,"weaponSwitch":"none"}"#;
        let input_packet = encode_player_input(input_json).unwrap();
        assert_eq!(decode_player_input(&input_packet).unwrap(), input_json);
        let mut raw_link = create_raw_link();
        raw_link.push_outbound(&input_packet);
        assert_eq!(raw_link.take_outbound().unwrap(), input_packet);
        raw_link.push_inbound(&input_packet);
        assert_eq!(raw_link.take_inbound().unwrap(), input_packet);

        let step: StepOutput = serde_json::from_str(&authority.step(3).unwrap()).unwrap();
        assert_eq!(step.publications.len(), 1);
        assert_eq!(step.publications[0].host_tick, 3);
        let snapshot_json = authority.snapshot().unwrap();
        let snapshot_packet = encode_gameplay_snapshot(&snapshot_json).unwrap();
        assert_eq!(
            decode_gameplay_snapshot(&snapshot_packet).unwrap(),
            snapshot_json
        );

        authority.pause().unwrap();
        authority.remove_player("player-2").unwrap();
        let paused: GameplaySnapshot =
            serde_json::from_str(&authority.snapshot().unwrap()).unwrap();
        assert_eq!(paused.phase, MatchPhase::Paused);
        authority.resume().unwrap();
        authority.pause().unwrap();
        authority.end().unwrap();

        let results: GameplaySnapshot =
            serde_json::from_str(&authority.snapshot().unwrap()).unwrap();
        assert_eq!(results.phase, MatchPhase::Results);
        let restarted: GameplaySnapshot =
            serde_json::from_str(&authority.restart().unwrap()).unwrap();
        assert_eq!(restarted.phase, MatchPhase::Lobby);
        assert_eq!(restarted.players.len(), 1);
    }

    #[test]
    fn presentation_input_is_strict_without_reapplying_command_size_limits() {
        let mut authority = create_match_authority(505);
        authority.register_player(REGISTRATION_ONE).unwrap();
        let snapshot_json = authority.snapshot().unwrap();
        assert!(serde_json::from_str::<GameplaySnapshot>(&snapshot_json).is_ok());
        assert!(serde_json::from_str::<GameplaySnapshot>(
            r#"{"matchId":"match-1","unknown":true}"#
        )
        .is_err());
    }

    #[test]
    fn lifecycle_events_are_drained_once_in_order_and_survive_restart() {
        let mut authority = create_match_authority(502);
        authority.register_player(REGISTRATION_ONE).unwrap();
        authority.start().unwrap();
        let started: StepOutput = serde_json::from_str(&authority.drain_output().unwrap()).unwrap();
        assert!(matches!(
            started.events.as_slice(),
            [crate::simulation::GameplayEvent {
                kind: crate::simulation::GameplayEventKind::WaveTransition(_),
                ..
            }]
        ));
        let empty: StepOutput = serde_json::from_str(&authority.drain_output().unwrap()).unwrap();
        assert_eq!(empty, StepOutput::default());

        authority.end().unwrap();
        let results: GameplaySnapshot =
            serde_json::from_str(&authority.snapshot().unwrap()).unwrap();
        assert_eq!(results.phase, MatchPhase::Results);
        authority.restart().unwrap();
        let preserved: StepOutput =
            serde_json::from_str(&authority.drain_output().unwrap()).unwrap();
        assert!(matches!(
            preserved.events.as_slice(),
            [crate::simulation::GameplayEvent {
                kind: crate::simulation::GameplayEventKind::MatchEnd(_),
                ..
            }]
        ));
        let empty: StepOutput = serde_json::from_str(&authority.drain_output().unwrap()).unwrap();
        assert_eq!(empty, StepOutput::default());
    }

    #[test]
    fn final_remove_exposes_match_end_from_running_and_paused() {
        for paused in [false, true] {
            let mut authority = create_match_authority(if paused { 504 } else { 503 });
            authority.register_player(REGISTRATION_ONE).unwrap();
            authority.start().unwrap();
            authority.drain_output().unwrap();
            if paused {
                authority.pause().unwrap();
            }
            authority.remove_player("player-1").unwrap();
            let snapshot: GameplaySnapshot =
                serde_json::from_str(&authority.snapshot().unwrap()).unwrap();
            assert_eq!(snapshot.phase, MatchPhase::Results);
            let output: StepOutput =
                serde_json::from_str(&authority.drain_output().unwrap()).unwrap();
            assert!(matches!(
                output.events.as_slice(),
                [crate::simulation::GameplayEvent {
                    kind: crate::simulation::GameplayEventKind::MatchEnd(_),
                    ..
                }]
            ));
            assert_eq!(
                serde_json::from_str::<StepOutput>(&authority.drain_output().unwrap()).unwrap(),
                StepOutput::default()
            );
        }
    }

    #[test]
    fn web_error_codes_are_stable_and_hide_runtime_internals() {
        let cases = [
            (
                SimulationError::InvalidPhase {
                    operation: "secret-operation",
                    phase: MatchPhase::Lobby,
                },
                "invalid-phase",
                "That action is not available right now.",
            ),
            (
                SimulationError::NoRegisteredPlayers,
                "no-players",
                "At least one fighter must be ready.",
            ),
            (
                SimulationError::InvalidIdentifier("secret-field"),
                "invalid-id",
                "That player could not be identified.",
            ),
            (
                SimulationError::PlayerAlreadyRegistered(PlayerId::from("secret-player")),
                "player-already-registered",
                "That fighter is already in the room.",
            ),
            (
                SimulationError::InputSourceAlreadyRegistered(InputSourceId::from("secret-source")),
                "input-already-registered",
                "Those controls are already assigned.",
            ),
            (
                SimulationError::PlayerNotRegistered(PlayerId::from("secret-player")),
                "player-not-found",
                "That fighter is no longer in the room.",
            ),
            (
                SimulationError::UnauthorizedInput {
                    source_id: InputSourceId::from("secret-source"),
                    player_id: PlayerId::from("secret-player"),
                },
                "input-not-authorized",
                "Those controls are not assigned to that fighter.",
            ),
            (
                SimulationError::StaleInput {
                    player_id: PlayerId::from("secret-player"),
                    received: 1,
                    last_received: 2,
                },
                "stale-input",
                "That input is older than the latest input received.",
            ),
            (
                SimulationError::InvalidVector("secret-field"),
                "invalid-vector",
                "That movement or aim input is not valid.",
            ),
            (
                SimulationError::InputQueueFull(PlayerId::from("secret-player")),
                "input-queue-full",
                "The game is still catching up with that fighter's inputs.",
            ),
            (
                SimulationError::StepLimitExceeded(121),
                "step-limit",
                "That game update covers too much time.",
            ),
        ];
        for (error, code, message) in cases {
            assert_eq!(
                simulation_error_payload(&error),
                WebErrorPayload { code, message }
            );
        }
        assert_eq!(
            command_size_error(MAX_WEB_COMMAND_BYTES + 1),
            Some(WebErrorPayload {
                code: "command-too-large",
                message: "That game command is too large.",
            })
        );
    }

    #[test]
    fn command_parser_is_strict_before_authority_mutation() {
        let unknown = format!(
            "{}{}",
            REGISTRATION_ONE.trim_end_matches('}'),
            r#","legacy":true}"#
        );
        assert!(serde_json::from_str::<PlayerRegistration>(&unknown).is_err());
        assert!(REGISTRATION_ONE.len() <= MAX_WEB_COMMAND_BYTES);
    }
}
