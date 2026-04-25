#!/usr/bin/env node

import { spawn, spawnSync } from 'node:child_process'
import { access, mkdtemp, rm } from 'node:fs/promises'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'

const defaultAppUrl = 'http://127.0.0.1:8787'
const defaultTimeoutMs = 45_000
const mdnsChromeFlag = '--disable-features=WebRtcHideLocalIpsWithMdns'

class ValidationFailure extends Error {
  constructor(stage, message, details = {}) {
    super(message)
    this.name = 'ValidationFailure'
    this.stage = stage
    this.details = details
  }
}

class CdpConnection {
  constructor(socket) {
    this.socket = socket
    this.nextId = 1
    this.pending = new Map()
    this.eventHandlers = new Set()

    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data)
      if (message.id) {
        const pending = this.pending.get(message.id)
        if (!pending) {
          return
        }
        this.pending.delete(message.id)
        if (message.error) {
          pending.reject(new Error(`${message.error.message}: ${message.error.data ?? ''}`.trim()))
          return
        }
        pending.resolve(message.result)
        return
      }

      for (const handler of this.eventHandlers) {
        handler(message)
      }
    })

    socket.addEventListener('close', () => {
      for (const pending of this.pending.values()) {
        pending.reject(new Error('Chrome DevTools connection closed.'))
      }
      this.pending.clear()
    })
  }

  static connect(webSocketUrl) {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(webSocketUrl)
      socket.addEventListener('open', () => resolve(new CdpConnection(socket)), { once: true })
      socket.addEventListener('error', () => reject(new Error('Could not connect to Chrome DevTools.')), { once: true })
    })
  }

  send(method, params = {}, sessionId = null) {
    const id = this.nextId
    this.nextId += 1

    const payload = sessionId ? { id, method, params, sessionId } : { id, method, params }
    const promise = new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
    })

    this.socket.send(JSON.stringify(payload))
    return promise
  }

  onEvent(handler) {
    this.eventHandlers.add(handler)
    return () => this.eventHandlers.delete(handler)
  }

  close() {
    this.socket.close()
  }
}

class BrowserPage {
  constructor(cdp, targetId, sessionId, label) {
    this.cdp = cdp
    this.targetId = targetId
    this.sessionId = sessionId
    this.label = label
    this.consoleEntries = []
    this.networkEntries = []
    this.removeEventHandler = cdp.onEvent((message) => {
      if (message.sessionId !== this.sessionId) {
        return
      }

      if (message.method === 'Runtime.consoleAPICalled') {
        this.consoleEntries.push(readConsoleEntry(message.params))
      }
      if (message.method === 'Runtime.exceptionThrown') {
        this.consoleEntries.push(`exception: ${message.params.exceptionDetails?.text ?? 'unknown exception'}`)
      }
      if (message.method === 'Log.entryAdded') {
        this.consoleEntries.push(`${message.params.entry.level}: ${message.params.entry.text}`)
      }
      if (message.method === 'Network.loadingFailed') {
        this.networkEntries.push(`${message.params.type} failed: ${message.params.errorText}`)
      }
      if (message.method === 'Network.webSocketHandshakeResponseReceived') {
        this.networkEntries.push(`websocket ${message.params.response.status}: ${message.params.response.url}`)
      }
      if (message.method === 'Network.webSocketFrameReceived') {
        this.networkEntries.push(`websocket received: ${String(message.params.response.payloadData).slice(0, 240)}`)
      }
    })
  }

  async init() {
    await this.cdp.send('Runtime.enable', {}, this.sessionId)
    await this.cdp.send('Page.enable', {}, this.sessionId)
    await this.cdp.send('Log.enable', {}, this.sessionId)
    await this.cdp.send('Network.enable', {}, this.sessionId)
  }

