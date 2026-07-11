use std::collections::{BTreeMap, BTreeSet};

use bevy_ecs::prelude::Resource;
use serde::Serialize;

use crate::simulation::{
    ArenaObjectKind, ArenaObjectStatus, EnemyKind, EventId, GameplayEvent, GameplayEventKind,
    GameplaySnapshot, MatchId, PickupKind, PlayerId, PlayerInput, PlayerStatus, ProjectileKind,
    StableId, StepOutput, Vector2, WeaponId,
};

use super::normalize_focus;

const CAMERA_PADDING: f32 = 2.5;
const CAMERA_MIN_HALF_HEIGHT: f32 = 5.5;
const CAMERA_OVERVIEW_HALF_HEIGHT: f32 = 10.0;
const MAX_EXPLOSION_STREAKS: usize = 6;
const SNAPSHOT_INTERPOLATION_HZ: f32 = 20.0;
const LARGE_CORRECTION_DISTANCE: f32 = 3.0;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct CameraFrame {
    pub center: Vector2,
    pub vertical_world_size: f32,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PresentationDiagnostics {
    pub focused_player_count: usize,
    pub presented_player_count: usize,
    pub camera_center: Vector2,
    pub camera_vertical_world_size: f32,
}

impl Default for PresentationDiagnostics {
    fn default() -> Self {
        let camera = CameraFrame::default();
        Self {
            focused_player_count: 0,
            presented_player_count: 0,
            camera_center: camera.center,
            camera_vertical_world_size: camera.vertical_world_size,
        }
    }
}

impl Default for CameraFrame {
    fn default() -> Self {
        Self {
            center: Vector2 { x: 0.0, y: 0.0 },
            vertical_world_size: CAMERA_OVERVIEW_HALF_HEIGHT * 2.0,
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum VisualKind {
    Player,
    Enemy(EnemyKind),
    Projectile(ProjectileKind),
    Pickup(PickupKind),
    ArenaObject(ArenaObjectKind),
}

#[derive(Clone, Debug, PartialEq)]
pub(crate) struct VisualEntity {
    pub stable_id: StableId,
    pub player_id: Option<PlayerId>,
    pub kind: VisualKind,
    pub position: Vector2,
    pub size: Vector2,
    pub rotation_radians: f32,
    pub depth: f32,
    pub selected_weapon: Option<WeaponId>,
}

#[derive(Clone, Debug, PartialEq)]
pub(crate) enum EffectKind {
    WeaponFire { weapon: WeaponId, aim_radians: f32 },
    Damage,
    Explosion { affected_directions: Vec<Vector2> },
    Pickup,
    PlacementRejected,
    Destruction,
    EnemyDefeat,
    Milestone,
    Wave { entrance_positions: Vec<Vector2> },
    PlayerDown,
    PlayerRevive,
    MatchEnd,
}

fn effect_lifetime_ticks(kind: &EffectKind) -> u64 {
    match kind {
        EffectKind::WeaponFire { .. } => 9,
        EffectKind::Damage => 12,
        EffectKind::EnemyDefeat => 15,
        EffectKind::Pickup | EffectKind::PlacementRejected => 18,
        EffectKind::Destruction => 21,
        EffectKind::Explosion { .. } | EffectKind::PlayerDown | EffectKind::PlayerRevive => 27,
        EffectKind::Milestone => 30,
        EffectKind::Wave { .. } | EffectKind::MatchEnd => 36,
    }
}

#[derive(Clone, Debug, PartialEq)]
pub(crate) struct EffectCue {
    pub event_id: EventId,
    pub kind: EffectKind,
    pub position: Vector2,
    pub diameter: f32,
    pub expires_at_host_tick: u64,
}

#[derive(Default, Resource)]
pub struct PresentationModel {
    entities: BTreeMap<StableId, VisualEntity>,
    effects: BTreeMap<EventId, EffectCue>,
    interpolation: BTreeMap<StableId, (Vector2, Vector2)>,
    moved_ids: BTreeSet<StableId>,
    retired_match_ids: BTreeSet<MatchId>,
    focus_player_ids: Vec<PlayerId>,
    alive_player_ids: BTreeSet<PlayerId>,
    prediction_fire_down: BTreeSet<PlayerId>,
    prediction_effect_sequence: u64,
    match_id: Option<MatchId>,
    snapshot_sequence: Option<u64>,
    last_event_id: Option<EventId>,
    host_tick: u64,
    viewport_aspect: f32,
    interpolation_elapsed: f32,
    camera: CameraFrame,
    entity_revision: u64,
    effect_revision: u64,
    camera_revision: u64,
    motion_revision: u64,
}

impl PresentationModel {
    pub fn set_focus(&mut self, player_ids: Vec<PlayerId>) {
        let player_ids = normalize_focus(player_ids);
        if self.focus_player_ids != player_ids {
            self.focus_player_ids = player_ids;
            self.reframe_camera();
        }
    }

    pub fn set_viewport_aspect(&mut self, aspect: f32) {
        if aspect.is_finite()
            && aspect > 0.0
            && (self.viewport_aspect - aspect).abs() > f32::EPSILON
        {
            self.viewport_aspect = aspect;
            self.reframe_camera();
        }
    }

    pub fn apply(&mut self, mut output: StepOutput) -> bool {
        let previous_entities = self.entities.clone();
        let had_publications = !output.publications.is_empty();
        let mut accepted = false;
        for snapshot in output.publications {
            accepted |= self.accept_snapshot(snapshot);
        }
        if had_publications && !accepted {
            return false;
        }

        output.events.sort_by_key(|event| event.event_id);
        for event in output.events {
            self.apply_event(event, &previous_entities);
        }

        let effects_before = self.effects.len();
        self.effects
            .retain(|_, effect| effect.expires_at_host_tick > self.host_tick);
        if self.effects.len() != effects_before {
            self.effect_revision = self.effect_revision.wrapping_add(1);
        }
        self.reframe_camera();
        true
    }

    pub fn advance_interpolation(&mut self, delta_seconds: f32) {
        if self.interpolation.is_empty() || !delta_seconds.is_finite() || delta_seconds <= 0.0 {
            return;
        }
        self.interpolation_elapsed += delta_seconds;
        self.moved_ids.clear();
        let amount = (self.interpolation_elapsed * SNAPSHOT_INTERPOLATION_HZ).min(1.0);
        let mut changed = false;
        for (stable_id, (start, target)) in &self.interpolation {
            let Some(entity) = self.entities.get_mut(stable_id) else {
                continue;
            };
            let position = Vector2 {
                x: start.x + (target.x - start.x) * amount,
                y: start.y + (target.y - start.y) * amount,
            };
            if entity.position != position {
                entity.position = position;
                if matches!(entity.kind, VisualKind::Player | VisualKind::Enemy(_)) {
                    entity.depth = actor_depth(position.y);
                }
                changed = true;
                self.moved_ids.insert(*stable_id);
            }
        }
        if changed {
            self.motion_revision = self.motion_revision.wrapping_add(1);
            self.reframe_camera();
        }
        if amount >= 1.0 {
            self.interpolation.clear();
        }
    }

    pub fn apply_local_prediction(&mut self, input: &PlayerInput) {
        if !self.alive_player_ids.contains(&input.player_id) {
            self.prediction_fire_down.remove(&input.player_id);
            return;
        }
        let Some(stable_id) = self.entities.iter().find_map(|(stable_id, entity)| {
            (entity.kind == VisualKind::Player
                && entity.player_id.as_ref() == Some(&input.player_id))
            .then_some(*stable_id)
        }) else {
            return;
        };
        let Some(entity) = self.entities.get_mut(&stable_id) else {
            return;
        };
        let weapon = entity.selected_weapon.unwrap_or(WeaponId::Sidearm);
        let base = self
            .interpolation
            .remove(&stable_id)
            .map_or(entity.position, |(_, target)| target);
        let position =
            crate::simulation::predict_unobstructed_player_position(base, input.movement);
        let rotation = aim_rotation(input.aim);
        if entity.position != position || entity.rotation_radians != rotation {
            entity.position = position;
            entity.rotation_radians = rotation;
            entity.depth = actor_depth(position.y);
            self.moved_ids.insert(stable_id);
            self.entity_revision = self.entity_revision.wrapping_add(1);
            self.motion_revision = self.motion_revision.wrapping_add(1);
            self.reframe_camera();
        }

        let fire_edge = input.fire && self.prediction_fire_down.insert(input.player_id.clone());
        if !input.fire {
            self.prediction_fire_down.remove(&input.player_id);
        }
        if fire_edge {
            let event_id = EventId(u64::MAX - self.prediction_effect_sequence);
            self.prediction_effect_sequence = self.prediction_effect_sequence.wrapping_add(1);
            let kind = EffectKind::WeaponFire {
                weapon,
                aim_radians: rotation,
            };
            let expires_at_host_tick = self.host_tick.saturating_add(effect_lifetime_ticks(&kind));
            self.effects.insert(
                event_id,
                EffectCue {
                    event_id,
                    kind,
                    position,
                    diameter: 0.8,
                    expires_at_host_tick,
                },
            );
            self.effect_revision = self.effect_revision.wrapping_add(1);
        }
    }

    pub fn camera(&self) -> CameraFrame {
        self.camera
    }

    pub fn match_id(&self) -> Option<&MatchId> {
        self.match_id.as_ref()
    }

    pub fn diagnostics(&self) -> PresentationDiagnostics {
        PresentationDiagnostics {
            focused_player_count: self.focus_player_ids.len(),
            presented_player_count: self
                .entities
                .values()
                .filter(|entity| entity.kind == VisualKind::Player)
                .count(),
            camera_center: self.camera.center,
            camera_vertical_world_size: self.camera.vertical_world_size,
        }
    }

    #[cfg(target_arch = "wasm32")]
    pub(crate) fn revisions(&self) -> (u64, u64, u64, u64) {
        (
            self.entity_revision,
            self.effect_revision,
            self.camera_revision,
            self.motion_revision,
        )
    }

    #[cfg(target_arch = "wasm32")]
    pub(crate) fn entities(&self) -> &BTreeMap<StableId, VisualEntity> {
        &self.entities
    }

    #[cfg(target_arch = "wasm32")]
    pub(crate) fn effects(&self) -> &BTreeMap<EventId, EffectCue> {
        &self.effects
    }

    #[cfg(target_arch = "wasm32")]
    pub(crate) fn moving_ids(&self) -> impl Iterator<Item = StableId> + '_ {
        self.moved_ids.iter().copied()
    }

    fn accept_snapshot(&mut self, snapshot: GameplaySnapshot) -> bool {
        let new_match = self.match_id.as_ref() != Some(&snapshot.match_id);
        if new_match && self.retired_match_ids.contains(&snapshot.match_id) {
            return false;
        }
        if !new_match
            && self
                .snapshot_sequence
                .is_some_and(|sequence| snapshot.snapshot_sequence <= sequence)
        {
            return false;
        }

        if new_match {
            if let Some(previous) = self.match_id.replace(snapshot.match_id.clone()) {
                self.retired_match_ids.insert(previous);
            }
            self.entities.clear();
            if !self.effects.is_empty() {
                self.effects.clear();
                self.effect_revision = self.effect_revision.wrapping_add(1);
            }
            self.interpolation.clear();
            self.moved_ids.clear();
            self.interpolation_elapsed = 0.0;
            self.prediction_fire_down.clear();
        }

        self.alive_player_ids = snapshot
            .players
            .iter()
            .filter(|player| player.status == PlayerStatus::Alive)
            .map(|player| player.player_id.clone())
            .collect();

        let targets = visual_entities(&snapshot);
        let mut presented = BTreeMap::new();
        let mut interpolation = BTreeMap::new();
        for (stable_id, target) in targets {
            let Some(current) = self.entities.get(&stable_id) else {
                presented.insert(stable_id, target);
                continue;
            };
            let distance_squared = (target.position.x - current.position.x).powi(2)
                + (target.position.y - current.position.y).powi(2);
            if !new_match && distance_squared <= LARGE_CORRECTION_DISTANCE.powi(2) {
                let mut displayed = target.clone();
                displayed.position = current.position;
                displayed.depth = current.depth;
                if current.position != target.position {
                    interpolation.insert(stable_id, (current.position, target.position));
                }
                presented.insert(stable_id, displayed);
            } else {
                presented.insert(stable_id, target);
            }
        }

        self.entities = presented;
        self.interpolation = interpolation;
        self.moved_ids.clear();
        self.interpolation_elapsed = 0.0;
        self.snapshot_sequence = Some(snapshot.snapshot_sequence);
        self.host_tick = snapshot.host_tick;
        self.entity_revision = self.entity_revision.wrapping_add(1);
        self.reframe_camera();
        true
    }

    fn apply_event(
        &mut self,
        event: GameplayEvent,
        next_entities: &BTreeMap<StableId, VisualEntity>,
    ) {
        if self
            .last_event_id
            .is_some_and(|last_event_id| event.event_id <= last_event_id)
        {
            return;
        }

        let cue = match &event.kind {
            GameplayEventKind::WeaponFire(data) => {
                player_entity(&data.player_id, &self.entities, next_entities).map(|entity| {
                    (
                        EffectKind::WeaponFire {
                            weapon: data.weapon_id,
                            aim_radians: entity.rotation_radians,
                        },
                        entity.position,
                        0.8,
                    )
                })
            }
            GameplayEventKind::Damage(data) => {
                lookup_entity(data.target_id, &self.entities, next_entities).map(|entity| {
                    (
                        EffectKind::Damage,
                        entity.position,
                        (entity.size.x.max(entity.size.y) * 1.15).clamp(0.5, 1.5),
                    )
                })
            }
            GameplayEventKind::Explosion(data) => {
                let affected_directions = data
                    .affected_ids
                    .iter()
                    .take(MAX_EXPLOSION_STREAKS)
                    .filter_map(|target_id| {
                        let entity = lookup_entity(*target_id, &self.entities, next_entities)?;
                        let offset = Vector2 {
                            x: entity.position.x - data.position.x,
                            y: entity.position.y - data.position.y,
                        };
                        let length = (offset.x * offset.x + offset.y * offset.y).sqrt();
                        (length > 0.05).then_some(Vector2 {
                            x: offset.x / length,
                            y: offset.y / length,
                        })
                    })
                    .collect();
                Some((
                    EffectKind::Explosion {
                        affected_directions,
                    },
                    data.position,
                    data.radius * 2.0,
                ))
            }
            GameplayEventKind::Pickup(data) => {
                player_entity(&data.player_id, &self.entities, next_entities)
                    .map(|entity| (EffectKind::Pickup, entity.position, 0.7))
            }
            GameplayEventKind::PlacementRejected(data) => {
                player_entity(&data.player_id, &self.entities, next_entities)
                    .map(|entity| (EffectKind::PlacementRejected, entity.position, 1.0))
            }
            GameplayEventKind::StructureDestruction(data) => {
                lookup_entity(data.structure_id, &self.entities, next_entities).map(|entity| {
                    (
                        EffectKind::Destruction,
                        entity.position,
                        (entity.size.x.max(entity.size.y) * 1.2).clamp(0.8, 2.2),
                    )
                })
            }
            GameplayEventKind::EnemyDefeat(data) => {
                lookup_entity(data.enemy_id, &self.entities, next_entities).map(|entity| {
                    (
                        EffectKind::EnemyDefeat,
                        entity.position,
                        (entity.size.x.max(entity.size.y) * 1.3).clamp(0.6, 1.6),
                    )
                })
            }
            GameplayEventKind::MilestoneUnlock(_) => {
                Some((EffectKind::Milestone, self.camera.center, 1.8))
            }
            GameplayEventKind::WaveTransition(_) => {
                let entrance_positions = self
                    .entities
                    .values()
                    .filter(|entity| {
                        entity.kind == VisualKind::ArenaObject(ArenaObjectKind::Entrance)
                    })
                    .map(|entity| entity.position)
                    .collect();
                Some((
                    EffectKind::Wave { entrance_positions },
                    self.camera.center,
                    2.2,
                ))
            }
            GameplayEventKind::PlayerDown(data) => {
                player_entity(&data.player_id, &self.entities, next_entities)
                    .map(|entity| (EffectKind::PlayerDown, entity.position, 1.2))
            }
            GameplayEventKind::PlayerRevive(data) => {
                player_entity(&data.player_id, &self.entities, next_entities)
                    .map(|entity| (EffectKind::PlayerRevive, entity.position, 1.2))
            }
            GameplayEventKind::MatchEnd(_) => Some((EffectKind::MatchEnd, self.camera.center, 2.5)),
        };

        self.last_event_id = Some(event.event_id);
        if let Some((kind, position, diameter)) = cue {
            let expires_at_host_tick = event.host_tick + effect_lifetime_ticks(&kind);
            self.effects.insert(
                event.event_id,
                EffectCue {
                    event_id: event.event_id,
                    kind,
                    position,
                    diameter,
                    expires_at_host_tick,
                },
            );
            self.effect_revision = self.effect_revision.wrapping_add(1);
        }
    }

    fn reframe_camera(&mut self) {
        let focused = self
            .entities
            .values()
            .filter(|entity| entity.kind == VisualKind::Player)
            .filter(|entity| {
                self.focus_player_ids.is_empty()
                    || entity
                        .player_id
                        .as_ref()
                        .is_some_and(|player_id| self.focus_player_ids.contains(player_id))
            })
            .map(|entity| entity.position)
            .collect::<Vec<_>>();

        let camera = camera_for_positions(&focused, self.viewport_aspect);
        if self.camera != camera {
            self.camera = camera;
            self.camera_revision = self.camera_revision.wrapping_add(1);
        }
    }
}

fn visual_entities(snapshot: &GameplaySnapshot) -> BTreeMap<StableId, VisualEntity> {
    let mut entities = BTreeMap::new();
    for player in &snapshot.players {
        entities.insert(
            player.id,
            VisualEntity {
                stable_id: player.id,
                player_id: Some(player.player_id.clone()),
                kind: VisualKind::Player,
                position: player.position,
                size: Vector2 { x: 0.72, y: 0.72 },
                rotation_radians: aim_rotation(player.aim),
                depth: actor_depth(player.position.y),
                selected_weapon: Some(player.selected_weapon_id),
            },
        );
    }
    for enemy in &snapshot.enemies {
        let size = match enemy.kind {
            EnemyKind::Zombie => 0.72,
            EnemyKind::Runner => 0.58,
            EnemyKind::Brute => 1.08,
            EnemyKind::Spitter => 0.82,
        };
        entities.insert(
            enemy.id,
            VisualEntity {
                stable_id: enemy.id,
                player_id: None,
                kind: VisualKind::Enemy(enemy.kind),
                position: enemy.position,
                size: Vector2 { x: size, y: size },
                rotation_radians: enemy
                    .target_player_id
                    .as_ref()
                    .and_then(|target| {
                        snapshot
                            .players
                            .iter()
                            .find(|player| &player.player_id == target)
                    })
                    .map_or(0.0, |target| {
                        aim_rotation(Vector2 {
                            x: target.position.x - enemy.position.x,
                            y: target.position.y - enemy.position.y,
                        })
                    }),
                depth: actor_depth(enemy.position.y),
                selected_weapon: None,
            },
        );
    }
    for projectile in &snapshot.projectiles {
        let diameter = match projectile.projectile_kind {
            ProjectileKind::Grenade | ProjectileKind::BreachRound => 0.28,
            ProjectileKind::Spit => 0.24,
            _ => 0.14,
        };
        entities.insert(
            projectile.id,
            VisualEntity {
                stable_id: projectile.id,
                player_id: None,
                kind: VisualKind::Projectile(projectile.projectile_kind),
                position: projectile.position,
                size: Vector2 {
                    x: diameter,
                    y: diameter,
                },
                rotation_radians: aim_rotation(projectile.velocity),
                depth: 4.0,
                selected_weapon: None,
            },
        );
    }
    for pickup in &snapshot.pickups {
        entities.insert(
            pickup.id,
            VisualEntity {
                stable_id: pickup.id,
                player_id: None,
                kind: VisualKind::Pickup(pickup.kind),
                position: pickup.position,
                size: Vector2 { x: 0.5, y: 0.5 },
                rotation_radians: 0.0,
                depth: 2.0,
                selected_weapon: None,
            },
        );
    }
    for object in &snapshot.arena_objects {
        if object.status == ArenaObjectStatus::Destroyed {
            continue;
        }
        entities.insert(
            object.id,
            VisualEntity {
                stable_id: object.id,
                player_id: None,
                kind: VisualKind::ArenaObject(object.kind),
                position: object.position,
                size: Vector2 {
                    x: object.half_extents.x * 2.0,
                    y: object.half_extents.y * 2.0,
                },
                rotation_radians: object.orientation_steps as f32 * std::f32::consts::FRAC_PI_4,
                depth: 1.0,
                selected_weapon: None,
            },
        );
    }
    entities
}

fn camera_for_positions(positions: &[Vector2], aspect: f32) -> CameraFrame {
    if positions.is_empty() {
        return CameraFrame::default();
    }

    let mut minimum = positions[0];
    let mut maximum = positions[0];
    for position in &positions[1..] {
        minimum.x = minimum.x.min(position.x);
        minimum.y = minimum.y.min(position.y);
        maximum.x = maximum.x.max(position.x);
        maximum.y = maximum.y.max(position.y);
    }

    let aspect = if aspect.is_finite() && aspect > 0.0 {
        aspect
    } else {
        16.0 / 9.0
    };
    let vertical_half_extent = (maximum.y - minimum.y) * 0.5 + CAMERA_PADDING;
    let horizontal_half_extent = (maximum.x - minimum.x) * 0.5 + CAMERA_PADDING;
    let half_height = vertical_half_extent
        .max(horizontal_half_extent / aspect)
        .max(CAMERA_MIN_HALF_HEIGHT);

    CameraFrame {
        center: Vector2 {
            x: (minimum.x + maximum.x) * 0.5,
            y: (minimum.y + maximum.y) * 0.5,
        },
        vertical_world_size: half_height * 2.0,
    }
}

fn player_entity<'entities>(
    player_id: &PlayerId,
    current: &'entities BTreeMap<StableId, VisualEntity>,
    next: &'entities BTreeMap<StableId, VisualEntity>,
) -> Option<&'entities VisualEntity> {
    current
        .values()
        .chain(next.values())
        .find(|entity| entity.player_id.as_ref() == Some(player_id))
}

fn lookup_entity<'entities>(
    stable_id: StableId,
    current: &'entities BTreeMap<StableId, VisualEntity>,
    next: &'entities BTreeMap<StableId, VisualEntity>,
) -> Option<&'entities VisualEntity> {
    current.get(&stable_id).or_else(|| next.get(&stable_id))
}

