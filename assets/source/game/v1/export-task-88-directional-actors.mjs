import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const repoRoot = fileURLToPath(new URL('../../../..', import.meta.url))
const publicRoot = join(repoRoot, 'public/assets/game/v1')
const taskRoot = join(repoRoot, 'assets/source/game/v1/generated/task-88')
const manifestPath = join(publicRoot, 'manifest.json')
const contactSheetPath = join(taskRoot, 'task-88-directional-actor-contact-sheet.png')
const combatPreviewPath = join(taskRoot, 'task-88-combat-scale-directional-preview.png')
const keyColor = { r: 255, g: 0, b: 255 }

const directions = [
  'east',
  'southeast',
  'south',
  'southwest',
  'west',
  'northwest',
  'north',
  'northeast',
]

const actors = [
  ...playerBoard('source-player-p01-p04.png', 4, [
    actor('player-p01', 'player.p01', 'P1 cyan'),
    actor('player-p02', 'player.p02', 'P2 blue'),
    actor('player-p03', 'player.p03', 'P3 green'),
    actor('player-p04', 'player.p04', 'P4 tan'),
  ]),
  ...playerBoard('source-player-p05-p08.png', 4, [
    actor('player-p05', 'player.p05', 'P5 red'),
    actor('player-p06', 'player.p06', 'P6 white'),
    actor('player-p07', 'player.p07', 'P7 teal'),
    actor('player-p08', 'player.p08', 'P8 yellow'),
  ]),
  ...playerBoard('source-player-p09-p12.png', 4, [
    actor('player-p09', 'player.p09', 'P9 amber'),
    actor('player-p10', 'player.p10', 'P10 purple'),
    actor('player-p11', 'player.p11', 'P11 medic'),
    actor('player-p12', 'player.p12', 'P12 scout'),
  ]),
  ...playerBoard('source-player-p13-p16.png', 4, [
    actor('player-p13', 'player.p13', 'P13 navy'),
    actor('player-p14', 'player.p14', 'P14 gray'),
    actor('player-p15', 'player.p15', 'P15 orange'),
    actor('player-p16', 'player.p16', 'P16 charcoal'),
  ]),
  ...playerBoard('source-enemies.png', 3, [
    actor('enemy-zombie', 'enemy.zombie', 'Zombie'),
    actor('enemy-brute', 'enemy.brute', 'Brute'),
    actor('enemy-runner', 'enemy.runner', 'Runner'),
  ]),
]

for (const name of [
  'player-host',
  'player-guest',
  ...actors.map(candidate => candidate.name),
]) {
  await rm(join(publicRoot, 'characters', `${name}.png`), { force: true })
}

for (const actor of actors) {
  for (const [directionIndex, direction] of directions.entries()) {
    await exportActorDirection(actor, directionIndex, direction)
  }
}

await updateManifest()
await createContactSheet()
await createCombatPreview()

function actor(name, alias, label) {
  return { name, alias, label }
}

function playerBoard(source, rows, entries) {
  return entries.map((entry, row) => ({
    ...entry,
    source,
    rows,
    row,
  }))
}

async function exportActorDirection(actor, column, direction) {
  const sourcePath = join(taskRoot, actor.source)
  const outputPath = join(publicRoot, 'characters', `${actor.name}-${direction}.png`)
  const metadata = await sharp(sourcePath).metadata()
  const cell = gridCell(metadata.width, metadata.height, directions.length, actor.rows, column, actor.row)
  const { data, info } = await sharp(sourcePath)
    .extract(cell)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })

  keyMagentaToAlpha(data)
  await mkdir(dirname(outputPath), { recursive: true })

  const bounds = contentBounds(data, info.width, info.height)

  if (!bounds) {
    throw new Error(`No actor content found for ${actor.name} ${direction}`)
  }

  const padded = padBounds(bounds, 10, info.width, info.height)
  const cropped = await sharp(data, {
    raw: {
      width: info.width,
      height: info.height,
      channels: 4,
    },
  })
    .extract({
      left: padded.left,
      top: padded.top,
      width: padded.width,
      height: padded.height,
    })
    .png()
    .toBuffer()

  await sharp(cropped)
    .resize(64, 64, {
      fit: 'contain',
      background: { r: 0, g: 0, b: 0, alpha: 0 },
      kernel: 'lanczos3',
    })
    .png()
    .toFile(outputPath)
}

function gridCell(width, height, columns, rows, column, row) {
  const left = Math.round(column * width / columns)
  const right = Math.round((column + 1) * width / columns)
  const top = Math.round(row * height / rows)
  const bottom = Math.round((row + 1) * height / rows)

  return {
    left,
    top,
    width: right - left,
    height: bottom - top,
  }
}

