<script setup lang="ts">
import { computed } from 'vue'

import type { MultiplayerRoomSnapshot } from '~/game/multiplayer/room'

const props = defineProps<{
  room: MultiplayerRoomSnapshot
}>()

const emit = defineEmits<{
  start: []
  ready: []
}>()

const isHost = computed(() => props.room.actor === 'host')
const primaryDisabled = computed(() => {
  if (isHost.value) {
    return !props.room.canStart
  }

  return !props.room.canSetReady
})
const primaryLabel = computed(() => {
  if (isHost.value) {
    return props.room.status === 'started' ? 'Match started' : 'Start match'
  }

  if (props.room.status === 'started') {
    return 'Ready'
  }

  return props.room.ready ? 'Ready' : 'Ready up'
})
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

      <div class="grid flex-1 items-stretch gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <section class="flex flex-col justify-between border border-[#f4f0df]/20 bg-[#10130f]/90 p-5 shadow-2xl shadow-black/30 sm:p-7 lg:p-8">
          <div class="space-y-6">
            <p class="text-sm font-black uppercase tracking-[0.22em] text-[#f65b4a]">
              {{ isHost ? 'Host lobby' : 'Invite lobby' }}
            </p>
            <div class="space-y-4">
              <h1 class="max-w-3xl text-4xl font-black leading-[0.95] sm:text-6xl">
                {{ isHost ? 'Set the room, then start the fight.' : 'Join the room and get ready.' }}
              </h1>
              <p class="max-w-2xl text-lg leading-8 text-[#d9d0b8]">
                <template v-if="isHost">
                  Share the invite with one teammate, add a same-keyboard partner, or enter the arena solo.
                </template>
                <template v-else>
                  You are taking player 2. Get ready here, then follow the host into the arena.
                </template>
              </p>
            </div>
            <p class="border-l-4 border-[#b9c7a7] bg-[#151914] px-4 py-3 text-base font-semibold leading-7 text-[#f4f0df]">
              {{ room.message }}
            </p>
          </div>

          <div class="mt-10 grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              :disabled="primaryDisabled"
              class="border border-[#f65b4a] bg-[#f65b4a] px-5 py-4 text-center text-sm font-black uppercase tracking-[0.16em] text-[#10130f] transition hover:bg-[#ff725f] disabled:cursor-not-allowed disabled:border-[#f4f0df]/20 disabled:bg-[#2a2d25] disabled:text-[#f4f0df]/45"
              @click="isHost ? emit('start') : emit('ready')"
            >
              {{ primaryLabel }}
            </button>
            <a
              v-if="isHost && room.inviteUrl"
              :href="room.inviteUrl"
              class="border border-[#f4f0df]/25 bg-[#151914] px-5 py-4 text-center text-sm font-black uppercase tracking-[0.16em] text-[#f4f0df] transition hover:border-[#b9c7a7] hover:text-[#b9c7a7]"
            >
              Open invite
            </a>
            <NuxtLink
              v-else-if="!isHost"
              to="/lobby/host"
              class="border border-[#f4f0df]/25 bg-[#151914] px-5 py-4 text-center text-sm font-black uppercase tracking-[0.16em] text-[#f4f0df] transition hover:border-[#b9c7a7] hover:text-[#b9c7a7]"
            >
              Host instead
            </NuxtLink>
            <span
              v-else
              class="border border-[#f4f0df]/15 bg-[#151914] px-5 py-4 text-center text-sm font-black uppercase tracking-[0.16em] text-[#f4f0df]/45"
            >
              Creating invite
            </span>
            <NuxtLink
              v-if="room.status === 'started'"
              to="/game"
              class="border border-[#b9c7a7] bg-[#1d2819] px-5 py-4 text-center text-sm font-black uppercase tracking-[0.16em] text-[#f4f0df] transition hover:bg-[#263722] sm:col-span-2"
            >
              Enter arena
            </NuxtLink>
          </div>
        </section>

        <aside class="grid gap-6">
          <section class="border border-[#f4f0df]/20 bg-[#151914]/95 p-5">
            <p class="text-sm font-black uppercase tracking-[0.2em] text-[#b9c7a7]">
              Player slots
            </p>
            <div class="mt-5 grid gap-3">
              <div
                v-for="seat in room.seats"
                :key="seat.seat"
                class="border p-4"
                :class="seat.seat === 'player1' ? 'border-[#f65b4a]/45 bg-[#211c16]' : 'border-[#b9c7a7]/35 bg-[#172015]'"
              >
                <div class="flex flex-wrap items-center justify-between gap-3">
                  <p
                    class="text-sm font-black uppercase tracking-[0.18em]"
                    :class="seat.seat === 'player1' ? 'text-[#f65b4a]' : 'text-[#b9c7a7]'"
                  >
                    {{ seat.title }}
                  </p>
                  <span
                    class="border px-2 py-1 text-xs font-black uppercase tracking-[0.14em]"
                    :class="seat.seat === 'player1' ? 'border-[#f65b4a]/45 text-[#f65b4a]' : 'border-[#b9c7a7]/35 text-[#b9c7a7]'"
                  >
                    {{ seat.badge }}
                  </span>
                </div>
                <p class="mt-3 text-base font-semibold text-[#f4f0df]">
                  {{ seat.detail }}
                </p>
              </div>
            </div>
          </section>

          <section class="border border-[#f4f0df]/20 bg-[#151914]/95 p-5">
            <p class="text-sm font-black uppercase tracking-[0.2em] text-[#b9c7a7]">
              Before the wave
            </p>
            <ul class="mt-5 space-y-3 text-sm leading-6 text-[#d9d0b8]">
              <li class="border-t border-[#f4f0df]/15 pt-3">
                {{ isHost ? 'Start solo whenever you want.' : 'Keep this tab open while the host starts.' }}
              </li>
              <li class="border-t border-[#f4f0df]/15 pt-3">
                {{ isHost ? 'Player 2 can join from the invite before the match begins.' : 'The room closes if the host leaves.' }}
              </li>
              <li class="border-t border-[#f4f0df]/15 pt-3">
                {{ isHost ? 'Both players fight in the same shared arena.' : 'You join as the second active player, not a spectator.' }}
              </li>
            </ul>
          </section>
        </aside>
      </div>
    </section>
  </main>
</template>
