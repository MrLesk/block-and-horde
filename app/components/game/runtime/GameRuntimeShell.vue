<script setup lang="ts">
import { computed, onMounted, onUnmounted, shallowRef, useTemplateRef } from 'vue'

import GameHudOverlay from '~/components/game/hud/GameHudOverlay.vue'
import {
  collectGameAudioCues,
  createGameAudioRuntime,
  type GameAudioRuntime,
} from '~/game/audio'
import { buildGameHudState } from '~/game/hud'
import type { GamePixiRenderer } from '~/game/rendering/pixi-renderer'
import {
  createLocalPlayableSimulationConfig,
  createGameRuntime,
  localCoopCameraTarget,
  type GameRuntimeController,
  type GameRuntimeSnapshot,
  type RuntimeInputSource,
  type RuntimePlayerInputState,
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
let lastFrameMs: number | null = null
let audioRuntime: GameAudioRuntime | null = null
let renderer: GamePixiRenderer | null = null
let runtime: GameRuntimeController | null = null
let simulation: GameSimulationCore | null = null

const inputSeqByPlayer: Record<SimulationPlayerId, number> = {
  player1: 0,
  player2: 0,
  player3: 0,
  player4: 0,
}
const localPlayerIds = ['player1', 'player2', 'player3', 'player4'] as const satisfies readonly SimulationPlayerId[]

const rendererHost = useTemplateRef<HTMLElement>('rendererHost')
const simulationSnapshot = shallowRef<SimulationSnapshot | null>(null)
const localSeatState = shallowRef<Record<SimulationPlayerId, LocalSeatState>>({
  player1: {
    active: true,
    deviceLabel: 'Keyboard',
  },
  player2: {
    active: false,
    deviceLabel: 'Open',
  },
  player3: {
    active: false,
    deviceLabel: 'Open',
  },
  player4: {
    active: false,
    deviceLabel: 'Open',
  },
})

interface LocalSeatState {
  active: boolean
  deviceLabel: string
}

const hudState = computed(() => {
  if (!simulationSnapshot.value) {
    return null
  }

  return buildGameHudState(simulationSnapshot.value, 'player1')
})
const localLobbyVisible = computed(() => simulationSnapshot.value?.lifecycle === 'lobby')
const localLobbySeats = computed(() => localPlayerIds.map(playerId => ({
  id: playerId,
  label: localPlayerLabel(playerId),
  active: localSeatState.value[playerId].active,
  deviceLabel: localSeatState.value[playerId].deviceLabel,
  detail: playerId === 'player1'
    ? 'Ready'
    : localSeatState.value[playerId].active ? 'Ready' : 'Press fire to join',
})))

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
  window.removeEventListener('keydown', handleGlobalKeyDown)
  window.removeEventListener('keydown', handleAudioGesture)
  window.removeEventListener('pointerdown', handleAudioGesture)
})

async function startRuntime(): Promise<void> {
  disposed = false

  const runtimeInstance = createGameRuntime(window)
  runtime = runtimeInstance

  runtimeInstance.start()

  const simulationInstance = await createGameSimulation(createActiveLocalSimulationConfig())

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
    localPlayerIds: activeLocalPlayerIds(),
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

  const joinedLocalSeat = syncLocalLobbySeats(simulationInstance, runtimeState)

  if (!joinedLocalSeat && runtimeState.input.startRequested && simulationSnapshot.value?.lifecycle === 'lobby') {
    startMatch()
  }

  queueRuntimeInput(simulationInstance, runtimeState)

  const previousSnapshot = simulationSnapshot.value
  const stepResult = simulationInstance.step(elapsedMs)
  const nextSnapshot = simulationInstance.snapshot()
  playAudioCues(stepResult.events, previousSnapshot, nextSnapshot)
  simulationSnapshot.value = nextSnapshot
  renderer.renderSnapshot(nextSnapshot, {
    viewport: readRendererViewport(),
    localPlayerIds: activeLocalPlayerIds(),
    cameraTarget: localCoopCameraTarget(nextSnapshot),
    cameraSubjects: nextSnapshot.players.map(player => player.position),
    events: stepResult.events,
    nowMs,
  })

  animationFrameId = window.requestAnimationFrame((nextFrameMs) => {
    renderFrame(runtimeInstance, simulationInstance, nextFrameMs)
  })
}

