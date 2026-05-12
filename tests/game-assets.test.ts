import { access, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inflateSync } from 'node:zlib'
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
const floorTilePath = '/assets/game/v1/arena/floor-tile.png'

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

function manifestAliases(manifest: GameAssetManifest) {
  return manifest.bundles.flatMap(bundle => bundle.assets.flatMap(entryAliases))
}

function assertManifestCoversExpectedAliases(manifest: GameAssetManifest) {
  const aliases = manifestAliases(manifest)
  const missing = Object.values(GAME_ASSET_ALIASES).filter(alias => !aliases.includes(alias))

  if (missing.length > 0) {
    throw new Error(`Missing runtime asset aliases: ${missing.join(', ')}`)
  }
}

async function readPng(path: string) {
  const file = await readFile(path)

  expect(file.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))

  const width = file.readUInt32BE(16)
  const height = file.readUInt32BE(20)
  const bitDepth = file.readUInt8(24)
  const colorType = file.readUInt8(25)
  const idatChunks: Buffer[] = []
  let offset = 8

  while (offset < file.length) {
    const length = file.readUInt32BE(offset)
    const type = file.subarray(offset + 4, offset + 8).toString('ascii')
    const data = file.subarray(offset + 8, offset + 8 + length)

    if (type === 'IDAT') {
      idatChunks.push(data)
    }

    if (type === 'IEND') {
      break
    }

    offset += 12 + length
  }

  expect(bitDepth).toBe(8)
  expect(colorType).toBe(6)

  return {
    width,
    height,
    pixels: decodeRgbaPng(width, height, Buffer.concat(idatChunks)),
  }
}

function decodeRgbaPng(width: number, height: number, compressed: Buffer) {
  const inflated = inflateSync(compressed)
  const bytesPerPixel = 4
  const stride = width * bytesPerPixel
  const pixels = Buffer.alloc(width * height * bytesPerPixel)
  let sourceOffset = 0

  for (let y = 0; y < height; y += 1) {
    const filter = inflated[sourceOffset]
    sourceOffset += 1
    const row = inflated.subarray(sourceOffset, sourceOffset + stride)
    const previousRowOffset = (y - 1) * stride
    const rowOffset = y * stride

    for (let x = 0; x < stride; x += 1) {
      const left = x >= bytesPerPixel ? pixels[rowOffset + x - bytesPerPixel] : 0
      const up = y > 0 ? pixels[previousRowOffset + x] : 0
      const upLeft = y > 0 && x >= bytesPerPixel ? pixels[previousRowOffset + x - bytesPerPixel] : 0
      let value = row[x]

      if (filter === 1) {
        value = (value + left) & 0xff
      }
      else if (filter === 2) {
        value = (value + up) & 0xff
      }
      else if (filter === 3) {
        value = (value + Math.floor((left + up) / 2)) & 0xff
      }
      else if (filter === 4) {
        value = (value + paeth(left, up, upLeft)) & 0xff
      }
      else if (filter !== 0) {
        throw new Error(`Unsupported PNG filter: ${filter}`)
      }

      pixels[rowOffset + x] = value
    }

    sourceOffset += stride
  }

  return pixels
}

function paeth(left: number, up: number, upLeft: number) {
  const estimate = left + up - upLeft
  const leftDistance = Math.abs(estimate - left)
  const upDistance = Math.abs(estimate - up)
  const upLeftDistance = Math.abs(estimate - upLeft)

  if (leftDistance <= upDistance && leftDistance <= upLeftDistance) {
    return left
  }

  return upDistance <= upLeftDistance ? up : upLeft
}

function cornerAlphas(width: number, height: number, pixels: Buffer) {
  return [
    3,
    ((width - 1) * 4) + 3,
    ((height - 1) * width * 4) + 3,
    (((height - 1) * width + width - 1) * 4) + 3,
  ].map(index => pixels[index])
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

    assertManifestCoversExpectedAliases(manifest)
    expect(aliases).toHaveLength(new Set(aliases).size)
    expect([...aliases].sort()).toEqual([...expectedAliases].sort())
    expect(bundle.assets.every(entry => entry.parser === expectedParser(entry))).toBe(true)
    expect(paths.some(path => path.endsWith('.glb') || path.endsWith('.gltf'))).toBe(false)
    expect(paths.every(path => path.endsWith('.png'))).toBe(true)
  })

  it('fails loudly when a renderer-facing alias is missing', async () => {
    const manifest = JSON.parse(
      await readFile(publicPathToFile(GAME_ASSET_MANIFEST_PATH), 'utf8'),
    ) as GameAssetManifest
    const incompleteManifest = structuredClone(manifest)

    incompleteManifest.bundles[0]!.assets[0]!.alias = GAME_ASSET_ALIASES.playerHost

    expect(() => assertManifestCoversExpectedAliases(incompleteManifest))
      .toThrow(`Missing runtime asset aliases: ${GAME_ASSET_ALIASES.playerP01}`)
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

    await Promise.all(pngEntries.map(async (entry) => {
      const png = await readPng(publicPathToFile(entry.src))
      expect({ width: png.width, height: png.height }).toEqual({ width: 64, height: 64 })

      if (entry.src !== floorTilePath) {
        expect(cornerAlphas(png.width, png.height, png.pixels)).toEqual([0, 0, 0, 0])
      }
    }))
  })

  it('covers local player, runner, weapon, and overhead marker aliases for PixiJS', async () => {
    const manifest = JSON.parse(
      await readFile(publicPathToFile(GAME_ASSET_MANIFEST_PATH), 'utf8'),
    ) as GameAssetManifest
    const aliases = manifestAliases(manifest)

    expect(aliases).toEqual(expect.arrayContaining([
      GAME_ASSET_ALIASES.playerP01,
      GAME_ASSET_ALIASES.playerP16,
      GAME_ASSET_ALIASES.enemyRunner,
      GAME_ASSET_ALIASES.weaponPistol,
      GAME_ASSET_ALIASES.weaponShotgun,
      GAME_ASSET_ALIASES.weaponGrenade,
      GAME_ASSET_ALIASES.uiLocalPlayerMarker,
      GAME_ASSET_ALIASES.uiRemotePlayerMarker,
      GAME_ASSET_ALIASES.uiPlayerNameplate,
      GAME_ASSET_ALIASES.uiHealthBar,
      GAME_ASSET_ALIASES.uiAmmoPips,
    ]))
  })

  it('keeps source art and attribution with the runtime exports', async () => {
    await access(join(repoRoot, 'assets/source/game/ATTRIBUTION.md'))
    await access(join(repoRoot, 'assets/source/game/v1/export-task-85-2-assets.mjs'))
    await access(join(repoRoot, 'assets/source/game/v1/generated/task-85.2/source-sprite-board.png'))
    await access(join(repoRoot, 'assets/source/game/v1/generated/task-85.2/overhead-player-info-review.png'))
    await access(join(repoRoot, 'assets/source/game/v1/generated/task-85.2/task-85.2-runtime-contact-sheet.png'))
    await access(join(repoRoot, 'assets/source/game/v1/generated/task-85.2/task-85.2-combat-scale-preview.png'))
    await access(join(repoRoot, 'assets/source/game/v1/generated/task-85.2/prompts.md'))
    await access(join(repoRoot, 'assets/source/game/v1/generated/task-85.2/review.md'))
  })
})
