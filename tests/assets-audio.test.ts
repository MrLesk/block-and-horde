import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'

import sharp from 'sharp'
import { describe, expect, it, vi } from 'vitest'

import { PresentationAudio } from '../app/game/runtime/audio'
import { weaponIds } from '../app/game/runtime/contracts'
import { weaponIcon } from '../app/game/runtime/hud'

const root = process.cwd()
const manifestPath = join(root, 'public/assets/game/v1/manifest.json')

describe('production asset contract', () => {
  it('registers every canonical tool, spitter direction, projectile, and presentation sound', async () => {
    const sourceRecord = await readFile(
      join(root, 'assets/source/game/v1/generated/task-107.5/prompt-and-attribution.md'),
      'utf8',
    )
    expect(sourceRecord).toMatch(/project-owned generated\s+artwork/)
    expect(sourceRecord).toMatch(/No third-party game assets/)
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
    const assets = manifest.bundles.flatMap((bundle: { assets: Array<{ alias: string | string[], src: string }> }) => bundle.assets)
    const aliases = new Set(assets.flatMap((asset: { alias: string | string[] }) => (
      Array.isArray(asset.alias) ? asset.alias : [asset.alias]
    )))

    expect(weaponIds.map(weaponIcon)).toEqual([
      '/assets/game/v1/weapons/sidearm.png',
      '/assets/game/v1/weapons/scattergun.png',
      '/assets/game/v1/weapons/grenade-tool.png',
      '/assets/game/v1/weapons/repeater.png',
      '/assets/game/v1/weapons/barricade.png',
      '/assets/game/v1/weapons/volatile-drum.png',
      '/assets/game/v1/weapons/trip-charge.png',
      '/assets/game/v1/weapons/bolt-driver.png',
      '/assets/game/v1/weapons/remote-charge.png',
      '/assets/game/v1/weapons/breach-launcher.png',
    ])
    expect([...aliases]).toEqual(expect.arrayContaining([
      'enemy.spitter',
      ...['east', 'southeast', 'south', 'southwest', 'west', 'northwest', 'north', 'northeast']
        .map(direction => `enemy.spitter.${direction}`),
      'weapon.sidearm', 'weapon.scattergun', 'weapon.grenade', 'weapon.repeater',
      'weapon.barricade', 'weapon.volatile-drum', 'weapon.trip-charge',
      'weapon.bolt-driver', 'weapon.remote-charge', 'weapon.breach-launcher',
      'projectile.repeater-round', 'projectile.bolt', 'projectile.breach-round', 'projectile.spit',
      'audio.explosion', 'audio.hit', 'audio.impact', 'audio.pickup', 'audio.player-downed',
      'audio.revive', 'audio.wave-clear', 'audio.wave-start', 'audio.weapon-grenade',
      'audio.weapon-sidearm', 'audio.weapon-scattergun',
    ]))
    for (const asset of assets) {
      expect((await stat(join(root, 'public', asset.src))).size).toBeGreaterThan(0)
    }
  })

  it('exports transparent combat-scale sprites with empty corners', async () => {
    const paths = [
      ...['east', 'southeast', 'south', 'southwest', 'west', 'northwest', 'north', 'northeast']
        .map(direction => `characters/enemy-spitter-${direction}.png`),
      ...weaponIds.map(id => weaponIcon(id).replace('/assets/game/v1/', '')),
      'projectiles/repeater-round.png', 'projectiles/bolt.png',
      'projectiles/breach-round.png', 'projectiles/spit.png',
    ]
    for (const relativePath of paths) {
      const image = sharp(join(root, 'public/assets/game/v1', relativePath))
      const metadata = await image.metadata()
      expect(metadata.hasAlpha).toBe(true)
      expect([48, 64]).toContain(metadata.width)
      expect(metadata.height).toBe(metadata.width)
      const { data, info } = await image.ensureAlpha().raw().toBuffer({ resolveWithObject: true })
      const corners = [0, info.width - 1, (info.height - 1) * info.width, info.width * info.height - 1]
      expect(corners.every(pixel => data[pixel * 4 + 3] === 0)).toBe(true)
    }
  })
})

describe('presentation audio permission', () => {
  it('creates no audio until a browser gesture and then maps gameplay events to project sounds', () => {
    const created: string[] = []
    const play = vi.fn(async () => {})
    const audio = new PresentationAudio((source) => {
      created.push(source)
      return { volume: 0, play }
    })
    const gestures = new Map<string, EventListener>()
    audio.arm({
      addEventListener: (type, listener) => gestures.set(type, listener),
    })
    const output = JSON.stringify({
      publications: [],
      events: [
        { eventId: '1', hostTick: '1', kind: { type: 'weaponFire', data: { playerId: 'player-1', weaponId: 'breachLauncher', spawnedEntityIds: ['1'] } } },
        { eventId: '2', hostTick: '1', kind: { type: 'explosion', data: { sourceId: '1', ownerPlayerId: 'player-1', position: { x: 0, y: 0 }, radius: 1, damage: 1, knockback: 1, affectedIds: [] } } },
      ],
    })

    audio.present(output)
    expect(created).toHaveLength(0)
    gestures.get('pointerdown')?.(new Event('pointerdown'))
    audio.present(output)
    expect(created).toEqual([
      '/assets/game/v1/audio/weapon-grenade.wav',
      '/assets/game/v1/audio/explosion.wav',
    ])
    expect(play).toHaveBeenCalledTimes(2)
  })
})
