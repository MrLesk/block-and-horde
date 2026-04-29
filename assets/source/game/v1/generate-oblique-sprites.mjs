import { spawnSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = fileURLToPath(new URL('../../../..', import.meta.url))
const sourceRoot = join(repoRoot, 'assets/source/game/v1/oblique')
const publicRoot = join(repoRoot, 'public/assets/game/v1')

function svg(label, body) {
  const content = body
    .trim()
    .split('\n')
    .map(line => `    ${line.trimEnd()}`)
    .join('\n')

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="${label}" shape-rendering="geometricPrecision">
  <g stroke-linejoin="round" stroke-linecap="round">
${content}
  </g>
</svg>
`
}

function player(label, suit, accent, visor, skin) {
  return svg(label, `
    <ellipse cx="31.5" cy="53" rx="15.5" ry="4.8" fill="#020507" fill-opacity="0.24"/>
    <path d="M23 45h9v10h-9z" fill="#0b1014" stroke="#050608" stroke-width="2"/>
    <path d="M35 44h9v10h-9z" fill="#0b1014" stroke="#050608" stroke-width="2"/>
    <path d="M19 26l11-7 15 5 7 12-8 13-20 2-9-10z" fill="${suit}" stroke="#050608" stroke-width="3"/>
    <path d="M30 19l15 5 7 12-10-3-14-5z" fill="${accent}" fill-opacity="0.86"/>
    <path d="M24 33l19-1-2 13-17 2z" fill="#10171c" fill-opacity="0.78"/>
    <path d="M22 18l11-6 12 4 3 9-11 7-13-4z" fill="${skin}" stroke="#050608" stroke-width="3"/>
    <path d="M31 13l14 4 3 8-12-3-13 5-1-8z" fill="#161b20"/>
    <path d="M33 24l14 3" stroke="${visor}" stroke-width="4"/>
    <path d="M44 31l13 1 4 4-4 5-14-2z" fill="#161b20" stroke="#050608" stroke-width="3"/>
    <path d="M56 31l6 3v6l-6 1z" fill="#dce8ea"/>
    <path d="M17 32l-7 4 2 7 7 2" stroke="${accent}" stroke-width="5"/>
  `)
}

function zombie(label, body, top, shadow, eye) {
  return svg(label, `
    <ellipse cx="31" cy="53" rx="14" ry="4.3" fill="#020507" fill-opacity="0.22"/>
    <path d="M20 45h8v9h-8zM36 45h8v9h-8z" fill="${shadow}" stroke="#182315" stroke-width="2"/>
    <path d="M17 27l12-7 16 4 7 11-8 13-21 3-10-10z" fill="${body}" stroke="#142311" stroke-width="3"/>
    <path d="M29 20l16 4 7 11-14-4-18 3z" fill="${top}" fill-opacity="0.82"/>
    <path d="M22 17l11-7 13 5 3 9-11 7-14-4z" fill="${top}" stroke="#142311" stroke-width="3"/>
    <path d="M35 24l11 2" stroke="${eye}" stroke-width="4"/>
    <path d="M16 34l-8 5M47 34l10 4" stroke="${body}" stroke-width="6"/>
    <path d="M8 39l-4 3M57 38l4 2" stroke="${shadow}" stroke-width="4"/>
    <path d="M27 38l6 2 5-3" stroke="#1c2b17" stroke-width="3" fill="none"/>
  `)
}

function crate() {
  return svg('Oblique breakable crate', `
    <ellipse cx="32" cy="51" rx="17" ry="4.5" fill="#020507" fill-opacity="0.2"/>
    <path d="M17 26l15-10 15 8-15 10z" fill="#c58b4d" stroke="#4c2d18" stroke-width="3"/>
    <path d="M17 26l15 8v18l-15-9z" fill="#8c5a32" stroke="#4c2d18" stroke-width="3"/>
    <path d="M32 34l15-10v18L32 52z" fill="#a66b38" stroke="#4c2d18" stroke-width="3"/>
    <path d="M20 31l24 14M44 29L22 45" stroke="#4c2d18" stroke-width="4"/>
    <path d="M24 22l15 8M32 17v16" stroke="#f0b568" stroke-width="3"/>
  `)
}

function barrel() {
  return svg('Oblique explosive barrel', `
    <ellipse cx="32" cy="52" rx="14" ry="4" fill="#020507" fill-opacity="0.22"/>
    <path d="M18 22h28v25c0 5-28 5-28 0z" fill="#8f1821" stroke="#3a0b0f" stroke-width="3"/>
    <ellipse cx="32" cy="22" rx="14" ry="7" fill="#c93032" stroke="#3a0b0f" stroke-width="3"/>
    <path d="M20 28h24v7H20z" fill="#e24735"/>
    <path d="M20 38h24v7H20z" fill="#5b1117"/>
    <path d="M27 30l5-8 6 8z" fill="#ffcf58" stroke="#3a0b0f" stroke-width="2"/>
    <path d="M34 16c6 1 10 3 12 6" stroke="#ff7b62" stroke-width="3"/>
  `)
}

function debris() {
  return svg('Oblique wood and metal debris', `
    <ellipse cx="31" cy="51" rx="14" ry="4" fill="#020507" fill-opacity="0.16"/>
    <path d="M15 36l13-7 7 5-12 8z" fill="#a86f3f" stroke="#4c2d18" stroke-width="3"/>
    <path d="M36 26l12 6-3 9-13-5z" fill="#6e4a2e" stroke="#332012" stroke-width="3"/>
    <path d="M22 43l22 4" stroke="#d29a5b" stroke-width="4"/>
    <path d="M38 31l7-10" stroke="#262f33" stroke-width="4"/>
  `)
}

function pickup(label, body, icon) {
  return svg(label, `
    <ellipse cx="32" cy="51" rx="12" ry="3.8" fill="#020507" fill-opacity="0.17"/>
    <path d="M20 29l12-7 12 7-12 7z" fill="${body}" fill-opacity="0.96" stroke="#081015" stroke-width="3"/>
    <path d="M20 29l12 7v14l-12-7z" fill="${body}" fill-opacity="0.68" stroke="#081015" stroke-width="3"/>
    <path d="M32 36l12-7v14L32 50z" fill="${body}" fill-opacity="0.8" stroke="#081015" stroke-width="3"/>
    ${icon}
  `)
}

function projectile(label, body) {
  return svg(label, `
    <ellipse cx="31" cy="48" rx="10" ry="2.8" fill="#020507" fill-opacity="0.12"/>
    ${body}
  `)
}

const assets = [
  {
    category: 'characters',
    name: 'player-host',
    svg: player('Player 1 oblique survivor', '#17242b', '#2fd3b6', '#67d8ff', '#f0c9a1'),
  },
  {
    category: 'characters',
    name: 'player-guest',
    svg: player('Player 2 oblique survivor', '#261b2c', '#f0b64d', '#ff6f8f', '#e0c6aa'),
  },
  {
    category: 'characters',
    name: 'enemy-zombie',
    svg: zombie('Oblique zombie', '#5f9f4d', '#7abe61', '#2d4427', '#ff6e5d'),
  },
  {
    category: 'characters',
    name: 'enemy-brute',
    svg: zombie('Oblique brute zombie', '#4d7151', '#84a96d', '#263a2b', '#ffad5d'),
  },
  { category: 'breakables', name: 'crate', svg: crate() },
  { category: 'breakables', name: 'barrel', svg: barrel() },
  { category: 'breakables', name: 'debris', svg: debris() },
  {
    category: 'pickups',
    name: 'health',
    svg: pickup('Oblique health pickup', '#dff3ed', '<path d="M32 28v17M24 36h16" stroke="#e24735" stroke-width="5"/>'),
  },
  {
    category: 'pickups',
    name: 'ammo',
    svg: pickup('Oblique ammo pickup', '#e9c16d', '<path d="M25 38h14M27 32h10M29 44h6" stroke="#3d2a16" stroke-width="4"/>'),
  },
  {
    category: 'pickups',
    name: 'shotgun',
    svg: pickup('Oblique shotgun pickup', '#8aa3a7', '<path d="M23 39l20-8M26 44l19-8" stroke="#172025" stroke-width="4"/>'),
  },
  {
    category: 'pickups',
    name: 'grenades',
    svg: pickup('Oblique grenade pickup', '#77a95d', '<circle cx="32" cy="38" r="7" fill="#1f3124" stroke="#081015" stroke-width="3"/><path d="M30 29h8" stroke="#dbe1b6" stroke-width="3"/>'),
  },
  {
    category: 'projectiles',
    name: 'pistol-round',
    svg: projectile('Oblique pistol round', '<path d="M15 32l27-7 10 4-9 8-27 5z" fill="#f2c66b" stroke="#5a3316" stroke-width="3"/><path d="M42 25l10 4-9 8" fill="#fff0a4"/><path d="M9 41l10-2" stroke="#ffefad" stroke-width="3"/>'),
  },
  {
    category: 'projectiles',
    name: 'shotgun-pellet',
    svg: projectile('Oblique shotgun pellet', '<path d="M24 34l11-5 8 3-7 6-12 2z" fill="#e8d7b2" stroke="#5a3316" stroke-width="3"/><path d="M15 41l8-2" stroke="#ffefad" stroke-width="3"/>'),
  },
  {
    category: 'projectiles',
    name: 'grenade',
    svg: projectile('Oblique grenade projectile', '<circle cx="33" cy="33" r="12" fill="#31443b" stroke="#101817" stroke-width="3"/><path d="M27 24l14 18M43 27L25 39" stroke="#17241f" stroke-width="3"/><path d="M31 18h11l3 6" stroke="#d7d0a2" stroke-width="4"/><path d="M45 17l7-5" stroke="#ffcf58" stroke-width="3"/>'),
  },
  {
    category: 'effects',
    name: 'explosion-core',
    svg: svg('Oblique explosion core', `
    <path d="M32 7l5 16 14-9-8 16 17 1-16 7 11 13-17-5-6 14-6-14-17 5 11-13-16-7 17-1-8-16 14 9z" fill="#ffcf58"/>
    <path d="M32 16l4 12 11-5-6 11 11 3-12 4 5 11-12-5-9 9 2-13-12-4 12-4-5-12 11 5z" fill="#ff6f35"/>
    <circle cx="32" cy="35" r="9" fill="#fff2a8"/>
  `),
  },
  {
    category: 'effects',
    name: 'hit-spark',
    svg: svg('Oblique hit spark', `
    <path d="M31 12l5 16 17-5-14 12 12 13-17-7-9 13 2-16-16-3 16-6z" fill="#fff2a8"/>
    <path d="M32 24l3 8 8-2-7 6 5 7-8-4-6 6 1-8-8-2 8-3z" fill="#ff7a68"/>
  `),
  },
  {
    category: 'effects',
    name: 'ground-shadow',
    svg: svg('Soft oblique ground shadow', '<ellipse cx="32" cy="34" rx="25" ry="9" fill="#000000" fill-opacity="0.58"/>'),
  },
  {
    category: 'ui',
    name: 'aim-reticle',
    svg: svg('Weapon aim reticle', `
    <circle cx="32" cy="32" r="5" fill="none" stroke="#67d8ff" stroke-width="2"/>
    <path d="M32 8v14M32 42v14M8 32h14M42 32h14" stroke="#67d8ff" stroke-width="3"/>
    <path d="M28 32h8M32 28v8" stroke="#ff6f62" stroke-width="2"/>
  `),
  },
  {
    category: 'ui',
    name: 'downed-marker',
    svg: svg('Downed player marker', '<path d="M22 18l20 28M42 18L22 46" stroke="#ff6f62" stroke-width="7"/><path d="M22 18l20 28M42 18L22 46" stroke="#15191e" stroke-width="3"/>'),
  },
  {
    category: 'ui',
    name: 'interact-marker',
    svg: svg('Interaction marker', '<path d="M32 8l7 17 17 7-17 7-7 17-7-17-17-7 17-7z" fill="#2fd3b6" fill-opacity="0.7" stroke="#092522" stroke-width="4"/><path d="M32 19v26M19 32h26" stroke="#eafff9" stroke-width="5"/>'),
  },
  {
    category: 'ui',
    name: 'wave-marker',
    svg: svg('Wave ring marker', '<circle cx="32" cy="32" r="22" fill="none" stroke="#67d8ff" stroke-width="4" stroke-opacity="0.74"/><circle cx="32" cy="32" r="9" fill="none" stroke="#ffb45c" stroke-width="3" stroke-opacity="0.66"/>'),
  },
  {
    category: 'arena',
    name: 'floor-tile',
    raster: false,
    svg: svg('Oblique concrete arena floor', `
    <rect x="0" y="0" width="64" height="64" fill="#263335"/>
    <path d="M0 0h64v64H0z" fill="#1b2527" fill-opacity="0.28"/>
    <path d="M0 32h64M32 0v64" stroke="#334043" stroke-width="2" stroke-opacity="0.34"/>
    <path d="M10 14h15M40 45h14M9 52h7M45 16h8" stroke="#516064" stroke-width="2" stroke-opacity="0.22"/>
  `),
  },
  {
    category: 'arena',
    name: 'wall-block',
    raster: false,
    svg: svg('Oblique arena wall block', `
    <path d="M8 23l24-13 24 12-24 14z" fill="#647075" stroke="#1c2528" stroke-width="3"/>
    <path d="M8 23l24 13v18L8 41z" fill="#303c40" stroke="#1c2528" stroke-width="3"/>
    <path d="M32 36l24-14v18L32 54z" fill="#253136" stroke="#1c2528" stroke-width="3"/>
    <path d="M18 28l24-13M19 43l23 11" stroke="#6f7a7e" stroke-width="2" stroke-opacity="0.38"/>
  `),
  },
  {
    category: 'arena',
    name: 'spawn-marker',
    raster: false,
    svg: svg('Oblique spawn marker', '<path d="M32 8l18 11v25L32 56 14 44V19z" fill="#173d3a" fill-opacity="0.45" stroke="#2fd3b6" stroke-width="5"/><path d="M32 17v30M17 32h30" stroke="#d7fff6" stroke-width="5"/>'),
  },
  {
    category: 'arena',
    name: 'entrance-marker',
    raster: false,
    svg: svg('Oblique entrance arrow marker', '<path d="M8 18h31l17 14-17 14H8z" fill="#341c1b" stroke="#141010" stroke-width="4"/><path d="M16 32h27M34 21l11 11-11 11" stroke="#ff675c" stroke-width="6"/>'),
  },
]

for (const asset of assets) {
  const sourceSvgPath = join(sourceRoot, asset.category, `${asset.name}.svg`)
  const publicSvgPath = join(publicRoot, asset.category, `${asset.name}.svg`)

  await mkdir(dirname(sourceSvgPath), { recursive: true })
  await mkdir(dirname(publicSvgPath), { recursive: true })
  await writeFile(sourceSvgPath, asset.svg)
  await writeFile(publicSvgPath, asset.svg)

  if (asset.raster === false) {
    continue
  }

  const pngPath = join(publicRoot, asset.category, `${asset.name}.png`)
  const result = spawnSync('rsvg-convert', [
    '--width',
    '64',
    '--height',
    '64',
    '--output',
    pngPath,
    publicSvgPath,
  ], { encoding: 'utf8' })

  if (result.status !== 0) {
    throw new Error(`rsvg-convert failed for ${publicSvgPath}: ${result.stderr || result.error?.message || 'unknown error'}`)
  }
}
