<script setup lang="ts">
import { computed, onMounted, onUnmounted, shallowRef } from 'vue'
import { useRoute } from 'vue-router'

import OnlineHostRuntimeShell from '~/components/game/runtime/OnlineHostRuntimeShell.vue'
import LobbyShell from '~/components/lobby/LobbyShell.vue'
import { createDenseLobbySnapshot, isDenseLobbyFixtureQuery } from '~/components/lobby/lobby-fixtures'
import {
  type HostRoomClient,
  type MultiplayerRoomLocalControlKind,
  type MultiplayerRoomLocalPlayer,
  createBrowserRoomEnvironment,
  createHostRoomClient,
  initialHostRoomSnapshot,
} from '~/game/multiplayer/room'
import {
  canInputDeviceJoinLocalSeat,
  createGameRuntime,
  type GameRuntimeController,
  type GameRuntimeSnapshot,
  type RuntimeInputDeviceState,
} from '~/game/runtime'
import { simulationPlayerIds, type LocalSimulationPlayerId } from '~/game/simulation'

const route = useRoute()
const useDenseLobbyFixture = isDenseLobbyFixtureQuery(route.query)
const room = shallowRef(useDenseLobbyFixture ? createDenseLobbySnapshot('host') : initialHostRoomSnapshot())
const localPlayerIds = simulationPlayerIds satisfies readonly LocalSimulationPlayerId[]
type LocalPlayerId = typeof localPlayerIds[number]

let client: HostRoomClient | null = null
let runtime: GameRuntimeController | null = null
let animationFrameId: number | null = null
let disposed = false

interface LocalSeatState {
  active: boolean
  controlKind: MultiplayerRoomLocalControlKind | null
  deviceLabel: string
  inputDeviceId: string | null
}

const localSeatState = shallowRef(createInitialLocalSeatState())
const onlineLocalPlayers = computed(() => activeLocalPlayerIds().map(playerId => ({
  playerId,
  inputDeviceId: localSeatState.value[playerId].inputDeviceId,
})))

onMounted(() => {
  if (useDenseLobbyFixture) {
    return
  }

  disposed = false
  runtime = createGameRuntime(window)
  runtime.start()
  client = createHostRoomClient(createBrowserRoomEnvironment(window, snapshot => {
    room.value = snapshot
  }))
  client.connect()
  animationFrameId = window.requestAnimationFrame(syncLocalLobbyFrame)
})

onUnmounted(() => {
  if (useDenseLobbyFixture) {
    return
  }

  disposed = true
  if (animationFrameId !== null) {
    window.cancelAnimationFrame(animationFrameId)
    animationFrameId = null
  }
  runtime?.cleanup()
  runtime = null
  client?.leave('closed-page')
  client = null
})

function startMatch(): void {
  void client?.startMatch()
}

function removeLocalPlayer(playerId: string): void {
  const localPlayerId = asLocalPlayerId(playerId)

  if (!localPlayerId || !localSeatState.value[localPlayerId].active) {
    return
  }

  localSeatState.value = {
    ...localSeatState.value,
    [localPlayerId]: createOpenLocalSeatState(),
  }
  publishLocalPlayers()
}

function syncLocalLobbyFrame(): void {
  if (disposed || !runtime) {
    return
  }

  if (room.value.status === 'started' || room.value.status === 'ended' || room.value.status === 'error') {
    runtime.stop()
    animationFrameId = null
    return
  }

  const runtimeState = runtime.snapshot()
  const changed = syncLocalPlayers(runtimeState)

  if (changed) {
    publishLocalPlayers()
  }

  if (runtimeState.input.startRequested && room.value.canStart) {
    startMatch()
  }

  animationFrameId = window.requestAnimationFrame(syncLocalLobbyFrame)
}

function syncLocalPlayers(runtimeState: GameRuntimeSnapshot): boolean {
  let changed = false
  const nextSeatState = structuredClone(localSeatState.value)
  const assignedDeviceIds = assignedInputDeviceIds(nextSeatState)

  for (const inputDevice of runtimeState.input.devices) {
    if (!canInputDeviceJoinLocalSeat(inputDevice)) {
      continue
    }

    const currentPlayerId = playerIdForInputDevice(nextSeatState, inputDevice.deviceId)
    const controlKind = localControlKind(inputDevice)

    if (currentPlayerId) {
      if (
        nextSeatState[currentPlayerId].deviceLabel !== inputDevice.deviceLabel
        || nextSeatState[currentPlayerId].controlKind !== controlKind
      ) {
        nextSeatState[currentPlayerId] = {
          ...nextSeatState[currentPlayerId],
          controlKind,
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
      controlKind,
      deviceLabel: inputDevice.deviceLabel,
      inputDeviceId: inputDevice.deviceId,
    }
    assignedDeviceIds.add(inputDevice.deviceId)
    changed = true
  }

  if (changed) {
    localSeatState.value = nextSeatState
  }

  return changed
}

function publishLocalPlayers(): void {
  client?.setLocalPlayers(activeLocalPlayers())
}

function activeLocalPlayers(): MultiplayerRoomLocalPlayer[] {
  return activeLocalPlayerIds().map((playerId) => {
    const seat = localSeatState.value[playerId]

    if (!seat.controlKind) {
      throw new Error('Active local players require a control kind.')
    }

    return {
      playerId,
      controlKind: seat.controlKind,
      deviceLabel: seat.deviceLabel,
    }
  })
}

function localControlKind(inputDevice: RuntimeInputDeviceState): MultiplayerRoomLocalControlKind {
  switch (inputDevice.deviceId) {
    case 'keyboard-left':
      return 'wasd'
    case 'keyboard-right':
      return 'arrows'
    case 'mouse':
      return 'mouse'
  }

  if (inputDevice.deviceKind === 'gamepad') {
    return 'joystick'
  }

  throw new Error('Unsupported local input device.')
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

function activeLocalPlayerIds(): LocalPlayerId[] {
  return localPlayerIds.filter(playerId => localSeatState.value[playerId].active)
}

function createInitialLocalSeatState(): Record<LocalPlayerId, LocalSeatState> {
  return Object.fromEntries(localPlayerIds.map(playerId => [playerId, createOpenLocalSeatState()])) as Record<LocalPlayerId, LocalSeatState>
}

function createOpenLocalSeatState(): LocalSeatState {
  return {
    active: false,
    controlKind: null,
    deviceLabel: 'Open',
    inputDeviceId: null,
  }
}

function asLocalPlayerId(playerId: string): LocalPlayerId | null {
  return localPlayerIds.includes(playerId as LocalPlayerId) ? playerId as LocalPlayerId : null
}
</script>

<template>
  <OnlineHostRuntimeShell
    v-if="room.status === 'started' && client"
    :client="client"
    :local-players="onlineLocalPlayers"
  />
  <LobbyShell
    v-else
    :room="room"
    @start="startMatch"
    @remove-local-player="removeLocalPlayer"
  />
</template>
