<script setup lang="ts">
import ArenaHud from './ArenaHud.vue'
import LocalReadyRoom from './LocalReadyRoom.vue'
import PauseOverlay from './PauseOverlay.vue'
import ResultsOverlay from './ResultsOverlay.vue'
import TouchControls from './TouchControls.vue'

const {
  fighters,
  phase,
  starting,
  error,
  snapshot,
  allFightersConnected,
  claimControls,
  removeFighter,
  startMatch,
  returnToReadyRoom,
  resumeMatch,
  endFight,
  fightAgain,
  setTouchControls,
  switchWeapon,
  requestTouchPause,
} = useLocalGame()

const hasTouchFighter = computed(() => fighters.value.some(fighter => fighter.controls === 'touch'))
</script>

<template>
  <LocalReadyRoom
    v-if="phase === 'ready'"
    :fighters="fighters"
    :starting="starting"
    :all-fighters-connected="allFightersConnected"
    :error="error"
    @claim="claimControls"
    @remove="removeFighter"
    @start="startMatch"
  />

  <main v-else class="pointer-events-none relative z-10 min-h-screen text-[#f4f0df]">
    <ArenaHud v-if="snapshot" :snapshot="snapshot" :fighters="fighters" />
    <TouchControls
      v-if="phase === 'running' && hasTouchFighter"
      always
      @change="setTouchControls"
      @switch="switchWeapon"
      @pause="requestTouchPause"
    />
    <PauseOverlay
      v-if="phase === 'paused'"
      @resume="resumeMatch"
      @end="endFight"
    />
    <ResultsOverlay
      v-if="phase === 'results' && snapshot?.result"
      :result="snapshot.result"
      @restart="fightAgain"
      @ready="returnToReadyRoom"
    />
  </main>
</template>
