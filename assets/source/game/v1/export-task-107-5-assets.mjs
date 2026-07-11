import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import sharp from 'sharp'

const repoRoot = fileURLToPath(new URL('../../../..', import.meta.url))
const sourceRoot = join(repoRoot, 'assets/source/game/v1/generated/task-107.5')
const publicRoot = join(repoRoot, 'public/assets/game/v1')
const manifestPath = join(publicRoot, 'manifest.json')
const key = { r: 255, g: 0, b: 255 }

const directions = ['east', 'southeast', 'south', 'southwest', 'west', 'northwest', 'north', 'northeast']
const exports = [
  ...directions.map((direction, index) => definition(
    'source-spitter-directions.png', 4, 2, index % 4, Math.floor(index / 4),
    'characters', `enemy-spitter-${direction}`, 64,
    index === 0 ? ['enemy.spitter', 'enemy.spitter.east'] : `enemy.spitter.${direction}`,
  )),
  ...[
    ['sidearm', 'weapon.sidearm'],
    ['scattergun', 'weapon.scattergun'],
    ['grenade-tool', 'weapon.grenade'],
    ['repeater', 'weapon.repeater'],
    ['barricade', 'weapon.barricade'],
    ['volatile-drum', 'weapon.volatile-drum'],
    ['trip-charge', 'weapon.trip-charge'],
    ['bolt-driver', 'weapon.bolt-driver'],
    ['remote-charge', 'weapon.remote-charge'],
    ['breach-launcher', 'weapon.breach-launcher'],
  ].map(([name, alias], index) => definition(
    'source-tools.png', 5, 2, index % 5, Math.floor(index / 5), 'weapons', name, 64, alias,
  )),
  ...[
    ['repeater-round', 'projectile.repeater-round'],
    ['bolt', 'projectile.bolt'],
    ['breach-round', 'projectile.breach-round'],
    ['spit', 'projectile.spit'],
  ].map(([name, alias], index) => definition(
    'source-projectiles.png', 4, 1, index, 0, 'projectiles', name, 48, alias,
  )),
]

const audio = [
  'explosion', 'hit', 'impact', 'pickup', 'player-downed', 'revive', 'wave-clear', 'wave-start',
  'weapon-grenade', 'weapon-sidearm', 'weapon-scattergun',
].map(name => ({ alias: `audio.${name}`, src: `/assets/game/v1/audio/${name}.wav`, parser: 'audio' }))
const canonicalExisting = [
  { alias: 'projectile.sidearm-round', src: '/assets/game/v1/projectiles/sidearm-round.png', parser: 'texture' },
  { alias: 'projectile.scattergun-pellet', src: '/assets/game/v1/projectiles/scattergun-pellet.png', parser: 'texture' },
  { alias: 'pickup.ammunition', src: '/assets/game/v1/pickups/ammo.png', parser: 'texture' },
  { alias: 'pickup.build-uses', src: '/assets/game/v1/pickups/grenades.png', parser: 'texture' },
]
const retiredAliases = new Set([
  'weapon.pistol', 'weapon.shotgun', 'projectile.pistol-round',
  'projectile.shotgun-pellet', 'pickup.ammo', 'pickup.shotgun', 'pickup.grenades',
  'audio.weapon-pistol', 'audio.weapon-shotgun',
])

await exportSprites()
await updateManifest()
await createContactSheet()
await createCombatPreview()

function definition(source, columns, rows, column, row, category, name, size, alias) {
  return { source, columns, rows, column, row, category, name, size, alias }
}

