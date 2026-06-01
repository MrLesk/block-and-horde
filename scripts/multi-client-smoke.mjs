#!/usr/bin/env node

import { spawn, spawnSync } from 'node:child_process'
import { access, mkdtemp, rm } from 'node:fs/promises'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'

const defaultAppUrl = 'http://127.0.0.1:8787'
const defaultTimeoutMs = 45_000
const mdnsChromeFlag = '--disable-features=WebRtcHideLocalIpsWithMdns,CalculateNativeWinOcclusion'
const smoothnessExerciseDurationMs = 1_500
const minSmoothRenderFrameRate = 10
const maxSmoothRenderFrameGapMs = 300
const minGuestMovementWorldDistance = 0.35
const minBinaryStatePacketsDuringExercise = 5
const defaultNetworkProfile = {
  name: 'none',
  latencyMs: 0,
  jitterMs: 0,
  stateLossPercent: 0,
  seed: 1337,
}
const namedNetworkProfiles = new Map([
  ['none', defaultNetworkProfile],
  ['wifi', {
    name: 'wifi',
    latencyMs: 45,
    jitterMs: 20,
    stateLossPercent: 0.5,
    seed: 1337,
  }],
  ['wan', {
    name: 'wan',
    latencyMs: 110,
    jitterMs: 45,
    stateLossPercent: 2,
    seed: 1337,
  }],
  ['rough', {
    name: 'rough',
    latencyMs: 220,
    jitterMs: 90,
    stateLossPercent: 5,
    seed: 1337,
  }],
])

