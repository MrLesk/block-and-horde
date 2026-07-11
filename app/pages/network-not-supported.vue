<script setup lang="ts">
import { Home, RotateCcw } from 'lucide-vue-next'

import RoomOutcomeView from '~/components/game/RoomOutcomeView.vue'

const route = useRoute()
const roomCode = computed(() => {
  const candidate = typeof route.query.room === 'string' ? route.query.room : ''
  return /^[a-zA-Z0-9_-]{6,64}$/.test(candidate) ? candidate : ''
})
const retryTarget = computed(() => roomCode.value
  ? { path: `/invite/${encodeURIComponent(roomCode.value)}`, query: { retry: '1' } }
  : { path: '/' })
</script>

<template>
  <RoomOutcomeView
    eyebrow="Connection problem"
    title="This network can't connect to the room"
    message="Try another network, turn off a VPN, or play together on the same Wi-Fi."
  >
    <NuxtLink :to="retryTarget" class="arena-action arena-action-primary"><RotateCcw :size="18" /> Try Again</NuxtLink>
    <NuxtLink to="/" class="arena-action"><Home :size="18" /> Back Home</NuxtLink>
  </RoomOutcomeView>
</template>
