use super::{
    combat::destroy_arena_object,
    components::{
        ArenaObject, Enemy, Knockback, Pickup, Player, Projectile, ReviveState, Spatial,
        StableEntity,
    },
    contracts::{
        ArenaObjectKind, ArenaObjectStatus, ChargeTrigger, EnemyKind, EnemyStatus, MilestoneId,
        PickupKind, PlayerId, PlayerStatus, ProjectileKind, StableId, Vector2, WaveStatus,
        WeaponId,
    },
    definitions::{
        enemy_tuning, scaled_enemy_health, PICKUP_RADIUS, PROJECTILE_LIFETIME_TICKS,
        PROJECTILE_RADIUS, TRIP_CHARGE_TRIGGER_RADIUS, WORLD_UNITS_PER_METER,
    },
    deterministic::{Direction, Position},
    inventory,
    momentum::{apply_milestone_unlocks, record_enemy_defeat},
    navigation::{mark_topology_dirty, NavigationGrid, FLOW_SEED_CANDIDATE_MAXIMUM},
    placement::{active_build_budget, active_player_built_count},
    state::{
        active_enemy_count, active_pickup_count, active_projectile_count, allocate_stable_id,
        despawn_stable_entity, register_stable_entity, sorted_entities_with, EntityRegistry,
        MatchState,
    },
    MatchAuthority,
};

impl MatchAuthority {
    pub(crate) fn spawn_zombie_for_test(
        &mut self,
        position: Vector2,
        status: EnemyStatus,
    ) -> StableId {
        self.spawn_enemy_for_test(EnemyKind::Zombie, position, status)
    }