  async navigate(url) {
    await this.cdp.send('Page.navigate', { url }, this.sessionId)
    await this.waitFor(() => document.readyState === 'complete' || document.readyState === 'interactive', {
      stage: 'routing',
      message: `${this.label} route did not finish loading.`,
    })
  }

  async evaluate(expression) {
    const result = await this.cdp.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    }, this.sessionId)

    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.text ?? 'Page evaluation failed.')
    }

    return result.result.value
  }

  waitFor(pageFunction, options) {
    return waitFor(async () => {
      try {
        return await this.evaluate(`(${pageFunction.toString()})()`)
      } catch {
        return null
      }
    }, {
      timeoutMs: options.timeoutMs,
      stage: options.stage,
      message: options.message,
      details: async () => this.diagnostics(),
    })
  }

  async waitForText(text, options) {
    const expectedText = text.toLowerCase()
    return waitFor(async () => {
      try {
        return await this.evaluate(`(document.body?.innerText ?? '').toLowerCase().includes(${JSON.stringify(expectedText)})`)
      } catch {
        return false
      }
    }, {
      timeoutMs: options.timeoutMs,
      stage: options.stage,
      message: options.message ?? `${this.label} page did not show "${text}".`,
      details: async () => this.diagnostics(),
    })
  }

  async bodyText() {
    return this.evaluate('document.body?.innerText ?? ""')
  }

  async linkHref(label) {
    return this.evaluate(`
      (() => {
        const normalize = value => value.replace(/\\s+/g, ' ').trim()
        const link = Array.from(document.querySelectorAll('a'))
          .find(candidate => normalize(candidate.textContent ?? '') === ${JSON.stringify(label)})
        return link?.href ?? null
      })()
    `)
  }

  async click(label) {
    const result = await this.evaluate(`
      (() => {
        const normalize = value => value.replace(/\\s+/g, ' ').trim()
        const element = Array.from(document.querySelectorAll('button, a'))
          .find(candidate => normalize(candidate.textContent ?? '') === ${JSON.stringify(label)})
        if (!element) {
          return { ok: false, reason: 'missing' }
        }
        if ('disabled' in element && element.disabled) {
          return { ok: false, reason: 'disabled' }
        }
        element.click()
        return { ok: true }
      })()
    `)

    if (!result.ok) {
      throw new ValidationFailure('gameplay-startup', `${this.label} could not click "${label}".`, {
        reason: result.reason,
        diagnostics: await this.diagnostics(),
      })
    }
  }

  async pathIs(expectedPath) {
    return this.evaluate(`new URL(location.href).pathname === ${JSON.stringify(expectedPath)}`)
  }

  async diagnostics() {
    return {
      label: this.label,
      url: await this.evaluate('location.href').catch(() => 'unavailable'),
      bodyText: String(await this.bodyText().catch(() => '')).slice(0, 1800),
      console: tail(this.consoleEntries, 12),
      network: tail(this.networkEntries, 12),
    }
  }

  async close() {
    this.removeEventHandler()
    await this.cdp.send('Target.closeTarget', { targetId: this.targetId }).catch(() => {})
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2))

  if (options.help) {
    printHelp()
    return
  }

  const appUrl = normalizeAppUrl(options.appUrl ?? process.env.BLOCK_AND_HORDE_APP_URL ?? defaultAppUrl)
  const chromePath = await resolveChromePath(options.chromePath ?? process.env.CHROME_PATH)
  let preview = null
  let chrome = null
  let cdp = null
  const pages = []

  try {
    if (!options.appUrl && !process.env.BLOCK_AND_HORDE_APP_URL) {
      preview = await startPreview(appUrl)
    } else {
      await waitForHttp(appUrl, 15_000)
    }

    chrome = await launchChrome(chromePath, options)
    cdp = await CdpConnection.connect(chrome.webSocketUrl)

    const host = await newPage(cdp, 'host')
    const guest = await newPage(cdp, 'guest')
    pages.push(host, guest)

    await validateRoomFlow({
      appUrl,
      host,
      guest,
      timeoutMs: options.timeoutMs,
    })

    console.log('multi-client validation passed')
  } finally {
    for (const page of pages) {
      await page.close()
    }
    if (cdp) {
      await cdp.send('Browser.close').catch(() => {})
      cdp.close()
    }
    await chrome?.cleanup()
    await preview?.cleanup()
  }
}

