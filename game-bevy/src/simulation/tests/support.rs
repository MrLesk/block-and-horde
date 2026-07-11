use crate::simulation::*;

pub(super) fn registration(index: usize) -> PlayerRegistration {
    PlayerRegistration {
        player_id: PlayerId(format!("player-{index}")),
        input_source_id: InputSourceId(format!("source-{index}")),
    }
}

pub(super) fn player_input(
    player_id: &str,
    sequence: u64,
    movement: Vector2,
    aim: Vector2,
    fire: bool,
) -> PlayerInput {
    PlayerInput {
        player_id: PlayerId::from(player_id),
        sequence,
        movement,
        aim,
        fire,
        weapon_switch: WeaponSwitchIntent::None,
    }
}

pub(super) fn player_input_with_switch(
    player_id: &str,
    sequence: u64,
    movement: Vector2,
    aim: Vector2,
    fire: bool,
    weapon_switch: WeaponSwitchIntent,
) -> PlayerInput {
    PlayerInput {
        weapon_switch,
        ..player_input(player_id, sequence, movement, aim, fire)
    }
}

pub(super) fn started_authority(seed: u64) -> MatchAuthority {
    let mut authority = MatchAuthority::new(seed);
    authority.register_player(registration(1)).unwrap();
    authority.start().unwrap();
    authority
}
