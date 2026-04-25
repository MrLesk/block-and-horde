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

function readinessClass(tone: GameHudState['localPlayer']['weaponReadinessTone']): string {
  switch (tone) {
    case 'ready':
      return 'bg-[#67d8ff]'
    case 'recovering':
      return 'bg-[#f4c95d]'
    case 'empty':
      return 'bg-[#ff7a68]'
  }
}

function reviveClass(tone: NonNullable<GameHudState['localPlayer']['reviveTone']>): string {
  switch (tone) {
    case 'active':
      return 'bg-[#f4c95d]'
    case 'blocked':
      return 'bg-[#ff7a68]'
    case 'inactive':
      return 'bg-[#b9c7a7]'
  }
}
</script>

<template>
  <div class="pointer-events-none absolute inset-0 z-10 grid grid-rows-[auto_1fr_auto] gap-3 p-3 text-[#f4f0df] sm:p-4">
    <div class="grid items-start gap-3 md:grid-cols-[minmax(16rem,20rem)_minmax(16rem,1fr)_minmax(16rem,20rem)]">
      <section class="justify-self-start border border-[#f4f0df]/18 bg-[#090c09]/78 p-3 shadow-xl shadow-black/35 backdrop-blur-sm">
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
        <p class="mt-3 text-2xl font-black leading-none text-[#f4f0df]">
          {{ state.waveLabel }}
        </p>
      </section>

      <section class="justify-self-center border border-[#f65b4a]/30 bg-[#160d0b]/78 p-3 text-center shadow-xl shadow-black/35 backdrop-blur-sm md:min-w-72">
        <p class="text-xs font-black uppercase text-[#b9867c]">
          Pressure
        </p>
        <p class="mt-1 text-2xl font-black text-[#f65b4a]">
          {{ state.enemyPressure.label }}
        </p>
        <p class="mt-1 text-xs font-bold uppercase text-[#d9d0b8]">
          {{ state.enemyPressure.detailLabel }}
        </p>
      </section>

      <section class="justify-self-end border border-[#f4f0df]/18 bg-[#090c09]/78 p-3 text-right shadow-xl shadow-black/35 backdrop-blur-sm">
        <dl class="grid grid-cols-3 gap-4 text-sm">
          <div>
            <dt class="text-xs font-bold uppercase text-[#79896f]">
              Score
            </dt>
            <dd class="mt-1 font-black tabular-nums">
              {{ state.scoreLabel }}
            </dd>
          </div>
          <div>
            <dt class="text-xs font-bold uppercase text-[#79896f]">
              Time
            </dt>
            <dd class="mt-1 font-black tabular-nums">
              {{ state.survivalTimeLabel }}
            </dd>
          </div>
          <div>
            <dt class="text-xs font-bold uppercase text-[#79896f]">
              Defeated
            </dt>
            <dd class="mt-1 font-black tabular-nums">
              {{ state.enemyPressure.defeatedCount }}
            </dd>
          </div>
        </dl>
      </section>
    </div>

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

    <div class="self-end">
      <section
        v-if="state.roomHealth.visible"
        class="mb-3 max-w-sm border p-3 shadow-xl shadow-black/35 backdrop-blur-sm"
        :class="healthClass(state.roomHealth.tone)"
        aria-live="polite"
      >
        <p class="text-xs font-black uppercase text-[#f4c95d]">
          Smoothness
        </p>
        <p class="mt-2 text-sm font-black">
          {{ state.roomHealth.title }}
        </p>
        <p class="mt-1 text-sm leading-6 text-[#d9d0b8]">
          {{ state.roomHealth.detail }}
        </p>
      </section>

      <div class="grid gap-3 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <section class="grid gap-2 sm:grid-cols-2">
          <article
            v-for="player in state.players"
            :key="player.id"
            class="border bg-[#090c09]/82 p-3 shadow-xl shadow-black/35 backdrop-blur-sm"
            :class="player.isDown ? 'border-[#ff7a68]/48' : player.isLocal ? 'border-[#67d8ff]/48' : 'border-[#f4c95d]/45'"
          >
            <div class="flex items-center justify-between gap-3">
              <div>
                <p
                  class="text-sm font-black uppercase"
                  :class="player.isLocal ? 'text-[#67d8ff]' : 'text-[#f4c95d]'"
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
                :class="player.isDown ? 'bg-[#ff7a68]' : player.isLocal ? 'bg-[#67d8ff]' : 'bg-[#f4c95d]'"
                :style="{ width: `${player.healthPercent}%` }"
              />
            </div>
            <div
              v-if="player.reviveTone && player.reviveLabel"
              class="mt-3"
            >
              <div class="flex items-center justify-between gap-3 text-xs font-bold uppercase text-[#79896f]">
                <span>Revive</span>
                <span class="text-[#f4f0df]">{{ player.reviveLabel }}</span>
              </div>
              <div class="mt-2 h-2 border border-[#f4f0df]/15 bg-[#080a07]">
                <div
                  class="h-full"
                  :class="reviveClass(player.reviveTone)"
                  :style="{ width: `${player.reviveProgressPercent}%` }"
                />
              </div>
            </div>
          </article>
        </section>

        <section class="border border-[#f4f0df]/18 bg-[#090c09]/82 p-3 shadow-xl shadow-black/35 backdrop-blur-sm">
          <p class="text-xs font-bold uppercase text-[#79896f]">
            Weapon
          </p>
          <p class="mt-1 text-2xl font-black">
            {{ state.localPlayer.weaponLabel }}
          </p>
          <p class="mt-1 text-xs font-bold uppercase text-[#d9d0b8]">
            {{ state.localPlayer.weaponDetailLabel }}
          </p>
          <div class="mt-3">
            <div class="flex items-center justify-between gap-3 text-xs font-bold uppercase text-[#79896f]">
              <span>Readiness</span>
              <span class="text-[#f4f0df]">{{ state.localPlayer.weaponStatusLabel }}</span>
            </div>
            <div class="mt-2 h-2 border border-[#f4f0df]/15 bg-[#080a07]">
              <div
                class="h-full"
                :class="readinessClass(state.localPlayer.weaponReadinessTone)"
                :style="{ width: `${state.localPlayer.weaponReadinessPercent}%` }"
              />
            </div>
          </div>
          <dl class="mt-3 grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt class="text-xs font-bold uppercase text-[#79896f]">
                Ammo
              </dt>
              <dd class="mt-1 font-black tabular-nums">
                {{ state.localPlayer.ammoLabel }}
              </dd>
            </div>
            <div>
              <dt class="text-xs font-bold uppercase text-[#79896f]">
                Player
              </dt>
              <dd class="mt-1 font-black">
                {{ state.localPlayer.statusLabel }}
              </dd>
            </div>
          </dl>
        </section>
      </div>
    </div>
  </div>
</template>
