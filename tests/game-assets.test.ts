import { access, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import {
  GAME_ACTOR_BASE_ASSET_ALIASES,
  GAME_ACTOR_DIRECTIONS,
  GAME_ASSET_ALIASES,
  GAME_ASSET_BUNDLES,
  GAME_ASSET_MANIFEST_PATH,
  gameDirectionalActorAssetAlias,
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

interface OpaqueComponent {
  area: number
  left: number
  top: number
  right: number
  bottom: number
  width: number
  height: number
}

interface RgbaPng {
  width: number
  height: number
  pixels: Buffer
}

const repoRoot = fileURLToPath(new URL('../', import.meta.url))
const floorTilePaths = new Set([
  '/assets/game/v1/arena/floor-tile.png',
  '/assets/game/v1/arena/floor-tile-cracked.png',
  '/assets/game/v1/arena/floor-tile-scorched.png',
  '/assets/game/v1/arena/floor-tile-worn.png',
])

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

function directionalActorEntries(manifest: GameAssetManifest) {
  const directionalAliases = new Set(GAME_ACTOR_BASE_ASSET_ALIASES.flatMap(alias =>
    GAME_ACTOR_DIRECTIONS.map(direction => gameDirectionalActorAssetAlias(alias, direction)),
  ))

  return manifest.bundles
    .flatMap(bundle => bundle.assets)
    .filter(entry => entryAliases(entry).some(alias => directionalAliases.has(alias)))
}

function expectedManifestAliases() {
  return [
    ...Object.values(GAME_ASSET_ALIASES),
    ...GAME_ACTOR_BASE_ASSET_ALIASES.flatMap(alias =>
      GAME_ACTOR_DIRECTIONS.map(direction => gameDirectionalActorAssetAlias(alias, direction)),
    ),
  ]
}

function assertManifestCoversExpectedAliases(manifest: GameAssetManifest) {
  const aliases = manifestAliases(manifest)
  const missing = expectedManifestAliases().filter(alias => !aliases.includes(alias))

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

function cornerColors(width: number, height: number, pixels: Buffer) {
  return [
    0,
    (width - 1) * 4,
    (height - 1) * width * 4,
    ((height - 1) * width + width - 1) * 4,
  ].map(index => Array.from(pixels.subarray(index, index + 4)))
}

function chromaKeyEdgeCoverage(width: number, height: number, pixels: Buffer) {
  let keyPixels = 0
  let edgePixels = 0

  for (let x = 0; x < width; x += 1) {
    edgePixels += 2
    keyPixels += Number(isExactChromaKeyPixel(pixels, x, 0, width))
    keyPixels += Number(isExactChromaKeyPixel(pixels, x, height - 1, width))
  }
  for (let y = 1; y < height - 1; y += 1) {
    edgePixels += 2
    keyPixels += Number(isExactChromaKeyPixel(pixels, 0, y, width))
    keyPixels += Number(isExactChromaKeyPixel(pixels, width - 1, y, width))
  }

  return keyPixels / edgePixels
}

function isExactChromaKeyPixel(pixels: Buffer, x: number, y: number, width: number) {
  const index = (y * width + x) * 4

  return pixels[index] === 255
    && pixels[index + 1] === 0
    && pixels[index + 2] === 255
    && pixels[index + 3] === 255
}

function opaqueComponents(width: number, height: number, pixels: Buffer) {
  const minimumAlpha = 32
  const seen = new Uint8Array(width * height)
  const components: OpaqueComponent[] = []
  const stack: number[] = []

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const pixel = y * width + x

      if (seen[pixel]) {
        continue
      }

      if (pixels[pixel * 4 + 3] < minimumAlpha) {
        seen[pixel] = 1
        continue
      }

      let area = 0
      let left = x
      let top = y
      let right = x
      let bottom = y

      seen[pixel] = 1
      stack.push(pixel)

      while (stack.length > 0) {
        const current = stack.pop()

        if (current === undefined) {
          continue
        }

        const currentX = current % width
        const currentY = Math.floor(current / width)

        area += 1
        left = Math.min(left, currentX)
        top = Math.min(top, currentY)
        right = Math.max(right, currentX)
        bottom = Math.max(bottom, currentY)

        for (let offsetY = -1; offsetY <= 1; offsetY += 1) {
          for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
            if (offsetX === 0 && offsetY === 0) {
              continue
            }

            const nextX = currentX + offsetX
            const nextY = currentY + offsetY

            if (nextX < 0 || nextY < 0 || nextX >= width || nextY >= height) {
              continue
            }

            const nextPixel = nextY * width + nextX

            if (seen[nextPixel]) {
              continue
            }

            if (pixels[nextPixel * 4 + 3] >= minimumAlpha) {
              seen[nextPixel] = 1
              stack.push(nextPixel)
            }
          }
        }
      }

      components.push({
        area,
        left,
        top,
        right,
        bottom,
        width: right - left + 1,
        height: bottom - top + 1,
      })
    }
  }

  return components.sort((left, right) => right.area - left.area)
}

