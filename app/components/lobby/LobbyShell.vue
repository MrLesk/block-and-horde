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
const showLocalPlayers = computed(() => isHost.value || props.room.localPlayers.length > 0)
const showLocalPlaceholder = computed(() => isHost.value && props.room.localPlayers.length < 16 && props.room.status !== 'started')
const visiblePlayers = computed(() => props.room.players.slice(0, 16))
const overflowCount = computed(() => Math.max(0, props.room.players.length - 16))
const showPlaceholder = computed(() => props.room.players.length < 16)
const localCountLabel = computed(() => {
  const count = props.room.localPlayers.length

  return `${count} local ${count === 1 ? 'player' : 'players'}`
})
const playerCountLabel = computed(() => {
  const count = props.room.players.length

  return `${count} online ${count === 1 ? 'player' : 'players'}`
})
const primaryDisabled = computed(() => !isHost.value || !props.room.canStart)
const primaryLabel = computed(() => props.room.status === 'started' ? 'Game Started' : 'Start Game')
</script>

<template>
  <main class="min-h-screen overflow-hidden px-5 py-5 text-[#f4f0df] sm:px-8 lg:px-12">
    <section class="mx-auto flex min-h-[calc(100vh-2.5rem)] w-full max-w-7xl flex-col gap-8">
      <nav class="flex flex-wrap items-center justify-between gap-4 text-sm font-semibold uppercase tracking-[0.18em] text-[#b9c7a7]">
        <NuxtLink to="/" class="transition hover:text-[#f65b4a]">
          Block & Horde
        </NuxtLink>
        <span class="border border-[#f4f0df]/20 px-3 py-2 text-[#f4f0df]">
          Room {{ room.roomCode }}
        </span>
      </nav>

      <div class="grid flex-1 items-stretch gap-6 lg:grid-cols-[minmax(0,1fr)_36rem]">
        <section class="flex flex-col justify-between border border-[#f4f0df]/20 bg-[#10130f]/90 p-5 shadow-2xl shadow-black/30 sm:p-7 lg:p-8">
          <div class="space-y-6">
            <p class="text-sm font-black uppercase tracking-[0.22em] text-[#f65b4a]">
              {{ isHost ? 'Host lobby' : 'Invite lobby' }}
            </p>
            <div class="space-y-4">
              <h1 class="max-w-3xl text-4xl font-black leading-[0.95] sm:text-6xl">
                {{ isHost ? 'Open the room and let it get weird.' : 'You are in the room.' }}
              </h1>
              <p class="max-w-2xl text-lg leading-8 text-[#d9d0b8]">
                <template v-if="isHost">
                  Share the invite. Start whenever the room feels dangerous enough.
                </template>
                <template v-else>
                  Keep this tab open. The fight starts when the host hits Start Game.
                </template>
              </p>
            </div>
            <p class="border-l-4 border-[#b9c7a7] bg-[#151914] px-4 py-3 text-base font-semibold leading-7 text-[#f4f0df]">
              {{ room.message }}
            </p>
          </div>

          <div class="mt-10 grid gap-3 sm:grid-cols-2">
            <button
              v-if="isHost"
              type="button"
              :disabled="primaryDisabled"
              class="border border-[#f65b4a] bg-[#f65b4a] px-5 py-4 text-center text-sm font-black uppercase tracking-[0.16em] text-[#10130f] transition hover:bg-[#ff725f] disabled:cursor-not-allowed disabled:border-[#f4f0df]/20 disabled:bg-[#2a2d25] disabled:text-[#f4f0df]/45"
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
        </section>

        <aside class="grid gap-6">
          <section
            v-if="showLocalPlayers"
            class="border border-[#f4f0df]/20 bg-[#151914]/95 p-5"
          >
            <div class="flex flex-wrap items-center justify-between gap-3">
              <p class="text-sm font-black uppercase tracking-[0.2em] text-[#67d8ff]">
                Host Computer
              </p>
              <span class="text-sm font-semibold text-[#d9d0b8]">
                {{ localCountLabel }}
              </span>
            </div>

            <div class="mt-5 grid grid-cols-4 gap-3 lg:grid-cols-8">
              <div
                v-for="player in room.localPlayers"
                :key="`local-${player.playerId}`"
                class="aspect-square border border-[#67d8ff]/40 bg-[#10202a] p-2.5"
              >
                <div class="flex h-full flex-col justify-between gap-2">
                  <div>
                    <p class="truncate text-[0.65rem] font-black uppercase tracking-[0.1em] text-[#67d8ff]">
                      {{ player.title }}
                    </p>
                    <p class="mt-1 truncate text-[0.58rem] font-black uppercase tracking-[0.08em] text-[#f4f0df]">
                      {{ player.badge }}
                    </p>
                  </div>
                  <p class="line-clamp-2 text-[0.65rem] font-semibold leading-4 text-[#d9d0b8]">
                    {{ player.detail }}
                  </p>
                </div>
              </div>

              <div
                v-if="showLocalPlaceholder"
                class="aspect-square border border-dashed border-[#67d8ff]/28 bg-[#10130f]/70 p-2.5"
              >
                <div class="flex h-full flex-col justify-between gap-2">
                  <p class="text-[0.65rem] font-black uppercase tracking-[0.1em] text-[#67d8ff]/70">
                    Open
                  </p>
                  <p class="text-[0.65rem] font-semibold leading-4 text-[#d9d0b8]">
                    Press any control
                  </p>
                </div>
              </div>
            </div>
          </section>

          <section class="border border-[#f4f0df]/20 bg-[#151914]/95 p-5">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <p class="text-sm font-black uppercase tracking-[0.2em] text-[#b9c7a7]">
                Online Players
              </p>
              <span class="text-sm font-semibold text-[#d9d0b8]">
                {{ playerCountLabel }}
              </span>
            </div>

            <div class="mt-5 grid grid-cols-4 gap-3 lg:grid-cols-8">
              <div
                v-for="player in visiblePlayers"
                :key="player.playerId"
                class="aspect-square border border-[#b9c7a7]/40 bg-[#172015] p-2.5"
              >
                <div class="flex h-full flex-col justify-between gap-2">
                  <div>
                    <p class="truncate text-[0.65rem] font-black uppercase tracking-[0.1em] text-[#b9c7a7]">
                      {{ player.title }}
                    </p>
                    <p class="mt-1 truncate text-[0.58rem] font-black uppercase tracking-[0.08em] text-[#f4f0df]">
                      {{ player.badge }}
                    </p>
                  </div>
                  <p class="line-clamp-2 text-[0.65rem] font-semibold leading-4 text-[#d9d0b8]">
                    {{ player.detail }}
                  </p>
                </div>
              </div>

              <div
                v-if="showPlaceholder"
                class="aspect-square border border-dashed border-[#f4f0df]/25 bg-[#10130f]/70 p-2.5"
              >
                <div class="flex h-full flex-col justify-between gap-2">
                  <p class="text-[0.65rem] font-black uppercase tracking-[0.1em] text-[#f4f0df]/45">
                    Open
                  </p>
                  <p class="text-[0.65rem] font-semibold leading-4 text-[#d9d0b8]">
                    Invite open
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
              +{{ overflowCount }} Online Players
            </button>
          </section>

          <section
            v-if="showFullList"
            class="max-h-[22rem] overflow-auto border border-[#f4f0df]/20 bg-[#151914]/95 p-5"
          >
            <p class="text-sm font-black uppercase tracking-[0.2em] text-[#b9c7a7]">
              Full List
            </p>
            <div class="mt-4 grid gap-2">
              <div
                v-for="player in room.players"
                :key="`full-${player.playerId}`"
                class="flex items-center justify-between gap-3 border border-[#f4f0df]/12 bg-[#10130f]/70 px-3 py-2"
              >
                <span class="text-sm font-black text-[#f4f0df]">{{ player.title }}</span>
                <span class="text-xs font-bold uppercase tracking-[0.12em] text-[#b9c7a7]">{{ player.badge }}</span>
              </div>
            </div>
          </section>
        </aside>
      </div>
    </section>
  </main>
</template>
