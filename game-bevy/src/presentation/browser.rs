use std::{
    cell::{Cell, RefCell},
    collections::BTreeMap,
    time::Duration,
};

use bevy::{
    camera::{OrthographicProjection, Projection, ScalingMode},
    prelude::*,
    window::{PrimaryWindow, RequestRedraw, WindowPlugin, WindowResolution},
    winit::{EventLoopProxyWrapper, UpdateMode, WinitSettings, WinitUserEvent},
};
use wasm_bindgen::JsValue;

use crate::simulation::{
    EventId, PlayerId, PlayerInput, StableId, StepOutput, Vector2, WeaponId, ARENA_WORLD_EXTENT,
};

use super::{
    model::{
        EffectCue, EffectKind, PresentationDiagnostics, PresentationModel, VisualEntity, VisualKind,
    },
    PresentationInbox, GAME_CANVAS_SELECTOR,
};

thread_local! {
    static PENDING_UPDATES: RefCell<PresentationInbox> = RefCell::new(PresentationInbox::default());
    static PENDING_FOCUS: RefCell<Option<Vec<PlayerId>>> = const { RefCell::new(None) };
    static PENDING_PREDICTIONS: RefCell<Vec<PlayerInput>> = const { RefCell::new(Vec::new()) };
    static STARTED: Cell<bool> = const { Cell::new(false) };
    static REQUESTED_ACTIVE: Cell<bool> = const { Cell::new(false) };
    static APPLIED_ACTIVE: Cell<bool> = const { Cell::new(false) };
    static WAKE_PRESENTATION: RefCell<Option<Box<dyn Fn()>>> = RefCell::new(None);
    static DIAGNOSTICS: RefCell<PresentationDiagnostics> = RefCell::new(PresentationDiagnostics::default());
}

#[derive(Component)]
struct PresentationCamera;

#[derive(Component, Clone, Copy, Eq, PartialEq)]
struct PresentedStableId(StableId);

#[derive(Component, Clone)]
struct EffectPart {
    age: f32,
    lifetime: f32,
    size: Vec2,
    alpha: f32,
    scale_from: f32,
    scale_to: f32,
    drift: Vec2,
}

#[derive(Default, Resource)]
struct RenderedScene {
    entity_revision: u64,
    effect_revision: u64,
    camera_revision: u64,
    motion_revision: u64,
    entities: BTreeMap<StableId, Entity>,
    effects: BTreeMap<EventId, Vec<Entity>>,
}

#[derive(Resource)]
struct PresentationActivity {
    active: bool,
}

#[derive(Default, Resource)]
struct PresentationTextures {
    handles: BTreeMap<String, Handle<Image>>,
}

impl PresentationTextures {
    fn get(&mut self, asset_server: &AssetServer, path: String) -> Handle<Image> {
        self.handles
            .entry(path.clone())
            .or_insert_with(|| asset_server.load(path))
            .clone()
    }
}

pub(crate) fn enqueue_update(update: StepOutput) {
    PENDING_UPDATES.with(|pending| pending.borrow_mut().push(update));
}

pub(crate) fn enqueue_focus(player_ids: Vec<PlayerId>) {
    PENDING_FOCUS.with(|pending| *pending.borrow_mut() = Some(player_ids));
}

pub(crate) fn enqueue_prediction(input: PlayerInput) {
    PENDING_PREDICTIONS.with(|pending| {
        let mut pending = pending.borrow_mut();
        pending.push(input);
        if pending.len() > 128 {
            pending.remove(0);
        }
    });
}

pub(crate) fn set_active(active: bool) {
    REQUESTED_ACTIVE.with(|requested| requested.set(active));
    WAKE_PRESENTATION.with(|wake| {
        if let Some(wake) = wake.borrow().as_ref() {
            wake();
        }
    });
}

pub(crate) fn active() -> bool {
    APPLIED_ACTIVE.with(Cell::get)
}

pub(crate) fn diagnostics() -> PresentationDiagnostics {
    DIAGNOSTICS.with(|diagnostics| diagnostics.borrow().clone())
}

fn requested_active() -> bool {
    REQUESTED_ACTIVE.with(Cell::get)
}

