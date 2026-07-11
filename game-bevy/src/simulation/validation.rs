use std::collections::{BTreeMap, BTreeSet};

use super::{
    contracts::{
        ArenaObjectKind, ArenaObjectStatus, ChargeTrigger, EnemyStatus, GameplaySnapshot,
        MatchEndReason, MatchPhase, MilestoneId, PickupKind, PlayerStatus, ProjectileKind,
        WaveStatus, WeaponId,
    },
    definitions::{
        scaled_enemy_health, wave_budget, weapon_definitions, AMMUNITION_PICKUP_AMOUNT,
        ARENA_DRUM_MAX_HEALTH, ARENA_OBJECTS, BARRICADE_HALF_LENGTH, BARRICADE_HALF_THICKNESS,
        BARRICADE_MAX_HEALTH, BUILD_USES_PICKUP_AMOUNT, CHARGE_HALF_EXTENT, CHARGE_MAX_HEALTH,
        CRATE_MAX_HEALTH, HEALTH_PICKUP_AMOUNT, MILESTONES, PLAYER_MAX_HEALTH,
        REVIVE_REQUIRED_TICKS, SIMULATION_HZ, SPITTER_PROJECTILE_DAMAGE,
        SPITTER_PROJECTILE_LIFETIME_TICKS, SPITTER_PROJECTILE_SPEED_PER_TICK,
        TRIP_CHARGE_TRIGGER_RADIUS, VOLATILE_DRUM_HALF_EXTENT, VOLATILE_DRUM_MAX_HEALTH,
        WORLD_UNITS_PER_METER,
    },
};

pub(crate) fn validate_snapshot_semantics(snapshot: &GameplaySnapshot) -> Result<(), ()> {
    let expected_milestones = MILESTONES
        .iter()
        .filter(|milestone| milestone.credits <= snapshot.run_progress.momentum_credits)
        .map(|milestone| milestone.id)
        .collect::<Vec<_>>();
    if snapshot.run_progress.unlocked_milestone_ids != expected_milestones
        || snapshot
            .run_progress
            .last_defeat_tick
            .is_some_and(|tick| tick > snapshot.host_tick)
        || match snapshot.run_progress.last_defeat_tick {
            Some(_) => snapshot.run_progress.chain_count == 0,
            None => {
                snapshot.run_progress.chain_count != 0
                    || snapshot.run_progress.momentum_credits != 0
            }
        }
    {
        return Err(());
    }

    let has_milestone = |id| expected_milestones.contains(&id);
    let expected_definitions = weapon_definitions(
        has_milestone(MilestoneId::RapidHandling),
        has_milestone(MilestoneId::Overpressure),
    );
    if snapshot.weapon_definitions != expected_definitions {
        return Err(());
    }

    let mut players = BTreeMap::new();
    for player in &snapshot.players {
        if players.insert(&player.player_id, player).is_some()
            || !validate_player(player, &expected_definitions, &expected_milestones)
        {
            return Err(());
        }
    }

    let mut acknowledgements = BTreeSet::new();
    for acknowledgement in &snapshot.last_applied_inputs {
        if !players.contains_key(&acknowledgement.player_id)
            || !acknowledgements.insert(&acknowledgement.player_id)
        {
            return Err(());
        }
    }
    for player in snapshot
        .players
        .iter()
        .filter(|player| player.status == PlayerStatus::Downed)
    {
        let Some(revive) = &player.revive else {
            return Err(());
        };
        match (&revive.reviver_player_id, revive.progress_ticks) {
            (None, 0) => {}
            (Some(reviver), 1..REVIVE_REQUIRED_TICKS)
                if reviver != &player.player_id
                    && players
                        .get(reviver)
                        .is_some_and(|candidate| candidate.status == PlayerStatus::Alive) => {}
            _ => return Err(()),
        }
    }

    if snapshot.wave.number == 0
        || snapshot.wave.remaining_to_spawn > wave_budget(snapshot.wave.number)
    {
        return Err(());
    }
    let active_enemies = snapshot
        .enemies
        .iter()
        .filter(|enemy| enemy.status == EnemyStatus::Active)
        .count();
    let spawning_enemies = snapshot
        .enemies
        .iter()
        .filter(|enemy| enemy.status == EnemyStatus::Spawning)
        .count();
    if snapshot
        .enemies
        .len()
        .saturating_add(usize::from(snapshot.wave.remaining_to_spawn))
        > usize::from(wave_budget(snapshot.wave.number))
    {
        return Err(());
    }
    let wave_shape_valid = match snapshot.wave.status {
        WaveStatus::Cleared => snapshot.wave.remaining_to_spawn == 0 && snapshot.enemies.is_empty(),
        WaveStatus::Active => {
            snapshot.wave.remaining_to_spawn == 0 && spawning_enemies == 0 && active_enemies > 0
        }
        WaveStatus::Spawning => snapshot.wave.remaining_to_spawn > 0 || spawning_enemies > 0,
    };
    if usize::from(snapshot.wave.active_enemies) != active_enemies || !wave_shape_valid {
        return Err(());
    }
    for enemy in &snapshot.enemies {
        if enemy.maximum_health != scaled_enemy_health(enemy.kind, snapshot.wave.number)
            || enemy.health == 0
            || enemy.health > enemy.maximum_health
            || match enemy.status {
                EnemyStatus::Spawning => enemy.activation_tick <= snapshot.host_tick,
                EnemyStatus::Active => enemy.activation_tick > snapshot.host_tick,
            }
            || enemy
                .target_player_id
                .as_ref()
                .is_some_and(|target| !players.contains_key(target))
            || !enemy_kind_is_introduced(enemy.kind, snapshot.wave.number)
        {
            return Err(());
        }
    }

    for projectile in &snapshot.projectiles {
        if !validate_projectile(projectile, &expected_definitions) {
            return Err(());
        }
    }
    if snapshot.pickups.iter().any(|pickup| {
        pickup.amount
            != match pickup.kind {
                PickupKind::Health => HEALTH_PICKUP_AMOUNT,
                PickupKind::Ammunition => AMMUNITION_PICKUP_AMOUNT,
                PickupKind::BuildUses => BUILD_USES_PICKUP_AMOUNT,
            }
    }) {
        return Err(());
    }
    for object in &snapshot.arena_objects {
        if !validate_object(object, has_milestone(MilestoneId::ReinforcedBarricades)) {
            return Err(());
        }
    }

    match (&snapshot.phase, &snapshot.result) {
        (MatchPhase::Results, Some(result))
            if result.score == snapshot.score
                && result.wave_reached == snapshot.wave.number
                && result.survival_time_ticks == snapshot.survival_time_ticks
                && match result.reason {
                    MatchEndReason::NoPlayersRemaining => snapshot.players.is_empty(),
                    MatchEndReason::AllPlayersDown => {
                        !snapshot.players.is_empty()
                            && snapshot
                                .players
                                .iter()
                                .all(|player| player.status == PlayerStatus::Downed)
                    }
                    MatchEndReason::HostEnded => true,
                } => {}
        (MatchPhase::Lobby | MatchPhase::Running | MatchPhase::Paused, None) => {}
        _ => return Err(()),
    }
    Ok(())
}

