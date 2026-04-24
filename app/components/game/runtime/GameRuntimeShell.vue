<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue'

import type { GamePixiRenderer } from '~/game/rendering/pixi-renderer'
import {
  createGameRuntime,
  type GameRuntimeController,
  type GameRuntimeSnapshot,
  type RuntimeViewport,
} from '~/game/runtime'
import {
  createGameSimulation,
  type GameSimulationConfig,
  type GameSimulationCore,
  type SimulationSnapshot,
  type SimulationVector,
} from '~/game/simulation'

let animationFrameId: number | null = null
let disposed = false
let inputSeq = 0
let lastFrameMs: number | null = null
let renderer: GamePixiRenderer | null = null
let runtime: GameRuntimeController | null = null

const rendererHost = ref<HTMLElement | null>(null)
const runtimeSnapshot = shallowRef<GameRuntimeSnapshot | null>(null)
const simulationSnapshot = shallowRef<SimulationSnapshot | null>(null)

const viewportLabel = computed(() => {
  const viewport = runtimeSnapshot.value?.shell.viewport

  if (!viewport) {
    return ''
  }

  return `${viewport.width} x ${viewport.height}`
})

const waveLabel = computed(() => simulationSnapshot.value?.match.wave ?? 1)
const runStateLabel = computed(() => simulationSnapshot.value?.lifecycle ?? 'lobby')

onMounted(() => {
  void startRuntime()
})

onUnmounted(() => {
  disposed = true

  if (animationFrameId !== null) {
    window.cancelAnimationFrame(animationFrameId)
  }

  renderer?.destroy()
  renderer = null
  runtime?.cleanup()
  runtime = null
  runtimeSnapshot.value = null
  simulationSnapshot.value = null
})

async function startRuntime(): Promise<void> {
  disposed = false

  const runtimeInstance = createGameRuntime(window)
  runtime = runtimeInstance

  runtimeInstance.start()
  runtimeSnapshot.value = runtimeInstance.snapshot()

  const simulationInstance = await createGameSimulation(createRuntimeSimulationConfig())

  if (disposed) {
    runtimeInstance.cleanup()
    return
  }

  simulationInstance.start()
  simulationSnapshot.value = simulationInstance.snapshot()

  void mountRenderer(runtimeInstance, simulationInstance)
}

async function mountRenderer(
  runtimeInstance: GameRuntimeController,
  simulationInstance: GameSimulationCore,
): Promise<void> {
  if (!rendererHost.value) {
    throw new Error('Game renderer host is missing.')
  }

  const { createPixiGameRenderer } = await import('~/game/rendering/pixi-renderer')
  const rendererInstance = await createPixiGameRenderer(rendererHost.value, {
    localPlayerId: 'player1',
  })

  if (disposed) {
    rendererInstance.destroy()
    return
  }

  renderer = rendererInstance
  lastFrameMs = performance.now()
  renderFrame(runtimeInstance, simulationInstance, lastFrameMs)
}

function renderFrame(
  runtimeInstance: GameRuntimeController,
  simulationInstance: GameSimulationCore,
  nowMs: number,
): void {
  if (disposed || !renderer) {
    return
  }

  const runtimeState = runtimeInstance.snapshot()
  const elapsedMs = lastFrameMs === null ? 0 : Math.max(0, nowMs - lastFrameMs)
  lastFrameMs = nowMs
  runtimeSnapshot.value = runtimeState

  inputSeq += 1
  simulationInstance.queueCommand({
    kind: 'player-input',
    playerId: 'player1',
    inputSeq,
    movement: runtimeState.input.movementIntent,
    aim: readAimDirection(runtimeState.input.movementIntent),
    firing: false,
  })

  const stepResult = simulationInstance.step(elapsedMs)
  const nextSnapshot = simulationInstance.snapshot()
  simulationSnapshot.value = nextSnapshot
  renderer.renderSnapshot(nextSnapshot, {
    viewport: readRendererViewport(),
    localPlayerId: 'player1',
    events: stepResult.events,
    nowMs,
  })

  animationFrameId = window.requestAnimationFrame((nextFrameMs) => {
    renderFrame(runtimeInstance, simulationInstance, nextFrameMs)
  })
}

function readRendererViewport(): RuntimeViewport {
  if (!rendererHost.value) {
    throw new Error('Game renderer host is missing.')
  }

  return {
    width: Math.max(1, rendererHost.value.clientWidth),
    height: Math.max(1, rendererHost.value.clientHeight),
  }
}

function readAimDirection(movement: SimulationVector): SimulationVector {
  if (movement.x !== 0 || movement.y !== 0) {
    return movement
  }

  return simulationSnapshot.value?.players.find(player => player.id === 'player1')?.aimDirection ?? { x: 1, y: 0 }
}

