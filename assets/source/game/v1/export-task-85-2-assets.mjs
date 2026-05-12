import { mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const repoRoot = fileURLToPath(new URL('../../../..', import.meta.url))
const publicRoot = join(repoRoot, 'public/assets/game/v1')
const taskRoot = join(repoRoot, 'assets/source/game/v1/generated/task-85.2')
const sourceBoardPath = join(taskRoot, 'source-sprite-board.png')
const contactSheetPath = join(taskRoot, 'task-85.2-runtime-contact-sheet.png')
const combatPreviewPath = join(taskRoot, 'task-85.2-combat-scale-preview.png')

const keyColor = { r: 255, g: 0, b: 255 }

const assets = [
  character('player-p01', box(45, 54, 122, 101), 'Player P1 cyan survivor'),
  character('player-p02', box(207, 54, 122, 101), 'Player P2 blue survivor'),
  character('player-p03', box(370, 55, 120, 100), 'Player P3 green survivor'),
  character('player-p04', box(531, 55, 122, 100), 'Player P4 tan survivor'),
  character('player-p05', box(687, 55, 121, 100), 'Player P5 red survivor'),
  character('player-p06', box(848, 55, 121, 100), 'Player P6 white survivor'),
  character('player-p07', box(1004, 55, 120, 100), 'Player P7 teal survivor'),
  character('player-p08', box(1158, 55, 120, 100), 'Player P8 yellow survivor'),
  character('player-p09', box(1307, 55, 121, 100), 'Player P9 amber survivor'),
  character('player-p10', box(43, 194, 121, 101), 'Player P10 purple survivor'),
  character('player-p11', box(203, 194, 125, 101), 'Player P11 pink medic survivor'),
  character('player-p12', box(372, 194, 109, 101), 'Player P12 green scout survivor'),
  character('player-p13', box(533, 195, 116, 100), 'Player P13 navy survivor'),
  character('player-p14', box(687, 195, 117, 100), 'Player P14 gray survivor'),
  character('player-p15', box(848, 194, 116, 101), 'Player P15 orange survivor'),
  character('player-p16', box(1003, 194, 110, 101), 'Player P16 charcoal survivor'),
  character('player-host', box(45, 54, 122, 101), 'Current host player survivor'),
  character('player-guest', box(207, 54, 122, 101), 'Current guest player survivor'),
  character('enemy-zombie', box(41, 341, 111, 117), 'Zombie enemy'),
  character('enemy-brute', box(197, 331, 127, 130), 'Brute enemy'),
  character('enemy-runner', box(376, 341, 109, 117), 'Runner enemy'),
  runtime('weapons', 'pistol', box(547, 382, 91, 64), 'Pistol weapon'),
  runtime('weapons', 'shotgun', box(708, 383, 150, 60), 'Shotgun weapon'),
  runtime('weapons', 'grenade', box(946, 364, 67, 91), 'Held grenade weapon'),
  runtime('pickups', 'health', box(1120, 364, 98, 90), 'Health pickup'),
  runtime('pickups', 'ammo', box(1309, 370, 86, 84), 'Ammo pickup'),
  runtime('pickups', 'shotgun', box(26, 542, 153, 57), 'Shotgun pickup'),
  runtime('pickups', 'grenades', box(237, 522, 61, 86), 'Grenade pickup'),
  runtime('breakables', 'crate', box(374, 501, 107, 128), 'Breakable crate'),
  runtime('breakables', 'barrel', box(551, 498, 80, 126), 'Explosive barrel'),
  runtime('breakables', 'debris', box(35, 920, 125, 115), 'Debris chunks'),
  runtime('arena', 'wall-block', box(708, 514, 119, 100), 'Arena wall block'),
  runtime('arena', 'floor-tile', box(909, 509, 118, 114), 'Concrete floor tile'),
  runtime('arena', 'entrance-marker', box(1098, 509, 130, 112), 'Entrance marker'),
  runtime('arena', 'spawn-marker', box(1285, 515, 121, 103), 'Spawn marker'),
  runtime('arena', 'wall-corner', box(218, 924, 99, 117), 'Arena wall corner'),
  runtime('arena', 'floor-crack', box(367, 922, 126, 111), 'Cracked floor detail'),
  runtime('arena', 'scorch-mark', box(537, 931, 109, 96), 'Scorch mark'),
  runtime('projectiles', 'pistol-round', box(65, 695, 41, 26), 'Pistol round projectile'),
  runtime('projectiles', 'shotgun-pellet', box(210, 665, 85, 78), 'Shotgun pellet cluster'),
  runtime('projectiles', 'grenade', box(359, 674, 100, 71), 'Thrown grenade projectile'),
  runtime('effects', 'muzzle-flash', box(534, 660, 118, 95), 'Muzzle flash effect'),
  runtime('effects', 'hit-spark', box(714, 658, 99, 106), 'Hit spark effect'),
  runtime('effects', 'explosion-core', box(903, 654, 125, 111), 'Explosion core effect'),
  runtime('effects', 'blast-ring', box(1086, 649, 140, 118), 'Blast ring effect'),
  runtime('effects', 'ground-shadow', box(1296, 694, 103, 41), 'Ground shadow', { mode: 'shadow' }),
  runtime('effects', 'revive-pulse', box(704, 920, 126, 114), 'Revive pulse effect'),
  runtime('ui', 'downed-marker', box(51, 806, 70, 78), 'Downed marker'),
  runtime('ui', 'interact-marker', box(213, 806, 78, 77), 'Interact marker'),
  runtime('ui', 'wave-marker', box(1086, 649, 140, 118), 'Wave ring marker'),
  runtime('ui', 'local-player-marker', box(548, 796, 87, 85), 'Local player marker'),
  runtime('ui', 'remote-player-marker', box(739, 821, 45, 48), 'Remote player marker'),
  runtime('ui', 'player-nameplate', box(876, 818, 163, 57), 'Player nameplate backing'),
  runtime('ui', 'health-bar', box(1091, 826, 144, 47), 'Compact health bar'),
  runtime('ui', 'ammo-pips', box(1297, 820, 102, 58), 'Compact ammo pips'),
  runtime('ui', 'objective-arrow', box(925, 944, 76, 79), 'Objective arrow marker'),
  runtime('ui', 'danger-marker', box(1106, 929, 94, 99), 'Danger marker'),
  runtime('ui', 'status-chevron', box(1306, 944, 66, 72), 'Status chevron'),
]

for (const asset of assets) {
  await exportAsset(asset)
}

await createContactSheet()
await createCombatPreview()

function box(x, y, width, height) {
  return { x, y, width, height }
}

function runtime(category, name, source, label, options = {}) {
  return { category, name, source, label, ...options }
}

function character(name, source, label) {
  return runtime('characters', name, source, label)
}

async function exportAsset(asset) {
  const outPath = join(publicRoot, asset.category, `${asset.name}.png`)
  await mkdir(dirname(outPath), { recursive: true })

  const crop = squareCrop(asset.source, 14)
  const { data, info } = await sharp(sourceBoardPath)
    .extract(crop)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })

  keyMagentaToAlpha(data, asset.mode ?? 'default')

  await sharp(data, {
    raw: {
      width: info.width,
      height: info.height,
      channels: 4,
    },
  })
    .resize(64, 64, {
      fit: 'contain',
      background: { r: 0, g: 0, b: 0, alpha: 0 },
      kernel: 'lanczos3',
    })
    .png()
    .toFile(outPath)
}

