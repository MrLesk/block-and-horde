export const GAME_ASSET_MANIFEST_PATH = '/assets/game/v1/manifest.json'

export const GAME_ASSET_BUNDLES = {
  firstPlayable: 'first-playable',
} as const

export const GAME_ASSET_ALIASES = {
  playerHost: 'player.host',
  playerGuest: 'player.guest',
  enemyZombie: 'enemy.zombie',
  enemyBrute: 'enemy.brute',
  projectilePistolRound: 'projectile.pistol-round',
  projectileShotgunPellet: 'projectile.shotgun-pellet',
  projectileGrenade: 'projectile.grenade',
  pickupHealth: 'pickup.health',
  pickupAmmo: 'pickup.ammo',
  pickupShotgun: 'pickup.shotgun',
  pickupGrenades: 'pickup.grenades',
  arenaFloorTile: 'arena.floor-tile',
  arenaWallBlock: 'arena.wall-block',
  arenaSpawnMarker: 'arena.spawn-marker',
  arenaEntranceMarker: 'arena.entrance-marker',
  breakableCrate: 'breakable.crate',
  breakableBarrel: 'breakable.barrel',
  breakableDebris: 'breakable.debris',
  effectExplosionCore: 'effect.explosion-core',
  effectGroundShadow: 'effect.ground-shadow',
  effectHitSpark: 'effect.hit-spark',
  uiAimReticle: 'ui.aim-reticle',
  uiDownedMarker: 'ui.downed-marker',
  uiInteractMarker: 'ui.interact-marker',
  uiWaveMarker: 'ui.wave-marker',
} as const

export type GameAssetBundle = typeof GAME_ASSET_BUNDLES[keyof typeof GAME_ASSET_BUNDLES]
export type GameAssetAlias = typeof GAME_ASSET_ALIASES[keyof typeof GAME_ASSET_ALIASES]
