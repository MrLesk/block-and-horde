use super::{
    components::{
        ArenaObject, Enemy, Knockback, Pickup, Player, Projectile, ReviveState, Spatial,
        StableEntity,
    },
    contracts::{
        ArenaObjectKind, ArenaObjectStatus, EnemyKind, EnemyStatus, PickupKind, PlayerId,
        PlayerStatus, StableId, Vector2, WaveStatus, WeaponId,
    },
    definitions::{
        PICKUP_RADIUS, PROJECTILE_LIFETIME_TICKS, PROJECTILE_RADIUS, WORLD_UNITS_PER_METER,
        ZOMBIE_MAX_HEALTH, ZOMBIE_RADIUS,
    },
    deterministic::{Direction, Position},
    inventory,
    placement::{active_build_budget, active_player_built_count},
    state::{
        allocate_stable_id, despawn_stable_entity, register_stable_entity, sorted_entities_with,
        EntityRegistry, MatchState,
    },
    MatchAuthority,
};

impl MatchAuthority {
    pub(crate) fn spawn_zombie_for_test(
        &mut self,
        position: Vector2,
        status: EnemyStatus,
    ) -> StableId {
        let stable_id = allocate_stable_id(self.app.world_mut());
        let host_tick = self.app.world().resource::<MatchState>().host_tick;
        let entity = self
            .app
            .world_mut()
            .spawn((
                StableEntity(stable_id),
                Spatial {
                    position: to_position(position),
                    radius: ZOMBIE_RADIUS,
                },
                Enemy {
                    kind: EnemyKind::Zombie,
                    health: ZOMBIE_MAX_HEALTH,
                    maximum_health: ZOMBIE_MAX_HEALTH,
                    status,
                    activation_tick: host_tick,
                    target_player_id: None,
                    contact_cooldown_ticks_remaining: 0,
                },
                Knockback::default(),
            ))
            .id();
        register_stable_entity(self.app.world_mut(), stable_id, entity);
        stable_id
    }

    pub(crate) fn set_enemy_for_test(
        &mut self,
        stable_id: StableId,
        position: Vector2,
        status: EnemyStatus,
    ) {
        let entity = self.app.world().resource::<EntityRegistry>().entities[&stable_id];
        self.app
            .world_mut()
            .get_mut::<Spatial>(entity)
            .unwrap()
            .position = to_position(position);
        self.app
            .world_mut()
            .get_mut::<Enemy>(entity)
            .unwrap()
            .status = status;
    }

    pub(crate) fn set_enemy_health_for_test(&mut self, stable_id: StableId, health: u16) {
        let entity = self.app.world().resource::<EntityRegistry>().entities[&stable_id];
        let mut enemy = self.app.world_mut().get_mut::<Enemy>(entity).unwrap();
        enemy.health = health;
        enemy.maximum_health = health;
    }

    pub(crate) fn set_player_for_test(
        &mut self,
        player_id: &PlayerId,
        position: Vector2,
        health: u16,
    ) {
        self.set_player_state_for_test(player_id, position, health, PlayerStatus::Alive);
    }

    pub(crate) fn set_player_state_for_test(
        &mut self,
        player_id: &PlayerId,
        position: Vector2,
        health: u16,
        status: PlayerStatus,
    ) {
        let entity = self.app.world().resource::<EntityRegistry>().players[player_id];
        self.app
            .world_mut()
            .get_mut::<Spatial>(entity)
            .unwrap()
            .position = to_position(position);
        {
            let mut player = self.app.world_mut().get_mut::<Player>(entity).unwrap();
            player.health = health;
            player.status = status;
            if status == PlayerStatus::Downed {
                player.movement = Default::default();
                player.fire = false;
            }
        }
        if status == PlayerStatus::Alive {
            *self.app.world_mut().get_mut::<ReviveState>(entity).unwrap() = ReviveState::default();
        }
    }

    pub(crate) fn set_inventory_for_test(
        &mut self,
        player_id: &PlayerId,
        weapon_id: WeaponId,
        unlocked: bool,
        ammo_or_uses: Option<u16>,
        cooldown_ticks_remaining: u16,
    ) {
        let entity = self.app.world().resource::<EntityRegistry>().players[player_id];
        let mut player = self.app.world_mut().get_mut::<Player>(entity).unwrap();
        let item = inventory::item_mut(&mut player.inventory, weapon_id);
        item.unlocked = unlocked;
        item.ammo_or_uses = ammo_or_uses;
        item.cooldown_ticks_remaining = cooldown_ticks_remaining;
    }