fn aim_rotation(aim: Vector2) -> f32 {
    aim.y.atan2(aim.x)
}

fn actor_depth(y: f32) -> f32 {
    3.0 - y * 0.001
}

#[cfg(test)]
mod tests {
    use crate::simulation::{
        ExplosionEvent, GameplayEvent, GameplayEventKind, MatchAuthority, PlayerId, PlayerInput,
        PlayerRegistration, WaveStatus, WaveTransitionEvent, WeaponFireEvent, WeaponSwitchIntent,
    };

    use super::*;

    fn snapshot_with_players(positions: &[(f32, f32)]) -> GameplaySnapshot {
        let mut authority = MatchAuthority::new(9001);
        for index in 0..positions.len() {
            authority
                .register_player(PlayerRegistration {
                    player_id: PlayerId(format!("player-{}", index + 1)),
                    input_source_id: crate::simulation::InputSourceId(format!(
                        "source-{}",
                        index + 1
                    )),
                })
                .unwrap();
        }
        let mut snapshot = authority.snapshot();
        for (player, position) in snapshot.players.iter_mut().zip(positions) {
            player.position = Vector2 {
                x: position.0,
                y: position.1,
            };
        }
        snapshot
    }

    #[test]
    fn reconciliation_uses_stable_ids_and_removes_missing_entities() {
        let first = snapshot_with_players(&[(0.0, 0.0), (4.0, 2.0)]);
        let retained_id = first.players[1].id;
        let mut second = first.clone();
        second.snapshot_sequence = 1;
        second.players.remove(0);
        second.players[0].position = Vector2 { x: 7.0, y: 3.0 };

        let mut model = PresentationModel::default();
        model.apply(StepOutput {
            publications: vec![first],
            events: Vec::new(),
        });
        model.apply(StepOutput {
            publications: vec![second],
            events: Vec::new(),
        });

        assert_eq!(
            model
                .entities
                .values()
                .filter(|entity| entity.kind == VisualKind::Player)
                .count(),
            1
        );
        assert_eq!(
            model.entities[&retained_id].position,
            Vector2 { x: 7.0, y: 3.0 }
        );
    }

