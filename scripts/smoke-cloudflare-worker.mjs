#!/usr/bin/env node

import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'

const host = '127.0.0.1'
const port = Number(process.env.BLOCK_AND_HORDE_WORKER_SMOKE_PORT ?? await findOpenPort(8788))
const baseUrl = `http://${host}:${port}`
const turnEnv = readTurnEnv()
const usingPlaceholderTurnConfig = Object.values(turnEnv).some(value => value.placeholder)
const wranglerOutput = []

const wrangler = spawn('pnpm', [
  'exec',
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
  '--var',
  `CLOUDFLARE_REALTIME_TURN_KEY_ID:${turnEnv.CLOUDFLARE_REALTIME_TURN_KEY_ID.value}`,
  '--var',
  `CLOUDFLARE_REALTIME_TURN_KEY_API_TOKEN:${turnEnv.CLOUDFLARE_REALTIME_TURN_KEY_API_TOKEN.value}`,
  '--var',
  `CLOUDFLARE_REALTIME_TURN_TTL_SECONDS:${turnEnv.CLOUDFLARE_REALTIME_TURN_TTL_SECONDS.value}`,
], {
  cwd: new URL('../', import.meta.url),
  env: {
    ...process.env,
    NO_COLOR: '1',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
})

wrangler.stdout.on('data', chunk => wranglerOutput.push(chunk.toString()))
wrangler.stderr.on('data', chunk => wranglerOutput.push(chunk.toString()))

try {
  await waitForWorker(baseUrl)
  await expectPage('/', 'Block & Horde')
  await expectPage('/lobby/host', 'Host lobby')
  await expectStatus('/api/signaling?intent=create', 426)
  await expectRoomCreationPath(baseUrl, usingPlaceholderTurnConfig)
  console.log('Local Cloudflare Worker smoke passed.')
} finally {
  wrangler.kill('SIGTERM')
  await Promise.race([
    onceExit(wrangler),
    delay(2_000).then(() => wrangler.kill('SIGKILL')),
  ])
}

async function expectPage(path, expectedText) {
  const response = await fetch(`${baseUrl}${path}`)
  assert(response.status === 200, `${path} returned ${response.status}; expected 200.`)
  const body = await response.text()
  assert(body.includes(expectedText), `${path} did not include ${expectedText}.`)
}

async function expectStatus(path, status) {
  const response = await fetch(`${baseUrl}${path}`)
  assert(response.status === status, `${path} returned ${response.status}; expected ${status}.`)
}

async function expectRoomCreationPath(localBaseUrl, allowConfigurationError) {
  const url = new URL('/api/signaling?intent=create', localBaseUrl)
  url.protocol = 'ws:'
  const message = await openRoomCreationSocket(url.toString())

  if (message.type === 'signaling.room-created') {
    assert(typeof message.body?.roomId === 'string', 'Room creation response must include roomId.')
    return
  }

  if (
    allowConfigurationError
    && message.type === 'signaling.error'
    && message.body?.reason === 'configuration-unavailable'
  ) {
    console.log('Durable Object room creation path reached; placeholder TURN credentials were rejected as operator configuration.')
    return
  }

  throw new Error(`Unexpected room creation smoke response: ${JSON.stringify(message)}`)
}

function openRoomCreationSocket(url) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url)
    const timeout = setTimeout(() => {
      socket.close()
      reject(new Error('Timed out waiting for room creation smoke response.'))
    }, 15_000)

    socket.addEventListener('open', () => {
      socket.send(JSON.stringify({
        protocolVersion: 1,
        type: 'signaling.create-room',
        messageId: crypto.randomUUID(),
        roomId: null,
        sender: {
          role: 'host',
          peerId: null,
          seat: null,
        },
        body: {
          browserSessionId: crypto.randomUUID(),
        },
      }))
    })

    socket.addEventListener('message', (event) => {
      clearTimeout(timeout)
      socket.close(1000, 'smoke-complete')
      resolve(JSON.parse(String(event.data)))
    })

    socket.addEventListener('error', () => {
      clearTimeout(timeout)
      reject(new Error('Room creation smoke WebSocket failed.'))
    })

    socket.addEventListener('close', () => {
      clearTimeout(timeout)
    })
  })
}

async function waitForWorker(localBaseUrl) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (wrangler.exitCode !== null) {
      throw new Error(`Wrangler dev exited early.\n${wranglerOutput.join('')}`)
    }

    try {
      const response = await fetch(localBaseUrl)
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
  for (let portCandidate = start; portCandidate < start + 100; portCandidate += 1) {
    if (await canListen(portCandidate)) {
      return portCandidate
    }
  }
  throw new Error('No open port found for Worker smoke.')
}

function canListen(portCandidate) {
  return new Promise((resolve) => {
    const server = createServer()
    server.once('error', () => resolve(false))
    server.once('listening', () => {
      server.close(() => resolve(true))
    })
    server.listen(portCandidate, host)
  })
}

function readTurnEnv() {
  return {
    CLOUDFLARE_REALTIME_TURN_KEY_ID: readTurnValue('CLOUDFLARE_REALTIME_TURN_KEY_ID', 'worker-smoke-turn-key-id'),
    CLOUDFLARE_REALTIME_TURN_KEY_API_TOKEN: readTurnValue('CLOUDFLARE_REALTIME_TURN_KEY_API_TOKEN', 'worker-smoke-turn-api-token'),
    CLOUDFLARE_REALTIME_TURN_TTL_SECONDS: readTurnValue('CLOUDFLARE_REALTIME_TURN_TTL_SECONDS', '60'),
  }
}

function readTurnValue(name, placeholder) {
  const value = process.env[name]
  if (typeof value === 'string' && value.trim() !== '') {
    return { value: value.trim(), placeholder: false }
  }
  return { value: placeholder, placeholder: true }
}

function onceExit(child) {
  return new Promise(resolve => child.once('exit', resolve))
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}