pub(crate) fn start() -> Result<(), JsValue> {
    if STARTED.with(Cell::get) {
        return Ok(());
    }
    let document = web_sys::window()
        .and_then(|window| window.document())
        .ok_or_else(|| JsValue::from_str("The browser document is unavailable."))?;
    let canvas_exists = document
        .query_selector(GAME_CANVAS_SELECTOR)
        .map_err(|_| JsValue::from_str("The arena canvas selector is invalid."))?
        .is_some();
    if !canvas_exists {
        return Err(JsValue::from_str("The arena canvas is missing."));
    }
    STARTED.with(|started| started.set(true));

    let active = requested_active();
    APPLIED_ACTIVE.with(|applied| applied.set(active));
    App::new()
        .insert_resource(ClearColor(Color::srgb(0.035, 0.039, 0.043)))
        .insert_resource(PresentationModel::default())
        .insert_resource(PresentationActivity { active })
        .insert_resource(RenderedScene::default())
        .insert_resource(PresentationTextures::default())
        .insert_resource(winit_settings(active))
        .add_plugins(
            DefaultPlugins
                .set(bevy::asset::AssetPlugin {
                    meta_check: bevy::asset::AssetMetaCheck::Never,
                    ..default()
                })
                .set(WindowPlugin {
                    primary_window: Some(Window {
                        title: "Block & Horde".into(),
                        canvas: Some(GAME_CANVAS_SELECTOR.into()),
                        resolution: WindowResolution::new(1280, 720),
                        fit_canvas_to_parent: true,
                        prevent_default_event_handling: false,
                        ..default()
                    }),
                    ..default()
                })
                .set(ImagePlugin::default_nearest()),
        )
        .add_systems(Startup, setup_scene)
        .add_systems(
            Update,
            (
                consume_updates,
                advance_interpolation,
                reconcile_entities,
                apply_interpolation,
                reconcile_effects,
                animate_effects,
                apply_camera,
                publish_diagnostics,
            )
                .chain(),
        )
        .add_systems(PreUpdate, (capture_wake_proxy, apply_activity).chain())
        .run();
    Ok(())
}

fn winit_settings(active: bool) -> WinitSettings {
    let mode = if active {
        UpdateMode::Continuous
    } else {
        UpdateMode::reactive_low_power(Duration::from_secs(60))
    };
    WinitSettings {
        focused_mode: mode,
        unfocused_mode: mode,
    }
}

fn capture_wake_proxy(proxy: Res<EventLoopProxyWrapper>) {
    WAKE_PRESENTATION.with(|wake| {
        let mut wake = wake.borrow_mut();
        if wake.is_none() {
            let proxy = (**proxy).clone();
            *wake = Some(Box::new(move || {
                let _ = proxy.send_event(WinitUserEvent::WakeUp);
            }));
        }
    });
}

fn apply_activity(
    mut activity: ResMut<PresentationActivity>,
    mut settings: ResMut<WinitSettings>,
    mut redraw: MessageWriter<RequestRedraw>,
) {
    let requested = requested_active();
    if activity.active == requested {
        return;
    }
    activity.active = requested;
    *settings = winit_settings(requested);
    APPLIED_ACTIVE.with(|applied| applied.set(requested));
    if requested {
        redraw.write(RequestRedraw);
    }
}

const FLOOR_TILE_WORLD_SIZE: f32 = 2.0;
const FLOOR_TILE_PIXELS: f32 = 64.0;
// Half of each side's boundary opening; entrance markers sit centered inside it.
const BOUNDARY_OPENING_HALF_WIDTH: f32 = FLOOR_TILE_WORLD_SIZE;
const BOUNDARY_SHADOW_WIDTH: f32 = 0.45;
// Accent centers sit on the 2-unit floor grid (odd coordinates) outside the spawn footprint.
const FLOOR_ACCENTS: [(&str, f32, f32); 8] = [
    ("floor-tile-worn", -7.0, 3.0),
    ("floor-tile-worn", 5.0, -5.0),
    ("floor-tile-worn", 1.0, 9.0),
    ("floor-tile-cracked", 9.0, 7.0),
    ("floor-tile-cracked", -9.0, -7.0),
    ("floor-tile-cracked", -11.0, 5.0),
    ("floor-tile-scorched", 7.0, -9.0),
    ("floor-tile-scorched", -3.0, -9.0),
];

