<script setup lang="ts">
import GameRuntimeShell from '~/components/game/runtime/GameRuntimeShell.vue'
</script>

<template>
  <main class="min-h-screen bg-[#10130f]">
    <ClientOnly>
      <GameRuntimeShell />
    </ClientOnly>
  </main>
</template>
