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

use crate::simulation::{EventId, PlayerId, PlayerInput, StableId, StepOutput, ARENA_WORLD_EXTENT};

use super::{
    model::{EffectKind, PresentationDiagnostics, PresentationModel, VisualEntity, VisualKind},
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

#[derive(Component, Clone, Copy, Eq, PartialEq)]
struct PresentedEventId(EventId);

#[derive(Default, Resource)]
struct RenderedScene {
    entity_revision: u64,
    effect_revision: u64,
    camera_revision: u64,
    motion_revision: u64,
    entities: BTreeMap<StableId, Entity>,
    effects: BTreeMap<EventId, Entity>,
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
) {
    if !activity.active {
        return;
    }
    let (_, effect_revision, _, _) = model.revisions();
    if scene.effect_revision == effect_revision {
        return;
    }

    let existing = scene.effects.clone();
    for (event_id, entity) in existing {
        if !model.effects().contains_key(&event_id) {
            commands.entity(entity).despawn();
            scene.effects.remove(&event_id);
        }
    }
    for effect in model.effects().values() {
        if scene.effects.contains_key(&effect.event_id) {
            continue;
        }
        let entity = commands
            .spawn((
                PresentedEventId(effect.event_id),
                Sprite::from_color(
                    effect_color(effect.kind),
                    Vec2::splat(effect.diameter.max(0.1)),
                ),
                Transform::from_xyz(effect.position.x, effect.position.y, 8.0),
            ))
            .id();
        scene.effects.insert(effect.event_id, entity);
    }
    scene.effect_revision = effect_revision;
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

fn effect_color(kind: EffectKind) -> Color {
    match kind {
        EffectKind::Damage | EffectKind::PlayerDown | EffectKind::PlacementRejected => {
            Color::srgba(0.96, 0.18, 0.16, 0.46)
        }
        EffectKind::Explosion | EffectKind::WeaponFire | EffectKind::Destruction => {
            Color::srgba(1.0, 0.48, 0.10, 0.42)
        }
        EffectKind::Pickup | EffectKind::PlayerRevive | EffectKind::Milestone => {
            Color::srgba(0.20, 0.86, 0.58, 0.42)
        }
        EffectKind::EnemyDefeat => Color::srgba(0.78, 0.84, 0.28, 0.36),
        EffectKind::Wave | EffectKind::MatchEnd => Color::srgba(0.22, 0.68, 0.91, 0.34),
    }
}
