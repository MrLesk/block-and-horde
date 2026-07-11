use super::{
    contracts::{MatchId, Vector2},
    definitions::{
        ARENA_HALF_EXTENT, INPUT_UNITS, MATCH_SEED_DOMAIN, PLAYER_SPAWN_COLUMNS,
        PLAYER_SPAWN_ORIGIN, PLAYER_SPAWN_SPACING, RUN_SEED_DOMAIN, WORLD_UNITS_PER_METER,
    },
};

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub(crate) struct Position {
    pub x: i32,
    pub y: i32,
}

impl Position {
    pub const fn new(x: i32, y: i32) -> Self {
        Self { x, y }
    }

    pub fn offset(self, direction: Direction, distance: i32) -> Self {
        Self {
            x: self.x + direction.x * distance / INPUT_UNITS,
            y: self.y + direction.y * distance / INPUT_UNITS,
        }
    }

    pub fn clamped_to_arena(self, radius: i32) -> Self {
        let limit = ARENA_HALF_EXTENT - radius;
        Self {
            x: self.x.clamp(-limit, limit),
            y: self.y.clamp(-limit, limit),
        }
    }

    pub fn to_public(self) -> Vector2 {
        Vector2 {
            x: self.x as f32 / WORLD_UNITS_PER_METER as f32,
            y: self.y as f32 / WORLD_UNITS_PER_METER as f32,
        }
    }
}

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub(crate) struct Direction {
    pub x: i32,
    pub y: i32,
}

impl Direction {
    pub const RIGHT: Self = Self {
        x: INPUT_UNITS,
        y: 0,
    };

    pub fn from_input(vector: Vector2) -> Self {
        let x = (vector.x * INPUT_UNITS as f32).round() as i32;
        let y = (vector.y * INPUT_UNITS as f32).round() as i32;
        normalize_components(x, y)
    }

    pub fn between(from: Position, to: Position) -> Self {
        normalize_to_unit(to.x - from.x, to.y - from.y)
    }

    pub fn spread(self, tangent_offset: i32, denominator: i32) -> Self {
        let tangent_x = -self.y;
        let tangent_y = self.x;
        normalize_to_unit(
            self.x.saturating_mul(denominator) + tangent_x.saturating_mul(tangent_offset),
            self.y.saturating_mul(denominator) + tangent_y.saturating_mul(tangent_offset),
        )
    }

    pub const fn is_zero(self) -> bool {
        self.x == 0 && self.y == 0
    }

    pub fn to_public(self) -> Vector2 {
        Vector2 {
            x: self.x as f32 / INPUT_UNITS as f32,
            y: self.y as f32 / INPUT_UNITS as f32,
        }
    }

    pub fn velocity_per_second(self, distance_per_tick: i32, ticks_per_second: u16) -> Vector2 {
        let units_per_second = distance_per_tick * i32::from(ticks_per_second);
        Vector2 {
            x: self.x as f32 * units_per_second as f32
                / (INPUT_UNITS * WORLD_UNITS_PER_METER) as f32,
            y: self.y as f32 * units_per_second as f32
                / (INPUT_UNITS * WORLD_UNITS_PER_METER) as f32,
        }
    }
}

fn normalize_components(x: i32, y: i32) -> Direction {
    if x == 0 && y == 0 {
        return Direction::default();
    }

    let squared = (i64::from(x) * i64::from(x) + i64::from(y) * i64::from(y)) as u64;
    let input_limit_squared = (i64::from(INPUT_UNITS) * i64::from(INPUT_UNITS)) as u64;
    if squared <= input_limit_squared {
        return Direction { x, y };
    }
    let magnitude = integer_sqrt_ceil(squared).max(1) as i64;

    Direction {
        x: (i64::from(x) * i64::from(INPUT_UNITS) / magnitude) as i32,
        y: (i64::from(y) * i64::from(INPUT_UNITS) / magnitude) as i32,
    }
}

fn normalize_to_unit(x: i32, y: i32) -> Direction {
    if x == 0 && y == 0 {
        return Direction::default();
    }

    let squared = (i64::from(x) * i64::from(x) + i64::from(y) * i64::from(y)) as u64;
    let magnitude = integer_sqrt_ceil(squared).max(1) as i64;
    Direction {
        x: (i64::from(x) * i64::from(INPUT_UNITS) / magnitude) as i32,
        y: (i64::from(y) * i64::from(INPUT_UNITS) / magnitude) as i32,
    }
}

