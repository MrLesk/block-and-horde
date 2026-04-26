<script setup lang="ts">
import { onMounted, onUnmounted, shallowRef } from 'vue'

import LobbyShell from '~/components/lobby/LobbyShell.vue'
import {
  type HostRoomClient,
  createBrowserRoomEnvironment,
  createHostRoomClient,
  initialHostRoomSnapshot,
} from '~/game/multiplayer/room'

const room = shallowRef(initialHostRoomSnapshot())
let client: HostRoomClient | null = null

onMounted(() => {
  client = createHostRoomClient(createBrowserRoomEnvironment(window, snapshot => {
    room.value = snapshot
  }))
  client.connect()
})

onUnmounted(() => {
  client?.leave('closed-page')
  client = null
})

function startMatch(): void {
  void client?.startMatch()
}
</script>

<template>
  <LobbyShell
    :room="room"
    @start="startMatch"
  />
</template>
