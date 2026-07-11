import { access, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '..')

describe('rewrite foundation', () => {
  it('keeps one Rust crate with the canonical module boundaries and pins', async () => {
    const manifest = await projectFile('game-bevy/Cargo.toml')
    const library = await projectFile('game-bevy/src/lib.rs')

    expect(manifest).toContain('name = "block-and-horde-game-bevy"')
    expect(manifest).toContain('rust-version = "1.89"')
    expect(manifest).toContain('bevy_app = "=0.18.0"')
    expect(manifest).toContain('lightyear = { version = "=0.26.4"')
    expect(manifest).toContain('wasm-bindgen = "=0.2.121"')
    expect(library).toContain('pub mod simulation;')
    expect(library).toContain('pub mod presentation;')
    expect(library).toContain('pub mod network;')
    expect(library).toContain('pub mod web;')

    await expect(access(resolve(root, 'game-core/Cargo.toml'))).rejects.toThrow()
  })

  it('keeps the Rust MSRV consistent across operator and contributor docs', async () => {
    const references = await Promise.all([
      projectFile('README.md'),
      projectFile('DEVELOPMENT.md'),
      projectFile('docs/setup.md'),
      projectFile('docs/stack.md'),
    ])

    for (const reference of references) {
      expect(reference).toContain('1.89')
    }
  })

  it('keeps one browser runtime and one signaling Worker boundary', async () => {
    await expect(access(resolve(root, 'app/pages/game.vue'))).resolves.toBeUndefined()
    await expect(access(resolve(root, 'app/pages/lobby/host.vue'))).resolves.toBeUndefined()
    await expect(access(resolve(root, 'app/pages/invite/[roomCode].vue'))).resolves.toBeUndefined()

    await expect(access(resolve(root, 'app/game/runtime/game-runtime.ts'))).rejects.toThrow()
    await expect(access(resolve(root, 'app/game/bevy-core/generated/block_and_horde_bevy_bg.wasm'))).rejects.toThrow()
    await expect(access(resolve(root, 'server/cloudflare/worker.ts'))).resolves.toBeUndefined()
    await expect(access(resolve(root, 'server/cloudflare/signaling-room.ts'))).resolves.toBeUndefined()
    await expect(access(resolve(root, 'server/api/signaling.get.ts'))).rejects.toThrow()
    await expect(access(resolve(root, 'scripts/multi-client-smoke.mjs'))).rejects.toThrow()
  })

  it('records the canonical rates, channels, item IDs, and unsupported-network copy', async () => {
    const docs = await Promise.all([
      projectFile('docs/gameplay.md'),
      projectFile('docs/stack.md'),
      projectFile('docs/simulation.md'),
      projectFile('docs/protocol.md'),
    ]).then(files => files.join('\n'))

    for (const id of [
      'sidearm',
      'scattergun',
      'grenade',
      'repeater',
      'barricade',
      'volatileDrum',
      'tripCharge',
      'boltDriver',
      'remoteCharge',
      'breachLauncher',
    ]) {
      expect(docs).toContain(`\`${id}\``)
    }

    expect(docs).toContain('60 fixed ticks per second')
    expect(docs).toContain('20 snapshots per second')
    expect(docs).toContain('`bh-control-v1`')
    expect(docs).toContain('`bh-state-v1`')
    expect(docs).toContain("This network can't connect to the room")
  })
})

function projectFile(path: string): Promise<string> {
  return readFile(resolve(root, path), 'utf8')
}