fn setup_scene(mut commands: Commands, asset_server: Res<AssetServer>) {
    commands.spawn((
        Sprite::from_color(Color::srgb(0.075, 0.082, 0.086), Vec2::splat(160.0)),
        Transform::from_xyz(0.0, 0.0, -10.0),
    ));
    commands.spawn((
        Sprite {
            image: asset_server.load("game/v1/arena/floor-tile.png"),
            image_mode: SpriteImageMode::Tiled {
                tile_x: true,
                tile_y: true,
                stretch_value: FLOOR_TILE_WORLD_SIZE / FLOOR_TILE_PIXELS,
            },
            custom_size: Some(Vec2::splat(ARENA_WORLD_EXTENT)),
            ..Sprite::default()
        },
        Transform::from_xyz(0.0, 0.0, -9.0),
    ));
    for (name, x, y) in FLOOR_ACCENTS {
        commands.spawn((
            Sprite {
                image: asset_server.load(format!("game/v1/arena/{name}.png")),
                custom_size: Some(Vec2::splat(FLOOR_TILE_WORLD_SIZE)),
                ..Sprite::default()
            },
            Transform::from_xyz(x, y, -8.5),
        ));
    }
    spawn_boundary(&mut commands, &asset_server);
    commands.spawn((
        Camera2d,
        Projection::Orthographic(OrthographicProjection {
            scaling_mode: ScalingMode::FixedVertical {
                viewport_height: 20.0,
            },
            ..OrthographicProjection::default_2d()
        }),
        PresentationCamera,
    ));
}

// Boundary walls are static presentation dressing over the authoritative arena
// clamp; the hazard base of each block faces the fighting floor. The wall and
// corner art fills the inward-facing half of its tile, so the ring center sits
// 0.72 world units outside the boundary to rest the blocks on the floor edge.
const WALL_RING_OFFSET: f32 = 0.72;

fn spawn_boundary(commands: &mut Commands, asset_server: &AssetServer) {
    let wall_image = asset_server.load("game/v1/arena/wall-block.png");
    let corner_image = asset_server.load("game/v1/arena/wall-corner.png");
    let half_extent = ARENA_WORLD_EXTENT * 0.5;
    let ring = half_extent + WALL_RING_OFFSET;

    let tiles_per_side = (ARENA_WORLD_EXTENT / FLOOR_TILE_WORLD_SIZE) as i32;
    for index in 0..tiles_per_side {
        let along = -half_extent + FLOOR_TILE_WORLD_SIZE * (index as f32 + 0.5);
        if along.abs() < BOUNDARY_OPENING_HALF_WIDTH {
            continue;
        }
        for (position, rotation) in [
            (Vec2::new(along, ring), 0.0),
            (Vec2::new(along, -ring), std::f32::consts::PI),
            (Vec2::new(ring, along), -std::f32::consts::FRAC_PI_2),
            (Vec2::new(-ring, along), std::f32::consts::FRAC_PI_2),
        ] {
            commands.spawn((
                Sprite {
                    image: wall_image.clone(),
                    custom_size: Some(Vec2::splat(FLOOR_TILE_WORLD_SIZE)),
                    ..Sprite::default()
                },
                Transform::from_xyz(position.x, position.y, -8.0)
                    .with_rotation(Quat::from_rotation_z(rotation)),
            ));
        }
    }
    for (corner, rotation) in [
        (Vec2::new(ring, ring), 0.0),
        (Vec2::new(-ring, ring), std::f32::consts::FRAC_PI_2),
        (Vec2::new(-ring, -ring), std::f32::consts::PI),
        (Vec2::new(ring, -ring), -std::f32::consts::FRAC_PI_2),
    ] {
        commands.spawn((
            Sprite {
                image: corner_image.clone(),
                custom_size: Some(Vec2::splat(FLOOR_TILE_WORLD_SIZE)),
                ..Sprite::default()
            },
            Transform::from_xyz(corner.x, corner.y, -8.0)
                .with_rotation(Quat::from_rotation_z(rotation)),
        ));
    }

    // A darkened rim inside the wall line separates the blocks from the
    // concrete floor and breaks with the wall ring at each entrance opening.
    let segment_length = half_extent - BOUNDARY_OPENING_HALF_WIDTH;
    let segment_center = BOUNDARY_OPENING_HALF_WIDTH + segment_length * 0.5;
    let inset = half_extent - BOUNDARY_SHADOW_WIDTH * 0.5;
    for along in [-segment_center, segment_center] {
        for (position, size) in [
            (
                Vec2::new(along, inset),
                Vec2::new(segment_length, BOUNDARY_SHADOW_WIDTH),
            ),
            (
                Vec2::new(along, -inset),
                Vec2::new(segment_length, BOUNDARY_SHADOW_WIDTH),
            ),
            (
                Vec2::new(inset, along),
                Vec2::new(BOUNDARY_SHADOW_WIDTH, segment_length),
            ),
            (
                Vec2::new(-inset, along),
                Vec2::new(BOUNDARY_SHADOW_WIDTH, segment_length),
            ),
        ] {
            commands.spawn((
                Sprite::from_color(Color::srgba(0.0, 0.0, 0.0, 0.4), size),
                Transform::from_xyz(position.x, position.y, -8.4),
            ));
        }
    }
}

