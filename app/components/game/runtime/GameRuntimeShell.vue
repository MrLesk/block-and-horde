<script setup lang="ts">
import { Trash2 } from 'lucide-vue-next'
import { computed, nextTick, onMounted, onUnmounted, shallowRef, useTemplateRef } from 'vue'
import { useRoute } from 'vue-router'

import GameHudOverlay from '~/components/game/hud/GameHudOverlay.vue'
import BevyPresentationProofHarness from '~/components/game/runtime/BevyPresentationProofHarness.vue'
import TouchControlsOverlay from '~/components/game/runtime/TouchControlsOverlay.vue'
import { createBevyGameSimulation } from '~/game/bevy-core'
import type { GameSimulation } from '~/game/simulation-core'
import {
  collectGameAudioCues,
  createGameAudioRuntime,
  type GameAudioRuntime,
} from '~/game/audio'
import { buildGameHudState, buildTouchWeaponState } from '~/game/hud'
import { buildGameRenderFrame, type GameRenderCamera, type GameSceneRenderer } from '~/game/rendering'
import {
  canInputDeviceJoinLocalSeat,
  createLocalPlayableSimulationConfig,
  createGameRuntime,
  localCoopCameraTarget,
  readPointerAimDirection,
  readPointerMovementIntent,
  type GameRuntimeController,
  type GameRuntimeSnapshot,
  type RuntimeInputDeviceState,
  type RuntimePlayerInputState,
  type RuntimeViewport,
} from '~/game/runtime'
import {
  simulationPlayerIds,
  type SimulationEvent,
  type SimulationPlayerId,
  type SimulationSnapshot,
  type SimulationWeaponSwitchIntent,
} from '~/game/simulation'

let animationFrameId: number | null = null
let disposed = false
let lastFrameMs: number | null = null
let audioRuntime: GameAudioRuntime | null = null
let renderer: GameSceneRenderer | null = null
let runtime: GameRuntimeController | null = null
let simulation: GameSimulation | null = null
let enteringArena = false

const localPlayerIds = simulationPlayerIds satisfies readonly SimulationPlayerId[]
type LocalPlayerId = typeof localPlayerIds[number]
const inputSeqByPlayer = playerNumberRecord()

const route = useRoute()
const rendererHost = useTemplateRef<HTMLElement>('rendererHost')
const localFlowPhase = shallowRef<'ready-room' | 'arena'>('ready-room')
const runtimeController = shallowRef<GameRuntimeController | null>(null)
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

  return buildGameHudState(simulationSnapshot.value)
})
const readyRoomVisible = computed(() => localFlowPhase.value === 'ready-room')
const arenaVisible = computed(() => localFlowPhase.value === 'arena')
const bevyRendererProofVisible = computed(() => route.query.bevyRendererProof === '1')
const canEnterArena = computed(() => readyRoomVisible.value && activeLocalPlayerIds().length > 0)
const touchPlayerId = computed(() =>
  activeLocalPlayerIds().find(playerId => localSeatState.value[playerId].inputDeviceId === 'touchscreen') ?? null,
)
const touchWeaponState = computed(() => buildTouchWeaponState(
  arenaVisible.value ? simulationSnapshot.value : null,
  touchPlayerId.value,
))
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
  if (bevyRendererProofVisible.value) {
    return
  }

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
  runtimeController.value = null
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
  runtimeController.value = runtimeInstance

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
  const simulationInstance = await createBevyGameSimulation(createActiveLocalSimulationConfig())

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
  simulationInstance: GameSimulation,
): Promise<void> {
  if (!rendererHost.value) {
    throw new Error('Game renderer host is missing.')
  }

  const { createGameSceneRenderer } = await import('~/game/rendering')
  const rendererInstance = await createGameSceneRenderer(rendererHost.value, {
    localPlayerIds: activeLocalPlayerIds(),
    focusedPlayerId: focusedLocalPlayerId(),
    playerLabels: rendererPlayerLabels(),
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
  simulationInstance: GameSimulation,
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
    focusedPlayerId: focusedLocalPlayerId(),
    playerLabels: rendererPlayerLabels(),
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
    if (!canInputDeviceJoinLocalSeat(inputDevice)) {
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
  seatState: Record<LocalPlayerId, LocalSeatState>,
  inputDeviceId: string,
): LocalPlayerId | null {
  return localPlayerIds.find(playerId => seatState[playerId].inputDeviceId === inputDeviceId) ?? null
}

function assignedInputDeviceIds(seatState: Record<LocalPlayerId, LocalSeatState>): Set<string> {
  const deviceIds = new Set<string>()

  for (const playerId of localPlayerIds) {
    const inputDeviceId = seatState[playerId].inputDeviceId

    if (inputDeviceId) {
      deviceIds.add(inputDeviceId)
    }
  }

  return deviceIds
}

function nextOpenLocalPlayerId(seatState: Record<LocalPlayerId, LocalSeatState>): LocalPlayerId | null {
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
  simulationInstance: GameSimulation,
  runtimeState: GameRuntimeSnapshot,
): void {
  const previousSnapshot = simulationSnapshot.value

  if (previousSnapshot?.lifecycle !== 'running') {
    return
  }

  const inputDevicesById = new Map(runtimeState.input.devices.map(device => [device.deviceId, device]))
  const inputCamera = buildRuntimeInputCamera(previousSnapshot, readRendererViewport())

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
      movement: readPointerMovementIntent(input, player.position, inputCamera),
      aim: readPointerAimDirection(input, player.aimDirection, player.position, inputCamera),
      firing: input.firing,
      switchWeapon: readSimulationWeaponSwitch(input.switchWeapon),
    })
  }
}

