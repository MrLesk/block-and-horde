use bevy_ecs::world::World;

use super::super::{
    collision::{first_active_actor_circle_collision, first_solid_circle_collision},
    components::{Enemy, Knockback, Player, Spatial},
    contracts::{EnemyStatus, PlayerStatus},
    deterministic::Position,
    state::sorted_entities_with,
};

pub(super) fn knockback_system(world: &mut World) {
    let entities = sorted_entities_with::<Knockback>(world);
    for (_, entity) in entities {
        let Some(knockback) = world.get::<Knockback>(entity).copied() else {
            continue;
        };
        if knockback.ticks_remaining == 0 {
            continue;
        }
        let active = world
            .get::<Player>(entity)
            .is_some_and(|player| player.status == PlayerStatus::Alive)
            || world
                .get::<Enemy>(entity)
                .is_some_and(|enemy| enemy.status == EnemyStatus::Active);
        let spatial = world.get::<Spatial>(entity).copied();
        if active {
            if let Some(spatial) = spatial {
                let candidate = Position::new(
                    spatial.position.x + knockback.x_per_tick,
                    spatial.position.y + knockback.y_per_tick,
                )
                .clamped_to_arena(spatial.radius);
                if first_solid_circle_collision(world, candidate, spatial.radius).is_none()
                    && first_active_actor_circle_collision(
                        world,
                        candidate,
                        spatial.radius,
                        Some(entity),
                    )
                    .is_none()
                {
                    if let Some(mut spatial) = world.get_mut::<Spatial>(entity) {
                        spatial.position = candidate;
                    }
                }
            }
        }
        if let Some(mut state) = world.get_mut::<Knockback>(entity) {
            state.ticks_remaining = state.ticks_remaining.saturating_sub(1);
            if state.ticks_remaining == 0 {
                *state = Knockback::default();
            }
        }
    }
}
