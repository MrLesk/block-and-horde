use bevy_app::{App, Plugin, Update};
use bevy_ecs::prelude::*;
use bevy_ecs::schedule::IntoScheduleConfigs;
use bevy_math::Vec2;
use core::net::SocketAddr;
use core::time::Duration;
use lightyear::prelude::client::RawClient;
use lightyear::prelude::server::{ClientOf, LinkOf, RawServer};
use lightyear::prelude::{
    client, server, Connected, Link, Linked, LocalAddr, LocalId, PeerAddr, PeerId, RemoteId,
};
use serde::Serialize;
use std::collections::HashMap;
use wasm_bindgen::prelude::*;

pub const FIXED_TICK_RATE: f64 = 60.0;
pub const FIXED_TIMESTEP: f32 = 1.0 / FIXED_TICK_RATE as f32;
pub const PLAYER_SPEED: f32 = 5.2;
pub const ZOMBIE_SPEED: f32 = 1.45;
pub const PROJECTILE_SPEED: f32 = 16.0;
pub const PROJECTILE_LIFETIME_TICKS: u16 = 42;
pub const FIRE_COOLDOWN_TICKS: u16 = 8;

#[derive(Resource, Clone, Copy, Debug, Default, Eq, PartialEq)]
pub struct SimulationTick(pub u64);

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum PlayerSource {
    HostLocal,
    Guest,
}

#[derive(Component, Clone, Debug, Eq, PartialEq)]
pub struct Player {
    pub id: String,
    pub source: PlayerSource,
}

#[derive(Component, Clone, Debug, Eq, PartialEq)]
pub struct Zombie {
    pub id: String,
}

#[derive(Component, Clone, Debug, Eq, PartialEq)]
pub struct Projectile {
    pub owner_id: String,
    pub remaining_ticks: u16,
}

#[derive(Component, Clone, Copy, Debug, PartialEq)]
pub struct Position(pub Vec2);

#[derive(Component, Clone, Copy, Debug, PartialEq)]
pub struct Velocity(pub Vec2);

#[derive(Component, Clone, Copy, Debug, PartialEq)]
pub struct MovementIntent(pub Vec2);

#[derive(Component, Clone, Copy, Debug, PartialEq)]
pub struct AimDirection(pub Vec2);

#[derive(Component, Clone, Copy, Debug, Eq, PartialEq)]
pub struct InputCursor {
    pub last_input_seq: u32,
}

#[derive(Component, Clone, Copy, Debug, Eq, PartialEq)]
pub struct FireIntent(pub bool);

#[derive(Component, Clone, Copy, Debug, Eq, PartialEq)]
pub struct WeaponCooldown {
    pub remaining_ticks: u16,
}

#[derive(Resource, Debug, Default)]
pub struct PendingPlayerInputs {
    latest_by_player: HashMap<String, PlayerInput>,
}

#[derive(Resource, Debug, Default)]
pub struct BrowserRawLinks {
    by_id: HashMap<String, Entity>,
}

#[derive(Component, Clone, Debug, Eq, PartialEq)]
pub struct BrowserRawLink {
    pub id: String,
}