fn consume_updates(
    activity: Res<PresentationActivity>,
    mut model: ResMut<PresentationModel>,
    windows: Query<&Window, With<PrimaryWindow>>,
) {
    if !activity.active {
        return;
    }
    if let Ok(window) = windows.single() {
        let width = window.resolution.physical_width() as f32;
        let height = window.resolution.physical_height() as f32;
        if height > 0.0 {
            model.set_viewport_aspect(width / height);
        }
    }
    PENDING_FOCUS.with(|pending| {
        if let Some(player_ids) = pending.borrow_mut().take() {
            model.set_focus(player_ids);
        }
    });
    PENDING_UPDATES.with(|pending| {
        for update in pending.borrow_mut().drain() {
            model.apply(update);
        }
    });
    PENDING_PREDICTIONS.with(|pending| {
        for input in pending.borrow_mut().drain(..) {
            model.apply_local_prediction(&input);
        }
    });
}

fn advance_interpolation(
    activity: Res<PresentationActivity>,
    time: Res<Time>,
    mut model: ResMut<PresentationModel>,
) {
    if !activity.active {
        return;
    }
    model.advance_interpolation(time.delta_secs());
}

fn reconcile_entities(
    mut commands: Commands,
    activity: Res<PresentationActivity>,
    model: Res<PresentationModel>,
    mut scene: ResMut<RenderedScene>,
    asset_server: Res<AssetServer>,
    mut textures: ResMut<PresentationTextures>,
    mut rendered: Query<(&mut Sprite, &mut Transform), With<PresentedStableId>>,
) {
    if !activity.active {
        return;
    }
    let (entity_revision, _, _, _) = model.revisions();
    if scene.entity_revision == entity_revision {
        return;
    }

    let existing = scene.entities.clone();
    for (stable_id, entity) in existing {
        if !model.entities().contains_key(&stable_id) {
            commands.entity(entity).despawn();
            scene.entities.remove(&stable_id);
        }
    }

    for visual in model.entities().values() {
        let image = textures.get(&asset_server, visual_texture_path(visual));
        if let Some(entity) = scene.entities.get(&visual.stable_id) {
            let Ok((mut sprite, mut transform)) = rendered.get_mut(*entity) else {
                continue;
            };
            apply_visual(&mut sprite, &mut transform, visual, image);
        } else {
            let (sprite, transform) = visual_components(visual, image);
            let entity = commands
                .spawn((PresentedStableId(visual.stable_id), sprite, transform))
                .id();
            scene.entities.insert(visual.stable_id, entity);
        }
    }
    scene.entity_revision = entity_revision;
}

fn apply_interpolation(
    activity: Res<PresentationActivity>,
    model: Res<PresentationModel>,
    mut scene: ResMut<RenderedScene>,
    mut transforms: Query<&mut Transform, With<PresentedStableId>>,
) {
    if !activity.active {
        return;
    }
    let (_, _, _, motion_revision) = model.revisions();
    if scene.motion_revision == motion_revision {
        return;
    }
    for stable_id in model.moving_ids() {
        let (Some(entity), Some(visual)) = (
            scene.entities.get(&stable_id),
            model.entities().get(&stable_id),
        ) else {
            continue;
        };
        if let Ok(mut transform) = transforms.get_mut(*entity) {
            transform.translation = Vec3::new(visual.position.x, visual.position.y, visual.depth);
        }
    }
    scene.motion_revision = motion_revision;
}

fn reconcile_effects(
    mut commands: Commands,
    activity: Res<PresentationActivity>,
    model: Res<PresentationModel>,
    mut scene: ResMut<RenderedScene>,
    asset_server: Res<AssetServer>,
    mut textures: ResMut<PresentationTextures>,
) {
    if !activity.active {
        return;
    }
    let (_, effect_revision, _, _) = model.revisions();
    if scene.effect_revision == effect_revision {
        return;
    }

    let existing = scene.effects.clone();
    for (event_id, entities) in existing {
        if !model.effects().contains_key(&event_id) {
            for entity in entities {
                commands.entity(entity).despawn();
            }
            scene.effects.remove(&event_id);
        }
    }
    for effect in model.effects().values() {
        if scene.effects.contains_key(&effect.event_id) {
            continue;
        }
        let entities = effect_parts(effect)
            .into_iter()
            .map(|spec| {
                let image = textures.get(&asset_server, spec.texture.to_string());
                commands
                    .spawn((
                        Sprite {
                            image,
                            custom_size: Some(spec.part.size * spec.part.scale_from),
                            color: spec.tint.with_alpha(spec.part.alpha),
                            ..Sprite::default()
                        },
                        Transform::from_xyz(spec.position.x, spec.position.y, spec.z)
                            .with_rotation(Quat::from_rotation_z(spec.rotation)),
                        spec.part,
                    ))
                    .id()
            })
            .collect();
        scene.effects.insert(effect.event_id, entities);
    }
    scene.effect_revision = effect_revision;
}

