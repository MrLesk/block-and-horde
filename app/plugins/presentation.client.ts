interface PresentationRuntime {
  default: () => Promise<unknown>
  startPresentation: () => void
}

let runtimePromise: Promise<PresentationRuntime> | undefined
const runtimePath = '/game-runtime/block_and_horde_game.js'

export default defineNuxtPlugin((nuxtApp) => {
  const route = useRoute()

  nuxtApp.hook('page:finish', async () => {
    if (route.path !== '/game') {
      return
    }

    await nextTick()
    const canvas = document.querySelector<HTMLCanvasElement>('#block-and-horde-canvas')
    if (!canvas) {
      throw new Error('The arena canvas is missing.')
    }

    try {
      const runtime = await loadRuntime()
      runtime.startPresentation()
      canvas.dataset.presentation = 'mounted'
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
      return runtime
    })
  return runtimePromise
}
