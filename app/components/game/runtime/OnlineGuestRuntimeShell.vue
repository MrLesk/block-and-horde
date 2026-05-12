<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, shallowRef, useTemplateRef } from 'vue'

import GameHudOverlay from '~/components/game/hud/GameHudOverlay.vue'
import TouchControlsOverlay from '~/components/game/runtime/TouchControlsOverlay.vue'
import { buildGameHudState, buildTouchWeaponState } from '~/game/hud'
import type { GuestRoomClient } from '~/game/multiplayer/room'
import { buildGameRenderFrame, type GameRenderCamera, type GameSceneRenderer } from '~/game/rendering'
import {
  createGameRuntime,
  localCoopCameraTarget,
  readPointerAimDirection,
  readPointerMovementIntent,
  type GameRuntimeController,
  type GameRuntimeSnapshot,
  type RuntimePlayerInputState,
  type RuntimeViewport,
} from '~/game/runtime'
import type {
  SimulationEvent,
  SimulationHealthSnapshot,
  SimulationMatchState,
  SimulationSnapshot,
  SimulationVector,
  SimulationWaveState,
  SimulationWeaponSwitchIntent,
} from '~/game/simulation'

const props = defineProps<{
  client: GuestRoomClient
}>()

type GuestPeerSnapshot = NonNullable<ReturnType<GuestRoomClient['peerSnapshot']>>
type HostSnapshot = NonNullable<GuestPeerSnapshot['render']['currentSnapshot']>

