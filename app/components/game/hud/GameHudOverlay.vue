<script setup lang="ts">
import type { GameHudAction, GameHudActionTone, GameHudState } from '~/game/hud'

defineProps<{
  state: GameHudState
}>()

const emit = defineEmits<{
  (event: GameHudAction): void
}>()

function sendAction(action: GameHudAction): void {
  emit(action)
}

function actionClass(tone: GameHudActionTone): string {
  switch (tone) {
    case 'primary':
      return 'border-[#f65b4a] bg-[#f65b4a] text-[#10130f] hover:bg-[#ff725f]'
    case 'secondary':
      return 'border-[#f4f0df]/30 bg-[#10130f]/80 text-[#f4f0df] hover:border-[#67d8ff] hover:text-[#67d8ff]'
    case 'danger':
      return 'border-[#ff7a68]/50 bg-[#2a1512]/90 text-[#ffb0a5] hover:border-[#ff7a68] hover:text-[#f4f0df]'
  }
}

function statusClass(tone: GameHudState['statusTone']): string {
  switch (tone) {
    case 'ready':
      return 'border-[#67d8ff]/45 bg-[#10202a]/90 text-[#67d8ff]'
    case 'active':
      return 'border-[#b9c7a7]/45 bg-[#172015]/90 text-[#b9c7a7]'
    case 'paused':
      return 'border-[#f4c95d]/45 bg-[#2a2110]/90 text-[#f4c95d]'
    case 'danger':
      return 'border-[#ff7a68]/50 bg-[#2a1512]/90 text-[#ffb0a5]'
    case 'ended':
      return 'border-[#f4f0df]/30 bg-[#151914]/95 text-[#f4f0df]'
  }
}

function healthClass(tone: GameHudState['roomHealth']['tone']): string {
  switch (tone) {
    case 'warning':
      return 'border-[#f4c95d]/45 bg-[#2a2110]/90 text-[#f4f0df]'
    case 'danger':
      return 'border-[#ff7a68]/55 bg-[#2a1512]/92 text-[#f4f0df]'
  }
}
</script>

<template>
  <div class="pointer-events-none absolute inset-0 z-10 text-[#f4f0df]">
    <section class="absolute left-1/2 top-3 flex w-[min(26rem,calc(100%-2rem))] -translate-x-1/2 flex-wrap items-center justify-center gap-2 text-center sm:top-4">
      <span
        class="border px-2 py-1 text-[0.65rem] font-black uppercase tracking-[0.14em]"
        :class="statusClass(state.statusTone)"
      >
        {{ state.statusLabel }}
      </span>
      <span class="bg-[#090c09]/62 px-2 py-1 text-[0.7rem] font-black uppercase tracking-[0.12em] text-[#f4f0df] backdrop-blur-sm">
        {{ state.waveLabel }}
      </span>
      <span class="bg-[#160d0b]/66 px-2 py-1 text-[0.7rem] font-black uppercase tracking-[0.12em] text-[#f65b4a] backdrop-blur-sm">
        {{ state.enemyPressure.label }}
      </span>
      <span class="bg-[#090c09]/62 px-2 py-1 text-[0.7rem] font-black uppercase tracking-[0.12em] text-[#d9d0b8] backdrop-blur-sm">
        {{ state.scoreLabel }} / {{ state.survivalTimeLabel }}
      </span>
      <button
        v-for="action in state.topActions"
        :key="action.action"
        type="button"
        class="pointer-events-auto border px-2 py-1 text-[0.65rem] font-black uppercase tracking-[0.12em] transition"
        :class="actionClass(action.tone)"
        @click="sendAction(action.action)"
      >
        {{ action.label }}
      </button>
    </section>

    <section
      v-if="state.flowPanel"
      class="pointer-events-auto absolute inset-0 z-20 grid place-items-center bg-[#080a08]/68 px-4 backdrop-blur-sm"
      aria-live="polite"
    >
      <div class="w-full max-w-md border border-[#f4f0df]/24 bg-[#090c09]/96 p-5 shadow-2xl shadow-black/50 sm:p-6">
        <p class="text-sm font-black uppercase text-[#f65b4a]">
          {{ state.flowPanel.badgeLabel }}
        </p>
        <h2 class="mt-3 text-3xl font-black leading-tight">
          {{ state.flowPanel.title }}
        </h2>
        <p class="mt-3 text-base leading-7 text-[#d9d0b8]">
          {{ state.flowPanel.body }}
        </p>

        <dl
          v-if="state.flowPanel.resultStats.length > 0"
          class="mt-5 grid grid-cols-2 gap-3 border-t border-[#f4f0df]/15 pt-4 sm:grid-cols-4"
        >
          <div
            v-for="stat in state.flowPanel.resultStats"
            :key="stat.label"
          >
            <dt class="text-xs font-bold uppercase text-[#79896f]">
              {{ stat.label }}
            </dt>
            <dd class="mt-1 text-xl font-black tabular-nums">
              {{ stat.value }}
            </dd>
          </div>
        </dl>

        <div class="mt-6 grid gap-2 sm:grid-cols-2">
          <button
            v-for="action in state.flowPanel.actions"
            :key="action.action"
            type="button"
            class="border px-4 py-3 text-sm font-black uppercase transition"
            :class="actionClass(action.tone)"
            @click="sendAction(action.action)"
          >
            {{ action.label }}
          </button>
        </div>
      </div>
    </section>

    <section
      v-if="state.roomHealth.visible"
      class="absolute bottom-4 left-1/2 w-[min(24rem,calc(100%-2rem))] -translate-x-1/2 border p-3 text-center shadow-xl shadow-black/35 backdrop-blur-sm"
      :class="healthClass(state.roomHealth.tone)"
      aria-live="polite"
    >
      <p class="text-xs font-black uppercase text-[#f4c95d]">
        Smoothness
      </p>
      <p class="mt-1 text-sm font-black">
        {{ state.roomHealth.title }}
      </p>
      <p class="mt-1 text-xs leading-5 text-[#d9d0b8]">
        {{ state.roomHealth.detail }}
      </p>
    </section>
  </div>
</template>