async function validateRoomFlow({ appUrl, host, guest, timeoutMs }) {
  console.log(`app: ${appUrl}`)
  console.log(`chrome mDNS handling: ${mdnsChromeFlag}`)

  await host.navigate(new URL('/lobby/host', appUrl).toString())
  await assertPageText(host, 'Host lobby', 'routing', 'Host lobby route did not render.', timeoutMs)

  const inviteUrl = await waitFor(async () => host.linkHref('Open invite'), {
    timeoutMs,
    stage: 'signaling',
    message: 'Host room did not create an invite link.',
    details: async () => host.diagnostics(),
  })
  console.log(`host room created: ${inviteUrl}`)

  await guest.navigate(inviteUrl)
  await assertPageText(guest, 'Invite lobby', 'routing', 'Guest invite route did not render.', timeoutMs)

  await assertPageText(guest, 'You joined as player 2.', 'peer-connection', 'Guest did not reach the DataChannel-backed connected state.', timeoutMs)
  await assertPageText(host, 'Player 2 joined. Waiting for ready.', 'peer-connection', 'Host did not observe the guest DataChannel connection.', timeoutMs)
  console.log('peer connection established')

  await guest.click('Ready up')
  await assertPageText(guest, 'You are ready. Waiting for the host.', 'peer-connection', 'Guest ready state did not update.', timeoutMs)
  await assertPageText(host, 'Player 2 is ready.', 'peer-connection', 'Host did not observe guest readiness.', timeoutMs)
  console.log('guest readiness propagated')

  await host.click('Start match')
  await assertPageText(host, 'The match is starting.', 'gameplay-startup', 'Host did not reach match-start state.', timeoutMs)
  await assertPageText(guest, 'The match is starting.', 'gameplay-startup', 'Guest did not receive match-start state.', timeoutMs)
  await waitFor(async () => host.linkHref('Enter arena'), {
    timeoutMs,
    stage: 'gameplay-startup',
    message: 'Host did not expose the arena entry after match start.',
    details: async () => host.diagnostics(),
  })
  await waitFor(async () => guest.linkHref('Enter arena'), {
    timeoutMs,
    stage: 'gameplay-startup',
    message: 'Guest did not expose the arena entry after match start.',
    details: async () => guest.diagnostics(),
  })
  console.log('match-start state reached')

  await host.click('Enter arena')
  await guest.click('Enter arena')
  await waitFor(async () => host.pathIs('/game'), {
    timeoutMs,
    stage: 'gameplay-startup',
    message: 'Host did not navigate to the game route.',
    details: async () => host.diagnostics(),
  })
  await waitFor(async () => guest.pathIs('/game'), {
    timeoutMs,
    stage: 'gameplay-startup',
    message: 'Guest did not navigate to the game route.',
    details: async () => guest.diagnostics(),
  })
  await assertPageText(host, 'Ready to fight', 'gameplay-startup', 'Host game route did not mount the playable HUD.', timeoutMs)
  await assertPageText(guest, 'Ready to fight', 'gameplay-startup', 'Guest game route did not mount the playable HUD.', timeoutMs)
  console.log('game route mounted')
}

async function assertPageText(page, text, stage, message, timeoutMs) {
  await page.waitForText(text, { stage, message, timeoutMs })
}

