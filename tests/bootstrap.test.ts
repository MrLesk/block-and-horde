import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'

describe('bootstrap project shape', () => {
  it('pins the canonical runtime packages', async () => {
    const packageJson = JSON.parse(
      await readFile(new URL('../package.json', import.meta.url), 'utf8'),
    )

    expect(packageJson.packageManager).toBe('bun@1.3.11')
    expect(packageJson.engines.bun).toBe('>=1.3.11')
    expect(packageJson.dependencies.nuxt).toBe('4.4.2')
    expect(packageJson.dependencies.vue).toBe('3.5.33')
    expect(packageJson.devDependencies.tailwindcss).toBe('4.2.4')
    expect(packageJson.dependencies['pixi.js']).toBeUndefined()
    expect(packageJson.dependencies.three).toBeUndefined()
    expect(packageJson.dependencies.nipplejs).toBe('^1.0.2')
    expect(packageJson.dependencies['@dimforge/rapier2d-compat']).toBeUndefined()
    expect(packageJson.devDependencies['@types/three']).toBeUndefined()
    expect(packageJson.devDependencies['@cloudflare/workers-types']).toBe('4.20260424.1')
    expect(packageJson.devDependencies.wrangler).toBe('4.85.0')
  })

  it('defines the Cloudflare Worker deployment commands', async () => {
    const packageJson = JSON.parse(
      await readFile(new URL('../package.json', import.meta.url), 'utf8'),
    )

    expect(packageJson.scripts.dev).toBe('bun scripts/dev-local-worker.mjs')
    expect(packageJson.scripts['build:game-bevy']).toBe('bun scripts/build-game-bevy.mjs')
    expect(packageJson.scripts['build:cloudflare']).toBe('bun run build:game-bevy && nuxt build --preset=cloudflare_module')
    expect(packageJson.scripts['validate:full']).toContain('bun run validate:multi-client')
    expect(packageJson.scripts['validate:multi-client:latency']).toBe('bun scripts/multi-client-smoke.mjs --network-profile wan --timeout 90000')
    expect(packageJson.scripts['validate:room-scale']).toContain('online fighter load')
    expect(packageJson.scripts['validate:cloudflare']).toContain('bun run validate:cloudflare-config')
    expect(packageJson.scripts['validate:cloudflare']).toContain('wrangler deploy --cwd .output --dry-run')
    expect(packageJson.scripts['deploy:cloudflare']).toContain('wrangler deploy --cwd .output')
    expect(packageJson.scripts['smoke:worker']).toBe('bun run build:cloudflare && bun scripts/smoke-cloudflare-worker.mjs')
  })

  it('defines the local Worker dev proxy with room signaling bindings', async () => {
    const config = JSON.parse(
      await readFile(new URL('../wrangler.dev.jsonc', import.meta.url), 'utf8'),
    )

    expect(config.main).toBe('./server/cloudflare/dev/worker-entry.ts')
    expect(config.tsconfig).toBe('./tsconfig.worker.json')
    expect(config.durable_objects.bindings).toContainEqual({
      name: 'ROOM_SIGNALING',
      class_name: 'RoomSignalingDurableObject',
    })
    expect(config.vars.BLOCK_AND_HORDE_NUXT_DEV_ORIGIN).toBe('http://127.0.0.1:3000')
  })

  it('keeps Worker TypeScript config independent from Nuxt generated state', async () => {
    const workerTsconfig = JSON.parse(
      await readFile(new URL('../tsconfig.worker.json', import.meta.url), 'utf8'),
    )

    expect(workerTsconfig.extends).toBeUndefined()
    expect(workerTsconfig.compilerOptions.types).toEqual(['@cloudflare/workers-types'])
    expect(workerTsconfig.include).toEqual(['server/cloudflare/dev/**/*.ts'])
  })

  it('keeps the game route as a client-only placeholder', async () => {
    const config = await readFile(new URL('../nuxt.config.ts', import.meta.url), 'utf8')
    const page = await readFile(new URL('../app/pages/game.vue', import.meta.url), 'utf8')

    expect(config).toContain("'/game': { ssr: false }")
    expect(page).toContain('<ClientOnly>')
  })
})