async function exportSprites() {
  for (const item of exports) {
    const sourcePath = join(sourceRoot, item.source)
    const metadata = await sharp(sourcePath).metadata()
    const width = metadata.width ?? 0
    const height = metadata.height ?? 0
    const left = Math.round(item.column * width / item.columns)
    const right = Math.round((item.column + 1) * width / item.columns)
    const top = Math.round(item.row * height / item.rows)
    const bottom = Math.round((item.row + 1) * height / item.rows)
    const { data, info } = await sharp(sourcePath)
      .extract({ left, top, width: right - left, height: bottom - top })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
    removeKey(data)
    const bounds = contentBounds(data, info.width, info.height)
    if (!bounds) throw new Error(`No content found for ${item.name}.`)
    const padded = padBounds(bounds, 10, info.width, info.height)
    const outputPath = join(publicRoot, item.category, `${item.name}.png`)
    await mkdir(dirname(outputPath), { recursive: true })
    await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
      .extract(padded)
      .resize(item.size, item.size, {
        fit: 'contain',
        background: { r: 0, g: 0, b: 0, alpha: 0 },
        kernel: 'lanczos3',
      })
      .png()
      .toFile(outputPath)
  }
}

function removeKey(data) {
  for (let index = 0; index < data.length; index += 4) {
    const red = data[index]
    const green = data[index + 1]
    const blue = data[index + 2]
    const distance = Math.hypot(red - key.r, green - key.g, blue - key.b)
    const keyLike = distance < 126 || (red > 184 && blue > 184 && green < 168)
    if (keyLike) {
      data[index] = 0
      data[index + 1] = 0
      data[index + 2] = 0
      data[index + 3] = 0
    } else if (distance < 160) {
      data[index + 3] = Math.min(data[index + 3], Math.round((distance - 126) / 34 * 255))
    }
  }
}

function contentBounds(data, width, height) {
  let left = width
  let top = height
  let right = -1
  let bottom = -1
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] < 20) continue
      left = Math.min(left, x)
      top = Math.min(top, y)
      right = Math.max(right, x)
      bottom = Math.max(bottom, y)
    }
  }
  return right < 0 ? null : { left, top, width: right - left + 1, height: bottom - top + 1 }
}

function padBounds(bounds, padding, width, height) {
  const left = Math.max(0, bounds.left - padding)
  const top = Math.max(0, bounds.top - padding)
  const right = Math.min(width, bounds.left + bounds.width + padding)
  const bottom = Math.min(height, bounds.top + bounds.height + padding)
  return { left, top, width: right - left, height: bottom - top }
}

async function updateManifest() {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  const bundle = manifest.bundles[0]
  const aliases = new Set([
    ...exports.flatMap(item => Array.isArray(item.alias) ? item.alias : [item.alias]),
    ...audio.map(item => item.alias),
    ...canonicalExisting.map(item => item.alias),
    ...retiredAliases,
  ])
  bundle.assets = bundle.assets.filter(item => {
    const existing = Array.isArray(item.alias) ? item.alias : [item.alias]
    return existing.every(alias => !aliases.has(alias))
  })
  bundle.assets.push(...exports.map(item => ({
    alias: item.alias,
    src: `/assets/game/v1/${item.category}/${item.name}.png`,
    parser: 'texture',
  })), ...canonicalExisting, ...audio)
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
}

async function createContactSheet() {
  const cell = 96
  const columns = 6
  const rows = Math.ceil(exports.length / columns)
  const composites = exports.map((item, index) => ({
    input: join(publicRoot, item.category, `${item.name}.png`),
    left: index % columns * cell + 16,
    top: Math.floor(index / columns) * cell + 16,
  }))
  await sharp({
    create: { width: columns * cell, height: rows * cell, channels: 4, background: '#171a18' },
  }).composite(composites).png().toFile(join(sourceRoot, 'task-107.5-runtime-contact-sheet.png'))
}

async function createCombatPreview() {
  const selected = [
    exports[0], exports[2], exports[4], exports[6], exports[8], exports[11], exports[14], exports[17],
    exports[18], exports[19], exports[20], exports[21],
  ]
  const cell = 56
  const composites = selected.map((item, index) => ({
    input: join(publicRoot, item.category, `${item.name}.png`),
    left: index % 6 * cell + 8,
    top: Math.floor(index / 6) * cell + 8,
  }))
  await sharp({ create: { width: 6 * cell, height: 2 * cell, channels: 4, background: '#232724' } })
    .composite(composites)
    .png()
    .toFile(join(sourceRoot, 'task-107.5-combat-scale-preview.png'))
}
