<script setup lang="ts">
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Copy,
  Gamepad2,
  Globe2,
  Keyboard,
  Link2,
  LogOut,
  Mouse,
  Search,
  SlidersHorizontal,
  Swords,
  Trash2,
  Users,
} from 'lucide-vue-next'
import { computed, ref } from 'vue'

import type {
  MultiplayerRoomLocalControlKind,
  MultiplayerRoomPlayerSnapshot,
  MultiplayerRoomSnapshot,
} from '~/game/multiplayer/room'
import { colorToCssHex, playerPresentationColors } from '~/game/rendering/player-colors'
import { simulationPlayerIds } from '~/game/simulation'

const props = defineProps<{
  room: MultiplayerRoomSnapshot
}>()

const emit = defineEmits<{
  removeLocalPlayer: [playerId: string]
  start: []
}>()

type RemoteRosterFilter = 'all' | 'in-room' | 'joining'

interface IndexedPlayer {
  player: MultiplayerRoomPlayerSnapshot
  playerIndex: number
}

interface LocalSeatView {
  id: string
  index: number
  label: string
  player: MultiplayerRoomPlayerSnapshot | null
  playerIndex: number
  controlKind: MultiplayerRoomLocalControlKind | null
  controlHint: string
  spritePath: string
}

interface RemoteRosterGroup {
  id: RemoteRosterFilter
  title: string
  players: IndexedPlayer[]
  visiblePlayers: IndexedPlayer[]
  overflowCount: number
}

const remoteRosterSearch = ref('')
const remoteRosterFilter = ref<RemoteRosterFilter>('all')
const remoteRosterFilters: readonly { id: RemoteRosterFilter, label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'in-room', label: 'In Room' },
  { id: 'joining', label: 'Joining' },
]
const copiedRoomCode = ref(false)
const copiedInvite = ref(false)
const isHost = computed(() => props.room.actor === 'host')
const localPlayers = computed(() =>
  props.room.players
    .map((player, playerIndex) => ({ player, playerIndex }))
    .filter(({ player }) => isLocalSeatPlayer(player)),
)
const remotePlayers = computed(() =>
  props.room.players
    .map((player, playerIndex) => ({ player, playerIndex }))
    .filter(({ player }) => !isLocalSeatPlayer(player)),
)
const occupiedLocalCount = computed(() => localPlayers.value.length)
const remoteCount = computed(() => remotePlayers.value.length)
const connectedRemoteCount = computed(() => remotePlayers.value.filter(({ player }) => player.connected).length)
const joiningRemoteCount = computed(() => remotePlayers.value.length - connectedRemoteCount.value)
const startDisabled = computed(() => !props.room.canStart)
const localSquadHelp = computed(() =>
  isHost.value
    ? 'These fighters use controls on this computer.'
    : 'These fighters use controls on the host computer.',
)
const inviteLabel = computed(() => props.room.inviteUrl ? 'Open Invite' : 'Invite opens soon')

const localSeats = computed<LocalSeatView[]>(() => {
  const playersBySeat = new Map<number, IndexedPlayer>()

  for (const indexedPlayer of localPlayers.value) {
    const seatIndex = localSeatIndex(indexedPlayer.player)

    if (seatIndex !== -1 && !playersBySeat.has(seatIndex)) {
      playersBySeat.set(seatIndex, indexedPlayer)
    }
  }

  return simulationPlayerIds.map((playerId, index) => {
    const indexedPlayer = playersBySeat.get(index)
    const player = indexedPlayer?.player ?? null
    const controlKind = player?.controlKind ?? null

    return {
      id: playerId,
      index,
      label: `P${index + 1}`,
      player,
      playerIndex: indexedPlayer?.playerIndex ?? index,
      controlKind,
      controlHint: player ? localPlayerControlHint(player, index) : emptyLocalSeatHint(index),
      spritePath: localPlayerSpritePath(index),
    }
  })
})

const filteredRemotePlayers = computed(() => {
  const search = remoteRosterSearch.value.trim().toLowerCase()

  return remotePlayers.value.filter(({ player }) => {
    if (remoteRosterFilter.value === 'in-room' && !player.connected) {
      return false
    }
    if (remoteRosterFilter.value === 'joining' && player.connected) {
      return false
    }
    if (!search) {
      return true
    }

    return [player.title, player.badge, player.detail]
      .some(value => value.toLowerCase().includes(search))
  })
})

