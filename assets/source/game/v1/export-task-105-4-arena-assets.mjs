import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const repoRoot = fileURLToPath(new URL('../../../..', import.meta.url))
const sourcePath = join(repoRoot, 'assets/source/game/v1/generated/task-105.4/arena-source-sheet.png')
const publicRoot = join(repoRoot, 'public/assets/game/v1')
const sourcePromptPath = join(repoRoot, 'assets/source/game/v1/generated/task-105.4/prompt.md')
const key = { r: 255, g: 0, b: 255 }

const assets = [
  asset(0, 0, 'arena', 'floor-tile'),
  asset(1, 0, 'arena', 'floor-tile-cracked'),
  asset(2, 0, 'arena', 'floor-tile-worn'),
  asset(3, 0, 'arena', 'floor-tile-scorched'),
  asset(0, 1, 'arena', 'wall-block'),
  asset(1, 1, 'arena', 'wall-corner'),
  asset(2, 1, 'arena', 'entrance-marker'),
  asset(3, 1, 'arena', 'spawn-marker'),
  asset(0, 2, 'breakables', 'crate'),
  asset(1, 2, 'breakables', 'barrel'),
  asset(2, 2, 'arena', 'buildable-wall'),
  asset(1, 2, 'breakables', 'placed-barrel'),
  asset(0, 3, 'arena', 'floor-crack'),
  asset(1, 3, 'arena', 'scorch-mark'),
  asset(2, 3, 'ui', 'objective-arrow'),
  asset(3, 3, 'ui', 'danger-marker'),
]

await writePromptRecord()
await exportAssets()

function asset(column, row, category, name) {
  return { column, row, category, name }
}

async function exportAssets() {
  const source = sharp(sourcePath)
  const metadata = await source.metadata()
  const width = metadata.width ?? 0
  const height = metadata.height ?? 0

  if (width <= 0 || height <= 0) {
    throw new Error('Generated arena source sheet has no dimensions.')
  }

  for (const definition of assets) {
    const cell = {
      left: Math.floor(definition.column * width / 4),
      top: Math.floor(definition.row * height / 4),
      width: Math.ceil(width / 4),
      height: Math.ceil(height / 4),
    }
    const outputPath = join(publicRoot, definition.category, `${definition.name}.png`)

    await mkdir(dirname(outputPath), { recursive: true })
    await exportCell(cell, outputPath)
  }
}

async function exportCell(cell, outputPath) {
  const { data, info } = await sharp(sourcePath)
    .extract(cell)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const keyed = removeKey(data)
  const bounds = contentBounds(keyed, info.width, info.height)

  if (!bounds) {
    throw new Error(`No extractable content in ${outputPath}.`)
  }

  const padded = padBounds(bounds, 12, info.width, info.height)

  const { data: resized, info: resizedInfo } = await sharp(keyed, {
    raw: {
      width: info.width,
      height: info.height,
      channels: 4,
    },
  })
    .extract(padded)
    .resize(64, 64, {
      fit: 'contain',
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .raw()
    .toBuffer({ resolveWithObject: true })

  await sharp(cleanTransparentPixels(resized), {
    raw: {
      width: resizedInfo.width,
      height: resizedInfo.height,
      channels: 4,
    },
  })
    .png()
    .toFile(outputPath)
}

function removeKey(data) {
  const output = Buffer.from(data)

  for (let index = 0; index < output.length; index += 4) {
    const red = output[index]
    const green = output[index + 1]
    const blue = output[index + 2]
    const keyDistance = Math.hypot(red - key.r, green - key.g, blue - key.b)
    const keyLike = keyDistance < 130 || (red > 190 && blue > 190 && green < 170)

    if (keyLike) {
      output[index + 3] = 0
      continue
    }

    output[index] = red > 170 && blue > 150 && green < 120 ? Math.round(red * 0.72) : red
    output[index + 2] = red > 170 && blue > 150 && green < 120 ? Math.round(blue * 0.72) : blue
    output[index + 3] = 255
  }

  return output
}

function cleanTransparentPixels(data) {
  const output = Buffer.from(data)

  for (let index = 0; index < output.length; index += 4) {
    const alpha = output[index + 3]
    const red = output[index]
    const green = output[index + 1]
    const blue = output[index + 2]

    if (alpha < 18 || (alpha < 96 && red > 170 && blue > 170 && green < 150)) {
      output[index] = 0
      output[index + 1] = 0
      output[index + 2] = 0
      output[index + 3] = 0
    }
  }

  return output
}

function contentBounds(data, width, height) {
  let left = width
  let top = height
  let right = -1
  let bottom = -1

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const alpha = data[(y * width + x) * 4 + 3]

      if (alpha < 16) {
        continue
      }

      left = Math.min(left, x)
      top = Math.min(top, y)
      right = Math.max(right, x)
      bottom = Math.max(bottom, y)
    }
  }

  return right === -1
    ? null
    : {
        left,
        top,
        width: right - left + 1,
        height: bottom - top + 1,
      }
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

async function writePromptRecord() {
  const prompt = `# TASK-105.4 Arena Asset Generation Prompt

Use case: stylized-concept
Asset type: source sprite sheet for a browser 2D top-down arena game.
Primary request: Create a polished Block & Horde arena asset source sheet for extracting runtime PNG sprites.
Scene/backdrop: perfectly flat solid #ff00ff chroma-key background only. No shadows, gradients, texture, floor plane, reflections, watermark, labels, or text.
Style: original chunky 2D top-down arcade sprites, hard-edged blocky forms, readable at 64x64, dark neutral concrete with bright interactive accents. Do not copy existing game art, names, UI, logos, or protected branding.
Composition: arrange isolated assets in a clean 4-column by 4-row grid with generous padding between each asset. Keep every asset fully separated from the background and from neighboring assets. Use consistent top-down oblique perspective and scale.
Subjects, left to right, row by row: row 1: clean concrete floor tile, cracked concrete floor tile, worn concrete floor tile, scorched concrete floor tile. row 2: straight arena wall block, corner wall block, heavy metal entrance door/gate with red warning accent, central spawn floor marker. row 3: reinforced wooden crate, explosive red barrel, barricade wall segment for player placement, placed barrel variant. row 4: small floor crack decal, small scorch decal, hazard floor arrow marker, compact danger marker.
Avoid: no characters, no weapons held by people, no UI text, no numbers, no letters, no signature, no detached random fragments, no magenta inside the assets, no cast shadows.
`

  await mkdir(dirname(sourcePromptPath), { recursive: true })
  await sharp(sourcePath).metadata()
  await writeFile(sourcePromptPath, prompt)
}
