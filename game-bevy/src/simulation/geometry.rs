use super::{
    definitions::{ARENA_HALF_EXTENT, INPUT_UNITS},
    deterministic::{Direction, Position},
};

const DIAGONAL_AXIS: i32 = 7_071;
const SWEEP_TIME_UNITS: i128 = 1_000_000_000;

const ORIENTATION_AXES: [Direction; 8] = [
    Direction {
        x: INPUT_UNITS,
        y: 0,
    },
    Direction {
        x: DIAGONAL_AXIS,
        y: DIAGONAL_AXIS,
    },
    Direction {
        x: 0,
        y: INPUT_UNITS,
    },
    Direction {
        x: -DIAGONAL_AXIS,
        y: DIAGONAL_AXIS,
    },
    Direction {
        x: -INPUT_UNITS,
        y: 0,
    },
    Direction {
        x: -DIAGONAL_AXIS,
        y: -DIAGONAL_AXIS,
    },
    Direction {
        x: 0,
        y: -INPUT_UNITS,
    },
    Direction {
        x: DIAGONAL_AXIS,
        y: -DIAGONAL_AXIS,
    },
];

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct OrientedBox {
    pub center: Position,
    pub orientation_steps: u8,
    pub half_normal: i32,
    pub half_tangent: i32,
}

#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd)]
pub(crate) struct SweepHitTime(u64);

impl SweepHitTime {
    pub fn position_between(self, start: Position, end: Position) -> Position {
        let x = i128::from(start.x)
            + (i128::from(end.x) - i128::from(start.x)) * i128::from(self.0) / SWEEP_TIME_UNITS;
        let y = i128::from(start.y)
            + (i128::from(end.y) - i128::from(start.y)) * i128::from(self.0) / SWEEP_TIME_UNITS;
        Position::new(x as i32, y as i32)
    }
}

impl OrientedBox {
    pub fn normal(self) -> Direction {
        orientation_axis(self.orientation_steps)
    }

    pub fn tangent(self) -> Direction {
        orientation_axis((self.orientation_steps + 2) % 8)
    }

    pub fn endpoints(self) -> [Position; 2] {
        let tangent = self.tangent();
        [
            offset_axis(self.center, tangent, -self.half_tangent),
            offset_axis(self.center, tangent, self.half_tangent),
        ]
    }

    pub fn translated(self, x: i32, y: i32) -> Self {
        Self {
            center: Position::new(self.center.x + x, self.center.y + y),
            ..self
        }
    }
}

pub(crate) fn quantize_orientation(aim: Direction) -> u8 {
    if aim.is_zero() {
        return 0;
    }
    ORIENTATION_AXES
        .iter()
        .enumerate()
        .max_by_key(|(index, axis)| (dot_direction(aim, **axis), 8 - *index))
        .map(|(index, _)| index as u8)
        .unwrap_or(0)
}

pub(crate) fn orientation_axis(steps: u8) -> Direction {
    ORIENTATION_AXES[usize::from(steps % 8)]
}

pub(crate) fn boxes_materially_overlap(left: OrientedBox, right: OrientedBox) -> bool {
    let delta = Position::new(
        right.center.x - left.center.x,
        right.center.y - left.center.y,
    );
    for axis in [
        left.normal(),
        left.tangent(),
        right.normal(),
        right.tangent(),
    ] {
        let center_projection = dot_position(delta, axis).unsigned_abs() as i128;
        let radii =
            projection_radius_numerator(left, axis) + projection_radius_numerator(right, axis);
        if center_projection * i128::from(INPUT_UNITS) >= radii {
            return false;
        }
    }
    true
}

pub(crate) fn circle_materially_overlaps_box(
    center: Position,
    radius: i32,
    target: OrientedBox,
) -> bool {
    circle_box_distance_squared(center, target) < i64::from(radius) * i64::from(radius)
}

pub(crate) fn circles_materially_overlap(
    left: Position,
    left_radius: i32,
    right: Position,
    right_radius: i32,
) -> bool {
    let radius = i64::from(left_radius + right_radius);
    super::deterministic::squared_distance(left, right) < (radius * radius) as u64
}

