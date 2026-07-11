interface PresentationRuntime {
  createMatchAuthority: (seed: bigint) => {
    registerPlayer: (registration: string) => string
    snapshot: () => string
  }
  default: () => Promise<unknown>
  presentSnapshot: (snapshot: string) => void
  presentationActive: () => boolean
  setPresentationActive: (active: boolean) => void
  startPresentation: () => void
}

declare global {
  interface Window {
    blockAndHordePresentation?: PresentationRuntime
  }
}

let runtimePromise: Promise<PresentationRuntime> | undefined
const runtimePath = '/game-runtime/block_and_horde_game.js'

export default defineNuxtPlugin((nuxtApp) => {
  const route = useRoute()

  nuxtApp.hook('page:finish', async () => {
    if (route.path !== '/game') {
      if (runtimePromise) {
        const runtime = await runtimePromise
        runtime.setPresentationActive(false)
        document.querySelector<HTMLCanvasElement>('#block-and-horde-canvas')
          ?.setAttribute('data-presentation-active', String(runtime.presentationActive()))
      }
      return
    }

    await nextTick()
    const canvas = document.querySelector<HTMLCanvasElement>('#block-and-horde-canvas')
    if (!canvas) {
      throw new Error('The arena canvas is missing.')
    }

    try {
      const runtime = await loadRuntime()
      runtime.setPresentationActive(true)
      runtime.startPresentation()
      canvas.dataset.presentation = 'mounted'
      canvas.dataset.presentationActive = String(runtime.presentationActive())
    } catch (error) {
      canvas.dataset.presentation = 'failed'
      console.error('The arena could not start.', error)
    }
  })
})

function loadRuntime(): Promise<PresentationRuntime> {
  runtimePromise ??= import(/* @vite-ignore */ runtimePath)
    .then(async (runtime: PresentationRuntime) => {
      await runtime.default()
      window.blockAndHordePresentation = runtime
      return runtime
    })
  return runtimePromise
}
