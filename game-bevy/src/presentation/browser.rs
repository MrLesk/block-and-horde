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

use crate::simulation::{EventId, PlayerId, StableId, StepOutput};

use super::{
    model::{EffectKind, PresentationDiagnostics, PresentationModel, VisualEntity, VisualKind},
    PresentationInbox, GAME_CANVAS_SELECTOR,
};

thread_local! {
    static PENDING_UPDATES: RefCell<PresentationInbox> = RefCell::new(PresentationInbox::default());
    static PENDING_FOCUS: RefCell<Option<Vec<PlayerId>>> = const { RefCell::new(None) };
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

pub(crate) fn enqueue_update(update: StepOutput) {
    PENDING_UPDATES.with(|pending| pending.borrow_mut().push(update));
}

pub(crate) fn enqueue_focus(player_ids: Vec<PlayerId>) {
    PENDING_FOCUS.with(|pending| *pending.borrow_mut() = Some(player_ids));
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
        .insert_resource(winit_settings(active))
        .add_plugins(
            DefaultPlugins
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

fn setup_scene(mut commands: Commands) {
    commands.spawn((
        Sprite::from_color(Color::srgb(0.075, 0.082, 0.086), Vec2::splat(160.0)),
        Transform::from_xyz(0.0, 0.0, -10.0),
    ));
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
        if let Some(entity) = scene.entities.get(&visual.stable_id) {
            let Ok((mut sprite, mut transform)) = rendered.get_mut(*entity) else {
                continue;
            };
            apply_visual(&mut sprite, &mut transform, visual);
        } else {
            let (sprite, transform) = visual_components(visual);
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

fn visual_components(visual: &VisualEntity) -> (Sprite, Transform) {
    let mut sprite = Sprite::from_color(
        visual_color(visual.kind),
        Vec2::new(visual.size.x.max(0.1), visual.size.y.max(0.1)),
    );
    let mut transform = Transform::default();
    apply_visual(&mut sprite, &mut transform, visual);
    (sprite, transform)
}

fn apply_visual(sprite: &mut Sprite, transform: &mut Transform, visual: &VisualEntity) {
    sprite.color = visual_color(visual.kind);
    sprite.custom_size = Some(Vec2::new(visual.size.x.max(0.1), visual.size.y.max(0.1)));
    transform.translation = Vec3::new(visual.position.x, visual.position.y, visual.depth);
    transform.rotation = Quat::from_rotation_z(visual.rotation_radians);
}

fn visual_color(kind: VisualKind) -> Color {
    match kind {
        VisualKind::Player => Color::srgb(0.13, 0.72, 0.86),
        VisualKind::Enemy(crate::simulation::EnemyKind::Zombie) => Color::srgb(0.50, 0.64, 0.31),
        VisualKind::Enemy(crate::simulation::EnemyKind::Runner) => Color::srgb(0.72, 0.76, 0.28),
        VisualKind::Enemy(crate::simulation::EnemyKind::Brute) => Color::srgb(0.52, 0.24, 0.20),
        VisualKind::Enemy(crate::simulation::EnemyKind::Spitter) => Color::srgb(0.52, 0.30, 0.69),
        VisualKind::Projectile(crate::simulation::ProjectileKind::Spit) => {
            Color::srgb(0.67, 0.93, 0.25)
        }
        VisualKind::Projectile(_) => Color::srgb(1.0, 0.66, 0.18),
        VisualKind::Pickup(crate::simulation::PickupKind::Health) => Color::srgb(0.90, 0.22, 0.25),
        VisualKind::Pickup(crate::simulation::PickupKind::Ammunition) => {
            Color::srgb(0.96, 0.76, 0.24)
        }
        VisualKind::Pickup(crate::simulation::PickupKind::BuildUses) => {
            Color::srgb(0.25, 0.70, 0.91)
        }
        VisualKind::ArenaObject(crate::simulation::ArenaObjectKind::Barricade) => {
            Color::srgb(0.56, 0.42, 0.25)
        }
        VisualKind::ArenaObject(crate::simulation::ArenaObjectKind::VolatileDrum)
        | VisualKind::ArenaObject(crate::simulation::ArenaObjectKind::ArenaDrum) => {
            Color::srgb(0.88, 0.35, 0.12)
        }
        VisualKind::ArenaObject(crate::simulation::ArenaObjectKind::TripCharge)
        | VisualKind::ArenaObject(crate::simulation::ArenaObjectKind::RemoteCharge) => {
            Color::srgb(0.97, 0.65, 0.14)
        }
        VisualKind::ArenaObject(crate::simulation::ArenaObjectKind::Entrance) => {
            Color::srgba(0.83, 0.19, 0.14, 0.55)
        }
        VisualKind::ArenaObject(crate::simulation::ArenaObjectKind::SpawnMarker) => {
            Color::srgba(0.84, 0.50, 0.14, 0.45)
        }
        VisualKind::ArenaObject(_) => Color::srgb(0.30, 0.32, 0.33),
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
