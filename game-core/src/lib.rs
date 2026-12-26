//! Experimental version 9 zombie simulation. One module instance per area.
//! The existing game owns combat effects, ownership, crossings and rewards.
//! Only test/wasm loads this library. Nothing here changes the wire format.

use std::cell::RefCell;

const COLS: usize = 168;
const ROWS: usize = 120;
const N: usize = COLS * ROWS;
const S: i32 = 12;
const WIDTH: isize = COLS as isize;
const DIRS: [isize; 8] = [
    -WIDTH,
    1,
    WIDTH,
    -1,
    1 - WIDTH,
    WIDTH + 1,
    WIDTH - 1,
    -WIDTH - 1,
];
const UNREACHED: u16 = u16::MAX;

struct Routes {
    tiles: [u16; N * 8],
    end: [u32; N],
}

impl Routes {
    const EMPTY: Self = Self {
        tiles: [0; N * 8],
        end: [0; N],
    };
}

struct Board {
    direct: Routes,
    clear: Routes,
    queue: [u16; N],
    sources: [u16; N],
    distance: [u16; N],
    detour: [u16; N],
    goal: [u16; N],
    terrain: [u8; N],
    wall: [u8; N],
    crowd: [i32; N],
    // Only actors due to act this step. Fields are tile, id, step period.
    due: [[u32; 3]; N],
    // Pixel coordinates and status. Status 0 is down, 1 vulnerable, 2 protected.
    targets: [[i32; 3]; N],
}

thread_local! {
    static BOARD: RefCell<Board> = const { RefCell::new(Board {
        direct: Routes::EMPTY,
        clear: Routes::EMPTY,
        queue: [0; N],
        sources: [0; N],
        distance: [0; N],
        detour: [0; N],
        goal: [0; N],
        terrain: [0; N],
        wall: [0; N],
        crowd: [0; N],
        due: [[0; 3]; N],
        targets: [[0; 3]; N],
    }) };
}

