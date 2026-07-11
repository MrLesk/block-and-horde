#!/usr/bin/env node

import { spawn } from 'node:child_process'
import { access } from 'node:fs/promises'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'

import { chromium } from 'playwright-core'

const host = '127.0.0.1'
const port = Number(process.env.BLOCK_AND_HORDE_ONLINE_SMOKE_PORT ?? await findOpenPort(8790))
const origin = process.env.BLOCK_AND_HORDE_ONLINE_SMOKE_ORIGIN ?? `http://${host}:${port}`
const browserExecutable = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? chromium.executablePath()
const wranglerOutput = []
const browserErrors = []
let wrangler
let browser

await access(browserExecutable)
if (!process.env.BLOCK_AND_HORDE_ONLINE_SMOKE_ORIGIN) {
  wrangler = spawn('bun', [
    'x', 'wrangler', 'dev', '--config', 'wrangler.jsonc', '--local', '--ip', host,
    '--port', String(port), '--log-level', 'error', '--show-interactive-dev-session=false',
  ], {
    cwd: new URL('../', import.meta.url),
    env: { ...process.env, NO_COLOR: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  wrangler.stdout.on('data', chunk => wranglerOutput.push(chunk.toString()))
  wrangler.stderr.on('data', chunk => wranglerOutput.push(chunk.toString()))
}

try {
  await waitForWorker()
  browser = await chromium.launch({
    executablePath: browserExecutable,
    headless: true,
    args: [
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--use-gl=swiftshader',
      '--allow-insecure-localhost',
      '--disable-features=WebRtcHideLocalIpsWithMdns',
    ],
  })
  const hostContext = await browser.newContext()
  const guestContext = await browser.newContext()
  const hostPage = await hostContext.newPage()
  const guestPage = await guestContext.newPage()
  watchErrors(hostPage, 'host')
  watchErrors(guestPage, 'guest')

  await hostPage.goto(`${origin}/lobby/host`, { waitUntil: 'networkidle' })
  const roomCode = await hostPage.locator('p.font-mono').innerText()
  assert(/^[A-Za-z0-9_-]{22}$/.test(roomCode), 'The host did not receive a valid room code.')
  await guestPage.goto(`${origin}/invite/${roomCode}`, { waitUntil: 'networkidle' })
  await guestPage.getByText('Ready to fight', { exact: true }).waitFor({ timeout: 15_000 })
  await hostPage.getByText('Player 2', { exact: true }).waitFor({ timeout: 15_000 })
  const start = hostPage.getByRole('button', { name: 'Start Fight' })
  assert(await start.isEnabled(), 'The host could not start after the guest became ready.')
  await start.click()

  await Promise.all([
    hostPage.waitForURL(`${origin}/game?online=1`),
    guestPage.waitForURL(`${origin}/game?online=1`),
  ])
  await Promise.all([
    hostPage.getByRole('region', { name: 'Fight status' }).waitFor({ timeout: 20_000 }),
    guestPage.getByRole('region', { name: 'Fight status' }).waitFor({ timeout: 20_000 }),
  ])
  await guestPage.keyboard.down('KeyD')
  const guestCard = guestPage.locator('.fighter-card[data-player-id="player-2"]')
  const startingX = Number(await guestCard.getAttribute('data-position-x'))
  await guestPage.waitForFunction(({ startingX }) => (
    Number(document.querySelector('.fighter-card[data-player-id="player-2"]')?.getAttribute('data-position-x')) > startingX + 0.05
  ), { startingX })
  await guestPage.keyboard.up('KeyD')

  await hostPage.keyboard.press('Escape')
  await Promise.all([
    hostPage.getByRole('heading', { name: 'Catch your breath' }).waitFor(),
    guestPage.getByText('Waiting for the host to continue.', { exact: true }).waitFor(),
  ])
  await hostPage.getByRole('button', { name: 'Resume Fight' }).click()
  await guestPage.getByText('Waiting for the host to continue.', { exact: true }).waitFor({ state: 'hidden' })
  await hostPage.keyboard.press('Escape')
  await hostPage.getByRole('button', { name: 'End Fight' }).click()
  await Promise.all([
    hostPage.getByRole('heading', { name: 'Fight ended' }).waitFor(),
    guestPage.getByText('Waiting for the host to start the next fight.', { exact: true }).waitFor(),
  ])
  await hostPage.getByRole('button', { name: 'Fight Again' }).click()
  await guestPage.getByRole('region', { name: 'Fight status' }).waitFor()
  await guestPage.close()
  await hostPage.waitForFunction(() => {
    const runtime = window.blockAndHordePresentation
    return runtime && JSON.parse(runtime.presentationDiagnostics()).presentedPlayerCount === 1
  }, null, { timeout: 10_000 })

  const promotionHostContext = await browser.newContext()
  const promotionGuestContext = await browser.newContext()
  const promotionHost = await promotionHostContext.newPage()
  const promotionGuest = await promotionGuestContext.newPage()
  watchErrors(promotionHost, 'promotion host')
  watchErrors(promotionGuest, 'promotion guest')
  await promotionHost.goto(`${origin}/lobby/host`, { waitUntil: 'networkidle' })
  const promotionRoom = await promotionHost.locator('p.font-mono').innerText()
  await promotionGuest.goto(`${origin}/invite/${promotionRoom}`, { waitUntil: 'networkidle' })
  await promotionGuest.getByText('Ready to fight', { exact: true }).waitFor({ timeout: 15_000 })
  await promotionHost.getByRole('button', { name: 'Back Home' }).click()
  await promotionGuest.waitForURL(`${origin}/lobby/host`)
  await promotionGuest.getByRole('heading', { name: 'Gather your crew' }).waitFor()
  assert(
    await promotionGuest.getByRole('button', { name: 'Start Fight' }).isEnabled(),
    'The promoted lobby host could not start the room.',
  )
  await promotionGuestContext.close()
  await promotionHostContext.close()

  const lossHostContext = await browser.newContext()
  const lossGuestContext = await browser.newContext()
  const lossHost = await lossHostContext.newPage()
  const lossGuest = await lossGuestContext.newPage()
  watchErrors(lossHost, 'loss host')
  watchErrors(lossGuest, 'loss guest')
  await lossHost.goto(`${origin}/lobby/host`, { waitUntil: 'networkidle' })
  const lossRoom = await lossHost.locator('p.font-mono').innerText()
  await lossGuest.goto(`${origin}/invite/${lossRoom}`, { waitUntil: 'networkidle' })
  await lossGuest.getByText('Ready to fight', { exact: true }).waitFor({ timeout: 15_000 })
  await lossHost.getByRole('button', { name: 'Start Fight' }).click()
  await lossGuest.waitForURL(`${origin}/game?online=1`)
  await lossGuest.getByRole('region', { name: 'Fight status' }).waitFor({ timeout: 20_000 })
  await lossHostContext.close()
  await lossGuest.waitForURL(`${origin}/room-ended`)
  await lossGuest.getByRole('heading', { name: 'The room has closed' }).waitFor()
  await lossGuestContext.close()

  assert(browserErrors.length === 0, `Browser errors:\n${browserErrors.join('\n')}`)
  console.log('Direct host-and-guest browser smoke passed.')
} catch (error) {
  throw new Error(`${error instanceof Error ? error.message : String(error)}\n${browserErrors.join('\n')}\n${wranglerOutput.join('')}`)
} finally {
  await browser?.close()
  if (wrangler) {
    wrangler.kill('SIGTERM')
    await Promise.race([onceExit(wrangler), delay(2_000).then(() => wrangler.kill('SIGKILL'))])
  }
}

function watchErrors(page, name) {
  page.on('console', (message) => {
    if (message.type() === 'error') browserErrors.push(`${name}: ${message.text()}`)
  })
  page.on('pageerror', error => browserErrors.push(`${name}: ${error.message}`))
}

async function waitForWorker() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (wrangler?.exitCode !== null && wrangler?.exitCode !== undefined) {
      throw new Error(`Wrangler exited early.\n${wranglerOutput.join('')}`)
    }
    try {
      const response = await fetch(origin)
      if (response.status < 500) return
    } catch {
      await delay(250)
    }
  }
  throw new Error(`Timed out waiting for ${origin}.`)
}

async function findOpenPort(start) {
  for (let port = start; port < start + 100; port += 1) {
    const available = await new Promise(resolveAvailable => {
      const server = createServer()
      server.once('error', () => resolveAvailable(false))
      server.listen(port, host, () => server.close(() => resolveAvailable(true)))
    })
    if (available) return port
  }
  throw new Error('No port is available for the online smoke.')
}

function onceExit(child) {
  if (child.exitCode !== null) return Promise.resolve()
  return new Promise(resolveExit => child.once('exit', resolveExit))
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
}