fn enemy_kind_is_introduced(kind: super::contracts::EnemyKind, wave: u32) -> bool {
    match kind {
        super::contracts::EnemyKind::Zombie => true,
        super::contracts::EnemyKind::Runner => wave >= 2,
        super::contracts::EnemyKind::Brute => wave >= 3,
        super::contracts::EnemyKind::Spitter => wave >= 4,
    }
}

fn validate_player(
    player: &super::contracts::PlayerSnapshot,
    definitions: &[super::contracts::WeaponDefinition],
    milestones: &[MilestoneId],
) -> bool {
    if player.maximum_health != PLAYER_MAX_HEALTH
        || player.health > player.maximum_health
        || match player.status {
            PlayerStatus::Alive => player.health == 0 || player.revive.is_some(),
            PlayerStatus::Downed => {
                player.health != 0
                    || player.revive.as_ref().is_none_or(|revive| {
                        revive.required_ticks != REVIVE_REQUIRED_TICKS
                            || revive.progress_ticks >= revive.required_ticks
                    })
            }
        }
        || player.inventory.len() != WeaponId::ALL.len()
    {
        return false;
    }

    for ((item, weapon_id), definition) in
        player.inventory.iter().zip(WeaponId::ALL).zip(definitions)
    {
        let expected_unlocked = definition.starting_unlocked
            || MILESTONES.iter().any(|milestone| {
                milestone.weapon_id == Some(weapon_id) && milestones.contains(&milestone.id)
            });
        if item.weapon_id != weapon_id
            || item.unlocked != expected_unlocked
            || item.capacity != definition.capacity
            || item.cooldown_ticks_remaining > definition.cooldown_ticks
            || if definition.unlimited_ammo {
                item.ammo_or_uses.is_some() || item.capacity.is_some()
            } else {
                item.ammo_or_uses.is_none()
                    || item
                        .ammo_or_uses
                        .zip(item.capacity)
                        .is_none_or(|(amount, capacity)| amount > capacity)
            }
            || (!item.unlocked
                && (item.ammo_or_uses != Some(0) || item.cooldown_ticks_remaining != 0))
        {
            return false;
        }
    }
    player
        .inventory
        .iter()
        .find(|item| item.weapon_id == player.selected_weapon_id)
        .is_some_and(|item| item.unlocked)
}