function squareCrop(source, padding) {
  const size = Math.ceil(Math.max(source.width, source.height) + padding * 2)
  const centerX = source.x + source.width / 2
  const centerY = source.y + source.height / 2

  return {
    left: Math.max(0, Math.round(centerX - size / 2)),
    top: Math.max(0, Math.round(centerY - size / 2)),
    width: size,
    height: size,
  }
}

function keyMagentaToAlpha(data, mode) {
  for (let index = 0; index < data.length; index += 4) {
    const r = data[index]
    const g = data[index + 1]
    const b = data[index + 2]
    const distance = Math.hypot(r - keyColor.r, g - keyColor.g, b - keyColor.b)
    const magentaSpill = mode !== 'shadow' && r > 86 && b > 86 && g < 54 && Math.abs(r - b) < 96

    if (distance <= 72 || magentaSpill) {
      data[index + 3] = 0
      continue
    }

    if (distance <= 96) {
      data[index + 3] = Math.min(data[index + 3], Math.round(((distance - 72) / 24) * 255))
    }

    if (mode === 'shadow') {
      const max = Math.max(r, g, b)
      data[index] = 0
      data[index + 1] = 0
      data[index + 2] = 0
      data[index + 3] = Math.min(data[index + 3], Math.max(36, Math.round((255 - max) * 0.74)))
    }
  }
}

