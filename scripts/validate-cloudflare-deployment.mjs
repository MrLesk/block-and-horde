#!/usr/bin/env node

import { readdir, readFile } from 'node:fs/promises'

const root = new URL('../', import.meta.url)
const wranglerConfigUrl = new URL('.output/server/wrangler.json', root)

const wranglerConfig = JSON.parse(await readFile(wranglerConfigUrl, 'utf8'))
const nuxtConfig = await readProjectFile('nuxt.config.ts')
const serverCloudflareFiles = await readFilesUnder(new URL('server/cloudflare/', root))

assert(wranglerConfig.name === 'block-and-horde', 'Worker name must be block-and-horde.')
assert(wranglerConfig.main === 'index.mjs', 'Generated Worker entry must be index.mjs.')
assert(wranglerConfig.compatibility_date === '2026-04-24', 'Worker compatibility date must match docs/setup.md.')
assert(
  Array.isArray(wranglerConfig.compatibility_flags)
  && wranglerConfig.compatibility_flags.includes('nodejs_compat'),
  'Worker compatibility flags must include nodejs_compat.',
)
assert(
  wranglerConfig.assets?.binding === 'ASSETS'
  && wranglerConfig.assets?.directory === '../public',
  'Worker assets must be bound from the generated public output.',
)
assert(!Object.hasOwn(wranglerConfig, 'pages_build_output_dir'), 'Cloudflare Pages output must not be configured.')
assert(!Object.hasOwn(wranglerConfig, 'site'), 'Workers Sites must not be configured.')

const durableObjectBinding = wranglerConfig.durable_objects?.bindings?.find(
  binding => binding.name === 'ROOM_SIGNALING',
)
assert(durableObjectBinding?.class_name === 'RoomSignalingDurableObject', 'ROOM_SIGNALING Durable Object binding is required.')

const migration = wranglerConfig.migrations?.find(migration => migration.tag === 'v1_room_signaling')
assert(
  migration?.new_sqlite_classes?.includes('RoomSignalingDurableObject'),
  'RoomSignalingDurableObject SQLite migration is required.',
)

assert(nuxtConfig.includes("preset: 'cloudflare_module'"), 'Nuxt must build with the cloudflare_module preset.')
assert(
  nuxtConfig.includes("entry: isLocalNuxtDevOrigin ? undefined : 'cloudflare/signaling/worker-entry.ts'"),
  'Nuxt must use the signaling Worker entry outside local Nuxt dev origin mode.',
)
assert(
  nuxtConfig.includes("process.env.BLOCK_AND_HORDE_NUXT_DEV_ORIGIN === '1'"),
  'Nuxt local dev origin mode must be explicit.',
)

for (const [path, content] of serverCloudflareFiles) {
  assert(!content.includes('app/game/simulation'), `${path} must not import gameplay simulation.`)
  assert(!content.includes('~/game/simulation'), `${path} must not import gameplay simulation.`)
}

console.log('Cloudflare Workers deployment config verified.')

async function readProjectFile(path) {
  return readFile(new URL(path, root), 'utf8')
}

async function readFilesUnder(directoryUrl) {
  const entries = await readdir(directoryUrl, { withFileTypes: true })
  const files = []

  for (const entry of entries) {
    const entryUrl = new URL(entry.name, directoryUrl)
    if (entry.isDirectory()) {
      files.push(...await readFilesUnder(new URL(`${entry.name}/`, directoryUrl)))
      continue
    }
    files.push([
      entryUrl.pathname.slice(root.pathname.length),
      await readFile(entryUrl, 'utf8'),
    ])
  }

  return files
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}
