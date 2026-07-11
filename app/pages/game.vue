<script setup lang="ts">
import { DoorOpen } from 'lucide-vue-next'

import LocalReadyRoom from '~/components/game/LocalReadyRoom.vue'
import TouchControls from '~/components/game/TouchControls.vue'

const {
  fighters,
  phase,
  starting,
  error,
  allFightersConnected,
  removeFighter,
  startMatch,
  returnToReadyRoom,
  setTouchControls,
  switchWeapon,
} = useLocalGame()
</script>

<template>
  <LocalReadyRoom
    v-if="phase === 'ready'"
    :fighters="fighters"
    :starting="starting"
    :all-fighters-connected="allFightersConnected"
    :error="error"
    @remove="removeFighter"
    @start="startMatch"
  />

  <main v-else class="pointer-events-none relative z-10 min-h-screen p-4 text-[#f4f0df]">
    <button
      type="button"
      class="pointer-events-auto inline-flex min-h-11 items-center gap-2 border border-[#8d8064]/70 bg-[#0c100d]/90 px-4 text-xs font-black uppercase tracking-[0.13em] hover:border-[#f65b4a]"
      @click="returnToReadyRoom"
    >
      <DoorOpen :size="17" />
      Leave Fight
    </button>
    <TouchControls
      @change="setTouchControls"
      @switch="switchWeapon"
    />
  </main>
</template>
