<script setup lang="ts">
import { onMounted, onUnmounted, shallowRef } from 'vue'
import { useRoute } from 'vue-router'

import OnlineGuestRuntimeShell from '~/components/game/runtime/OnlineGuestRuntimeShell.vue'
import LobbyShell from '~/components/lobby/LobbyShell.vue'
import { createDenseLobbySnapshot, isDenseLobbyFixtureQuery } from '~/components/lobby/lobby-fixtures'
import {
  type GuestRoomClient,
  createBrowserRoomEnvironment,
  createGuestRoomClient,
  initialGuestRoomSnapshot,
  unavailableGuestRoomSnapshot,
} from '~/game/multiplayer/room'

const route = useRoute()
const roomCode = String(route.params.roomCode)
const useDenseLobbyFixture = isDenseLobbyFixtureQuery(route.query)
const room = shallowRef(useDenseLobbyFixture ? createDenseLobbySnapshot('guest') : initialGuestRoomSnapshot(roomCode))
let client: GuestRoomClient | null = null

onMounted(() => {
  if (useDenseLobbyFixture) {
    return
  }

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
  if (useDenseLobbyFixture) {
    return
  }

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
