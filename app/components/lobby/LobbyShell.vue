<script setup lang="ts">
import { computed, ref } from 'vue'

import type { MultiplayerRoomSnapshot } from '~/game/multiplayer/room'

const props = defineProps<{
  room: MultiplayerRoomSnapshot
}>()

const emit = defineEmits<{
  start: []
}>()

const showFullList = ref(false)
const isHost = computed(() => props.room.actor === 'host')
const visiblePlayers = computed(() => props.room.players.slice(0, 16))
const overflowCount = computed(() => Math.max(0, props.room.players.length - 16))
const showPlaceholder = computed(() => props.room.status !== 'started' && visiblePlayers.value.length < 16)
const playerCountLabel = computed(() => {
  const count = props.room.players.length

  return `${count} ${count === 1 ? 'player' : 'players'}`
})
const primaryDisabled = computed(() => !isHost.value || !props.room.canStart)
const primaryLabel = computed(() => props.room.status === 'started' ? 'Game Started' : 'Start Game')
</script>

<template>
  <main class="min-h-screen px-5 py-5 text-[#f4f0df] sm:px-8 lg:px-12">
    <section class="mx-auto flex min-h-[calc(100vh-2.5rem)] w-full max-w-7xl flex-col gap-5">
      <nav class="flex flex-wrap items-center justify-between gap-4 text-sm font-semibold uppercase tracking-[0.18em] text-[#b9c7a7]">
        <NuxtLink to="/" class="transition hover:text-[#f65b4a]">
          Block & Horde
        </NuxtLink>
        <span class="border border-[#f4f0df]/20 px-3 py-2 text-[#f4f0df]">
          Room {{ room.roomCode }}
        </span>
      </nav>

      <section class="border border-[#f4f0df]/20 bg-[#10130f]/90 p-5 shadow-2xl shadow-black/30 sm:p-6">
        <div class="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(24rem,32rem)] lg:items-end">
          <div class="space-y-4">
            <div class="flex flex-wrap items-center gap-3">
              <p class="text-sm font-black uppercase tracking-[0.22em] text-[#f65b4a]">
                {{ isHost ? 'Host lobby' : 'Invite lobby' }}
              </p>
              <span class="border border-[#f4f0df]/15 px-3 py-1 text-xs font-black uppercase tracking-[0.14em] text-[#b9c7a7]">
                {{ playerCountLabel }}
              </span>
            </div>
            <h1 class="max-w-4xl text-3xl font-black leading-none sm:text-5xl">
              {{ isHost ? 'Open the room and let it get weird.' : 'You are in the room.' }}
            </h1>
            <p class="max-w-4xl text-base font-semibold leading-7 text-[#d9d0b8] sm:text-lg">
              <template v-if="isHost">
                Add a local player or share the invite. Start when someone is in.
              </template>
              <template v-else>
                Keep this tab open. The fight starts when the host hits Start Game.
              </template>
            </p>
            <p class="border-l-4 border-[#b9c7a7] bg-[#151914] px-4 py-3 text-base font-semibold leading-7 text-[#f4f0df]">
              {{ room.message }}
            </p>
          </div>

          <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
            <button
              v-if="isHost"
              type="button"
              :disabled="primaryDisabled"
              class="cursor-pointer border border-[#f65b4a] bg-[#f65b4a] px-5 py-4 text-center text-sm font-black uppercase tracking-[0.16em] text-[#10130f] transition hover:bg-[#ff725f] disabled:cursor-not-allowed disabled:border-[#f4f0df]/20 disabled:bg-[#2a2d25] disabled:text-[#f4f0df]/45"
              @click="emit('start')"
            >
              {{ primaryLabel }}
            </button>
            <a
              v-if="isHost && room.inviteUrl"
              :href="room.inviteUrl"
              class="border border-[#f4f0df]/25 bg-[#151914] px-5 py-4 text-center text-sm font-black uppercase tracking-[0.16em] text-[#f4f0df] transition hover:border-[#b9c7a7] hover:text-[#b9c7a7]"
            >
              Open Invite
            </a>
            <NuxtLink
              v-else-if="!isHost"
              to="/lobby/host"
              class="border border-[#f4f0df]/25 bg-[#151914] px-5 py-4 text-center text-sm font-black uppercase tracking-[0.16em] text-[#f4f0df] transition hover:border-[#b9c7a7] hover:text-[#b9c7a7]"
            >
              Host Instead
            </NuxtLink>
            <span
              v-else
              class="border border-[#f4f0df]/15 bg-[#151914] px-5 py-4 text-center text-sm font-black uppercase tracking-[0.16em] text-[#f4f0df]/45"
            >
              Creating Invite
            </span>
          </div>
        </div>
      </section>

      <section class="flex flex-1 flex-col border border-[#f4f0df]/20 bg-[#151914]/95 p-5 sm:p-6">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <p class="text-sm font-black uppercase tracking-[0.2em] text-[#b9c7a7]">
            Players
          </p>
          <span class="text-sm font-semibold text-[#d9d0b8]">
            {{ playerCountLabel }}
          </span>
        </div>

        <div class="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
          <div
            v-for="player in visiblePlayers"
            :key="player.playerId"
            class="aspect-square min-h-[7.5rem] overflow-hidden border border-[#b9c7a7]/40 bg-[#172015] p-4"
          >
            <div class="flex h-full min-h-0 flex-col justify-between gap-3">
              <div class="min-w-0">
                <p class="truncate text-sm font-black uppercase tracking-[0.1em] text-[#b9c7a7]">
                  {{ player.title }}
                </p>
                <p class="mt-1 truncate text-xs font-black uppercase tracking-[0.08em] text-[#f4f0df]">
                  {{ player.badge }}
                </p>
              </div>
              <p class="line-clamp-3 text-xs font-semibold leading-5 text-[#d9d0b8]">
                {{ player.detail }}
              </p>
            </div>
          </div>

          <div
            v-if="showPlaceholder"
            class="aspect-square min-h-[7.5rem] overflow-hidden border border-dashed border-[#f4f0df]/25 bg-[#10130f]/70 p-4"
          >
            <div class="flex h-full min-h-0 flex-col justify-between gap-2">
              <p class="text-sm font-black uppercase tracking-[0.1em] text-[#f4f0df]/45">
                Open
              </p>
              <p class="line-clamp-2 text-[0.68rem] font-semibold leading-4 text-[#d9d0b8]">
                Key, right mouse, or join
              </p>
            </div>
          </div>
        </div>

        <button
          v-if="overflowCount > 0"
          type="button"
          :title="`+${overflowCount} players from online`"
          class="mt-4 w-full border border-[#f65b4a]/45 bg-[#211c16] px-4 py-3 text-sm font-black uppercase tracking-[0.14em] text-[#f65b4a] transition hover:border-[#f65b4a] hover:bg-[#2c2118]"
          @click="showFullList = !showFullList"
        >
          +{{ overflowCount }} players from online
        </button>

        <section
          v-if="showFullList"
          class="mt-4 max-h-[22rem] overflow-auto border border-[#f4f0df]/20 bg-[#10130f]/70 p-4"
        >
          <p class="text-sm font-black uppercase tracking-[0.2em] text-[#b9c7a7]">
            All Players
          </p>
          <div class="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <div
              v-for="player in room.players"
              :key="`full-${player.playerId}`"
              class="flex items-center justify-between gap-3 border border-[#f4f0df]/12 bg-[#151914]/80 px-3 py-2"
            >
              <span class="text-sm font-black text-[#f4f0df]">{{ player.title }}</span>
              <span class="text-xs font-bold uppercase tracking-[0.12em] text-[#b9c7a7]">{{ player.badge }}</span>
            </div>
          </div>
        </section>
      </section>
    </section>
  </main>
</template>
