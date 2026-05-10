<script setup lang="ts">
import { computed, ref } from 'vue'

import type { MultiplayerRoomLocalControlKind, MultiplayerRoomSnapshot } from '~/game/multiplayer/room'
import { colorToCssHex, playerPresentationColors } from '~/game/rendering/player-colors'
import { simulationPlayerIds } from '~/game/simulation'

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
const playerCountLabel = computed(() => {
  const count = props.room.players.length

  return `${count} ${count === 1 ? 'player' : 'players'}`
})
const primaryDisabled = computed(() => !isHost.value || !props.room.canStart)
const primaryLabel = computed(() => props.room.status === 'started' ? 'Game Started' : 'Start Game')

type LobbyControlCardKind = 'wasd' | 'arrows' | 'mouse' | 'joystick' | 'invite'

interface LobbyControlCard {
  id: string
  title: string
  badge: string
  detail: string
  kind: LobbyControlCardKind
  controlKind?: MultiplayerRoomLocalControlKind
}

const localControlCards: readonly LobbyControlCard[] = [
  {
    id: 'wasd',
    title: 'WASD',
    badge: 'Local',
    detail: 'Move with WASD. Fire: left Shift.',
    kind: 'wasd',
    controlKind: 'wasd',
  },
  {
    id: 'arrows',
    title: 'Arrows',
    badge: 'Local',
    detail: 'Move with arrows. Fire: right Shift.',
    kind: 'arrows',
    controlKind: 'arrows',
  },
  {
    id: 'mouse',
    title: 'Mouse',
    badge: 'Local',
    detail: 'Move with left click. Fire with right click or Space.',
    kind: 'mouse',
    controlKind: 'mouse',
  },
  {
    id: 'joystick',
    title: 'Joystick',
    badge: 'Local',
    detail: 'Move with a stick. Press a button to join.',
    kind: 'joystick',
    controlKind: 'joystick',
  },
] as const

const inviteControlCard = {
  id: 'invite',
  title: 'Invite',
  badge: 'Friends',
  detail: 'Share the room.',
  kind: 'invite',
} as const satisfies LobbyControlCard

const activeLocalControlKinds = computed(() =>
  new Set(props.room.players
    .map(player => player.controlKind)
    .filter((controlKind): controlKind is MultiplayerRoomLocalControlKind => controlKind !== null)),
)
const activeLocalPlayerCount = computed(() =>
  props.room.players.filter(player => player.controlKind !== null).length,
)
const hasOpenLocalSlot = computed(() => activeLocalPlayerCount.value < simulationPlayerIds.length)
const controlCards = computed(() => {
  if (!isHost.value || props.room.status === 'started' || props.room.players.length >= 16) {
    return []
  }

  const cards = localControlCards.filter(card =>
    hasOpenLocalSlot.value
    && (card.controlKind === 'joystick' || !card.controlKind || !activeLocalControlKinds.value.has(card.controlKind)),
  )

  return [...cards, inviteControlCard]
})
const showControlCards = computed(() => controlCards.value.length > 0)