fn validate_projectile(
    projectile: &super::contracts::ProjectileSnapshot,
    definitions: &[super::contracts::WeaponDefinition],
) -> bool {
    if projectile.damage == 0
        || projectile.lifetime_ticks_remaining == 0
        || (projectile.velocity.x == 0.0 && projectile.velocity.y == 0.0)
    {
        return false;
    }
    if projectile.projectile_kind == ProjectileKind::Spit {
        let maximum_speed = SPITTER_PROJECTILE_SPEED_PER_TICK as f32 * f32::from(SIMULATION_HZ)
            / WORLD_UNITS_PER_METER as f32;
        return projectile.owner_player_id.is_none()
            && projectile.owner_enemy_id.is_some_and(|id| id.0 != 0)
            && projectile.weapon_id.is_none()
            && projectile.damage == SPITTER_PROJECTILE_DAMAGE
            && projectile.lifetime_ticks_remaining <= SPITTER_PROJECTILE_LIFETIME_TICKS
            && projectile.fuse_ticks_remaining.is_none()
            && !projectile.penetrates_enemies
            && !projectile.stopped
            && velocity_is_bounded(projectile, maximum_speed);
    }

    let expected_weapon = match projectile.projectile_kind {
        ProjectileKind::SidearmRound => WeaponId::Sidearm,
        ProjectileKind::ScattergunPellet => WeaponId::Scattergun,
        ProjectileKind::Grenade => WeaponId::Grenade,
        ProjectileKind::RepeaterRound => WeaponId::Repeater,
        ProjectileKind::Bolt => WeaponId::BoltDriver,
        ProjectileKind::BreachRound => WeaponId::BreachLauncher,
        ProjectileKind::Spit => unreachable!("handled above"),
    };
    let definition = &definitions[expected_weapon.index()];
    projectile.owner_player_id.is_some()
        && projectile.owner_enemy_id.is_none()
        && projectile.weapon_id == Some(expected_weapon)
        && projectile.damage == definition.damage
        && velocity_is_bounded(projectile, definition.projectile_speed_per_second)
        && definition
            .projectile_lifetime_ticks
            .is_some_and(|maximum| projectile.lifetime_ticks_remaining <= maximum)
        && if expected_weapon == WeaponId::Grenade {
            projectile
                .fuse_ticks_remaining
                .is_some_and(|fuse| fuse > 0 && fuse <= projectile.lifetime_ticks_remaining)
        } else {
            projectile.fuse_ticks_remaining.is_none() && !projectile.stopped
        }
        && projectile.penetrates_enemies == (expected_weapon == WeaponId::BoltDriver)
}

fn velocity_is_bounded(projectile: &super::contracts::ProjectileSnapshot, maximum: f32) -> bool {
    let squared = projectile.velocity.x * projectile.velocity.x
        + projectile.velocity.y * projectile.velocity.y;
    squared > 0.0 && squared <= maximum * maximum * 1.001
}

