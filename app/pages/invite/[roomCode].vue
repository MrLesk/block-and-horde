<script setup lang="ts">
import RoomLobbyView from '~/components/game/RoomLobbyView.vue'

const route = useRoute()
const roomCode = computed(() => String(route.params.roomCode ?? '').slice(0, 64))
</script>

<template>
  <RoomLobbyView role="guest" :room-code="roomCode" />
</template>
