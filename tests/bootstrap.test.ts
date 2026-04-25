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
    expect(packageJson.dependencies['pixi.js']).toBe('8.18.1')
    expect(packageJson.dependencies['@dimforge/rapier2d-compat']).toBe('0.19.3')
    expect(packageJson.devDependencies.wrangler).toBe('4.85.0')
  })

  it('defines the Cloudflare Worker deployment commands', async () => {
    const packageJson = JSON.parse(
      await readFile(new URL('../package.json', import.meta.url), 'utf8'),
    )

    expect(packageJson.scripts['build:cloudflare']).toBe('nuxt build --preset=cloudflare_module')
    expect(packageJson.scripts['validate:cloudflare']).toContain('bun run validate:cloudflare-config')
    expect(packageJson.scripts['validate:cloudflare']).toContain('wrangler deploy --cwd .output --dry-run')
    expect(packageJson.scripts['deploy:cloudflare']).toContain('wrangler deploy --cwd .output')
    expect(packageJson.scripts['smoke:worker']).toBe('bun run build:cloudflare && bun scripts/smoke-cloudflare-worker.mjs')
  })

  it('keeps the game route as a client-only placeholder', async () => {
    const config = await readFile(new URL('../nuxt.config.ts', import.meta.url), 'utf8')
    const page = await readFile(new URL('../app/pages/game.vue', import.meta.url), 'utf8')

    expect(config).toContain("'/game': { ssr: false }")
    expect(page).toContain('<ClientOnly>')
  })
})
