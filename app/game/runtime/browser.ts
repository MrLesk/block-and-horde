import type { BrowserGameRuntime } from './contracts'

declare global {
  interface Window {
    blockAndHordePresentation?: BrowserGameRuntime
  }
}

const runtimePath = '/game-runtime/block_and_horde_game.js'
const runtimeLoader = retryableAsync(async () => {
  const runtime = await import(/* @vite-ignore */ runtimePath) as BrowserGameRuntime
  await runtime.default()
  window.blockAndHordePresentation = runtime
  return runtime
})

export function loadBrowserGameRuntime(): Promise<BrowserGameRuntime> {
  return runtimeLoader.load()
}

export async function activateBrowserPresentation(): Promise<BrowserGameRuntime> {
  const runtime = await loadBrowserGameRuntime()
  runtime.setPresentationActive(true)
  runtime.startPresentation()
  return runtime
}

export async function deactivateBrowserPresentation(): Promise<void> {
  const pending = runtimeLoader.current()
  if (!pending) {
    return
  }
  try {
    const runtime = await pending
    runtime.setPresentationActive(false)
  } catch {
    window.blockAndHordePresentation = undefined
  }
}

export function retryableAsync<T>(loadValue: () => Promise<T>): {
  load: () => Promise<T>
  current: () => Promise<T> | undefined
} {
  let pending: Promise<T> | undefined
  return {
    load: () => {
      pending ??= loadValue().catch((error) => {
        pending = undefined
        throw error
      })
      return pending
    },
    current: () => pending,
  }
}
