import type { SimulationPlayerId, SimulationPlayerState, SimulationSnapshot, SimulationWeaponKind } from '../simulation'

export interface TouchWeaponState {
  weaponName: string
  ammoLabel: string
}

export function buildTouchWeaponState(
  snapshot: SimulationSnapshot | null,
  playerId: SimulationPlayerId | null | undefined,
): TouchWeaponState | null {
  const player = snapshot?.players.find(candidate => candidate.id === playerId)

  return player ? touchWeaponState(player) : null
}

function touchWeaponState(player: SimulationPlayerState): TouchWeaponState {
  return {
    weaponName: weaponName(player.currentWeapon),
    ammoLabel: ammoLabel(player),
  }
}

function weaponName(weaponKind: SimulationWeaponKind): string {
  switch (weaponKind) {
    case 'pistol':
      return 'Pistol'
    case 'shotgun':
      return 'Shotgun'
    case 'grenade':
      return 'Grenades'
  }
}

function ammoLabel(player: SimulationPlayerState): string {
  const weapon = player.weapons[player.currentWeapon]

  if (weapon.ammo === null) {
    return 'Unlimited'
  }

  if (player.currentWeapon === 'shotgun') {
    return `${weapon.ammo} shells`
  }

  if (player.currentWeapon === 'grenade') {
    return `${weapon.ammo} throws`
  }

  return `${weapon.ammo} ammo`
}
