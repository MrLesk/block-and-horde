use bevy_ecs::{entity::Entity, world::World};

use super::{
    components::{ArenaObject, Enemy, Pickup, Player, ReviveState, Spatial, StableEntity},
    contracts::{
        ArenaObjectKind, ArenaObjectStatus, DamageEvent, EnemyDefeatEvent, GameplayEventKind,
        MilestoneId, PickupKind, PlayerDownEvent, PlayerId, PlayerStatus, StableId,
        StructureDestructionEvent, WeaponId,
    },
    definitions::{
        weapon_tuning, AMMUNITION_PICKUP_AMOUNT, BUILD_USES_PICKUP_AMOUNT, EXPLOSION_DAMAGE,
        EXPLOSION_KNOCKBACK_PER_TICK, EXPLOSION_RADIUS, HEALTH_PICKUP_AMOUNT, PICKUP_RADIUS,
    },
    limits::MAX_ACTIVE_PICKUPS,
    momentum::{apply_milestone_unlocks, has_milestone, record_enemy_defeat},
    navigation::mark_topology_dirty,
    state::{
        allocate_stable_id, despawn_stable_entity, emit_event, register_stable_entity,
        sorted_entities_with, ExplosionQueue, ExplosionRequest,
    },
};

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct DamageSource {
    pub stable_id: StableId,
    pub player_id: Option<PlayerId>,
}

pub(crate) fn damage_enemy(
    world: &mut World,
    enemy_id: StableId,
    enemy_entity: Entity,
    amount: u16,
    source: &DamageSource,
) {
    let (remaining_health, enemy_kind) =
        if let Some(mut enemy) = world.get_mut::<Enemy>(enemy_entity) {
            enemy.health = enemy.health.saturating_sub(amount);
            (enemy.health, enemy.kind)
        } else {
            return;
        };
    emit_damage(world, source, enemy_id, amount, remaining_health);
    if remaining_health > 0 {
        return;
    }

    despawn_stable_entity(world, enemy_id, enemy_entity);
    let progress = record_enemy_defeat(world, enemy_kind);
    emit_event(
        world,
        GameplayEventKind::EnemyDefeat(EnemyDefeatEvent {
            enemy_id,
            player_id: source.player_id.clone(),
            score_awarded: progress.score_awarded,
            momentum_credits_awarded: progress.momentum_credits_awarded,
        }),
    );
    apply_milestone_unlocks(world, &progress.unlocked_milestones);
}

pub(crate) fn damage_player(
    world: &mut World,
    player_id: StableId,
    player_entity: Entity,
    amount: u16,
    source: &DamageSource,
) {
    let (remaining_health, public_player_id, newly_downed) = {
        let Some(mut player) = world.get_mut::<Player>(player_entity) else {
            return;
        };
        if player.status != PlayerStatus::Alive {
            return;
        }
        player.health = player.health.saturating_sub(amount);
        let newly_downed = player.health == 0;
        if newly_downed {
            player.status = PlayerStatus::Downed;
            player.movement = Default::default();
            player.fire = false;
            player.fire_was_down = false;
        }
        (player.health, player.player_id.clone(), newly_downed)
    };
    emit_damage(world, source, player_id, amount, remaining_health);
    if newly_downed {
        if let Some(mut revive) = world.get_mut::<ReviveState>(player_entity) {
            *revive = ReviveState::default();
        }
        emit_event(
            world,
            GameplayEventKind::PlayerDown(PlayerDownEvent {
                player_id: public_player_id,
                source_id: source.stable_id,
            }),
        );
    }
}

pub(crate) fn damage_arena_object(
    world: &mut World,
    object_id: StableId,
    object_entity: Entity,
    amount: u16,
    source: &DamageSource,
) {
    let Some(object) = world.get::<ArenaObject>(object_entity) else {
        return;
    };
    if object.status != ArenaObjectStatus::Active || !object.destructible {
        return;
    }
    if object.volatile {
        queue_explosion(world, object_id, amount, source.clone());
        return;
    }

    let remaining_health = if let Some(mut object) = world.get_mut::<ArenaObject>(object_entity) {
        let health = object.health.unwrap_or(0).saturating_sub(amount);
        object.health = Some(health);
        health
    } else {
        return;
    };
    emit_damage(world, source, object_id, amount, remaining_health);
    if remaining_health == 0 {
        destroy_arena_object(world, object_id, object_entity, Some(source.stable_id));
    }
}