pub(crate) fn swept_circle_against_circle(
    start: Position,
    end: Position,
    radius: i32,
    target_center: Position,
    target_radius: i32,
) -> Option<SweepHitTime> {
    let offset_x = i128::from(start.x) - i128::from(target_center.x);
    let offset_y = i128::from(start.y) - i128::from(target_center.y);
    let combined_radius = i128::from(radius) + i128::from(target_radius);
    let distance_from_edge =
        offset_x * offset_x + offset_y * offset_y - combined_radius * combined_radius;
    if distance_from_edge <= 0 {
        return Some(SweepHitTime(0));
    }

    let delta_x = i128::from(end.x) - i128::from(start.x);
    let delta_y = i128::from(end.y) - i128::from(start.y);
    let segment_length_squared = delta_x * delta_x + delta_y * delta_y;
    if segment_length_squared == 0 {
        return None;
    }

    let approach = -(offset_x * delta_x + offset_y * delta_y);
    if approach <= 0 {
        return None;
    }
    let discriminant = approach * approach - segment_length_squared * distance_from_edge;
    if discriminant < 0 {
        return None;
    }

    let scaled_root =
        ((discriminant as u128) * (SWEEP_TIME_UNITS as u128) * (SWEEP_TIME_UNITS as u128)).isqrt()
            as i128;
    let entry_numerator = approach * SWEEP_TIME_UNITS - scaled_root;
    if entry_numerator > segment_length_squared * SWEEP_TIME_UNITS {
        return None;
    }
    Some(SweepHitTime(
        (entry_numerator / segment_length_squared) as u64,
    ))
}

pub(crate) fn swept_circle_against_box(
    start: Position,
    end: Position,
    radius: i32,
    target: OrientedBox,
) -> Option<SweepHitTime> {
    if circle_box_distance_squared(start, target) <= i64::from(radius) * i64::from(radius) {
        return Some(SweepHitTime(0));
    }

    let local_start = box_local_position(start, target);
    let local_end = box_local_position(end, target);
    let mut earliest = None;

    for normal_boundary in [-target.half_normal - radius, target.half_normal + radius] {
        retain_earliest(
            &mut earliest,
            boundary_hit_time(
                local_start.x,
                local_end.x,
                normal_boundary,
                local_start.y,
                local_end.y,
                target.half_tangent,
            ),
        );
    }
    for tangent_boundary in [-target.half_tangent - radius, target.half_tangent + radius] {
        retain_earliest(
            &mut earliest,
            boundary_hit_time(
                local_start.y,
                local_end.y,
                tangent_boundary,
                local_start.x,
                local_end.x,
                target.half_normal,
            ),
        );
    }
    for normal in [-target.half_normal, target.half_normal] {
        for tangent in [-target.half_tangent, target.half_tangent] {
            retain_earliest(
                &mut earliest,
                swept_circle_against_circle(
                    local_start,
                    local_end,
                    radius,
                    Position::new(normal, tangent),
                    0,
                ),
            );
        }
    }

    earliest
}

pub(crate) fn box_overlaps_arena_boundary(target: OrientedBox) -> bool {
    let normal = target.normal();
    let tangent = target.tangent();
    let x_extent = divide_ceil(
        i64::from(target.half_normal) * i64::from(normal.x.abs())
            + i64::from(target.half_tangent) * i64::from(tangent.x.abs()),
        i64::from(INPUT_UNITS),
    );
    let y_extent = divide_ceil(
        i64::from(target.half_normal) * i64::from(normal.y.abs())
            + i64::from(target.half_tangent) * i64::from(tangent.y.abs()),
        i64::from(INPUT_UNITS),
    );
    i64::from(target.center.x.abs()) + x_extent > i64::from(ARENA_HALF_EXTENT)
        || i64::from(target.center.y.abs()) + y_extent > i64::from(ARENA_HALF_EXTENT)
}

pub(crate) fn endpoint_connection_is_only_touching(
    proposed: OrientedBox,
    existing: OrientedBox,
    shared_endpoint: Position,
) -> bool {
    let proposed_other = proposed
        .endpoints()
        .into_iter()
        .find(|endpoint| *endpoint != shared_endpoint);
    let existing_other = existing
        .endpoints()
        .into_iter()
        .find(|endpoint| *endpoint != shared_endpoint);
    let (Some(proposed_other), Some(existing_other)) = (proposed_other, existing_other) else {
        return false;
    };
    let proposed_vector = Position::new(
        proposed_other.x - shared_endpoint.x,
        proposed_other.y - shared_endpoint.y,
    );
    let existing_vector = Position::new(
        existing_other.x - shared_endpoint.x,
        existing_other.y - shared_endpoint.y,
    );
    let cross = i64::from(proposed_vector.x) * i64::from(existing_vector.y)
        - i64::from(proposed_vector.y) * i64::from(existing_vector.x);
    let dot = i64::from(proposed_vector.x) * i64::from(existing_vector.x)
        + i64::from(proposed_vector.y) * i64::from(existing_vector.y);
    cross != 0 || dot <= 0
}