fn integer_sqrt(value: u64) -> u64 {
    if value < 2 {
        return value;
    }

    let mut estimate = value;
    let mut next = (estimate + value / estimate) / 2;
    while next < estimate {
        estimate = next;
        next = (estimate + value / estimate) / 2;
    }
    estimate
}

fn integer_sqrt_ceil(value: u64) -> u64 {
    let floor = integer_sqrt(value);
    if floor * floor == value {
        floor
    } else {
        floor + 1
    }
}

pub(crate) fn squared_distance(left: Position, right: Position) -> u64 {
    let x = i64::from(left.x) - i64::from(right.x);
    let y = i64::from(left.y) - i64::from(right.y);
    (x * x + y * y) as u64
}

pub(crate) fn player_spawn_position(index: usize) -> Position {
    let initial_slots = (PLAYER_SPAWN_COLUMNS * PLAYER_SPAWN_COLUMNS) as usize;
    if index < initial_slots {
        let index = index as i32;
        return Position {
            x: PLAYER_SPAWN_ORIGIN + (index % PLAYER_SPAWN_COLUMNS) * PLAYER_SPAWN_SPACING,
            y: PLAYER_SPAWN_ORIGIN + (index / PLAYER_SPAWN_COLUMNS) * PLAYER_SPAWN_SPACING,
        };
    }

    let mut remaining = index - initial_slots;
    let mut side_cells = PLAYER_SPAWN_COLUMNS + 2;
    loop {
        let perimeter_cells = (4 * side_cells - 4) as usize;
        if remaining < perimeter_cells {
            return spawn_ring_position(side_cells, remaining as i32);
        }
        remaining -= perimeter_cells;
        side_cells = side_cells.saturating_add(2);
    }
}

fn spawn_ring_position(side_cells: i32, offset: i32) -> Position {
    let half_span = (side_cells - 1) * PLAYER_SPAWN_SPACING / 2;
    let minimum = -half_span;
    let maximum = half_span;
    if offset < side_cells {
        return Position::new(minimum + offset * PLAYER_SPAWN_SPACING, minimum);
    }
    let offset = offset - side_cells;
    if offset < side_cells - 1 {
        return Position::new(maximum, minimum + (offset + 1) * PLAYER_SPAWN_SPACING);
    }
    let offset = offset - (side_cells - 1);
    if offset < side_cells - 1 {
        return Position::new(maximum - (offset + 1) * PLAYER_SPAWN_SPACING, maximum);
    }
    let offset = offset - (side_cells - 1);
    Position::new(minimum, maximum - (offset + 1) * PLAYER_SPAWN_SPACING)
}

pub(crate) fn derive_run_seed(root_seed: u64, run_index: u64) -> u64 {
    mix64(root_seed ^ RUN_SEED_DOMAIN ^ mix64(run_index))
}

pub(crate) fn derive_match_id(root_seed: u64, run_index: u64) -> MatchId {
    MatchId(format!(
        "match-{:016x}",
        mix64(root_seed ^ MATCH_SEED_DOMAIN ^ mix64(run_index))
    ))
}

pub(crate) fn deterministic_choice(seed: u64, domain: u64, counter: u64, count: usize) -> usize {
    (mix64(seed ^ domain ^ mix64(counter)) % count as u64) as usize
}

pub(crate) fn mix64(mut value: u64) -> u64 {
    value = value.wrapping_add(0x9e37_79b9_7f4a_7c15);
    value = (value ^ (value >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    value = (value ^ (value >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    value ^ (value >> 31)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn diagonal_input_is_normalized_with_integer_math() {
        let direction = Direction::from_input(Vector2 { x: 1.0, y: 1.0 });
        assert_eq!(direction, Direction { x: 7_070, y: 7_070 });
    }

    #[test]
    fn near_axis_input_never_exceeds_configured_movement_magnitude() {
        let direction = Direction::from_input(Vector2 { x: 0.0112, y: 1.0 });
        assert_eq!(direction, Direction { x: 111, y: 9_999 });
        assert!(
            i64::from(direction.x) * i64::from(direction.x)
                + i64::from(direction.y) * i64::from(direction.y)
                <= i64::from(INPUT_UNITS) * i64::from(INPUT_UNITS)
        );
    }

    #[test]
    fn seed_derivation_is_repeatable_and_run_scoped() {
        assert_eq!(derive_run_seed(17, 2), derive_run_seed(17, 2));
        assert_ne!(derive_run_seed(17, 1), derive_run_seed(17, 2));
        assert_ne!(derive_match_id(17, 1), derive_match_id(17, 2));
    }
}
