#!/usr/bin/env node

import { spawn } from 'node:child_process'
import { access } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'

import { chromium } from 'playwright-core'

const host = '127.0.0.1'
const port = await findOpenPort(Number(process.env.BLOCK_AND_HORDE_PRESENTATION_SMOKE_PORT ?? 4190))
const origin = `http://${host}:${port}`
const browserExecutable = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? join(
  homedir(),
  'Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell',
)
const serverOutput = []
let browser

await access(browserExecutable)
const server = spawn('bun', ['x', 'nuxt', 'dev', '--host', host, '--port', String(port)], {
  cwd: new URL('../', import.meta.url),
  env: { ...process.env, NO_COLOR: '1' },
  stdio: ['ignore', 'pipe', 'pipe'],
})
server.stdout.on('data', chunk => serverOutput.push(chunk.toString()))
server.stderr.on('data', chunk => serverOutput.push(chunk.toString()))

try {
  await waitForServer(server)
  browser = await chromium.launch({
    executablePath: browserExecutable,
    headless: true,
    args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-gl=swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const browserErrors = []
  page.on('console', (message) => {
    if (message.type() === 'error') {
      browserErrors.push(message.text())
    }
  })
  page.on('pageerror', error => browserErrors.push(error.message))

  await page.goto(origin, { waitUntil: 'networkidle' })
  assert(await page.title() === 'Block & Horde', 'Home did not have the expected title.')
  const canvas = page.locator('#block-and-horde-canvas')
  assert(await canvas.count() === 1, 'The app root did not contain exactly one arena canvas.')
  assert(!(await canvas.isVisible()), 'The arena canvas should be hidden on home.')

  await page.getByRole('link', { name: /Quick Play/i }).click()
  await page.waitForURL(`${origin}/game`)
  await page.waitForFunction(() => {
    const arena = document.querySelector('#block-and-horde-canvas')
    return arena instanceof HTMLCanvasElement && arena.dataset.presentation === 'mounted'
  })

  const submittedMatch = await page.evaluate(async () => {
    const runtime = await import('/game-runtime/block_and_horde_game.js')
    await runtime.default()
    const authority = runtime.createMatchAuthority(701n)
    authority.registerPlayer(JSON.stringify({ playerId: 'player-1', inputSourceId: 'source-1' }))
    const snapshot = authority.snapshot()
    runtime.presentSnapshot(snapshot)
    const arena = document.querySelector('#block-and-horde-canvas')
    const matchId = JSON.parse(snapshot).matchId
    arena.dataset.persistenceToken = 'persistent-arena'
    arena.dataset.submittedMatch = matchId
    return matchId
  })
  assert(submittedMatch, 'The browser presentation did not accept a host snapshot.')
  assert(await canvas.isVisible(), 'The arena canvas was not visible in the game.')

  await page.getByRole('link', { name: 'Back Home' }).click()
  await page.waitForURL(origin + '/')
  assert(!(await canvas.isVisible()), 'The persistent arena canvas did not hide on home.')
  assert(
    await canvas.getAttribute('data-persistence-token') === 'persistent-arena',
    'The arena canvas was remounted while returning home.',
  )

  await page.getByRole('link', { name: /Quick Play/i }).click()
  await page.waitForURL(`${origin}/game`)
  assert(await canvas.isVisible(), 'The persistent arena canvas did not show on the second game visit.')
  assert(await canvas.count() === 1, 'A second arena canvas was mounted.')
  assert(
    await canvas.getAttribute('data-persistence-token') === 'persistent-arena',
    'The second game visit did not reuse the original arena canvas.',
  )
  assert(browserErrors.length === 0, `Browser console errors:\n${browserErrors.join('\n')}`)
  console.log('Persistent Bevy browser presentation smoke passed.')
} finally {
  await browser?.close()
  server.kill('SIGTERM')
  await Promise.race([
    new Promise(resolve => server.once('exit', resolve)),
    delay(2_000).then(() => server.kill('SIGKILL')),
  ])
}

async function waitForServer(server) {
  for (let attempt = 0; attempt < 240; attempt += 1) {
    if (server.exitCode !== null) {
      throw new Error(`Nuxt exited before the smoke test started.\n${serverOutput.join('')}`)
    }
    try {
      const response = await fetch(origin)
      if (response.ok) {
        return
      }
    } catch {
      await delay(250)
    }
  }
  throw new Error(`Timed out waiting for Nuxt.\n${serverOutput.join('')}`)
}

async function findOpenPort(start) {
  for (let candidate = start; candidate < start + 100; candidate += 1) {
    if (await canListen(candidate)) {
      return candidate
    }
  }
  throw new Error('No open port is available for the presentation smoke test.')
}

function canListen(portCandidate) {
  return new Promise((resolve) => {
    const server = createServer()
    server.once('error', () => resolve(false))
    server.once('listening', () => server.close(() => resolve(true)))
    server.listen(portCandidate, host)
  })
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}
