import {
  activateBrowserPresentation,
  deactivateBrowserPresentation,
} from '~/game/runtime/browser'

export default defineNuxtPlugin((nuxtApp) => {
  const route = useRoute()

  nuxtApp.hook('page:finish', async () => {
    if (route.path !== '/game') {
      await deactivateBrowserPresentation()
      document.querySelector<HTMLCanvasElement>('#block-and-horde-canvas')
        ?.setAttribute('data-presentation-active', 'false')
      return
    }

    await nextTick()
    const canvas = document.querySelector<HTMLCanvasElement>('#block-and-horde-canvas')
    if (!canvas) {
      throw new Error('The arena canvas is missing.')
    }

    try {
      const runtime = await activateBrowserPresentation()
      canvas.dataset.presentation = 'mounted'
      canvas.dataset.presentationActive = String(runtime.presentationActive())
    } catch (error) {
      canvas.dataset.presentation = 'failed'
      console.error('The arena could not start.', error)
    }
  })
})
