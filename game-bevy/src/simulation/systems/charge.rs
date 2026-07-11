use bevy_ecs::world::World;

use super::super::{
    combat::{queue_explosion, DamageSource},
    components::{ArenaObject, Enemy, Spatial},
    contracts::{ArenaObjectKind, ArenaObjectStatus, EnemyStatus},
    definitions::weapon_tuning,
    deterministic::squared_distance,
    state::sorted_entities_with,
};

pub(super) fn trip_charge_system(world: &mut World) {
    for (charge_id, charge_entity) in sorted_entities_with::<ArenaObject>(world) {
        let Some(charge) = world.get::<ArenaObject>(charge_entity) else {
            continue;
        };
        if charge.kind != ArenaObjectKind::TripCharge || charge.status != ArenaObjectStatus::Active
        {
            continue;
        }
        let Some(trigger_radius) = charge.trigger_radius else {
            continue;
        };
        let Some(position) = world
            .get::<Spatial>(charge_entity)
            .map(|spatial| spatial.position)
        else {
            continue;
        };
        let trigger = sorted_entities_with::<Enemy>(world)
            .into_iter()
            .find(|(_, enemy_entity)| {
                world
                    .get::<Enemy>(*enemy_entity)
                    .is_some_and(|enemy| enemy.status == EnemyStatus::Active)
                    && world.get::<Spatial>(*enemy_entity).is_some_and(|spatial| {
                        squared_distance(position, spatial.position)
                            <= (i64::from(trigger_radius) * i64::from(trigger_radius)) as u64
                    })
            });
        let Some((enemy_id, _)) = trigger else {
            continue;
        };
        queue_explosion(
            world,
            charge_id,
            weapon_tuning(super::super::contracts::WeaponId::TripCharge).damage,
            DamageSource {
                stable_id: enemy_id,
                player_id: None,
            },
        );
    }
}
