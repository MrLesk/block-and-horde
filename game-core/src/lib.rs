use serde::Serialize;
use wasm_bindgen::prelude::*;

mod constants;
mod enemies;
mod geometry;
mod physics;
mod pickups;
mod projectiles;
mod revives;
mod simulation;
mod state;
#[cfg(test)]
mod tests;
mod waves;
mod weapons;

use simulation::GameSimulation;
use state::GameCoreConfig;

#[wasm_bindgen]
pub struct GameCoreSimulation {
    inner: GameSimulation,
}

#[wasm_bindgen]
impl GameCoreSimulation {
    #[wasm_bindgen(constructor)]
    pub fn new(config: JsValue) -> Result<GameCoreSimulation, JsValue> {
        let config: GameCoreConfig = serde_wasm_bindgen::from_value(config)?;

        Ok(GameCoreSimulation {
            inner: GameSimulation::new(config),
        })
    }

    pub fn start(&mut self) {
        self.inner.start();
    }

    pub fn pause(&mut self) {
        self.inner.pause();
    }

    pub fn resume(&mut self) {
        self.inner.resume();
    }

    pub fn end(&mut self) {
        self.inner.end();
    }

    pub fn reset(&mut self, config: JsValue) -> Result<(), JsValue> {
        let config: GameCoreConfig = serde_wasm_bindgen::from_value(config)?;
        self.inner = GameSimulation::new(config);
        Ok(())
    }

    #[wasm_bindgen(js_name = queueCommand)]
    pub fn queue_command(&mut self, command: JsValue) -> Result<(), JsValue> {
        let command = serde_wasm_bindgen::from_value(command)?;
        self.inner.queue_command(command);
        Ok(())
    }

    #[wasm_bindgen(js_name = recordRenderFrame)]
    pub fn record_render_frame(&mut self, elapsed_ms: f64) {
        self.inner.record_render_frame(elapsed_ms);
    }

    #[wasm_bindgen(js_name = recordPeerCount)]
    pub fn record_peer_count(&mut self, peer_count: u32) {
        self.inner.record_peer_count(peer_count);
    }

    #[wasm_bindgen(js_name = recordOutboundSnapshot)]
    pub fn record_outbound_snapshot(
        &mut self,
        snapshot_bytes: u32,
        _published_at_ms: Option<f64>,
        count_toward_rate: Option<bool>,
    ) {
        self.inner
            .record_outbound_snapshot(snapshot_bytes, count_toward_rate.unwrap_or(true));
    }

    #[wasm_bindgen(js_name = registerPlayer)]
    pub fn register_player(&mut self, registration: JsValue) -> Result<JsValue, JsValue> {
        let registration = serde_wasm_bindgen::from_value(registration)?;
        let player = self.inner.register_player(registration);

        to_js_value(&player)
    }

    #[wasm_bindgen(js_name = registerEnemy)]
    pub fn register_enemy(&mut self, registration: JsValue) -> Result<JsValue, JsValue> {
        let registration = serde_wasm_bindgen::from_value(registration)?;
        let enemy = self.inner.register_enemy(registration);

        to_js_value(&enemy)
    }

    #[wasm_bindgen(js_name = registerArenaObject)]
    pub fn register_arena_object(&mut self, registration: JsValue) -> Result<JsValue, JsValue> {
        let registration = serde_wasm_bindgen::from_value(registration)?;
        let arena_object = self.inner.register_arena_object(registration);

        to_js_value(&arena_object)
    }

    #[wasm_bindgen(js_name = registerProjectile)]
    pub fn register_projectile(&mut self, registration: JsValue) -> Result<JsValue, JsValue> {
        let registration = serde_wasm_bindgen::from_value(registration)?;
        let projectile = self.inner.register_projectile(registration);

        to_js_value(&projectile)
    }

    #[wasm_bindgen(js_name = registerPickup)]
    pub fn register_pickup(&mut self, registration: JsValue) -> Result<JsValue, JsValue> {
        let registration = serde_wasm_bindgen::from_value(registration)?;
        let pickup = self.inner.register_pickup(registration);

        to_js_value(&pickup)
    }

    #[wasm_bindgen(js_name = removeEntity)]
    pub fn remove_entity(&mut self, entity_type: String, entity_id: String) {
        self.inner.remove_entity(&entity_type, &entity_id);
    }

    pub fn step(&mut self, elapsed_ms: f64) -> Result<JsValue, JsValue> {
        self.inner.step(elapsed_ms);
        to_js_value(&self.inner.last_step)
    }

    #[wasm_bindgen(js_name = stepTicks)]
    pub fn step_ticks(&mut self, tick_count: u32) -> Result<JsValue, JsValue> {
        self.inner.step_ticks(tick_count);
        to_js_value(&self.inner.last_step)
    }

    pub fn snapshot(&mut self) -> Result<JsValue, JsValue> {
        to_js_value(&self.inner.snapshot())
    }

    pub fn inspect(&self) -> Result<JsValue, JsValue> {
        to_js_value(&self.inner.inspect())
    }

    #[wasm_bindgen(js_name = drainEvents)]
    pub fn drain_events(&mut self) -> Result<JsValue, JsValue> {
        let events = self.inner.drain_events();

        to_js_value(&events)
    }
}

fn to_js_value<T>(value: &T) -> Result<JsValue, JsValue>
where
    T: Serialize + ?Sized,
{
    value
        .serialize(&serde_wasm_bindgen::Serializer::json_compatible())
        .map_err(|error| JsValue::from_str(&error.to_string()))
}
