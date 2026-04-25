<script setup lang="ts">
import { computed, onMounted, onUnmounted, shallowRef, useTemplateRef } from 'vue'

import GameHudOverlay from '~/components/game/hud/GameHudOverlay.vue'
import { buildGameHudState } from '~/game/hud'
import {
  GAME_RENDER_WORLD_UNIT_PX,
  type GameRenderFrame,
} from '~/game/rendering'
import type { GamePixiRenderer } from '~/game/rendering/pixi-renderer'
import {
  createLocalPlayableSimulationConfig,
  createGameRuntime,
  type GameRuntimeController,
  type GameRuntimeSnapshot,
  type RuntimePlayerInputState,
  type RuntimePlayerSlot,
  type RuntimePointerPosition,
  type RuntimeViewport,
} from '~/game/runtime'
import {
  createGameSimulation,
  type GameSimulationCore,
  type SimulationPlayerId,
  type SimulationSnapshot,
  type SimulationVector,
  type SimulationWeaponSwitchIntent,
} from '~/game/simulation'

let animationFrameId: number | null = null
let disposed = false
let lastRenderFrame: GameRenderFrame | null = null
let lastFrameMs: number | null = null
let renderer: GamePixiRenderer | null = null
let runtime: GameRuntimeController | null = null
let simulation: GameSimulationCore | null = null

const inputSeqByPlayer: Record<SimulationPlayerId, number> = {
  player1: 0,
  player2: 0,
}
const localPlayerIds = ['player1', 'player2'] as const satisfies readonly SimulationPlayerId[]

const rendererHost = useTemplateRef<HTMLElement>('rendererHost')
const simulationSnapshot = shallowRef<SimulationSnapshot | null>(null)

const hudState = computed(() => {
  if (!simulationSnapshot.value) {
    return null
  }

  return buildGameHudState(simulationSnapshot.value, 'player1')
})

const handleGlobalKeyDown = (event: KeyboardEvent) => {
  if (event.code !== 'Escape' || event.repeat) {
    return
  }

  const lifecycle = simulationSnapshot.value?.lifecycle

  if (lifecycle !== 'running' && lifecycle !== 'paused') {
    return
  }

  event.preventDefault()
  togglePause()
}

onMounted(() => {
  window.addEventListener('keydown', handleGlobalKeyDown)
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
  simulation = null
  simulationSnapshot.value = null
  lastRenderFrame = null
  window.removeEventListener('keydown', handleGlobalKeyDown)
})

async function startRuntime(): Promise<void> {
  disposed = false

  const runtimeInstance = createGameRuntime(window)
  runtime = runtimeInstance

  runtimeInstance.start()

  const simulationInstance = await createGameSimulation(createLocalPlayableSimulationConfig())

  if (disposed) {
    runtimeInstance.cleanup()
    return
  }

  simulation = simulationInstance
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

  if (elapsedMs > 0) {
    simulationInstance.recordRenderFrame(elapsedMs)
  }

  queueRuntimeInput(simulationInstance, runtimeState)

  const stepResult = simulationInstance.step(elapsedMs)
  const nextSnapshot = simulationInstance.snapshot()
  simulationSnapshot.value = nextSnapshot
  lastRenderFrame = renderer.renderSnapshot(nextSnapshot, {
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

function queueRuntimeInput(
  simulationInstance: GameSimulationCore,
  runtimeState: GameRuntimeSnapshot,
): void {
  const previousSnapshot = simulationSnapshot.value

  if (previousSnapshot?.lifecycle !== 'running') {
    return
  }

  for (const playerId of localPlayerIds) {
    const player = previousSnapshot?.players.find(candidate => candidate.id === playerId)

    if (!player) {
      continue
    }

    const input = runtimeState.input.players[playerId]

    inputSeqByPlayer[playerId] += 1
    simulationInstance.queueCommand({
      kind: 'player-input',
      playerId,
      inputSeq: inputSeqByPlayer[playerId],
      movement: input.movement,
      aim: readAimDirection(playerId, input, player.position, player.aimDirection),
      firing: input.firing,
      switchWeapon: readSimulationWeaponSwitch(input.switchWeapon),
    })
  }
}

function readAimDirection(
  playerId: RuntimePlayerSlot,
  input: RuntimePlayerInputState,
  playerPosition: SimulationVector,
  currentAim: SimulationVector,
): SimulationVector {
  if (playerId === 'player1' && input.aimPoint) {
    const worldPoint = readWorldPoint(input.aimPoint)

    if (worldPoint) {
      return {
        x: worldPoint.x - playerPosition.x,
        y: worldPoint.y - playerPosition.y,
      }
    }
  }

  if (input.aim.x !== 0 || input.aim.y !== 0) {
    return input.aim
  }

  return currentAim
}

function readWorldPoint(point: RuntimePointerPosition): SimulationVector | null {
  if (!lastRenderFrame || !rendererHost.value) {
    return null
  }

  const rect = rendererHost.value.getBoundingClientRect()
  const camera = lastRenderFrame.camera
  const worldScale = camera.scale * GAME_RENDER_WORLD_UNIT_PX

  return {
    x: (point.x - rect.left - camera.viewport.width / 2) / worldScale + camera.position.x,
    y: (point.y - rect.top - camera.viewport.height / 2) / worldScale + camera.position.y,
  }
}

function readSimulationWeaponSwitch(switchWeapon: RuntimePlayerInputState['switchWeapon']): SimulationWeaponSwitchIntent {
  return switchWeapon
}

function startMatch(): void {
  const simulationInstance = requireSimulation()

  simulationInstance.start()
  syncSimulationSnapshot(simulationInstance)
}

function pauseMatch(): void {
  const simulationInstance = requireSimulation()

  simulationInstance.pause()
  syncSimulationSnapshot(simulationInstance)
}

function resumeMatch(): void {
  const simulationInstance = requireSimulation()

  simulationInstance.resume()
  syncSimulationSnapshot(simulationInstance)
}

function restartMatch(): void {
  const simulationInstance = requireSimulation()

  resetInputSequences()
  simulationInstance.reset(createLocalPlayableSimulationConfig())
  syncSimulationSnapshot(simulationInstance)
}

function endMatch(): void {
  const simulationInstance = requireSimulation()

  simulationInstance.end()
  syncSimulationSnapshot(simulationInstance)
}

function togglePause(): void {
  const lifecycle = simulationSnapshot.value?.lifecycle

  if (lifecycle === 'running') {
    pauseMatch()
    return
  }

  if (lifecycle === 'paused') {
    resumeMatch()
  }
}

function syncSimulationSnapshot(simulationInstance: GameSimulationCore): void {
  simulationSnapshot.value = simulationInstance.snapshot()
}

function resetInputSequences(): void {
  for (const playerId of localPlayerIds) {
    inputSeqByPlayer[playerId] = 0
  }
}

function requireSimulation(): GameSimulationCore {
  if (!simulation) {
    throw new Error('Game simulation is not ready.')
  }

  return simulation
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
    </header>

    <div class="relative h-[calc(100vh-8.5rem)] min-h-[420px] overflow-hidden border border-[#f4f0df]/20 bg-[#10130f] shadow-2xl shadow-black/35">
      <div
        ref="rendererHost"
        class="absolute inset-0"
        aria-label="Arena"
      />
      <GameHudOverlay
        v-if="hudState"
        :state="hudState"
        @start="startMatch"
        @pause="pauseMatch"
        @resume="resumeMatch"
        @restart="restartMatch"
        @end="endMatch"
      />
    </div>
  </section>
</template>