function localInputForPlayer(
  playerId: LocalPlayerId,
  runtimeState: GameRuntimeSnapshot,
  inputDevicesById: ReadonlyMap<string, RuntimeInputDeviceState>,
): RuntimePlayerInputState {
  const inputDeviceId = localSeatState.value[playerId].inputDeviceId

  if (!inputDeviceId) {
    return runtimeState.input.players[playerId]
  }

  return inputDevicesById.get(inputDeviceId) ?? emptyRuntimePlayerInput()
}

function buildRuntimeInputCamera(
  snapshot: SimulationSnapshot,
  viewport: RuntimeViewport,
): GameRenderCamera {
  return buildGameRenderFrame(snapshot, {
    viewport,
    localPlayerIds: activeLocalPlayerIds(),
    cameraTarget: localCoopCameraTarget(snapshot),
    cameraSubjects: snapshot.players.map(player => player.position),
  }).camera
}

function readSimulationWeaponSwitch(switchWeapon: RuntimePlayerInputState['switchWeapon']): SimulationWeaponSwitchIntent {
  return switchWeapon
}

function emptyRuntimePlayerInput(): RuntimePlayerInputState {
  return {
    movement: { x: 0, y: 0 },
    aim: { x: 0, y: 0 },
    pointer: null,
    pointerMovementActive: false,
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

function syncSimulationSnapshot(simulationInstance: GameSimulation): void {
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

function activeLocalPlayerIds(): LocalPlayerId[] {
  return localPlayerIds.filter(playerId => localSeatState.value[playerId].active)
}

function focusedLocalPlayerId(): LocalPlayerId | null {
  return touchPlayerId.value ?? activeLocalPlayerIds()[0] ?? null
}

function rendererPlayerLabels(): Readonly<Record<SimulationPlayerId, string>> {
  return Object.fromEntries(activeLocalPlayerIds().map(playerId => [
    playerId,
    localPlayerLabel(playerId),
  ]))
}

function localPlayerLabel(playerId: LocalPlayerId): string {
  return `Player ${localPlayerNumber(playerId)}`
}

function visibleLocalPlayerIds(): LocalPlayerId[] {
  const activePlayerIds = localPlayerIds.filter(playerId => localSeatState.value[playerId].active)
  const nextOpenPlayerId = localPlayerIds.find(playerId => !localSeatState.value[playerId].active)

  return nextOpenPlayerId ? [...activePlayerIds, nextOpenPlayerId] : activePlayerIds
}

function removeReadyRoomPlayer(playerId: LocalPlayerId): void {
  const seat = localSeatState.value[playerId]

  if (!seat.active) {
    return
  }

  localSeatState.value = {
    ...localSeatState.value,
    [playerId]: createOpenLocalSeatState(),
  }
}

function createInitialLocalSeatState(): Record<LocalPlayerId, LocalSeatState> {
  return Object.fromEntries(localPlayerIds.map(playerId => [playerId, createOpenLocalSeatState()])) as Record<LocalPlayerId, LocalSeatState>
}

function createOpenLocalSeatState(): LocalSeatState {
  return {
    active: false,
    deviceLabel: 'Open',
    inputDeviceId: null,
  }
}

function playerNumberRecord(): Record<LocalPlayerId, number> {
  return Object.fromEntries(localPlayerIds.map(playerId => [playerId, 0])) as Record<LocalPlayerId, number>
}

function localPlayerNumber(playerId: LocalPlayerId): number {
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

function requireSimulation(): GameSimulation {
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
    <BevyPresentationProofHarness v-if="bevyRendererProofVisible" />
    <section
      v-else-if="readyRoomVisible"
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
            Press a keyboard, gamepad, mouse fire, or touch stick to join. Enter the arena when everyone is in.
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
              <div class="flex min-w-0 items-start justify-between gap-2">
                <p
                  class="min-w-0 truncate text-[0.62rem] font-black uppercase tracking-[0.12em]"
                  :class="seat.active ? 'text-[#b9c7a7]' : 'text-[#f4f0df]/55'"
                >
                  {{ seat.label }}
                </p>
                <button
                  v-if="seat.active"
                  type="button"
                  class="grid h-7 w-7 shrink-0 place-items-center border border-[#f65b4a]/45 bg-[#211c16]/80 text-[#f65b4a] transition hover:border-[#f65b4a] hover:bg-[#2c2118] hover:text-[#ff725f]"
                  :aria-label="`Remove ${seat.label}`"
                  :title="`Remove ${seat.label}`"
                  @click="removeReadyRoomPlayer(seat.id)"
                >
                  <Trash2 class="h-3.5 w-3.5" :stroke-width="2.7" aria-hidden="true" />
                </button>
              </div>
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
      <TouchControlsOverlay
        :runtime="runtimeController"
        @gesture="handleAudioGesture"
      />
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
        <TouchControlsOverlay
          v-if="touchPlayerId"
          :runtime="runtimeController"
          :weapon-name="touchWeaponState?.weaponName"
          :ammo-label="touchWeaponState?.ammoLabel"
          @gesture="handleAudioGesture"
        />
      </div>
    </div>
  </section>
</template>
