<script setup lang="ts">
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Gamepad2,
  Globe2,
  Mouse,
  Trash2,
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

const showFullList = ref(false)
const isHost = computed(() => props.room.actor === 'host')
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
  detail?: string
  moveDetail?: string
  shootDetail?: string
  kind: LobbyControlCardKind
  controlKind?: MultiplayerRoomLocalControlKind
}

interface LobbyControlCardView extends LobbyControlCard {
  activePlayer?: MultiplayerRoomPlayerSnapshot
  activePlayerIndex?: number
}

interface LobbyPlayerCardView {
  player: MultiplayerRoomPlayerSnapshot
  playerIndex: number
}

const pinnedLocalControlKinds = new Set<MultiplayerRoomLocalControlKind>(['wasd', 'arrows', 'mouse'])
const localControlCards: readonly LobbyControlCard[] = [
  {
    id: 'wasd',
    title: 'WASD',
    badge: 'Local',
    moveDetail: 'Move: WASD',
    shootDetail: 'Shoot: L Shift',
    kind: 'wasd',
    controlKind: 'wasd',
  },
  {
    id: 'arrows',
    title: 'Arrows',
    badge: 'Local',
    moveDetail: 'Move: arrows',
    shootDetail: 'Shoot: R Shift',
    kind: 'arrows',
    controlKind: 'arrows',
  },
  {
    id: 'mouse',
    title: 'Mouse',
    badge: 'Local',
    moveDetail: 'Move: left click',
    shootDetail: 'Shoot: right click/Space',
    kind: 'mouse',
    controlKind: 'mouse',
  },
  {
    id: 'joystick',
    title: 'Joystick',
    badge: 'Local',
    moveDetail: 'Move: stick',
    shootDetail: 'Shoot: button',
    kind: 'joystick',
    controlKind: 'joystick',
  },
] as const

const inviteControlCard: LobbyControlCard = {
  id: 'invite',
  title: 'Invite',
  badge: 'Friends',
  detail: 'Share the room.',
  kind: 'invite',
}

