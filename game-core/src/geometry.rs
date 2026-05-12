use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Vector {
    pub(crate) x: f32,
    pub(crate) y: f32,
}

pub(crate) fn segment_bounds_hit_fraction(
    start: Vector,
    end: Vector,
    position: Vector,
    size: Vector,
) -> Option<f32> {
    let min = Vector {
        x: position.x - size.x / 2.0,
        y: position.y - size.y / 2.0,
    };
    let max = Vector {
        x: position.x + size.x / 2.0,
        y: position.y + size.y / 2.0,
    };
    let delta = Vector {
        x: end.x - start.x,
        y: end.y - start.y,
    };
    let Some((x_min, x_max)) = clipped_segment_axis(start.x, delta.x, min.x, max.x) else {
        return None;
    };
    let Some((y_min, y_max)) = clipped_segment_axis(start.y, delta.y, min.y, max.y) else {
        return None;
    };

    let entry = x_min.max(y_min).max(0.0);
    let exit = x_max.min(y_max).min(1.0);

    if entry <= exit {
        Some(entry)
    } else {
        None
    }
}

pub(crate) fn segment_circle_hit_fraction(
    start: Vector,
    end: Vector,
    center: Vector,
    radius: f32,
) -> Option<f32> {
    let delta = Vector {
        x: end.x - start.x,
        y: end.y - start.y,
    };
    let offset = Vector {
        x: start.x - center.x,
        y: start.y - center.y,
    };
    let a = delta.x * delta.x + delta.y * delta.y;

    if a <= f32::EPSILON {
        return (offset.x * offset.x + offset.y * offset.y <= radius * radius).then_some(0.0);
    }

    let b = 2.0 * (offset.x * delta.x + offset.y * delta.y);
    let c = offset.x * offset.x + offset.y * offset.y - radius * radius;
    let discriminant = b * b - 4.0 * a * c;

    if discriminant < 0.0 {
        return None;
    }

    let root = discriminant.sqrt();
    let first = (-b - root) / (2.0 * a);
    let second = (-b + root) / (2.0 * a);

    [first, second]
        .into_iter()
        .filter(|fraction| (0.0..=1.0).contains(fraction))
        .min_by(|a, b| a.total_cmp(b))
}

fn clipped_segment_axis(start: f32, delta: f32, min: f32, max: f32) -> Option<(f32, f32)> {
    if delta.abs() <= f32::EPSILON {
        if start < min || start > max {
            return None;
        }

        return Some((0.0, 1.0));
    }

    let entry = (min - start) / delta;
    let exit = (max - start) / delta;

    Some((entry.min(exit), entry.max(exit)))
}

pub(crate) fn rotate_vector(vector: Vector, radians: f32) -> Vector {
    let sin = radians.sin();
    let cos = radians.cos();

    Vector {
        x: vector.x * cos - vector.y * sin,
        y: vector.x * sin + vector.y * cos,
    }
}

pub(crate) fn normalize(vector: Vector) -> Vector {
    let magnitude = (vector.x.powi(2) + vector.y.powi(2)).sqrt();

    if magnitude <= f32::EPSILON {
        return Vector::default();
    }

    Vector {
        x: vector.x / magnitude,
        y: vector.y / magnitude,
    }
}

pub(crate) fn read_aim_direction(next_aim: Vector, current_aim: Vector) -> Vector {
    let normalized = normalize(next_aim);

    if normalized.x == 0.0 && normalized.y == 0.0 {
        current_aim
    } else {
        normalized
    }
}
