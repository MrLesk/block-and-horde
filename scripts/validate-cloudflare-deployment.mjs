#!/usr/bin/env node

import { access, readFile } from 'node:fs/promises'

const root = new URL('../', import.meta.url)
const wranglerConfig = JSON.parse(await readFile(new URL('.output/server/wrangler.json', root), 'utf8'))
const nuxtConfig = await readFile(new URL('nuxt.config.ts', root), 'utf8')
const signalingRoute = await readFile(new URL('server/api/signaling.get.ts', root), 'utf8')

assert(wranglerConfig.name === 'block-and-horde', 'Worker name must be block-and-horde.')
assert(wranglerConfig.main === 'index.mjs', 'Generated Worker entry must be index.mjs.')
assert(wranglerConfig.compatibility_date === '2026-04-24', 'Worker compatibility date is incorrect.')
assert(wranglerConfig.compatibility_flags?.includes('nodejs_compat'), 'nodejs_compat is required.')
assert(wranglerConfig.assets?.binding === 'ASSETS', 'Static assets binding is required.')
assert(wranglerConfig.assets?.directory === '../public', 'Generated public output must back static assets.')
assert(
  wranglerConfig.assets?.not_found_handling === 'single-page-application',
  'Static assets must provide the browser-shell route fallback.',
)
assert(
  JSON.stringify(wranglerConfig.assets?.run_worker_first) === JSON.stringify(['/api/signaling']),
  'Only /api/signaling may run Worker code before static assets.',
)
assert(!wranglerConfig.durable_objects, 'The obsolete signaling Durable Object must not remain in the foundation.')
assert(!wranglerConfig.migrations, 'The obsolete signaling migration must not remain in the foundation.')
assert(nuxtConfig.includes('ssr: false'), 'Nuxt must emit the static browser shell.')
assert(nuxtConfig.includes("preset: 'cloudflare_module'"), 'Nuxt must use the Cloudflare module preset.')
assert(signalingRoute.includes("outcome: 'signaling-unavailable'"), 'The foundation signaling route must be unavailable.')

await access(new URL('.output/public/index.html', root))

console.log('Cloudflare foundation deployment config verified.')

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}
