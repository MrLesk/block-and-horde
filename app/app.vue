<script setup lang="ts">
import { presentationAudio } from '~/game/runtime/audio'

const route = useRoute()
const gameCanvasVisible = computed(() => route.path === '/game')

onMounted(() => presentationAudio.arm(document))
</script>

<template>
  <NuxtPage />
  <div
    v-show="gameCanvasVisible"
    id="game-canvas-root"
    class="game-canvas-root"
  >
    <canvas
      id="block-and-horde-canvas"
      class="block-and-horde-canvas"
      aria-label="Block & Horde arena"
    />
  </div>
</template>
