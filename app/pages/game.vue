<script setup lang="ts">
import LocalGameView from '~/components/game/LocalGameView.vue'
import OnlineGameView from '~/components/game/OnlineGameView.vue'

const route = useRoute()
const online = computed(() => route.query.online === '1')
</script>

<template>
  <OnlineGameView v-if="online" />
  <LocalGameView v-else />
</template>