function componentDistance(left: OpaqueComponent, right: OpaqueComponent) {
  const xDistance = Math.max(0, left.left - right.right, right.left - left.right)
  const yDistance = Math.max(0, left.top - right.bottom, right.top - left.bottom)

  return Math.hypot(xDistance, yDistance)
}

function opaqueCentroidX(png: RgbaPng) {
  let weightedX = 0
  let area = 0

  for (let y = 0; y < png.height; y += 1) {
    for (let x = 0; x < png.width; x += 1) {
      const alpha = png.pixels[(y * png.width + x) * 4 + 3]

      if (alpha >= 32) {
        weightedX += x
        area += 1
      }
    }
  }

  if (area === 0) {
    throw new Error('PNG has no opaque content')
  }

  return weightedX / area
}

function frontFacingRedPixelCount(png: RgbaPng) {
  let count = 0

  for (let index = 0; index < png.pixels.length; index += 4) {
    const red = png.pixels[index]
    const green = png.pixels[index + 1]
    const blue = png.pixels[index + 2]
    const alpha = png.pixels[index + 3]

    if (alpha >= 32 && red > 120 && green < 90 && blue < 90) {
      count += 1
    }
  }

  return count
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
    const expectedAliases = expectedManifestAliases()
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
      .toThrow(GAME_ASSET_ALIASES.playerP01)
    expect(() => assertManifestCoversExpectedAliases(incompleteManifest))
      .toThrow(gameDirectionalActorAssetAlias(GAME_ASSET_ALIASES.playerP01, 'east'))
  })

  it('points every runtime asset at an existing public file', async () => {
    const manifest = JSON.parse(
      await readFile(publicPathToFile(GAME_ASSET_MANIFEST_PATH), 'utf8'),
    ) as GameAssetManifest

    const paths = manifest.bundles.flatMap(bundle => bundle.assets.map(asset => asset.src))

    await Promise.all(paths.map(path => access(publicPathToFile(path))))
  })

  it('does not keep obsolete debris runtime assets', async () => {
    const manifest = JSON.parse(
      await readFile(publicPathToFile(GAME_ASSET_MANIFEST_PATH), 'utf8'),
    ) as GameAssetManifest
    const paths = manifest.bundles.flatMap(bundle => bundle.assets.map(asset => asset.src))
    const obsoletePaths = [
      '/assets/game/v1/breakables/debris.png',
      '/assets/game/v1/breakables/debris.svg',
    ]

    expect(paths.some(path => path.includes('/debris.'))).toBe(false)
    await Promise.all(obsoletePaths.map(async path => expect(access(publicPathToFile(path))).rejects.toThrow()))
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

      if (!floorTilePaths.has(entry.src)) {
        expect(cornerAlphas(png.width, png.height, png.pixels)).toEqual([0, 0, 0, 0])
      }
    }))
  })

  it('exposes multiple terrain tile variants for the arena floor grid', async () => {
    const manifest = JSON.parse(
      await readFile(publicPathToFile(GAME_ASSET_MANIFEST_PATH), 'utf8'),
    ) as GameAssetManifest
    const aliases = manifestAliases(manifest)

    expect(aliases).toEqual(expect.arrayContaining([
      GAME_ASSET_ALIASES.arenaFloorTile,
      GAME_ASSET_ALIASES.arenaFloorTileCracked,
      GAME_ASSET_ALIASES.arenaFloorTileScorched,
      GAME_ASSET_ALIASES.arenaFloorTileWorn,
    ]))

    for (const path of floorTilePaths) {
      const png = await readPng(publicPathToFile(path))
      const centerAlpha = png.pixels[((Math.floor(png.height / 2) * png.width + Math.floor(png.width / 2)) * 4) + 3]

      expect({ width: png.width, height: png.height }).toEqual({ width: 64, height: 64 })
      expect(centerAlpha).toBeGreaterThan(200)
    }
  })

  it('keeps directional actor PNGs tightly cropped without detached alpha debris', async () => {
    const manifest = JSON.parse(
      await readFile(publicPathToFile(GAME_ASSET_MANIFEST_PATH), 'utf8'),
    ) as GameAssetManifest
    const actorSources = [...new Set(directionalActorEntries(manifest).map(entry => entry.src))]
    const expectedRuntimeSourceCount = (GAME_ACTOR_BASE_ASSET_ALIASES.length - 2) * GAME_ACTOR_DIRECTIONS.length

    expect(actorSources).toHaveLength(expectedRuntimeSourceCount)

    await Promise.all(actorSources.map(async (source) => {
      const png = await readPng(publicPathToFile(source))
      const components = opaqueComponents(png.width, png.height, png.pixels)
      const actor = components[0]

      expect(actor, `${source} should contain actor pixels`).toBeDefined()
      if (!actor) {
        throw new Error(`${source} should contain actor pixels`)
      }
      expect(
        components.slice(1).filter(component => componentDistance(component, actor) > 4),
        `${source} should not keep detached chroma-key debris`,
      ).toEqual([])
      expect(Math.min(actor.width, actor.height), `${source} actor short side`).toBeGreaterThanOrEqual(30)
      expect(Math.max(actor.width, actor.height), `${source} actor long side`).toBeGreaterThanOrEqual(52)
      expect(actor.area, `${source} opaque actor area`).toBeGreaterThanOrEqual(1000)
      expect(actor.width, `${source} actor width`).toBeLessThanOrEqual(62)
      expect(actor.height, `${source} actor height`).toBeLessThanOrEqual(62)
    }))
  })

  it('keeps replacement source boards on exact removable chroma-key edges', async () => {
    const sourcePaths = [
      'assets/source/game/v1/generated/task-88/source-player-p01-p04.png',
      'assets/source/game/v1/generated/task-88/source-player-p09-p12.png',
      'assets/source/game/v1/generated/task-88/source-enemies.png',
    ]

    await Promise.all(sourcePaths.map(async (sourcePath) => {
      const png = await readPng(join(repoRoot, sourcePath))

      expect(cornerColors(png.width, png.height, png.pixels), sourcePath).toEqual([
        [255, 0, 255, 255],
        [255, 0, 255, 255],
        [255, 0, 255, 255],
        [255, 0, 255, 255],
      ])
      expect(chromaKeyEdgeCoverage(png.width, png.height, png.pixels), sourcePath)
        .toBeGreaterThan(0.98)
    }))
  })

  it('keeps replacement runtime direction frames visually opposed by broad pixel cues', async () => {
    const opposedPairs = [
      {
        label: 'P1',
        east: '/assets/game/v1/characters/player-p01-east.png',
        west: '/assets/game/v1/characters/player-p01-west.png',
      },
      {
        label: 'P9',
        east: '/assets/game/v1/characters/player-p09-east.png',
        west: '/assets/game/v1/characters/player-p09-west.png',
      },
      {
        label: 'zombie',
        east: '/assets/game/v1/characters/enemy-zombie-east.png',
        west: '/assets/game/v1/characters/enemy-zombie-west.png',
      },
    ]

    for (const pair of opposedPairs) {
      const east = await readPng(publicPathToFile(pair.east))
      const west = await readPng(publicPathToFile(pair.west))

      expect(Math.abs(opaqueCentroidX(east) - opaqueCentroidX(west)), pair.label)
        .toBeGreaterThan(5)
    }

    const zombieNorth = await readPng(publicPathToFile('/assets/game/v1/characters/enemy-zombie-north.png'))
    const zombieSouth = await readPng(publicPathToFile('/assets/game/v1/characters/enemy-zombie-south.png'))

    expect(frontFacingRedPixelCount(zombieSouth))
      .toBeGreaterThan(frontFacingRedPixelCount(zombieNorth) + 5)
  })

  it('covers local player, runner, weapon, and overhead marker aliases for Bevy presentation', async () => {
    const manifest = JSON.parse(
      await readFile(publicPathToFile(GAME_ASSET_MANIFEST_PATH), 'utf8'),
    ) as GameAssetManifest
    const aliases = manifestAliases(manifest)

    expect(aliases).toEqual(expect.arrayContaining([
      GAME_ASSET_ALIASES.playerP01,
      GAME_ASSET_ALIASES.playerP16,
      GAME_ASSET_ALIASES.enemyRunner,
      gameDirectionalActorAssetAlias(GAME_ASSET_ALIASES.playerP01, 'southeast'),
      gameDirectionalActorAssetAlias(GAME_ASSET_ALIASES.playerP16, 'northwest'),
      gameDirectionalActorAssetAlias(GAME_ASSET_ALIASES.playerHost, 'north'),
      gameDirectionalActorAssetAlias(GAME_ASSET_ALIASES.playerGuest, 'west'),
      gameDirectionalActorAssetAlias(GAME_ASSET_ALIASES.enemyZombie, 'west'),
      gameDirectionalActorAssetAlias(GAME_ASSET_ALIASES.enemyBrute, 'northwest'),
      gameDirectionalActorAssetAlias(GAME_ASSET_ALIASES.enemyRunner, 'southeast'),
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
    await access(join(repoRoot, 'assets/source/game/v1/export-task-88-directional-actors.mjs'))
    await access(join(repoRoot, 'assets/source/game/v1/generated/task-88/source-player-p01-p04.png'))
    await access(join(repoRoot, 'assets/source/game/v1/generated/task-88/source-player-p05-p08.png'))
    await access(join(repoRoot, 'assets/source/game/v1/generated/task-88/source-player-p09-p12.png'))
    await access(join(repoRoot, 'assets/source/game/v1/generated/task-88/source-player-p13-p16.png'))
    await access(join(repoRoot, 'assets/source/game/v1/generated/task-88/source-enemies.png'))
    await access(join(repoRoot, 'assets/source/game/v1/generated/task-88/task-88-directional-actor-contact-sheet.png'))
    await access(join(repoRoot, 'assets/source/game/v1/generated/task-88/task-88-combat-scale-directional-preview.png'))
    await access(join(repoRoot, 'assets/source/game/v1/generated/task-88/prompts.md'))
    await access(join(repoRoot, 'assets/source/game/v1/generated/task-88/review.md'))
  })
})
