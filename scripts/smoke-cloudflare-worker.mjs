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
  '--config',
  'wrangler.jsonc',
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
  const shellHtml = await expectStaticShell('/')
  await expectClientAssets(shellHtml)
  await expectGameRuntime()
  await expectStaticShell('/game')
  await expectStaticShell('/lobby/host')
  await expectStaticShell('/invite/foundation-room')
  await expectSignalingRoom()
  console.log('Local Cloudflare static-first signaling smoke passed.')
} finally {
  wrangler.kill('SIGTERM')
  await Promise.race([
    onceExit(wrangler),
    delay(2_000).then(() => wrangler.kill('SIGKILL')),
  ])
}

async function expectGameRuntime() {
  await Promise.all([
    expectClientAsset('/game-runtime/block_and_horde_game.js', 'javascript'),
    expectClientAsset('/game-runtime/block_and_horde_game_bg.wasm', 'application/wasm'),
  ])
}

async function expectStaticShell(path) {
  const response = await fetch(`${baseUrl}${path}`)
  assert(response.status === 200, `${path} returned ${response.status}; expected 200.`)
  assert(
    response.headers.get('x-block-and-horde-worker') === null,
    `${path} invoked Worker code instead of static asset delivery.`,
  )
  const body = await response.text()
  assert(body.includes('Block &amp; Horde'), `${path} did not serve the Block & Horde shell.`)
  return body
}

async function expectClientAssets(shellHtml) {
  const assetPaths = [...new Set(
    [...shellHtml.matchAll(/\b(?:href|src)="(\/_nuxt\/[^"?#]+(?:\?[^"#]*)?)"/g)]
      .map(match => match[1]),
  )]
  const scriptPath = assetPaths.find(path => /\.js(?:\?|$)/.test(path))
  const stylesheetPath = assetPaths.find(path => /\.css(?:\?|$)/.test(path))

  assert(scriptPath, 'The built shell did not reference a generated Nuxt client script.')
  assert(stylesheetPath, 'The built shell did not reference a generated Nuxt stylesheet.')

  await Promise.all([
    expectClientAsset(scriptPath, 'javascript'),
    expectClientAsset(stylesheetPath, 'text/css'),
  ])
}

async function expectClientAsset(path, expectedContentType) {
  const response = await fetch(new URL(path, baseUrl))
  assert(response.status === 200, `${path} returned ${response.status}; expected 200.`)
  assert(
    response.headers.get('x-block-and-horde-worker') === null,
    `${path} invoked Worker code instead of static asset delivery.`,
  )

  const contentType = response.headers.get('content-type') ?? ''
  assert(
    contentType.includes(expectedContentType),
    `${path} returned content type ${contentType || '(missing)'}; expected ${expectedContentType}.`,
  )

  const content = await response.arrayBuffer()
  assert(content.byteLength > 0, `${path} returned an empty client asset.`)
}

async function expectSignalingRoom() {
  const response = await fetch(`${baseUrl}/api/signaling`)
  assert(response.status === 426, `/api/signaling returned ${response.status}; expected 426.`)
  const body = await response.json()
  assert(body.outcome === 'websocket-required', 'Signaling upgrade guard returned an unexpected body.')

  const hostSessionId = crypto.randomUUID()
  const host = await connectSignaling()
  host.send(JSON.stringify(pendingEnvelope('room.create', null, 'host', {
    browserSessionId: hostSessionId,
  })))
  const created = await nextEnvelope(host)
  assert(created.type === 'room.created', 'The host did not create a signaling room.')
  assert(
    JSON.stringify(created.body.iceServers) === JSON.stringify([
      { urls: 'stun:stun.cloudflare.com:3478' },
    ]),
    'Signaling returned an unexpected ICE server configuration.',
  )

  const guest = await connectSignaling(created.body.roomId)
  guest.send(JSON.stringify(pendingEnvelope('room.join', created.body.roomId, 'guest', {
    browserSessionId: crypto.randomUUID(),
  })))
  const joined = await nextEnvelope(guest)
  assert(joined.type === 'room.joinAccepted', 'The guest did not join the signaling room.')

  const gameplayControl = admittedEnvelope('control.pause', created.body.roomId, created.body, {
    sequence: '1',
  })
  host.send(JSON.stringify(gameplayControl))
  const rejectedGameplay = await waitForType(host, 'protocol.error')
  assert(
    rejectedGameplay.type === 'protocol.error' && rejectedGameplay.body.code === 'unknown-message',
    'Signaling accepted gameplay traffic.',
  )

  const offer = admittedEnvelope('signal.offer', created.body.roomId, created.body, {
    targetPeerId: joined.body.peerId,
    description: { type: 'offer', sdp: 'v=0\r\n' },
  })
  host.send(JSON.stringify(offer))
  assert(
    JSON.stringify(await nextEnvelope(guest)) === JSON.stringify(offer),
    'SDP did not relay transiently to the intended guest.',
  )
  host.close(1000, 'Smoke complete')
  guest.close(1000, 'Smoke complete')
}

function connectSignaling(roomId) {
  const url = new URL('/api/signaling', baseUrl)
  url.protocol = 'ws:'
  if (roomId) url.searchParams.set('roomId', roomId)
  const socket = new WebSocket(url)
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Timed out opening signaling socket.')), 5_000)
    socket.addEventListener('open', () => {
      clearTimeout(timeout)
      resolve(socket)
    }, { once: true })
    socket.addEventListener('error', () => {
      clearTimeout(timeout)
      reject(new Error('The signaling socket failed to open.'))
    }, { once: true })
  })
}

function nextEnvelope(socket) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Timed out waiting for signaling response.')), 5_000)
    socket.addEventListener('message', (event) => {
      clearTimeout(timeout)
      resolve(JSON.parse(String(event.data)))
    }, { once: true })
  })
}

async function waitForType(socket, type) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const message = await nextEnvelope(socket)
    if (message.type === type) return message
  }
  throw new Error(`Timed out waiting for ${type}.`)
}

function pendingEnvelope(type, roomId, role, body) {
  return {
    protocolVersion: 1,
    type,
    messageId: crypto.randomUUID(),
    roomId,
    sender: { role, peerId: null, playerId: null },
    body,
  }
}

function admittedEnvelope(type, roomId, peer, body) {
  return {
    protocolVersion: 1,
    type,
    messageId: crypto.randomUUID(),
    roomId,
    sender: {
      role: peer.playerId === 'player-1' ? 'host' : 'guest',
      peerId: peer.peerId,
      playerId: peer.playerId,
    },
    body,
  }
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
