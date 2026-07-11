#!/usr/bin/env node

import { spawnSync } from 'node:child_process'
import { readFile, rm } from 'node:fs/promises'
import { createServer as createHttpServer } from 'node:http'
import { createServer as createNetServer } from 'node:net'
import { extname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const host = '127.0.0.1'
const root = fileURLToPath(new URL('../', import.meta.url))
const sandboxRoot = resolve(root, 'scripts/test-env')
const runtimeOutput = resolve(root, 'tmp/test-env/game-runtime')
const assetsRoot = resolve(root, 'public/assets')
const wasmInput = resolve(root, 'game-bevy/target/wasm32-unknown-unknown/release/block_and_horde_game_bevy.wasm')

console.log('Building the dev-harness game runtime…')
run('cargo', [
  'build',
  '--manifest-path',
  'game-bevy/Cargo.toml',
  '--target',
  'wasm32-unknown-unknown',
  '--release',
  '--features',
  'dev-harness',
])
await rm(runtimeOutput, { force: true, recursive: true })
run('wasm-bindgen', [
  wasmInput,
  '--target',
  'web',
  '--out-dir',
  runtimeOutput,
  '--out-name',
  'block_and_horde_game',
  '--no-typescript',
])

const port = await findOpenPort(Number(process.env.BLOCK_AND_HORDE_TEST_ENV_PORT ?? 4280))
const server = createHttpServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url ?? '/', `http://${host}`).pathname)
    const filePath = routeFile(pathname)
    if (!filePath) {
      response.writeHead(404).end('Not found.')
      return
    }
    const content = await readFile(filePath)
    response.writeHead(200, { 'content-type': contentType(filePath) })
    response.end(content)
  } catch (error) {
    response.writeHead(500).end(error instanceof Error ? error.message : 'Sandbox server failed.')
  }
})
await new Promise((resolveListening, reject) => {
  server.once('error', reject)
  server.listen(port, host, resolveListening)
})
console.log(`Sandbox running at http://${host}:${port}`)
console.log('Optional query parameters: ?seed=<number>&players=<1-16>')

function routeFile(pathname) {
  if (pathname === '/') return resolve(sandboxRoot, 'sandbox.html')
  if (pathname === '/sandbox.js') return resolve(sandboxRoot, 'sandbox.js')
  for (const [prefix, directory] of [
    ['/game-runtime/', runtimeOutput],
    ['/assets/', assetsRoot],
  ]) {
    if (pathname.startsWith(prefix)) {
      const filePath = resolve(directory, pathname.slice(prefix.length))
      return filePath.startsWith(directory) ? filePath : undefined
    }
  }
  return undefined
}

function contentType(filePath) {
  return ({
    '.css': 'text/css; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.wasm': 'application/wasm',
  })[extname(filePath)] ?? 'application/octet-stream'
}

async function findOpenPort(start) {
  for (let candidate = start; candidate < start + 100; candidate += 1) {
    if (await canListen(candidate)) return candidate
  }
  throw new Error('No open port is available for the sandbox.')
}

function canListen(portCandidate) {
  return new Promise((resolvePort) => {
    const probe = createNetServer()
    probe.once('error', () => resolvePort(false))
    probe.once('listening', () => probe.close(() => resolvePort(true)))
    probe.listen(portCandidate, host)
  })
}

function run(command, args) {
  const result = spawnSync(command, args, { cwd: root, encoding: 'utf8', stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed with status ${result.status}.`)
  }
}
