<script setup lang="ts">
import { Gamepad2, Home, RotateCcw, Skull, Timer, Trophy } from 'lucide-vue-next'

import type { MatchResult } from '~/game/runtime/contracts'
import { formatElapsedTicks, formatScore, resultHeading } from '~/game/runtime/hud'

withDefaults(defineProps<{ result: MatchResult, controls?: boolean }>(), { controls: true })

const emit = defineEmits<{
  restart: []
  ready: []
}>()
</script>

<template>
  <div class="pointer-events-auto fixed inset-0 z-40 grid place-items-center overflow-y-auto bg-[#050605]/82 p-4 backdrop-blur-[3px]" role="dialog" aria-modal="true" aria-labelledby="results-title">
    <section class="my-auto w-full max-w-2xl border border-[#8d8064]/70 bg-[#0b0e0b] shadow-2xl shadow-black/70">
      <header class="border-b border-[#8d8064]/35 p-6 sm:p-8">
        <p class="text-xs font-black uppercase tracking-[0.22em] text-[#f65b4a]">Run complete</p>
        <h1 id="results-title" class="mt-2 text-3xl font-black uppercase tracking-[0.035em] sm:text-5xl">{{ resultHeading(result.reason) }}</h1>
        <p class="mt-3 font-semibold text-[#b9c7a7]">The room is still together. Reset the arena whenever you are ready.</p>
      </header>
      <dl class="grid grid-cols-2 gap-px bg-[#8d8064]/25 sm:grid-cols-4">
        <div class="result-stat"><Trophy :size="18" /><dt>Score</dt><dd>{{ formatScore(result.score) }}</dd></div>
        <div class="result-stat"><Skull :size="18" /><dt>Defeats</dt><dd>{{ result.enemyDefeats }}</dd></div>
        <div class="result-stat"><Gamepad2 :size="18" /><dt>Wave</dt><dd>{{ result.waveReached }}</dd></div>
        <div class="result-stat"><Timer :size="18" /><dt>Time</dt><dd>{{ formatElapsedTicks(result.survivalTimeTicks) }}</dd></div>
      </dl>
      <div class="grid gap-3 p-6 sm:grid-cols-2 sm:p-8">
        <button v-if="controls" type="button" class="arena-action arena-action-primary sm:col-span-2" autofocus @click="emit('restart')">
          <RotateCcw :size="18" /> Fight Again
        </button>
        <button v-if="controls" type="button" class="arena-action" @click="emit('ready')">Ready Room</button>
        <p v-if="!controls" class="self-center text-center text-sm font-bold text-[#b9c7a7]">Waiting for the host to start the next fight.</p>
        <NuxtLink to="/" class="arena-action"><Home :size="18" /> Back Home</NuxtLink>
      </div>
    </section>
  </div>
</template>

<style scoped>
.result-stat {
  display: grid;
  grid-template-columns: auto 1fr;
  align-items: center;
  gap: 0.35rem 0.5rem;
  min-height: 6.5rem;
  padding: 1rem;
  background: #10140f;
}

.result-stat dt {
  font-size: 0.62rem;
  font-weight: 900;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: #a89f89;
}

.result-stat dd {
  grid-column: 1 / -1;
  margin: 0;
  font-size: 1.35rem;
  font-weight: 900;
}
</style>
