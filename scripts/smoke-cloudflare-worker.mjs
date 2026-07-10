#!/usr/bin/env node

import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'

const host = '127.0.0.1'
const port = Number(process.env.BLOCK_AND_HORDE_WORKER_SMOKE_PORT ?? await findOpenPort(8788))
const baseUrl = `http://${host}:${port}`
const wranglerOutput = []

const wrangler = spawn('bun', [
  'x',
  'wrangler',
  'dev',
  '--cwd',
  '.output',
  '--local',
  '--ip',
  host,
  '--port',
  String(port),
  '--log-level',
  'error',
  '--show-interactive-dev-session=false',
], {
  cwd: new URL('../', import.meta.url),
  env: { ...process.env, NO_COLOR: '1' },
  stdio: ['ignore', 'pipe', 'pipe'],
})

wrangler.stdout.on('data', chunk => wranglerOutput.push(chunk.toString()))
wrangler.stderr.on('data', chunk => wranglerOutput.push(chunk.toString()))

try {
  await waitForWorker()
  await expectStaticShell('/')
  await expectStaticShell('/game')
  await expectStaticShell('/lobby/host')
  await expectStaticShell('/invite/foundation-room')
  await expectUnavailableSignaling()
  console.log('Local Cloudflare Worker foundation smoke passed.')
} finally {
  wrangler.kill('SIGTERM')
  await Promise.race([
    onceExit(wrangler),
    delay(2_000).then(() => wrangler.kill('SIGKILL')),
  ])
}

async function expectStaticShell(path) {
  const response = await fetch(`${baseUrl}${path}`)
  assert(response.status === 200, `${path} returned ${response.status}; expected 200.`)
  const body = await response.text()
  assert(body.includes('Block &amp; Horde'), `${path} did not serve the Block & Horde shell.`)
}

async function expectUnavailableSignaling() {
  const response = await fetch(`${baseUrl}/api/signaling`)
  assert(response.status === 503, `/api/signaling returned ${response.status}; expected 503.`)
  const body = await response.json()
  assert(body.outcome === 'signaling-unavailable', 'Signaling placeholder returned an unexpected body.')
}

async function waitForWorker() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (wrangler.exitCode !== null) {
      throw new Error(`Wrangler dev exited early.\n${wranglerOutput.join('')}`)
    }

    try {
      const response = await fetch(baseUrl)
      if (response.status < 500) {
        return
      }
    } catch {
      await delay(500)
    }
  }

  throw new Error(`Timed out waiting for Wrangler dev.\n${wranglerOutput.join('')}`)
}

async function findOpenPort(start) {
  for (let candidate = start; candidate < start + 100; candidate += 1) {
    if (await canListen(candidate)) {
      return candidate
    }
  }
  throw new Error('No open port found for Worker smoke.')
}

function canListen(portCandidate) {
  return new Promise((resolve) => {
    const server = createServer()
    server.once('error', () => resolve(false))
    server.once('listening', () => server.close(() => resolve(true)))
    server.listen(portCandidate, host)
  })
}

function onceExit(child) {
  return new Promise(resolve => child.once('exit', resolve))
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}
