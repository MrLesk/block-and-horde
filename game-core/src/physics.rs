use std::collections::HashMap;

use rapier2d::prelude::*;

use crate::constants::{ENEMY_PHYSICS_RADIUS_SCALE, FIXED_DELTA_MS, PLAYER_RADIUS};
use crate::geometry::Vector;
use crate::state::{ArenaObjectState, EnemyState, PlayerState, SimulationState};

pub(crate) struct PhysicsWorld {
    pipeline: PhysicsPipeline,
    gravity: rapier2d::math::Vector,
    integration_parameters: IntegrationParameters,
    islands: IslandManager,
    broad_phase: BroadPhaseBvh,
    narrow_phase: NarrowPhase,
    bodies: RigidBodySet,
    colliders: ColliderSet,
    impulse_joints: ImpulseJointSet,
    multibody_joints: MultibodyJointSet,
    ccd_solver: CCDSolver,
    player_bodies: HashMap<String, RigidBodyHandle>,
    enemy_bodies: HashMap<String, RigidBodyHandle>,
    arena_object_bodies: HashMap<String, RigidBodyHandle>,
}

impl PhysicsWorld {
    pub(crate) fn new(state: &SimulationState) -> PhysicsWorld {
        let mut world = PhysicsWorld {
            pipeline: PhysicsPipeline::new(),
            gravity: vector![0.0, 0.0].into(),
            integration_parameters: IntegrationParameters {
                dt: (FIXED_DELTA_MS / 1000.0) as f32,
                ..IntegrationParameters::default()
            },
            islands: IslandManager::new(),
            broad_phase: BroadPhaseBvh::new(),
            narrow_phase: NarrowPhase::new(),
            bodies: RigidBodySet::new(),
            colliders: ColliderSet::new(),
            impulse_joints: ImpulseJointSet::new(),
            multibody_joints: MultibodyJointSet::new(),
            ccd_solver: CCDSolver::new(),
            player_bodies: HashMap::new(),
            enemy_bodies: HashMap::new(),
            arena_object_bodies: HashMap::new(),
        };

        for player in &state.entities.players {
            world.register_player(player);
        }

        for arena_object in &state.entities.arena_objects {
            if arena_object.solid {
                world.register_arena_object(arena_object);
            }
        }

        for enemy in &state.entities.enemies {
            if enemy.status == "active" {
                world.register_enemy(enemy);
            }
        }

        world
    }

    pub(crate) fn register_player(&mut self, player: &PlayerState) {
        if self.player_bodies.contains_key(&player.id) {
            return;
        }

        let body = RigidBodyBuilder::dynamic()
            .translation(vector![player.position.x, player.position.y].into())
            .lock_rotations()
            .gravity_scale(0.0)
            .linear_damping(0.0)
            .ccd_enabled(true)
            .build();
        let handle = self.bodies.insert(body);
        let collider = ColliderBuilder::ball(PLAYER_RADIUS).build();

        self.colliders
            .insert_with_parent(collider, handle, &mut self.bodies);
        self.player_bodies.insert(player.id.clone(), handle);
    }

    pub(crate) fn remove_player(&mut self, player_id: &str) {
        if let Some(handle) = self.player_bodies.remove(player_id) {
            self.bodies.remove(
                handle,
                &mut self.islands,
                &mut self.colliders,
                &mut self.impulse_joints,
                &mut self.multibody_joints,
                true,
            );
        }
    }

    pub(crate) fn register_arena_object(&mut self, arena_object: &ArenaObjectState) {
        if self.arena_object_bodies.contains_key(&arena_object.id) {
            return;
        }

        let body = if arena_object.body_mode == "dynamic" {
            RigidBodyBuilder::dynamic()
                .translation(vector![arena_object.position.x, arena_object.position.y].into())
                .lock_rotations()
                .gravity_scale(0.0)
                .linear_damping(1.2)
                .ccd_enabled(true)
                .build()
        } else {
            RigidBodyBuilder::fixed()
                .translation(vector![arena_object.position.x, arena_object.position.y].into())
                .build()
        };
        let handle = self.bodies.insert(body);
        let collider =
            ColliderBuilder::cuboid(arena_object.size.x / 2.0, arena_object.size.y / 2.0).build();

        self.colliders
            .insert_with_parent(collider, handle, &mut self.bodies);
        self.arena_object_bodies
            .insert(arena_object.id.clone(), handle);
    }