function syncLocalLobbySeats(
  simulationInstance: GameSimulationCore,
  runtimeState: GameRuntimeSnapshot,
): boolean {
  if (simulationSnapshot.value?.lifecycle !== 'lobby') {
    return false
  }

  let changed = false
  let joinedSeat = false
  const nextSeatState = structuredClone(localSeatState.value)

  for (const playerId of localPlayerIds) {
    const input = runtimeState.input.players[playerId]

    if (!input.active) {
      continue
    }

    const deviceLabel = localInputDeviceLabel(playerId, input.source, input.assignedGamepadIndex)

    if (!nextSeatState[playerId].active && playerId !== 'player1') {
      nextSeatState[playerId] = {
        active: true,
        deviceLabel,
      }
      changed = true
      joinedSeat = true
      continue
    }

    if (nextSeatState[playerId].active && nextSeatState[playerId].deviceLabel !== deviceLabel) {
      nextSeatState[playerId] = {
        ...nextSeatState[playerId],
        deviceLabel,
      }
      changed = true
    }
  }

  if (!changed) {
    return false
  }

  localSeatState.value = nextSeatState

  if (joinedSeat) {
    resetInputSequences()
    simulationInstance.reset(createActiveLocalSimulationConfig())
    syncSimulationSnapshot(simulationInstance)
  }

  return joinedSeat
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
      aim: readAimDirection(input, player.aimDirection),
      firing: input.firing,
      switchWeapon: readSimulationWeaponSwitch(input.switchWeapon),
    })
  }
}

function readAimDirection(
  input: RuntimePlayerInputState,
  currentAim: SimulationVector,
): SimulationVector {
  if (input.aim.x !== 0 || input.aim.y !== 0) {
    return input.aim
  }

  if (input.movement.x !== 0 || input.movement.y !== 0) {
    return input.movement
  }

  return currentAim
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
  simulationInstance.reset(createActiveLocalSimulationConfig())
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

function createActiveLocalSimulationConfig() {
  return createLocalPlayableSimulationConfig(activeLocalPlayerIds())
}

function activeLocalPlayerIds(): SimulationPlayerId[] {
  return localPlayerIds.filter(playerId => localSeatState.value[playerId].active)
}

function localInputDeviceLabel(
  playerId: SimulationPlayerId,
  source: RuntimeInputSource,
  gamepadIndex: number | null,
): string {
  if (source === 'mixed') {
    return gamepadIndex === null ? 'Keyboard' : `Keyboard + Gamepad ${gamepadIndex + 1}`
  }

  if (source === 'gamepad' && gamepadIndex !== null) {
    return `Gamepad ${gamepadIndex + 1}`
  }

  if (playerId === 'player2') {
    return 'Keyboard right side'
  }

  return playerId === 'player1' ? 'Keyboard' : 'Gamepad'
}

function localPlayerLabel(playerId: SimulationPlayerId): string {
  switch (playerId) {
    case 'player1':
      return 'Player 1'
    case 'player2':
      return 'Player 2'
    case 'player3':
      return 'Player 3'
    case 'player4':
      return 'Player 4'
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
          class="absolute inset-0"
          aria-label="Arena"
        />
        <section
          v-if="localLobbyVisible"
          class="pointer-events-none absolute bottom-4 left-4 z-[15] grid w-[min(34rem,calc(100%-2rem))] gap-2 sm:grid-cols-2"
          aria-label="Local players"
        >
          <div
            v-for="seat in localLobbySeats"
            :key="seat.id"
            class="border bg-[#10130f]/88 p-3 shadow-xl shadow-black/35 backdrop-blur-sm"
            :class="seat.active ? 'border-[#b9c7a7]/55' : 'border-[#f4f0df]/18'"
          >
            <div class="flex items-center justify-between gap-3">
              <p
                class="text-xs font-black uppercase tracking-[0.16em]"
                :class="seat.active ? 'text-[#b9c7a7]' : 'text-[#f4f0df]/55'"
              >
                {{ seat.label }}
              </p>
              <span
                class="border px-2 py-1 text-[0.65rem] font-black uppercase tracking-[0.12em]"
                :class="seat.active ? 'border-[#b9c7a7]/45 text-[#b9c7a7]' : 'border-[#f4f0df]/15 text-[#f4f0df]/45'"
              >
                {{ seat.active ? 'Active' : 'Open' }}
              </span>
            </div>
            <p class="mt-2 text-sm font-semibold text-[#f4f0df]">
              {{ seat.detail }}
            </p>
            <p class="mt-1 text-xs font-semibold uppercase tracking-[0.12em] text-[#d9d0b8]/75">
              {{ seat.deviceLabel }}
            </p>
          </div>
        </section>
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
