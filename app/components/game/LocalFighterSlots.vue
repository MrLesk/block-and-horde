<script setup lang="ts">
import { Gamepad2, Hand, Keyboard, Mouse, Unplug, X } from 'lucide-vue-next'

import {
  keyboardControlIds,
  maximumLocalFighters,
  type ClaimableControlId,
  type FighterControls,
  type LocalFighter,
} from '~/game/runtime/contracts'
import { keyboardFireControl } from '~/game/runtime/input'

const props = defineProps<{ fighters: LocalFighter[] }>()

const emit = defineEmits<{
  claim: [controls: ClaimableControlId]
  remove: [playerId: string]
}>()

const controlLabels: Record<ClaimableControlId, { name: string, hint: string, join: string }> = {
  'keyboard-1': { name: 'Keyboard 1', hint: 'WASD moves · Left Shift fires', join: 'Press Left Shift to join' },
  'keyboard-2': { name: 'Keyboard 2', hint: 'IJKL moves · H fires', join: 'Press H to join' },
  'keyboard-3': { name: 'Keyboard 3', hint: 'Arrows move · Right Shift fires', join: 'Press Right Shift to join' },
  'keyboard-4': { name: 'Keyboard 4', hint: 'Numpad 8456 moves · Numpad 0 fires', join: 'Press Numpad 0 to join' },
  'mouse': { name: 'Mouse', hint: 'Aims at the cursor · left button fires', join: 'Click to join' },
  'touch': { name: 'Touch', hint: 'Twin-stick touch controls', join: 'Tap to join' },
}

const touchCapable = ref(false)
onMounted(() => {
  touchCapable.value = navigator.maxTouchPoints > 0 || 'ontouchstart' in window
})

const openControls = computed<ClaimableControlId[]>(() => {
  if (props.fighters.length >= maximumLocalFighters) {
    return []
  }
  const claimed = new Set(props.fighters.map(fighter => fighter.controls))
  return ([...keyboardControlIds, 'mouse', 'touch'] as ClaimableControlId[])
    .filter(controls => !claimed.has(controls) && (controls !== 'touch' || touchCapable.value))
})

function controlIcon(controls: FighterControls) {
  if (controls === 'gamepad') {
    return Gamepad2
  }
  if (controls === 'mouse') {
    return Mouse
  }
  if (controls === 'touch') {
    return Hand
  }
  return Keyboard
}

function fighterDescription(fighter: LocalFighter): string {
  if (fighter.controls === 'gamepad') {
    return fighter.gamepadName ?? 'Controller'
  }
  const label = controlLabels[fighter.controls as ClaimableControlId]
  return `${label.name} · ${label.hint}`
}

function onKeyDown(event: KeyboardEvent): void {
  const controls = keyboardFireControl(event.code)
  if (controls) {
    emit('claim', controls)
  }
}

onMounted(() => window.addEventListener('keydown', onKeyDown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeyDown))
</script>

<template>
  <div class="grid gap-px bg-[#8d8064]/25 sm:grid-cols-2 xl:grid-cols-3">
    <article
      v-for="fighter in fighters"
      :key="fighter.playerId"
      :data-player-id="fighter.playerId"
      class="relative min-h-32 bg-[#10140f] p-5"
    >
      <div class="flex items-start justify-between gap-4">
        <div class="flex size-11 items-center justify-center border border-[#8d8064]/50 bg-black/30 text-[#f65b4a]">
          <component :is="controlIcon(fighter.controls)" :size="22" />
        </div>
        <button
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
        {{ fighterDescription(fighter) }}
      </p>
    </article>

    <template v-if="fighters.length < maximumLocalFighters">
      <button
        v-for="controls in openControls"
        :key="controls"
        type="button"
        class="grid min-h-32 place-items-center bg-[#0d100c] p-5 text-center text-[#8e9781] transition hover:bg-[#12160f] hover:text-[#c9c0aa]"
        :data-join-controls="controls"
        :aria-label="`Add the ${controlLabels[controls].name} fighter`"
        @click="emit('claim', controls)"
      >
        <span>
          <component :is="controlIcon(controls)" :size="24" class="mx-auto" />
          <span class="mt-3 block text-xs font-black uppercase tracking-[0.14em]">{{ controlLabels[controls].name }}</span>
          <span class="mt-1 block text-xs font-bold">{{ controlLabels[controls].join }}</span>
        </span>
      </button>
      <div class="grid min-h-32 place-items-center bg-[#0d100c] p-5 text-center text-[#8e9781]">
        <div>
          <Gamepad2 :size="24" class="mx-auto" />
          <p class="mt-3 text-xs font-black uppercase tracking-[0.14em]">Controllers</p>
          <p class="mt-1 text-xs font-bold">Press any button on a controller to join</p>
        </div>
      </div>
    </template>
  </div>
</template>