    #[allow(clippy::too_many_arguments)]
    pub(crate) fn spawn_arena_object_for_test(
        &mut self,
        kind: ArenaObjectKind,
        position: Vector2,
        orientation_steps: u8,
        half_normal: i32,
        half_tangent: i32,
        maximum_health: Option<u16>,
        solid: bool,
        volatile: bool,
        player_built: bool,
        owner_player_id: Option<PlayerId>,
        drop_kind: Option<PickupKind>,
    ) -> StableId {
        let stable_id = allocate_stable_id(self.app.world_mut());
        let entity = self
            .app
            .world_mut()
            .spawn((
                StableEntity(stable_id),
                Spatial {
                    position: to_position(position),
                    radius: 0,
                },
                ArenaObject {
                    kind,
                    orientation_steps,
                    half_normal,
                    half_tangent,
                    solid,
                    destructible: maximum_health.is_some(),
                    volatile,
                    health: maximum_health,
                    maximum_health,
                    player_built,
                    owner_player_id,
                    drop_kind,
                    status: ArenaObjectStatus::Active,
                },
            ))
            .id();
        register_stable_entity(self.app.world_mut(), stable_id, entity);
        stable_id
    }

    pub(crate) fn spawn_pickup_for_test(
        &mut self,
        kind: PickupKind,
        position: Vector2,
        amount: u16,
    ) -> StableId {
        let stable_id = allocate_stable_id(self.app.world_mut());
        let entity = self
            .app
            .world_mut()
            .spawn((
                StableEntity(stable_id),
                Spatial {
                    position: to_position(position),
                    radius: PICKUP_RADIUS,
                },
                Pickup { kind, amount },
            ))
            .id();
        register_stable_entity(self.app.world_mut(), stable_id, entity);
        stable_id
    }

    pub(crate) fn spawn_projectile_for_test(
        &mut self,
        position: Vector2,
        direction: Vector2,
        speed_per_tick: i32,
        damage: u16,
    ) -> StableId {
        let stable_id = allocate_stable_id(self.app.world_mut());
        let entity = self
            .app
            .world_mut()
            .spawn((
                StableEntity(stable_id),
                Spatial {
                    position: to_position(position),
                    radius: PROJECTILE_RADIUS,
                },
                Projectile {
                    owner_player_id: PlayerId::from("player-1"),
                    weapon_id: WeaponId::Sidearm,
                    direction: Direction::from_input(direction),
                    speed_per_tick,
                    damage,
                    lifetime_ticks_remaining: PROJECTILE_LIFETIME_TICKS,
                },
            ))
            .id();
        register_stable_entity(self.app.world_mut(), stable_id, entity);
        stable_id
    }

    pub(crate) fn fill_player_built_budget_for_test(&mut self) {
        let count = active_build_budget(self.app.world());
        while active_player_built_count(self.app.world()) < count {
            self.spawn_arena_object_for_test(
                ArenaObjectKind::Barricade,
                Vector2 { x: -10.0, y: 10.0 },
                0,
                200,
                1_250,
                Some(100),
                true,
                false,
                true,
                Some(PlayerId::from("player-1")),
                None,
            );
        }
    }

    pub(crate) fn active_build_budget_for_test(&self) -> usize {
        active_build_budget(self.app.world())
    }

    pub(crate) fn active_player_built_count_for_test(&self) -> usize {
        active_player_built_count(self.app.world())
    }

    pub(crate) fn disable_waves_for_test(&mut self) {
        let enemies = sorted_entities_with::<Enemy>(self.app.world());
        for (stable_id, entity) in enemies {
            despawn_stable_entity(self.app.world_mut(), stable_id, entity);
        }
        let mut state = self.app.world_mut().resource_mut::<MatchState>();
        state.remaining_to_spawn = 0;
        state.next_spawn_tick = u64::MAX;
        state.wave_status = WaveStatus::Cleared;
    }
}

fn to_position(position: Vector2) -> Position {
    Position::new(
        (position.x * WORLD_UNITS_PER_METER as f32).round() as i32,
        (position.y * WORLD_UNITS_PER_METER as f32).round() as i32,
    )
}