async function newPage(cdp, label) {
  const { browserContextId } = await cdp.send('Target.createBrowserContext', {
    disposeOnDetach: true,
  })
  const { targetId } = await cdp.send('Target.createTarget', {
    url: 'about:blank',
    browserContextId,
  })
  const { sessionId } = await cdp.send('Target.attachToTarget', {
    targetId,
    flatten: true,
  })
  const page = new BrowserPage(cdp, targetId, sessionId, label)
  await page.init()
  return page
}

async function startPreview(appUrl) {
  console.log('starting local Cloudflare Worker preview with bun run preview:cloudflare')
  const child = spawn('bun', ['run', 'preview:cloudflare'], {
    cwd: repoRoot(),
    env: process.env,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const output = []
  child.stdout.on('data', chunk => output.push(String(chunk)))
  child.stderr.on('data', chunk => output.push(String(chunk)))

  try {
    await waitForHttp(appUrl, 120_000, () => child.exitCode !== null)
    return {
      cleanup: async () => {
        stopProcessGroup(child)
      },
    }
  } catch (error) {
    stopProcessGroup(child)
    throw new ValidationFailure('routing', `Local Worker preview did not become reachable at ${appUrl}.`, {
      cause: error instanceof Error ? error.message : String(error),
      previewOutput: tail(output.flatMap(value => value.split('\n')), 40),
    })
  }
}

async function launchChrome(chromePath, options) {
  const remoteDebuggingPort = await freePort()
  const userDataDir = await mkdtemp(path.join(os.tmpdir(), 'block-and-horde-chrome-'))
  const args = [
    `--remote-debugging-port=${remoteDebuggingPort}`,
    `--user-data-dir=${userDataDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--allow-insecure-localhost',
    '--autoplay-policy=no-user-gesture-required',
    '--use-angle=swiftshader',
    mdnsChromeFlag,
    'about:blank',
  ]

  if (!options.headed) {
    args.unshift('--headless=new')
  }

  const child = spawn(chromePath, args, {
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  const output = []
  child.stdout.on('data', chunk => output.push(String(chunk)))
  child.stderr.on('data', chunk => output.push(String(chunk)))

  try {
    const version = await waitFor(async () => {
      const response = await fetch(`http://127.0.0.1:${remoteDebuggingPort}/json/version`)
      if (!response.ok) {
        return null
      }
      return response.json()
    }, {
      timeoutMs: 15_000,
      stage: 'browser',
      message: 'Chrome did not expose a DevTools endpoint.',
      details: async () => ({
        chromeOutput: tail(output.flatMap(value => value.split('\n')), 40),
      }),
    })

    return {
      webSocketUrl: version.webSocketDebuggerUrl,
      cleanup: async () => {
        child.kill('SIGTERM')
        await rm(userDataDir, { recursive: true, force: true })
      },
    }
  } catch (error) {
    child.kill('SIGTERM')
    await rm(userDataDir, { recursive: true, force: true })
    throw error
  }
}

async function waitForHttp(appUrl, timeoutMs, shouldStop = () => false) {
  const url = new URL('/', appUrl).toString()
  await waitFor(async () => {
    if (shouldStop()) {
      throw new Error('process exited')
    }
    try {
      const response = await fetch(url)
      return response.ok
    } catch {
      return false
    }
  }, {
    timeoutMs,
    stage: 'routing',
    message: `${url} did not return a successful response.`,
  })
}

async function waitFor(readValue, options) {
  const startedAt = Date.now()
  let lastError = null

  while (Date.now() - startedAt < (options.timeoutMs ?? defaultTimeoutMs)) {
    try {
      const value = await readValue()
      if (value) {
        return value
      }
    } catch (error) {
      lastError = error
    }
    await sleep(250)
  }

  const details = options.details ? await options.details() : {}
  throw new ValidationFailure(options.stage, options.message, {
    ...details,
    lastError: lastError instanceof Error ? lastError.message : lastError,
  })
}

