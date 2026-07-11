#!/usr/bin/env node

import { access, readFile, readdir, stat } from 'node:fs/promises'

const root = new URL('../', import.meta.url)
const wranglerConfig = JSON.parse(await readFile(new URL('wrangler.jsonc', root), 'utf8'))
const nuxtConfig = await readFile(new URL('nuxt.config.ts', root), 'utf8')
const worker = await readFile(new URL('server/cloudflare/worker.ts', root), 'utf8')
const signalingRoom = await readFile(new URL('server/cloudflare/signaling-room.ts', root), 'utf8')

assert(wranglerConfig.name === 'block-and-horde', 'Worker name must be block-and-horde.')
assert(wranglerConfig.main === './server/cloudflare/worker.ts', 'The project-owned Worker must be the entry.')
assert(wranglerConfig.compatibility_date === '2026-04-24', 'Worker compatibility date is incorrect.')
assert(wranglerConfig.compatibility_flags?.includes('nodejs_compat'), 'nodejs_compat is required.')
assert(wranglerConfig.assets?.binding === 'ASSETS', 'Static assets binding is required.')
assert(wranglerConfig.assets?.directory === '.output/public', 'Generated Nuxt output must back static assets.')
assert(
  wranglerConfig.assets?.not_found_handling === 'single-page-application',
  'Static assets must provide the browser-shell route fallback.',
)
assert(
  JSON.stringify(wranglerConfig.assets?.run_worker_first) === JSON.stringify(['/api/signaling']),
  'Only /api/signaling may run Worker code before static assets.',
)
assert(
  wranglerConfig.durable_objects?.bindings?.length === 1
  && wranglerConfig.durable_objects.bindings[0]?.name === 'SIGNALING_ROOMS'
  && wranglerConfig.durable_objects.bindings[0]?.class_name === 'RoomSignalingDurableObject',
  'The signaling Durable Object binding is incorrect.',
)
assert(
  wranglerConfig.migrations?.length === 1
  && wranglerConfig.migrations[0]?.tag === 'v1'
  && JSON.stringify(wranglerConfig.migrations[0]?.new_sqlite_classes)
    === JSON.stringify(['RoomSignalingDurableObject']),
  'The SQLite Durable Object migration is incorrect.',
)
assert(nuxtConfig.includes("preset: 'static'"), 'Nuxt must emit a static browser shell.')
assert(worker.includes("url.pathname !== signalingPath"), 'The Worker must isolate the signaling route.')
assert(signalingRoom.includes('this.ctx.acceptWebSocket(server)'), 'Signaling must use WebSocket hibernation.')
assert(!signalingRoom.includes('setInterval('), 'Signaling must not run an active interval.')
assert(!signalingRoom.includes('setTimeout('), 'Signaling must not keep idle rooms active with timers.')
assert(!signalingRoom.includes('control.'), 'Signaling must reject gameplay control traffic.')
assert(!signalingRoom.includes('bh-state-v1'), 'Signaling must not receive binary gameplay traffic.')
assert(!signalingRoom.includes('GameplaySnapshot'), 'Signaling must not know gameplay snapshot contracts.')
assert(!signalingRoom.includes('PlayerInput'), 'Signaling must not know gameplay input contracts.')

const publicRoot = new URL('.output/public/', root)
await access(new URL('index.html', publicRoot))
const assets = await filesWithin(publicRoot)
assert(assets.length <= 20_000, `Static package contains ${assets.length} files; Workers Free allows 20,000.`)
for (const asset of assets) {
  const details = await stat(asset)
  assert(details.size <= 25 * 1024 * 1024, `${asset.pathname} exceeds the 25 MiB static asset limit.`)
}

console.log(`Cloudflare static-first signaling package verified (${assets.length} assets).`)

async function filesWithin(directory) {
  const entries = await readdir(directory, { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    const child = new URL(entry.name, directory)
    if (entry.isDirectory()) files.push(...await filesWithin(new URL(`${entry.name}/`, directory)))
    else if (entry.isFile()) files.push(child)
  }
  return files
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
}
