use std::collections::{BTreeMap, VecDeque};

use bevy_ecs::{entity::Entity, prelude::Resource, world::World};

use super::{
    collision::arena_object_box,
    components::{ArenaObject, Spatial},
    contracts::{ArenaObjectStatus, EnemyKind, StableId},
    definitions::{enemy_tuning, ARENA_HALF_EXTENT, NAVIGATION_CELL_SIZE, NAVIGATION_GRID_WIDTH},
    deterministic::{Direction, Position},
    geometry::{circle_materially_overlaps_box, swept_circle_against_box, SweepHitTime},
    state::{sorted_entities_with, EntityRegistry, MatchState},
};

const UNREACHABLE_DISTANCE: u16 = u16::MAX;
const FLOW_SEED_RADIUS_CELLS: i32 = 2;
const BLOCKED_CELL_PROBE_DISTANCE: i32 = 10;
#[cfg(test)]
pub(crate) const FLOW_SEED_CANDIDATE_MAXIMUM: u64 =
    ((FLOW_SEED_RADIUS_CELLS * 2 + 1) * (FLOW_SEED_RADIUS_CELLS * 2 + 1)) as u64;

#[derive(Resource, Clone, Debug, Eq, PartialEq)]
pub(crate) struct NavigationGrid {
    pub revision: u64,
    pub dirty: bool,
    clearances: [ClearanceGrid; 4],
    flow_tick: Option<u64>,
    flow_fields: BTreeMap<FlowKey, FlowField>,
    #[cfg(test)]
    pub flow_build_count: u64,
    #[cfg(test)]
    pub flow_seed_los_check_count: u64,
}

#[derive(Clone, Debug, Eq, PartialEq)]
struct ClearanceGrid {
    kind: EnemyKind,
    radius: i32,
    blocked: Vec<bool>,
}

#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd)]
struct FlowKey {
    revision: u64,
    kind: EnemyKind,
    radius: i32,
    target_x: i32,
    target_y: i32,
}

#[derive(Clone, Debug, Eq, PartialEq)]
struct FlowField {
    distances: Vec<u16>,
    #[cfg(test)]
    seed_los_check_count: u64,
}