const remoteRosterGroups = computed<RemoteRosterGroup[]>(() => {
  const groups: RemoteRosterGroup[] = [
    {
      id: 'in-room',
      title: 'In Room',
      players: filteredRemotePlayers.value.filter(({ player }) => player.connected),
      visiblePlayers: [],
      overflowCount: 0,
    },
    {
      id: 'joining',
      title: 'Joining',
      players: filteredRemotePlayers.value.filter(({ player }) => !player.connected),
      visiblePlayers: [],
      overflowCount: 0,
    },
  ]

  return groups
    .filter(group => remoteRosterFilter.value === 'all' || group.id === remoteRosterFilter.value)
    .filter(group => group.players.length > 0)
    .map(group => ({
      ...group,
      visiblePlayers: group.players.slice(0, 36),
      overflowCount: Math.max(0, group.players.length - 36),
    }))
})

function playerCardStyle(playerIndex: number): Record<string, string> {
  const colors = playerPresentationColors(playerIndex)
  const accent = colorToCssHex(colors.accent)

  return {
    '--player-accent': accent,
    backgroundColor: colorToCssHex(colors.body),
    borderColor: accent,
  }
}

function remotePlayerStyle(playerIndex: number): Record<string, string> {
  return playerCardStyle(playerIndex + simulationPlayerIds.length)
}

function canRemoveLocalSeat(seat: LocalSeatView): boolean {
  return isHost.value && seat.player?.controlKind !== null && seat.player?.controlKind !== undefined
}

function setRemoteRosterFilter(filter: RemoteRosterFilter): void {
  remoteRosterFilter.value = filter
}

async function copyRoomCode(): Promise<void> {
  await copyText(props.room.roomCode)
  copiedRoomCode.value = true
}

async function copyInvite(): Promise<void> {
  if (!props.room.inviteUrl) {
    return
  }

  await copyText(props.room.inviteUrl)
  copiedInvite.value = true
}

async function copyText(value: string): Promise<void> {
  if (!navigator.clipboard) {
    return
  }

  await navigator.clipboard.writeText(value)
}

function isLocalSeatPlayer(player: MultiplayerRoomPlayerSnapshot): boolean {
  return localSeatIndex(player) !== -1
}

function localSeatIndex(player: MultiplayerRoomPlayerSnapshot): number {
  return simulationPlayerIds.findIndex(playerId => playerId === player.playerId)
}

function localPlayerControlHint(player: MultiplayerRoomPlayerSnapshot, seatIndex: number): string {
  if (player.controlKind) {
    return player.detail
  }

  return `Local fighter ${seatIndex + 1}`
}

function emptyLocalSeatHint(seatIndex: number): string {
  if (!isHost.value) {
    return 'Open local slot'
  }

  switch (seatIndex) {
    case 0:
      return 'WASD + L Shift'
    case 1:
      return 'Arrows + R Shift'
    case 2:
      return 'Mouse + Space'
    case 3:
      return 'Gamepad'
    default:
      return 'Press a control'
  }
}

function controlKindForEmptySeat(seatIndex: number): MultiplayerRoomLocalControlKind | null {
  switch (seatIndex) {
    case 0:
      return 'wasd'
    case 1:
      return 'arrows'
    case 2:
      return 'mouse'
    default:
      return 'joystick'
  }
}

function visibleControlKind(seat: LocalSeatView): MultiplayerRoomLocalControlKind | null {
  return seat.controlKind ?? (seat.player ? null : controlKindForEmptySeat(seat.index))
}

function localPlayerSpritePath(index: number): string {
  return `/assets/game/v1/characters/player-p${String(index + 1).padStart(2, '0')}.png`
}

function remotePlayerSpritePath(playerIndex: number): string {
  return localPlayerSpritePath(playerIndex % simulationPlayerIds.length)
}
</script>

