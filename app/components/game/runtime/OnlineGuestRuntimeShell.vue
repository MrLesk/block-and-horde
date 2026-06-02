<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, shallowRef, useTemplateRef } from 'vue'

import GameHudOverlay from '~/components/game/hud/GameHudOverlay.vue'
import TouchControlsOverlay from '~/components/game/runtime/TouchControlsOverlay.vue'
import { buildOnlineGuestInputCommand } from '~/components/game/runtime/online-guest-input'
import {
  applyOnlineGuestPresentationPrediction,
  interpolateOnlineGuestPresentationSnapshot,
  resolveOnlineGuestPresentationSnapshots,
} from '~/components/game/runtime/online-guest-prediction'
import {
  createBevyGameSceneRenderer,
  type BevyGameSceneRenderer,
} from '~/game/bevy-core'
import { buildGameHudState, buildTouchWeaponState } from '~/game/hud'
import type { GuestRoomClient } from '~/game/multiplayer/room'
import { buildGameRenderFrame, type GameRenderCamera } from '~/game/rendering'
import {
  createGameRuntime,
  localCoopCameraSubjects,
  localCoopCameraTarget,
  type GameRuntimeController,
  type GameRuntimeSnapshot,
  type RuntimeViewport,
} from '~/game/runtime'
import type {
  SimulationEvent,
  SimulationSnapshot,
} from '~/game/simulation'

const props = defineProps<{
  client: GuestRoomClient
  inputDeviceId: string
}>()

type GuestPeerSnapshot = NonNullable<ReturnType<GuestRoomClient['peerSnapshot']>>

let animationFrameId: number | null = null
let clientTick = 0
let disposed = false
let lastHostSnapshotReceivedAtMs = 0
let lastHostSnapshotSeq: number | null = null
let lastRenderedEventSeq = 0
let renderer: BevyGameSceneRenderer | null = null
let runtime: GameRuntimeController | null = null

const rendererHost = useTemplateRef<HTMLElement>('rendererHost')
const runtimeController = shallowRef<GameRuntimeController | null>(null)
const simulationSnapshot = shallowRef<SimulationSnapshot | null>(null)

const hudState = computed(() => {
  if (!simulationSnapshot.value) {
    return null
  }

  return buildGameHudState(simulationSnapshot.value)
})
const touchWeaponState = computed(() => buildTouchWeaponState(
  simulationSnapshot.value,
  props.client.peerSnapshot()?.playerId,
))

onMounted(() => {
  disposed = false
  lastHostSnapshotReceivedAtMs = 0
  lastHostSnapshotSeq = null
  runtime = createGameRuntime(window)
  runtimeController.value = runtime
  runtime.start()
  void mountArena()
})

onUnmounted(() => {
  disposed = true

  if (animationFrameId !== null) {
    window.cancelAnimationFrame(animationFrameId)
  }

  renderer?.destroy()
  renderer = null
  lastHostSnapshotReceivedAtMs = 0
  lastHostSnapshotSeq = null
  runtime?.cleanup()
  runtime = null
  runtimeController.value = null
  simulationSnapshot.value = null
})

async function mountArena(): Promise<void> {
  await nextTick()

  if (disposed || renderer) {
    return
  }

  if (!rendererHost.value) {
    throw new Error('Online guest renderer host is missing.')
  }

  const rendererInstance = await createBevyGameSceneRenderer(rendererHost.value, {
    focusedPlayerId: props.client.peerSnapshot()?.playerId ?? null,
    playerLabels: rendererPlayerLabels(),
  })

  if (disposed) {
    rendererInstance.destroy()
    return
  }

  renderer = rendererInstance
  animationFrameId = window.requestAnimationFrame(renderFrame)
}

