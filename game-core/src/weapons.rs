use serde::Serialize;

use crate::constants::*;
use crate::geometry::{read_aim_direction, rotate_vector, Vector};
use crate::state::{PlayerState, PlayerWeaponInventory, PlayerWeaponState, ProjectileState};

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct WeaponDefinitions {
    pub(crate) pistol: WeaponDefinition,
    pub(crate) shotgun: WeaponDefinition,
    pub(crate) grenade: WeaponDefinition,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct WeaponDefinition {
    pub(crate) cooldown_ticks: u32,
    pub(crate) aim_cue_distance: f32,
    pub(crate) spread_angles: Vec<f32>,
    pub(crate) fuse_ticks: Option<u32>,
    pub(crate) blast_radius: Option<f32>,
}

impl Default for WeaponDefinitions {
    fn default() -> Self {
        WeaponDefinitions {
            pistol: WeaponDefinition {
                cooldown_ticks: PISTOL_COOLDOWN_TICKS,
                aim_cue_distance: 2.2,
                spread_angles: vec![0.0],
                fuse_ticks: None,
                blast_radius: None,
            },
            shotgun: WeaponDefinition {
                cooldown_ticks: SHOTGUN_COOLDOWN_TICKS,
                aim_cue_distance: 1.45,
                spread_angles: SHOTGUN_SPREAD_ANGLES.to_vec(),
                fuse_ticks: None,
                blast_radius: None,
            },
            grenade: WeaponDefinition {
                cooldown_ticks: GRENADE_COOLDOWN_TICKS,
                aim_cue_distance: 3.2,
                spread_angles: vec![0.0],
                fuse_ticks: Some(GRENADE_PROJECTILE_LIFETIME_TICKS),
                blast_radius: Some(GRENADE_BLAST_RADIUS),
            },
        }
    }
}

pub(crate) struct WeaponFireResult {
    pub(crate) weapon_kind: String,
    pub(crate) projectiles: Vec<ProjectileState>,
}

pub(crate) fn decrement_weapon_cooldown(weapon: &mut PlayerWeaponState) {
    weapon.cooldown_ticks_remaining = weapon.cooldown_ticks_remaining.saturating_sub(1);
}

pub(crate) fn apply_weapon_switch(player: &mut PlayerState, switch_weapon: &str) {
    match switch_weapon {
        "next" => {
            if let Some(weapon) =
                adjacent_available_weapon(&player.weapons, &player.current_weapon, 1)
            {
                player.current_weapon = weapon.to_string();
            }
        }
        "previous" => {
            if let Some(weapon) =
                adjacent_available_weapon(&player.weapons, &player.current_weapon, -1)
            {
                player.current_weapon = weapon.to_string();
            }
        }
        "pistol" | "shotgun" | "grenade" if weapon_available(&player.weapons, switch_weapon) => {
            player.current_weapon = switch_weapon.to_string();
        }
        _ => {}
    }
}

fn adjacent_available_weapon(
    weapons: &PlayerWeaponInventory,
    current_weapon: &str,
    direction: i32,
) -> Option<&'static str> {
    let weapon_order = ["pistol", "shotgun", "grenade"];
    let current_index = weapon_order
        .iter()
        .position(|weapon| *weapon == current_weapon)
        .unwrap_or(0) as i32;

    for offset in 1..=weapon_order.len() as i32 {
        let index = (current_index + direction * offset).rem_euclid(weapon_order.len() as i32);
        let weapon = weapon_order[index as usize];

        if weapon_available(weapons, weapon) {
            return Some(weapon);
        }
    }

    None
}

pub(crate) fn weapon_available(weapons: &PlayerWeaponInventory, weapon_kind: &str) -> bool {
    match weapon_kind {
        "pistol" => weapons.pistol.available,
        "shotgun" => weapons.shotgun.available,
        "grenade" => weapons.grenade.available,
        _ => false,
    }
}

fn weapon_state_mut<'a>(
    weapons: &'a mut PlayerWeaponInventory,
    weapon_kind: &str,
) -> Option<&'a mut PlayerWeaponState> {
    match weapon_kind {
        "pistol" => Some(&mut weapons.pistol),
        "shotgun" => Some(&mut weapons.shotgun),
        "grenade" => Some(&mut weapons.grenade),
        _ => None,
    }
}

