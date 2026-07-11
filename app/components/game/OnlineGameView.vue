<script setup lang="ts">
import ArenaHud from './ArenaHud.vue'
import PauseOverlay from './PauseOverlay.vue'
import ResultsOverlay from './ResultsOverlay.vue'
import TouchControls from './TouchControls.vue'

const {
  error,
  fighters,
  isHost,
  phase,
  snapshot,
  resumeMatch,
  endFight,
  fightAgain,
  returnToReadyRoom,
  setTouchControls,
  switchWeapon,
  requestTouchPause,
} = useOnlineGame()

const hasTouchFighter = computed(() => fighters.value.some(fighter => fighter.controls === 'touch'))
</script>

<template>
  <main class="pointer-events-none relative z-10 min-h-screen text-[#f4f0df]">
    <div v-if="error" role="alert" class="pointer-events-auto fixed left-1/2 top-5 z-50 -translate-x-1/2 border border-[#ff806f]/60 bg-[#1e0f0d] px-5 py-3 text-sm font-bold text-[#ffb09d]">
      {{ error }}
    </div>
    <ArenaHud v-if="snapshot" :snapshot="snapshot" :fighters="fighters" />
    <TouchControls
      v-if="phase === 'running' && (!isHost || hasTouchFighter)"
      :always="hasTouchFighter"
      @change="setTouchControls"
      @switch="switchWeapon"
      @pause="requestTouchPause"
    />
    <PauseOverlay
      v-if="phase === 'paused'"
      :controls="isHost"
      @resume="resumeMatch"
      @end="endFight"
    />
    <ResultsOverlay
      v-if="phase === 'results' && snapshot?.result"
      :result="snapshot.result"
      :controls="isHost"
      @restart="fightAgain"
      @ready="returnToReadyRoom"
    />
  </main>
</template>