fn validate_object(object: &super::contracts::ArenaObjectSnapshot, reinforced: bool) -> bool {
    if object.orientation_steps > 7 || object.half_extents.x <= 0.0 || object.half_extents.y <= 0.0
    {
        return false;
    }
    let built = matches!(
        object.kind,
        ArenaObjectKind::Barricade
            | ArenaObjectKind::VolatileDrum
            | ArenaObjectKind::TripCharge
            | ArenaObjectKind::RemoteCharge
    );
    let destructible = matches!(
        object.kind,
        ArenaObjectKind::Crate
            | ArenaObjectKind::ArenaDrum
            | ArenaObjectKind::Barricade
            | ArenaObjectKind::VolatileDrum
            | ArenaObjectKind::TripCharge
            | ArenaObjectKind::RemoteCharge
    );
    let solid = matches!(
        object.kind,
        ArenaObjectKind::StaticWall
            | ArenaObjectKind::Crate
            | ArenaObjectKind::ArenaDrum
            | ArenaObjectKind::Barricade
            | ArenaObjectKind::VolatileDrum
    );
    let expected_maximum = match object.kind {
        ArenaObjectKind::Crate => Some(CRATE_MAX_HEALTH),
        ArenaObjectKind::ArenaDrum => Some(ARENA_DRUM_MAX_HEALTH),
        ArenaObjectKind::Barricade => Some(BARRICADE_MAX_HEALTH),
        ArenaObjectKind::VolatileDrum => Some(VOLATILE_DRUM_MAX_HEALTH),
        ArenaObjectKind::TripCharge | ArenaObjectKind::RemoteCharge => Some(CHARGE_MAX_HEALTH),
        ArenaObjectKind::StaticWall | ArenaObjectKind::Entrance | ArenaObjectKind::SpawnMarker => {
            None
        }
    };
    let maximum_valid = if object.kind == ArenaObjectKind::Barricade {
        match object.status {
            ArenaObjectStatus::Active if reinforced => {
                object.maximum_health == Some(BARRICADE_MAX_HEALTH + BARRICADE_MAX_HEALTH / 2)
            }
            ArenaObjectStatus::Active => object.maximum_health == Some(BARRICADE_MAX_HEALTH),
            ArenaObjectStatus::Destroyed => object.maximum_health.is_some_and(|maximum| {
                maximum == BARRICADE_MAX_HEALTH
                    || maximum == BARRICADE_MAX_HEALTH + BARRICADE_MAX_HEALTH / 2
            }),
        }
    } else {
        object.maximum_health == expected_maximum
    };
    let health_valid = if destructible {
        maximum_valid
            && match object.status {
                ArenaObjectStatus::Active => object
                    .health
                    .zip(object.maximum_health)
                    .is_some_and(|(health, maximum)| health > 0 && health <= maximum),
                ArenaObjectStatus::Destroyed => object.health == Some(0),
            }
    } else {
        object.status == ArenaObjectStatus::Active
            && object.health.is_none()
            && object.maximum_health.is_none()
    };
    let charge_valid = match object.kind {
        ArenaObjectKind::TripCharge => {
            object.charge_trigger == Some(ChargeTrigger::EnemyProximity)
                && object.trigger_radius
                    == Some(TRIP_CHARGE_TRIGGER_RADIUS as f32 / WORLD_UNITS_PER_METER as f32)
        }
        ArenaObjectKind::RemoteCharge => {
            object.charge_trigger == Some(ChargeTrigger::Remote) && object.trigger_radius.is_none()
        }
        _ => object.charge_trigger.is_none() && object.trigger_radius.is_none(),
    };
    let extents_valid = match object.kind {
        ArenaObjectKind::StaticWall => true,
        ArenaObjectKind::Barricade => {
            exact_extents(object, BARRICADE_HALF_THICKNESS, BARRICADE_HALF_LENGTH)
        }
        ArenaObjectKind::VolatileDrum => {
            exact_extents(object, VOLATILE_DRUM_HALF_EXTENT, VOLATILE_DRUM_HALF_EXTENT)
        }
        ArenaObjectKind::TripCharge | ArenaObjectKind::RemoteCharge => {
            exact_extents(object, CHARGE_HALF_EXTENT, CHARGE_HALF_EXTENT)
        }
        ArenaObjectKind::Entrance
        | ArenaObjectKind::SpawnMarker
        | ArenaObjectKind::Crate
        | ArenaObjectKind::ArenaDrum => ARENA_OBJECTS.iter().any(|definition| {
            definition.kind == object.kind
                && exact_extents(object, definition.half_normal, definition.half_tangent)
        }),
    };
    object.player_built == built
        && object.destructible == destructible
        && object.solid == solid
        && object.owner_player_id.is_some() == built
        && object.endpoints.is_some() == (object.kind == ArenaObjectKind::Barricade)
        && health_valid
        && charge_valid
        && extents_valid
}

fn exact_extents(
    object: &super::contracts::ArenaObjectSnapshot,
    half_normal: i32,
    half_tangent: i32,
) -> bool {
    object.half_extents.x == half_normal as f32 / WORLD_UNITS_PER_METER as f32
        && object.half_extents.y == half_tangent as f32 / WORLD_UNITS_PER_METER as f32
}
