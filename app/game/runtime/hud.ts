import type {
  GameplaySnapshot,
  InventoryItemSnapshot,
  MatchEndReason,
  PlayerSnapshot,
  WeaponDefinition,
  WeaponId,
} from './contracts'
import { simulationTicksPerSecond } from './contracts'

export function formatElapsedTicks(ticks: string): string {
  const totalSeconds = Number(safeBigInt(ticks) / BigInt(simulationTicksPerSecond))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor(totalSeconds % 3600 / 60)
  const seconds = totalSeconds % 60
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(seconds)}`
    : `${minutes}:${pad(seconds)}`
}

export function formatScore(score: string): string {
  return safeBigInt(score).toLocaleString('en-US')
}

export function resultHeading(reason: MatchEndReason): string {
  if (reason === 'allPlayersDown') {
    return 'The horde broke through'
  }
  if (reason === 'noPlayersRemaining') {
    return 'No fighters remained'
  }
  return 'Fight ended'
}

export function selectedItem(
  snapshot: GameplaySnapshot,
  player: PlayerSnapshot,
): { definition: WeaponDefinition, inventory: InventoryItemSnapshot } {
  const definition = snapshot.weaponDefinitions.find(item => item.id === player.selectedWeaponId)
  const inventory = player.inventory.find(item => item.weaponId === player.selectedWeaponId)
  if (!definition || !inventory) {
    throw new Error(`The selected item ${player.selectedWeaponId} is missing from the snapshot.`)
  }
  return {
    definition,
    inventory,
  }
}

export function supplyLabel(
  definition: WeaponDefinition,
  inventory: InventoryItemSnapshot,
): string {
  if (definition.unlimitedAmmo) {
    return 'Unlimited'
  }
  const amount = inventory.ammoOrUses ?? 0
  const capacity = inventory.capacity ?? definition.capacity
  const noun = definition.actionKind === 'placement' || definition.actionKind === 'triggered'
    ? 'uses'
    : 'ammo'
  return capacity === null || capacity === undefined
    ? `${amount} ${noun}`
    : `${amount}/${capacity} ${noun}`
}

export function cooldownLabel(inventory: InventoryItemSnapshot): string {
  const ticks = inventory.cooldownTicksRemaining
  return ticks === 0
    ? 'Ready'
    : `${Math.max(0.1, ticks / simulationTicksPerSecond).toFixed(1)}s`
}

const weaponIcons: Record<WeaponId, string> = {
  sidearm: 'sidearm',
  scattergun: 'scattergun',
  grenade: 'grenade-tool',
  repeater: 'repeater',
  barricade: 'barricade',
  volatileDrum: 'volatile-drum',
  tripCharge: 'trip-charge',
  boltDriver: 'bolt-driver',
  remoteCharge: 'remote-charge',
  breachLauncher: 'breach-launcher',
}

export function weaponIcon(weaponId: WeaponId): string {
  return `/assets/game/v1/weapons/${weaponIcons[weaponId]}.png`
}

export function percentage(value: number, maximum: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(maximum) || maximum <= 0) {
    return 0
  }
  return Math.max(0, Math.min(100, value / maximum * 100))
}

function safeBigInt(value: string): bigint {
  return BigInt(value)
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}
