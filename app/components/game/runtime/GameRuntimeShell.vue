<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue'

import GameHudOverlay from '~/components/game/hud/GameHudOverlay.vue'
import { buildGameHudState } from '~/game/hud'
import {
  GAME_RENDER_WORLD_UNIT_PX,
  type GameRenderFrame,
} from '~/game/rendering'
import type { GamePixiRenderer } from '~/game/rendering/pixi-renderer'
import {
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
  type GameSimulationConfig,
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

const rendererHost = ref<HTMLElement | null>(null)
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

  const simulationInstance = await createGameSimulation(createRuntimeSimulationConfig())

  if (disposed) {
    runtimeInstance.cleanup()
    return
  }

  simulation = simulationInstance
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
  simulationInstance.reset(createRuntimeSimulationConfig())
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
        movementSpeed: 5.2,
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
        knockbackImpulse: 0,
        lifetimeTicks: 60,
      },
      {
        id: 'grenade-preview',
        kind: 'grenade',
        ownerPlayerId: 'player2',
        position: { x: -2.2, y: 1.8 },
        velocity: { x: -0.6, y: 0.4 },
        damage: 80,
        knockbackImpulse: 0,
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