    #[test]
    fn camera_frames_only_selected_fighters_and_expands_deterministically() {
        let snapshot = snapshot_with_players(&[(-12.0, -2.0), (12.0, 6.0), (40.0, 40.0)]);
        let mut model = PresentationModel::default();
        model.set_viewport_aspect(2.0);
        model.set_focus(vec![
            PlayerId("player-2".into()),
            PlayerId("player-1".into()),
        ]);
        model.apply(StepOutput {
            publications: vec![snapshot],
            events: Vec::new(),
        });

        assert_eq!(model.camera.center, Vector2 { x: 0.0, y: 2.0 });
        assert_eq!(model.camera.vertical_world_size, 14.5);
    }

    #[test]
    fn diagnostics_cover_all_sixteen_focused_presented_fighters_and_camera() {
        let positions = (0..16)
            .map(|index| ((index % 4) as f32 * 4.0, (index / 4) as f32 * 4.0))
            .collect::<Vec<_>>();
        let snapshot = snapshot_with_players(&positions);
        let mut model = PresentationModel::default();
        model.set_viewport_aspect(16.0 / 9.0);
        model.set_focus(
            (1..=16)
                .map(|index| PlayerId(format!("player-{index}")))
                .collect(),
        );
        model.apply(StepOutput {
            publications: vec![snapshot],
            events: Vec::new(),
        });

        assert_eq!(
            model.diagnostics(),
            PresentationDiagnostics {
                focused_player_count: 16,
                presented_player_count: 16,
                camera_center: Vector2 { x: 6.0, y: 6.0 },
                camera_vertical_world_size: 17.0,
            }
        );
    }