function keyMagentaToAlpha(data) {
  for (let index = 0; index < data.length; index += 4) {
    const r = data[index]
    const g = data[index + 1]
    const b = data[index + 2]
    const distance = Math.hypot(r - keyColor.r, g - keyColor.g, b - keyColor.b)
    const magentaSpill = r > 78 && b > 78 && g < 74 && Math.abs(r - b) < 128

    if (distance <= 118 || magentaSpill) {
      data[index + 3] = 0
      data[index] = 0
      data[index + 1] = 0
      data[index + 2] = 0
    }
    else if (distance <= 150) {
      data[index + 3] = Math.min(data[index + 3], Math.round(((distance - 118) / 32) * 255))
    }
  }
}

function contentBounds(data, width, height) {
  const minimumAlpha = 24
  const seen = new Uint8Array(width * height)
  const components = []

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const pixel = y * width + x

      if (seen[pixel]) {
        continue
      }

      const alphaIndex = pixel * 4 + 3
      const alpha = data[alphaIndex]

      if (alpha < minimumAlpha) {
        data[alphaIndex] = 0
        seen[pixel] = 1
        continue
      }

      components.push(alphaComponent(data, seen, width, height, x, y, minimumAlpha))
    }
  }

  if (components.length === 0) {
    return null
  }

  components.sort((left, right) => right.area - left.area)

  const largest = components[0]
  const minimumComponentArea = Math.max(96, Math.ceil(largest.area * 0.18))
  const keptComponents = components.filter(component =>
    component === largest
    || component.area >= minimumComponentArea
    || componentDistance(component, largest) <= 4,
  )
  const droppedPixels = components
    .filter(component => !keptComponents.includes(component))
    .flatMap(component => component.pixels)

  for (const pixel of droppedPixels) {
    const index = pixel * 4
    data[index] = 0
    data[index + 1] = 0
    data[index + 2] = 0
    data[index + 3] = 0
  }

  const bounds = keptComponents.reduce((current, component) => ({
    left: Math.min(current.left, component.left),
    top: Math.min(current.top, component.top),
    right: Math.max(current.right, component.right),
    bottom: Math.max(current.bottom, component.bottom),
  }), {
    left: width,
    top: height,
    right: -1,
    bottom: -1,
  })

  return {
    left: bounds.left,
    top: bounds.top,
    width: bounds.right - bounds.left + 1,
    height: bounds.bottom - bounds.top + 1,
  }
}

function alphaComponent(data, seen, width, height, startX, startY, minimumAlpha) {
  const stack = [startY * width + startX]
  const pixels = []
  let left = startX
  let top = startY
  let right = startX
  let bottom = startY

  seen[startY * width + startX] = 1

  while (stack.length > 0) {
    const pixel = stack.pop()
    const x = pixel % width
    const y = Math.floor(pixel / width)

    pixels.push(pixel)
    left = Math.min(left, x)
    top = Math.min(top, y)
    right = Math.max(right, x)
    bottom = Math.max(bottom, y)

    for (let offsetY = -1; offsetY <= 1; offsetY += 1) {
      for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
        if (offsetX === 0 && offsetY === 0) {
          continue
        }

        const nextX = x + offsetX
        const nextY = y + offsetY

        if (nextX < 0 || nextY < 0 || nextX >= width || nextY >= height) {
          continue
        }

        const nextPixel = nextY * width + nextX

        if (seen[nextPixel]) {
          continue
        }

        const nextIndex = nextPixel * 4

        if (data[nextIndex + 3] < minimumAlpha) {
          data[nextIndex + 3] = 0
          seen[nextPixel] = 1
          continue
        }

        seen[nextPixel] = 1
        stack.push(nextPixel)
      }
    }
  }

  return {
    area: pixels.length,
    pixels,
    left,
    top,
    right,
    bottom,
  }
}

function componentDistance(left, right) {
  const xDistance = Math.max(0, left.left - right.right, right.left - left.right)
  const yDistance = Math.max(0, left.top - right.bottom, right.top - left.bottom)

  return Math.hypot(xDistance, yDistance)
}

function padBounds(bounds, padding, width, height) {
  const left = Math.max(0, bounds.left - padding)
  const top = Math.max(0, bounds.top - padding)
  const right = Math.min(width, bounds.left + bounds.width + padding)
  const bottom = Math.min(height, bounds.top + bounds.height + padding)

  return {
    left,
    top,
    width: right - left,
    height: bottom - top,
  }
}

