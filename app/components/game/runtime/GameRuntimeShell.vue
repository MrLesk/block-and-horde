<script setup lang="ts">
import { computed, onMounted, onUnmounted, shallowRef } from 'vue'

import {
  createGameRuntime,
  type GameRuntimeController,
  type GameRuntimeSnapshot,
} from '~/game/runtime'

let animationFrameId: number | null = null
let runtime: GameRuntimeController | null = null

const snapshot = shallowRef<GameRuntimeSnapshot | null>(null)

const markerStyle = computed(() => {
  const intent = snapshot.value?.input.movementIntent ?? { x: 0, y: 0 }

  return {
    transform: `translate(calc(-50% + ${intent.x * 30}px), calc(-50% + ${intent.y * 30}px))`,
  }
})

const viewportLabel = computed(() => {
  const viewport = snapshot.value?.shell.viewport

  if (!viewport) {
    return ''
  }

  return `${viewport.width} x ${viewport.height}`
})

onMounted(() => {
  const instance = createGameRuntime(window)
  runtime = instance
  instance.start()

  const syncSnapshot = () => {
    snapshot.value = instance.snapshot()
    animationFrameId = window.requestAnimationFrame(syncSnapshot)
  }

  syncSnapshot()
})

onUnmounted(() => {
  if (animationFrameId !== null) {
    window.cancelAnimationFrame(animationFrameId)
  }

  runtime?.cleanup()
  runtime = null
  snapshot.value = null
})
</script>

<template>
  <section class="mx-auto flex min-h-screen w-full max-w-6xl flex-col gap-4 px-4 py-6 text-[#f4f0df] sm:px-6">
    <header class="flex flex-col justify-between gap-3 border-b border-[#f4f0df]/15 pb-4 sm:flex-row sm:items-end">
      <div>
        <p class="text-xs font-bold uppercase tracking-[0.22em] text-[#b9c7a7]">
          Block & Horde
        </p>
        <h1 class="text-3xl font-black sm:text-5xl">
          Arena standby
        </h1>
      </div>
      <dl
        v-if="snapshot"
        class="grid grid-cols-3 gap-2 text-right text-xs font-bold uppercase tracking-[0.14em] text-[#d9d0b8]"
      >
        <div>
          <dt class="text-[#79896f]">
            Runtime
          </dt>
          <dd>{{ snapshot.shell.status }}</dd>
        </div>
        <div>
          <dt class="text-[#79896f]">
            Focus
          </dt>
          <dd>{{ snapshot.shell.focused ? 'active' : 'paused' }}</dd>
        </div>
        <div>
          <dt class="text-[#79896f]">
            View
          </dt>
          <dd>{{ viewportLabel }}</dd>
        </div>
      </dl>
    </header>

    <div
      class="relative min-h-[420px] flex-1 overflow-hidden border border-[#f4f0df]/20 bg-[#10130f] shadow-2xl shadow-black/35"
      aria-label="Placeholder arena scene"
    >
      <div class="absolute inset-0 runtime-grid" />
      <div class="absolute inset-6 border-4 border-[#d9d0b8]/40" />
      <div class="absolute left-1/2 top-1/2 h-28 w-28 -translate-x-1/2 -translate-y-1/2 border border-[#65a867]/55 bg-[#65a867]/10" />
      <div class="absolute left-1/2 top-0 h-10 w-24 -translate-x-1/2 bg-[#f65b4a]/45" />
      <div class="absolute bottom-0 left-1/2 h-10 w-24 -translate-x-1/2 bg-[#f65b4a]/45" />
      <div class="absolute left-0 top-1/2 h-24 w-10 -translate-y-1/2 bg-[#f65b4a]/45" />
      <div class="absolute right-0 top-1/2 h-24 w-10 -translate-y-1/2 bg-[#f65b4a]/45" />
      <div
        class="absolute left-1/2 top-1/2 h-9 w-9 border-2 border-[#f4f0df] bg-[#f65b4a] shadow-[0_0_26px_rgba(246,91,74,0.65)] transition-transform duration-75"
        :style="markerStyle"
      />
    </div>
  </section>
</template>

<style scoped>
.runtime-grid {
  background-image:
    linear-gradient(rgba(244, 240, 223, 0.08) 1px, transparent 1px),
    linear-gradient(90deg, rgba(244, 240, 223, 0.08) 1px, transparent 1px);
  background-size: 44px 44px;
}
</style>