function createSmokeInstrumentationScript(networkProfile, pageLabel) {
  return `
(() => {
  if (window.__blockAndHordeSmokeInstalled) {
    return true
  }

  const networkProfile = ${JSON.stringify(networkProfile)}
  const pageLabel = ${JSON.stringify(pageLabel)}

  window.__blockAndHordeSmokeInstalled = true

  const maxSamples = 600
  const state = {
    errors: [],
    dataChannelSends: [],
    dataChannelReceives: [],
    networkImpairments: [],
    networkImpairmentTotals: {},
    networkProfile,
    pageLabel,
    renderFrames: [],
    renderFrameCount: 0,
    animationFrameCount: 0
  }

  window.__blockAndHordeSmoke = state
  window.__blockAndHordeSmokeErrors = state.errors
  window.__blockAndHordeSmokeRenderFrame = sample => {
    state.renderFrameCount += 1
    record(state.renderFrames, sample)
  }

  const record = (samples, sample) => {
    samples.push({
      ...sample,
      atMs: Math.round(performance.now())
    })
    if (samples.length > maxSamples) {
      samples.shift()
    }
  }
  const textEncoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null
  const payloadKind = data => {
    if (typeof data === 'string') {
      return 'string'
    }
    if (data instanceof ArrayBuffer) {
      return 'arraybuffer'
    }
    if (ArrayBuffer.isView(data)) {
      return 'typed-array'
    }
    if (typeof Blob !== 'undefined' && data instanceof Blob) {
      return 'blob'
    }
    return typeof data
  }
  const byteLength = data => {
    if (typeof data === 'string') {
      return textEncoder ? textEncoder.encode(data).byteLength : data.length
    }
    if (data instanceof ArrayBuffer || ArrayBuffer.isView(data)) {
      return data.byteLength
    }
    if (typeof Blob !== 'undefined' && data instanceof Blob) {
      return data.size
    }
    return 0
  }
  const messageType = data => {
    if (typeof data !== 'string') {
      return null
    }
    try {
      return JSON.parse(data).type ?? null
    } catch {
      return null
    }
  }
  const sampleFromPayload = (channel, data) => ({
    label: channel.label,
    readyState: channel.readyState,
    payloadKind: payloadKind(data),
    byteLength: byteLength(data),
    messageType: messageType(data),
    textPrefix: typeof data === 'string' ? data.slice(0, 160) : null
  })
  const enabledNetworkProfile = Number(networkProfile.latencyMs) > 0
    || Number(networkProfile.jitterMs) > 0
    || Number(networkProfile.stateLossPercent) > 0
  const random = seededRandom((Number(networkProfile.seed) || 1) + pageLabel.length)
  const clonePayload = data => {
    if (typeof data === 'string') {
      return data
    }
    if (data instanceof ArrayBuffer) {
      return data.slice(0)
    }
    if (ArrayBuffer.isView(data)) {
      return new Uint8Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength))
    }
    return data
  }
  const impairmentDelayMs = () => {
    const latencyMs = Math.max(0, Number(networkProfile.latencyMs) || 0)
    const jitterMs = Math.max(0, Number(networkProfile.jitterMs) || 0)

    return Math.max(0, Math.round(latencyMs + ((random() * 2) - 1) * jitterMs))
  }
  const shouldDropPayload = channel => {
    if (channel.label !== 'bh-state-v1') {
      return false
    }

    const lossPercent = Math.max(0, Math.min(100, Number(networkProfile.stateLossPercent) || 0))
    return lossPercent > 0 && random() * 100 < lossPercent
  }
  const impairmentTotalsFor = label => {
    const totals = state.networkImpairmentTotals[label] ?? {
      attempted: 0,
      delivered: 0,
      dropped: 0,
      delayed: 0,
      totalDelayMs: 0,
      maxDelayMs: 0
    }
    state.networkImpairmentTotals[label] = totals
    return totals
  }
  const recordImpairment = (channel, data, delayMs, dropped) => {
    const totals = impairmentTotalsFor(channel.label)
    totals.attempted += 1
    totals.totalDelayMs += delayMs
    totals.maxDelayMs = Math.max(totals.maxDelayMs, delayMs)
    if (delayMs > 0) {
      totals.delayed += 1
    }
    if (dropped) {
      totals.dropped += 1
    } else {
      totals.delivered += 1
    }
    record(state.networkImpairments, {
      pageLabel,
      label: channel.label,
      payloadKind: payloadKind(data),
      byteLength: byteLength(data),
      messageType: messageType(data),
      delayMs,
      dropped
    })
  }
  const instrumentDataChannel = channel => {
    if (!channel || channel.__blockAndHordeSmokeInstrumented) {
      return
    }

    Object.defineProperty(channel, '__blockAndHordeSmokeInstrumented', {
      value: true
    })

    const originalSend = channel.send.bind(channel)
    channel.send = data => {
      const sample = sampleFromPayload(channel, data)
      record(state.dataChannelSends, sample)

      if (!enabledNetworkProfile) {
        return originalSend(data)
      }

      const delayMs = impairmentDelayMs()
      const dropped = shouldDropPayload(channel)
      recordImpairment(channel, data, delayMs, dropped)
      if (dropped) {
        return undefined
      }

      const payload = clonePayload(data)
      if (delayMs === 0) {
        return originalSend(payload)
      }

      setTimeout(() => {
        if (channel.readyState === 'open') {
          originalSend(payload)
        }
      }, delayMs)
      return undefined
    }
    channel.addEventListener('message', event => {
      record(state.dataChannelReceives, sampleFromPayload(channel, event.data))
    })
  }

  window.addEventListener('error', event => {
    state.errors.push(String(event.error?.stack ?? event.message ?? 'window error'))
  })
  window.addEventListener('unhandledrejection', event => {
    state.errors.push(String(event.reason?.stack ?? event.reason ?? 'unhandled rejection'))
  })

  if (typeof RTCPeerConnection !== 'undefined') {
    const originalCreateDataChannel = RTCPeerConnection.prototype.createDataChannel
    RTCPeerConnection.prototype.createDataChannel = function(label, options) {
      const channel = originalCreateDataChannel.call(this, label, options)
      instrumentDataChannel(channel)
      return channel
    }

    const listenerMap = new WeakMap()
    const wrapDataChannelListener = listener => {
      if (!listener || (typeof listener !== 'function' && typeof listener.handleEvent !== 'function')) {
        return listener
      }

      let wrapped = listenerMap.get(listener)
      if (!wrapped) {
        wrapped = function(event) {
          instrumentDataChannel(event.channel)
          if (typeof listener === 'function') {
            return listener.call(this, event)
          }
          return listener.handleEvent.call(listener, event)
        }
        listenerMap.set(listener, wrapped)
      }

      return wrapped
    }

    const originalAddEventListener = RTCPeerConnection.prototype.addEventListener
    const originalRemoveEventListener = RTCPeerConnection.prototype.removeEventListener

    RTCPeerConnection.prototype.addEventListener = function(type, listener, options) {
      return originalAddEventListener.call(
        this,
        type,
        type === 'datachannel' ? wrapDataChannelListener(listener) : listener,
        options
      )
    }
    RTCPeerConnection.prototype.removeEventListener = function(type, listener, options) {
      return originalRemoveEventListener.call(
        this,
        type,
        type === 'datachannel' ? listenerMap.get(listener) ?? listener : listener,
        options
      )
    }
  }

  if (typeof window.requestAnimationFrame === 'function') {
    const originalRequestAnimationFrame = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = callback => originalRequestAnimationFrame(time => {
      state.animationFrameCount += 1
      return callback(time)
    })
  }

  return true
})()

function seededRandom(seed) {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 4294967296
  }
}
`
}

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
  constructor(cdp, targetId, sessionId, label, networkProfile) {
    this.cdp = cdp
    this.targetId = targetId
    this.sessionId = sessionId
    this.label = label
    this.instrumentationScript = createSmokeInstrumentationScript(networkProfile, label)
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
        const exception = message.params.exceptionDetails
        this.consoleEntries.push(`exception: ${exception?.exception?.description ?? exception?.text ?? 'unknown exception'}`)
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
    await this.cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: this.instrumentationScript,
    }, this.sessionId)
    await this.evaluate(this.instrumentationScript)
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

  async smokeSummary() {
    return this.evaluate(`
      (() => {
        const smoke = window.__blockAndHordeSmoke ?? {
          errors: [],
          dataChannelSends: [],
          dataChannelReceives: [],
          renderFrames: [],
          renderFrameCount: 0,
          animationFrameCount: 0
        }
        const summarize = samples => samples.reduce((summary, sample) => {
          const label = sample.label ?? 'unknown'
          const current = summary[label] ?? {
            total: 0,
            binary: 0,
            string: 0,
            bytes: 0,
            messageTypes: {}
          }

          current.total += 1
          current.bytes += sample.byteLength ?? 0
          if (sample.payloadKind === 'string') {
            current.string += 1
          } else {
            current.binary += 1
          }
          if (sample.messageType) {
            current.messageTypes[sample.messageType] = (current.messageTypes[sample.messageType] ?? 0) + 1
          }
          summary[label] = current
          return summary
        }, {})
        const stateSends = smoke.dataChannelSends.filter(sample => sample.label === 'bh-state-v1')
        const stateReceives = smoke.dataChannelReceives.filter(sample => sample.label === 'bh-state-v1')

        return {
          nowMs: Math.round(performance.now()),
          animationFrameCount: smoke.animationFrameCount,
          renderFrameCount: smoke.renderFrameCount,
          errorCount: smoke.errors.length,
          errors: smoke.errors.slice(-8),
          networkProfile: smoke.networkProfile,
          networkImpairmentTotals: smoke.networkImpairmentTotals ?? {},
          sendsByLabel: summarize(smoke.dataChannelSends),
          receivesByLabel: summarize(smoke.dataChannelReceives),
          stateBinarySendCount: stateSends.filter(sample => sample.payloadKind !== 'string').length,
          stateBinaryReceiveCount: stateReceives.filter(sample => sample.payloadKind !== 'string').length,
          stateJsonGameplaySendCount: stateSends.filter(sample => sample.messageType === 'host.snapshot').length,
          recentRenderFrames: smoke.renderFrames.slice(-180),
          recentNetworkImpairments: (smoke.networkImpairments ?? []).slice(-24),
          recentSends: smoke.dataChannelSends.slice(-12),
          recentReceives: smoke.dataChannelReceives.slice(-12)
        }
      })()
    `)
  }

  async diagnosticSmokeSummary() {
    const summary = await this.smokeSummary()

    return {
      ...summary,
      recentRenderFrames: tail(summary.recentRenderFrames ?? [], 12),
      recentNetworkImpairments: tail(summary.recentNetworkImpairments ?? [], 8),
      recentSends: tail(summary.recentSends ?? [], 8),
      recentReceives: tail(summary.recentReceives ?? [], 8),
    }
  }

  async roomCode() {
    return this.evaluate(`
      (() => {
        const normalize = value => value.replace(/\\s+/g, ' ').trim()
        const button = Array.from(document.querySelectorAll('button'))
          .find(candidate => (candidate.getAttribute('title') ?? '').toLowerCase().includes('room code'))
        const text = normalize(button?.textContent ?? '')
        return text && text !== 'Creating' ? text : null
      })()
    `)
  }

  async click(label) {
    await this.cdp.send('Target.activateTarget', { targetId: this.targetId })
    await this.cdp.send('Page.bringToFront', {}, this.sessionId)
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
        element.scrollIntoView({ block: 'center', inline: 'center' })
        const rect = element.getBoundingClientRect()
        if (rect.width <= 0 || rect.height <= 0) {
          return { ok: false, reason: 'not-visible' }
        }
        element.click()
        return {
          ok: true,
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2
        }
      })()
    `)

    if (!result.ok) {
      throw new ValidationFailure('gameplay-startup', `${this.label} could not click "${label}".`, {
        reason: result.reason,
        diagnostics: await this.diagnostics(),
      })
    }

    await this.cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: result.x,
      y: result.y,
      button: 'none',
    }, this.sessionId)
    await this.cdp.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x: result.x,
      y: result.y,
      button: 'left',
      buttons: 1,
      clickCount: 1,
    }, this.sessionId)
    await this.cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: result.x,
      y: result.y,
      button: 'left',
      buttons: 0,
      clickCount: 1,
    }, this.sessionId)
  }

  async pressMouseFire() {
    await this.cdp.send('Target.activateTarget', { targetId: this.targetId })
    await this.cdp.send('Page.bringToFront', {}, this.sessionId)
    const viewport = await this.evaluate('({ width: window.innerWidth, height: window.innerHeight })')
    const x = Math.max(1, Math.round(viewport.width * 0.28))
    const y = Math.max(1, Math.round(viewport.height * 0.5))

    await this.cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x,
      y,
      button: 'none',
      buttons: 0,
    }, this.sessionId)
    await this.dispatchPointerEvent('pointermove', x, y, 0, -1)
    await this.cdp.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x,
      y,
      button: 'left',
      buttons: 1,
      clickCount: 1,
    }, this.sessionId)
    await this.dispatchPointerEvent('pointerdown', x, y, 1, 0)
    for (let attempt = 0; attempt < 10; attempt += 1) {
      await this.dispatchSpaceKey(true)
      await sleep(50)
    }
  }

  async pressLeftShift() {
    await this.cdp.send('Target.activateTarget', { targetId: this.targetId })
    await this.cdp.send('Page.bringToFront', {}, this.sessionId)
    for (let attempt = 0; attempt < 10; attempt += 1) {
      await this.evaluate(`
        (() => {
          window.dispatchEvent(new KeyboardEvent('keydown', {
            key: 'Shift',
            code: 'ShiftLeft',
            bubbles: true,
            cancelable: true
          }))
          return true
        })()
      `)
      await sleep(50)
    }
  }

  async holdMouseMoveAndFire(durationMs) {
    await this.cdp.send('Target.activateTarget', { targetId: this.targetId })
    await this.cdp.send('Page.bringToFront', {}, this.sessionId)
    const viewport = await this.evaluate('({ width: window.innerWidth, height: window.innerHeight })')
    const x = Math.max(1, Math.round(viewport.width * 0.28))
    const y = Math.max(1, Math.round(viewport.height * 0.5))
    const startedAt = Date.now()

    await this.cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x,
      y,
      button: 'none',
      buttons: 0,
    }, this.sessionId)
    await this.dispatchPointerEvent('pointermove', x, y, 0, -1)
    await this.cdp.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x,
      y,
      button: 'left',
      buttons: 1,
      clickCount: 1,
    }, this.sessionId)
    await this.dispatchPointerEvent('pointerdown', x, y, 1, 0)

    while (Date.now() - startedAt < durationMs) {
      await this.dispatchSpaceKey(true)
      await this.cdp.send('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x,
        y,
        button: 'left',
        buttons: 1,
      }, this.sessionId)
      await this.dispatchPointerEvent('pointermove', x, y, 1, -1)
      await sleep(50)
    }

    await this.dispatchSpaceKey(false)
    await this.cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x,
      y,
      button: 'left',
      buttons: 0,
      clickCount: 1,
    }, this.sessionId)
    await this.dispatchPointerEvent('pointerup', x, y, 0, 0)
  }

  async dispatchSpaceKey(pressed) {
    await this.evaluate(`
      (() => {
        window.dispatchEvent(new KeyboardEvent(${JSON.stringify(pressed ? 'keydown' : 'keyup')}, {
          key: ' ',
          code: 'Space',
          bubbles: true,
          cancelable: true,
          repeat: ${pressed ? 'true' : 'false'}
        }))
        return true
      })()
    `)
  }

  async dispatchPointerEvent(type, x, y, buttons, button) {
    await this.evaluate(`
      (() => {
        const init = {
          clientX: ${JSON.stringify(x)},
          clientY: ${JSON.stringify(y)},
          buttons: ${JSON.stringify(buttons)},
          button: ${JSON.stringify(button)},
          pointerType: 'mouse',
          bubbles: true,
          cancelable: true
        }
        window.dispatchEvent(typeof PointerEvent === 'function'
          ? new PointerEvent(${JSON.stringify(type)}, init)
          : new MouseEvent(${JSON.stringify(type.replace('pointer', 'mouse'))}, init))
        return true
      })()
    `)
  }

  async diagnostics() {
    return {
      label: this.label,
      url: await this.evaluate('location.href').catch(() => 'unavailable'),
      bodyText: String(await this.bodyText().catch(() => '')).slice(0, 1800),
      pageErrors: await this.evaluate('window.__blockAndHordeSmokeErrors ?? []').catch(() => []),
      smoke: await this.diagnosticSmokeSummary().catch(() => null),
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
  const networkProfile = resolveNetworkProfile(options)
  let devServer = null
  let chrome = null
  let cdp = null
  const pages = []

  try {
    if (!options.appUrl && !process.env.BLOCK_AND_HORDE_APP_URL) {
      devServer = await startDevServer(appUrl)
    } else {
      await waitForHttp(appUrl, 15_000)
    }

    chrome = await launchChrome(chromePath, options)
    cdp = await CdpConnection.connect(chrome.webSocketUrl)

    const host = await newPage(cdp, 'host', networkProfile)
    const guest = await newPage(cdp, 'guest', networkProfile)
    pages.push(host, guest)

    await validateRoomFlow({
      appUrl,
      host,
      guest,
      timeoutMs: options.timeoutMs,
      networkProfile,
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
    await devServer?.cleanup()
  }
}

async function validateRoomFlow({ appUrl, host, guest, timeoutMs, networkProfile }) {
  console.log(`app: ${appUrl}`)
  console.log(`chrome mDNS handling: ${mdnsChromeFlag}`)
  console.log(`network profile: ${formatNetworkProfile(networkProfile)}`)

  await host.navigate(new URL('/lobby/host?new=1', appUrl).toString())
  await assertPageText(host, 'Host lobby', 'routing', 'Host lobby route did not render.', timeoutMs)

  await assertPageText(host, 'Copy Invite Link', 'signaling', 'Host room did not expose the invite control.', timeoutMs)
  const roomCode = await waitFor(async () => host.roomCode(), {
    timeoutMs,
    stage: 'signaling',
    message: 'Host room did not create a room code.',
    details: async () => host.diagnostics(),
  })
  const inviteUrl = new URL(`/invite/${roomCode}`, appUrl).toString()
  console.log(`host room created: ${inviteUrl}`)

  await guest.navigate(inviteUrl)
  await assertPageText(guest, 'Guest lobby', 'routing', 'Guest invite route did not render.', timeoutMs)
  await assertPageText(guest, 'Press a control to join as a fighter.', 'routing', 'Guest lobby did not show input choices.', timeoutMs)

  await guest.pressMouseFire()
  await assertPageText(guest, 'P1', 'peer-connection', 'Guest input selection did not activate the guest fighter.', timeoutMs)
  await assertPageText(guest, 'Mouse + Space', 'peer-connection', 'Guest did not show the selected input.', timeoutMs)
  await assertPageText(host, '1 in room', 'peer-connection', 'Host did not observe the active online fighter.', timeoutMs)
  await assertPageText(host, 'P1', 'peer-connection', 'Host did not show the online fighter with a sequential roster badge.', timeoutMs)
  console.log('peer connection and guest input selection propagated')

  await host.pressLeftShift()
  await host.waitFor(() => {
    const text = document.body?.innerText ?? ''
    return text.includes('P1') && text.includes('P2') && text.toLowerCase().includes('2 in room')
  }, {
    stage: 'peer-connection',
    message: 'Host local fighter did not append after the online fighter.',
    timeoutMs,
  })

  await host.click('Start Match')
  await assertPageText(host, 'Wave 1', 'gameplay-startup', 'Host did not mount the running arena HUD.', timeoutMs)
  await assertPageText(guest, 'Wave 1', 'gameplay-startup', 'Guest did not mount the running arena HUD.', timeoutMs)
  console.log('running arena mounted')

  await guest.pressMouseFire()
  await assertBevyLightyearStateTraffic(host, timeoutMs)
  await assertRenderLoopsAdvance(host, guest, timeoutMs)
  console.log('Bevy Lightyear binary state traffic and render loops observed')

  const smoothness = await assertSustainedGuestSmoothness(host, guest, timeoutMs)
  console.log(`sustained guest movement and firing stayed responsive (${formatSmoothnessResult(smoothness)})`)

  await restartToLobby(host, guest, roomCode, timeoutMs)
  console.log('host restart returned both clients to the lobby')

  const stateTrafficBeforeSecondStart = await host.smokeSummary()
  await host.click('Start Match')
  await assertPageText(host, 'Wave 1', 'gameplay-startup', 'Host did not restart into the running arena HUD.', timeoutMs)
  await assertPageText(guest, 'Wave 1', 'gameplay-startup', 'Guest did not restart into the running arena HUD.', timeoutMs)
  await assertBevyLightyearStateTraffic(host, timeoutMs, stateTrafficBeforeSecondStart)
  await assertRenderLoopsAdvance(host, guest, timeoutMs)
  console.log('second match start stayed on Bevy Lightyear binary state traffic')

  await restartToLobby(host, guest, roomCode, timeoutMs)
  await assertGuestLeavePreservesHostRoom(host, guest, roomCode, appUrl, timeoutMs)
  console.log('guest leave removed the online fighter while preserving the host room')
}

async function assertPageText(page, text, stage, message, timeoutMs) {
  await page.waitForText(text, { stage, message, timeoutMs })
}

async function assertBevyLightyearStateTraffic(host, timeoutMs, baseline = null) {
  await waitFor(async () => {
    const summary = await host.smokeSummary()

    if (summary.stateJsonGameplaySendCount > 0) {
      throw new Error('Host sent JSON gameplay state on the state channel.')
    }

    return summary.stateBinarySendCount > (baseline?.stateBinarySendCount ?? 0) ? summary : null
  }, {
    timeoutMs,
    stage: 'gameplay-startup',
    message: 'Host did not send binary Bevy Lightyear state traffic.',
    details: async () => host.diagnostics(),
  })
}

async function restartToLobby(host, guest, roomCode, timeoutMs) {
  await host.click('Pause')
  await assertPageText(host, 'Paused', 'gameplay-startup', 'Host did not show the paused HUD before restart.', timeoutMs)
  await assertPageText(guest, 'Paused', 'gameplay-startup', 'Guest did not receive the paused HUD before restart.', timeoutMs)
  await host.click('Restart')

  await host.waitFor(() => {
    const text = document.body?.innerText ?? ''
    const lowerText = text.toLowerCase()

    return lowerText.includes('host lobby')
      && text.includes('P1')
      && text.includes('P2')
      && lowerText.includes('2 in room')
  }, {
    stage: 'gameplay-startup',
    message: 'Host did not return to the lobby with the same fighters after restart.',
    timeoutMs,
  })
  await guest.waitFor(() => {
    const text = document.body?.innerText ?? ''
    const lowerText = text.toLowerCase()

    return lowerText.includes('guest lobby')
      && text.includes('P1')
      && text.includes('P2')
      && lowerText.includes('2 in room')
  }, {
    stage: 'gameplay-startup',
    message: 'Guest did not return to the lobby with the same fighters after restart.',
    timeoutMs,
  })
  await waitFor(async () => await host.roomCode() === roomCode, {
    timeoutMs,
    stage: 'gameplay-startup',
    message: 'Host restart changed the room code.',
    details: async () => ({
      host: await host.diagnostics(),
      guest: await guest.diagnostics(),
    }),
  })
}

async function assertGuestLeavePreservesHostRoom(host, guest, roomCode, appUrl, timeoutMs) {
  await guest.click('Leave Room')
  await waitFor(async () => {
    const url = await guest.evaluate('location.href').catch(() => '')
    return normalizeAppUrl(url) === appUrl
  }, {
    timeoutMs,
    stage: 'gameplay-startup',
    message: 'Guest did not navigate home after leaving the room.',
    details: async () => ({
      host: await host.diagnostics(),
      guest: await guest.diagnostics(),
    }),
  })
  await host.waitFor(() => {
    const text = document.body?.innerText ?? ''
    const lowerText = text.toLowerCase()

    return lowerText.includes('host lobby')
      && lowerText.includes('1 in room')
      && text.includes('P1')
      && lowerText.includes('wasd + l shift')
      && !text.includes('P2')
  }, {
    stage: 'gameplay-startup',
    message: 'Host did not remove the guest fighter after guest leave.',
    timeoutMs,
  })
  await waitFor(async () => await host.roomCode() === roomCode, {
    timeoutMs,
    stage: 'gameplay-startup',
    message: 'Guest leave changed or closed the host room.',
    details: async () => ({
      host: await host.diagnostics(),
      guest: await guest.diagnostics(),
    }),
  })
}

async function assertRenderLoopsAdvance(host, guest, timeoutMs) {
  const beforeHost = await host.smokeSummary()
  const beforeGuest = await guest.smokeSummary()

  await waitFor(async () => {
    const hostSummary = await host.smokeSummary()
    const guestSummary = await guest.smokeSummary()
    const hostAdvanced = hostSummary.animationFrameCount > beforeHost.animationFrameCount + 3
    const guestAdvanced = guestSummary.animationFrameCount > beforeGuest.animationFrameCount + 3

    return hostAdvanced && guestAdvanced
      ? { host: hostSummary, guest: guestSummary }
      : null
  }, {
    timeoutMs,
    stage: 'gameplay-startup',
    message: 'Host and guest render loops did not keep advancing after match start.',
    details: async () => ({
      host: await host.diagnostics(),
      guest: await guest.diagnostics(),
    }),
  })
}

async function assertSustainedGuestSmoothness(host, guest, timeoutMs) {
  const beforeHost = await host.smokeSummary()
  const beforeGuest = await guest.smokeSummary()

  await guest.holdMouseMoveAndFire(smoothnessExerciseDurationMs)
  await sleep(250)
  const afterHost = await host.smokeSummary()
  const afterGuest = await guest.smokeSummary()
  const result = sustainedSmoothnessResult(beforeHost, beforeGuest, afterHost, afterGuest)

  if (result.ok) {
    return result
  }

  throw new ValidationFailure('gameplay-startup', 'Sustained guest movement and firing stalled or stopped responding.', {
    smoothness: result,
    host: await host.diagnostics(),
    guest: await guest.diagnostics(),
    timeoutMs,
  })
}

function sustainedSmoothnessResult(beforeHost, beforeGuest, afterHost, afterGuest) {
  if (!afterHost || !afterGuest) {
    return {
      ok: false,
      reason: 'missing-summary',
    }
  }

  const hostRender = renderSmoothnessStats(beforeHost, afterHost)
  const guestRender = renderSmoothnessStats(beforeGuest, afterGuest)
  const guestMovement = focusedPlayerMovementStats(beforeGuest, afterGuest)
  const binaryStatePacketDelta = afterHost.stateBinarySendCount - beforeHost.stateBinarySendCount
  const jsonGameplayStateCount = afterHost.stateJsonGameplaySendCount
  const issues = []

  if (hostRender.frameRate < minSmoothRenderFrameRate) {
    issues.push(`host render rate ${hostRender.frameRate.toFixed(1)} fps`)
  }
  if (guestRender.frameRate < minSmoothRenderFrameRate) {
    issues.push(`guest render rate ${guestRender.frameRate.toFixed(1)} fps`)
  }
  if (hostRender.maxFrameGapMs > maxSmoothRenderFrameGapMs) {
    issues.push(`host render gap ${hostRender.maxFrameGapMs} ms`)
  }
  if (guestRender.maxFrameGapMs > maxSmoothRenderFrameGapMs) {
    issues.push(`guest render gap ${guestRender.maxFrameGapMs} ms`)
  }
  if (guestMovement.distance < minGuestMovementWorldDistance) {
    issues.push(`guest movement ${guestMovement.distance.toFixed(2)} world units`)
  }
  if (binaryStatePacketDelta < minBinaryStatePacketsDuringExercise) {
    issues.push(`binary state packets ${binaryStatePacketDelta}`)
  }
  if (jsonGameplayStateCount > 0) {
    issues.push(`JSON gameplay state sends ${jsonGameplayStateCount}`)
  }

  return {
    ok: issues.length === 0,
    reason: issues.join('; ') || null,
    thresholds: {
      minSmoothRenderFrameRate,
      maxSmoothRenderFrameGapMs,
      minGuestMovementWorldDistance,
      minBinaryStatePacketsDuringExercise,
    },
    hostRender,
    guestRender,
    guestMovement,
    binaryStatePacketDelta,
    jsonGameplayStateCount,
    hostNetwork: networkImpairmentStats(afterHost.networkImpairmentTotals),
    guestNetwork: networkImpairmentStats(afterGuest.networkImpairmentTotals),
  }
}

function formatSmoothnessResult(result) {
  return [
    `host ${result.hostRender.frameRate.toFixed(1)} fps`,
    `guest ${result.guestRender.frameRate.toFixed(1)} fps`,
    `guest movement ${result.guestMovement.distance.toFixed(2)} wu`,
    `state packets +${result.binaryStatePacketDelta}`,
    `network host ${formatNetworkStats(result.hostNetwork)}`,
    `guest ${formatNetworkStats(result.guestNetwork)}`,
  ].join(', ')
}

function networkImpairmentStats(totals) {
  const values = Object.values(totals ?? {})

  return values.reduce((summary, value) => {
    summary.attempted += value.attempted ?? 0
    summary.delivered += value.delivered ?? 0
    summary.dropped += value.dropped ?? 0
    summary.maxDelayMs = Math.max(summary.maxDelayMs, value.maxDelayMs ?? 0)
    summary.totalDelayMs += value.totalDelayMs ?? 0
    return summary
  }, {
    attempted: 0,
    delivered: 0,
    dropped: 0,
    totalDelayMs: 0,
    maxDelayMs: 0,
  })
}

function formatNetworkStats(stats) {
  const averageDelayMs = stats.attempted > 0 ? stats.totalDelayMs / stats.attempted : 0

  return `${stats.delivered}/${stats.attempted} delivered, ${stats.dropped} dropped, avg ${averageDelayMs.toFixed(0)} ms, max ${stats.maxDelayMs} ms`
}

function renderSmoothnessStats(before, after) {
  const elapsedMs = Math.max(1, after.nowMs - before.nowMs)
  const frameCountDelta = Math.max(0, after.renderFrameCount - before.renderFrameCount)
  const frames = recentRenderFramesSince(after, before.nowMs)
  const gaps = frames.slice(1).map((frame, index) => frame.atMs - frames[index].atMs)

  return {
    elapsedMs,
    frameCountDelta,
    frameRate: frameCountDelta * 1000 / elapsedMs,
    sampledFrameCount: frames.length,
    maxFrameGapMs: gaps.length > 0 ? Math.max(...gaps) : elapsedMs,
  }
}

function focusedPlayerMovementStats(before, after) {
  const frames = recentRenderFramesSince(after, before.nowMs)
  const focusedPlayerId = [...frames].reverse().find(frame => frame.focusedPlayerId)?.focusedPlayerId ?? null
  const positions = focusedPlayerId
    ? frames
      .map(frame => frame.players.find(player => player.id === focusedPlayerId))
      .filter(Boolean)
    : []
  const first = positions[0] ?? null
  const farthestDistance = first
    ? positions.reduce((distance, position) => Math.max(distance, pointDistance(first, position)), 0)
    : 0

  return {
    focusedPlayerId,
    sampleCount: positions.length,
    distance: farthestDistance,
    first,
    last: positions[positions.length - 1] ?? null,
  }
}

function recentRenderFramesSince(summary, sinceAtMs) {
  return (summary.recentRenderFrames ?? []).filter(frame => frame.atMs >= sinceAtMs)
}

function pointDistance(left, right) {
  return Math.hypot(right.x - left.x, right.y - left.y)
}

async function newPage(cdp, label, networkProfile) {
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
  const page = new BrowserPage(cdp, targetId, sessionId, label, networkProfile)
  await page.init()
  return page
}

async function startDevServer(appUrl) {
  console.log('starting local multiplayer dev server with bun run dev')
  const child = spawn('bun', ['run', 'dev'], {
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
    throw new ValidationFailure('routing', `Local multiplayer dev server did not become reachable at ${appUrl}.`, {
      cause: error instanceof Error ? error.message : String(error),
      devOutput: tail(output.flatMap(value => value.split('\n')), 40),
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
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--allow-insecure-localhost',
    '--autoplay-policy=no-user-gesture-required',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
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
    networkProfile: process.env.BLOCK_AND_HORDE_NETWORK_PROFILE ?? 'none',
    networkLatencyMs: readOptionalNumber(process.env.BLOCK_AND_HORDE_NETWORK_LATENCY_MS),
    networkJitterMs: readOptionalNumber(process.env.BLOCK_AND_HORDE_NETWORK_JITTER_MS),
    networkStateLossPercent: readOptionalNumber(process.env.BLOCK_AND_HORDE_NETWORK_STATE_LOSS_PERCENT),
    networkSeed: readOptionalNumber(process.env.BLOCK_AND_HORDE_NETWORK_SEED),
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
    if (arg === '--network-profile') {
      options.networkProfile = readOptionValue(argv, index, arg)
      index += 1
      continue
    }
    if (arg === '--network-latency-ms') {
      options.networkLatencyMs = Number(readOptionValue(argv, index, arg))
      index += 1
      continue
    }
    if (arg === '--network-jitter-ms') {
      options.networkJitterMs = Number(readOptionValue(argv, index, arg))
      index += 1
      continue
    }
    if (arg === '--network-state-loss-percent') {
      options.networkStateLossPercent = Number(readOptionValue(argv, index, arg))
      index += 1
      continue
    }
    if (arg === '--network-seed') {
      options.networkSeed = Number(readOptionValue(argv, index, arg))
      index += 1
      continue
    }
    throw new Error(`Unknown argument: ${arg}`)
  }

  if (!Number.isInteger(options.timeoutMs) || options.timeoutMs <= 0) {
    throw new Error('--timeout must be a positive integer number of milliseconds.')
  }
  assertOptionalNonNegativeNumber(options.networkLatencyMs, '--network-latency-ms')
  assertOptionalNonNegativeNumber(options.networkJitterMs, '--network-jitter-ms')
  assertOptionalNonNegativeNumber(options.networkStateLossPercent, '--network-state-loss-percent')
  assertOptionalNonNegativeNumber(options.networkSeed, '--network-seed')
  if (options.networkStateLossPercent !== null && options.networkStateLossPercent > 100) {
    throw new Error('--network-state-loss-percent must be between 0 and 100.')
  }

  return options
}

function resolveNetworkProfile(options) {
  const profileName = String(options.networkProfile ?? 'none').toLowerCase()
  const baseProfile = namedNetworkProfiles.get(profileName)

  if (!baseProfile) {
    throw new Error(`Unknown --network-profile: ${options.networkProfile}. Expected one of: ${[...namedNetworkProfiles.keys()].join(', ')}.`)
  }

  const profile = {
    ...baseProfile,
    name: profileName,
  }

  if (options.networkLatencyMs !== null) {
    profile.latencyMs = options.networkLatencyMs
  }
  if (options.networkJitterMs !== null) {
    profile.jitterMs = options.networkJitterMs
  }
  if (options.networkStateLossPercent !== null) {
    profile.stateLossPercent = options.networkStateLossPercent
  }
  if (options.networkSeed !== null) {
    profile.seed = options.networkSeed
  }

  return profile
}

function formatNetworkProfile(profile) {
  return `${profile.name} (${profile.latencyMs} ms one-way latency, ±${profile.jitterMs} ms jitter, ${profile.stateLossPercent}% state-channel loss, seed ${profile.seed})`
}

function readOptionalNumber(value) {
  return value === undefined || value === null || value === '' ? null : Number(value)
}

function assertOptionalNonNegativeNumber(value, name) {
  if (value === null) {
    return
  }
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${name} must be a non-negative number.`)
  }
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
state, Bevy Lightyear binary state traffic, and running host and guest render
loops, then drives sustained guest movement and firing to catch stalls and severe lag
regressions. It also verifies restart-to-lobby, second match start, and guest
leave from the restarted lobby.

Options:
  --url <url>       Use an already-running local dev server or deployed app.
                   Without --url, the script starts bun run dev.
  --chrome <path>  Chrome or Chromium executable path. CHROME_PATH also works.
  --timeout <ms>   Per-step timeout. Default: ${defaultTimeoutMs}.
  --network-profile <name>
                   Harness-only DataChannel impairment profile:
                   none, wifi, wan, or rough. Default: none.
  --network-latency-ms <ms>
                   Override one-way DataChannel delay for the selected profile.
  --network-jitter-ms <ms>
                   Override random per-message jitter around the one-way delay.
  --network-state-loss-percent <0-100>
                   Override random packet loss on the unreliable state channel.
                   The reliable control channel is delayed but not dropped.
  --network-seed <number>
                   Deterministic seed for jitter and loss sampling.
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