let animationFrameId: number | null = null
let clientTick = 0
let disposed = false
let lastRenderedEventSeq = 0
let renderer: GameSceneRenderer | null = null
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

  const { createGameSceneRenderer } = await import('~/game/rendering')
  const rendererInstance = await createGameSceneRenderer(rendererHost.value, {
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
  const peer = props.client.peerSnapshot()
  const hostSnapshot = peer?.render.currentSnapshot
  const nextSnapshot = hostSnapshot
    ? simulationSnapshotFromHostSnapshot(hostSnapshot)
    : simulationSnapshot.value

  if (peer?.status === 'running') {
    props.client.sendInput(guestInput(runtimeState, peer.playerId, nextSnapshot))
  }

  if (hostSnapshot && nextSnapshot) {
    const events = unreadSimulationEvents(peer)

    simulationSnapshot.value = nextSnapshot
    renderer.renderSnapshot(nextSnapshot, {
      viewport: readRendererViewport(),
      localPlayerIds: [peer.playerId],
      focusedPlayerId: peer.playerId,
      playerLabels: rendererPlayerLabels(),
      cameraTarget: localCoopCameraTarget(nextSnapshot),
      cameraSubjects: nextSnapshot.players.map(player => player.position),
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
  const primary = runtimeState.input.players.player1
  const mouse = runtimeState.input.devices.find(device => device.deviceId === 'mouse')
  const touch = runtimeState.input.devices.find(device => device.deviceId === 'touchscreen')
  const player = snapshot?.players.find(candidate => candidate.id === playerId)
  const inputCamera = snapshot && player
    ? buildRuntimeInputCamera(snapshot, readRendererViewport(), playerId)
    : null
  const mouseMovement = mouse && player && inputCamera
    ? readPointerMovementIntent(mouse, player.position, inputCamera)
    : mouse?.movement
  const mouseAim = mouse && player && inputCamera
    ? readPointerAimDirection(mouse, player.aimDirection, player.position, inputCamera)
    : mouse?.aim
  const touchAim = touch?.aim
  const movement = vectorActive(primary.movement) ? primary.movement : mouseMovement ?? primary.movement
  const aim = vectorActive(touchAim)
    ? touchAim
    : vectorActive(mouseAim)
      ? mouseAim
      : vectorActive(primary.aim) ? primary.aim : movement
  const switchWeapon = primary.switchWeapon !== 'none'
    ? primary.switchWeapon
    : mouse?.switchWeapon ?? 'none'

  clientTick += 1

  return {
    clientTick,
    move: movement,
    aim,
    fire: primary.firing || Boolean(mouse?.firing),
    switchWeapon: readSimulationWeaponSwitch(switchWeapon),
  }
}

function buildRuntimeInputCamera(
  snapshot: SimulationSnapshot,
  viewport: RuntimeViewport,
  playerId: SimulationSnapshot['players'][number]['id'],
): GameRenderCamera {
  return buildGameRenderFrame(snapshot, {
    viewport,
    localPlayerIds: [playerId],
    cameraTarget: localCoopCameraTarget(snapshot),
    cameraSubjects: snapshot.players.map(player => player.position),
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
  return Object.fromEntries(props.client.snapshot().players.map(player => [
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
    tick: event.hostTick,
    kind: event.kind,
    ...event.data,
  }) as SimulationEvent)
}

function simulationSnapshotFromHostSnapshot(snapshot: HostSnapshot): SimulationSnapshot {
  const lifecycle = lifecycleFromPhase(snapshot.phase)
  const tickRate = 60
  const match = matchStateFromHostSnapshot(snapshot, lifecycle)

  return {
    matchId: snapshot.matchId,
    snapshotSeq: snapshot.snapshotSeq,
    tick: snapshot.hostTick,
    tickRate,
    lifecycle,
    health: emptyHealthSnapshot(),
    weaponDefinitions: snapshot.weaponDefinitions,
    inputSeqByPlayer: snapshot.lastAppliedInputSeq,
    match,
    players: snapshot.entities.players as SimulationSnapshot['players'],
    enemies: snapshot.entities.enemies as SimulationSnapshot['enemies'],
    arenaObjects: snapshot.entities.arenaObjects as SimulationSnapshot['arenaObjects'],
    projectiles: snapshot.entities.projectiles as SimulationSnapshot['projectiles'],
    pickups: snapshot.entities.pickups as SimulationSnapshot['pickups'],
  }
}

function matchStateFromHostSnapshot(
  snapshot: HostSnapshot,
  lifecycle: SimulationSnapshot['lifecycle'],
): SimulationMatchState {
  const waveState: SimulationWaveState = {
    wave: snapshot.wave,
    phase: lifecycle === 'ended' ? 'failed' : 'spawning',
    budget: snapshot.entities.enemies.length,
    spawned: snapshot.entities.enemies.length,
    defeated: 0,
    activeEnemyCap: Math.max(1, snapshot.entities.enemies.length),
    spawnEveryTicks: 0,
    nextSpawnTick: null,
    intermissionTicksRemaining: 0,
    entranceIndex: 0,
    entrances: [],
  }

  return {
    id: snapshot.matchId,
    lifecycle,
    wave: snapshot.wave,
    waveState,
    score: snapshot.score,
    enemyDefeatCount: 0,
    startedAtTick: 0,
    pausedAtTick: lifecycle === 'paused' ? snapshot.hostTick : null,
    endedAtTick: lifecycle === 'ended' ? snapshot.hostTick : null,
    result: null,
  }
}

function emptyHealthSnapshot(): SimulationHealthSnapshot {
  return {
    metrics: {
      averageTickDurationMs: 0,
      worstTickDurationMs: 0,
      renderFrameRate: null,
      dynamicBodyCount: 0,
      activeEnemyCount: 0,
      projectileCount: 0,
      gameplayDebrisCount: 0,
      peerCount: 0,
      outboundSnapshotRate: 0,
      lastOutboundSnapshotBytes: 0,
    },
    issues: [],
  }
}

function lifecycleFromPhase(phase: HostSnapshot['phase']): SimulationSnapshot['lifecycle'] {
  switch (phase) {
    case 'paused':
      return 'paused'
    case 'ended':
      return 'ended'
    case 'playing':
      return 'running'
  }
}

function vectorActive(vector: SimulationVector | undefined): vector is SimulationVector {
  return Boolean(vector && (vector.x !== 0 || vector.y !== 0))
}

function readSimulationWeaponSwitch(switchWeapon: RuntimePlayerInputState['switchWeapon']): SimulationWeaponSwitchIntent {
  return switchWeapon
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