<template>
  <main class="min-h-screen px-4 py-4 text-[#f4f0df] sm:px-6 lg:px-8">
    <section class="mx-auto flex min-h-[calc(100vh-2rem)] w-full max-w-[96rem] flex-col gap-4 border border-[#8d8064]/35 bg-[#0c100d]/85 p-3 shadow-2xl shadow-black/40 sm:p-5">
      <header class="grid gap-4 border border-[#8d8064]/35 bg-[#11150f]/85 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(34rem,52rem)] lg:items-center">
        <div class="flex min-w-0 flex-wrap items-center gap-4">
          <NuxtLink to="/" class="grid leading-none">
            <span class="text-3xl font-black uppercase tracking-[0.08em] text-[#ded1b4]">Block</span>
            <span class="-mt-1 text-3xl font-black uppercase tracking-[0.08em] text-[#ce4237]">Horde</span>
          </NuxtLink>
          <div class="hidden h-14 border-l border-[#8d8064]/50 sm:block" />
          <div class="min-w-0">
            <p class="text-2xl font-black uppercase tracking-[0.08em] text-[#f4f0df] sm:text-3xl">
              Unified Lobby
            </p>
            <p class="mt-1 text-sm font-semibold leading-6 text-[#d9d0b8]">
              {{ isHost ? 'Couch co-op on this computer. Invite friends. Survive together.' : 'You are in the room. Survive together.' }}
            </p>
          </div>
        </div>

        <div class="grid gap-2 sm:grid-cols-2 xl:grid-cols-[1.1fr_1.6fr_repeat(3,0.9fr)]">
          <div class="border border-[#8d8064]/35 bg-[#070907]/80 p-3">
            <p class="text-[0.65rem] font-black uppercase tracking-[0.16em] text-[#b9c7a7]">
              Room Code
            </p>
            <button
              type="button"
              class="mt-1 flex w-full items-center justify-between gap-3 text-left"
              :title="copiedRoomCode ? 'Room code copied' : 'Copy room code'"
              @click="copyRoomCode"
            >
              <span class="truncate text-xl font-black tracking-[0.08em] text-[#f4f0df]">{{ room.roomCode }}</span>
              <Copy class="h-4 w-4 shrink-0 text-[#b9c7a7]" :stroke-width="2.5" aria-hidden="true" />
            </button>
          </div>

          <div class="border border-[#8d8064]/35 bg-[#070907]/80 p-3">
            <p class="text-[0.65rem] font-black uppercase tracking-[0.16em] text-[#b9c7a7]">
              Invite
            </p>
            <button
              v-if="room.inviteUrl"
              type="button"
              class="mt-1 flex w-full items-center justify-between gap-3 text-left"
              :title="copiedInvite ? 'Invite copied' : 'Copy invite'"
              @click="copyInvite"
            >
              <span class="truncate text-sm font-bold text-[#f4f0df]">{{ inviteLabel }}</span>
              <Link2 class="h-4 w-4 shrink-0 text-[#f65b4a]" :stroke-width="2.5" aria-hidden="true" />
            </button>
            <p v-else class="mt-1 truncate text-sm font-bold text-[#8d8064]">
              {{ inviteLabel }}
            </p>
          </div>

          <div class="border border-[#8d8064]/35 bg-[#070907]/80 p-3">
            <p class="text-[0.65rem] font-black uppercase tracking-[0.16em] text-[#b9c7a7]">
              Mode
            </p>
            <p class="mt-1 text-sm font-black uppercase tracking-[0.08em] text-[#f4f0df]">
              Survival
            </p>
          </div>

          <div class="border border-[#8d8064]/35 bg-[#070907]/80 p-3">
            <p class="text-[0.65rem] font-black uppercase tracking-[0.16em] text-[#b9c7a7]">
              Map
            </p>
            <p class="mt-1 text-sm font-black uppercase tracking-[0.08em] text-[#f4f0df]">
              Warehouse
            </p>
          </div>

          <div class="border border-[#8d8064]/35 bg-[#070907]/80 p-3">
            <p class="text-[0.65rem] font-black uppercase tracking-[0.16em] text-[#b9c7a7]">
              Difficulty
            </p>
            <p class="mt-1 text-sm font-black uppercase tracking-[0.08em] text-[#f4f0df]">
              Normal
            </p>
          </div>
        </div>
      </header>

      <div class="grid flex-1 gap-4 lg:grid-cols-[minmax(28rem,0.95fr)_minmax(0,1.05fr)]">
        <section class="flex min-h-0 flex-col border border-[#8d8064]/35 bg-[#11150f]/90 p-3 sm:p-4">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p class="flex items-center gap-2 text-lg font-black uppercase tracking-[0.08em] text-[#f4f0df]">
                <Users class="h-5 w-5 text-[#f65b4a]" :stroke-width="2.5" aria-hidden="true" />
                Local Squad
                <span class="text-sm text-[#b9c7a7]">({{ occupiedLocalCount }} / 16)</span>
              </p>
              <p class="mt-1 text-sm font-semibold leading-6 text-[#d9d0b8]">
                {{ localSquadHelp }}
              </p>
            </div>
          </div>

          <div class="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div
              v-for="seat in localSeats"
              :key="seat.id"
              class="group relative min-h-32 overflow-hidden border p-2 sm:min-h-36"
              :class="seat.player ? 'bg-[#10130f]/95' : 'border-dashed border-[#8d8064]/45 bg-[#070907]/55'"
              :style="seat.player ? playerCardStyle(seat.playerIndex) : undefined"
            >
              <div class="flex items-start justify-between gap-2">
                <span class="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-[#39d8e8] bg-[#0a1112] text-xs font-black text-[#39d8e8]">
                  {{ seat.label }}
                </span>
                <button
                  v-if="canRemoveLocalSeat(seat)"
                  type="button"
                  class="grid h-7 w-7 shrink-0 place-items-center border border-[#f65b4a]/55 bg-[#211c16]/90 text-[#f65b4a] transition hover:border-[#f65b4a] hover:bg-[#2c2118]"
                  :aria-label="`Remove ${seat.label}`"
                  :title="`Remove ${seat.label}`"
                  @click.stop="seat.player && emit('removeLocalPlayer', seat.player.playerId)"
                >
                  <Trash2 class="h-4 w-4" :stroke-width="2.5" aria-hidden="true" />
                </button>
              </div>

              <div class="mt-2 grid min-h-14 place-items-center">
                <img
                  v-if="seat.player"
                  :src="seat.spritePath"
                  alt=""
                  class="h-14 w-14 object-contain"
                >
                <Gamepad2
                  v-else-if="visibleControlKind(seat) === 'joystick'"
                  class="h-10 w-14 text-[#8d8064]"
                  :stroke-width="1.8"
                  aria-hidden="true"
                />
                <Mouse
                  v-else-if="visibleControlKind(seat) === 'mouse'"
                  class="h-11 w-9 text-[#8d8064]"
                  :stroke-width="2.4"
                  aria-hidden="true"
                />
                <div
                  v-else-if="visibleControlKind(seat) === 'wasd'"
                  class="grid grid-cols-[2.25rem_repeat(3,1.1rem)] gap-1 text-center text-[0.52rem] font-black text-[#8d8064]"
                  aria-hidden="true"
                >
                  <span class="col-start-3 grid h-5 w-5 place-items-center border border-[#8d8064]/45">W</span>
                  <span class="col-start-1 grid h-5 w-9 place-items-center border border-[#8d8064]/45 text-[0.42rem]">SHIFT</span>
                  <span class="grid h-5 w-5 place-items-center border border-[#8d8064]/45">A</span>
                  <span class="grid h-5 w-5 place-items-center border border-[#8d8064]/45">S</span>
                  <span class="grid h-5 w-5 place-items-center border border-[#8d8064]/45">D</span>
                </div>
                <div
                  v-else-if="visibleControlKind(seat) === 'arrows'"
                  class="grid grid-cols-[2.25rem_repeat(3,1.1rem)] gap-1 text-center text-[0.52rem] font-black text-[#8d8064]"
                  aria-hidden="true"
                >
                  <span class="col-start-3 grid h-5 w-5 place-items-center border border-[#8d8064]/45">
                    <ArrowUp class="h-3 w-3" :stroke-width="3" />
                  </span>
                  <span class="col-start-1 grid h-5 w-9 place-items-center border border-[#8d8064]/45 text-[0.42rem]">SHIFT</span>
                  <span class="grid h-5 w-5 place-items-center border border-[#8d8064]/45">
                    <ArrowLeft class="h-3 w-3" :stroke-width="3" />
                  </span>
                  <span class="grid h-5 w-5 place-items-center border border-[#8d8064]/45">
                    <ArrowDown class="h-3 w-3" :stroke-width="3" />
                  </span>
                  <span class="grid h-5 w-5 place-items-center border border-[#8d8064]/45">
                    <ArrowRight class="h-3 w-3" :stroke-width="3" />
                  </span>
                </div>
              </div>

              <p class="mt-2 truncate text-center text-[0.68rem] font-black uppercase tracking-[0.12em]" :class="seat.player ? 'text-[#f4f0df]' : 'text-[#8d8064]'">
                {{ seat.controlHint }}
              </p>
            </div>
          </div>

          <div class="mt-3 grid gap-2 border border-[#8d8064]/35 bg-[#070907]/65 p-3 text-sm sm:grid-cols-3">
            <p class="flex items-start gap-2 font-semibold leading-5 text-[#d9d0b8]">
              <Keyboard class="mt-0.5 h-5 w-5 shrink-0 text-[#b9c7a7]" :stroke-width="2.3" aria-hidden="true" />
              Up to 16 local fighters can share keyboard, mouse, and gamepads.
            </p>
            <p class="flex items-start gap-2 font-semibold leading-5 text-[#d9d0b8]">
              <Globe2 class="mt-0.5 h-5 w-5 shrink-0 text-[#b9c7a7]" :stroke-width="2.3" aria-hidden="true" />
              Online players join from their own computers.
            </p>
            <p class="flex items-start gap-2 font-semibold leading-5 text-[#d9d0b8]">
              <Swords class="mt-0.5 h-5 w-5 shrink-0 text-[#b9c7a7]" :stroke-width="2.3" aria-hidden="true" />
              More waves. Better loot. Last team standing.
            </p>
          </div>
        </section>

        <section class="flex min-h-[32rem] flex-col border border-[#8d8064]/35 bg-[#11150f]/90 p-3 sm:p-4">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p class="flex items-center gap-2 text-lg font-black uppercase tracking-[0.08em] text-[#f4f0df]">
                <Globe2 class="h-5 w-5 text-[#f65b4a]" :stroke-width="2.5" aria-hidden="true" />
                Online Players
                <span class="text-sm text-[#b9c7a7]">({{ remoteCount }} online)</span>
              </p>
              <p class="mt-1 text-sm font-semibold leading-6 text-[#d9d0b8]">
                These are players from other computers.
              </p>
            </div>
            <div class="flex items-center gap-2 text-xs font-black uppercase tracking-[0.14em] text-[#b9c7a7]">
              <span>{{ connectedRemoteCount }} in room</span>
              <span v-if="joiningRemoteCount > 0">{{ joiningRemoteCount }} joining</span>
            </div>
          </div>

          <div class="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
            <label class="flex min-w-0 items-center gap-2 border border-[#8d8064]/45 bg-[#070907]/75 px-3 py-2">
              <Search class="h-4 w-4 shrink-0 text-[#b9c7a7]" :stroke-width="2.4" aria-hidden="true" />
              <span class="sr-only">Search online players</span>
              <input
                v-model="remoteRosterSearch"
                type="search"
                placeholder="Search players"
                class="min-w-0 flex-1 bg-transparent text-sm font-semibold text-[#f4f0df] outline-none placeholder:text-[#8d8064]"
              >
            </label>

            <div class="flex border border-[#8d8064]/45 bg-[#070907]/75 p-1">
              <button
                v-for="filter in remoteRosterFilters"
                :key="filter.id"
                type="button"
                class="px-3 py-2 text-xs font-black uppercase tracking-[0.12em] transition"
                :class="remoteRosterFilter === filter.id ? 'bg-[#f65b4a] text-[#10130f]' : 'text-[#b9c7a7] hover:text-[#f4f0df]'"
                @click="setRemoteRosterFilter(filter.id)"
              >
                {{ filter.label }}
              </button>
              <SlidersHorizontal class="my-auto mr-2 h-4 w-4 text-[#8d8064]" :stroke-width="2.4" aria-hidden="true" />
            </div>
          </div>

          <div class="mt-3 min-h-0 flex-1 overflow-auto border border-[#8d8064]/35 bg-[#070907]/65">
            <div v-if="remoteRosterGroups.length > 0" class="divide-y divide-[#8d8064]/25">
              <section
                v-for="group in remoteRosterGroups"
                :key="group.id"
                class="p-3"
              >
                <div class="flex items-center justify-between gap-3">
                  <p class="text-xs font-black uppercase tracking-[0.14em] text-[#b9c7a7]">
                    {{ group.title }} ({{ group.players.length }})
                  </p>
                  <span
                    v-if="group.overflowCount > 0"
                    class="text-xs font-black uppercase tracking-[0.12em] text-[#f65b4a]"
                  >
                    +{{ group.overflowCount }} more
                  </span>
                </div>

                <div class="mt-3 grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2">
                  <div
                    v-for="{ player, playerIndex } in group.visiblePlayers"
                    :key="player.playerId"
                    class="min-w-0 border bg-[#10130f]/90 p-2"
                    :style="remotePlayerStyle(playerIndex)"
                  >
                    <img
                      :src="remotePlayerSpritePath(playerIndex)"
                      alt=""
                      class="mx-auto h-9 w-9 object-contain"
                    >
                    <p class="mt-1 truncate text-center text-[0.62rem] font-black uppercase tracking-[0.08em] text-[#f4f0df]">
                      {{ player.title }}
                    </p>
                    <p class="mt-0.5 truncate text-center text-[0.58rem] font-bold uppercase tracking-[0.08em] text-[#b9c7a7]">
                      {{ player.badge }}
                    </p>
                  </div>
                </div>
              </section>
            </div>

            <div v-else class="grid h-full min-h-48 place-items-center p-5 text-center">
              <p class="max-w-sm text-sm font-semibold leading-6 text-[#d9d0b8]">
                No matching online players. Clear the search or share the invite.
              </p>
            </div>
          </div>
        </section>
      </div>

      <footer class="grid gap-3 border border-[#8d8064]/35 bg-[#11150f]/85 p-3 sm:grid-cols-[14rem_repeat(3,1fr)_minmax(16rem,22rem)] sm:items-center">
        <NuxtLink
          to="/"
          class="flex items-center justify-center gap-3 border border-[#8d8064]/55 bg-[#070907]/80 px-4 py-4 text-lg font-black uppercase tracking-[0.08em] text-[#f4f0df] transition hover:border-[#f65b4a] hover:text-[#f65b4a]"
        >
          <LogOut class="h-5 w-5" :stroke-width="2.4" aria-hidden="true" />
          Leave Lobby
        </NuxtLink>

        <p class="border-l border-[#8d8064]/35 px-4 py-2 text-center">
          <span class="block text-2xl font-black text-[#f4f0df]">{{ occupiedLocalCount }} / 16</span>
          <span class="text-xs font-black uppercase tracking-[0.14em] text-[#b9c7a7]">Local</span>
        </p>
        <p class="border-l border-[#8d8064]/35 px-4 py-2 text-center">
          <span class="block text-2xl font-black text-[#f4f0df]">{{ remoteCount }}</span>
          <span class="text-xs font-black uppercase tracking-[0.14em] text-[#b9c7a7]">Online</span>
        </p>
        <p class="border-l border-[#8d8064]/35 px-4 py-2 text-center">
          <span class="block text-lg font-black uppercase tracking-[0.08em] text-[#f4f0df]">Survive</span>
          <span class="text-xs font-black uppercase tracking-[0.14em] text-[#b9c7a7]">The Horde</span>
        </p>

        <button
          v-if="isHost"
          type="button"
          :disabled="startDisabled"
          class="flex items-center justify-center gap-3 border border-[#ff7a66] bg-[#e64f3f] px-5 py-4 text-lg font-black uppercase tracking-[0.08em] text-[#fff3da] transition hover:bg-[#ff6757] disabled:cursor-not-allowed disabled:border-[#8d8064]/35 disabled:bg-[#1a1d17] disabled:text-[#8d8064]"
          @click="emit('start')"
        >
          <Swords class="h-5 w-5" :stroke-width="2.5" aria-hidden="true" />
          Start Game
        </button>
        <p
          v-else
          class="border border-[#8d8064]/45 bg-[#070907]/80 px-5 py-4 text-center text-sm font-black uppercase tracking-[0.12em] text-[#d9d0b8]"
        >
          The host starts the game
        </p>
      </footer>
    </section>
  </main>
</template>
