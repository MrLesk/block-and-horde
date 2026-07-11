use bevy_ecs::{entity::Entity, world::World};

use super::super::{
    components::{Pickup, Player, Spatial},
    contracts::{GameplayEventKind, MilestoneId, PickupEvent, PickupKind, PlayerStatus, WeaponId},
    definitions::effective_pickup_amount,
    deterministic::squared_distance,
    geometry::circles_materially_overlap,
    inventory,
    momentum::has_milestone,
    state::{despawn_stable_entity, emit_event, sorted_entities_with},
};

pub(super) fn pickup_system(world: &mut World) {
    for (pickup_id, pickup_entity) in sorted_entities_with::<Pickup>(world) {
        let Some(pickup) = world.get::<Pickup>(pickup_entity).copied() else {
            continue;
        };
        let Some(pickup_spatial) = world.get::<Spatial>(pickup_entity).copied() else {
            continue;
        };
        let mut candidates = sorted_entities_with::<Player>(world)
            .into_iter()
            .filter_map(|(player_id, player_entity)| {
                let player = world.get::<Player>(player_entity)?;
                let spatial = world.get::<Spatial>(player_entity)?;
                (player.status == PlayerStatus::Alive
                    && circles_materially_overlap(
                        pickup_spatial.position,
                        pickup_spatial.radius,
                        spatial.position,
                        spatial.radius,
                    ))
                .then(|| {
                    (
                        squared_distance(pickup_spatial.position, spatial.position),
                        player_id,
                        player_entity,
                    )
                })
            })
            .collect::<Vec<_>>();
        candidates.sort_unstable_by_key(|candidate| (candidate.0, candidate.1));

        let collected = candidates
            .into_iter()
            .find_map(|(_, _, player_entity)| apply_pickup(world, player_entity, pickup));
        let Some((player_id, weapon_id, amount)) = collected else {
            continue;
        };
        despawn_stable_entity(world, pickup_id, pickup_entity);
        emit_event(
            world,
            GameplayEventKind::Pickup(PickupEvent {
                player_id,
                pickup_id,
                weapon_id,
                amount,
            }),
        );
    }
}

fn apply_pickup(
    world: &mut World,
    player_entity: Entity,
    pickup: Pickup,
) -> Option<(super::super::contracts::PlayerId, Option<WeaponId>, u16)> {
    let amount = effective_pickup_amount(
        pickup.amount,
        has_milestone(world, MilestoneId::ExpandedSupplies),
    );
    let mut player = world.get_mut::<Player>(player_entity)?;
    if player.status != PlayerStatus::Alive {
        return None;
    }
    let player_id = player.player_id.clone();
    match pickup.kind {
        PickupKind::Health => {
            if player.health >= player.maximum_health {
                return None;
            }
            let amount = amount.min(player.maximum_health - player.health);
            player.health += amount;
            Some((player_id, None, amount))
        }
        PickupKind::Ammunition | PickupKind::BuildUses => {
            let (weapon_id, amount) =
                inventory::refill(&mut player.inventory, pickup.kind, amount)?;
            Some((player_id, Some(weapon_id), amount))
        }
    }
}
