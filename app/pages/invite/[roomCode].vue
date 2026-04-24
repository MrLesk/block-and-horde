<script setup lang="ts">
import LobbyShell from '~/components/lobby/LobbyShell.vue'

const route = useRoute()
const roomCode = String(route.params.roomCode).toUpperCase()
</script>

<template>
  <LobbyShell actor="guest" :room-code="roomCode" />
</template>