// Stable views into fixed-size buffers. There is no allocator or memory
// growth in the step loop. JavaScript writes only between Rust borrows.
#[unsafe(no_mangle)]
pub extern "C" fn buffer(id: u32) -> *mut u8 {
    BOARD.with_borrow_mut(|b| match id {
        0 => b.direct.tiles.as_mut_ptr().cast(),
        1 => b.direct.end.as_mut_ptr().cast(),
        2 => b.clear.tiles.as_mut_ptr().cast(),
        3 => b.clear.end.as_mut_ptr().cast(),
        4 => b.sources.as_mut_ptr().cast(),
        5 => b.distance.as_mut_ptr().cast(),
        6 => b.detour.as_mut_ptr().cast(),
        7 => b.goal.as_mut_ptr().cast(),
        8 => b.terrain.as_mut_ptr(),
        9 => b.wall.as_mut_ptr(),
        10 => b.crowd.as_mut_ptr().cast(),
        11 => b.due.as_mut_ptr().cast(),
        12 => b.targets.as_mut_ptr().cast(),
        _ => std::ptr::null_mut(),
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn dimensions() -> usize {
    (COLS << 16) | (ROWS << 8) | S as usize
}

// Multi-source breadth-first search. Insert targets and visit neighbors
// in exactly the order used in Game.flood, including ties and duplicates.
fn flood<const DIRECT: bool>(
    sources: &[u16],
    routes: &Routes,
    d: &mut [u16; N],
    goal: &mut [u16; N],
    q: &mut [u16; N],
) {
    d.fill(UNREACHED);
    let mut start = 0;
    let mut end = 0;
    for &source in sources {
        let i = source as usize;
        if d[i] != 0 {
            d[i] = 0;
            goal[i] = source;
            q[end] = source;
            end += 1;
        }
    }
    while start < end {
        let i = q[start] as usize;
        start += 1;
        for k in (i * 8)..(routes.end[i] as usize) {
            let item = routes.tiles[k];
            let j = item as usize;
            if d[j] == UNREACHED {
                d[j] = d[i] + 1;
                if DIRECT {
                    goal[j] = goal[i];
                }
                q[end] = item;
                end += 1;
            }
        }
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn paths(count: usize, avoid: bool) {
    BOARD.with_borrow_mut(|b| {
        let seeds = &b.sources[..count];
        if avoid {
            flood::<false>(seeds, &b.clear, &mut b.detour, &mut b.goal, &mut b.queue);
        } else {
            flood::<true>(seeds, &b.direct, &mut b.distance, &mut b.goal, &mut b.queue);
        }
    });
}

// The callback runs between decisions. A crossing can reserve the old
// tile, a hit on spikes can free a tile, and a bite can protect a player.
// The next zombie must see the actual outcome of the previous decision.
enum Action {
    Wait,
    Shift(usize),
    Strike(usize, u32),
    Bite(usize),
}

impl Board {
    fn contact(&self, x: i32, y: i32, count: usize) -> Action {
        let cx = x * S + S / 2;
        let cy = y * S + S / 2;
        'target: for (who, &[px, py, status]) in self.targets[..count].iter().enumerate() {
            if status == 0 || (px - cx).abs() > 18 || (py - cy).abs() > 18 {
                continue;
            }
            let ux = (px - cx) as f64 / S as f64;
            let uy = (py - cy) as f64 / S as f64;
            for step in [1., 4., 7., 10.] {
                let col = ((cx as f64 + ux * step) / S as f64).floor() as i32;
                let row = ((cy as f64 + uy * step) / S as f64).floor() as i32;
                if col < 1
                    || row < 1
                    || col >= COLS as i32 - 1
                    || row >= ROWS as i32 - 1
                    || self.terrain[col as usize + row as usize * COLS] != 0
                {
                    continue 'target;
                }
            }
            // Even a protected target can be standing behind a wall.
            for tile in [
                x as usize + COLS * (py / S) as usize,
                (px / S) as usize + COLS * y as usize,
            ] {
                if self.wall[tile] != 0 {
                    return Action::Strike(tile, 0);
                }
            }
            if status == 1 {
                return Action::Bite(who);
            }
        }
        Action::Wait
    }

    fn decide(
        &self,
        [cell, id, period]: [u32; 3],
        tick: u32,
        radius: u16,
        targets: usize,
    ) -> Action {
        let i = cell as usize;
        let x = (i % COLS) as i32;
        let y = (i / COLS) as i32;
        let direct = self.distance[i];
        let field =
            if radius != 0 && direct > radius && self.detour[i] <= direct.saturating_add(radius) {
                &self.detour
            } else {
                &self.distance
            };
        let dist = field[i];
        if dist <= 1 {
            return self.contact(x, y, targets);
        }
        let goal = self.goal[i] as usize;
        let dx = (goal % COLS) as i32 - x;
        let dy = (goal / COLS) as i32 - y;
        let ax = dx.unsigned_abs();
        let ay = dy.unsigned_abs();
        let step = tick / period;
        // Reduce first to preserve the JavaScript result for large IDs.
        let roll = ((id % 101) * 37 + (step % 101) * 71) % 101;
        let diagonal = roll * ax.max(ay) < 101 * ax.min(ay);
        let route = if ax >= ay || diagonal {
            dx.signum() as isize
        } else {
            0
        } + if ay >= ax || diagonal {
            dy.signum() as isize * WIDTH
        } else {
            0
        };
        let offset = id.wrapping_add(tick) as usize & 3;
        let mut best = None;
        let mut score = dist as u32 * 16 + 6;
        let mut blocked = None;
        for k in 0..8 {
            let dir = (k & 4) + ((k + offset) & 3);
            let dir_step = DIRS[dir];
            let j = i.wrapping_add_signed(dir_step);
            let value = field[j];
            if value > dist || self.terrain[j] != 0 {
                continue;
            }
            if dir >= 4 {
                let a = i.wrapping_add_signed(DIRS[dir - 4]);
                let b = i.wrapping_add_signed(DIRS[(dir - 3) % 4]);
                if self.terrain[a] | self.terrain[b] | self.wall[a] | self.wall[b] != 0 {
                    continue;
                }
            }
            if self.wall[j] != 0 {
                if value < dist && dir < 4 {
                    blocked = Some(dir_step);
                }
                continue;
            }
            if self.crowd[j] != 0 || value == 0 {
                continue;
            }
            let s = value as u32 * 16
                + if dir_step == route {
                    0
                } else if dir >= 4 {
                    2
                } else {
                    1
                };
            if s < score {
                best = Some(j);
                score = s;
            }
        }
        if let Some(j) = best
            && field[j] < dist
        {
            return Action::Shift(j);
        }
        if let Some(dir) = blocked {
            let mut bonus = 0;
            for n in 1..5 {
                let behind = i.wrapping_add_signed(-n * dir);
                if self.crowd.get(behind).copied().unwrap_or_default() == 0 {
                    break;
                }
                bonus += 2;
            }
            return Action::Strike(i.wrapping_add_signed(dir), bonus);
        }
        if let Some(j) = best
            && (id % 5 + step % 5).is_multiple_of(5)
        {
            return Action::Shift(j);
        }
        Action::Wait
    }
}

#[link(wasm_import_module = "game")]
unsafe extern "C" {
    fn commit(index: usize, kind: u32, value: usize, bonus: u32);
}

#[unsafe(no_mangle)]
pub extern "C" fn simulate(count: usize, tick: u32, radius: u16, targets: usize) {
    for index in 0..count {
        let decision = BOARD.with_borrow(|b| b.decide(b.due[index], tick, radius, targets));
        let (kind, value, bonus) = match decision {
            Action::Wait => continue,
            Action::Shift(tile) => (1, tile, 0),
            Action::Strike(tile, bonus) => (2, tile, bonus),
            Action::Bite(who) => (3, who, 0),
        };
        // SAFETY: the import has the signature above and the board borrow
        // has ended. The host can update its typed-array views now.
        unsafe { commit(index, kind, value, bonus) };
    }
}