    #[test]
    fn events_are_rendered_once_and_expire_by_host_tick() {
        let snapshot = snapshot_with_players(&[(3.0, 4.0)]);
        let mut model = PresentationModel::default();
        model.apply(StepOutput {
            publications: vec![snapshot.clone()],
            events: vec![GameplayEvent {
                event_id: EventId(1),
                host_tick: snapshot.host_tick,
                kind: GameplayEventKind::WaveTransition(WaveTransitionEvent {
                    wave: 1,
                    status: WaveStatus::Spawning,
                }),
            }],
        });
        assert_eq!(model.effects.len(), 1);

        model.apply(StepOutput {
            publications: vec![snapshot.clone()],
            events: vec![GameplayEvent {
                event_id: EventId(1),
                host_tick: snapshot.host_tick,
                kind: GameplayEventKind::WaveTransition(WaveTransitionEvent {
                    wave: 1,
                    status: WaveStatus::Spawning,
                }),
            }],
        });
        assert_eq!(model.effects.len(), 1);
        let expires_at_host_tick = model.effects[&EventId(1)].expires_at_host_tick;

        let mut expired = snapshot;
        expired.host_tick = expires_at_host_tick;
        expired.snapshot_sequence = 1;
        model.apply(StepOutput {
            publications: vec![expired],
            events: Vec::new(),
        });
        assert!(model.effects.is_empty());
    }

