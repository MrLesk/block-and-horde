<script setup lang="ts">
import { onMounted, onUnmounted, useTemplateRef } from 'vue'

import {
  createBevyPresentationProofRenderer,
  type BevyPresentationArenaObjectSnapshot,
  type BevyPresentationProofRenderer,
} from '~/game/bevy-core'
import { createLocalPlayableSimulationConfig } from '~/game/runtime'

let animationFrameId: number | null = null
let disposed = false
let renderer: BevyPresentationProofRenderer | null = null
let resizeObserver: ResizeObserver | null = null

const proofHost = useTemplateRef<HTMLElement>('proofHost')

onMounted(() => {
  void mountProofRenderer()
})

onUnmounted(() => {
  disposed = true

  if (animationFrameId !== null) {
    window.cancelAnimationFrame(animationFrameId)
    animationFrameId = null
  }

  resizeObserver?.disconnect()
  resizeObserver = null
  window.removeEventListener('focus', handleFocus)
  window.removeEventListener('blur', handleBlur)
  renderer?.destroy()
  renderer = null
})

async function mountProofRenderer(): Promise<void> {
  const host = proofHost.value

  if (!host) {
    throw new Error('Bevy presentation proof host is missing.')
  }

  const proofRenderer = await createBevyPresentationProofRenderer(host, {
    arenaObjects: proofArenaObjects(),
  })

  if (disposed) {
    proofRenderer.destroy()
    return
  }

  renderer = proofRenderer
  resizeObserver = new ResizeObserver(() => {
    renderer?.resize()
  })
  resizeObserver.observe(host)
  window.addEventListener('focus', handleFocus)
  window.addEventListener('blur', handleBlur)
  animationFrameId = window.requestAnimationFrame(renderProofFrame)
}

function renderProofFrame(): void {
  if (disposed) {
    return
  }

  renderer?.renderFrame()
  animationFrameId = window.requestAnimationFrame(renderProofFrame)
}

function handleFocus(): void {
  renderer?.setFocused(true)
}

function handleBlur(): void {
  renderer?.setFocused(false)
}

function proofArenaObjects(): BevyPresentationArenaObjectSnapshot[] {
  return (createLocalPlayableSimulationConfig([]).arenaObjects ?? []).map(arenaObject => ({
    id: arenaObject.id,
    kind: arenaObject.kind,
    status: 'intact',
    position: arenaObject.position,
    size: arenaObject.size,
    solid: arenaObject.solid,
  }))
}
</script>

<template>
  <section class="relative h-screen w-full p-2 sm:p-4" aria-label="Bevy renderer proof">
    <div class="relative h-full overflow-hidden border border-[#67d8ff]/25 bg-[#080a08] shadow-2xl shadow-black/45 outline outline-1 outline-black/60">
      <div
        ref="proofHost"
        class="absolute inset-0"
        aria-label="Bevy arena proof"
      />
    </div>
  </section>
</template>
