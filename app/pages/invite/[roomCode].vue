<script setup lang="ts">
import { onMounted, onUnmounted, shallowRef } from 'vue'
import { useRoute } from 'vue-router'

import OnlineGuestRuntimeShell from '~/components/game/runtime/OnlineGuestRuntimeShell.vue'
import LobbyShell from '~/components/lobby/LobbyShell.vue'
import {
  type GuestRoomClient,
  createBrowserRoomEnvironment,
  createGuestRoomClient,
  initialGuestRoomSnapshot,
  unavailableGuestRoomSnapshot,
} from '~/game/multiplayer/room'

const route = useRoute()
const roomCode = String(route.params.roomCode)
const room = shallowRef(initialGuestRoomSnapshot(roomCode))
let client: GuestRoomClient | null = null

onMounted(() => {
  try {
    client = createGuestRoomClient(roomCode, createBrowserRoomEnvironment(window, snapshot => {
      room.value = snapshot
    }))
    client.connect()
  } catch {
    room.value = unavailableGuestRoomSnapshot(roomCode)
  }
})

onUnmounted(() => {
  client?.leave('closed-page')
  client = null
})
</script>

<template>
  <OnlineGuestRuntimeShell
    v-if="room.status === 'started' && client"
    :client="client"
  />
  <LobbyShell
    v-else
    :room="room"
  />
</template>
