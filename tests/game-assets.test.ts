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

describe('game asset manifest', () => {
  it('defines one consumable first-playable PixiJS bundle', async () => {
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

    expect(aliases).toHaveLength(new Set(aliases).size)
    expect([...aliases].sort()).toEqual([...expectedAliases].sort())
    expect(bundle.assets.every(entry => entry.parser === 'svg')).toBe(true)
  })

  it('points every runtime asset at an existing public file', async () => {
    const manifest = JSON.parse(
      await readFile(publicPathToFile(GAME_ASSET_MANIFEST_PATH), 'utf8'),
    ) as GameAssetManifest

    const paths = manifest.bundles.flatMap(bundle => bundle.assets.map(asset => asset.src))

    await Promise.all(paths.map(path => access(publicPathToFile(path))))
  })

  it('keeps source art and attribution with the runtime exports', async () => {
    await access(join(repoRoot, 'assets/source/game/ATTRIBUTION.md'))
    await access(join(repoRoot, 'assets/source/game/v1/placeholder-sprites.svg'))
  })
})
