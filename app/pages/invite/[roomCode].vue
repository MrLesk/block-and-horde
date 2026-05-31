<script setup lang="ts">
import { onMounted, onUnmounted, shallowRef } from 'vue'
import { useRoute } from 'vue-router'

import OnlineGuestRuntimeShell from '~/components/game/runtime/OnlineGuestRuntimeShell.vue'
import LobbyShell from '~/components/lobby/LobbyShell.vue'
import { createDenseLobbySnapshot, isDenseLobbyFixtureQuery } from '~/components/lobby/lobby-fixtures'
import {
  type GuestRoomClient,
  type MultiplayerRoomLocalControlKind,
  createBrowserRoomEnvironment,
  createGuestRoomClient,
  initialGuestRoomSnapshot,
  unavailableGuestRoomSnapshot,
} from '~/game/multiplayer/room'
import {
  canInputDeviceJoinLocalSeat,
  createGameRuntime,
  type GameRuntimeController,
  type GameRuntimeSnapshot,
  type RuntimeInputDeviceState,
} from '~/game/runtime'

const route = useRoute()
const roomCode = String(route.params.roomCode)
const useDenseLobbyFixture = isDenseLobbyFixtureQuery(route.query)
const room = shallowRef(useDenseLobbyFixture ? createDenseLobbySnapshot('guest') : initialGuestRoomSnapshot(roomCode))
let client: GuestRoomClient | null = null
let runtime: GameRuntimeController | null = null
let inputPollId: number | null = null
let selectedInputDeviceId: string | null = null
let disposed = false
let leftRoom = false

onMounted(() => {
  if (useDenseLobbyFixture) {
    return
  }

  try {
    disposed = false
    runtime = createGameRuntime(window)
    runtime.start()
    client = createGuestRoomClient(roomCode, createBrowserRoomEnvironment(window, snapshot => {
      room.value = snapshot
      if (snapshot.actor === 'host') {
        leftRoom = true
        void navigateTo('/lobby/host')
      }
    }))
    client.connect()
    syncGuestLobbyInput()
    inputPollId = window.setInterval(syncGuestLobbyInput, 50)
  } catch {
    runtime?.cleanup()
    runtime = null
    disposed = true
    room.value = unavailableGuestRoomSnapshot(roomCode)
  }
})

onUnmounted(() => {
  if (useDenseLobbyFixture) {
    return
  }

  disposed = true
  if (inputPollId !== null) {
    window.clearInterval(inputPollId)
    inputPollId = null
  }
  runtime?.cleanup()
  runtime = null
  if (!leftRoom) {
    client?.leave('closed-page')
  }
  client = null
})

function leaveRoom(): void {
  leftRoom = true
  client?.leave('left')
  client = null
  void navigateTo('/')
}

function syncGuestLobbyInput(): void {
  if (disposed || !runtime) {
    return
  }

  if (room.value.status === 'started' || room.value.status === 'ended' || room.value.status === 'error') {
    runtime.stop()
    if (inputPollId !== null) {
      window.clearInterval(inputPollId)
      inputPollId = null
    }
    return
  }

  if (!selectedInputDeviceId) {
    selectGuestLobbyInput(runtime.snapshot())
  }
}

function selectGuestLobbyInput(runtimeState: GameRuntimeSnapshot): void {
  for (const inputDevice of runtimeState.input.devices) {
    if (!canInputDeviceJoinLocalSeat(inputDevice)) {
      continue
    }

    const controlKind = localControlKind(inputDevice)

    if (!controlKind) {
      continue
    }

    selectedInputDeviceId = inputDevice.deviceId
    client?.setLobbyControl(controlKind, inputDevice.deviceLabel)
    return
  }
}

function localControlKind(inputDevice: RuntimeInputDeviceState): MultiplayerRoomLocalControlKind | null {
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

  return null
}
</script>

<template>
  <OnlineGuestRuntimeShell
    v-if="room.status === 'started' && client && selectedInputDeviceId"
    :client="client"
    :input-device-id="selectedInputDeviceId"
  />
  <LobbyShell
    v-else
    :room="room"
    @leave="leaveRoom"
  />
</template>