const activeLocalControlKinds = computed(() =>
  new Set(props.room.players
    .map(player => player.controlKind)
    .filter((controlKind): controlKind is MultiplayerRoomLocalControlKind => controlKind !== null)),
)
const activeLocalPlayerCount = computed(() =>
  props.room.players.filter(player => player.controlKind !== null).length,
)
const hasOpenLocalSlot = computed(() => activeLocalPlayerCount.value < simulationPlayerIds.length)
const playerCards = computed<LobbyPlayerCardView[]>(() => {
  const cards = props.room.players.map((player, playerIndex) => ({ player, playerIndex }))
  const visibleCards = showPinnedLocalControlCards.value
    ? cards.filter(card => !isPinnedLocalControlKind(card.player.controlKind))
    : cards

  return visibleCards.slice(0, 16)
})
const activePinnedLocalPlayerByControlKind = computed(() => {
  const players = new Map<MultiplayerRoomLocalControlKind, LobbyPlayerCardView>()

  for (const card of props.room.players.map((player, playerIndex) => ({ player, playerIndex }))) {
    if (isPinnedLocalControlKind(card.player.controlKind)) {
      players.set(card.player.controlKind, card)
    }
  }

  return players
})
const showPinnedLocalControlCards = computed(() =>
  isHost.value && props.room.status !== 'started' && props.room.players.length < simulationPlayerIds.length,
)
const controlCards = computed<LobbyControlCardView[]>(() => {
  if (!isHost.value || props.room.status === 'started' || props.room.players.length >= 16) {
    return []
  }

  const cards = localControlCards.flatMap((card): LobbyControlCardView[] => {
    const activePlayer = card.controlKind
      ? activePinnedLocalPlayerByControlKind.value.get(card.controlKind)
      : undefined

    if (card.controlKind && isPinnedLocalControlKind(card.controlKind)) {
      return [{
        ...card,
        activePlayer: activePlayer?.player,
        activePlayerIndex: activePlayer?.playerIndex,
      }]
    }

    if (
      hasOpenLocalSlot.value
      && (card.controlKind === 'joystick' || !card.controlKind || !activeLocalControlKinds.value.has(card.controlKind))
    ) {
      return [card]
    }

    return []
  })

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

function canRemovePlayer(player: MultiplayerRoomPlayerSnapshot): boolean {
  return isHost.value && player.controlKind !== null
}

function controlCardClass(card: LobbyControlCardView): string {
  if (card.activePlayer) {
    return 'border-solid bg-[#10130f]/80'
  }

  return card.kind === 'invite'
    ? 'border-dashed border-[#f65b4a]/45 bg-[#211c16]/70'
    : 'border-dashed border-[#f4f0df]/25 bg-[#10130f]/70'
}

function controlCardStyle(card: LobbyControlCardView): Record<string, string> {
  return card.activePlayerIndex === undefined ? {} : playerCardStyle(card.activePlayerIndex)
}

function controlCardTitle(card: LobbyControlCardView): string {
  return card.title
}

function controlCardBadge(card: LobbyControlCardView): string {
  return card.activePlayer?.title ?? card.badge
}

function isPinnedLocalControlKind(
  controlKind: MultiplayerRoomLocalControlKind | null | undefined,
): controlKind is MultiplayerRoomLocalControlKind {
  return controlKind !== null && controlKind !== undefined && pinnedLocalControlKinds.has(controlKind)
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
        <div class="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(24rem,32rem)] lg:items-center">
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
            <p
              v-if="!isHost"
              class="border-l-4 border-[#b9c7a7] bg-[#151914] px-4 py-3 text-base font-semibold leading-7 text-[#f4f0df]"
            >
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

        <div class="mt-5 grid grid-cols-[repeat(auto-fill,13rem)] gap-3">
          <div
            v-for="{ player, playerIndex } in playerCards"
            :key="player.playerId"
            class="h-56 min-w-0 overflow-hidden border p-4"
            :style="playerCardStyle(playerIndex)"
          >
            <div class="flex h-full min-h-0 flex-col justify-between gap-3">
              <div class="flex min-w-0 items-start justify-between gap-2">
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
                <button
                  v-if="canRemovePlayer(player)"
                  type="button"
                  class="grid h-8 w-8 shrink-0 place-items-center border border-[#f65b4a]/45 bg-[#211c16]/80 text-[#f65b4a] transition hover:border-[#f65b4a] hover:bg-[#2c2118] hover:text-[#ff725f]"
                  :aria-label="`Remove ${player.title}`"
                  :title="`Remove ${player.title}`"
                  @click.stop="emit('removeLocalPlayer', player.playerId)"
                >
                  <Trash2 class="h-4 w-4" :stroke-width="2.7" aria-hidden="true" />
                </button>
              </div>
              <p class="line-clamp-3 text-xs font-semibold leading-5 text-[#d9d0b8]">
                {{ player.detail }}
              </p>
            </div>
          </div>

          <div
            v-for="card in controlCards"
            :key="card.id"
            class="h-56 min-w-0 overflow-hidden border p-3"
            :class="controlCardClass(card)"
            :style="controlCardStyle(card)"
          >
            <a
              v-if="card.kind === 'invite' && room.inviteUrl"
              :href="room.inviteUrl"
              class="flex h-full min-h-0 flex-col justify-between gap-2"
            >
              <span class="flex items-start justify-between gap-2">
                <span class="min-w-0">
                  <span class="block truncate text-sm font-black uppercase tracking-[0.1em] text-[#f65b4a]">
                    {{ controlCardTitle(card) }}
                  </span>
                  <span class="mt-1 block truncate text-xs font-black uppercase tracking-[0.08em] text-[#f4f0df]">
                    {{ controlCardBadge(card) }}
                  </span>
                </span>
                <Globe2 class="h-8 w-8 shrink-0 text-[#f65b4a]" :stroke-width="2.6" aria-hidden="true" />
              </span>
              <span class="line-clamp-2 text-[0.68rem] font-semibold leading-4 text-[#d9d0b8]">
                {{ card.detail }}
              </span>
            </a>

            <div
              v-else
              class="flex h-full min-h-0 flex-col gap-2"
            >
              <div class="flex min-w-0 items-start justify-between gap-2">
                <span class="min-w-0">
                  <p
                    class="truncate text-sm font-black uppercase tracking-[0.1em]"
                    :class="card.activePlayer ? 'text-[#b9c7a7]' : card.kind === 'invite' ? 'text-[#f65b4a]' : 'text-[#f4f0df]/55'"
                  >
                    {{ controlCardTitle(card) }}
                  </p>
                  <p
                    class="mt-1 truncate text-xs font-black uppercase tracking-[0.08em]"
                    :class="card.kind === 'invite' ? 'text-[#f4f0df]' : 'text-[#b9c7a7]'"
                  >
                    {{ controlCardBadge(card) }}
                  </p>
                </span>
                <button
                  v-if="card.activePlayer"
                  type="button"
                  class="grid h-8 w-8 shrink-0 place-items-center border border-[#f65b4a]/45 bg-[#211c16]/80 text-[#f65b4a] transition hover:border-[#f65b4a] hover:bg-[#2c2118] hover:text-[#ff725f]"
                  :aria-label="`Remove ${card.activePlayer.title}`"
                  :title="`Remove ${card.activePlayer.title}`"
                  @click.stop="emit('removeLocalPlayer', card.activePlayer.playerId)"
                >
                  <Trash2 class="h-4 w-4" :stroke-width="2.7" aria-hidden="true" />
                </button>
                <Globe2
                  v-if="card.kind === 'invite'"
                  class="h-8 w-8 shrink-0 text-[#f65b4a]"
                  :stroke-width="2.6"
                  aria-hidden="true"
                />
              </div>

              <div
                v-if="card.kind === 'wasd'"
                class="mx-auto grid w-full max-w-32 flex-1 content-center self-center grid-cols-[2.75rem_repeat(3,1.25rem)] gap-1 text-center text-[0.58rem] font-black text-[#f4f0df]"
                aria-hidden="true"
              >
                <span class="col-start-3 grid h-5 w-5 place-items-center border border-[#f4f0df]/25 bg-[#151914]">W</span>
                <span class="col-start-1 grid h-5 w-11 place-items-center border border-[#f4f0df]/25 bg-[#151914] px-1 text-[0.45rem]">L SHIFT</span>
                <span class="grid h-5 w-5 place-items-center border border-[#f4f0df]/25 bg-[#151914]">A</span>
                <span class="grid h-5 w-5 place-items-center border border-[#f4f0df]/25 bg-[#151914]">S</span>
                <span class="grid h-5 w-5 place-items-center border border-[#f4f0df]/25 bg-[#151914]">D</span>
              </div>

              <div
                v-else-if="card.kind === 'arrows'"
                class="mx-auto grid w-full max-w-32 flex-1 content-center self-center grid-cols-[2.75rem_repeat(3,1.25rem)] gap-1 text-center text-[0.58rem] font-black text-[#f4f0df]"
                aria-hidden="true"
              >
                <span class="col-start-3 grid h-5 w-5 place-items-center border border-[#f4f0df]/25 bg-[#151914]">
                  <ArrowUp class="h-3.5 w-3.5" :stroke-width="3.2" />
                </span>
                <span class="col-start-1 grid h-5 w-11 place-items-center border border-[#f4f0df]/25 bg-[#151914] px-1 text-[0.45rem]">R SHIFT</span>
                <span class="grid h-5 w-5 place-items-center border border-[#f4f0df]/25 bg-[#151914]">
                  <ArrowLeft class="h-3.5 w-3.5" :stroke-width="3.2" />
                </span>
                <span class="grid h-5 w-5 place-items-center border border-[#f4f0df]/25 bg-[#151914]">
                  <ArrowDown class="h-3.5 w-3.5" :stroke-width="3.2" />
                </span>
                <span class="grid h-5 w-5 place-items-center border border-[#f4f0df]/25 bg-[#151914]">
                  <ArrowRight class="h-3.5 w-3.5" :stroke-width="3.2" />
                </span>
              </div>

              <div
                v-else-if="card.kind === 'mouse'"
                class="flex flex-1 self-center items-center gap-2 text-[#f4f0df]"
                aria-hidden="true"
              >
                <Mouse class="h-12 w-8 shrink-0" :stroke-width="2.8" />
                <span class="min-w-14 border border-[#f4f0df]/25 bg-[#151914] px-2 py-1 text-center text-[0.56rem] font-black">
                  SPACE
                </span>
              </div>

              <div
                v-else-if="card.kind === 'joystick'"
                class="grid flex-1 place-items-center self-center text-[#f4f0df]"
                aria-hidden="true"
              >
                <Gamepad2 class="h-11 w-[4.5rem]" :stroke-width="1.9" />
              </div>

              <p
                v-if="card.moveDetail && card.shootDetail"
                class="grid h-12 shrink-0 grid-rows-2 gap-1 text-[0.72rem] font-semibold leading-4 text-[#d9d0b8]"
              >
                <span class="truncate">{{ card.moveDetail }}</span>
                <span class="truncate">{{ card.shootDetail }}</span>
              </p>
              <p
                v-else
                class="mt-auto line-clamp-2 text-[0.68rem] font-semibold leading-4 text-[#d9d0b8]"
              >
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