function createRuntimeSimulationConfig(): GameSimulationConfig {
  return {
    matchId: 'local-render-preview',
    players: [
      {
        id: 'player1',
        seat: 'player1',
        position: { x: -1.2, y: 0 },
        movementSpeed: 5.2,
      },
      {
        id: 'player2',
        seat: 'player2',
        position: { x: 1.2, y: 0.2 },
        aimDirection: { x: -1, y: 0 },
      },
    ],
    enemies: [
      {
        id: 'zombie-east',
        kind: 'zombie',
        position: { x: 5.3, y: -2.2 },
        targetPlayerId: 'player1',
      },
      {
        id: 'brute-west',
        kind: 'brute',
        position: { x: -5.1, y: 2.8 },
        targetPlayerId: 'player2',
      },
    ],
    arenaObjects: [
      {
        id: 'wall-north',
        kind: 'wall',
        position: { x: 0, y: -6 },
        size: { x: 18, y: 1 },
        solid: true,
      },
      {
        id: 'wall-south',
        kind: 'wall',
        position: { x: 0, y: 6 },
        size: { x: 18, y: 1 },
        solid: true,
      },
      {
        id: 'wall-west',
        kind: 'wall',
        position: { x: -9, y: 0 },
        size: { x: 1, y: 12 },
        solid: true,
      },
      {
        id: 'wall-east',
        kind: 'wall',
        position: { x: 9, y: 0 },
        size: { x: 1, y: 12 },
        solid: true,
      },
      {
        id: 'entrance-north',
        kind: 'entrance',
        position: { x: 0, y: -5.35 },
        size: { x: 2, y: 0.8 },
        solid: false,
      },
      {
        id: 'spawn-center',
        kind: 'spawn',
        position: { x: 0, y: 0 },
        size: { x: 2.4, y: 2.4 },
        solid: false,
      },
      {
        id: 'crate-mid',
        kind: 'crate',
        position: { x: 3, y: 2.2 },
        size: { x: 1, y: 1 },
        solid: true,
      },
      {
        id: 'barrel-northwest',
        kind: 'barrel',
        position: { x: -3.7, y: -2.8 },
        size: { x: 1, y: 1 },
        solid: true,
      },
      {
        id: 'debris-south',
        kind: 'debris',
        position: { x: -0.8, y: 3.7 },
        size: { x: 1.4, y: 0.7 },
        solid: false,
      },
    ],
    projectiles: [
      {
        id: 'pistol-round-preview',
        kind: 'pistol-round',
        ownerPlayerId: 'player1',
        position: { x: 2.5, y: -0.8 },
        velocity: { x: 1, y: -0.1 },
        damage: 10,
        lifetimeTicks: 60,
      },
      {
        id: 'grenade-preview',
        kind: 'grenade',
        ownerPlayerId: 'player2',
        position: { x: -2.2, y: 1.8 },
        velocity: { x: -0.6, y: 0.4 },
        damage: 80,
        lifetimeTicks: 120,
      },
    ],
    pickups: [
      {
        id: 'health-preview',
        kind: 'health',
        position: { x: 4.6, y: 3.4 },
        amount: 25,
      },
      {
        id: 'ammo-preview',
        kind: 'ammo',
        position: { x: -4.6, y: -3.6 },
        amount: 24,
      },
      {
        id: 'shotgun-preview',
        kind: 'shotgun',
        position: { x: 0.4, y: -3.5 },
        amount: 6,
      },
      {
        id: 'grenades-preview',
        kind: 'grenades',
        position: { x: 5.7, y: 0.9 },
        amount: 2,
      },
    ],
  }
}
</script>

<template>
  <section class="mx-auto flex min-h-screen w-full max-w-7xl flex-col gap-4 px-4 py-6 text-[#f4f0df] sm:px-6">
    <header class="flex flex-col justify-between gap-3 border-b border-[#f4f0df]/15 pb-4 sm:flex-row sm:items-end">
      <div>
        <p class="text-xs font-bold uppercase tracking-[0.22em] text-[#b9c7a7]">
          Block & Horde
        </p>
        <h1 class="text-3xl font-black sm:text-5xl">
          Arena
        </h1>
      </div>
      <dl
        v-if="runtimeSnapshot"
        class="grid grid-cols-3 gap-2 text-right text-xs font-bold uppercase tracking-[0.14em] text-[#d9d0b8]"
      >
        <div>
          <dt class="text-[#79896f]">
            Run
          </dt>
          <dd>{{ runStateLabel }}</dd>
        </div>
        <div>
          <dt class="text-[#79896f]">
            Wave
          </dt>
          <dd>{{ waveLabel }}</dd>
        </div>
        <div>
          <dt class="text-[#79896f]">
            View
          </dt>
          <dd>{{ viewportLabel }}</dd>
        </div>
      </dl>
    </header>

    <div
      ref="rendererHost"
      class="relative h-[360px] overflow-hidden border border-[#f4f0df]/20 bg-[#10130f] shadow-2xl shadow-black/35 sm:h-[min(72vh,760px)]"
      aria-label="Arena"
    />
  </section>
</template>