fn animate_effects(
    activity: Res<PresentationActivity>,
    time: Res<Time>,
    mut parts: Query<(&mut EffectPart, &mut Sprite, &mut Transform)>,
) {
    if !activity.active {
        return;
    }
    let delta = time.delta_secs();
    if delta <= 0.0 {
        return;
    }
    for (mut part, mut sprite, mut transform) in &mut parts {
        part.age = (part.age + delta).min(part.lifetime);
        let progress = part.age / part.lifetime;
        let eased = 1.0 - (1.0 - progress) * (1.0 - progress);
        let scale = part.scale_from + (part.scale_to - part.scale_from) * eased;
        sprite.custom_size = Some(part.size * scale);
        sprite.color = sprite.color.with_alpha(part.alpha * (1.0 - progress));
        transform.translation.x += part.drift.x * delta;
        transform.translation.y += part.drift.y * delta;
    }
}

fn apply_camera(
    activity: Res<PresentationActivity>,
    model: Res<PresentationModel>,
    mut scene: ResMut<RenderedScene>,
    mut cameras: Query<(&mut Transform, &mut Projection), With<PresentationCamera>>,
) {
    if !activity.active {
        return;
    }
    let (_, _, camera_revision, _) = model.revisions();
    if scene.camera_revision == camera_revision {
        return;
    }
    let Ok((mut transform, mut projection)) = cameras.single_mut() else {
        return;
    };
    let camera = model.camera();
    transform.translation.x = camera.center.x;
    transform.translation.y = camera.center.y;
    if let Projection::Orthographic(projection) = projection.as_mut() {
        projection.scaling_mode = ScalingMode::FixedVertical {
            viewport_height: camera.vertical_world_size,
        };
    }
    scene.camera_revision = camera_revision;
}

fn publish_diagnostics(activity: Res<PresentationActivity>, model: Res<PresentationModel>) {
    if !activity.active {
        return;
    }
    DIAGNOSTICS.with(|diagnostics| *diagnostics.borrow_mut() = model.diagnostics());
}

fn visual_components(visual: &VisualEntity, image: Handle<Image>) -> (Sprite, Transform) {
    let mut sprite = Sprite::from_image(image.clone());
    let mut transform = Transform::default();
    apply_visual(&mut sprite, &mut transform, visual, image);
    (sprite, transform)
}

fn apply_visual(
    sprite: &mut Sprite,
    transform: &mut Transform,
    visual: &VisualEntity,
    image: Handle<Image>,
) {
    sprite.image = image;
    sprite.color = Color::WHITE;
    sprite.custom_size = Some(Vec2::new(visual.size.x.max(0.1), visual.size.y.max(0.1)));
    transform.translation = Vec3::new(visual.position.x, visual.position.y, visual.depth);
    transform.rotation = if matches!(visual.kind, VisualKind::Player | VisualKind::Enemy(_)) {
        Quat::IDENTITY
    } else {
        Quat::from_rotation_z(visual.rotation_radians)
    };
}

