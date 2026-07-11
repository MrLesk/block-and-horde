use std::collections::VecDeque;

use bevy_ecs::{entity::Entity, prelude::Resource, world::World};

use super::{
    collision::arena_object_box,
    components::{ArenaObject, Spatial},
    contracts::{ArenaObjectStatus, StableId},
    definitions::{
        ARENA_HALF_EXTENT, NAVIGATION_CELL_SIZE, NAVIGATION_CLEARANCE, NAVIGATION_GRID_WIDTH,
    },
    deterministic::Position,
    geometry::{circle_materially_overlaps_box, swept_circle_against_box, SweepHitTime},
    state::sorted_entities_with,
};

#[derive(Resource, Clone, Debug, Eq, PartialEq)]
pub(crate) struct NavigationGrid {
    pub revision: u64,
    pub dirty: bool,
    blocked: Vec<bool>,
}

impl Default for NavigationGrid {
    fn default() -> Self {
        Self {
            revision: 0,
            dirty: true,
            blocked: vec![false; NAVIGATION_GRID_WIDTH * NAVIGATION_GRID_WIDTH],
        }
    }
}

pub(crate) fn mark_topology_dirty(world: &mut World) {
    world.resource_mut::<NavigationGrid>().dirty = true;
}

pub(crate) fn rebuild_system(world: &mut World) {
    if !world.resource::<NavigationGrid>().dirty {
        return;
    }
    let mut blocked = vec![false; NAVIGATION_GRID_WIDTH * NAVIGATION_GRID_WIDTH];
    for y in 0..NAVIGATION_GRID_WIDTH {
        for x in 0..NAVIGATION_GRID_WIDTH {
            let center = cell_center(x, y);
            blocked[cell_index(x, y)] =
                sorted_entities_with::<ArenaObject>(world)
                    .into_iter()
                    .any(|(_, entity)| {
                        let Some(object) = world.get::<ArenaObject>(entity) else {
                            return false;
                        };
                        if object.status != ArenaObjectStatus::Active || !object.solid {
                            return false;
                        }
                        world.get::<Spatial>(entity).is_some_and(|spatial| {
                            circle_materially_overlaps_box(
                                center,
                                NAVIGATION_CLEARANCE,
                                arena_object_box(spatial, object),
                            )
                        })
                    });
        }
    }
    let mut navigation = world.resource_mut::<NavigationGrid>();
    navigation.blocked = blocked;
    navigation.revision = navigation.revision.wrapping_add(1);
    navigation.dirty = false;
}

pub(crate) fn next_waypoint(world: &World, from: Position, target: Position) -> Option<Position> {
    let navigation = world.resource::<NavigationGrid>();
    let start = position_cell(from);
    let goal = position_cell(target);
    if start == goal {
        return Some(target);
    }

    let start_index = cell_index(start.0, start.1);
    let goal_index = cell_index(goal.0, goal.1);
    let mut visited = vec![false; navigation.blocked.len()];
    let mut previous = vec![None; navigation.blocked.len()];
    let mut queue = VecDeque::from([start_index]);
    visited[start_index] = true;

    while let Some(current) = queue.pop_front() {
        if current == goal_index {
            break;
        }
        for neighbor in neighbors(current) {
            if visited[neighbor] || (navigation.blocked[neighbor] && neighbor != goal_index) {
                continue;
            }
            visited[neighbor] = true;
            previous[neighbor] = Some(current);
            queue.push_back(neighbor);
        }
    }
    if !visited[goal_index] {
        return None;
    }

    let mut step = goal_index;
    while previous[step].is_some_and(|parent| parent != start_index) {
        step = previous[step].expect("visited route has a predecessor");
    }
    let (x, y) = index_cell(step);
    Some(cell_center(x, y))
}

pub(crate) fn first_blocking_structure(
    world: &World,
    from: Position,
    target: Position,
    radius: i32,
) -> Option<(StableId, Entity)> {
    solid_hits(world, from, target, radius, true)
        .into_iter()
        .next()
        .map(|(_, stable_id, entity)| (stable_id, entity))
}

pub(crate) fn first_solid_hit(
    world: &World,
    from: Position,
    target: Position,
    radius: i32,
) -> Option<(StableId, Entity, SweepHitTime)> {
    solid_hits(world, from, target, radius, false)
        .into_iter()
        .next()
        .map(|(time, stable_id, entity)| (stable_id, entity, time))
}

pub(crate) fn has_line_of_sight(
    world: &World,
    from: Position,
    target: Position,
    radius: i32,
) -> bool {
    first_solid_hit(world, from, target, radius).is_none()
}

fn solid_hits(
    world: &World,
    from: Position,
    target: Position,
    radius: i32,
    destructible_only: bool,
) -> Vec<(SweepHitTime, StableId, Entity)> {
    let mut hits = sorted_entities_with::<ArenaObject>(world)
        .into_iter()
        .filter_map(|(stable_id, entity)| {
            let object = world.get::<ArenaObject>(entity)?;
            if object.status != ArenaObjectStatus::Active
                || !object.solid
                || (destructible_only && !object.destructible)
            {
                return None;
            }
            let spatial = world.get::<Spatial>(entity)?;
            swept_circle_against_box(from, target, radius, arena_object_box(spatial, object))
                .map(|time| (time, stable_id, entity))
        })
        .collect::<Vec<_>>();
    hits.sort_unstable_by_key(|(time, stable_id, _)| (*time, *stable_id));
    hits
}

fn position_cell(position: Position) -> (usize, usize) {
    let limit = NAVIGATION_GRID_WIDTH.saturating_sub(1) as i32;
    let x = ((position.x + ARENA_HALF_EXTENT) / NAVIGATION_CELL_SIZE).clamp(0, limit);
    let y = ((position.y + ARENA_HALF_EXTENT) / NAVIGATION_CELL_SIZE).clamp(0, limit);
    (x as usize, y as usize)
}

fn cell_center(x: usize, y: usize) -> Position {
    Position::new(
        -ARENA_HALF_EXTENT + NAVIGATION_CELL_SIZE / 2 + x as i32 * NAVIGATION_CELL_SIZE,
        -ARENA_HALF_EXTENT + NAVIGATION_CELL_SIZE / 2 + y as i32 * NAVIGATION_CELL_SIZE,
    )
}

fn cell_index(x: usize, y: usize) -> usize {
    y * NAVIGATION_GRID_WIDTH + x
}

fn index_cell(index: usize) -> (usize, usize) {
    (index % NAVIGATION_GRID_WIDTH, index / NAVIGATION_GRID_WIDTH)
}

fn neighbors(index: usize) -> Vec<usize> {
    let (x, y) = index_cell(index);
    let mut result = Vec::with_capacity(4);
    if y + 1 < NAVIGATION_GRID_WIDTH {
        result.push(cell_index(x, y + 1));
    }
    if x + 1 < NAVIGATION_GRID_WIDTH {
        result.push(cell_index(x + 1, y));
    }
    if y > 0 {
        result.push(cell_index(x, y - 1));
    }
    if x > 0 {
        result.push(cell_index(x - 1, y));
    }
    result
}