async function createContactSheet() {
  const columns = 8
  const cellWidth = 176
  const cellHeight = 116
  const rows = Math.ceil(assets.length / columns)
  const width = columns * cellWidth
  const height = rows * cellHeight
  const composites = []

  for (const [index, asset] of assets.entries()) {
    const x = (index % columns) * cellWidth
    const y = Math.floor(index / columns) * cellHeight
    const assetPath = join(publicRoot, asset.category, `${asset.name}.png`)
    composites.push({
      input: await sharp(assetPath).resize(48, 48, { fit: 'contain' }).png().toBuffer(),
      left: x + Math.round((cellWidth - 48) / 2),
      top: y + 14,
    })
    composites.push({
      input: labelSvg(asset.name, cellWidth, 40),
      left: x,
      top: y + 66,
    })
  }

  await sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 20, g: 27, b: 29, alpha: 1 },
    },
  })
    .composite([
      {
        input: gridSvg(width, height, cellWidth, cellHeight),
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
  ]

  const props = [
    ['arena', 'wall-block', 120, 86, 64],
    ['arena', 'wall-block', 184, 86, 64],
    ['arena', 'wall-block', 248, 86, 64],
    ['arena', 'floor-crack', 560, 420, 58],
    ['arena', 'scorch-mark', 740, 280, 68],
    ['breakables', 'crate', 380, 250, 64],
    ['breakables', 'barrel', 436, 310, 56],
    ['pickups', 'health', 980, 470, 44],
    ['pickups', 'ammo', 1018, 514, 44],
    ['effects', 'explosion-core', 720, 376, 72],
    ['effects', 'hit-spark', 628, 338, 48],
  ]

  for (const [category, name, x, y, size] of props) {
    composites.push(await imageComposite(category, name, x, y, size))
  }

  const actors = [
    ['player-p01', 240, 210, 'ASH', 'P1', true],
    ['player-p05', 508, 334, 'ZED', 'P5', true],
    ['player-p11', 760, 210, 'NOVA', 'P11', true],
    ['player-p16', 940, 324, '', '', false],
    ['player-p03', 1040, 178, '', '', false],
    ['enemy-zombie', 310, 330, '', '', false],
    ['enemy-brute', 602, 210, '', '', false],
    ['enemy-runner', 876, 438, '', '', false],
    ['enemy-zombie', 1096, 290, '', '', false],
  ]

  for (const [name, x, y, playerName, marker, richLabel] of actors) {
    const category = name.startsWith('player') ? 'characters' : 'characters'
    composites.push(await imageComposite(category, name, x, y, 54))
    if (richLabel) {
      composites.push(...await overheadLabel(x, y - 46, playerName, marker))
    }
    else if (name.startsWith('player')) {
      composites.push(await imageComposite('ui', 'remote-player-marker', x + 14, y - 22, 18))
      composites.push(await imageComposite('ui', 'health-bar', x - 18, y - 30, 44))
    }
  }

  composites.push(await imageComposite('projectiles', 'pistol-round', 304, 222, 26))
  composites.push(await imageComposite('projectiles', 'shotgun-pellet', 566, 330, 32))
  composites.push(await imageComposite('effects', 'muzzle-flash', 290, 220, 36))
  composites.push(await imageComposite('effects', 'blast-ring', 706, 362, 112))
  composites.push({
    input: hudSvg(),
    left: 22,
    top: 22,
  })

  await sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 18, g: 24, b: 26, alpha: 1 },
    },
  })
    .composite(composites)
    .png()
    .toFile(combatPreviewPath)
}