impl Default for NavigationGrid {
    fn default() -> Self {
        Self {
            revision: 0,
            dirty: true,
            clearances: EnemyKind::ALL.map(|kind| ClearanceGrid {
                kind,
                radius: enemy_tuning(kind).radius,
                blocked: vec![false; NAVIGATION_GRID_WIDTH * NAVIGATION_GRID_WIDTH],
            }),
            flow_tick: None,
            flow_fields: BTreeMap::new(),
            #[cfg(test)]
            flow_build_count: 0,
            #[cfg(test)]
            flow_seed_los_check_count: 0,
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
    let solids = sorted_entities_with::<ArenaObject>(world)
        .into_iter()
        .filter_map(|(_, entity)| {
            let object = world.get::<ArenaObject>(entity)?;
            let spatial = world.get::<Spatial>(entity)?;
            (object.status == ArenaObjectStatus::Active && object.solid)
                .then(|| arena_object_box(spatial, object))
        })
        .collect::<Vec<_>>();
    let clearances = EnemyKind::ALL.map(|kind| {
        let radius = enemy_tuning(kind).radius;
        let mut blocked = vec![false; NAVIGATION_GRID_WIDTH * NAVIGATION_GRID_WIDTH];
        for y in 0..NAVIGATION_GRID_WIDTH {
            for x in 0..NAVIGATION_GRID_WIDTH {
                let center = cell_center(x, y);
                blocked[cell_index(x, y)] = solids
                    .iter()
                    .any(|solid| circle_materially_overlaps_box(center, radius, *solid));
            }
        }
        ClearanceGrid {
            kind,
            radius,
            blocked,
        }
    });
    let mut navigation = world.resource_mut::<NavigationGrid>();
    navigation.clearances = clearances;
    navigation.revision = navigation.revision.wrapping_add(1);
    navigation.dirty = false;
    navigation.flow_tick = None;
    navigation.flow_fields.clear();
}

pub(crate) fn next_waypoint(
    world: &mut World,
    from: Position,
    target: Position,
    kind: EnemyKind,
    radius: i32,
) -> Option<Position> {
    if world.resource::<NavigationGrid>().dirty {
        rebuild_system(world);
    }

    let host_tick = world.resource::<MatchState>().host_tick;
    {
        let mut navigation = world.resource_mut::<NavigationGrid>();
        if navigation.flow_tick != Some(host_tick) {
            navigation.flow_tick = Some(host_tick);
            navigation.flow_fields.clear();
        }
    }
    let revision = world.resource::<NavigationGrid>().revision;
    let key = FlowKey {
        revision,
        kind,
        radius,
        target_x: target.x,
        target_y: target.y,
    };
    let cached = world
        .resource::<NavigationGrid>()
        .flow_fields
        .contains_key(&key);
    if !cached {
        let field = {
            let navigation = world.resource::<NavigationGrid>();
            let clearance = navigation
                .clearances
                .iter()
                .find(|clearance| clearance.kind == kind && clearance.radius == radius)?;
            build_flow_field(world, clearance, target, radius)
        };
        let mut navigation = world.resource_mut::<NavigationGrid>();
        #[cfg(test)]
        {
            navigation.flow_seed_los_check_count = navigation
                .flow_seed_los_check_count
                .wrapping_add(field.seed_los_check_count);
        }
        navigation.flow_fields.insert(key, field);
        #[cfg(test)]
        {
            navigation.flow_build_count = navigation.flow_build_count.wrapping_add(1);
        }
    }

    let navigation = world.resource::<NavigationGrid>();
    let clearance = navigation
        .clearances
        .iter()
        .find(|clearance| clearance.kind == kind && clearance.radius == radius)?;
    let field = navigation.flow_fields.get(&key)?;
    let start = position_cell(from);
    let start_index = cell_index(start.0, start.1);
    let start_distance = field.distances[start_index];
    if start_distance == 0 {
        let center = cell_center(start.0, start.1);
        return (center != from).then_some(center);
    }
    if start_distance != UNREACHABLE_DISTANCE {
        for neighbor in neighbors(start_index).into_iter().flatten() {
            if field.distances[neighbor] < start_distance {
                let (x, y) = index_cell(neighbor);
                return Some(cell_center(x, y));
            }
        }
        return None;
    }
    if !clearance.blocked[start_index] {
        return None;
    }

    let mut best = None;
    for neighbor in neighbors(start_index).into_iter().flatten() {
        if clearance.blocked[neighbor] || field.distances[neighbor] == UNREACHABLE_DISTANCE {
            continue;
        }
        let (x, y) = index_cell(neighbor);
        let waypoint = cell_center(x, y);
        let can_leave = can_leave_blocked_cell(world, from, waypoint, radius);
        if !can_leave {
            continue;
        }
        if best.is_none_or(|(_, distance)| field.distances[neighbor] < distance) {
            best = Some((neighbor, field.distances[neighbor]));
        }
    }
    let (x, y) = index_cell(best?.0);
    Some(cell_center(x, y))
}

fn can_leave_blocked_cell(world: &World, from: Position, waypoint: Position, radius: i32) -> bool {
    let advanced = from.offset(
        Direction::between(from, waypoint),
        BLOCKED_CELL_PROBE_DISTANCE,
    );
    advanced != from
        && position_is_materially_clear(world, advanced, radius)
        && has_line_of_sight(world, advanced, waypoint, radius)
}

fn position_is_materially_clear(world: &World, position: Position, radius: i32) -> bool {
    let registry = world.resource::<EntityRegistry>();
    !registry.entities.values().any(|entity| {
        let Some(object) = world.get::<ArenaObject>(*entity) else {
            return false;
        };
        object.status == ArenaObjectStatus::Active
            && object.solid
            && world.get::<Spatial>(*entity).is_some_and(|spatial| {
                circle_materially_overlaps_box(position, radius, arena_object_box(spatial, object))
            })
    })
}

fn build_flow_field(
    world: &World,
    clearance: &ClearanceGrid,
    target: Position,
    radius: i32,
) -> FlowField {
    let mut distances = vec![UNREACHABLE_DISTANCE; clearance.blocked.len()];
    let mut queue = VecDeque::new();
    #[cfg(test)]
    let mut seed_los_check_count = 0_u64;
    let target_cell = position_cell(target);
    let grid_limit = NAVIGATION_GRID_WIDTH.saturating_sub(1) as i32;
    let minimum_x = (target_cell.0 as i32 - FLOW_SEED_RADIUS_CELLS).max(0);
    let maximum_x = (target_cell.0 as i32 + FLOW_SEED_RADIUS_CELLS).min(grid_limit);
    let minimum_y = (target_cell.1 as i32 - FLOW_SEED_RADIUS_CELLS).max(0);
    let maximum_y = (target_cell.1 as i32 + FLOW_SEED_RADIUS_CELLS).min(grid_limit);
    for y in minimum_y..=maximum_y {
        for x in minimum_x..=maximum_x {
            let index = cell_index(x as usize, y as usize);
            if clearance.blocked[index] {
                continue;
            }
            #[cfg(test)]
            {
                seed_los_check_count = seed_los_check_count.wrapping_add(1);
            }
            if has_line_of_sight(world, cell_center(x as usize, y as usize), target, radius) {
                distances[index] = 0;
                queue.push_back(index);
            }
        }
    }

    while let Some(current) = queue.pop_front() {
        let next_distance = distances[current].saturating_add(1);
        for neighbor in neighbors(current).into_iter().flatten() {
            if clearance.blocked[neighbor] || distances[neighbor] != UNREACHABLE_DISTANCE {
                continue;
            }
            distances[neighbor] = next_distance;
            queue.push_back(neighbor);
        }
    }
    FlowField {
        distances,
        #[cfg(test)]
        seed_los_check_count,
    }
}

pub(crate) fn first_blocking_structure(
    world: &World,
    from: Position,
    target: Position,
    radius: i32,
) -> Option<(StableId, Entity)> {
    first_matching_solid_hit(world, from, target, radius, true)
        .map(|(_, stable_id, entity)| (stable_id, entity))
}

pub(crate) fn has_line_of_sight(
    world: &World,
    from: Position,
    target: Position,
    radius: i32,
) -> bool {
    let registry = world.resource::<EntityRegistry>();
    !registry.entities.values().any(|entity| {
        let Some(object) = world.get::<ArenaObject>(*entity) else {
            return false;
        };
        if object.status != ArenaObjectStatus::Active || !object.solid {
            return false;
        }
        world.get::<Spatial>(*entity).is_some_and(|spatial| {
            let geometry = arena_object_box(spatial, object);
            swept_circle_against_box(from, target, radius, geometry).is_some_and(|time| {
                time.position_between(from, target) != target
                    || circle_materially_overlaps_box(target, radius, geometry)
            })
        })
    })
}

fn first_matching_solid_hit(
    world: &World,
    from: Position,
    target: Position,
    radius: i32,
    destructible_only: bool,
) -> Option<(SweepHitTime, StableId, Entity)> {
    let registry = world.resource::<EntityRegistry>();
    let mut first = None;
    for (stable_id, entity) in &registry.entities {
        let hit = (|| {
            let object = world.get::<ArenaObject>(*entity)?;
            if object.status != ArenaObjectStatus::Active
                || !object.solid
                || (destructible_only && !object.destructible)
            {
                return None;
            }
            let spatial = world.get::<Spatial>(*entity)?;
            swept_circle_against_box(from, target, radius, arena_object_box(spatial, object))
                .map(|time| (time, *stable_id, *entity))
        })();
        if let Some(hit) = hit {
            if first.is_none_or(|current: (SweepHitTime, StableId, Entity)| {
                (hit.0, hit.1) < (current.0, current.1)
            }) {
                first = Some(hit);
            }
        }
    }
    first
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

fn neighbors(index: usize) -> [Option<usize>; 4] {
    let (x, y) = index_cell(index);
    [
        (y + 1 < NAVIGATION_GRID_WIDTH).then(|| cell_index(x, y + 1)),
        (x + 1 < NAVIGATION_GRID_WIDTH).then(|| cell_index(x + 1, y)),
        (y > 0).then(|| cell_index(x, y - 1)),
        (x > 0).then(|| cell_index(x - 1, y)),
    ]
}
