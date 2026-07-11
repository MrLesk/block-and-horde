#!/usr/bin/env node

import { spawn } from 'node:child_process'
import { access } from 'node:fs/promises'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'

import { chromium } from 'playwright-core'

const host = '127.0.0.1'
const port = await findOpenPort(Number(process.env.BLOCK_AND_HORDE_PRESENTATION_SMOKE_PORT ?? 4190))
const origin = `http://${host}:${port}`
const browserExecutable = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? chromium.executablePath()
const serverOutput = []
let browser

try {
  await access(browserExecutable)
} catch {
  throw new Error(
    `Playwright Chromium is not available at ${browserExecutable}. Run "bun x playwright-core install chromium" or set PLAYWRIGHT_CHROMIUM_EXECUTABLE.`,
  )
}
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
  await page.addInitScript(() => {
    window.blockAndHordeTestGamepads = []
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: () => window.blockAndHordeTestGamepads,
    })
  })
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
  await page.getByRole('heading', { name: 'Ready Room' }).waitFor()
  assert(
    await page.locator('[data-player-id="local-player-1"]').count() === 1,
    'The ready room did not start with the keyboard/touch fighter.',
  )
  await page.evaluate(() => {
    window.blockAndHordeTestGamepads = Array.from({ length: 15 }, (_, index) => ({
      index,
      id: `Smoke Controller ${index + 1}`,
      connected: true,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 16 }, (_, buttonIndex) => ({
        pressed: buttonIndex === 0,
        value: buttonIndex === 0 ? 1 : 0,
      })),
    }))
  })
  await page.locator('[data-player-id="local-player-16"]').waitFor()
  await page.evaluate(() => {
    window.blockAndHordeTestGamepads[0].connected = false
  })
  await page.getByText('Reconnect controller', { exact: true }).waitFor()
  assert(
    await page.getByRole('button', { name: 'Start Fight' }).isDisabled(),
    'The ready room allowed a match to start with a disconnected fighter.',
  )
  await page.evaluate(() => {
    window.blockAndHordeTestGamepads[0].connected = true
    for (const gamepad of window.blockAndHordeTestGamepads) {
      gamepad.buttons[0] = { pressed: false, value: 0 }
    }
  })
  await page.getByRole('button', { name: 'Start Fight' }).click()
  await page.getByRole('region', { name: 'Fight status' }).waitFor()
  await page.getByText('Momentum', { exact: true }).waitFor()
  await page.waitForFunction(() => {
    const runtime = window.blockAndHordePresentation
    const canvas = document.querySelector('#block-and-horde-canvas')
    return runtime?.presentationActive() === true && canvas?.dataset.presentation === 'mounted'
  })

  await page.keyboard.press('Escape')
  await page.getByRole('heading', { name: 'Catch your breath' }).waitFor()
  await page.getByRole('button', { name: 'Resume Fight' }).click()
  await page.getByRole('region', { name: 'Fight status' }).waitFor()

  await page.evaluate(() => {
    window.blockAndHordeTestGamepads[0].buttons[9] = { pressed: true, value: 1 }
  })
  await page.getByRole('heading', { name: 'Catch your breath' }).waitFor()
  await page.evaluate(() => {
    window.blockAndHordeTestGamepads[0].buttons[9] = { pressed: false, value: 0 }
  })
  await page.getByRole('button', { name: 'Resume Fight' }).click()

  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'End Fight' }).click()
  await page.getByRole('heading', { name: 'Fight ended' }).waitFor()
  await page.getByText('Defeats', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Fight Again' }).click()
  await page.getByRole('region', { name: 'Fight status' }).waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'End Fight' }).click()
  await page.getByRole('button', { name: 'Ready Room' }).click()
  await page.getByRole('heading', { name: 'Ready Room' }).waitFor()

  const submittedMatch = await page.evaluate(async () => {
    const runtime = window.blockAndHordePresentation
    if (!runtime) {
      throw new Error('The application presentation runtime is unavailable.')
    }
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
  const activeInGame = await page.evaluate(() => ({
    active: window.blockAndHordePresentation?.presentationActive(),
    dataset: document.querySelector('#block-and-horde-canvas')?.dataset.presentationActive,
  }))
  assert(
    activeInGame.active,
    `The presentation did not become active in the game (${JSON.stringify(activeInGame)}).`,
  )

  await page.getByRole('link', { name: 'Back Home' }).click()
  await page.waitForURL(origin + '/')
  await page.waitForFunction(() => window.blockAndHordePresentation?.presentationActive() === false)
  assert(!(await canvas.isVisible()), 'The persistent arena canvas did not hide on home.')
  assert(
    !(await page.evaluate(() => window.blockAndHordePresentation?.presentationActive())),
    'The presentation stayed active after returning home.',
  )
  assert(
    await canvas.getAttribute('data-persistence-token') === 'persistent-arena',
    'The arena canvas was remounted while returning home.',
  )

  await page.getByRole('link', { name: /Quick Play/i }).click()
  await page.waitForURL(`${origin}/game`)
  await page.waitForFunction(() => window.blockAndHordePresentation?.presentationActive() === true)
  assert(await canvas.isVisible(), 'The persistent arena canvas did not show on the second game visit.')
  assert(
    await page.evaluate(() => window.blockAndHordePresentation?.presentationActive()),
    'The presentation did not reactivate on the second game visit.',
  )
  assert(await canvas.count() === 1, 'A second arena canvas was mounted.')
  assert(
    await canvas.getAttribute('data-persistence-token') === 'persistent-arena',
    'The second game visit did not reuse the original arena canvas.',
  )

  await page.goto(`${origin}/lobby/host?new=1`, { waitUntil: 'networkidle' })
  await page.getByRole('heading', { name: 'Gather your crew' }).waitFor()
  await page.getByText('Online rooms are unavailable right now', { exact: true }).waitFor()
  await page.goto(`${origin}/invite/ROOM42`, { waitUntil: 'networkidle' })
  await page.getByRole('heading', { name: 'Ready to join?' }).waitFor()
  await page.getByText('ROOM42', { exact: true }).waitFor()
  await page.goto(`${origin}/network-not-supported?room=ROOM42`, { waitUntil: 'networkidle' })
  await page.getByRole('heading', { name: "This network can't connect to the room" }).waitFor()
  await page.getByText('Try another network, turn off a VPN, or play together on the same Wi-Fi.', { exact: true }).waitFor()
  await page.getByRole('link', { name: 'Try Again' }).click()
  await page.waitForURL(`${origin}/invite/ROOM42?retry=1`)
  await page.goto(`${origin}/room-ended`, { waitUntil: 'networkidle' })
  await page.getByRole('heading', { name: 'The room has closed' }).waitFor()
  await page.screenshot({ path: '/tmp/block-and-horde-desktop.png' })

  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  mobile.on('console', (message) => {
    if (message.type() === 'error') {
      browserErrors.push(message.text())
    }
  })
  mobile.on('pageerror', error => browserErrors.push(error.message))
  await mobile.goto(`${origin}/game`, { waitUntil: 'networkidle' })
  await mobile.getByRole('heading', { name: 'Ready Room' }).waitFor()
  await mobile.getByRole('button', { name: 'Start Fight' }).click()
  await mobile.getByRole('button', { name: 'Pause fight' }).waitFor()
  await mobile.getByRole('button', { name: 'Pause fight' }).click()
  await mobile.getByRole('heading', { name: 'Catch your breath' }).waitFor()
  await mobile.screenshot({ path: '/tmp/block-and-horde-mobile.png' })
  await mobile.getByRole('button', { name: 'Resume Fight' }).click()
  await mobile.getByRole('button', { name: 'Pause fight' }).waitFor()
  await mobile.close()

  assert(browserErrors.length === 0, `Browser console errors:\n${browserErrors.join('\n')}`)
  console.log('Persistent Bevy presentation and player lifecycle smoke passed.')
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
