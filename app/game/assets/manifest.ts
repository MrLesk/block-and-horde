export const GAME_ASSET_MANIFEST_PATH = '/assets/game/v1/manifest.json'

export const GAME_ASSET_BUNDLES = {
  firstPlayable: 'first-playable',
} as const

export const GAME_ASSET_ALIASES = {
  playerHost: 'player.host',
  playerGuest: 'player.guest',
  playerP01: 'player.p01',
  playerP02: 'player.p02',
  playerP03: 'player.p03',
  playerP04: 'player.p04',
  playerP05: 'player.p05',
  playerP06: 'player.p06',
  playerP07: 'player.p07',
  playerP08: 'player.p08',
  playerP09: 'player.p09',
  playerP10: 'player.p10',
  playerP11: 'player.p11',
  playerP12: 'player.p12',
  playerP13: 'player.p13',
  playerP14: 'player.p14',
  playerP15: 'player.p15',
  playerP16: 'player.p16',
  enemyZombie: 'enemy.zombie',
  enemyBrute: 'enemy.brute',
  enemyRunner: 'enemy.runner',
  weaponPistol: 'weapon.pistol',
  weaponShotgun: 'weapon.shotgun',
  weaponGrenade: 'weapon.grenade',
  projectilePistolRound: 'projectile.pistol-round',
  projectileShotgunPellet: 'projectile.shotgun-pellet',
  projectileGrenade: 'projectile.grenade',
  pickupHealth: 'pickup.health',
  pickupAmmo: 'pickup.ammo',
  pickupShotgun: 'pickup.shotgun',
  pickupGrenades: 'pickup.grenades',
  arenaFloorTile: 'arena.floor-tile',
  arenaFloorTileCracked: 'arena.floor-tile.cracked',
  arenaFloorTileScorched: 'arena.floor-tile.scorched',
  arenaFloorTileWorn: 'arena.floor-tile.worn',
  arenaWallBlock: 'arena.wall-block',
  arenaSpawnMarker: 'arena.spawn-marker',
  arenaEntranceMarker: 'arena.entrance-marker',
  arenaWallCorner: 'arena.wall-corner',
  arenaBuildableWall: 'arena.buildable-wall',
  arenaFloorCrack: 'arena.floor-crack',
  arenaScorchMark: 'arena.scorch-mark',
  breakableCrate: 'breakable.crate',
  breakableBarrel: 'breakable.barrel',
  breakablePlacedBarrel: 'breakable.placed-barrel',
  effectExplosionCore: 'effect.explosion-core',
  effectGroundShadow: 'effect.ground-shadow',
  effectHitSpark: 'effect.hit-spark',
  effectMuzzleFlash: 'effect.muzzle-flash',
  effectBlastRing: 'effect.blast-ring',
  effectRevivePulse: 'effect.revive-pulse',
  uiDownedMarker: 'ui.downed-marker',
  uiInteractMarker: 'ui.interact-marker',
  uiWaveMarker: 'ui.wave-marker',
  uiLocalPlayerMarker: 'ui.local-player-marker',
  uiRemotePlayerMarker: 'ui.remote-player-marker',
  uiPlayerNameplate: 'ui.player-nameplate',
  uiHealthBar: 'ui.health-bar',
  uiAmmoPips: 'ui.ammo-pips',
  uiObjectiveArrow: 'ui.objective-arrow',
  uiDangerMarker: 'ui.danger-marker',
  uiStatusChevron: 'ui.status-chevron',
} as const

export const GAME_ACTOR_DIRECTIONS = [
  'east',
  'southeast',
  'south',
  'southwest',
  'west',
  'northwest',
  'north',
  'northeast',
] as const

export const GAME_ACTOR_BASE_ASSET_ALIASES = [
  GAME_ASSET_ALIASES.playerHost,
  GAME_ASSET_ALIASES.playerGuest,
  GAME_ASSET_ALIASES.playerP01,
  GAME_ASSET_ALIASES.playerP02,
  GAME_ASSET_ALIASES.playerP03,
  GAME_ASSET_ALIASES.playerP04,
  GAME_ASSET_ALIASES.playerP05,
  GAME_ASSET_ALIASES.playerP06,
  GAME_ASSET_ALIASES.playerP07,
  GAME_ASSET_ALIASES.playerP08,
  GAME_ASSET_ALIASES.playerP09,
  GAME_ASSET_ALIASES.playerP10,
  GAME_ASSET_ALIASES.playerP11,
  GAME_ASSET_ALIASES.playerP12,
  GAME_ASSET_ALIASES.playerP13,
  GAME_ASSET_ALIASES.playerP14,
  GAME_ASSET_ALIASES.playerP15,
  GAME_ASSET_ALIASES.playerP16,
  GAME_ASSET_ALIASES.enemyZombie,
  GAME_ASSET_ALIASES.enemyBrute,
  GAME_ASSET_ALIASES.enemyRunner,
] as const

export type GameAssetBundle = typeof GAME_ASSET_BUNDLES[keyof typeof GAME_ASSET_BUNDLES]
export type GameActorDirection = typeof GAME_ACTOR_DIRECTIONS[number]
export type GameBaseAssetAlias = typeof GAME_ASSET_ALIASES[keyof typeof GAME_ASSET_ALIASES]
export type GameActorBaseAssetAlias = typeof GAME_ACTOR_BASE_ASSET_ALIASES[number]
export type GameDirectionalActorAssetAlias = `${GameActorBaseAssetAlias}.${GameActorDirection}`
export type GameAssetAlias = GameBaseAssetAlias | GameDirectionalActorAssetAlias

export function gameDirectionalActorAssetAlias(
  alias: GameActorBaseAssetAlias,
  direction: GameActorDirection,
): GameDirectionalActorAssetAlias {
  return `${alias}.${direction}`
}