async function updateManifest() {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  const bundle = manifest.bundles.find(candidate => candidate.name === 'first-playable')

  if (!bundle) {
    throw new Error('first-playable asset bundle is missing')
  }

  const actorAliases = new Set(actors.map(candidate => candidate.alias))
  const directionalActorAliases = new Set(actors.flatMap(candidate =>
    directions.map(direction => `${candidate.alias}.${direction}`),
  ))
  for (const direction of directions) {
    directionalActorAliases.add(`player.host.${direction}`)
    directionalActorAliases.add(`player.guest.${direction}`)
  }
  actorAliases.add('player.host')
  actorAliases.add('player.guest')

  const nonActorAssets = bundle.assets.filter((entry) => {
    const aliases = entryAliases(entry)

    return !aliases.some(alias => actorAliases.has(alias) || directionalActorAliases.has(alias))
      && !entry.src.startsWith('/assets/game/v1/characters/player-')
      && !entry.src.startsWith('/assets/game/v1/characters/enemy-')
  })

  bundle.assets = [
    ...actorManifestEntries(),
    ...nonActorAssets,
  ]

  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
}

function actorManifestEntries() {
  return actors.flatMap((entry) => {
    const sharedBase = entry.alias === 'player.p01'
      ? 'player.host'
      : entry.alias === 'player.p02'
        ? 'player.guest'
        : null

    return directions.map((direction) => {
      const aliases = [
        direction === 'east' ? entry.alias : null,
        direction === 'east' ? sharedBase : null,
        `${entry.alias}.${direction}`,
        sharedBase ? `${sharedBase}.${direction}` : null,
      ].filter(Boolean)

      return {
        alias: aliases.length === 1 ? aliases[0] : aliases,
        src: `/assets/game/v1/characters/${entry.name}-${direction}.png`,
        parser: 'texture',
      }
    })
  })
}

function entryAliases(entry) {
  return Array.isArray(entry.alias) ? entry.alias : [entry.alias]
}

async function createContactSheet() {
  const cellWidth = 132
  const cellHeight = 104
  const labelWidth = 122
  const headerHeight = 44
  const width = labelWidth + directions.length * cellWidth
  const height = headerHeight + actors.length * cellHeight
  const composites = [
    {
      input: titleSvg('TASK-88 directional actor runtime contact sheet', width, headerHeight),
      left: 0,
      top: 0,
    },
    ...directions.map((direction, index) => ({
      input: labelSvg(direction, cellWidth, 30, 11),
      left: labelWidth + index * cellWidth,
      top: headerHeight - 30,
    })),
  ]

  for (const [actorIndex, actor] of actors.entries()) {
    const y = headerHeight + actorIndex * cellHeight
    composites.push({
      input: labelSvg(actor.label, labelWidth, cellHeight, 11),
      left: 0,
      top: y,
    })

    for (const [directionIndex, direction] of directions.entries()) {
      composites.push({
        input: await sharp(join(publicRoot, 'characters', `${actor.name}-${direction}.png`))
          .resize(58, 58, { fit: 'contain' })
          .png()
          .toBuffer(),
        left: labelWidth + directionIndex * cellWidth + Math.round((cellWidth - 58) / 2),
        top: y + 12,
      })
    }
  }

  await sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 16, g: 20, b: 18, alpha: 1 },
    },
  })
    .composite([
      {
        input: gridSvg(width, height, labelWidth, cellWidth, cellHeight, headerHeight),
        left: 0,
        top: 0,
      },
      ...composites,
    ])
    .png()
    .toFile(contactSheetPath)
}

