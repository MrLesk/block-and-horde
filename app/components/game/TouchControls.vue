<script setup lang="ts">
import { ChevronLeft, ChevronRight, Pause } from 'lucide-vue-next'

import type { Vector2, WeaponSwitchIntent } from '~/game/runtime/contracts'
import type { TouchControlsState } from '~/game/runtime/input'

withDefaults(defineProps<{ always?: boolean }>(), { always: false })

const emit = defineEmits<{
  change: [state: TouchControlsState]
  switch: [intent: Exclude<WeaponSwitchIntent, 'none'>]
  pause: []
}>()

const movement = ref<Vector2>({ x: 0, y: 0 })
const aim = ref<Vector2>({ x: 1, y: 0 })
const activePointers = new Map<number, { stick: 'move' | 'aim', originX: number, originY: number }>()
const stickRadius = 56

function start(event: PointerEvent, stick: 'move' | 'aim'): void {
  const target = event.currentTarget as HTMLElement
  target.setPointerCapture(event.pointerId)
  activePointers.set(event.pointerId, {
    stick,
    originX: event.clientX,
    originY: event.clientY,
  })
  update(event)
}

function update(event: PointerEvent): void {
  const pointer = activePointers.get(event.pointerId)
  if (!pointer) {
    return
  }
  const deltaX = event.clientX - pointer.originX
  const deltaY = pointer.originY - event.clientY
  const magnitude = Math.hypot(deltaX, deltaY)
  const scale = magnitude > stickRadius ? stickRadius / magnitude : 1
  const vector = { x: deltaX * scale / stickRadius, y: deltaY * scale / stickRadius }
  if (pointer.stick === 'move') {
    movement.value = vector
  } else {
    aim.value = vector
  }
  publish()
}

function stop(event: PointerEvent): void {
  const pointer = activePointers.get(event.pointerId)
  if (!pointer) {
    return
  }
  activePointers.delete(event.pointerId)
  if (pointer.stick === 'move') {
    movement.value = { x: 0, y: 0 }
  }
  publish()
}

function publish(): void {
  emit('change', {
    movement: movement.value,
    aim: aim.value,
    aiming: Array.from(activePointers.values()).some(pointer => pointer.stick === 'aim'),
  })
}
</script>

<template>
  <div
    class="touch-controls pointer-events-none fixed inset-x-0 bottom-0 z-30 hidden h-56 grid-cols-2"
    :class="{ 'touch-controls-always': always }"
  >
    <button
      type="button"
      class="pointer-events-auto absolute top-2 right-4 grid min-h-11 min-w-11 place-items-center border border-[#f4f0df]/30 bg-black/65"
      aria-label="Pause fight"
      @click="emit('pause')"
    >
      <Pause :size="19" />
    </button>
    <div
      class="pointer-events-auto touch-none"
      aria-label="Move"
      @pointerdown="start($event, 'move')"
      @pointermove="update"
      @pointerup="stop"
      @pointercancel="stop"
    >
      <div class="absolute bottom-8 left-8 grid size-28 place-items-center rounded-full border border-[#f4f0df]/20 bg-black/25">
        <span class="size-12 rounded-full border border-[#f4f0df]/30 bg-[#f4f0df]/10" />
      </div>
    </div>
    <div
      class="pointer-events-auto touch-none"
      aria-label="Aim and fire"
      @pointerdown="start($event, 'aim')"
      @pointermove="update"
      @pointerup="stop"
      @pointercancel="stop"
    >
      <div class="absolute right-8 bottom-8 grid size-28 place-items-center rounded-full border border-[#f65b4a]/35 bg-black/25">
        <span class="size-12 rounded-full border border-[#f65b4a]/60 bg-[#f65b4a]/15" />
      </div>
    </div>
    <div class="pointer-events-auto absolute bottom-8 left-1/2 flex -translate-x-1/2 gap-2">
      <button
        type="button"
        class="grid size-11 place-items-center border border-[#f4f0df]/25 bg-black/50"
        aria-label="Previous weapon"
        @click="emit('switch', 'previous')"
      >
        <ChevronLeft :size="20" />
      </button>
      <button
        type="button"
        class="grid size-11 place-items-center border border-[#f4f0df]/25 bg-black/50"
        aria-label="Next weapon"
        @click="emit('switch', 'next')"
      >
        <ChevronRight :size="20" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.touch-controls-always {
  display: grid;
}

@media (pointer: coarse) {
  .touch-controls {
    display: grid;
  }
}
</style>