#[derive(Clone, Debug, PartialEq)]
pub struct PlayerInput {
    pub player_id: String,
    pub input_seq: u32,
    pub movement: [f32; 2],
    pub aim: [f32; 2],
    pub firing: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct ActorSnapshot {
    pub id: String,
    pub position: [f32; 2],
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct PlayerSnapshot {
    pub id: String,
    pub position: [f32; 2],
    pub movement_intent: [f32; 2],
    pub aim_direction: [f32; 2],
    pub firing: bool,
    pub last_input_seq: u32,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct ProjectileSnapshot {
    pub owner_id: String,
    pub position: [f32; 2],
    pub remaining_ticks: u16,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct GameplaySnapshot {
    pub tick: u64,
    pub players: Vec<PlayerSnapshot>,
    pub zombies: Vec<ActorSnapshot>,
    pub projectiles: Vec<ProjectileSnapshot>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct RawLinkSnapshot {
    pub id: String,
    pub linked: bool,
    pub connected: bool,
    pub client_of_server: bool,
    pub inbound_packet_count: usize,
    pub outbound_packet_count: usize,
}

#[wasm_bindgen]
pub struct BevyGameplaySimulation {
    app: App,
}

pub struct BevyGameplayPlugin;

impl Plugin for BevyGameplayPlugin {
    fn build(&self, app: &mut App) {
        app.init_resource::<SimulationTick>()
            .init_resource::<PendingPlayerInputs>()
            .init_resource::<BrowserRawLinks>()
            .add_systems(
                Update,
                (
                    advance_tick,
                    apply_player_inputs,
                    tick_weapon_cooldowns,
                    fire_weapons,
                    move_players,
                    move_projectiles,
                    move_zombies,
                )
                    .chain(),
            );
    }
}

pub fn build_headless_gameplay_app() -> App {
    let mut app = App::new();
    app.add_plugins(BevyGameplayPlugin);
    app
}

pub fn build_lightyear_gameplay_app() -> App {
    let mut app = App::new();
    add_lightyear_plugins(&mut app);
    app.add_plugins(BevyGameplayPlugin);
    app
}

pub fn add_lightyear_plugins(app: &mut App) {
    let tick_duration = Duration::from_secs_f64(1.0 / FIXED_TICK_RATE);
    app.add_plugins(client::ClientPlugins { tick_duration });
    app.add_plugins(server::ServerPlugins { tick_duration });
}

pub fn spawn_player(
    world: &mut World,
    id: impl Into<String>,
    source: PlayerSource,
    position: [f32; 2],
) -> Entity {
    world
        .spawn((
            Player {
                id: id.into(),
                source,
            },
            Position(Vec2::from_array(position)),
            MovementIntent(Vec2::ZERO),
            AimDirection(Vec2::X),
            InputCursor { last_input_seq: 0 },
            FireIntent(false),
            WeaponCooldown { remaining_ticks: 0 },
        ))
        .id()
}

pub fn spawn_zombie(world: &mut World, id: impl Into<String>, position: [f32; 2]) -> Entity {
    world
        .spawn((
            Zombie { id: id.into() },
            Position(Vec2::from_array(position)),
            Velocity(Vec2::ZERO),
        ))
        .id()
}

pub fn queue_player_input(world: &mut World, input: PlayerInput) {
    world.resource_mut::<PendingPlayerInputs>().queue(input);
}

#[wasm_bindgen]
impl BevyGameplaySimulation {
    #[wasm_bindgen(constructor)]
    pub fn new() -> BevyGameplaySimulation {
        BevyGameplaySimulation {
            app: build_headless_gameplay_app(),
        }
    }

    #[wasm_bindgen(js_name = registerPlayer)]
    pub fn register_player(
        &mut self,
        id: String,
        source: String,
        x: f32,
        y: f32,
    ) -> Result<(), JsValue> {
        let source = match source.as_str() {
            "host-local" => PlayerSource::HostLocal,
            "guest" => PlayerSource::Guest,
            _ => return Err(JsValue::from_str("Unsupported player source.")),
        };

        if contains_player(self.app.world_mut(), &id) {
            return Err(JsValue::from_str("Player already exists."));
        }

        spawn_player(self.app.world_mut(), id, source, [x, y]);
        Ok(())
    }

    #[wasm_bindgen(js_name = registerZombie)]
    pub fn register_zombie(&mut self, id: String, x: f32, y: f32) {
        spawn_zombie(self.app.world_mut(), id, [x, y]);
    }

    #[wasm_bindgen(js_name = removePlayer)]
    pub fn remove_player(&mut self, id: String) -> bool {
        remove_player(self.app.world_mut(), &id)
    }

    #[wasm_bindgen(js_name = removeZombie)]
    pub fn remove_zombie(&mut self, id: String) -> bool {
        remove_zombie(self.app.world_mut(), &id)
    }

    pub fn reset(&mut self) {
        reset_gameplay_world(self.app.world_mut());
    }

    #[wasm_bindgen(js_name = createClientRawLink)]
    pub fn create_client_raw_link(
        &mut self,
        link_id: String,
        local_port: u16,
        remote_port: u16,
    ) -> Result<(), JsValue> {
        let world = self.app.world_mut();
        let entity = create_browser_raw_client_link(world, link_id, local_port, remote_port)
            .map_err(|error| JsValue::from_str(&error))?;
        mark_browser_raw_link_connected(world, entity);
        Ok(())
    }

    #[wasm_bindgen(js_name = createServerRawLink)]
    pub fn create_server_raw_link(
        &mut self,
        server_link_id: String,
        local_port: u16,
    ) -> Result<(), JsValue> {
        create_browser_raw_server_link(self.app.world_mut(), server_link_id, local_port)
            .map(|_| ())
            .map_err(|error| JsValue::from_str(&error))
    }

    #[wasm_bindgen(js_name = createServerPeerRawLink)]
    pub fn create_server_peer_raw_link(
        &mut self,
        server_link_id: String,
        peer_link_id: String,
        peer_port: u16,
    ) -> Result<(), JsValue> {
        let world = self.app.world_mut();
        let entity =
            create_browser_raw_server_peer_link(world, &server_link_id, peer_link_id, peer_port)
                .map_err(|error| JsValue::from_str(&error))?;
        mark_browser_raw_server_peer_connected(world, entity);
        Ok(())
    }

    #[wasm_bindgen(js_name = pushInboundRawPacket)]
    pub fn push_inbound_raw_packet(
        &mut self,
        link_id: String,
        packet: Vec<u8>,
    ) -> Result<(), JsValue> {
        push_inbound_raw_packet(self.app.world_mut(), &link_id, packet)
            .map_err(|error| JsValue::from_str(&error))
    }

    #[wasm_bindgen(js_name = queueOutboundRawPacket)]
    pub fn queue_outbound_raw_packet(
        &mut self,
        link_id: String,
        packet: Vec<u8>,
    ) -> Result<(), JsValue> {
        queue_outbound_raw_packet(self.app.world_mut(), &link_id, packet)
            .map_err(|error| JsValue::from_str(&error))
    }

    #[wasm_bindgen(js_name = drainOutboundRawPackets)]
    pub fn drain_outbound_raw_packets(&mut self, link_id: String) -> Result<String, JsValue> {
        let packets = drain_outbound_raw_packets(self.app.world_mut(), &link_id)
            .map_err(|error| JsValue::from_str(&error))?;

        to_json_string(&packets)
    }

    #[wasm_bindgen(js_name = rawLinkSnapshot)]
    pub fn raw_link_snapshot(&mut self, link_id: String) -> Result<String, JsValue> {
        let snapshot = raw_link_snapshot(self.app.world_mut(), &link_id)
            .map_err(|error| JsValue::from_str(&error))?;

        to_json_string(&snapshot)
    }

    #[wasm_bindgen(js_name = queuePlayerInput)]
    #[allow(clippy::too_many_arguments)]
    pub fn queue_player_input(
        &mut self,
        player_id: String,
        input_seq: u32,
        movement_x: f32,
        movement_y: f32,
        aim_x: f32,
        aim_y: f32,
        firing: bool,
    ) {
        queue_player_input(
            self.app.world_mut(),
            PlayerInput {
                player_id,
                input_seq,
                movement: [movement_x, movement_y],
                aim: [aim_x, aim_y],
                firing,
            },
        );
    }

    #[wasm_bindgen(js_name = stepTicks)]
    pub fn step_ticks(&mut self, tick_count: u32) -> Result<String, JsValue> {
        for _ in 0..tick_count {
            self.app.update();
        }

        self.snapshot()
    }

    pub fn snapshot(&mut self) -> Result<String, JsValue> {
        to_json_string(&snapshot(self.app.world_mut()))
    }
}

pub fn snapshot(world: &mut World) -> GameplaySnapshot {
    let tick = world.resource::<SimulationTick>().0;

    let mut players = world
        .query::<(
            &Player,
            &Position,
            &MovementIntent,
            &AimDirection,
            &FireIntent,
            &InputCursor,
        )>()
        .iter(world)
        .map(
            |(player, position, movement, aim, fire, cursor)| PlayerSnapshot {
                id: player.id.clone(),
                position: position.0.to_array(),
                movement_intent: movement.0.to_array(),
                aim_direction: aim.0.to_array(),
                firing: fire.0,
                last_input_seq: cursor.last_input_seq,
            },
        )
        .collect::<Vec<_>>();
    players.sort_by(|left, right| left.id.cmp(&right.id));

    let mut zombies = world
        .query::<(&Zombie, &Position)>()
        .iter(world)
        .map(|(zombie, position)| ActorSnapshot {
            id: zombie.id.clone(),
            position: position.0.to_array(),
        })
        .collect::<Vec<_>>();
    zombies.sort_by(|left, right| left.id.cmp(&right.id));

    let mut projectiles = world
        .query::<(&Projectile, &Position)>()
        .iter(world)
        .map(|(projectile, position)| ProjectileSnapshot {
            owner_id: projectile.owner_id.clone(),
            position: position.0.to_array(),
            remaining_ticks: projectile.remaining_ticks,
        })
        .collect::<Vec<_>>();
    projectiles.sort_by(|left, right| left.owner_id.cmp(&right.owner_id));

    GameplaySnapshot {
        tick,
        players,
        zombies,
        projectiles,
    }
}

fn to_json_string<T>(value: &T) -> Result<String, JsValue>
where
    T: Serialize + ?Sized,
{
    serde_json::to_string(value).map_err(|error| JsValue::from_str(&error.to_string()))
}

impl PendingPlayerInputs {
    fn queue(&mut self, input: PlayerInput) {
        let replace = self
            .latest_by_player
            .get(&input.player_id)
            .is_none_or(|current| input.input_seq > current.input_seq);

        if replace {
            self.latest_by_player.insert(input.player_id.clone(), input);
        }
    }

    fn remove_player(&mut self, player_id: &str) {
        self.latest_by_player.remove(player_id);
    }
}

fn contains_player(world: &mut World, player_id: &str) -> bool {
    world
        .query::<&Player>()
        .iter(world)
        .any(|player| player.id == player_id)
}

fn remove_player(world: &mut World, player_id: &str) -> bool {
    let entity = world
        .query::<(Entity, &Player)>()
        .iter(world)
        .find_map(|(entity, player)| (player.id == player_id).then_some(entity));

    let Some(entity) = entity else {
        return false;
    };

    world
        .resource_mut::<PendingPlayerInputs>()
        .remove_player(player_id);
    world.despawn(entity);
    true
}

fn remove_zombie(world: &mut World, zombie_id: &str) -> bool {
    let entity = world
        .query::<(Entity, &Zombie)>()
        .iter(world)
        .find_map(|(entity, zombie)| (zombie.id == zombie_id).then_some(entity));

    let Some(entity) = entity else {
        return false;
    };

    world.despawn(entity);
    true
}

fn reset_gameplay_world(world: &mut World) {
    let entities = world
        .query_filtered::<Entity, Or<(With<Player>, With<Zombie>, With<Projectile>)>>()
        .iter(world)
        .collect::<Vec<_>>();

    for entity in entities {
        world.despawn(entity);
    }

    *world.resource_mut::<SimulationTick>() = SimulationTick::default();
    *world.resource_mut::<PendingPlayerInputs>() = PendingPlayerInputs::default();
}

fn create_browser_raw_client_link(
    world: &mut World,
    link_id: String,
    local_port: u16,
    remote_port: u16,
) -> Result<Entity, String> {
    ensure_raw_link_id_available(world, &link_id)?;
    let entity = world
        .spawn((
            BrowserRawLink {
                id: link_id.clone(),
            },
            RawClient,
            Link::default(),
            LocalAddr(browser_raw_addr(local_port)),
            PeerAddr(browser_raw_addr(remote_port)),
            Linked,
        ))
        .id();

    world
        .resource_mut::<BrowserRawLinks>()
        .by_id
        .insert(link_id, entity);
    Ok(entity)
}

fn create_browser_raw_server_link(
    world: &mut World,
    server_link_id: String,
    local_port: u16,
) -> Result<Entity, String> {
    ensure_raw_link_id_available(world, &server_link_id)?;
    let entity = world
        .spawn((
            BrowserRawLink {
                id: server_link_id.clone(),
            },
            RawServer,
            Link::default(),
            LocalAddr(browser_raw_addr(local_port)),
            Linked,
        ))
        .id();

    world
        .resource_mut::<BrowserRawLinks>()
        .by_id
        .insert(server_link_id, entity);
    Ok(entity)
}

fn create_browser_raw_server_peer_link(
    world: &mut World,
    server_link_id: &str,
    peer_link_id: String,
    peer_port: u16,
) -> Result<Entity, String> {
    ensure_raw_link_id_available(world, &peer_link_id)?;
    let server = raw_link_entity(world, server_link_id)?;
    if !world.entity(server).contains::<RawServer>() {
        return Err("Server peer raw links require a raw server link id.".to_owned());
    }

    let entity = world
        .spawn((
            BrowserRawLink {
                id: peer_link_id.clone(),
            },
            LinkOf { server },
            Link::default(),
            PeerAddr(browser_raw_addr(peer_port)),
            Linked,
        ))
        .id();

    world
        .resource_mut::<BrowserRawLinks>()
        .by_id
        .insert(peer_link_id, entity);
    Ok(entity)
}

fn mark_browser_raw_link_connected(world: &mut World, entity: Entity) {
    let local_addr = world
        .get::<LocalAddr>(entity)
        .map(|addr| addr.0)
        .expect("browser raw client links must have a local address");

    world.entity_mut(entity).insert((
        Connected,
        LocalId(PeerId::Raw(local_addr)),
        RemoteId(PeerId::Server),
    ));
}

fn mark_browser_raw_server_peer_connected(world: &mut World, entity: Entity) {
    let peer_addr = world
        .get::<PeerAddr>(entity)
        .map(|addr| addr.0)
        .expect("browser raw server peer links must have a peer address");

    world.entity_mut(entity).insert((
        Connected,
        LocalId(PeerId::Server),
        RemoteId(PeerId::Raw(peer_addr)),
        ClientOf,
    ));
}

fn push_inbound_raw_packet(
    world: &mut World,
    link_id: &str,
    packet: Vec<u8>,
) -> Result<(), String> {
    let entity = raw_link_entity(world, link_id)?;
    let mut link = world
        .get_mut::<Link>(entity)
        .ok_or_else(|| format!("Raw link {link_id} is missing its Lightyear Link component."))?;

    link.recv.push_raw(packet.into());
    Ok(())
}

fn queue_outbound_raw_packet(
    world: &mut World,
    link_id: &str,
    packet: Vec<u8>,
) -> Result<(), String> {
    let entity = raw_link_entity(world, link_id)?;
    let mut link = world
        .get_mut::<Link>(entity)
        .ok_or_else(|| format!("Raw link {link_id} is missing its Lightyear Link component."))?;

    link.send(packet.into());
    Ok(())
}

fn drain_outbound_raw_packets(world: &mut World, link_id: &str) -> Result<Vec<Vec<u8>>, String> {
    let entity = raw_link_entity(world, link_id)?;
    let mut link = world
        .get_mut::<Link>(entity)
        .ok_or_else(|| format!("Raw link {link_id} is missing its Lightyear Link component."))?;

    Ok(link.send.drain().map(|packet| packet.to_vec()).collect())
}

fn raw_link_snapshot(world: &mut World, link_id: &str) -> Result<RawLinkSnapshot, String> {
    let entity = raw_link_entity(world, link_id)?;
    let entity_ref = world.entity(entity);
    let link = entity_ref
        .get::<Link>()
        .ok_or_else(|| format!("Raw link {link_id} is missing its Lightyear Link component."))?;

    Ok(RawLinkSnapshot {
        id: link_id.to_owned(),
        linked: entity_ref.contains::<Linked>(),
        connected: entity_ref.contains::<Connected>(),
        client_of_server: entity_ref.contains::<ClientOf>(),
        inbound_packet_count: link.recv.len(),
        outbound_packet_count: link.send.len(),
    })
}

fn ensure_raw_link_id_available(world: &World, link_id: &str) -> Result<(), String> {
    if world
        .resource::<BrowserRawLinks>()
        .by_id
        .contains_key(link_id)
    {
        return Err(format!("Raw link {link_id} already exists."));
    }

    Ok(())
}

fn raw_link_entity(world: &World, link_id: &str) -> Result<Entity, String> {
    world
        .resource::<BrowserRawLinks>()
        .by_id
        .get(link_id)
        .copied()
        .ok_or_else(|| format!("Raw link {link_id} does not exist."))
}

fn browser_raw_addr(port: u16) -> SocketAddr {
    SocketAddr::from(([127, 0, 0, 1], port))
}

fn advance_tick(mut tick: ResMut<SimulationTick>) {
    tick.0 += 1;
}

fn apply_player_inputs(
    inputs: Res<PendingPlayerInputs>,
    mut players: Query<(
        &Player,
        &mut MovementIntent,
        &mut AimDirection,
        &mut InputCursor,
        &mut FireIntent,
    )>,
) {
    for (player, mut movement, mut aim, mut cursor, mut fire) in &mut players {
        let Some(input) = inputs.latest_by_player.get(&player.id) else {
            continue;
        };

        if input.input_seq <= cursor.last_input_seq {
            continue;
        }

        cursor.last_input_seq = input.input_seq;
        movement.0 = normalized_or_zero(Vec2::from_array(input.movement));

        let next_aim = normalized_or_zero(Vec2::from_array(input.aim));
        if next_aim != Vec2::ZERO {
            aim.0 = next_aim;
        }

        fire.0 = input.firing;
    }
}

fn tick_weapon_cooldowns(mut weapons: Query<&mut WeaponCooldown>) {
    for mut weapon in &mut weapons {
        weapon.remaining_ticks = weapon.remaining_ticks.saturating_sub(1);
    }
}

fn fire_weapons(
    mut commands: Commands,
    mut players: Query<(
        &Player,
        &Position,
        &AimDirection,
        &FireIntent,
        &mut WeaponCooldown,
    )>,
) {
    for (player, position, aim, fire, mut cooldown) in &mut players {
        if !fire.0 || cooldown.remaining_ticks > 0 {
            continue;
        }

        cooldown.remaining_ticks = FIRE_COOLDOWN_TICKS;
        commands.spawn((
            Projectile {
                owner_id: player.id.clone(),
                remaining_ticks: PROJECTILE_LIFETIME_TICKS,
            },
            Position(position.0 + aim.0 * 0.45),
            Velocity(aim.0 * PROJECTILE_SPEED),
        ));
    }
}

fn move_players(mut players: Query<(&mut Position, &MovementIntent), With<Player>>) {
    for (mut position, movement) in &mut players {
        position.0 += movement.0 * PLAYER_SPEED * FIXED_TIMESTEP;
    }
}

fn move_projectiles(
    mut commands: Commands,
    mut projectiles: Query<(Entity, &mut Projectile, &mut Position, &Velocity)>,
) {
    for (entity, mut projectile, mut position, velocity) in &mut projectiles {
        if projectile.remaining_ticks == 0 {
            commands.entity(entity).despawn();
            continue;
        }

        projectile.remaining_ticks -= 1;
        position.0 += velocity.0 * FIXED_TIMESTEP;

        if projectile.remaining_ticks == 0 {
            commands.entity(entity).despawn();
        }
    }
}

fn move_zombies(
    players: Query<&Position, (With<Player>, Without<Zombie>)>,
    mut zombies: Query<(&mut Position, &mut Velocity), (With<Zombie>, Without<Player>)>,
) {
    let player_positions = players
        .iter()
        .map(|position| position.0)
        .collect::<Vec<_>>();

    for (mut zombie_position, mut velocity) in &mut zombies {
        let Some(target) = nearest_position(zombie_position.0, &player_positions) else {
            velocity.0 = Vec2::ZERO;
            continue;
        };

        velocity.0 = normalized_or_zero(target - zombie_position.0) * ZOMBIE_SPEED;
        zombie_position.0 += velocity.0 * FIXED_TIMESTEP;
    }
}

fn nearest_position(origin: Vec2, candidates: &[Vec2]) -> Option<Vec2> {
    candidates.iter().copied().min_by(|left, right| {
        origin
            .distance_squared(*left)
            .total_cmp(&origin.distance_squared(*right))
    })
}

fn normalized_or_zero(vector: Vec2) -> Vec2 {
    if vector.length_squared() <= f32::EPSILON {
        Vec2::ZERO
    } else {
        vector.normalize()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn guest_input_moves_the_existing_player_slot() {
        let mut app = build_headless_gameplay_app();
        spawn_player(app.world_mut(), "online-1", PlayerSource::Guest, [0.0, 0.0]);

        queue_player_input(
            app.world_mut(),
            PlayerInput {
                player_id: "online-1".to_owned(),
                input_seq: 1,
                movement: [1.0, 0.0],
                aim: [1.0, 0.0],
                firing: false,
            },
        );

        app.update();

        let snapshot = snapshot(app.world_mut());
        assert_eq!(snapshot.players[0].id, "online-1");
        assert!(snapshot.players[0].position[0] > 0.08);
        assert_eq!(snapshot.players[0].position[1], 0.0);
        assert_eq!(snapshot.players[0].movement_intent, [1.0, 0.0]);
        assert_eq!(snapshot.players[0].aim_direction, [1.0, 0.0]);
        assert!(!snapshot.players[0].firing);
        assert_eq!(snapshot.players[0].last_input_seq, 1);
    }

    #[test]
    fn stale_guest_input_cannot_replace_newer_input() {
        let mut app = build_headless_gameplay_app();
        spawn_player(app.world_mut(), "online-1", PlayerSource::Guest, [0.0, 0.0]);

        queue_player_input(
            app.world_mut(),
            PlayerInput {
                player_id: "online-1".to_owned(),
                input_seq: 2,
                movement: [1.0, 0.0],
                aim: [1.0, 0.0],
                firing: false,
            },
        );
        queue_player_input(
            app.world_mut(),
            PlayerInput {
                player_id: "online-1".to_owned(),
                input_seq: 1,
                movement: [-1.0, 0.0],
                aim: [-1.0, 0.0],
                firing: false,
            },
        );

        app.update();

        let snapshot = snapshot(app.world_mut());
        assert!(snapshot.players[0].position[0] > 0.08);
        assert_eq!(snapshot.players[0].movement_intent, [1.0, 0.0]);
        assert_eq!(snapshot.players[0].last_input_seq, 2);
    }

    #[test]
    fn zombies_pursue_players_on_the_fixed_tick() {
        let mut app = build_headless_gameplay_app();
        spawn_player(
            app.world_mut(),
            "player1",
            PlayerSource::HostLocal,
            [0.0, 0.0],
        );
        spawn_zombie(app.world_mut(), "zombie-1", [2.0, 0.0]);

        app.update();

        let snapshot = snapshot(app.world_mut());
        assert!(snapshot.zombies[0].position[0] < 2.0);
        assert_eq!(snapshot.zombies[0].position[1], 0.0);
    }

    #[test]
    fn removes_players_zombies_and_pending_player_inputs() {
        let mut app = build_headless_gameplay_app();
        spawn_player(app.world_mut(), "online-1", PlayerSource::Guest, [0.0, 0.0]);
        spawn_zombie(app.world_mut(), "zombie-1", [2.0, 0.0]);

        queue_player_input(
            app.world_mut(),
            PlayerInput {
                player_id: "online-1".to_owned(),
                input_seq: 5,
                movement: [1.0, 0.0],
                aim: [1.0, 0.0],
                firing: false,
            },
        );

        assert!(remove_player(app.world_mut(), "online-1"));
        assert!(remove_zombie(app.world_mut(), "zombie-1"));
        spawn_player(app.world_mut(), "online-1", PlayerSource::Guest, [0.0, 0.0]);
        app.update();

        let snapshot = snapshot(app.world_mut());
        assert_eq!(snapshot.players[0].position, [0.0, 0.0]);
        assert_eq!(snapshot.players[0].last_input_seq, 0);
        assert!(snapshot.zombies.is_empty());
    }

    #[test]
    fn shooting_spawns_and_advances_projectiles() {
        let mut app = build_headless_gameplay_app();
        spawn_player(app.world_mut(), "online-1", PlayerSource::Guest, [0.0, 0.0]);

        queue_player_input(
            app.world_mut(),
            PlayerInput {
                player_id: "online-1".to_owned(),
                input_seq: 1,
                movement: [0.0, 0.0],
                aim: [1.0, 0.0],
                firing: true,
            },
        );

        app.update();
        let first_snapshot = snapshot(app.world_mut());
        assert_eq!(first_snapshot.projectiles.len(), 1);

        app.update();
        let next_snapshot = snapshot(app.world_mut());
        assert_eq!(next_snapshot.projectiles.len(), 1);
        assert!(
            next_snapshot.projectiles[0].position[0] > first_snapshot.projectiles[0].position[0]
        );
    }

    #[test]
    fn lightyear_client_server_boundary_builds() {
        let mut app = build_lightyear_gameplay_app();
        spawn_player(app.world_mut(), "online-1", PlayerSource::Guest, [0.0, 0.0]);

        let snapshot = snapshot(app.world_mut());
        assert_eq!(snapshot.players[0].id, "online-1");
    }

    #[test]
    fn browser_raw_client_link_connects_and_buffers_packets() {
        let mut app = build_lightyear_gameplay_app();
        create_browser_raw_client_link(app.world_mut(), "guest-link".to_owned(), 41001, 40000)
            .expect("raw client link");

        app.update();

        let connected = raw_link_snapshot(app.world_mut(), "guest-link").expect("raw link status");
        assert_eq!(
            connected,
            RawLinkSnapshot {
                id: "guest-link".to_owned(),
                linked: true,
                connected: true,
                client_of_server: false,
                inbound_packet_count: 0,
                outbound_packet_count: 0,
            }
        );

        push_inbound_raw_packet(app.world_mut(), "guest-link", vec![1, 2, 3])
            .expect("inbound packet");
        queue_outbound_raw_packet(app.world_mut(), "guest-link", vec![4, 5, 6])
            .expect("outbound packet");

        let queued = raw_link_snapshot(app.world_mut(), "guest-link").expect("queued status");
        assert_eq!(queued.inbound_packet_count, 1);
        assert_eq!(queued.outbound_packet_count, 1);
        assert_eq!(
            drain_outbound_raw_packets(app.world_mut(), "guest-link").expect("drained packets"),
            vec![vec![4, 5, 6]]
        );
        assert_eq!(
            raw_link_snapshot(app.world_mut(), "guest-link")
                .expect("drained status")
                .outbound_packet_count,
            0
        );
    }

    #[test]
    fn browser_raw_server_peer_link_connects_through_lightyear_raw_connection() {
        let mut app = build_lightyear_gameplay_app();
        create_browser_raw_server_link(app.world_mut(), "host-server".to_owned(), 40000)
            .expect("raw server");
        create_browser_raw_server_peer_link(
            app.world_mut(),
            "host-server",
            "guest-peer-link".to_owned(),
            41001,
        )
        .expect("raw server peer");

        app.update();

        let server = raw_link_snapshot(app.world_mut(), "host-server").expect("server status");
        let peer = raw_link_snapshot(app.world_mut(), "guest-peer-link").expect("peer status");

        assert!(server.linked);
        assert!(peer.linked);
        assert!(peer.connected);
        assert!(peer.client_of_server);
    }
}