fn visual_texture_path(visual: &VisualEntity) -> String {
    let path = match visual.kind {
        VisualKind::Player => return player_texture_path(visual),
        VisualKind::Enemy(kind) => {
            let enemy = match kind {
                crate::simulation::EnemyKind::Zombie => "zombie",
                crate::simulation::EnemyKind::Runner => "runner",
                crate::simulation::EnemyKind::Brute => "brute",
                crate::simulation::EnemyKind::Spitter => "spitter",
            };
            return format!(
                "game/v1/characters/enemy-{enemy}-{}.png",
                direction_name(visual.rotation_radians)
            );
        }
        VisualKind::Projectile(kind) => match kind {
            crate::simulation::ProjectileKind::SidearmRound => "projectiles/sidearm-round.png",
            crate::simulation::ProjectileKind::ScattergunPellet => {
                "projectiles/scattergun-pellet.png"
            }
            crate::simulation::ProjectileKind::Grenade => "projectiles/grenade.png",
            crate::simulation::ProjectileKind::RepeaterRound => "projectiles/repeater-round.png",
            crate::simulation::ProjectileKind::Bolt => "projectiles/bolt.png",
            crate::simulation::ProjectileKind::BreachRound => "projectiles/breach-round.png",
            crate::simulation::ProjectileKind::Spit => "projectiles/spit.png",
        },
        VisualKind::Pickup(kind) => match kind {
            crate::simulation::PickupKind::Health => "pickups/health.png",
            crate::simulation::PickupKind::Ammunition => "pickups/ammo.png",
            crate::simulation::PickupKind::BuildUses => "pickups/grenades.png",
        },
        VisualKind::ArenaObject(kind) => match kind {
            crate::simulation::ArenaObjectKind::StaticWall => "arena/wall-block.png",
            crate::simulation::ArenaObjectKind::Entrance => "arena/entrance-marker.png",
            crate::simulation::ArenaObjectKind::SpawnMarker => "arena/spawn-marker.png",
            crate::simulation::ArenaObjectKind::Crate => "breakables/crate.png",
            crate::simulation::ArenaObjectKind::ArenaDrum => "breakables/barrel.png",
            crate::simulation::ArenaObjectKind::Barricade => "arena/buildable-wall.png",
            crate::simulation::ArenaObjectKind::VolatileDrum => "weapons/volatile-drum.png",
            crate::simulation::ArenaObjectKind::TripCharge => "weapons/trip-charge.png",
            crate::simulation::ArenaObjectKind::RemoteCharge => "weapons/remote-charge.png",
        },
    };
    format!("game/v1/{path}")
}

fn player_texture_path(visual: &VisualEntity) -> String {
    let number = visual
        .player_id
        .as_ref()
        .and_then(|player_id| player_id.0.rsplit('-').next())
        .and_then(|value| value.parse::<usize>().ok())
        .filter(|number| *number > 0)
        .unwrap_or(1);
    let palette = (number - 1) % 16 + 1;
    format!(
        "game/v1/characters/player-p{palette:02}-{}.png",
        direction_name(visual.rotation_radians)
    )
}

fn direction_name(rotation_radians: f32) -> &'static str {
    let octant = (rotation_radians / std::f32::consts::FRAC_PI_4).round() as i32;
    match octant.rem_euclid(8) {
        0 => "east",
        1 => "northeast",
        2 => "north",
        3 => "northwest",
        4 => "west",
        5 => "southwest",
        6 => "south",
        _ => "southeast",
    }
}

const EFFECT_Z: f32 = 8.0;
const MUZZLE_FLASH: &str = "game/v1/effects/muzzle-flash.png";
const HIT_SPARK: &str = "game/v1/effects/hit-spark.png";
const EXPLOSION_CORE: &str = "game/v1/effects/explosion-core.png";
const BLAST_RING: &str = "game/v1/effects/blast-ring.png";
const GROUND_GLOW: &str = "game/v1/effects/ground-shadow.png";
const REVIVE_PULSE: &str = "game/v1/effects/revive-pulse.png";

struct EffectPartSpec {
    texture: &'static str,
    position: Vec2,
    rotation: f32,
    z: f32,
    tint: Color,
    part: EffectPart,
}

impl EffectPartSpec {
    fn new(
        texture: &'static str,
        position: Vec2,
        size: Vec2,
        tint: Color,
        alpha: f32,
        lifetime: f32,
    ) -> Self {
        Self {
            texture,
            position,
            rotation: 0.0,
            z: EFFECT_Z,
            tint,
            part: EffectPart {
                age: 0.0,
                lifetime,
                size,
                alpha,
                scale_from: 1.0,
                scale_to: 1.0,
                drift: Vec2::ZERO,
            },
        }
    }

    fn scaled(mut self, from: f32, to: f32) -> Self {
        self.part.scale_from = from;
        self.part.scale_to = to;
        self
    }

    fn rotated(mut self, radians: f32) -> Self {
        self.rotation = radians;
        self
    }

    fn drifting(mut self, drift: Vec2) -> Self {
        self.part.drift = drift;
        self
    }

    fn layered(mut self, z: f32) -> Self {
        self.z = z;
        self
    }
}

fn world(position: Vector2) -> Vec2 {
    Vec2::new(position.x, position.y)
}

