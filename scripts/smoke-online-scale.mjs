#!/usr/bin/env node

import { spawn } from 'node:child_process'
import { access } from 'node:fs/promises'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'

import { chromium } from 'playwright-core'

const host = '127.0.0.1'
const port = Number(process.env.BLOCK_AND_HORDE_SCALE_SMOKE_PORT ?? await findOpenPort(8791))
const origin = process.env.BLOCK_AND_HORDE_SCALE_SMOKE_ORIGIN ?? `http://${host}:${port}`
const browserExecutable = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? chromium.executablePath()
const wranglerOutput = []
const browserErrors = []
let wrangler
let browser

await access(browserExecutable)
if (!process.env.BLOCK_AND_HORDE_SCALE_SMOKE_ORIGIN) {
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
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
    ],
  })
  const hostContext = await browser.newContext()
  const hostPage = await hostContext.newPage()
  watchErrors(hostPage, 'host')
  await hostPage.goto(`${origin}/lobby/host`, { waitUntil: 'networkidle' })
  const roomCode = await hostPage.locator('p.font-mono').innerText()
  assert(/^[A-Za-z0-9_-]{22}$/.test(roomCode), 'The scale host did not receive a room code.')

  const guestContexts = await Promise.all(Array.from({ length: 7 }, () => browser.newContext()))
  const guestPages = await Promise.all(guestContexts.map(async (context, index) => {
    const page = await context.newPage()
    watchErrors(page, `guest ${index + 2}`)
    await page.goto(`${origin}/invite/${roomCode}`, { waitUntil: 'networkidle' })
    await page.getByText('Ready to fight', { exact: true }).waitFor({ timeout: 30_000 })
    return page
  }))

  await hostPage.getByText('Player 8', { exact: true }).waitFor({ timeout: 30_000 })
  const start = hostPage.getByRole('button', { name: 'Start Fight' })
  assert(await start.isEnabled(), 'The eight-client room was not ready to start.')
  await start.click()

  const pages = [hostPage, ...guestPages]
  await Promise.all(pages.map(async (page, index) => {
    try {
      await page.waitForURL(`${origin}/game?online=1`, { timeout: 30_000 })
      await page.getByRole('region', { name: 'Fight status' }).waitFor({ timeout: 30_000 })
      await page.waitForFunction(() => {
        const runtime = window.blockAndHordePresentation
        return runtime && JSON.parse(runtime.presentationDiagnostics()).presentedPlayerCount === 8
      }, null, { timeout: 30_000 })
    } catch (error) {
      const diagnostics = await page.evaluate(() => window.blockAndHordePresentation?.presentationDiagnostics() ?? 'missing')
      throw new Error(`Client ${index + 1} failed at ${page.url()} with ${diagnostics}: ${String(error)}`)
    }
  }))

  await Promise.all(guestContexts.map(context => context.close()))
  await hostContext.close()
  assert(browserErrors.length === 0, `Browser errors:\n${browserErrors.join('\n')}`)
  console.log('Eight-client direct browser scale smoke passed.')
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
  throw new Error('No port is available for the scale smoke.')
}

function onceExit(child) {
  if (child.exitCode !== null) return Promise.resolve()
  return new Promise(resolveExit => child.once('exit', resolveExit))
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
}
