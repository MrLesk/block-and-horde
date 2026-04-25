<script setup lang="ts">
import { computed, onMounted, onUnmounted, shallowRef, useTemplateRef } from 'vue'

import GameHudOverlay from '~/components/game/hud/GameHudOverlay.vue'
import {
  collectGameAudioCues,
  createGameAudioRuntime,
  type GameAudioRuntime,
} from '~/game/audio'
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
  type SimulationEvent,
  type SimulationPlayerId,
  type SimulationSnapshot,
  type SimulationVector,
  type SimulationWeaponSwitchIntent,
} from '~/game/simulation'

let animationFrameId: number | null = null
let disposed = false
let lastRenderFrame: GameRenderFrame | null = null
let lastFrameMs: number | null = null
let audioRuntime: GameAudioRuntime | null = null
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
const arenaPointerActive = shallowRef(false)
const aimCursor = shallowRef({
  visible: false,
  x: 0,
  y: 0,
})

const hudState = computed(() => {
  if (!simulationSnapshot.value) {
    return null
  }

  return buildGameHudState(simulationSnapshot.value, 'player1')
})

const aimCursorStyle = computed(() => ({
  left: `${aimCursor.value.x}px`,
  top: `${aimCursor.value.y}px`,
}))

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

const handleAudioGesture = () => {
  audioRuntime?.resumeFromUserGesture()
}

function handleArenaPointerMove(event: PointerEvent): void {
  const host = rendererHost.value

  if (!host) {
    return
  }

  const rect = host.getBoundingClientRect()

  arenaPointerActive.value = true
  aimCursor.value = {
    visible: true,
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
  }
}

function handleArenaPointerLeave(): void {
  arenaPointerActive.value = false
  aimCursor.value = {
    ...aimCursor.value,
    visible: false,
  }
}

onMounted(() => {
  audioRuntime = createGameAudioRuntime()
  window.addEventListener('keydown', handleGlobalKeyDown)
  window.addEventListener('keydown', handleAudioGesture)
  window.addEventListener('pointerdown', handleAudioGesture, { passive: true })
  void startRuntime()
})

onUnmounted(() => {
  disposed = true

  if (animationFrameId !== null) {
    window.cancelAnimationFrame(animationFrameId)
  }

  renderer?.destroy()
  renderer = null
  audioRuntime?.destroy()
  audioRuntime = null
  runtime?.cleanup()
  runtime = null
  simulation = null
  simulationSnapshot.value = null
  lastRenderFrame = null
  window.removeEventListener('keydown', handleGlobalKeyDown)
  window.removeEventListener('keydown', handleAudioGesture)
  window.removeEventListener('pointerdown', handleAudioGesture)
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

  const previousSnapshot = simulationSnapshot.value
  const stepResult = simulationInstance.step(elapsedMs)
  const nextSnapshot = simulationInstance.snapshot()
  playAudioCues(stepResult.events, previousSnapshot, nextSnapshot)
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
    const worldPoint = arenaPointerActive.value ? readWorldPoint(input.aimPoint) : null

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

  if (input.movement.x !== 0 || input.movement.y !== 0) {
    return input.movement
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

  if (
    point.x < rect.left
    || point.x > rect.right
    || point.y < rect.top
    || point.y > rect.bottom
  ) {
    return null
  }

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
  const previousSnapshot = simulationSnapshot.value
  const previousEventCount = simulationInstance.inspect().events.length

  simulationInstance.start()
  syncSimulationSnapshot(simulationInstance)
  playAudioCues(
    simulationInstance.inspect().events.slice(previousEventCount),
    previousSnapshot,
    simulationSnapshot.value,
  )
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

function playAudioCues(
  events: readonly SimulationEvent[],
  previousSnapshot: SimulationSnapshot | null,
  nextSnapshot: SimulationSnapshot | null,
): void {
  if (!nextSnapshot) {
    return
  }

  audioRuntime?.playCues(collectGameAudioCues({
    events,
    previousSnapshot,
    snapshot: nextSnapshot,
  }))
}

function requireSimulation(): GameSimulationCore {
  if (!simulation) {
    throw new Error('Game simulation is not ready.')
  }

  return simulation
}

</script>

<template>
  <section class="relative min-h-screen overflow-hidden bg-[#080a08] text-[#f4f0df]">
    <h1 class="sr-only">
      Arena
    </h1>
    <div class="absolute inset-0 bg-[linear-gradient(rgba(244,240,223,0.035)_1px,transparent_1px),linear-gradient(90deg,rgba(244,240,223,0.03)_1px,transparent_1px)] bg-[size:42px_42px]" />
    <div class="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-[#1a2118] to-transparent" />
    <div class="relative h-screen w-full p-2 sm:p-4">
      <div class="relative h-full overflow-hidden border border-[#f4f0df]/18 bg-[#10130f] shadow-2xl shadow-black/45 outline outline-1 outline-black/60">
        <div class="pointer-events-none absolute inset-0 z-[1] bg-[radial-gradient(circle_at_center,transparent_0,transparent_58%,rgba(0,0,0,0.46)_100%)]" />
        <div class="pointer-events-none absolute inset-0 z-[2] border border-[#67d8ff]/10" />
        <div
          ref="rendererHost"
          class="absolute inset-0 cursor-none"
          aria-label="Arena"
          @pointermove="handleArenaPointerMove"
          @pointerenter="handleArenaPointerMove"
          @pointerleave="handleArenaPointerLeave"
        />
        <div
          v-if="aimCursor.visible"
          class="pointer-events-none absolute z-[12] h-10 w-10 -translate-x-1/2 -translate-y-1/2"
          :style="aimCursorStyle"
          aria-hidden="true"
        >
          <span class="absolute left-1/2 top-0 h-3 w-px -translate-x-1/2 bg-[#67d8ff]" />
          <span class="absolute bottom-0 left-1/2 h-3 w-px -translate-x-1/2 bg-[#67d8ff]" />
          <span class="absolute left-0 top-1/2 h-px w-3 -translate-y-1/2 bg-[#67d8ff]" />
          <span class="absolute right-0 top-1/2 h-px w-3 -translate-y-1/2 bg-[#67d8ff]" />
          <span class="absolute left-1/2 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 border border-[#f65b4a] bg-[#080a08]/70" />
        </div>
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
    </div>
  </section>
</template>