async function imageComposite(category, name, left, top, size) {
  return {
    input: await sharp(join(publicRoot, category, `${name}.png`))
      .resize(size, size, { fit: 'contain' })
      .png()
      .toBuffer(),
    left,
    top,
  }
}

async function overheadLabel(x, y, name, marker) {
  return [
    await imageComposite('ui', 'player-nameplate', x - 34, y - 22, 96),
    {
      input: overheadTextSvg(name, marker),
      left: x - 32,
      top: y - 19,
    },
    await imageComposite('ui', 'health-bar', x - 18, y + 8, 54),
    await imageComposite('ui', 'ammo-pips', x - 10, y + 27, 42),
    await imageComposite('ui', 'local-player-marker', x - 42, y - 21, 26),
  ]
}

function labelSvg(text, width, height) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <text x="${width / 2}" y="16" fill="#dce8e4" font-family="Arial, sans-serif" font-size="12" font-weight="700" text-anchor="middle">${escapeXml(text)}</text>
</svg>`)
}

function gridSvg(width, height, cellWidth, cellHeight) {
  const lines = []
  for (let x = 0; x <= width; x += cellWidth) {
    lines.push(`<path d="M${x} 0v${height}" stroke="#344246" stroke-width="1"/>`)
  }
  for (let y = 0; y <= height; y += cellHeight) {
    lines.push(`<path d="M0 ${y}h${width}" stroke="#344246" stroke-width="1"/>`)
  }
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" fill="#141b1d"/>
  ${lines.join('\n  ')}
</svg>`)
}

function arenaSvg(width, height) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" fill="#1b2426"/>
  <path d="M0 96h${width}M0 192h${width}M0 288h${width}M0 384h${width}M0 480h${width}M0 576h${width}M96 0v${height}M192 0v${height}M288 0v${height}M384 0v${height}M480 0v${height}M576 0v${height}M672 0v${height}M768 0v${height}M864 0v${height}M960 0v${height}M1056 0v${height}M1152 0v${height}" stroke="#293438" stroke-width="2" opacity="0.45"/>
  <rect x="24" y="24" width="${width - 48}" height="${height - 48}" fill="none" stroke="#455459" stroke-width="8"/>
  <rect x="36" y="36" width="${width - 72}" height="${height - 72}" fill="none" stroke="#111718" stroke-width="3"/>
</svg>`)
}

function overheadTextSvg(name, marker) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="90" height="24" viewBox="0 0 90 24">
  <text x="5" y="12" fill="#ffffff" font-family="Arial, sans-serif" font-size="10" font-weight="800">${escapeXml(marker)}</text>
  <text x="52" y="12" fill="#ffffff" font-family="Arial, sans-serif" font-size="10" font-weight="800" text-anchor="middle">${escapeXml(name)}</text>
</svg>`)
}

function hudSvg() {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="44" viewBox="0 0 300 44">
  <rect width="300" height="44" rx="6" fill="#0d1214" opacity="0.78"/>
  <text x="16" y="28" fill="#f4f0df" font-family="Arial, sans-serif" font-size="18" font-weight="800">Wave 6</text>
  <text x="118" y="28" fill="#f4f0df" font-family="Arial, sans-serif" font-size="18" font-weight="800">02:14</text>
  <text x="216" y="28" fill="#f4f0df" font-family="Arial, sans-serif" font-size="18" font-weight="800">Shotgun</text>
</svg>`)
}

function escapeXml(value) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}