fn effect_parts(effect: &EffectCue) -> Vec<EffectPartSpec> {
    let center = world(effect.position);
    // Deterministic per-event rotation so repeated cues do not look stamped.
    let variant = (effect.event_id.0 % 8) as f32 * std::f32::consts::FRAC_PI_4;
    match &effect.kind {
        EffectKind::WeaponFire {
            weapon,
            aim_radians,
        } => muzzle_parts(*weapon, center, *aim_radians),
        EffectKind::Damage => vec![EffectPartSpec::new(
            HIT_SPARK,
            center,
            Vec2::splat(effect.diameter),
            Color::WHITE,
            0.9,
            0.18,
        )
        .rotated(variant)
        .scaled(1.0, 0.7)
        .layered(EFFECT_Z + 0.1)],
        EffectKind::Explosion {
            affected_directions,
        } => {
            let radius = (effect.diameter * 0.5).max(0.4);
            let mut parts = vec![
                EffectPartSpec::new(
                    EXPLOSION_CORE,
                    center,
                    Vec2::splat(radius * 1.15),
                    Color::WHITE,
                    0.95,
                    0.3,
                )
                .rotated(variant)
                .scaled(0.75, 1.2)
                .layered(EFFECT_Z + 0.05),
                EffectPartSpec::new(
                    BLAST_RING,
                    center,
                    Vec2::splat(effect.diameter),
                    Color::WHITE,
                    0.85,
                    0.42,
                )
                .scaled(0.35, 1.0),
            ];
            for index in 0..5 {
                let angle = variant + index as f32 * std::f32::consts::TAU / 5.0;
                let direction = Vec2::from_angle(angle);
                parts.push(
                    EffectPartSpec::new(
                        HIT_SPARK,
                        center + direction * radius * 0.5,
                        Vec2::splat((radius * 0.45).clamp(0.2, 0.7)),
                        Color::WHITE,
                        0.9,
                        0.32,
                    )
                    .rotated(angle)
                    .scaled(1.0, 0.55)
                    .drifting(direction * radius * 1.8)
                    .layered(EFFECT_Z + 0.1),
                );
            }
            for direction in affected_directions {
                let direction = world(*direction);
                parts.push(
                    EffectPartSpec::new(
                        MUZZLE_FLASH,
                        center + direction * radius * 0.6,
                        Vec2::new(radius * 0.9, radius * 0.22),
                        Color::WHITE,
                        0.7,
                        0.3,
                    )
                    .rotated(direction.to_angle())
                    .scaled(1.0, 1.3)
                    .drifting(direction * radius * 2.2)
                    .layered(EFFECT_Z + 0.08),
                );
            }
            parts
        }
        EffectKind::Pickup => {
            let tint = Color::srgb(0.5, 1.0, 0.65);
            vec![
                EffectPartSpec::new(
                    GROUND_GLOW,
                    center,
                    Vec2::splat(effect.diameter),
                    tint,
                    0.8,
                    0.26,
                )
                .scaled(0.6, 1.0)
                .layered(EFFECT_Z - 0.1),
                EffectPartSpec::new(
                    BLAST_RING,
                    center,
                    Vec2::splat(effect.diameter),
                    tint,
                    0.5,
                    0.28,
                )
                .scaled(0.45, 1.0),
            ]
        }
        EffectKind::PlacementRejected => vec![EffectPartSpec::new(
            GROUND_GLOW,
            center,
            Vec2::splat(effect.diameter),
            Color::srgb(1.0, 0.3, 0.28),
            0.75,
            0.28,
        )
        .scaled(0.85, 1.05)],
        EffectKind::Destruction => {
            let mut parts = vec![EffectPartSpec::new(
                GROUND_GLOW,
                center,
                Vec2::splat(effect.diameter),
                Color::srgb(0.62, 0.57, 0.5),
                0.7,
                0.32,
            )
            .scaled(0.7, 1.2)
            .layered(EFFECT_Z - 0.1)];
            for index in 0..3 {
                let angle = variant + index as f32 * std::f32::consts::TAU / 3.0;
                let direction = Vec2::from_angle(angle);
                parts.push(
                    EffectPartSpec::new(
                        HIT_SPARK,
                        center + direction * effect.diameter * 0.25,
                        Vec2::splat(effect.diameter * 0.35),
                        Color::srgb(1.0, 0.85, 0.6),
                        0.85,
                        0.28,
                    )
                    .rotated(angle)
                    .scaled(1.0, 0.6)
                    .drifting(direction * effect.diameter * 0.8)
                    .layered(EFFECT_Z + 0.1),
                );
            }
            parts
        }
        EffectKind::EnemyDefeat => vec![EffectPartSpec::new(
            HIT_SPARK,
            center,
            Vec2::splat(effect.diameter * 0.8),
            Color::srgb(0.86, 0.9, 0.45),
            0.75,
            0.22,
        )
        .rotated(variant)
        .scaled(1.0, 0.65)],
        EffectKind::Milestone => vec![EffectPartSpec::new(
            BLAST_RING,
            center,
            Vec2::splat(effect.diameter),
            Color::srgb(0.35, 0.95, 0.6),
            0.5,
            0.45,
        )
        .scaled(0.5, 1.0)],
        EffectKind::Wave { entrance_positions } => entrance_positions
            .iter()
            .flat_map(|position| {
                let entrance = world(*position);
                [
                    EffectPartSpec::new(
                        BLAST_RING,
                        entrance,
                        Vec2::splat(effect.diameter),
                        Color::srgb(1.0, 0.45, 0.25),
                        0.6,
                        0.55,
                    )
                    .scaled(0.35, 1.0),
                    EffectPartSpec::new(
                        GROUND_GLOW,
                        entrance,
                        Vec2::splat(effect.diameter * 0.55),
                        Color::srgb(1.0, 0.5, 0.3),
                        0.4,
                        0.5,
                    )
                    .scaled(0.7, 1.05)
                    .layered(EFFECT_Z - 0.1),
                ]
            })
            .collect(),
        EffectKind::PlayerDown => vec![
            EffectPartSpec::new(
                BLAST_RING,
                center,
                Vec2::splat(effect.diameter * 1.15),
                Color::srgb(1.0, 0.28, 0.22),
                0.8,
                0.42,
            )
            .scaled(0.5, 1.0),
            EffectPartSpec::new(
                GROUND_GLOW,
                center,
                Vec2::splat(effect.diameter * 0.85),
                Color::srgb(1.0, 0.3, 0.25),
                0.5,
                0.4,
            )
            .scaled(0.8, 1.05)
            .layered(EFFECT_Z - 0.1),
        ],
        EffectKind::PlayerRevive => vec![EffectPartSpec::new(
            REVIVE_PULSE,
            center,
            Vec2::splat(effect.diameter * 1.1),
            Color::WHITE,
            0.9,
            0.42,
        )
        .scaled(0.55, 1.0)],
        EffectKind::MatchEnd => vec![EffectPartSpec::new(
            BLAST_RING,
            center,
            Vec2::splat(effect.diameter),
            Color::srgb(0.55, 0.68, 0.85),
            0.4,
            0.55,
        )
        .scaled(0.5, 1.0)],
    }
}

