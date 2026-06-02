import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const repoRoot = fileURLToPath(new URL('../../../..', import.meta.url))
const arenaRoot = join(repoRoot, 'public/assets/game/v1/arena')
const baseTile = join(arenaRoot, 'floor-tile.png')

await mkdir(arenaRoot, { recursive: true })

await terrainVariant('floor-tile-cracked.png', {
  brightness: 0.98,
  saturation: 0.92,
  overlays: [crackOverlay()],
})
await terrainVariant('floor-tile-scorched.png', {
  brightness: 0.94,
  saturation: 0.84,
  overlays: [stainOverlay()],
})
await terrainVariant('floor-tile-worn.png', {
  brightness: 0.95,
  saturation: 0.88,
  overlays: [wearOverlay()],
})

async function terrainVariant(name, options) {
  const overlays = await Promise.all(options.overlays.map(async svg => ({
    input: await sharp(Buffer.from(svg)).ensureAlpha().png().toBuffer(),
    blend: 'over',
  })))

  await sharp(baseTile)
    .ensureAlpha()
    .modulate({
      brightness: options.brightness,
      saturation: options.saturation,
    })
    .composite(overlays)
    .png()
    .toFile(join(arenaRoot, name))
}

function crackOverlay() {
  return svg(`
    <path d="M8 17l11 6 8-3 8 7 18 4" fill="none" stroke="#101719" stroke-width="2.1" stroke-opacity="0.42" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M27 20l-4 9M35 27l-5 6M45 31l4 8" fill="none" stroke="#879193" stroke-width="1.2" stroke-opacity="0.18" stroke-linecap="round"/>
  `)
}

function stainOverlay() {
  return svg(`
    <ellipse cx="27" cy="34" rx="17" ry="11" fill="#2f1e1c" fill-opacity="0.22" transform="rotate(-10 27 34)"/>
    <ellipse cx="34" cy="29" rx="9" ry="6" fill="#111717" fill-opacity="0.18"/>
    <path d="M6 51h17M43 13h12" stroke="#544d45" stroke-width="2" stroke-opacity="0.2" stroke-linecap="round"/>
  `)
}

function wearOverlay() {
  return svg(`
    <path d="M0 31h64M31 0v64" stroke="#0e1415" stroke-width="2" stroke-opacity="0.16"/>
    <path d="M12 13h16M9 49h9M41 44h14M41 17h8" stroke="#8a9391" stroke-width="2" stroke-opacity="0.24" stroke-linecap="round"/>
    <path d="M18 37l9-4 7 5" fill="none" stroke="#151e20" stroke-width="1.8" stroke-opacity="0.28" stroke-linecap="round" stroke-linejoin="round"/>
  `)
}

function svg(content) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">${content}</svg>`
}
