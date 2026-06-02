<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, shallowRef, useTemplateRef } from 'vue'

import GameHudOverlay from '~/components/game/hud/GameHudOverlay.vue'
import TouchControlsOverlay from '~/components/game/runtime/TouchControlsOverlay.vue'
import {
  collectGameAudioCues,
  createGameAudioRuntime,
  type GameAudioRuntime,
} from '~/game/audio'
import { applyOnlineHostPresentationSmoothing } from '~/components/game/runtime/online-host-presentation'
import {
  createBevyGameSceneRenderer,
  type BevyGameSceneRenderer,
} from '~/game/bevy-core'
import { buildGameHudState, buildTouchWeaponState } from '~/game/hud'
import type { HostRoomClient } from '~/game/multiplayer/room'
import { buildGameRenderFrame, type GameRenderCamera } from '~/game/rendering'
import {
  createGameRuntime,
  localCoopCameraSubjects,
  localCoopCameraTarget,
  readPointerAimDirection,
  readPointerMovementIntent,
  type GameRuntimeController,
  type GameRuntimeSnapshot,
  type RuntimeInputDeviceState,
  type RuntimePlayerInputState,
  type RuntimeViewport,
} from '~/game/runtime'
import type {
  SimulationEvent,
  SimulationInputCommand,
  LocalSimulationPlayerId,
  SimulationSnapshot,
  SimulationWeaponSwitchIntent,
} from '~/game/simulation'

interface OnlineHostLocalPlayer {
  playerId: LocalSimulationPlayerId
  inputDeviceId: string | null
}

const props = defineProps<{
  client: HostRoomClient
  localPlayers: OnlineHostLocalPlayer[]
}>()

let animationFrameId: number | null = null
let disposed = false
let lastFrameMs: number | null = null
let audioRuntime: GameAudioRuntime | null = null
let renderer: BevyGameSceneRenderer | null = null
let runtime: GameRuntimeController | null = null

const rendererHost = useTemplateRef<HTMLElement>('rendererHost')
const simulationSnapshot = shallowRef<SimulationSnapshot | null>(null)
const runtimeController = shallowRef<GameRuntimeController | null>(null)
const inputSeqByPlayer = new Map<LocalSimulationPlayerId, number>()

const hudState = computed(() => {
  if (!simulationSnapshot.value) {
    return null
  }

  return buildGameHudState(simulationSnapshot.value)
})
const touchLocalPlayer = computed(() => props.localPlayers.find(player => player.inputDeviceId === 'touchscreen') ?? null)
const touchPlayerId = computed(() => touchLocalPlayer.value?.playerId ?? null)
const touchWeaponState = computed(() => buildTouchWeaponState(simulationSnapshot.value, touchPlayerId.value))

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
  disposed = false
  audioRuntime = createGameAudioRuntime()
  runtime = createGameRuntime(window)
  runtimeController.value = runtime
  runtime.start()
  window.addEventListener('keydown', handleGlobalKeyDown)
  window.addEventListener('keydown', handleAudioGesture)
  window.addEventListener('pointerdown', handleAudioGesture, { passive: true })
  void mountArena()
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
  simulationSnapshot.value = null
  window.removeEventListener('keydown', handleGlobalKeyDown)
  window.removeEventListener('keydown', handleAudioGesture)
  window.removeEventListener('pointerdown', handleAudioGesture)
})

async function mountArena(): Promise<void> {
  await nextTick()

  if (disposed || renderer) {
    return
  }

  const initialSnapshot = props.client.matchSnapshot()

  if (!initialSnapshot) {
    animationFrameId = window.requestAnimationFrame(() => {
      void mountArena()
    })
    return
  }

  if (!rendererHost.value) {
    throw new Error('Online host renderer host is missing.')
  }

  const rendererInstance = await createBevyGameSceneRenderer(rendererHost.value, {
    localPlayerIds: localPlayerIds(),
    focusedPlayerId: focusedLocalPlayerId(),
    playerLabels: rendererPlayerLabels(),
  })

  if (disposed) {
    rendererInstance.destroy()
    return
  }

  renderer = rendererInstance
  simulationSnapshot.value = initialSnapshot
  renderSnapshot(initialSnapshot, [], performance.now())
  lastFrameMs = performance.now()
  animationFrameId = window.requestAnimationFrame(renderFrame)
}

function renderFrame(nowMs: number): void {
  if (disposed || !runtime || !renderer) {
    return
  }

  const runtimeState = runtime.snapshot()
  const elapsedMs = lastFrameMs === null ? 0 : Math.max(0, nowMs - lastFrameMs)
  lastFrameMs = nowMs

  queueLocalInput(runtimeState)

  const frame = props.client.stepMatch(elapsedMs)

  if (frame) {
    const previousSnapshot = simulationSnapshot.value
    simulationSnapshot.value = frame.snapshot
    playAudioCues(frame.events, previousSnapshot, frame.snapshot)
    renderSnapshot(
      applyOnlineHostPresentationSmoothing(frame.snapshot, frame.accumulatorMs),
      frame.events,
      nowMs,
    )
  }

  animationFrameId = window.requestAnimationFrame(renderFrame)
}