function parseArgs(argv) {
  const options = {
    appUrl: null,
    chromePath: null,
    timeoutMs: Number(process.env.BLOCK_AND_HORDE_MULTI_CLIENT_TIMEOUT_MS ?? defaultTimeoutMs),
    headed: false,
    help: false,
  }

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--') {
      continue
    }
    if (arg === '--help' || arg === '-h') {
      options.help = true
      continue
    }
    if (arg === '--url') {
      options.appUrl = readOptionValue(argv, index, arg)
      index += 1
      continue
    }
    if (arg === '--chrome') {
      options.chromePath = readOptionValue(argv, index, arg)
      index += 1
      continue
    }
    if (arg === '--timeout') {
      options.timeoutMs = Number(readOptionValue(argv, index, arg))
      index += 1
      continue
    }
    if (arg === '--headed') {
      options.headed = true
      continue
    }
    throw new Error(`Unknown argument: ${arg}`)
  }

  if (!Number.isInteger(options.timeoutMs) || options.timeoutMs <= 0) {
    throw new Error('--timeout must be a positive integer number of milliseconds.')
  }

  return options
}

function readOptionValue(argv, index, name) {
  const value = argv[index + 1]
  if (!value || value.startsWith('--')) {
    throw new Error(`${name} requires a value.`)
  }
  return value
}

async function resolveChromePath(explicitPath) {
  const candidates = [
    explicitPath,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    commandPath('google-chrome'),
    commandPath('chromium'),
    commandPath('chromium-browser'),
    commandPath('microsoft-edge'),
  ].filter(Boolean)

  for (const candidate of candidates) {
    if (await exists(candidate)) {
      return candidate
    }
  }

  throw new ValidationFailure('browser', 'Chrome or Chromium was not found.', {
    expected: 'Set CHROME_PATH or pass --chrome /path/to/chrome.',
  })
}

function commandPath(command) {
  const result = spawnSync('which', [command], { encoding: 'utf8' })
  return result.status === 0 ? result.stdout.trim() : null
}

async function exists(filePath) {
  try {
    await access(filePath)
    return true
  } catch {
    return false
  }
}

function normalizeAppUrl(value) {
  const url = new URL(value)
  url.pathname = '/'
  url.search = ''
  url.hash = ''
  return url.toString()
}

function repoRoot() {
  return path.resolve(new URL('..', import.meta.url).pathname)
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      if (!address || typeof address === 'string') {
        reject(new Error('Could not allocate a local port.'))
        return
      }
      const port = address.port
      server.close(() => resolve(port))
    })
  })
}

function readConsoleEntry(params) {
  const parts = params.args?.map(arg => arg.value ?? arg.description ?? '').filter(Boolean) ?? []
  return `${params.type}: ${parts.join(' ')}`
}

function tail(values, count) {
  return values.filter(value => value !== '').slice(-count)
}

function stopProcessGroup(child) {
  try {
    process.kill(-child.pid, 'SIGTERM')
  } catch {
    child.kill('SIGTERM')
  }
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function printHelp() {
  console.log(`Usage: bun run validate:multi-client [-- --url http://127.0.0.1:8787 --timeout 45000]

Launches two isolated Chrome browser contexts against the Block & Horde app and
validates the host invite, guest join, WebRTC DataChannel readiness, match-start
state, and game route mount.

Options:
  --url <url>       Use an already-running local Worker preview or deployed app.
                   Without --url, the script starts bun run preview:cloudflare.
  --chrome <path>  Chrome or Chromium executable path. CHROME_PATH also works.
  --timeout <ms>   Per-step timeout. Default: ${defaultTimeoutMs}.
  --headed         Run Chrome with a visible window.
`)
}

main().catch((error) => {
  if (error instanceof ValidationFailure) {
    console.error(`multi-client validation failed [${error.stage}]: ${error.message}`)
    if (Object.keys(error.details).length > 0) {
      console.error(JSON.stringify(error.details, null, 2))
    }
    process.exitCode = 1
    return
  }

  console.error(error)
  process.exitCode = 1
})
