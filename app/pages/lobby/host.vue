<script setup lang="ts">
import { onBeforeRouteLeave } from 'vue-router'

import RoomLobbyView from '~/components/game/RoomLobbyView.vue'
import { onlineRoom } from '~/game/online/browser-room'

const canStart = computed(() => Boolean(
  onlineRoom.identity.value
  && onlineRoom.roomPhase.value === 'lobby'
  && onlineRoom.allPeersReady.value
  && onlineRoom.allLocalFightersConnected.value
  && onlineRoom.localFighters.value.length + onlineRoom.readyPeerIds.value.length > 0,
))
let pollTimer: ReturnType<typeof setInterval> | null = null

onMounted(() => {
  onlineRoom.connect('host', null)
  onlineRoom.pollLocalControls()
  pollTimer = setInterval(() => onlineRoom.pollLocalControls(), 100)
})

onBeforeUnmount(() => {
  if (pollTimer) clearInterval(pollTimer)
})

watch(onlineRoom.roomPhase, (phase) => {
  if (phase === 'running') void navigateTo({ path: '/game', query: { online: '1' } })
  if (phase === 'ended') void navigateTo('/room-ended')
})

watch(onlineRoom.connectionOutcome, (outcome) => {
  if (outcome) void navigateTo({ path: '/network-not-supported', query: { room: onlineRoom.roomId.value } })
})

onBeforeRouteLeave((to) => {
  if (to.path !== '/game') onlineRoom.leave()
})

function leave(): void {
  onlineRoom.leave()
  void navigateTo('/')
}
</script>

<template>
  <RoomLobbyView
    role="host"
    :room-code="onlineRoom.roomId.value"
    :local-fighters="onlineRoom.localFighters.value"
    :peers="onlineRoom.peers.value"
    :ready-peer-ids="onlineRoom.readyPeerIds.value"
    :connecting="onlineRoom.roomPhase.value === 'connecting'"
    :can-start="canStart"
    :error="onlineRoom.error.value"
    @start="onlineRoom.start"
    @claim="onlineRoom.claimLocalControls"
    @remove="onlineRoom.removeLocalFighter"
    @leave="leave"
  />
</template>