fn projection_radius_numerator(target: OrientedBox, axis: Direction) -> i128 {
    i128::from(target.half_normal) * i128::from(dot_direction(target.normal(), axis).abs())
        + i128::from(target.half_tangent) * i128::from(dot_direction(target.tangent(), axis).abs())
}

fn circle_box_distance_squared(center: Position, target: OrientedBox) -> i64 {
    let local = box_local_position(center, target);
    let outside_normal = (local.x.abs() - target.half_normal).max(0);
    let outside_tangent = (local.y.abs() - target.half_tangent).max(0);
    i64::from(outside_normal) * i64::from(outside_normal)
        + i64::from(outside_tangent) * i64::from(outside_tangent)
}

fn box_local_position(position: Position, target: OrientedBox) -> Position {
    let delta = Position::new(position.x - target.center.x, position.y - target.center.y);
    Position::new(
        local_coordinate(delta, target.normal()),
        local_coordinate(delta, target.tangent()),
    )
}

fn boundary_hit_time(
    start: i32,
    end: i32,
    boundary: i32,
    cross_start: i32,
    cross_end: i32,
    cross_limit: i32,
) -> Option<SweepHitTime> {
    let mut numerator = i128::from(boundary) - i128::from(start);
    let mut denominator = i128::from(end) - i128::from(start);
    if denominator < 0 {
        numerator = -numerator;
        denominator = -denominator;
    }
    if denominator == 0 || !(0..=denominator).contains(&numerator) {
        return None;
    }

    let cross_numerator = i128::from(cross_start) * denominator
        + (i128::from(cross_end) - i128::from(cross_start)) * numerator;
    if cross_numerator.abs() > i128::from(cross_limit) * denominator {
        return None;
    }

    Some(SweepHitTime(
        (numerator * SWEEP_TIME_UNITS / denominator) as u64,
    ))
}

fn retain_earliest(earliest: &mut Option<SweepHitTime>, candidate: Option<SweepHitTime>) {
    if let Some(candidate) = candidate {
        *earliest = Some(earliest.map_or(candidate, |current| current.min(candidate)));
    }
}

fn local_coordinate(delta: Position, axis: Direction) -> i32 {
    divide_round(dot_position(delta, axis), i64::from(INPUT_UNITS)) as i32
}

fn offset_axis(position: Position, axis: Direction, distance: i32) -> Position {
    Position::new(
        position.x
            + divide_round(
                i64::from(axis.x) * i64::from(distance),
                i64::from(INPUT_UNITS),
            ) as i32,
        position.y
            + divide_round(
                i64::from(axis.y) * i64::from(distance),
                i64::from(INPUT_UNITS),
            ) as i32,
    )
}

fn dot_direction(left: Direction, right: Direction) -> i64 {
    i64::from(left.x) * i64::from(right.x) + i64::from(left.y) * i64::from(right.y)
}

fn dot_position(position: Position, axis: Direction) -> i64 {
    i64::from(position.x) * i64::from(axis.x) + i64::from(position.y) * i64::from(axis.y)
}

fn divide_round(value: i64, divisor: i64) -> i64 {
    if value >= 0 {
        (value + divisor / 2) / divisor
    } else {
        (value - divisor / 2) / divisor
    }
}

fn divide_ceil(value: i64, divisor: i64) -> i64 {
    (value + divisor - 1) / divisor
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn eight_cardinal_and_diagonal_aims_quantize_in_contract_order() {
        for (index, aim) in ORIENTATION_AXES.into_iter().enumerate() {
            assert_eq!(quantize_orientation(aim), index as u8);
        }
    }

    #[test]
    fn barricade_endpoints_span_perpendicular_to_the_face_normal() {
        let east_facing = OrientedBox {
            center: Position::new(0, 0),
            orientation_steps: 0,
            half_normal: 200,
            half_tangent: 1_250,
        };
        assert_eq!(
            east_facing.endpoints(),
            [Position::new(0, -1_250), Position::new(0, 1_250)]
        );
    }
}
