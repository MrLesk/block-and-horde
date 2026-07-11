#!/usr/bin/env node

import { access, readFile, stat } from 'node:fs/promises'
import { createServer as createHttpServer } from 'node:http'
import { createServer as createNetServer } from 'node:net'
import { extname, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

import { chromium } from 'playwright-core'

const host = '127.0.0.1'
const port = await findOpenPort(Number(process.env.BLOCK_AND_HORDE_PRESENTATION_SMOKE_PORT ?? 4190))
const origin = `http://${host}:${port}`
const browserExecutable = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? chromium.executablePath()
const publicRoot = fileURLToPath(new URL('../.output/public/', import.meta.url))
let browser

try {
  await access(browserExecutable)
} catch {
  throw new Error(
    `Playwright Chromium is not available at ${browserExecutable}. Run "bun x playwright-core install chromium" or set PLAYWRIGHT_CHROMIUM_EXECUTABLE.`,
  )
}
await access(resolve(publicRoot, 'index.html'))
const server = createStaticServer()
await new Promise((resolveListening, reject) => {
  server.once('error', reject)
  server.listen(port, host, resolveListening)
})

try {
  await waitForServer()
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
  await delay(1_000)
  assert(await page.title() === 'Block & Horde', 'Home did not have the expected title.')
  const canvas = page.locator('#block-and-horde-canvas')
  assert(await canvas.count() === 1, 'The app root did not contain exactly one arena canvas.')
  assert(!(await canvas.isVisible()), 'The arena canvas should be hidden on home.')

  const quickPlay = page.getByRole('link', { name: /Quick Play/i })
  assert(await quickPlay.getAttribute('href') === '/game', 'Quick Play did not target local play.')
  await quickPlay.click()
  await page.waitForURL(`${origin}/game`)
  await page.waitForFunction(() => {
    const arena = document.querySelector('#block-and-horde-canvas')
    return arena instanceof HTMLCanvasElement && arena.dataset.presentation === 'mounted'
  })
  await page.getByRole('heading', { name: 'Ready Room' }).waitFor()
  assert(
    await page.getByRole('button', { name: 'Start Fight' }).isDisabled(),
    'The ready room allowed a match to start with no claimed fighters.',
  )
  await page.keyboard.press('ShiftLeft')
  await page.locator('[data-player-id="local-player-1"]').waitFor()
  await page.getByRole('button', { name: 'Start Fight' }).click()
  await page.getByRole('region', { name: 'Fight status' }).waitFor()
  assert(
    await page.locator('.fighter-card').count() === 1,
    'The solo fight did not retain its fighter in the arena HUD.',
  )
  await page.keyboard.press('Escape')
  await page.getByRole('heading', { name: 'Catch your breath' }).waitFor()
  await page.getByRole('button', { name: 'Resume Fight' }).click()
  await page.getByRole('heading', { name: 'The horde broke through' }).waitFor({ timeout: 20_000 })
  await page.getByRole('button', { name: 'Fight Again' }).click()
  await page.getByRole('region', { name: 'Fight status' }).waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'End Fight' }).click()
  await page.getByRole('button', { name: 'Ready Room' }).click()
  await page.getByRole('heading', { name: 'Ready Room' }).waitFor()
  await page.getByRole('button', { name: 'Add the Mouse fighter' }).click()
  await page.locator('[data-player-id="local-player-2"]').waitFor()
  await page.evaluate(() => {
    window.blockAndHordeTestGamepads = Array.from({ length: 14 }, (_, index) => ({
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
  assert(
    await page.locator('[data-player-id^="local-player-"]').count() === 16,
    'The ready room did not retain all sixteen local fighter slots.',
  )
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
  assert(
    await page.locator('.fighter-card').count() === 16,
    'The arena HUD did not retain all sixteen local fighters.',
  )
  await page.locator('.fighter-card[data-player-id="local-player-16"]').scrollIntoViewIfNeeded()
  assert(
    await page.locator('.fighter-card[data-player-id="local-player-16"]').isVisible(),
    'Player 16 was not reachable in the arena HUD.',
  )
  await page.waitForFunction(() => {
    const runtime = window.blockAndHordePresentation
    const canvas = document.querySelector('#block-and-horde-canvas')
    return runtime?.presentationActive() === true && canvas?.dataset.presentation === 'mounted'
  })
  await page.waitForFunction(() => {
    const runtime = window.blockAndHordePresentation
    if (!runtime) {
      return false
    }
    const diagnostics = JSON.parse(runtime.presentationDiagnostics())
    return diagnostics.focusedPlayerCount === 16
      && diagnostics.presentedPlayerCount === 16
      && Number.isFinite(diagnostics.cameraCenter.x)
      && Number.isFinite(diagnostics.cameraCenter.y)
      && diagnostics.cameraVerticalWorldSize > 0
  })
  const keyboardStart = await fighterState(page, 'local-player-1')
  await page.keyboard.down('KeyD')
  await page.waitForFunction(({ playerId, startingX }) => (
    Number(document.querySelector(`.fighter-card[data-player-id="${playerId}"]`)
      ?.getAttribute('data-position-x')) > startingX + 0.05
  ), { playerId: 'local-player-1', startingX: keyboardStart.positionX })
  await page.keyboard.up('KeyD')
  await page.waitForFunction(() => (
    Number(document.querySelector('.fighter-card[data-player-id="local-player-1"]')
      ?.getAttribute('data-aim-x')) > 0.9
  ))
  const keyboardFireStart = await fighterState(page, 'local-player-1')
  await page.keyboard.down('ShiftLeft')
  await page.waitForFunction(({ startingCooldown }) => (
    Number(document.querySelector('.fighter-card[data-player-id="local-player-1"]')
      ?.getAttribute('data-cooldown-ticks')) > startingCooldown
  ), { startingCooldown: keyboardFireStart.cooldownTicks })
  await page.keyboard.up('ShiftLeft')
  await page.keyboard.press('KeyE')
  await page.waitForFunction(() => (
    document.querySelector('.fighter-card[data-player-id="local-player-1"]')
      ?.getAttribute('data-selected-weapon') === 'barricade'
  ))
  await page.evaluate(() => {
    window.blockAndHordeTestGamepads[0].buttons[5] = { pressed: true, value: 1 }
  })
  await page.waitForFunction(() => (
    document.querySelector('.fighter-card[data-player-id="local-player-3"]')
      ?.getAttribute('data-selected-weapon') === 'barricade'
  ))
  await page.evaluate(() => {
    window.blockAndHordeTestGamepads[0].buttons[5] = { pressed: false, value: 0 }
  })
  await page.waitForTimeout(100)
  await page.evaluate(() => {
    window.blockAndHordeTestGamepads[0].buttons[4] = { pressed: true, value: 1 }
  })
  await page.waitForFunction(() => (
    document.querySelector('.fighter-card[data-player-id="local-player-3"]')
      ?.getAttribute('data-selected-weapon') === 'sidearm'
  ))
  await page.evaluate(() => {
    window.blockAndHordeTestGamepads[0].buttons[4] = { pressed: false, value: 0 }
  })
  const gamepadStart = await fighterState(page, 'local-player-3')
  await page.evaluate(() => {
    window.blockAndHordeTestGamepads[0].axes = [1, 0, 0, -1]
    window.blockAndHordeTestGamepads[0].buttons[7] = { pressed: true, value: 1 }
  })
  await page.waitForFunction(({ playerId, startingX }) => {
    const fighter = document.querySelector(`.fighter-card[data-player-id="${playerId}"]`)
    return Number(fighter?.getAttribute('data-position-x')) > startingX + 0.05
      && Number(fighter?.getAttribute('data-aim-y')) > 0.5
      && Number(fighter?.getAttribute('data-cooldown-ticks')) > 0
  }, { playerId: 'local-player-3', startingX: gamepadStart.positionX })
  await page.evaluate(() => {
    window.blockAndHordeTestGamepads[0].axes = [0, 0, 0, 0]
    window.blockAndHordeTestGamepads[0].buttons[7] = { pressed: false, value: 0 }
  })
  await page.keyboard.press('KeyQ')
  await page.waitForFunction(() => (
    document.querySelector('.fighter-card[data-player-id="local-player-1"]')
      ?.getAttribute('data-selected-weapon') === 'sidearm'
  ))
  const canvasBounds = await canvas.boundingBox()
  assert(canvasBounds, 'The arena canvas did not have a rendered mouse target.')
  const cursorX = canvasBounds.x + canvasBounds.width * 0.7
  const cursorY = canvasBounds.y + canvasBounds.height * 0.35
  await page.mouse.move(cursorX, cursorY)
  const cursorWorld = await page.evaluate(({ x, y }) => {
    const diagnostics = JSON.parse(window.blockAndHordePresentation.presentationDiagnostics())
    const arena = document.querySelector('#block-and-horde-canvas').getBoundingClientRect()
    const scale = diagnostics.cameraVerticalWorldSize / arena.height
    return {
      x: diagnostics.cameraCenter.x + (x - arena.left - arena.width / 2) * scale,
      y: diagnostics.cameraCenter.y + (arena.top + arena.height / 2 - y) * scale,
    }
  }, { x: cursorX, y: cursorY })
  await page.waitForFunction(({ playerId, target }) => {
    const fighter = document.querySelector(`.fighter-card[data-player-id="${playerId}"]`)
    if (!fighter) {
      return false
    }
    const towardX = target.x - Number(fighter.getAttribute('data-position-x'))
    const towardY = target.y - Number(fighter.getAttribute('data-position-y'))
    const distance = Math.hypot(towardX, towardY)
    if (distance < 0.5) {
      return false
    }
    const alignment = (Number(fighter.getAttribute('data-aim-x')) * towardX
      + Number(fighter.getAttribute('data-aim-y')) * towardY) / distance
    return alignment > 0.9
  }, { playerId: 'local-player-2', target: cursorWorld })
  const mouseStart = await fighterState(page, 'local-player-2')
  const mouseStartDistance = Math.hypot(
    cursorWorld.x - mouseStart.positionX,
    cursorWorld.y - mouseStart.positionY,
  )
  await page.mouse.down({ button: 'right' })
  await page.waitForFunction(({ playerId, target, startingDistance }) => {
    const fighter = document.querySelector(`.fighter-card[data-player-id="${playerId}"]`)
    const distance = Math.hypot(
      target.x - Number(fighter?.getAttribute('data-position-x')),
      target.y - Number(fighter?.getAttribute('data-position-y')),
    )
    return distance < startingDistance - 0.15
  }, { playerId: 'local-player-2', target: cursorWorld, startingDistance: mouseStartDistance })
  await page.mouse.up({ button: 'right' })
  await page.mouse.down()
  await page.waitForFunction(() => {
    const cooldown = Number(document.querySelector('.fighter-card[data-player-id="local-player-2"]')
      ?.getAttribute('data-cooldown-ticks'))
    return cooldown > 0
  })
  await page.mouse.up()
  await page.screenshot({ path: '/tmp/block-and-horde-sixteen-local.png' })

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
    window.blockAndHordeRuntimeReference = runtime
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
  assert(
    await page.evaluate(() => (
      window.blockAndHordePresentation === window.blockAndHordeRuntimeReference
    )),
    'The second game visit loaded a second browser runtime instance.',
  )
  assert(await canvas.count() === 1, 'A second arena canvas was mounted.')
  assert(
    await canvas.getAttribute('data-persistence-token') === 'persistent-arena',
    'The second game visit did not reuse the original arena canvas.',
  )

  const retryRoom = 'abcdefghijklmnopqrstuv'
  await page.goto(`${origin}/network-not-supported?room=${retryRoom}`, { waitUntil: 'networkidle' })
  await page.getByRole('heading', { name: "This network can't connect to the room" }).waitFor()
  await page.getByText('Try another network, turn off a VPN, or play together on the same Wi-Fi.', { exact: true }).waitFor()
  assert(
    await page.getByRole('link', { name: 'Try Again' }).getAttribute('href') === `/invite/${retryRoom}?retry=1`,
    'Try Again did not create a fresh attempt for the same room.',
  )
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
  await mobile.getByRole('button', { name: 'Add the Touch fighter' }).click()
  await mobile.locator('[data-player-id="local-player-1"]').waitFor()
  await mobile.getByRole('button', { name: 'Start Fight' }).click()
  await mobile.getByRole('button', { name: 'Pause fight' }).waitFor()
  await mobile.getByRole('button', { name: 'Next weapon' }).click()
  await mobile.waitForFunction(() => (
    document.querySelector('.fighter-card[data-player-id="local-player-1"]')
      ?.getAttribute('data-selected-weapon') === 'barricade'
  ))
  await mobile.getByRole('button', { name: 'Previous weapon' }).click()
  await mobile.waitForFunction(() => (
    document.querySelector('.fighter-card[data-player-id="local-player-1"]')
      ?.getAttribute('data-selected-weapon') === 'sidearm'
  ))
  const moveControl = mobile.getByLabel('Move')
  const moveBounds = await moveControl.boundingBox()
  assert(moveBounds, 'The touch movement control did not have a rendered hit area.')
  const touchMoveStart = await fighterState(mobile, 'local-player-1')
  const touchSession = await mobile.context().newCDPSession(mobile)
  const touchY = moveBounds.y + moveBounds.height / 2
  await touchSession.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{
      id: 41,
      x: moveBounds.x + moveBounds.width / 4,
      y: touchY,
    }],
  })
  await touchSession.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{
      id: 41,
      x: moveBounds.x + moveBounds.width / 2,
      y: touchY,
    }],
  })
  await mobile.waitForFunction(({ playerId, startingX }) => (
    Number(document.querySelector(`.fighter-card[data-player-id="${playerId}"]`)
      ?.getAttribute('data-position-x')) > startingX + 0.05
  ), { playerId: 'local-player-1', startingX: touchMoveStart.positionX })
  await touchSession.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  })
  await mobile.waitForTimeout(100)
  const touchReleased = await fighterState(mobile, 'local-player-1')
  await mobile.waitForTimeout(200)
  const touchStopped = await fighterState(mobile, 'local-player-1')
  assert(
    Math.abs(touchStopped.positionX - touchReleased.positionX) < 0.02,
    'Touch movement continued after the movement control was released.',
  )
  const aimControl = mobile.getByLabel('Aim and fire')
  const aimBounds = await aimControl.boundingBox()
  assert(aimBounds, 'The touch aim control did not have a rendered hit area.')
  const aimY = aimBounds.y + aimBounds.height / 2
  await touchSession.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{
      id: 42,
      x: aimBounds.x + aimBounds.width / 4,
      y: aimY,
    }],
  })
  await touchSession.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{
      id: 42,
      x: aimBounds.x + aimBounds.width / 2,
      y: aimY,
    }],
  })
  await mobile.waitForFunction(() => {
    const fighter = document.querySelector('.fighter-card[data-player-id="local-player-1"]')
    return Number(fighter?.getAttribute('data-aim-x')) > 0.5
      && Number(fighter?.getAttribute('data-cooldown-ticks')) > 0
  })
  await touchSession.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  })
  await touchSession.detach()
  await mobile.screenshot({ path: '/tmp/block-and-horde-mobile-active.png' })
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
  await new Promise(resolveClose => server.close(resolveClose))
}