async function createCombatPreview() {
  const width = 1280
  const height = 720
  const composites = [
    {
      input: arenaSvg(width, height),
      left: 0,
      top: 0,
    },
    {
      input: titleSvg('TASK-88 review support only: directional actors at combat scale', 720, 38),
      left: 24,
      top: 22,
    },
  ]
  const playerRows = [
    ['player-p01', 'east'], ['player-p02', 'southeast'], ['player-p03', 'south'], ['player-p04', 'southwest'],
    ['player-p05', 'west'], ['player-p06', 'northwest'], ['player-p07', 'north'], ['player-p08', 'northeast'],
    ['player-p09', 'east'], ['player-p10', 'southeast'], ['player-p11', 'south'], ['player-p12', 'southwest'],
    ['player-p13', 'west'], ['player-p14', 'northwest'], ['player-p15', 'north'], ['player-p16', 'northeast'],
  ]

  for (const [index, [name, direction]] of playerRows.entries()) {
    const x = 92 + (index % 8) * 82
    const y = 140 + Math.floor(index / 8) * 76
    composites.push(await imageComposite(name, direction, x, y, 50))
    composites.push({
      input: tagSvg(`P${index + 1}`),
      left: x - 19,
      top: y - 31,
    })
  }

  const mixedActors = [
    ['player-p01', 'east', 824, 182, 58, 'Host/P1'],
    ['player-p02', 'west', 1054, 188, 58, 'Guest/P2'],
    ['enemy-zombie', 'west', 882, 310, 54, 'zombie'],
    ['enemy-brute', 'northwest', 1024, 336, 66, 'brute'],
    ['enemy-runner', 'southeast', 1140, 306, 50, 'runner'],
    ['enemy-zombie', 'north', 844, 486, 44, 'dense'],
    ['enemy-zombie', 'northeast', 900, 510, 44, 'dense'],
    ['enemy-zombie', 'southwest', 958, 492, 44, 'dense'],
    ['enemy-runner', 'east', 1020, 512, 42, 'dense'],
    ['enemy-brute', 'south', 1094, 504, 54, 'dense'],
  ]

  for (const [name, direction, x, y, size, label] of mixedActors) {
    composites.push(await imageComposite(name, direction, x, y, size))
    composites.push({
      input: tagSvg(label),
      left: x - 32,
      top: y - 34,
    })
  }

  await sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 18, g: 24, b: 22, alpha: 1 },
    },
  })
    .composite(composites)
    .png()
    .toFile(combatPreviewPath)
}

async function imageComposite(name, direction, centerX, centerY, size) {
  return {
    input: await sharp(join(publicRoot, 'characters', `${name}-${direction}.png`))
      .resize(size, size, { fit: 'contain' })
      .png()
      .toBuffer(),
    left: Math.round(centerX - size / 2),
    top: Math.round(centerY - size / 2),
  }
}

function titleSvg(text, width, height) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" rx="5" fill="#101412" opacity="0.86"/>
  <text x="14" y="${Math.round(height / 2) + 6}" fill="#f4f0df" font-family="Arial, sans-serif" font-size="18" font-weight="800">${escapeXml(text)}</text>
</svg>`)
}

function labelSvg(text, width, height, fontSize) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <text x="${width / 2}" y="${Math.round(height / 2) + fontSize / 2 - 2}" fill="#dce8e4" font-family="Arial, sans-serif" font-size="${fontSize}" font-weight="800" text-anchor="middle">${escapeXml(text)}</text>
</svg>`)
}

function tagSvg(text) {
  const width = Math.max(38, text.length * 7 + 16)

  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="22" viewBox="0 0 ${width} 22">
  <rect x="1" y="1" width="${width - 2}" height="20" rx="4" fill="#111816" stroke="#495a52" stroke-width="1"/>
  <text x="${width / 2}" y="15" fill="#f4f0df" font-family="Arial, sans-serif" font-size="11" font-weight="800" text-anchor="middle">${escapeXml(text)}</text>
</svg>`)
}

function gridSvg(width, height, labelWidth, cellWidth, cellHeight, headerHeight) {
  const lines = [
    `<path d="M0 ${headerHeight}h${width}" stroke="#34423d" stroke-width="1"/>`,
    `<path d="M${labelWidth} 0v${height}" stroke="#34423d" stroke-width="1"/>`,
  ]

  for (let x = labelWidth; x <= width; x += cellWidth) {
    lines.push(`<path d="M${x} ${headerHeight}v${height - headerHeight}" stroke="#26322e" stroke-width="1"/>`)
  }
  for (let y = headerHeight; y <= height; y += cellHeight) {
    lines.push(`<path d="M0 ${y}h${width}" stroke="#26322e" stroke-width="1"/>`)
  }

  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" fill="#101412"/>
  ${lines.join('\n  ')}
</svg>`)
}

function arenaSvg(width, height) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" fill="#18201d"/>
  <path d="M0 96h${width}M0 192h${width}M0 288h${width}M0 384h${width}M0 480h${width}M0 576h${width}M96 0v${height}M192 0v${height}M288 0v${height}M384 0v${height}M480 0v${height}M576 0v${height}M672 0v${height}M768 0v${height}M864 0v${height}M960 0v${height}M1056 0v${height}M1152 0v${height}" stroke="#293530" stroke-width="2" opacity="0.48"/>
  <rect x="24" y="74" width="${width - 48}" height="${height - 98}" fill="none" stroke="#45564f" stroke-width="8"/>
  <text x="724" y="106" fill="#a8b8af" font-family="Arial, sans-serif" font-size="13" font-weight="700">All labels in this image are review annotations, not product UI source text.</text>
</svg>`)
}

function escapeXml(value) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}
