<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, shallowRef, useTemplateRef } from 'vue'

import GameHudOverlay from '~/components/game/hud/GameHudOverlay.vue'
import {
  collectGameAudioCues,
  createGameAudioRuntime,
  type GameAudioRuntime,
} from '~/game/audio'
import { buildGameHudState } from '~/game/hud'
import type { GameSceneRenderer } from '~/game/rendering'
import {
  createLocalPlayableSimulationConfig,
  createGameRuntime,
  localCoopCameraTarget,
  type GameRuntimeController,
  type GameRuntimeSnapshot,
  type RuntimeInputDeviceState,
  type RuntimePlayerInputState,
  type RuntimeViewport,
} from '~/game/runtime'
import {
  createGameSimulation,
  simulationPlayerIds,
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
let renderer: GameSceneRenderer | null = null
let runtime: GameRuntimeController | null = null
let simulation: GameSimulationCore | null = null
let enteringArena = false

const localPlayerIds = simulationPlayerIds satisfies readonly SimulationPlayerId[]
const inputSeqByPlayer = playerNumberRecord()

const rendererHost = useTemplateRef<HTMLElement>('rendererHost')
const localFlowPhase = shallowRef<'ready-room' | 'arena'>('ready-room')
const simulationSnapshot = shallowRef<SimulationSnapshot | null>(null)
const localSeatState = shallowRef(createInitialLocalSeatState())

interface LocalSeatState {
  active: boolean
  deviceLabel: string
  inputDeviceId: string | null
}

const hudState = computed(() => {
  if (!simulationSnapshot.value) {
    return null
  }

  return buildGameHudState(simulationSnapshot.value, activeLocalPlayerIds()[0] ?? simulationSnapshot.value.players[0]?.id ?? 'player1')
})
const readyRoomVisible = computed(() => localFlowPhase.value === 'ready-room')
const arenaVisible = computed(() => localFlowPhase.value === 'arena')
const canEnterArena = computed(() => readyRoomVisible.value && activeLocalPlayerIds().length > 0)
const readyRoomSeats = computed(() => visibleLocalPlayerIds().map(playerId => ({
  id: playerId,
  label: localPlayerLabel(playerId),
  active: localSeatState.value[playerId].active,
  deviceLabel: localSeatState.value[playerId].deviceLabel,
  detail: localSeatState.value[playerId].active ? localSeatState.value[playerId].deviceLabel : 'Press any control',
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
  animationFrameId = window.requestAnimationFrame(() => {
    renderReadyRoomFrame(runtimeInstance)
  })
}

async function enterArena(): Promise<void> {
  const runtimeInstance = runtime

  if (enteringArena || !runtimeInstance || activeLocalPlayerIds().length === 0) {
    return
  }

  enteringArena = true
  localFlowPhase.value = 'arena'
  resetInputSequences()
  const simulationInstance = await createGameSimulation(createActiveLocalSimulationConfig())

  if (disposed) {
    enteringArena = false
    return
  }

  simulation = simulationInstance
  simulationInstance.start()
  simulationSnapshot.value = simulationInstance.snapshot()
  await nextTick()

  if (disposed) {
    enteringArena = false
    return
  }

  await mountRenderer(runtimeInstance, simulationInstance)
  playAudioCues(simulationInstance.inspect().events, null, simulationSnapshot.value)
  enteringArena = false
}

async function mountRenderer(
  runtimeInstance: GameRuntimeController,
  simulationInstance: GameSimulationCore,
): Promise<void> {
  if (!rendererHost.value) {
    throw new Error('Game renderer host is missing.')
  }

  const { createGameSceneRenderer } = await import('~/game/rendering')
  const rendererInstance = await createGameSceneRenderer(rendererHost.value, {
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

function renderReadyRoomFrame(runtimeInstance: GameRuntimeController): void {
  if (disposed || localFlowPhase.value !== 'ready-room') {
    return
  }

  const runtimeState = runtimeInstance.snapshot()
  syncReadyRoomPlayers(runtimeState)

  if (runtimeState.input.startRequested && canEnterArena.value) {
    void enterArena()
    return
  }

  animationFrameId = window.requestAnimationFrame(() => {
    renderReadyRoomFrame(runtimeInstance)
  })
}

function syncReadyRoomPlayers(runtimeState: GameRuntimeSnapshot): void {
  let changed = false
  const nextSeatState = structuredClone(localSeatState.value)
  const assignedDeviceIds = assignedInputDeviceIds(nextSeatState)

  for (const inputDevice of runtimeState.input.devices) {
    if (!inputDevice.active) {
      continue
    }

    const currentPlayerId = playerIdForInputDevice(nextSeatState, inputDevice.deviceId)

    if (currentPlayerId) {
      if (nextSeatState[currentPlayerId].deviceLabel !== inputDevice.deviceLabel) {
        nextSeatState[currentPlayerId] = {
          ...nextSeatState[currentPlayerId],
          deviceLabel: inputDevice.deviceLabel,
        }
        changed = true
      }
      continue
    }

    if (assignedDeviceIds.has(inputDevice.deviceId)) {
      continue
    }

    const nextPlayerId = nextOpenLocalPlayerId(nextSeatState)

    if (!nextPlayerId) {
      continue
    }

    nextSeatState[nextPlayerId] = {
      active: true,
      deviceLabel: inputDevice.deviceLabel,
      inputDeviceId: inputDevice.deviceId,
    }
    assignedDeviceIds.add(inputDevice.deviceId)
    changed = true
  }

  if (changed) {
    localSeatState.value = nextSeatState
  }
}

function playerIdForInputDevice(
  seatState: Record<SimulationPlayerId, LocalSeatState>,
  inputDeviceId: string,
): SimulationPlayerId | null {
  return localPlayerIds.find(playerId => seatState[playerId].inputDeviceId === inputDeviceId) ?? null
}

function assignedInputDeviceIds(seatState: Record<SimulationPlayerId, LocalSeatState>): Set<string> {
  const deviceIds = new Set<string>()

  for (const playerId of localPlayerIds) {
    const inputDeviceId = seatState[playerId].inputDeviceId

    if (inputDeviceId) {
      deviceIds.add(inputDeviceId)
    }
  }

  return deviceIds
}

function nextOpenLocalPlayerId(seatState: Record<SimulationPlayerId, LocalSeatState>): SimulationPlayerId | null {
  return localPlayerIds.find(playerId => !seatState[playerId].active) ?? null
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

  const inputDevicesById = new Map(runtimeState.input.devices.map(device => [device.deviceId, device]))

  for (const playerId of localPlayerIds) {
    const player = previousSnapshot?.players.find(candidate => candidate.id === playerId)

    if (!player) {
      continue
    }

    const input = localInputForPlayer(playerId, runtimeState, inputDevicesById)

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

function localInputForPlayer(
  playerId: SimulationPlayerId,
  runtimeState: GameRuntimeSnapshot,
  inputDevicesById: ReadonlyMap<string, RuntimeInputDeviceState>,
): RuntimePlayerInputState {
  const inputDeviceId = localSeatState.value[playerId].inputDeviceId

  if (!inputDeviceId) {
    return runtimeState.input.players[playerId]
  }

  return inputDevicesById.get(inputDeviceId) ?? emptyRuntimePlayerInput()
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

function emptyRuntimePlayerInput(): RuntimePlayerInputState {
  return {
    movement: { x: 0, y: 0 },
    aim: { x: 0, y: 0 },
    firing: false,
    switchWeapon: 'none',
    active: false,
    source: 'none',
    assignedGamepadIndex: null,
    pressedAimKeys: [],
    pressedMovementKeys: [],
  }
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
  const previousSnapshot = simulationSnapshot.value
  const previousEventCount = simulationInstance.inspect().events.length

  resetInputSequences()
  simulationInstance.reset(createActiveLocalSimulationConfig())
  simulationInstance.start()
  syncSimulationSnapshot(simulationInstance)
  playAudioCues(
    simulationInstance.inspect().events.slice(previousEventCount),
    previousSnapshot,
    simulationSnapshot.value,
  )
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

function localPlayerLabel(playerId: SimulationPlayerId): string {
  return `Player ${localPlayerNumber(playerId)}`
}

function visibleLocalPlayerIds(): SimulationPlayerId[] {
  const activePlayerIds = localPlayerIds.filter(playerId => localSeatState.value[playerId].active)
  const nextOpenPlayerId = localPlayerIds.find(playerId => !localSeatState.value[playerId].active)

  return nextOpenPlayerId ? [...activePlayerIds, nextOpenPlayerId] : activePlayerIds
}

function createInitialLocalSeatState(): Record<SimulationPlayerId, LocalSeatState> {
  return Object.fromEntries(localPlayerIds.map(playerId => [playerId, {
    active: false,
    deviceLabel: 'Open',
    inputDeviceId: null,
  }])) as Record<SimulationPlayerId, LocalSeatState>
}

function playerNumberRecord(): Record<SimulationPlayerId, number> {
  return Object.fromEntries(localPlayerIds.map(playerId => [playerId, 0])) as Record<SimulationPlayerId, number>
}

function localPlayerNumber(playerId: SimulationPlayerId): number {
  return Number(playerId.replace('player', ''))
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
      Block & Horde
    </h1>
    <div class="absolute inset-0 bg-[linear-gradient(rgba(244,240,223,0.035)_1px,transparent_1px),linear-gradient(90deg,rgba(244,240,223,0.03)_1px,transparent_1px)] bg-[size:42px_42px]" />
    <div class="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-[#1a2118] to-transparent" />
    <section
      v-if="readyRoomVisible"
      class="relative mx-auto flex min-h-screen w-full max-w-6xl flex-col justify-center gap-6 px-4 py-8 sm:px-6"
      aria-label="Local ready room"
    >
      <div class="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div class="max-w-xl">
          <p class="text-xs font-black uppercase tracking-[0.18em] text-[#67d8ff]">
            Local run
          </p>
          <h2 class="mt-2 text-4xl font-black uppercase leading-none text-[#f4f0df] sm:text-6xl">
            Enter Arena
          </h2>
          <p class="mt-3 text-sm font-semibold leading-6 text-[#d9d0b8] sm:text-base">
            Press any movement, fire, weapon, mouse, or gamepad control to join. Enter the arena when everyone is in.
          </p>
        </div>
        <button
          type="button"
          class="min-h-12 border px-5 py-3 text-sm font-black uppercase tracking-[0.12em] transition disabled:cursor-not-allowed disabled:border-[#f4f0df]/20 disabled:bg-[#10130f]/70 disabled:text-[#f4f0df]/35 enabled:border-[#f0b84a] enabled:bg-[#f0b84a] enabled:text-[#15110a] enabled:hover:bg-[#ffd166]"
          :disabled="!canEnterArena"
          @click="enterArena"
        >
          {{ canEnterArena ? 'Enter Arena' : 'Waiting' }}
        </button>
      </div>
      <section
        class="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8"
        aria-label="Local players"
      >
        <div
          v-for="seat in readyRoomSeats"
          :key="seat.id"
          class="aspect-square min-h-0 border bg-[#10130f]/88 p-3 shadow-xl shadow-black/35 backdrop-blur-sm"
          :class="seat.active ? 'border-[#b9c7a7]/60' : 'border-[#f4f0df]/18'"
        >
          <div class="flex h-full flex-col justify-between gap-2">
            <div>
              <p
                class="text-[0.62rem] font-black uppercase tracking-[0.12em]"
                :class="seat.active ? 'text-[#b9c7a7]' : 'text-[#f4f0df]/55'"
              >
                {{ seat.label }}
              </p>
              <span
                class="mt-2 inline-flex border px-1.5 py-1 text-[0.58rem] font-black uppercase tracking-[0.08em]"
                :class="seat.active ? 'border-[#b9c7a7]/45 text-[#b9c7a7]' : 'border-[#f4f0df]/15 text-[#f4f0df]/45'"
              >
                {{ seat.active ? 'Active' : 'Open' }}
              </span>
            </div>
            <div>
              <p class="text-xs font-semibold leading-tight text-[#f4f0df]">
                {{ seat.detail }}
              </p>
              <p class="mt-1 text-[0.58rem] font-semibold uppercase tracking-[0.08em] text-[#d9d0b8]/75">
                {{ seat.deviceLabel }}
              </p>
            </div>
          </div>
        </div>
      </section>
    </section>
    <div
      v-else-if="arenaVisible"
      class="relative h-screen w-full p-2 sm:p-4"
    >
      <div class="relative h-full overflow-hidden border border-[#f4f0df]/18 bg-[#10130f] shadow-2xl shadow-black/45 outline outline-1 outline-black/60">
        <div class="pointer-events-none absolute inset-0 z-[1] bg-[radial-gradient(circle_at_center,transparent_0,transparent_58%,rgba(0,0,0,0.46)_100%)]" />
        <div class="pointer-events-none absolute inset-0 z-[2] border border-[#67d8ff]/10" />
        <div
          ref="rendererHost"
          class="absolute inset-0"
          aria-label="Arena"
        />
        <GameHudOverlay
          v-if="hudState"
          :state="hudState"
          @pause="pauseMatch"
          @resume="resumeMatch"
          @restart="restartMatch"
          @end="endMatch"
        />
      </div>
    </div>
  </section>
</template>
