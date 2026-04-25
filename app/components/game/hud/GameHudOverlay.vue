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
  <div class="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between gap-4 p-3 text-[#f4f0df] sm:p-5">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <section class="min-w-48 border border-[#f4f0df]/20 bg-[#10130f]/80 p-3 shadow-xl shadow-black/30 backdrop-blur-sm">
        <div class="flex flex-wrap items-center gap-2">
          <span
            class="border px-2 py-1 text-xs font-black uppercase"
            :class="statusClass(state.statusTone)"
          >
            {{ state.statusLabel }}
          </span>
          <button
            v-for="action in state.topActions"
            :key="action.action"
            type="button"
            class="pointer-events-auto border px-3 py-1.5 text-xs font-black uppercase transition"
            :class="actionClass(action.tone)"
            @click="sendAction(action.action)"
          >
            {{ action.label }}
          </button>
        </div>
        <dl class="mt-3 grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt class="text-xs font-bold uppercase text-[#79896f]">
              Wave
            </dt>
            <dd class="mt-1 font-black text-[#f4f0df]">
              {{ state.waveLabel }}
            </dd>
          </div>
          <div>
            <dt class="text-xs font-bold uppercase text-[#79896f]">
              Threat
            </dt>
            <dd class="mt-1 font-black text-[#f65b4a]">
              {{ state.enemyPressure.label }}
            </dd>
            <dd class="mt-0.5 text-xs font-bold uppercase text-[#d9d0b8]">
              {{ state.enemyPressure.detailLabel }}
            </dd>
          </div>
        </dl>
      </section>

      <section class="border border-[#f4f0df]/20 bg-[#10130f]/80 p-3 text-right shadow-xl shadow-black/30 backdrop-blur-sm">
        <dl class="grid grid-cols-3 gap-4 text-sm">
          <div>
            <dt class="text-xs font-bold uppercase text-[#79896f]">
              Score
            </dt>
            <dd class="mt-1 font-black">
              {{ state.scoreLabel }}
            </dd>
          </div>
          <div>
            <dt class="text-xs font-bold uppercase text-[#79896f]">
              Time
            </dt>
            <dd class="mt-1 font-black">
              {{ state.survivalTimeLabel }}
            </dd>
          </div>
          <div>
            <dt class="text-xs font-bold uppercase text-[#79896f]">
              Defeated
            </dt>
            <dd class="mt-1 font-black">
              {{ state.enemyPressure.defeatedCount }}
            </dd>
          </div>
        </dl>
      </section>

      <section
        v-if="state.roomHealth.visible"
        class="max-w-sm border p-3 shadow-xl shadow-black/30 backdrop-blur-sm"
        :class="healthClass(state.roomHealth.tone)"
        aria-live="polite"
      >
        <p class="text-xs font-black uppercase tracking-[0.18em] text-[#f4c95d]">
          Room health
        </p>
        <p class="mt-2 text-sm font-black">
          {{ state.roomHealth.title }}
        </p>
        <p class="mt-1 text-sm leading-6 text-[#d9d0b8]">
          {{ state.roomHealth.detail }}
        </p>
      </section>
    </div>

    <section
      v-if="state.flowPanel"
      class="pointer-events-auto absolute inset-0 z-20 grid place-items-center bg-[#10130f]/65 px-4 backdrop-blur-sm"
      aria-live="polite"
    >
      <div class="w-full max-w-md border border-[#f4f0df]/25 bg-[#10130f]/95 p-5 shadow-2xl shadow-black/45 sm:p-6">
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
            <dd class="mt-1 text-xl font-black">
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

    <div class="grid gap-3 md:grid-cols-[minmax(0,1fr)_16rem]">
      <section class="grid gap-2 sm:grid-cols-2">
        <article
          v-for="player in state.players"
          :key="player.id"
          class="border bg-[#10130f]/82 p-3 shadow-xl shadow-black/30 backdrop-blur-sm"
          :class="player.isDown ? 'border-[#ff7a68]/45' : player.isLocal ? 'border-[#67d8ff]/45' : 'border-[#b9c7a7]/45'"
        >
          <div class="flex items-center justify-between gap-3">
            <div>
              <p
                class="text-sm font-black uppercase"
                :class="player.isLocal ? 'text-[#67d8ff]' : 'text-[#b9c7a7]'"
              >
                {{ player.label }}
              </p>
              <p
                class="mt-1 text-xs font-bold uppercase"
                :class="player.isDown ? 'text-[#ffb0a5]' : 'text-[#d9d0b8]'"
              >
                {{ player.statusLabel }}
              </p>
            </div>
            <p class="text-right text-xl font-black tabular-nums">
              {{ player.health }}<span class="text-sm text-[#79896f]">/{{ player.maxHealth }}</span>
            </p>
          </div>
          <div class="mt-3 h-2 border border-[#f4f0df]/15 bg-[#080a07]">
            <div
              class="h-full"
              :class="player.isDown ? 'bg-[#ff7a68]' : 'bg-[#67d8ff]'"
              :style="{ width: `${player.healthPercent}%` }"
            />
          </div>
        </article>
      </section>

      <section class="border border-[#f4f0df]/20 bg-[#10130f]/82 p-3 shadow-xl shadow-black/30 backdrop-blur-sm">
        <p class="text-xs font-bold uppercase text-[#79896f]">
          Weapon
        </p>
        <p class="mt-1 text-2xl font-black">
          {{ state.localPlayer.weaponLabel }}
        </p>
        <dl class="mt-3 grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt class="text-xs font-bold uppercase text-[#79896f]">
              Ammo
            </dt>
            <dd class="mt-1 font-black">
              {{ state.localPlayer.ammoLabel }}
            </dd>
          </div>
          <div>
            <dt class="text-xs font-bold uppercase text-[#79896f]">
              Status
            </dt>
            <dd class="mt-1 font-black">
              {{ state.localPlayer.statusLabel }}
            </dd>
          </div>
        </dl>
      </section>
    </div>
  </div>
</template>
