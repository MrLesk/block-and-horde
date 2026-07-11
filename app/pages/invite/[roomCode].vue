<script setup lang="ts">
import { onBeforeRouteLeave } from 'vue-router'

import RoomLobbyView from '~/components/game/RoomLobbyView.vue'
import { onlineRoom } from '~/game/online/browser-room'

const route = useRoute()
const roomCode = computed(() => String(route.params.roomCode ?? ''))
const hostReady = computed(() => onlineRoom.peers.value.some(peer => (
  peer.role === 'host' && onlineRoom.readyPeerIds.value.includes(peer.peerId)
)))

onMounted(() => {
  if (!/^[A-Za-z0-9_-]{22}$/.test(roomCode.value)) {
    void navigateTo('/')
    return
  }
  onlineRoom.connect('guest', roomCode.value)
})

watch(onlineRoom.roomPhase, (phase) => {
  if (phase === 'running') void navigateTo({ path: '/game', query: { online: '1' } })
  if (phase === 'ended') void navigateTo('/room-ended')
})

watch(onlineRoom.role, (role) => {
  if (role === 'host' && onlineRoom.roomPhase.value === 'lobby') void navigateTo('/lobby/host')
})

watch(onlineRoom.connectionOutcome, (outcome) => {
  if (outcome) void navigateTo({ path: '/network-not-supported', query: { room: roomCode.value } })
})

onBeforeRouteLeave((to) => {
  if (to.path !== '/game' && to.path !== '/lobby/host' && to.path !== '/network-not-supported') onlineRoom.leave()
})

function leave(): void {
  onlineRoom.leave()
  void navigateTo('/')
}
</script>

<template>
  <RoomLobbyView
    role="guest"
    :room-code="roomCode"
    :local-fighters="[]"
    :peers="onlineRoom.peers.value"
    :ready-peer-ids="onlineRoom.readyPeerIds.value"
    :connecting="onlineRoom.roomPhase.value === 'connecting' || !hostReady"
    :can-start="false"
    :error="onlineRoom.error.value"
    @leave="leave"
  />
</template>
