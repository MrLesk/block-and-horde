<script setup lang="ts">
import { LogOut, Play } from 'lucide-vue-next'

import LocalFighterSlots from './LocalFighterSlots.vue'
import type { ClaimableControlId, LocalFighter } from '~/game/runtime/contracts'
import { maximumLocalFighters } from '~/game/runtime/contracts'

const props = defineProps<{
  fighters: LocalFighter[]
  starting: boolean
  allFightersConnected: boolean
  error: string
}>()

const emit = defineEmits<{
  claim: [controls: ClaimableControlId]
  remove: [playerId: string]
  start: []
}>()

const canStart = computed(() => props.fighters.length > 0 && props.allFightersConnected)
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
            Up to sixteen fighters share this computer. Press a keyboard layout's fire key,
            click or tap an open slot, or press any button on a controller to join.
          </p>
        </header>

        <LocalFighterSlots
          :fighters="fighters"
          @claim="emit('claim', $event)"
          @remove="emit('remove', $event)"
        />

        <footer class="flex flex-col gap-4 border-t border-[#8d8064]/40 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-7">
          <p v-if="error" role="alert" class="max-w-xl text-sm font-bold text-[#ff9b72]">
            {{ error }}
          </p>
          <p v-else-if="fighters.length === 0" class="max-w-xl text-sm font-bold text-[#b9c7a7]">
            Claim a control to add the first fighter.
          </p>
          <p v-else-if="!allFightersConnected" class="max-w-xl text-sm font-bold text-[#ff9b72]">
            Reconnect every joined controller before starting.
          </p>
          <p v-else class="text-sm font-bold text-[#b9c7a7]">
            {{ fighters.length }} of {{ maximumLocalFighters }} {{ fighters.length === 1 ? 'fighter' : 'fighters' }} ready
          </p>
          <button
            type="button"
            class="inline-flex min-h-12 items-center justify-center gap-3 border border-[#f65b4a] bg-[#f65b4a] px-6 text-sm font-black uppercase tracking-[0.14em] text-[#160b09] transition enabled:hover:bg-[#ff725f] disabled:cursor-not-allowed disabled:border-[#65594b] disabled:bg-[#302d27] disabled:text-[#777164]"
            :disabled="starting || !canStart"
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
            <dt class="font-black uppercase tracking-[0.1em]">Keyboards</dt>
            <dd class="mt-1 font-semibold leading-6 text-[#b9c7a7]">
              Each layout moves in eight directions and aims where it moves.
              Keyboard 1: WASD, Left Shift fires, Q/E changes gear, 1–0 picks gear directly.
              Keyboard 2: IJKL, H fires, U/O changes gear.
              Keyboard 3: Arrows, Right Shift fires, Comma/Period changes gear.
              Keyboard 4: Numpad 8456, Numpad 0 fires, Numpad 7/9 changes gear.
            </dd>
          </div>
          <div>
            <dt class="font-black uppercase tracking-[0.1em]">Mouse</dt>
            <dd class="mt-1 font-semibold leading-6 text-[#b9c7a7]">
              Your fighter aims at the cursor in any direction. Hold the right button to move
              toward the cursor, fire with the left button, and change gear with the wheel.
            </dd>
          </div>
          <div>
            <dt class="font-black uppercase tracking-[0.1em]">Controller</dt>
            <dd class="mt-1 font-semibold leading-6 text-[#b9c7a7]">Left stick moves, right stick aims, right trigger fires, and bumpers change gear.</dd>
          </div>
          <div>
            <dt class="font-black uppercase tracking-[0.1em]">Touchscreen</dt>
            <dd class="mt-1 font-semibold leading-6 text-[#b9c7a7]">Use the left side to move and the right side to aim and fire.</dd>
          </div>
          <div>
            <dt class="font-black uppercase tracking-[0.1em]">Pause</dt>
            <dd class="mt-1 font-semibold leading-6 text-[#b9c7a7]">Escape or a controller's Start button pauses and resumes the fight.</dd>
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
