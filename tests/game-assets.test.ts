import { access, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  GAME_ASSET_ALIASES,
  GAME_ASSET_BUNDLES,
  GAME_ASSET_MANIFEST_PATH,
} from '../app/game/assets/manifest'

interface GameAssetManifest {
  bundles: GameAssetBundle[]
}

interface GameAssetBundle {
  name: string
  assets: GameAssetEntry[]
}

interface GameAssetEntry {
  alias: string | string[]
  src: string
  parser?: string
}

const repoRoot = fileURLToPath(new URL('../', import.meta.url))

function publicPathToFile(publicPath: string) {
  expect(publicPath.startsWith('/assets/game/v1/')).toBe(true)
  return join(repoRoot, 'public', publicPath.slice(1))
}

function entryAliases(entry: GameAssetEntry) {
  return Array.isArray(entry.alias) ? entry.alias : [entry.alias]
}

function expectedParser(entry: GameAssetEntry) {
  if (entry.src.endsWith('.png')) {
    return 'texture'
  }

  if (entry.src.endsWith('.svg')) {
    return 'svg'
  }

  throw new Error(`Unsupported runtime asset format: ${entry.src}`)
}

async function readPngSize(path: string) {
  const file = await readFile(path)

  expect(file.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))

  return {
    width: file.readUInt32BE(16),
    height: file.readUInt32BE(20),
  }
}

describe('game asset manifest', () => {
  it('defines one consumable first-playable runtime asset bundle', async () => {
    const manifest = JSON.parse(
      await readFile(publicPathToFile(GAME_ASSET_MANIFEST_PATH), 'utf8'),
    ) as GameAssetManifest

    const bundle = manifest.bundles.find(
      candidate => candidate.name === GAME_ASSET_BUNDLES.firstPlayable,
    )

    expect(bundle).toBeDefined()
    if (!bundle) {
      throw new Error('first-playable asset bundle is missing')
    }

    const aliases = bundle.assets.flatMap(entryAliases)
    const expectedAliases = Object.values(GAME_ASSET_ALIASES)
    const paths = bundle.assets.map(entry => entry.src)

    expect(aliases).toHaveLength(new Set(aliases).size)
    expect([...aliases].sort()).toEqual([...expectedAliases].sort())
    expect(bundle.assets.every(entry => entry.parser === expectedParser(entry))).toBe(true)
    expect(paths.some(path => path.endsWith('.glb') || path.endsWith('.gltf'))).toBe(false)
  })

  it('points every runtime asset at an existing public file', async () => {
    const manifest = JSON.parse(
      await readFile(publicPathToFile(GAME_ASSET_MANIFEST_PATH), 'utf8'),
    ) as GameAssetManifest

    const paths = manifest.bundles.flatMap(bundle => bundle.assets.map(asset => asset.src))

    await Promise.all(paths.map(path => access(publicPathToFile(path))))
  })

  it('uses transparent 64px generated PNG sprites for gameplay art', async () => {
    const manifest = JSON.parse(
      await readFile(publicPathToFile(GAME_ASSET_MANIFEST_PATH), 'utf8'),
    ) as GameAssetManifest
    const pngEntries = manifest.bundles
      .flatMap(bundle => bundle.assets)
      .filter(entry => entry.src.endsWith('.png'))

    expect(pngEntries.map(entry => entry.src).sort()).toEqual([
      '/assets/game/v1/breakables/barrel.png',
      '/assets/game/v1/breakables/crate.png',
      '/assets/game/v1/breakables/debris.png',
      '/assets/game/v1/characters/enemy-brute.png',
      '/assets/game/v1/characters/enemy-zombie.png',
      '/assets/game/v1/characters/player-guest.png',
      '/assets/game/v1/characters/player-host.png',
      '/assets/game/v1/effects/explosion-core.png',
      '/assets/game/v1/effects/ground-shadow.png',
      '/assets/game/v1/effects/hit-spark.png',
      '/assets/game/v1/pickups/ammo.png',
      '/assets/game/v1/pickups/grenades.png',
      '/assets/game/v1/pickups/health.png',
      '/assets/game/v1/pickups/shotgun.png',
      '/assets/game/v1/projectiles/grenade.png',
      '/assets/game/v1/projectiles/pistol-round.png',
      '/assets/game/v1/projectiles/shotgun-pellet.png',
      '/assets/game/v1/ui/downed-marker.png',
      '/assets/game/v1/ui/interact-marker.png',
      '/assets/game/v1/ui/wave-marker.png',
    ])

    await Promise.all(pngEntries.map(async (entry) => {
      await expect(readPngSize(publicPathToFile(entry.src))).resolves.toEqual({ width: 64, height: 64 })
    }))
  })

  it('keeps source art and attribution with the runtime exports', async () => {
    await access(join(repoRoot, 'assets/source/game/ATTRIBUTION.md'))
    await access(join(repoRoot, 'assets/source/game/v1/generate-oblique-sprites.mjs'))
    await access(join(repoRoot, 'assets/source/game/v1/oblique/characters/player-host.svg'))
    await access(join(repoRoot, 'assets/source/game/v1/oblique/effects/ground-shadow.svg'))
  })
})