async function waitForServer() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const response = await fetch(origin)
      if (response.ok) {
        return
      }
    } catch {
      await delay(250)
    }
  }
  throw new Error('Timed out waiting for the production static server.')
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
    const server = createNetServer()
    server.once('error', () => resolve(false))
    server.once('listening', () => server.close(() => resolve(true)))
    server.listen(portCandidate, host)
  })
}

function createStaticServer() {
  return createHttpServer(async (request, response) => {
    try {
      const pathname = decodeURIComponent(new URL(request.url ?? '/', origin).pathname)
      const requested = pathname === '/' ? 'index.html' : pathname.slice(1)
      let filePath = resolve(publicRoot, requested)
      if (!filePath.startsWith(publicRoot)) {
        response.writeHead(400).end('Invalid path.')
        return
      }
      try {
        const file = await stat(filePath)
        if (file.isDirectory()) filePath = resolve(filePath, 'index.html')
      } catch {
        filePath = resolve(publicRoot, 'index.html')
      }
      const content = await readFile(filePath)
      response.writeHead(200, { 'content-type': contentType(filePath) })
      response.end(content)
    } catch (error) {
      response.writeHead(500).end(error instanceof Error ? error.message : 'Static server failed.')
    }
  })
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

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}

async function fighterState(page, playerId) {
  return page.locator(`.fighter-card[data-player-id="${playerId}"]`).evaluate(element => ({
    aimX: Number(element.getAttribute('data-aim-x')),
    aimY: Number(element.getAttribute('data-aim-y')),
    cooldownTicks: Number(element.getAttribute('data-cooldown-ticks')),
    positionX: Number(element.getAttribute('data-position-x')),
    positionY: Number(element.getAttribute('data-position-y')),
    selectedWeapon: element.getAttribute('data-selected-weapon'),
  }))
}
