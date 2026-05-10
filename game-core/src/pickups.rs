use crate::constants::PICKUP_COLLECT_RADIUS;
use crate::geometry::Vector;
use crate::simulation::GameSimulation;
use crate::state::{PickupState, PlayerState, PlayerWeaponState};

impl GameSimulation {
    pub(crate) fn collect_pickups(&mut self) {
        let mut remaining_pickups = Vec::new();
        let mut collected = Vec::new();

        for pickup in std::mem::take(&mut self.state.entities.pickups) {
            let Some(player_index) = collecting_player_index(&pickup, &self.state.entities.players)
            else {
                remaining_pickups.push(pickup);
                continue;
            };

            let player = &mut self.state.entities.players[player_index];
            apply_pickup(player, &pickup);
            collected.push((pickup.id, player.id.clone()));
        }

        self.state.entities.pickups = remaining_pickups;

        for (pickup_id, player_id) in collected {
            self.emit_gameplay_event("pickup-collected", Some(pickup_id), Some(player_id));
        }
    }
}

fn collecting_player_index(pickup: &PickupState, players: &[PlayerState]) -> Option<usize> {
    if !pickup.available {
        return None;
    }

    players.iter().position(|player| {
        player.status == "alive" && touches_pickup(player.position, pickup.position)
    })
}

fn apply_pickup(player: &mut PlayerState, pickup: &PickupState) {
    match pickup.kind.as_str() {
        "health" => {
            player.health = (player.health + pickup.amount as i32).min(player.max_health);
        }
        "ammo" => {
            refill_limited_weapons(player, pickup.amount);
        }
        "shotgun" => {
            add_weapon_ammo(&mut player.weapons.shotgun, pickup.amount);
        }
        "grenades" => {
            add_weapon_ammo(&mut player.weapons.grenade, pickup.amount);
        }
        _ => {}
    }
}

fn refill_limited_weapons(player: &mut PlayerState, amount: u32) {
    if player.weapons.shotgun.available {
        add_weapon_ammo(&mut player.weapons.shotgun, amount);
    }

    if player.weapons.grenade.available {
        add_weapon_ammo(&mut player.weapons.grenade, (amount / 6).max(1));
    }
}

fn add_weapon_ammo(weapon: &mut PlayerWeaponState, amount: u32) {
    weapon.available = true;
    weapon.ammo = Some(weapon.ammo.unwrap_or(0).saturating_add(amount));
}

fn touches_pickup(player_position: Vector, pickup_position: Vector) -> bool {
    let x = pickup_position.x - player_position.x;
    let y = pickup_position.y - player_position.y;

    x * x + y * y <= PICKUP_COLLECT_RADIUS * PICKUP_COLLECT_RADIUS
}
