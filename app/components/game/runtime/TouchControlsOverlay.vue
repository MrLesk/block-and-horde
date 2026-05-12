<script setup lang="ts">
import { ChevronsDown, ChevronsUp, Crosshair } from 'lucide-vue-next'
import { nextTick, onMounted, onUnmounted, shallowRef, useTemplateRef, watch } from 'vue'

import {
  isTouchControlCapable,
  touchIntentFromNippleVector,
  type GameRuntimeController,
  type MovementIntent,
  type RuntimeWeaponSwitchIntent,
} from '~/game/runtime'

const props = defineProps<{
  runtime: GameRuntimeController | null
  weaponName?: string | null
  ammoLabel?: string | null
}>()

const emit = defineEmits<{
  gesture: []
}>()

interface NippleCollection {
  on(eventName: 'start' | 'move' | 'end', handler: (event: NippleEvent, data?: NippleEventData) => void): void
  destroy(): void
}

type NippleEvent = object

interface NippleEventData {
  vector?: MovementIntent
}

let disposed = false
let movementCollection: NippleCollection | null = null
let aimCollection: NippleCollection | null = null

const touchCapable = shallowRef(false)
const movementZone = useTemplateRef<HTMLElement>('movementZone')
const aimZone = useTemplateRef<HTMLElement>('aimZone')

onMounted(() => {
  disposed = false
  touchCapable.value = isTouchControlCapable(window)

  if (touchCapable.value) {
    void mountNippleControls()
  }
})

onUnmounted(() => {
  disposed = true
  destroyNippleControls()
  props.runtime?.releaseTouchInput()
})

watch(() => props.runtime, (_nextRuntime, previousRuntime) => {
  previousRuntime?.releaseTouchInput()
})

async function mountNippleControls(): Promise<void> {
  await nextTick()

  if (disposed || movementCollection || aimCollection || !movementZone.value || !aimZone.value) {
    return
  }

  const nipplejs = await import('nipplejs')

  if (disposed || !movementZone.value || !aimZone.value) {
    return
  }

  movementCollection = nipplejs.default.create({
    zone: movementZone.value,
    mode: 'static',
    position: { left: '50%', top: '50%' },
    size: 118,
    threshold: 0.08,
    restOpacity: 0.58,
    color: {
      front: '#f4f0df',
      back: 'rgba(244, 240, 223, 0.18)',
    },
  }) as unknown as NippleCollection
  movementCollection.on('start', recordGesture)
  movementCollection.on('move', (_event, data) => {
    props.runtime?.setTouchMovement(touchIntentFromNippleVector(data?.vector))
  })
  movementCollection.on('end', () => {
    props.runtime?.setTouchMovement({ x: 0, y: 0 })
  })

  aimCollection = nipplejs.default.create({
    zone: aimZone.value,
    mode: 'static',
    position: { left: '50%', top: '50%' },
    size: 118,
    threshold: 0.08,
    restOpacity: 0.62,
    color: {
      front: '#f65b4a',
      back: 'rgba(246, 91, 74, 0.18)',
    },
  }) as unknown as NippleCollection
  aimCollection.on('start', () => {
    recordGesture()
    props.runtime?.setTouchAim({ x: 0, y: 0 }, true)
  })
  aimCollection.on('move', (_event, data) => {
    props.runtime?.setTouchAim(touchIntentFromNippleVector(data?.vector), true)
  })
  aimCollection.on('end', () => {
    props.runtime?.setTouchAim({ x: 0, y: 0 }, false)
  })
}

function destroyNippleControls(): void {
  movementCollection?.destroy()
  movementCollection = null
  aimCollection?.destroy()
  aimCollection = null
}

function switchWeapon(switchWeapon: RuntimeWeaponSwitchIntent): void {
  recordGesture()
  props.runtime?.switchTouchWeapon(switchWeapon)
}

function recordGesture(): void {
  emit('gesture')
}
</script>

<template>
  <div
    v-if="touchCapable"
    class="pointer-events-none absolute inset-x-0 bottom-0 z-20 mx-auto flex h-[38vh] min-h-[13.5rem] max-h-[19rem] items-end justify-between px-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-[#f4f0df] sm:px-6"
    aria-label="Touch controls"
    @pointerdown.stop="recordGesture"
    @pointermove.stop
    @pointerup.stop
    @pointercancel.stop
    @touchstart.stop="recordGesture"
    @touchmove.stop
    @touchend.stop
    @touchcancel.stop
    @wheel.stop
    @contextmenu.prevent.stop
  >
    <section class="pointer-events-auto grid justify-items-start gap-2">
      <span class="sr-only">Move</span>
      <div
        ref="movementZone"
        class="relative h-32 w-32 touch-none rounded-full border border-[#f4f0df]/24 bg-[#090c09]/34 shadow-2xl shadow-black/45 backdrop-blur-[2px] outline outline-1 outline-black/45"
      >
        <div class="pointer-events-none absolute inset-4 rounded-full border border-[#f4f0df]/12" />
      </div>
    </section>

    <section class="pointer-events-auto grid justify-items-end gap-2">
      <div
        v-if="weaponName"
        class="w-28 border border-[#f4f0df]/20 bg-[#090c09]/74 px-3 py-2 text-right shadow-xl shadow-black/35 backdrop-blur-sm"
      >
        <p class="truncate text-[0.68rem] font-black uppercase tracking-[0.1em] text-[#f4f0df]">
          {{ weaponName }}
        </p>
        <p
          v-if="ammoLabel"
          class="mt-0.5 text-[0.68rem] font-black uppercase tracking-[0.08em] text-[#d9d0b8]"
        >
          {{ ammoLabel }}
        </p>
      </div>

      <button
        v-if="weaponName"
        type="button"
        class="grid h-12 w-12 place-items-center rounded-full border border-[#f4f0df]/24 bg-[#151914]/78 text-[#f4f0df] shadow-xl shadow-black/35 backdrop-blur-sm transition active:scale-95"
        aria-label="Next weapon"
        title="Next weapon"
        @click.stop="switchWeapon('next')"
      >
        <ChevronsUp class="h-6 w-6" :stroke-width="2.7" aria-hidden="true" />
      </button>

      <div
        ref="aimZone"
        class="relative grid h-32 w-32 touch-none place-items-center rounded-full border border-[#f65b4a]/28 bg-[#160d0b]/42 shadow-2xl shadow-black/45 backdrop-blur-[2px] outline outline-1 outline-black/45"
      >
        <Crosshair class="pointer-events-none h-14 w-14 text-[#f4f0df]/72" :stroke-width="1.8" aria-hidden="true" />
        <span class="sr-only">Aim and shoot</span>
      </div>

      <button
        v-if="weaponName"
        type="button"
        class="grid h-12 w-12 place-items-center rounded-full border border-[#f4f0df]/24 bg-[#151914]/78 text-[#f4f0df] shadow-xl shadow-black/35 backdrop-blur-sm transition active:scale-95"
        aria-label="Previous weapon"
        title="Previous weapon"
        @click.stop="switchWeapon('previous')"
      >
        <ChevronsDown class="h-6 w-6" :stroke-width="2.7" aria-hidden="true" />
      </button>
    </section>
  </div>
</template>