    pub(crate) fn remove_arena_object(&mut self, arena_object_id: &str) {
        if let Some(handle) = self.arena_object_bodies.remove(arena_object_id) {
            self.bodies.remove(
                handle,
                &mut self.islands,
                &mut self.colliders,
                &mut self.impulse_joints,
                &mut self.multibody_joints,
                true,
            );
        }
    }

    pub(crate) fn register_enemy(&mut self, enemy: &EnemyState) {
        if self.enemy_bodies.contains_key(&enemy.id) {
            return;
        }

        let body = RigidBodyBuilder::dynamic()
            .translation(vector![enemy.position.x, enemy.position.y].into())
            .lock_rotations()
            .gravity_scale(0.0)
            .linear_damping(0.0)
            .ccd_enabled(true)
            .build();
        let handle = self.bodies.insert(body);
        let collider =
            ColliderBuilder::ball(enemy.contact_radius * ENEMY_PHYSICS_RADIUS_SCALE).build();

        self.colliders
            .insert_with_parent(collider, handle, &mut self.bodies);
        self.enemy_bodies.insert(enemy.id.clone(), handle);
    }

    pub(crate) fn remove_enemy(&mut self, enemy_id: &str) {
        if let Some(handle) = self.enemy_bodies.remove(enemy_id) {
            self.bodies.remove(
                handle,
                &mut self.islands,
                &mut self.colliders,
                &mut self.impulse_joints,
                &mut self.multibody_joints,
                true,
            );
        }
    }

    pub(crate) fn set_player_velocity(&mut self, player_id: &str, velocity: Vector) {
        if let Some(handle) = self.player_bodies.get(player_id) {
            if let Some(body) = self.bodies.get_mut(*handle) {
                body.set_linvel(vector![velocity.x, velocity.y].into(), true);
            }
        }
    }

    pub(crate) fn set_enemy_velocity(&mut self, enemy_id: &str, velocity: Vector) {
        if let Some(handle) = self.enemy_bodies.get(enemy_id) {
            if let Some(body) = self.bodies.get_mut(*handle) {
                body.set_linvel(vector![velocity.x, velocity.y].into(), true);
            }
        }
    }

    pub(crate) fn set_arena_object_velocity(&mut self, arena_object_id: &str, velocity: Vector) {
        if let Some(handle) = self.arena_object_bodies.get(arena_object_id) {
            if let Some(body) = self.bodies.get_mut(*handle) {
                if body.is_dynamic() {
                    body.set_linvel(vector![velocity.x, velocity.y].into(), true);
                }
            }
        }
    }

    pub(crate) fn player_body_state(&self, player_id: &str) -> Option<BodyState> {
        let handle = self.player_bodies.get(player_id)?;
        let body = self.bodies.get(*handle)?;
        let position = body.translation();
        let velocity = body.linvel();

        Some(BodyState {
            position: Vector {
                x: position.x,
                y: position.y,
            },
            velocity: Vector {
                x: velocity.x,
                y: velocity.y,
            },
        })
    }

    pub(crate) fn enemy_body_state(&self, enemy_id: &str) -> Option<BodyState> {
        let handle = self.enemy_bodies.get(enemy_id)?;
        let body = self.bodies.get(*handle)?;
        let position = body.translation();
        let velocity = body.linvel();

        Some(BodyState {
            position: Vector {
                x: position.x,
                y: position.y,
            },
            velocity: Vector {
                x: velocity.x,
                y: velocity.y,
            },
        })
    }

    pub(crate) fn arena_object_body_state(&self, arena_object_id: &str) -> Option<BodyState> {
        let handle = self.arena_object_bodies.get(arena_object_id)?;
        let body = self.bodies.get(*handle)?;
        let position = body.translation();
        let velocity = body.linvel();

        Some(BodyState {
            position: Vector {
                x: position.x,
                y: position.y,
            },
            velocity: Vector {
                x: velocity.x,
                y: velocity.y,
            },
        })
    }

    pub(crate) fn step(&mut self) {
        self.pipeline.step(
            self.gravity,
            &self.integration_parameters,
            &mut self.islands,
            &mut self.broad_phase,
            &mut self.narrow_phase,
            &mut self.bodies,
            &mut self.colliders,
            &mut self.impulse_joints,
            &mut self.multibody_joints,
            &mut self.ccd_solver,
            &(),
            &(),
        );
    }
}

#[derive(Clone)]
pub(crate) struct BodyState {
    pub(crate) position: Vector,
    pub(crate) velocity: Vector,
}