function playerCardStyle(playerIndex: number): Record<string, string> {
  const colors = playerPresentationColors(playerIndex)
  const accent = colorToCssHex(colors.accent)

  return {
    '--player-accent': accent,
    backgroundColor: colorToCssHex(colors.body),
    borderColor: accent,
  }
}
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
            v-for="(player, playerIndex) in visiblePlayers"
            :key="player.playerId"
            class="aspect-square min-h-[7.5rem] overflow-hidden border p-4"
            :style="playerCardStyle(playerIndex)"
          >
            <div class="flex h-full min-h-0 flex-col justify-between gap-3">
              <div class="min-w-0">
                <div class="flex items-center gap-2">
                  <span class="h-2.5 w-2.5 shrink-0 border border-[#f4f0df]/25 bg-[var(--player-accent)]" />
                  <p class="truncate text-sm font-black uppercase tracking-[0.1em] text-[#b9c7a7]">
                    {{ player.title }}
                  </p>
                </div>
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
            v-for="card in controlCards"
            :key="card.id"
            class="aspect-square min-h-[7.5rem] overflow-hidden border border-dashed p-3"
            :class="card.kind === 'invite' ? 'border-[#f65b4a]/45 bg-[#211c16]/70' : 'border-[#f4f0df]/25 bg-[#10130f]/70'"
          >
            <a
              v-if="card.kind === 'invite' && room.inviteUrl"
              :href="room.inviteUrl"
              class="flex h-full min-h-0 flex-col justify-between gap-2"
            >
              <span class="flex items-start justify-between gap-2">
                <span>
                  <span class="block truncate text-sm font-black uppercase tracking-[0.1em] text-[#f65b4a]">
                    {{ card.title }}
                  </span>
                  <span class="mt-1 block truncate text-xs font-black uppercase tracking-[0.08em] text-[#f4f0df]">
                    {{ card.badge }}
                  </span>
                </span>
                <svg class="h-7 w-7 shrink-0 text-[#f65b4a]" aria-hidden="true" viewBox="0 0 24 24" fill="none">
                  <circle cx="12" cy="12" r="8" stroke="currentColor" stroke-width="2" />
                  <path d="M4 12h16M12 4c2 2.2 3 4.9 3 8s-1 5.8-3 8M12 4c-2 2.2-3 4.9-3 8s1 5.8 3 8" stroke="currentColor" stroke-width="2" stroke-linecap="square" />
                </svg>
              </span>
              <span class="line-clamp-2 text-[0.68rem] font-semibold leading-4 text-[#d9d0b8]">
                {{ card.detail }}
              </span>
            </a>

            <div
              v-else
              class="flex h-full min-h-0 flex-col justify-between gap-2"
            >
              <div class="min-w-0">
                <p
                  class="truncate text-sm font-black uppercase tracking-[0.1em]"
                  :class="card.kind === 'invite' ? 'text-[#f65b4a]' : 'text-[#f4f0df]/55'"
                >
                  {{ card.title }}
                </p>
                <p class="mt-1 truncate text-xs font-black uppercase tracking-[0.08em] text-[#b9c7a7]">
                  {{ card.badge }}
                </p>
              </div>

              <div
                v-if="card.kind === 'wasd'"
                class="flex max-w-28 flex-wrap gap-1 text-center text-[0.58rem] font-black text-[#f4f0df]"
                aria-hidden="true"
              >
                <span class="grid h-6 w-6 place-items-center border border-[#f4f0df]/25 bg-[#151914]">W</span>
                <span class="grid h-6 w-6 place-items-center border border-[#f4f0df]/25 bg-[#151914]">A</span>
                <span class="grid h-6 w-6 place-items-center border border-[#f4f0df]/25 bg-[#151914]">S</span>
                <span class="grid h-6 w-6 place-items-center border border-[#f4f0df]/25 bg-[#151914]">D</span>
                <span class="grid h-6 min-w-16 place-items-center border border-[#f4f0df]/25 bg-[#151914] px-1 text-[0.52rem]">L SHIFT</span>
              </div>

              <div
                v-else-if="card.kind === 'arrows'"
                class="flex max-w-28 flex-wrap gap-1 text-center text-[0.58rem] font-black text-[#f4f0df]"
                aria-hidden="true"
              >
                <span class="grid h-6 w-6 place-items-center border border-[#f4f0df]/25 bg-[#151914]">
                  <svg class="mx-auto h-3 w-3" viewBox="0 0 12 12" fill="none">
                    <path d="M6 2 2 7h8L6 2Z" fill="currentColor" />
                  </svg>
                </span>
                <span class="grid h-6 w-6 place-items-center border border-[#f4f0df]/25 bg-[#151914]">
                  <svg class="mx-auto h-3 w-3" viewBox="0 0 12 12" fill="none">
                    <path d="M2 6 7 2v8L2 6Z" fill="currentColor" />
                  </svg>
                </span>
                <span class="grid h-6 w-6 place-items-center border border-[#f4f0df]/25 bg-[#151914]">
                  <svg class="mx-auto h-3 w-3" viewBox="0 0 12 12" fill="none">
                    <path d="M6 10 2 5h8l-4 5Z" fill="currentColor" />
                  </svg>
                </span>
                <span class="grid h-6 w-6 place-items-center border border-[#f4f0df]/25 bg-[#151914]">
                  <svg class="mx-auto h-3 w-3" viewBox="0 0 12 12" fill="none">
                    <path d="M10 6 5 2v8l5-4Z" fill="currentColor" />
                  </svg>
                </span>
                <span class="grid h-6 min-w-16 place-items-center border border-[#f4f0df]/25 bg-[#151914] px-1 text-[0.52rem]">R SHIFT</span>
              </div>

              <div
                v-else-if="card.kind === 'mouse'"
                class="flex items-end gap-2 text-[#f4f0df]"
                aria-hidden="true"
              >
                <svg class="h-12 w-8 shrink-0" viewBox="0 0 32 48" fill="none">
                  <rect x="6" y="3" width="20" height="42" rx="10" stroke="currentColor" stroke-width="3" />
                  <path d="M16 3v13" stroke="currentColor" stroke-width="3" />
                  <path d="M16 22v8" stroke="currentColor" stroke-width="3" stroke-linecap="square" />
                </svg>
                <span class="min-w-14 border border-[#f4f0df]/25 bg-[#151914] px-2 py-1 text-center text-[0.56rem] font-black">
                  SPACE
                </span>
              </div>

              <div
                v-else-if="card.kind === 'joystick'"
                class="text-[#f4f0df]"
                aria-hidden="true"
              >
                <svg class="h-12 w-20" viewBox="0 0 80 48" fill="none">
                  <path d="M18 16h44l11 16-5 8H12l-5-8 11-16Z" stroke="currentColor" stroke-width="3" stroke-linejoin="round" />
                  <path d="M24 28h14M31 21v14" stroke="currentColor" stroke-width="3" stroke-linecap="square" />
                  <circle cx="53" cy="27" r="3" fill="currentColor" />
                  <circle cx="62" cy="32" r="3" fill="currentColor" />
                </svg>
              </div>

              <div
                v-else-if="card.kind === 'invite'"
                class="text-[#f65b4a]"
                aria-hidden="true"
              >
                <svg class="h-8 w-8" viewBox="0 0 24 24" fill="none">
                  <circle cx="12" cy="12" r="8" stroke="currentColor" stroke-width="2" />
                  <path d="M4 12h16M12 4c2 2.2 3 4.9 3 8s-1 5.8-3 8M12 4c-2 2.2-3 4.9-3 8s1 5.8 3 8" stroke="currentColor" stroke-width="2" stroke-linecap="square" />
                </svg>
              </div>

              <p class="line-clamp-2 text-[0.68rem] font-semibold leading-4 text-[#d9d0b8]">
                {{ card.detail }}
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

        <p
          v-if="showControlCards"
          class="mt-4 text-xs font-semibold leading-5 text-[#d9d0b8]/80"
        >
          Press a listed control to add a local player, or share the room.
        </p>

        <section
          v-if="showFullList"
          class="mt-4 max-h-[22rem] overflow-auto border border-[#f4f0df]/20 bg-[#10130f]/70 p-4"
        >
          <p class="text-sm font-black uppercase tracking-[0.2em] text-[#b9c7a7]">
            All Players
          </p>
          <div class="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <div
              v-for="(player, playerIndex) in room.players"
              :key="`full-${player.playerId}`"
              class="flex items-center justify-between gap-3 border bg-[#151914]/80 px-3 py-2"
              :style="playerCardStyle(playerIndex)"
            >
              <span class="flex min-w-0 items-center gap-2">
                <span class="h-2.5 w-2.5 shrink-0 border border-[#f4f0df]/25 bg-[var(--player-accent)]" />
                <span class="truncate text-sm font-black text-[#f4f0df]">{{ player.title }}</span>
              </span>
              <span class="text-xs font-bold uppercase tracking-[0.12em] text-[#b9c7a7]">{{ player.badge }}</span>
            </div>
          </div>
        </section>
      </section>
    </section>
  </main>
</template>
