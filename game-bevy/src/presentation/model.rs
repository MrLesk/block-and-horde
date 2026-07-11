use std::collections::BTreeMap;

use bevy_ecs::prelude::Resource;

use crate::simulation::{
    ArenaObjectKind, ArenaObjectStatus, EnemyKind, EventId, GameplayEvent, GameplayEventKind,
    GameplaySnapshot, PickupKind, PlayerId, ProjectileKind, StableId, StepOutput, Vector2,
};

use super::normalize_focus;

const CAMERA_PADDING: f32 = 2.5;
const CAMERA_MIN_HALF_HEIGHT: f32 = 5.5;
const CAMERA_OVERVIEW_HALF_HEIGHT: f32 = 10.0;
const EFFECT_LIFETIME_TICKS: u64 = 12;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct CameraFrame {
    pub center: Vector2,
    pub vertical_world_size: f32,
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
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum EffectKind {
    WeaponFire,
    Damage,
    Explosion,
    Pickup,
    PlacementRejected,
    Destruction,
    EnemyDefeat,
    Milestone,
    Wave,
    PlayerDown,
    PlayerRevive,
    MatchEnd,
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
    focus_player_ids: Vec<PlayerId>,
    last_event_id: Option<EventId>,
    host_tick: u64,
    viewport_aspect: f32,
    camera: CameraFrame,
}

impl PresentationModel {
    pub fn set_focus(&mut self, player_ids: Vec<PlayerId>) {
        self.focus_player_ids = normalize_focus(player_ids);
        self.reframe_camera();
    }

    pub fn set_viewport_aspect(&mut self, aspect: f32) {
        if aspect.is_finite() && aspect > 0.0 {
            self.viewport_aspect = aspect;
            self.reframe_camera();
        }
    }

    pub fn apply(&mut self, output: StepOutput) {
        let next_entities = output
            .publications
            .last()
            .map(visual_entities)
            .unwrap_or_else(|| self.entities.clone());

        for event in output.events {
            self.apply_event(event, &next_entities);
        }

        if let Some(snapshot) = output.publications.last() {
            self.host_tick = snapshot.host_tick;
            self.entities = next_entities;
        }
        self.effects
            .retain(|_, effect| effect.expires_at_host_tick > self.host_tick);
        self.reframe_camera();
    }

    pub fn camera(&self) -> CameraFrame {
        self.camera
    }

    #[cfg(target_arch = "wasm32")]
    pub(crate) fn entities(&self) -> &BTreeMap<StableId, VisualEntity> {
        &self.entities
    }

    #[cfg(target_arch = "wasm32")]
    pub(crate) fn effects(&self) -> &BTreeMap<EventId, EffectCue> {
        &self.effects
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

        let (kind, position, diameter) = match &event.kind {
            GameplayEventKind::WeaponFire(data) => (
                EffectKind::WeaponFire,
                player_position(&data.player_id, &self.entities, next_entities),
                0.8,
            ),
            GameplayEventKind::Damage(data) => (
                EffectKind::Damage,
                entity_position(data.target_id, &self.entities, next_entities),
                0.9,
            ),
            GameplayEventKind::Explosion(data) => (
                EffectKind::Explosion,
                Some(data.position),
                data.radius * 2.0,
            ),
            GameplayEventKind::Pickup(data) => (
                EffectKind::Pickup,
                player_position(&data.player_id, &self.entities, next_entities),
                1.0,
            ),
            GameplayEventKind::PlacementRejected(data) => (
                EffectKind::PlacementRejected,
                player_position(&data.player_id, &self.entities, next_entities),
                1.0,
            ),
            GameplayEventKind::StructureDestruction(data) => (
                EffectKind::Destruction,
                entity_position(data.structure_id, &self.entities, next_entities),
                1.3,
            ),
            GameplayEventKind::EnemyDefeat(data) => (
                EffectKind::EnemyDefeat,
                entity_position(data.enemy_id, &self.entities, next_entities),
                1.1,
            ),
            GameplayEventKind::MilestoneUnlock(_) => {
                (EffectKind::Milestone, Some(self.camera.center), 1.8)
            }
            GameplayEventKind::WaveTransition(_) => {
                (EffectKind::Wave, Some(self.camera.center), 2.2)
            }
            GameplayEventKind::PlayerDown(data) => (
                EffectKind::PlayerDown,
                player_position(&data.player_id, &self.entities, next_entities),
                1.2,
            ),
            GameplayEventKind::PlayerRevive(data) => (
                EffectKind::PlayerRevive,
                player_position(&data.player_id, &self.entities, next_entities),
                1.2,
            ),
            GameplayEventKind::MatchEnd(_) => (EffectKind::MatchEnd, Some(self.camera.center), 2.5),
        };

        self.last_event_id = Some(event.event_id);
        if let Some(position) = position {
            self.effects.insert(
                event.event_id,
                EffectCue {
                    event_id: event.event_id,
                    kind,
                    position,
                    diameter,
                    expires_at_host_tick: event.host_tick + EFFECT_LIFETIME_TICKS,
                },
            );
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

        self.camera = camera_for_positions(&focused, self.viewport_aspect);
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
                rotation_radians: 0.0,
                depth: actor_depth(enemy.position.y),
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

fn player_position(
    player_id: &PlayerId,
    current: &BTreeMap<StableId, VisualEntity>,
    next: &BTreeMap<StableId, VisualEntity>,
) -> Option<Vector2> {
    next.values()
        .chain(current.values())
        .find(|entity| entity.player_id.as_ref() == Some(player_id))
        .map(|entity| entity.position)
}

fn entity_position(
    stable_id: StableId,
    current: &BTreeMap<StableId, VisualEntity>,
    next: &BTreeMap<StableId, VisualEntity>,
) -> Option<Vector2> {
    next.get(&stable_id)
        .or_else(|| current.get(&stable_id))
        .map(|entity| entity.position)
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
        GameplayEvent, GameplayEventKind, MatchAuthority, PlayerId, PlayerRegistration, WaveStatus,
        WaveTransitionEvent,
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

        let mut expired = snapshot;
        expired.host_tick += EFFECT_LIFETIME_TICKS;
        model.apply(StepOutput {
            publications: vec![expired],
            events: Vec::new(),
        });
        assert!(model.effects.is_empty());
    }
}