    #[test]
    fn cues_carry_weapon_aim_authoritative_radius_directions_and_entrances() {
        let snapshot = snapshot_with_players(&[(0.0, 0.0)]);
        let player_stable_id = snapshot.players[0].id;
        let mut model = PresentationModel::default();
        model.apply(StepOutput {
            publications: vec![snapshot.clone()],
            events: vec![
                GameplayEvent {
                    event_id: EventId(1),
                    host_tick: snapshot.host_tick,
                    kind: GameplayEventKind::WeaponFire(WeaponFireEvent {
                        player_id: PlayerId("player-1".into()),
                        weapon_id: WeaponId::Scattergun,
                        spawned_entity_ids: Vec::new(),
                    }),
                },
                GameplayEvent {
                    event_id: EventId(2),
                    host_tick: snapshot.host_tick,
                    kind: GameplayEventKind::Explosion(ExplosionEvent {
                        source_id: player_stable_id,
                        owner_player_id: None,
                        position: Vector2 { x: 3.0, y: 4.0 },
                        radius: 2.5,
                        damage: 40,
                        knockback: 1.0,
                        affected_ids: vec![player_stable_id],
                    }),
                },
                GameplayEvent {
                    event_id: EventId(3),
                    host_tick: snapshot.host_tick,
                    kind: GameplayEventKind::WaveTransition(WaveTransitionEvent {
                        wave: 1,
                        status: WaveStatus::Spawning,
                    }),
                },
            ],
        });

        let fire = &model.effects[&EventId(1)];
        let aim = model.entities[&player_stable_id].rotation_radians;
        assert_eq!(
            fire.kind,
            EffectKind::WeaponFire {
                weapon: WeaponId::Scattergun,
                aim_radians: aim,
            }
        );

        let explosion = &model.effects[&EventId(2)];
        assert_eq!(explosion.diameter, 5.0);
        assert_eq!(explosion.position, Vector2 { x: 3.0, y: 4.0 });
        assert_eq!(
            explosion.kind,
            EffectKind::Explosion {
                affected_directions: vec![Vector2 { x: -0.6, y: -0.8 }],
            }
        );

        let EffectKind::Wave { entrance_positions } = &model.effects[&EventId(3)].kind else {
            panic!("wave cue missing entrance positions");
        };
        assert_eq!(entrance_positions.len(), 4);
    }