function renderSnapshot(snapshot: SimulationSnapshot, events: readonly SimulationEvent[], nowMs: number): void {
  if (!renderer) {
    return
  }

  const cameraPlayerIds = localPlayerIds()

  renderer.renderSnapshot(snapshot, {
    viewport: readRendererViewport(),
    localPlayerIds: cameraPlayerIds,
    focusedPlayerId: focusedLocalPlayerId(),
    playerLabels: rendererPlayerLabels(),
    cameraTarget: localCoopCameraTarget(snapshot, cameraPlayerIds),
    cameraSubjects: localCoopCameraSubjects(snapshot, cameraPlayerIds),
    events: [...events],
    nowMs,
  })
}

function queueLocalInput(runtimeState: GameRuntimeSnapshot): void {
  const previousSnapshot = simulationSnapshot.value

  if (previousSnapshot?.lifecycle !== 'running') {
    return
  }

  const inputDevicesById = new Map(runtimeState.input.devices.map(device => [device.deviceId, device]))
  const inputCamera = buildRuntimeInputCamera(previousSnapshot, readRendererViewport())

  for (const localPlayer of props.localPlayers) {
    const player = previousSnapshot.players.find(candidate => candidate.id === localPlayer.playerId)

    if (!player) {
      continue
    }

    const input = localInputForPlayer(localPlayer, runtimeState, inputDevicesById)

    props.client.queueMatchCommand({
      kind: 'player-input',
      playerId: localPlayer.playerId,
      inputSeq: nextInputSeq(localPlayer.playerId),
      movement: readPointerMovementIntent(input, player.position, inputCamera),
      aim: readPointerAimDirection(input, player.aimDirection, player.position, inputCamera),
      firing: input.firing,
      switchWeapon: readSimulationWeaponSwitch(input.switchWeapon),
    } satisfies SimulationInputCommand)
  }
}

function localInputForPlayer(
  localPlayer: OnlineHostLocalPlayer,
  runtimeState: GameRuntimeSnapshot,
  inputDevicesById: ReadonlyMap<string, RuntimeInputDeviceState>,
): RuntimePlayerInputState {
  if (!localPlayer.inputDeviceId) {
    return runtimeState.input.players[localPlayer.playerId]
  }

  return inputDevicesById.get(localPlayer.inputDeviceId) ?? emptyRuntimePlayerInput()
}

function buildRuntimeInputCamera(
  snapshot: SimulationSnapshot,
  viewport: RuntimeViewport,
): GameRenderCamera {
  const cameraPlayerIds = localPlayerIds()

  return buildGameRenderFrame(snapshot, {
    viewport,
    localPlayerIds: cameraPlayerIds,
    cameraTarget: localCoopCameraTarget(snapshot, cameraPlayerIds),
    cameraSubjects: localCoopCameraSubjects(snapshot, cameraPlayerIds),
  }).camera
}

function readRendererViewport(): RuntimeViewport {
  if (!rendererHost.value) {
    throw new Error('Online host renderer host is missing.')
  }

  return {
    width: Math.max(1, rendererHost.value.clientWidth),
    height: Math.max(1, rendererHost.value.clientHeight),
  }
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

function nextInputSeq(playerId: LocalSimulationPlayerId): number {
  const nextSeq = (inputSeqByPlayer.get(playerId) ?? 0) + 1

  inputSeqByPlayer.set(playerId, nextSeq)
  return nextSeq
}

function localPlayerIds(): LocalSimulationPlayerId[] {
  return props.localPlayers.map(player => player.playerId)
}

function focusedLocalPlayerId(): LocalSimulationPlayerId | null {
  return touchPlayerId.value ?? localPlayerIds()[0] ?? null
}

function rendererPlayerLabels(): Readonly<Record<string, string>> {
  return Object.fromEntries(props.client.snapshot().fighters.map(player => [
    player.playerId,
    player.title,
  ]))
}

function pauseMatch(): void {
  props.client.pauseMatch()
  syncSnapshot()
}

function resumeMatch(): void {
  props.client.resumeMatch()
  syncSnapshot()
}

function endMatch(): void {
  props.client.endMatch()
  syncSnapshot()
}

function restartMatch(): void {
  props.client.restartMatch()
  syncSnapshot()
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

function syncSnapshot(): void {
  simulationSnapshot.value = props.client.matchSnapshot()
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
</script>

<template>
  <section class="relative h-screen w-full overflow-hidden bg-[#080a08] p-2 text-[#f4f0df] sm:p-4">
    <h1 class="sr-only">
      Block & Horde
    </h1>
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
  </section>
</template>
