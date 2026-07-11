<script setup lang="ts">
import { Gamepad2, Home } from 'lucide-vue-next'

import RoomOutcomeView from '~/components/game/RoomOutcomeView.vue'
</script>

<template>
  <RoomOutcomeView
    eyebrow="Room ended"
    title="The room has closed"
    message="The host ended the room. Start a local fight here or return home when you are ready."
  >
    <NuxtLink to="/game" class="arena-action arena-action-primary"><Gamepad2 :size="18" /> Play Together Here</NuxtLink>
    <NuxtLink to="/" class="arena-action"><Home :size="18" /> Back Home</NuxtLink>
  </RoomOutcomeView>
</template>