    #[test]
    fn stale_frames_and_retired_matches_never_replace_the_active_run() {
        let mut first = snapshot_with_players(&[(0.0, 0.0)]);
        first.snapshot_sequence = 5;
        let first_match = first.match_id.clone();
        let mut stale = first.clone();
        stale.snapshot_sequence = 4;
        stale.players[0].position = Vector2 { x: 2.0, y: 0.0 };
        let mut restarted = snapshot_with_players(&[(8.0, 0.0)]);
        restarted.match_id = MatchId("match-restarted".into());
        restarted.snapshot_sequence = 0;

        let mut model = PresentationModel::default();
        assert!(model.apply(StepOutput {
            publications: vec![first.clone()],
            events: Vec::new(),
        }));
        assert!(!model.apply(StepOutput {
            publications: vec![stale],
            events: Vec::new(),
        }));
        assert!(model.apply(StepOutput {
            publications: vec![restarted.clone()],
            events: Vec::new(),
        }));

        let mut late_old_run = first;
        late_old_run.snapshot_sequence = 6;
        assert!(!model.apply(StepOutput {
            publications: vec![late_old_run],
            events: Vec::new(),
        }));
        assert_eq!(model.match_id(), Some(&restarted.match_id));
        assert!(model.retired_match_ids.contains(&first_match));
    }