pub(crate) fn queue_explosion(
    world: &mut World,
    object_id: StableId,
    trigger_damage: u16,
    source: DamageSource,
) {
    let (object_owner, position, damage, radius, knockback_per_tick) = {
        let Some((object, spatial)) = world
            .resource::<super::state::EntityRegistry>()
            .entities
            .get(&object_id)
            .and_then(|entity| {
                Some((
                    world.get::<ArenaObject>(*entity)?,
                    world.get::<Spatial>(*entity)?,
                ))
            })
        else {
            return;
        };
        if object.status != ArenaObjectStatus::Active || !object.volatile || !object.destructible {
            return;
        }
        let weapon_id = match object.kind {
            ArenaObjectKind::VolatileDrum => Some(WeaponId::VolatileDrum),
            ArenaObjectKind::TripCharge => Some(WeaponId::TripCharge),
            ArenaObjectKind::RemoteCharge => Some(WeaponId::RemoteCharge),
            _ => None,
        };
        let tuning = weapon_id.map(weapon_tuning);
        (
            object.owner_player_id.clone(),
            spatial.position,
            tuning.map_or(EXPLOSION_DAMAGE, |value| value.damage),
            tuning
                .and_then(|value| value.explosion_radius)
                .unwrap_or(EXPLOSION_RADIUS),
            tuning
                .and_then(|value| value.explosion_knockback_per_tick)
                .unwrap_or(EXPLOSION_KNOCKBACK_PER_TICK),
        )
    };
    let owner_player_id = source.player_id.or(object_owner);
    let overpressure = owner_player_id.is_some() && has_milestone(world, MilestoneId::Overpressure);
    let radius = if overpressure {
        radius.saturating_mul(6) / 5
    } else {
        radius
    };
    let knockback_per_tick = if overpressure {
        knockback_per_tick.saturating_mul(6) / 5
    } else {
        knockback_per_tick
    };
    world
        .resource_mut::<ExplosionQueue>()
        .requests
        .entry(object_id)
        .or_insert(ExplosionRequest {
            trigger_source_id: Some(source.stable_id),
            owner_player_id,
            position,
            damage,
            radius,
            knockback_per_tick,
            trigger_damage: Some(trigger_damage),
            destroy_source_object: true,
        });
}

pub(crate) fn queue_weapon_explosion(
    world: &mut World,
    source_id: StableId,
    position: super::deterministic::Position,
    owner_player_id: PlayerId,
    weapon_id: WeaponId,
) {
    let tuning = weapon_tuning(weapon_id);
    let mut radius = tuning
        .explosion_radius
        .expect("explosive weapon defines a radius");
    let mut knockback_per_tick = tuning
        .explosion_knockback_per_tick
        .expect("explosive weapon defines knockback");
    if has_milestone(world, MilestoneId::Overpressure) {
        radius = radius.saturating_mul(6) / 5;
        knockback_per_tick = knockback_per_tick.saturating_mul(6) / 5;
    }
    world
        .resource_mut::<ExplosionQueue>()
        .requests
        .entry(source_id)
        .or_insert(ExplosionRequest {
            trigger_source_id: None,
            owner_player_id: Some(owner_player_id),
            position,
            damage: tuning.damage,
            radius,
            knockback_per_tick,
            trigger_damage: None,
            destroy_source_object: false,
        });
}

pub(crate) fn destroy_arena_object(
    world: &mut World,
    object_id: StableId,
    object_entity: Entity,
    source_id: Option<StableId>,
) {
    let (drop_kind, position, was_active, was_solid) = {
        let Some(mut object) = world.get_mut::<ArenaObject>(object_entity) else {
            return;
        };
        let was_active = object.status == ArenaObjectStatus::Active;
        let was_solid = object.solid;
        object.status = ArenaObjectStatus::Destroyed;
        if object.health.is_some() {
            object.health = Some(0);
        }
        let drop_kind = (object.kind == ArenaObjectKind::Crate)
            .then_some(object.drop_kind)
            .flatten();
        let position = world
            .get::<Spatial>(object_entity)
            .map(|spatial| spatial.position);
        (drop_kind, position, was_active, was_solid)
    };
    if !was_active {
        return;
    }
    if was_solid {
        mark_topology_dirty(world);
    }
    emit_event(
        world,
        GameplayEventKind::StructureDestruction(StructureDestructionEvent {
            structure_id: object_id,
            source_id,
        }),
    );
    if let (Some(kind), Some(position)) = (drop_kind, position) {
        spawn_pickup(world, kind, position);
    }
}

fn emit_damage(
    world: &mut World,
    source: &DamageSource,
    target_id: StableId,
    amount: u16,
    remaining_health: u16,
) {
    emit_event(
        world,
        GameplayEventKind::Damage(DamageEvent {
            source_id: Some(source.stable_id),
            source_player_id: source.player_id.clone(),
            target_id,
            amount,
            remaining_health,
        }),
    );
}

fn spawn_pickup(world: &mut World, kind: PickupKind, position: super::deterministic::Position) {
    if sorted_entities_with::<Pickup>(world).len() >= MAX_ACTIVE_PICKUPS {
        return;
    }
    let amount = match kind {
        PickupKind::Health => HEALTH_PICKUP_AMOUNT,
        PickupKind::Ammunition => AMMUNITION_PICKUP_AMOUNT,
        PickupKind::BuildUses => BUILD_USES_PICKUP_AMOUNT,
    };
    let stable_id = allocate_stable_id(world);
    let entity = world
        .spawn((
            StableEntity(stable_id),
            Spatial {
                position,
                radius: PICKUP_RADIUS,
            },
            Pickup { kind, amount },
        ))
        .id();
    register_stable_entity(world, stable_id, entity);
}
