<script setup lang="ts">
import { Gamepad2, Keyboard, LogOut, Play, Unplug, X } from 'lucide-vue-next'

import type { LocalFighter } from '~/game/runtime/contracts'

const props = defineProps<{
  fighters: LocalFighter[]
  starting: boolean
  allFightersConnected: boolean
  error: string
}>()

const emit = defineEmits<{
  remove: [playerId: string]
  start: []
}>()

const controllerSlotsLeft = computed(() => 16 - props.fighters.length)
</script>

<template>
  <main class="pointer-events-none relative z-10 min-h-screen overflow-y-auto p-4 text-[#f4f0df] sm:p-8">
    <section class="pointer-events-auto mx-auto grid min-h-[calc(100vh-4rem)] w-full max-w-6xl content-center gap-6 lg:grid-cols-[1fr_22rem]">
      <div class="border border-[#8d8064]/65 bg-[#0a0d0a]/94 shadow-2xl shadow-black/50">
        <header class="border-b border-[#8d8064]/40 p-5 sm:p-7">
          <p class="text-xs font-black uppercase tracking-[0.24em] text-[#f65b4a]">
            Local Fight
          </p>
          <h1 class="mt-2 text-4xl font-black uppercase tracking-[0.04em] sm:text-6xl">
            Ready Room
          </h1>
          <p class="mt-3 max-w-2xl font-semibold leading-6 text-[#c9c0aa]">
            Fight from this screen with a keyboard or touchscreen. Press any button on another controller to add a fighter.
          </p>
        </header>

        <div class="grid gap-px bg-[#8d8064]/25 sm:grid-cols-2 xl:grid-cols-3">
          <article
            v-for="fighter in fighters"
            :key="fighter.playerId"
            :data-player-id="fighter.playerId"
            class="relative min-h-32 bg-[#10140f] p-5"
          >
            <div class="flex items-start justify-between gap-4">
              <div class="flex size-11 items-center justify-center border border-[#8d8064]/50 bg-black/30 text-[#f65b4a]">
                <Keyboard v-if="fighter.controls === 'keyboard-touch'" :size="22" />
                <Gamepad2 v-else :size="24" />
              </div>
              <button
                v-if="fighter.controls === 'gamepad'"
                type="button"
                class="grid size-8 place-items-center border border-[#8d8064]/40 text-[#b9c7a7] transition hover:border-[#f65b4a] hover:text-[#f65b4a]"
                :aria-label="`Remove Player ${fighter.playerNumber}`"
                @click="emit('remove', fighter.playerId)"
              >
                <X :size="16" />
              </button>
            </div>
            <p class="mt-4 text-xl font-black uppercase tracking-[0.08em]">
              Player {{ fighter.playerNumber }}
            </p>
            <div
              class="mt-2 flex items-center gap-2 text-xs font-black uppercase tracking-[0.14em]"
              :class="fighter.connected ? 'text-[#9ccc82]' : 'text-[#ff9b72]'"
            >
              <Unplug v-if="!fighter.connected" :size="14" />
              {{ fighter.connected ? 'Ready' : 'Reconnect controller' }}
            </div>
            <p class="mt-2 truncate text-sm font-semibold text-[#a89f89]">
              {{ fighter.controls === 'keyboard-touch' ? 'Keyboard, mouse, or touch' : fighter.gamepadName }}
            </p>
          </article>

          <div
            v-if="controllerSlotsLeft > 0"
            class="grid min-h-32 place-items-center bg-[#0d100c] p-5 text-center text-[#8e9781]"
          >
            <div>
              <Gamepad2 :size="24" class="mx-auto" />
              <p class="mt-3 text-xs font-black uppercase tracking-[0.14em]">
                {{ controllerSlotsLeft }} controller {{ controllerSlotsLeft === 1 ? 'slot' : 'slots' }} open
              </p>
            </div>
          </div>
        </div>

        <footer class="flex flex-col gap-4 border-t border-[#8d8064]/40 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-7">
          <p v-if="error" role="alert" class="max-w-xl text-sm font-bold text-[#ff9b72]">
            {{ error }}
          </p>
          <p v-else-if="!allFightersConnected" class="max-w-xl text-sm font-bold text-[#ff9b72]">
            Reconnect every joined controller before starting.
          </p>
          <p v-else class="text-sm font-bold text-[#b9c7a7]">
            {{ fighters.length }} {{ fighters.length === 1 ? 'fighter' : 'fighters' }} ready
          </p>
          <button
            type="button"
            class="inline-flex min-h-12 items-center justify-center gap-3 border border-[#f65b4a] bg-[#f65b4a] px-6 text-sm font-black uppercase tracking-[0.14em] text-[#160b09] transition enabled:hover:bg-[#ff725f] disabled:cursor-not-allowed disabled:border-[#65594b] disabled:bg-[#302d27] disabled:text-[#777164]"
            :disabled="starting || !allFightersConnected"
            @click="emit('start')"
          >
            <Play :size="18" fill="currentColor" />
            {{ starting ? 'Opening Arena' : 'Start Fight' }}
          </button>
        </footer>
      </div>

      <aside class="border border-[#8d8064]/55 bg-[#0a0d0a]/94 p-6">
        <p class="text-xs font-black uppercase tracking-[0.2em] text-[#f65b4a]">
          Controls
        </p>
        <dl class="mt-5 space-y-5 text-sm">
          <div>
            <dt class="font-black uppercase tracking-[0.1em]">Keyboard + Mouse</dt>
            <dd class="mt-1 font-semibold leading-6 text-[#b9c7a7]">WASD to move. Aim and fire with the mouse. Q/E or the wheel changes gear.</dd>
          </div>
          <div>
            <dt class="font-black uppercase tracking-[0.1em]">Controller</dt>
            <dd class="mt-1 font-semibold leading-6 text-[#b9c7a7]">Left stick moves, right stick aims, right trigger fires, and bumpers change gear.</dd>
          </div>
          <div>
            <dt class="font-black uppercase tracking-[0.1em]">Touchscreen</dt>
            <dd class="mt-1 font-semibold leading-6 text-[#b9c7a7]">Use the left side to move and the right side to aim and fire.</dd>
          </div>
        </dl>
        <NuxtLink
          to="/"
          class="mt-8 inline-flex items-center gap-2 text-sm font-black uppercase tracking-[0.13em] text-[#b9c7a7] transition hover:text-[#f4f0df]"
        >
          <LogOut :size="17" />
          Back Home
        </NuxtLink>
      </aside>
    </section>
  </main>
</template>