    #[test]
    fn new_match_clears_run_scoped_effects_and_interpolation() {
        let mut first = snapshot_with_players(&[(0.0, 0.0)]);
        first.snapshot_sequence = 1;
        let mut moving = first.clone();
        moving.snapshot_sequence = 2;
        moving.players[0].position = Vector2 { x: 1.0, y: 0.0 };
        let event = GameplayEvent {
            event_id: EventId(1),
            host_tick: 1,
            kind: GameplayEventKind::WaveTransition(WaveTransitionEvent {
                wave: 1,
                status: WaveStatus::Active,
            }),
        };
        let mut restarted = snapshot_with_players(&[(5.0, 0.0)]);
        restarted.match_id = MatchId("match-restarted".into());

        let mut model = PresentationModel::default();
        model.apply(StepOutput {
            publications: vec![first],
            events: vec![event],
        });
        model.apply(StepOutput {
            publications: vec![moving],
            events: Vec::new(),
        });
        assert!(!model.effects.is_empty());
        assert!(!model.interpolation.is_empty());

        model.apply(StepOutput {
            publications: vec![restarted],
            events: Vec::new(),
        });
        assert!(model.effects.is_empty());
        assert!(model.interpolation.is_empty());
    }

    #[test]
    fn interpolation_is_twenty_hertz_with_immediate_spawn_destruction_and_large_correction() {
        let mut first = snapshot_with_players(&[(0.0, 0.0), (1.0, 0.0)]);
        first.snapshot_sequence = 1;
        let moving_id = first.players[0].id;
        let removed_id = first.players[1].id;
        let mut next = first.clone();
        next.snapshot_sequence = 2;
        next.players.remove(1);
        next.players[0].position = Vector2 { x: 2.0, y: 0.0 };

        let mut model = PresentationModel::default();
        model.apply(StepOutput {
            publications: vec![first],
            events: Vec::new(),
        });
        model.apply(StepOutput {
            publications: vec![next.clone()],
            events: Vec::new(),
        });
        assert_eq!(model.entities[&moving_id].position.x, 0.0);
        assert!(!model.entities.contains_key(&removed_id));
        model.advance_interpolation(0.025);
        assert_eq!(model.entities[&moving_id].position.x, 1.0);
        model.advance_interpolation(0.025);
        assert_eq!(model.entities[&moving_id].position.x, 2.0);

        let mut correction = next;
        correction.snapshot_sequence = 3;
        correction.players[0].position = Vector2 { x: 8.0, y: 0.0 };
        model.apply(StepOutput {
            publications: vec![correction],
            events: Vec::new(),
        });
        assert_eq!(model.entities[&moving_id].position.x, 8.0);
        assert!(model.interpolation.is_empty());
    }

