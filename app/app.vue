<script setup lang="ts">
const route = useRoute()
const gameCanvasVisible = computed(() => route.path === '/game')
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