    pub(crate) fn spawn_enemy_for_test(
        &mut self,
        kind: EnemyKind,
        position: Vector2,
        status: EnemyStatus,
    ) -> StableId {
        let tuning = enemy_tuning(kind);
        let stable_id = allocate_stable_id(self.app.world_mut());
        let host_tick = self.app.world().resource::<MatchState>().host_tick;
        let wave = self.app.world().resource::<MatchState>().wave_number;
        let maximum_health = scaled_enemy_health(kind, wave);
        let entity = self
            .app
            .world_mut()
            .spawn((
                StableEntity(stable_id),
                Spatial {
                    position: to_position(position),
                    radius: tuning.radius,
                },
                Enemy {
                    kind,
                    health: maximum_health,
                    maximum_health,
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

    pub(crate) fn remove_enemy_for_test(&mut self, stable_id: StableId) {
        let entity = self.app.world().resource::<EntityRegistry>().entities[&stable_id];
        despawn_stable_entity(self.app.world_mut(), stable_id, entity);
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
                    charge_trigger: match kind {
                        ArenaObjectKind::TripCharge => Some(ChargeTrigger::EnemyProximity),
                        ArenaObjectKind::RemoteCharge => Some(ChargeTrigger::Remote),
                        _ => None,
                    },
                    trigger_radius: (kind == ArenaObjectKind::TripCharge)
                        .then_some(TRIP_CHARGE_TRIGGER_RADIUS),
                    drop_kind,
                    status: ArenaObjectStatus::Active,
                },
            ))
            .id();
        register_stable_entity(self.app.world_mut(), stable_id, entity);
        if solid {
            mark_topology_dirty(self.app.world_mut());
        }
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

    pub(crate) fn remove_pickup_for_test(&mut self, stable_id: StableId) {
        let entity = self.app.world().resource::<EntityRegistry>().entities[&stable_id];
        despawn_stable_entity(self.app.world_mut(), stable_id, entity);
    }

    pub(crate) fn destroy_arena_object_for_test(&mut self, stable_id: StableId) {
        let entity = self.app.world().resource::<EntityRegistry>().entities[&stable_id];
        destroy_arena_object(self.app.world_mut(), stable_id, entity, None);
    }

    pub(crate) fn active_projectile_count_for_test(&self) -> usize {
        active_projectile_count(self.app.world())
    }

    pub(crate) fn remove_first_projectile_for_test(&mut self) {
        let (stable_id, entity) = sorted_entities_with::<Projectile>(self.app.world())[0];
        despawn_stable_entity(self.app.world_mut(), stable_id, entity);
    }

    pub(crate) fn active_pickup_count_for_test(&self) -> usize {
        active_pickup_count(self.app.world())
    }

    pub(crate) fn active_enemy_count_for_test(&self) -> usize {
        active_enemy_count(self.app.world())
    }

    pub(crate) fn enemy_cooldown_for_test(&self, stable_id: StableId) -> u16 {
        let entity = self.app.world().resource::<EntityRegistry>().entities[&stable_id];
        self.app
            .world()
            .get::<Enemy>(entity)
            .unwrap()
            .contact_cooldown_ticks_remaining
    }

    pub(crate) fn set_arena_object_health_for_test(&mut self, stable_id: StableId, health: u16) {
        let entity = self.app.world().resource::<EntityRegistry>().entities[&stable_id];
        self.app
            .world_mut()
            .get_mut::<ArenaObject>(entity)
            .unwrap()
            .health = Some(health);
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
                    kind: ProjectileKind::SidearmRound,
                    owner_player_id: Some(PlayerId::from("player-1")),
                    owner_enemy_id: None,
                    weapon_id: Some(WeaponId::Sidearm),
                    direction: Direction::from_input(direction),
                    speed_per_tick,
                    damage,
                    lifetime_ticks_remaining: PROJECTILE_LIFETIME_TICKS,
                    fuse_ticks_remaining: None,
                    penetrates_enemies: false,
                    hit_enemy_ids: Vec::new(),
                    stopped: false,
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
        state.next_wave_tick = None;
        state.wave_status = WaveStatus::Cleared;
    }

    pub(crate) fn navigation_revision_for_test(&self) -> u64 {
        self.app.world().resource::<NavigationGrid>().revision
    }

    pub(crate) fn navigation_flow_build_count_for_test(&self) -> u64 {
        self.app
            .world()
            .resource::<NavigationGrid>()
            .flow_build_count
    }

    pub(crate) fn navigation_flow_seed_los_check_count_for_test(&self) -> u64 {
        self.app
            .world()
            .resource::<NavigationGrid>()
            .flow_seed_los_check_count
    }

    pub(crate) fn navigation_flow_seed_candidate_maximum_for_test(&self) -> u64 {
        FLOW_SEED_CANDIDATE_MAXIMUM
    }

    pub(crate) fn grant_milestone_for_test(&mut self, milestone_id: MilestoneId) {
        let newly_added = !self
            .app
            .world()
            .resource::<MatchState>()
            .run_progress
            .unlocked_milestone_ids
            .contains(&milestone_id);
        if newly_added {
            self.app
                .world_mut()
                .resource_mut::<MatchState>()
                .run_progress
                .unlocked_milestone_ids
                .push(milestone_id);
            apply_milestone_unlocks(self.app.world_mut(), &[milestone_id]);
        }
    }

    pub(crate) fn record_enemy_defeat_for_test(
        &mut self,
        kind: EnemyKind,
        host_tick: u64,
    ) -> (u32, Vec<MilestoneId>) {
        self.app.world_mut().resource_mut::<MatchState>().host_tick = host_tick;
        let progress = record_enemy_defeat(self.app.world_mut(), kind);
        apply_milestone_unlocks(self.app.world_mut(), &progress.unlocked_milestones);
        (
            progress.momentum_credits_awarded,
            progress.unlocked_milestones,
        )
    }

    pub(crate) fn set_run_progress_for_test(
        &mut self,
        momentum_credits: u32,
        chain_count: u32,
        last_defeat_tick: Option<u64>,
    ) {
        let mut state = self.app.world_mut().resource_mut::<MatchState>();
        state.run_progress.momentum_credits = momentum_credits;
        state.run_progress.chain_count = chain_count;
        state.run_progress.last_defeat_tick = last_defeat_tick;
    }

    pub(crate) fn set_wave_for_test(
        &mut self,
        wave: u32,
        status: WaveStatus,
        remaining_to_spawn: u16,
        next_spawn_tick: u64,
        next_wave_tick: Option<u64>,
    ) {
        for (stable_id, entity) in sorted_entities_with::<Enemy>(self.app.world()) {
            despawn_stable_entity(self.app.world_mut(), stable_id, entity);
        }
        let mut state = self.app.world_mut().resource_mut::<MatchState>();
        state.wave_number = wave;
        state.wave_status = status;
        state.remaining_to_spawn = remaining_to_spawn;
        state.next_spawn_tick = next_spawn_tick;
        state.next_wave_tick = next_wave_tick;
        state.wave_spawn_index = 0;
    }

    pub(crate) fn set_spawn_counter_for_test(&mut self, spawn_counter: u64) {
        self.app
            .world_mut()
            .resource_mut::<MatchState>()
            .spawn_counter = spawn_counter;
    }
}

fn to_position(position: Vector2) -> Position {
    Position::new(
        (position.x * WORLD_UNITS_PER_METER as f32).round() as i32,
        (position.y * WORLD_UNITS_PER_METER as f32).round() as i32,
    )
}