// Weapon-specific muzzle and launch cues; build tools and throwables pulse
// instead of flashing so placement never reads as gunfire.
fn muzzle_parts(weapon: WeaponId, origin: Vec2, aim_radians: f32) -> Vec<EffectPartSpec> {
    let direction = Vec2::from_angle(aim_radians);
    let muzzle = origin + direction * 0.5;
    let flash = |size: Vec2, alpha: f32| {
        EffectPartSpec::new(MUZZLE_FLASH, muzzle, size, Color::WHITE, alpha, 0.13)
            .rotated(aim_radians)
            .scaled(1.0, 1.25)
            .layered(EFFECT_Z + 0.1)
    };
    match weapon {
        WeaponId::Sidearm => vec![flash(Vec2::new(0.42, 0.3), 0.95)],
        WeaponId::Scattergun => vec![flash(Vec2::new(0.5, 0.95), 0.95)],
        WeaponId::Repeater => vec![flash(Vec2::new(0.55, 0.26), 0.9)],
        WeaponId::BoltDriver => vec![EffectPartSpec::new(
            MUZZLE_FLASH,
            origin + direction * 0.8,
            Vec2::new(1.15, 0.3),
            Color::WHITE,
            0.95,
            0.13,
        )
        .rotated(aim_radians)
        .scaled(1.0, 1.3)
        .layered(EFFECT_Z + 0.1)],
        WeaponId::BreachLauncher => vec![
            flash(Vec2::new(0.65, 0.5), 0.95),
            EffectPartSpec::new(
                BLAST_RING,
                muzzle,
                Vec2::splat(0.55),
                Color::WHITE,
                0.7,
                0.16,
            )
            .scaled(0.5, 1.0),
        ],
        WeaponId::Grenade
        | WeaponId::Barricade
        | WeaponId::VolatileDrum
        | WeaponId::TripCharge
        | WeaponId::RemoteCharge => vec![EffectPartSpec::new(
            BLAST_RING,
            origin + direction * 0.4,
            Vec2::splat(0.45),
            Color::srgb(0.9, 0.85, 0.7),
            0.55,
            0.16,
        )
        .scaled(0.5, 1.0)],
    }
}
