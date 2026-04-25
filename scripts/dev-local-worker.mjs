#!/usr/bin/env node

import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'

const root = new URL('../', import.meta.url)
const nuxtPort = Number(process.env.BLOCK_AND_HORDE_NUXT_DEV_PORT ?? 3000)
const workerPort = Number(process.env.BLOCK_AND_HORDE_DEV_PORT ?? 8787)
const nuxtOrigin = `http://127.0.0.1:${nuxtPort}`
const workerOrigin = `http://127.0.0.1:${workerPort}`
const children = new Set()
let stopping = false

if (!Number.isInteger(nuxtPort) || nuxtPort <= 0 || !Number.isInteger(workerPort) || workerPort <= 0) {
  console.error('BLOCK_AND_HORDE_NUXT_DEV_PORT and BLOCK_AND_HORDE_DEV_PORT must be positive integer ports.')
  process.exit(1)
}

const nuxt = start('nuxt', ['x', 'nuxt', 'dev', '--host', '127.0.0.1', '--port', String(nuxtPort)], {
  BLOCK_AND_HORDE_NUXT_DEV_ORIGIN: '1',
})

try {
  await waitForHttp(nuxtOrigin, () => nuxt.exitCode !== null)
  start('worker', [
    'x',
    'wrangler',
    'dev',
    '--config',
    'wrangler.dev.jsonc',
    '--local',
    '--ip',
    '127.0.0.1',
    '--port',
    String(workerPort),
    '--var',
    `BLOCK_AND_HORDE_NUXT_DEV_ORIGIN:${nuxtOrigin}`,
    '--show-interactive-dev-session=false',
  ])
  console.log(`dev ready: ${workerOrigin}`)
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  stopAll()
  process.exitCode = 1
}

process.on('SIGINT', () => {
  stopAll()
})
process.on('SIGTERM', () => {
  stopAll()
})

function start(label, args, extraEnv = {}) {
  const child = spawn('bun', args, {
    cwd: root,
    env: {
      ...process.env,
      ...extraEnv,
      NO_COLOR: '1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  children.add(child)
  child.stdout.on('data', chunk => writeLines(label, chunk))
  child.stderr.on('data', chunk => writeLines(label, chunk))
  child.once('exit', (code, signal) => {
    children.delete(child)
    if (!stopping) {
      console.error(`${label} exited${signal ? ` from ${signal}` : ` with code ${code}`}.`)
      stopAll()
      process.exitCode = code ?? 1
    }
  })

  return child
}

async function waitForHttp(origin, shouldStop) {
  for (let attempt = 0; attempt < 240; attempt += 1) {
    if (shouldStop()) {
      throw new Error('Nuxt dev server exited before it became reachable.')
    }
    try {
      const response = await fetch(origin)
      if (response.status < 500) {
        return
      }
    } catch {
      // Nuxt is still starting; keep polling.
    }
    await delay(250)
  }

  throw new Error(`Timed out waiting for Nuxt dev at ${origin}.`)
}

function stopAll() {
  stopping = true
  for (const child of children) {
    child.kill('SIGTERM')
  }
}

function writeLines(label, chunk) {
  for (const line of String(chunk).split(/\r?\n/)) {
    if (line.trim() !== '') {
      console.log(`[${label}] ${line}`)
    }
  }
}