pub(crate) fn fire_player_weapon(
    player: &mut PlayerState,
    tick: u32,
    projectile_seq: &mut u32,
) -> Option<WeaponFireResult> {
    let weapon_kind = player.current_weapon.clone();
    let owner_player_id = player.id.clone();
    let position = player.position;
    let direction = read_aim_direction(player.aim_direction, Vector { x: 1.0, y: 0.0 });
    let weapon = weapon_state_mut(&mut player.weapons, &weapon_kind)?;

    if !weapon.available || weapon.cooldown_ticks_remaining > 0 || weapon.ammo == Some(0) {
        return None;
    }

    if let Some(ammo) = weapon.ammo.as_mut() {
        *ammo = ammo.saturating_sub(1);
    }
    weapon.cooldown_ticks_remaining = weapon_cooldown_ticks(&weapon_kind);

    Some(WeaponFireResult {
        weapon_kind: weapon_kind.clone(),
        projectiles: create_weapon_projectiles(
            &owner_player_id,
            &weapon_kind,
            position,
            direction,
            tick,
            projectile_seq,
        ),
    })
}

fn weapon_cooldown_ticks(weapon_kind: &str) -> u32 {
    match weapon_kind {
        "shotgun" => SHOTGUN_COOLDOWN_TICKS,
        "grenade" => GRENADE_COOLDOWN_TICKS,
        _ => PISTOL_COOLDOWN_TICKS,
    }
}

fn create_weapon_projectiles(
    owner_player_id: &str,
    weapon_kind: &str,
    position: Vector,
    direction: Vector,
    tick: u32,
    projectile_seq: &mut u32,
) -> Vec<ProjectileState> {
    let spawn_position = weapon_projectile_spawn_position(weapon_kind, position, direction);

    match weapon_kind {
        "shotgun" => SHOTGUN_SPREAD_ANGLES
            .iter()
            .map(|angle| {
                create_projectile(
                    owner_player_id,
                    "shotgun-pellet",
                    spawn_position,
                    rotate_vector(direction, *angle),
                    SHOTGUN_PROJECTILE_SPEED,
                    SHOTGUN_DAMAGE,
                    SHOTGUN_KNOCKBACK_IMPULSE,
                    None,
                    SHOTGUN_PROJECTILE_LIFETIME_TICKS,
                    tick,
                    projectile_seq,
                )
            })
            .collect(),
        "grenade" => vec![create_projectile(
            owner_player_id,
            "grenade",
            spawn_position,
            direction,
            GRENADE_PROJECTILE_SPEED,
            GRENADE_DAMAGE,
            GRENADE_KNOCKBACK_IMPULSE,
            Some(GRENADE_BLAST_RADIUS),
            GRENADE_PROJECTILE_LIFETIME_TICKS,
            tick,
            projectile_seq,
        )],
        _ => vec![create_projectile(
            owner_player_id,
            "pistol-round",
            spawn_position,
            direction,
            PISTOL_PROJECTILE_SPEED,
            PISTOL_DAMAGE,
            PISTOL_KNOCKBACK_IMPULSE,
            None,
            PISTOL_PROJECTILE_LIFETIME_TICKS,
            tick,
            projectile_seq,
        )],
    }
}

fn weapon_projectile_spawn_position(
    weapon_kind: &str,
    position: Vector,
    direction: Vector,
) -> Vector {
    let forward_offset = match weapon_kind {
        "shotgun" => SHOTGUN_PROJECTILE_SPAWN_FORWARD_OFFSET,
        "grenade" => GRENADE_PROJECTILE_SPAWN_FORWARD_OFFSET,
        _ => PISTOL_PROJECTILE_SPAWN_FORWARD_OFFSET,
    };
    let side_offset = if weapon_kind == "grenade" {
        0.0
    } else {
        PLAYER_WEAPON_SIDE_OFFSET
    };

    Vector {
        x: position.x + direction.x * forward_offset - direction.y * side_offset,
        y: position.y + direction.y * forward_offset + direction.x * side_offset,
    }
}

#[allow(clippy::too_many_arguments)]
fn create_projectile(
    owner_player_id: &str,
    kind: &'static str,
    position: Vector,
    direction: Vector,
    speed: f32,
    damage: u32,
    knockback_impulse: f32,
    blast_radius: Option<f32>,
    lifetime_ticks: u32,
    tick: u32,
    projectile_seq: &mut u32,
) -> ProjectileState {
    *projectile_seq += 1;

    ProjectileState {
        id: format!("{owner_player_id}-{kind}-{tick}-{}", *projectile_seq),
        kind: kind.to_string(),
        owner_player_id: owner_player_id.to_string(),
        position,
        velocity: Vector {
            x: direction.x * speed,
            y: direction.y * speed,
        },
        damage,
        knockback_impulse,
        blast_radius,
        age_ticks: 0,
        lifetime_ticks,
    }
}