    #[test]
    fn local_prediction_moves_only_the_owned_alive_fighter_and_replays_from_the_host_target() {
        let mut first = snapshot_with_players(&[(0.0, 0.0), (4.0, 0.0)]);
        first.snapshot_sequence = 1;
        let owned_id = first.players[0].id;
        let other_id = first.players[1].id;
        let input = PlayerInput {
            player_id: PlayerId("player-1".into()),
            sequence: 1,
            movement: Vector2 { x: 1.0, y: 0.0 },
            aim: Vector2 { x: 0.0, y: 1.0 },
            fire: true,
            weapon_switch: WeaponSwitchIntent::None,
        };

        let mut model = PresentationModel::default();
        model.apply(StepOutput {
            publications: vec![first.clone()],
            events: Vec::new(),
        });
        model.apply_local_prediction(&input);
        assert_eq!(
            model.entities[&owned_id].position,
            Vector2 { x: 0.09, y: 0.0 }
        );
        assert_eq!(
            model.entities[&owned_id].rotation_radians,
            std::f32::consts::FRAC_PI_2
        );
        assert_eq!(
            model.entities[&other_id].position,
            Vector2 { x: 4.0, y: 0.0 }
        );
        assert_eq!(model.effects.len(), 1);
        model.apply_local_prediction(&input);
        assert_eq!(model.effects.len(), 1);

        let mut host = first;
        host.snapshot_sequence = 2;
        model.apply(StepOutput {
            publications: vec![host],
            events: Vec::new(),
        });
        model.apply_local_prediction(&input);
        assert_eq!(
            model.entities[&owned_id].position,
            Vector2 { x: 0.09, y: 0.0 }
        );

        let release = PlayerInput {
            fire: false,
            ..input.clone()
        };
        model.apply_local_prediction(&release);
        model.apply_local_prediction(&PlayerInput {
            sequence: 2,
            ..input
        });
        assert_eq!(model.effects.len(), 2);
    }

    #[test]
    fn unchanged_viewport_does_not_dirty_the_camera() {
        let mut model = PresentationModel::default();
        model.set_viewport_aspect(16.0 / 9.0);
        let revision = model.camera_revision;
        model.set_viewport_aspect(16.0 / 9.0);
        assert_eq!(model.camera_revision, revision);
    }
}