function renderFrame(nowMs: number): void {
  if (disposed || !runtime || !renderer) {
    return
  }

  const runtimeState = runtime.snapshot()
  let peer = props.client.peerSnapshot()
  let snapshots = resolveOnlineGuestPresentationSnapshots(
    peer,
    simulationSnapshot.value,
    lastHostSnapshotSeq,
    lastHostSnapshotReceivedAtMs,
    nowMs,
  )

  if (peer?.status === 'running') {
    props.client.sendInput(guestInput(runtimeState, peer.playerId, snapshots.authoritativeSnapshot))
    peer = props.client.peerSnapshot() ?? peer
    snapshots = resolveOnlineGuestPresentationSnapshots(
      peer,
      simulationSnapshot.value,
      snapshots.lastHostSnapshotSeq,
      snapshots.lastHostSnapshotReceivedAtMs,
      nowMs,
    )
  }

  lastHostSnapshotSeq = snapshots.lastHostSnapshotSeq
  lastHostSnapshotReceivedAtMs = snapshots.lastHostSnapshotReceivedAtMs

  if (peer && snapshots.authoritativeSnapshot) {
    const events = unreadSimulationEvents(peer)
    const interpolatedSnapshot = interpolateOnlineGuestPresentationSnapshot(
      snapshots.previousSnapshot,
      snapshots.authoritativeSnapshot,
      peer.render.interpolationAlpha,
    )
    const renderSnapshot = applyOnlineGuestPresentationPrediction(
      interpolatedSnapshot,
      peer.playerId,
      peer.render.reconciliation.pendingInputs,
      nowMs - lastHostSnapshotReceivedAtMs,
    )

    const cameraPlayerIds = [peer.playerId]

    simulationSnapshot.value = renderSnapshot
    renderer.renderSnapshot(renderSnapshot, {
      viewport: readRendererViewport(),
      localPlayerIds: cameraPlayerIds,
      focusedPlayerId: peer.playerId,
      playerLabels: rendererPlayerLabels(),
      cameraTarget: localCoopCameraTarget(renderSnapshot, cameraPlayerIds),
      cameraSubjects: localCoopCameraSubjects(renderSnapshot, cameraPlayerIds),
      events,
      nowMs,
    })
  }

  animationFrameId = window.requestAnimationFrame(renderFrame)
}

function guestInput(
  runtimeState: GameRuntimeSnapshot,
  playerId: SimulationSnapshot['players'][number]['id'],
  snapshot: SimulationSnapshot | null,
) {
  const player = snapshot?.players.find(candidate => candidate.id === playerId)
  const inputCamera = snapshot && player
    ? buildRuntimeInputCamera(snapshot, readRendererViewport(), playerId)
    : null

  clientTick += 1

  return buildOnlineGuestInputCommand({
    clientTick,
    runtimeState,
    inputDeviceId: props.inputDeviceId,
    player: player ?? null,
    camera: inputCamera,
  })
}

function buildRuntimeInputCamera(
  snapshot: SimulationSnapshot,
  viewport: RuntimeViewport,
  playerId: SimulationSnapshot['players'][number]['id'],
): GameRenderCamera {
  const cameraPlayerIds = [playerId]

  return buildGameRenderFrame(snapshot, {
    viewport,
    localPlayerIds: cameraPlayerIds,
    cameraTarget: localCoopCameraTarget(snapshot, cameraPlayerIds),
    cameraSubjects: localCoopCameraSubjects(snapshot, cameraPlayerIds),
  }).camera
}

function readRendererViewport(): RuntimeViewport {
  if (!rendererHost.value) {
    throw new Error('Online guest renderer host is missing.')
  }

  return {
    width: Math.max(1, rendererHost.value.clientWidth),
    height: Math.max(1, rendererHost.value.clientHeight),
  }
}

function rendererPlayerLabels(): Readonly<Record<string, string>> {
  return Object.fromEntries(props.client.snapshot().fighters.map(player => [
    player.playerId,
    player.badge === 'You' ? 'You' : player.title,
  ]))
}

function unreadSimulationEvents(peer: GuestPeerSnapshot): SimulationEvent[] {
  const events = peer.render.events.filter(event => event.eventSeq > lastRenderedEventSeq)

  if (events.length > 0) {
    lastRenderedEventSeq = events[events.length - 1]?.eventSeq ?? lastRenderedEventSeq
  }

  return events.map(event => ({
    seq: event.eventSeq,
    tick: event.hostTick,
    kind: event.kind,
    ...event.data,
  }) as SimulationEvent)
}

function pauseMatch(): void {
  void props.client.peerSnapshot()
}

function resumeMatch(): void {
  void props.client.peerSnapshot()
}

function restartMatch(): void {
  void props.client.peerSnapshot()
}

function endMatch(): void {
  void props.client.peerSnapshot()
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
        :runtime="runtimeController"
        :weapon-name="touchWeaponState?.weaponName"
        :ammo-label="touchWeaponState?.ammoLabel"
      />
    </div>
  </section>
</template>
