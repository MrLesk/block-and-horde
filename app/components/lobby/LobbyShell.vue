<script setup lang="ts">
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Copy,
  Gamepad2,
  Globe2,
  Link2,
  LogOut,
  Mouse,
  Swords,
  Trash2,
  UserRound,
  Users,
} from 'lucide-vue-next'
import { computed, onUnmounted, ref } from 'vue'

import type {
  MultiplayerRoomLocalControlKind,
  MultiplayerRoomFighterSnapshot,
  MultiplayerRoomSnapshot,
} from '~/game/multiplayer/room'
import { colorToCssHex, playerPresentationColors } from '~/game/rendering/player-colors'
import { simulationPlayerIds } from '~/game/simulation'

const props = defineProps<{
  room: MultiplayerRoomSnapshot
}>()

const emit = defineEmits<{
  leave: []
  removeLocalPlayer: [playerId: string]
  start: []
}>()

interface IndexedFighter {
  player: MultiplayerRoomFighterSnapshot
  fighterIndex: number
}

interface LocalSeatView {
  id: string
  index: number
  label: string
  player: MultiplayerRoomFighterSnapshot | null
  fighterIndex: number
  controlKind: MultiplayerRoomLocalControlKind | null
  controlHint: string
}

interface RosterCard {
  id: string
  kind: 'local-seat' | 'invite-player' | 'guest-input-option'
  index: number
  label: string
  player: MultiplayerRoomFighterSnapshot | null
  fighterIndex: number
  controlKind: MultiplayerRoomLocalControlKind | null
  controlHint: string
  statusLabel: string
}

const copiedRoomCode = ref(false)
const copiedInvite = ref(false)
const inviteCopyFailed = ref(false)
const isHost = computed(() => props.room.actor === 'host')
const indexedFighters = computed(() => props.room.fighters.map(player => ({ player, fighterIndex: player.rosterIndex })))
const localFighters = computed(() =>
  indexedFighters.value
    .filter(({ player }) => isLocalSeatPlayer(player)),
)
const currentGuestFighter = computed(() => props.room.actor === 'guest' ? props.room.fighters.find(player => player.badge === 'You') ?? null : null)
const fighterCount = computed(() => props.room.fighters.length)
const startDisabled = computed(() => !props.room.canStart)
const inviteLabel = computed(() => props.room.inviteUrl ? 'Copy Invite Link' : 'Invite opens soon')
const visibleInviteLabel = computed(() => {
  if (copiedInvite.value) {
    return 'Invite Link Copied'
  }
  if (inviteCopyFailed.value) {
    return 'Copy Failed'
  }

  return inviteLabel.value
})

let copiedInviteResetTimeout: ReturnType<typeof setTimeout> | null = null

onUnmounted(() => {
  if (copiedInviteResetTimeout !== null) {
    clearTimeout(copiedInviteResetTimeout)
  }
})

const localSeats = computed<LocalSeatView[]>(() => {
  const fightersBySeat = new Map<number, IndexedFighter>()

  for (const indexedFighter of localFighters.value) {
    const seatIndex = localSeatIndex(indexedFighter.player)

    if (seatIndex !== -1 && !fightersBySeat.has(seatIndex)) {
      fightersBySeat.set(seatIndex, indexedFighter)
    }
  }

  return simulationPlayerIds.map((playerId, index) => {
    const indexedFighter = fightersBySeat.get(index)
    const player = indexedFighter?.player ?? null
    const controlKind = player?.controlKind ?? null

    return {
      id: playerId,
      index,
      label: player ? `P${(indexedFighter?.fighterIndex ?? index) + 1}` : '',
      player,
      fighterIndex: indexedFighter?.fighterIndex ?? index,
      controlKind,
      controlHint: player ? localPlayerControlHint(player, index) : emptyLocalSeatHint(index),
    }
  })
})

const hostInputCards = computed<RosterCard[]>(() => {
  if (!isHost.value) {
    return []
  }

  return collapseHostAvailableControlSeats(localSeats.value)
    .filter(seat => !seat.player)
    .map<RosterCard>(seat => ({
      id: seat.id,
      kind: 'local-seat',
      index: seat.index,
      label: '',
      player: null,
      fighterIndex: seat.fighterIndex,
      controlKind: seat.controlKind,
      controlHint: seat.controlHint,
      statusLabel: 'Open',
    }))
})

const activePlayerCards = computed<RosterCard[]>(() =>
  indexedFighters.value.map<RosterCard>(({ player, fighterIndex }) => {
    const seatIndex = localSeatIndex(player)

    if (seatIndex !== -1) {
      return {
        id: player.playerId,
        kind: 'local-seat',
        index: seatIndex,
        label: `P${fighterIndex + 1}`,
        player,
        fighterIndex,
        controlKind: player.controlKind,
        controlHint: localPlayerControlHint(player, seatIndex),
        statusLabel: localPlayerControlHint(player, seatIndex),
      }
    }

    return {
      id: player.playerId,
      kind: 'invite-player',
      index: fighterIndex,
      label: `P${fighterIndex + 1}`,
      player,
      fighterIndex,
      controlKind: player.controlKind,
      controlHint: '',
      statusLabel: invitePlayerStatus(player),
    }
  }),
)

const rosterCards = computed<RosterCard[]>(() => {
  return [
    ...activePlayerCards.value,
    ...(isHost.value ? hostInputCards.value : guestInputCards.value),
  ]
})

const guestInputCards = computed<RosterCard[]>(() => {
  if (
    isHost.value
    || props.room.status === 'started'
    || props.room.status === 'ended'
    || props.room.status === 'error'
  ) {
    return []
  }

  const selectedControlKind = currentGuestFighter.value?.controlKind
  return [
    guestInputCard('guest-input-wasd', 0, 'wasd', 'WASD + L Shift'),
    guestInputCard('guest-input-arrows', 1, 'arrows', 'Arrows + R Shift'),
    guestInputCard('guest-input-mouse', 2, 'mouse', 'Mouse + Space'),
    guestInputCard('guest-input-gamepad', 3, 'joystick', 'Gamepad'),
  ].filter(card => !selectedControlKind || card.controlKind !== selectedControlKind || card.controlKind === 'joystick')
})

function guestInputCard(
  id: string,
  index: number,
  controlKind: MultiplayerRoomLocalControlKind,
  controlHint: string,
): RosterCard {
  return {
    id,
    kind: 'guest-input-option',
    index,
    label: '',
    player: null,
    fighterIndex: index,
    controlKind,
    controlHint,
    statusLabel: 'Choose',
  }
}

function collapseHostAvailableControlSeats(seats: LocalSeatView[]): LocalSeatView[] {
  const visibleSeats: LocalSeatView[] = []
  let gamepadOpenSeatShown = false

  for (const seat of seats) {
    if (seat.player || seat.index < 3) {
      visibleSeats.push(seat)
      continue
    }

    if (!gamepadOpenSeatShown) {
      visibleSeats.push({
        ...seat,
        controlHint: 'Gamepad',
      })
      gamepadOpenSeatShown = true
    }
  }

  return visibleSeats
}

function playerCardStyle(fighterIndex: number): Record<string, string> {
  const colors = playerPresentationColors(fighterIndex)
  const accent = colorToCssHex(colors.accent)

  return {
    '--player-accent': accent,
    backgroundColor: colorToCssHex(colors.body),
    borderColor: accent,
  }
}

function remotePlayerStyle(fighterIndex: number): Record<string, string> {
  return playerCardStyle(fighterIndex + simulationPlayerIds.length)
}

function canRemoveLocalSeat(card: RosterCard): boolean {
  return card.kind === 'local-seat' && isHost.value && card.player?.controlKind !== null && card.player?.controlKind !== undefined
}

async function copyRoomCode(): Promise<void> {
  copiedRoomCode.value = await copyText(props.room.roomCode)
}

async function copyInvite(): Promise<void> {
  if (!props.room.inviteUrl) {
    return
  }

  if (!await copyText(props.room.inviteUrl)) {
    showInviteCopyFeedback('failed')
    return
  }

  showInviteCopyFeedback('copied')
}

function showInviteCopyFeedback(result: 'copied' | 'failed'): void {
  inviteCopyFailed.value = result === 'failed'
  copiedInvite.value = result === 'copied'

  if (copiedInviteResetTimeout !== null) {
    clearTimeout(copiedInviteResetTimeout)
  }
  copiedInviteResetTimeout = setTimeout(() => {
    copiedInvite.value = false
    inviteCopyFailed.value = false
    copiedInviteResetTimeout = null
  }, 1800)
}

async function copyText(value: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value)
      return true
    } catch {
      return copyTextWithSelection(value)
    }
  }

  return copyTextWithSelection(value)
}

function copyTextWithSelection(value: string): boolean {
  const textArea = document.createElement('textarea')
  const activeElement = document.activeElement instanceof HTMLElement ? document.activeElement : null

  textArea.value = value
  textArea.setAttribute('readonly', '')
  textArea.style.position = 'fixed'
  textArea.style.left = '-9999px'
  textArea.style.top = '0'
  textArea.style.opacity = '0'
  document.body.append(textArea)
  textArea.focus({ preventScroll: true })
  textArea.select()

  const copied = document.execCommand('copy')
  textArea.remove()
  activeElement?.focus()

  return copied
}

function isLocalSeatPlayer(player: MultiplayerRoomFighterSnapshot): boolean {
  return localSeatIndex(player) !== -1
}

function localSeatIndex(player: MultiplayerRoomFighterSnapshot): number {
  return simulationPlayerIds.findIndex(playerId => playerId === player.playerId)
}

function localPlayerControlHint(player: MultiplayerRoomFighterSnapshot, seatIndex: number): string {
  if (player.controlKind) {
    return player.detail
  }

  return `Fighter ${seatIndex + 1}`
}

function emptyLocalSeatHint(seatIndex: number): string {
  if (!isHost.value) {
    return 'Open fighter slot'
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

function visibleControlKind(card: RosterCard): MultiplayerRoomLocalControlKind | null {
  return card.controlKind ?? (card.player ? null : controlKindForEmptySeat(card.index))
}

function localSeatControlClass(card: RosterCard): string {
  return card.player || card.kind === 'guest-input-option' ? 'text-[#f4f0df]' : 'text-[#8d8064]'
}

function showHostComputerFighterIcon(card: RosterCard): boolean {
  return card.kind === 'local-seat' && Boolean(card.player) && card.controlKind === null
}

function showCurrentGuestInputIcon(card: RosterCard): boolean {
  return card.kind === 'invite-player' && card.player?.badge === 'You' && card.controlKind !== null
}

function rosterCardPrimaryLabel(card: RosterCard): string {
  if (card.kind === 'guest-input-option') {
    return card.controlHint
  }
  if (card.kind === 'invite-player') {
    return showCurrentGuestInputIcon(card) && card.player ? card.player.detail : card.player?.title ?? card.label
  }
  if (showHostComputerFighterIcon(card) && card.player) {
    return card.player.title
  }

  return card.controlHint
}

function invitePlayerStatus(player: MultiplayerRoomFighterSnapshot): string {
  if (!player.connected) {
    return 'Joining'
  }
  if (player.badge === 'You' || player.badge === 'Host') {
    return player.badge
  }

  return 'In room'
}

</script>

<template>
  <main class="h-screen overflow-hidden px-4 py-4 text-[#f4f0df] sm:px-6 lg:px-8">
    <section class="mx-auto flex h-[calc(100vh-2rem)] w-full max-w-[96rem] flex-col gap-3 overflow-hidden border border-[#8d8064]/35 bg-[#0c100d]/85 p-3 shadow-2xl shadow-black/40 sm:p-4">
      <header class="grid shrink-0 gap-3 border border-[#8d8064]/35 bg-[#11150f]/85 p-3 lg:grid-cols-[minmax(0,1fr)_minmax(28rem,42rem)] lg:items-center">
        <div class="flex min-w-0 flex-wrap items-center gap-4">
          <NuxtLink to="/" class="block shrink-0">
            <img
              src="/assets/game/v1/ui/block-and-horde-logo.png"
              alt="Block & Horde"
              class="h-auto w-28 sm:w-36"
            >
          </NuxtLink>
          <div class="hidden h-14 border-l border-[#8d8064]/50 sm:block" />
          <div class="min-w-0">
            <p class="text-2xl font-black uppercase tracking-[0.08em] text-[#f4f0df] sm:text-3xl">
              {{ isHost ? 'Host Lobby' : 'Guest Lobby' }}
            </p>
            <p class="mt-1 text-sm font-semibold leading-6 text-[#d9d0b8]">
              {{ isHost ? 'Share the invite, gather fighters, then start the match.' : 'You are in. The host starts the match.' }}
            </p>
          </div>
        </div>

        <div class="grid min-w-0 gap-2 sm:grid-cols-2">
          <div class="min-w-0 border border-[#8d8064]/35 bg-[#070907]/80 p-3">
            <p class="text-[0.65rem] font-black uppercase tracking-[0.16em] text-[#b9c7a7]">
              Room Code
            </p>
            <button
              type="button"
              class="mt-1 flex w-full min-w-0 items-center justify-between gap-3 text-left"
              :title="copiedRoomCode ? 'Room code copied' : 'Copy room code'"
              @click="copyRoomCode"
            >
              <span class="min-w-0 truncate text-lg font-black tracking-[0.06em] text-[#f4f0df] sm:text-xl">{{ room.roomCode }}</span>
              <Copy class="h-4 w-4 shrink-0 text-[#b9c7a7]" :stroke-width="2.5" aria-hidden="true" />
            </button>
          </div>

          <div class="min-w-0 border border-[#8d8064]/35 bg-[#070907]/80 p-3">
            <p class="text-[0.65rem] font-black uppercase tracking-[0.16em] text-[#b9c7a7]">
              Invite
            </p>
            <button
              v-if="room.inviteUrl"
              type="button"
              class="mt-1 flex w-full min-w-0 items-center justify-between gap-3 border px-2 py-1 text-left transition duration-200"
              :class="copiedInvite
                ? 'border-primary/70 bg-primary-surface/90 text-primary shadow-lg shadow-primary/20'
                : inviteCopyFailed
                  ? 'border-danger/70 bg-danger-surface/90 text-danger shadow-lg shadow-danger/15'
                  : 'border-transparent'"
              :title="copiedInvite ? 'Invite link copied' : inviteCopyFailed ? 'Invite link copy failed' : 'Copy invite link'"
              @click="copyInvite"
            >
              <span
                class="min-w-0 truncate text-sm font-bold"
                :class="copiedInvite ? 'text-primary' : inviteCopyFailed ? 'text-danger' : 'text-foreground'"
                aria-live="polite"
              >
                {{ visibleInviteLabel }}
              </span>
              <span class="relative grid h-5 w-5 shrink-0 place-items-center">
                <span
                  v-if="copiedInvite"
                  class="absolute h-5 w-5 border border-primary opacity-70 motion-safe:animate-ping"
                  aria-hidden="true"
                />
                <Check
                  v-if="copiedInvite"
                  class="relative h-4 w-4 text-primary"
                  :stroke-width="3"
                  aria-hidden="true"
                />
                <Link2
                  v-else
                  class="h-4 w-4"
                  :class="inviteCopyFailed ? 'text-danger' : 'text-primary'"
                  :stroke-width="2.5"
                  aria-hidden="true"
                />
              </span>
            </button>
            <p v-else class="mt-1 truncate text-sm font-bold text-[#8d8064]">
              {{ inviteLabel }}
            </p>
          </div>
        </div>
      </header>

      <section class="flex min-h-0 flex-1 flex-col overflow-hidden border border-[#8d8064]/35 bg-[#11150f]/90 p-3 sm:p-4">
        <div class="flex shrink-0 flex-wrap items-start justify-between gap-3">
          <div>
            <p class="flex items-center gap-2 text-lg font-black uppercase tracking-[0.08em] text-[#f4f0df]">
              <Users class="h-5 w-5 text-[#f65b4a]" :stroke-width="2.5" aria-hidden="true" />
              Room Fighters
              <span class="text-sm text-[#b9c7a7]">({{ fighterCount }} in room)</span>
            </p>
            <p class="mt-1 text-sm font-semibold leading-6 text-[#d9d0b8]">
              {{ isHost ? 'Press a control or share the invite to add fighters.' : currentGuestFighter ? 'Fighters appear here before the match starts.' : 'Press a control to join as a fighter.' }}
            </p>
          </div>
        </div>

        <div class="mt-3 min-h-0 flex-1 overflow-auto border border-[#8d8064]/35 bg-[#070907]/65 p-3">
          <div class="grid auto-rows-[8.75rem] grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
            <div
              v-for="card in rosterCards"
              :key="card.id"
              class="group relative flex min-w-0 flex-col overflow-hidden border p-2"
              :class="card.player ? 'bg-[#10130f]/95' : 'border-dashed border-[#8d8064]/45 bg-[#070907]/55'"
              :style="card.player ? (card.kind === 'local-seat' ? playerCardStyle(card.fighterIndex) : remotePlayerStyle(card.fighterIndex)) : undefined"
            >
              <div class="flex items-start justify-between gap-2">
                <span
                  v-if="card.label"
                  class="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-[#39d8e8] bg-[#0a1112] text-xs font-black text-[#39d8e8]"
                >
                  {{ card.label }}
                </span>
                <button
                  v-if="canRemoveLocalSeat(card)"
                  type="button"
                  class="grid h-7 w-7 shrink-0 place-items-center border border-[#f65b4a]/55 bg-[#211c16]/90 text-[#f65b4a] transition hover:border-[#f65b4a] hover:bg-[#2c2118]"
                  :aria-label="`Remove ${card.label}`"
                  :title="`Remove ${card.label}`"
                  @click.stop="card.player && emit('removeLocalPlayer', card.player.playerId)"
                >
                  <Trash2 class="h-4 w-4" :stroke-width="2.5" aria-hidden="true" />
                </button>
              </div>

              <div class="mt-2 grid min-h-12 flex-1 place-items-center">
                <Globe2
                  v-if="card.kind === 'invite-player' && !showCurrentGuestInputIcon(card)"
                  class="h-12 w-12 text-[#b9c7a7]"
                  :stroke-width="1.8"
                  aria-hidden="true"
                />
                <UserRound
                  v-else-if="showHostComputerFighterIcon(card)"
                  class="h-12 w-12 text-[#f4f0df]"
                  :stroke-width="1.8"
                  aria-hidden="true"
                />
                <Gamepad2
                  v-else-if="visibleControlKind(card) === 'joystick'"
                  class="h-10 w-14"
                  :class="localSeatControlClass(card)"
                  :stroke-width="1.8"
                  aria-hidden="true"
                />
                <Mouse
                  v-else-if="visibleControlKind(card) === 'mouse'"
                  class="h-11 w-9"
                  :class="localSeatControlClass(card)"
                  :stroke-width="2.4"
                  aria-hidden="true"
                />
                <div
                  v-else-if="visibleControlKind(card) === 'wasd'"
                  class="grid grid-cols-[2.25rem_repeat(3,1.1rem)] gap-1 text-center text-[0.52rem] font-black"
                  :class="localSeatControlClass(card)"
                  aria-hidden="true"
                >
                  <span class="col-start-3 grid h-5 w-5 place-items-center border border-[#8d8064]/45">W</span>
                  <span class="col-start-1 grid h-5 w-9 place-items-center border border-[#8d8064]/45 text-[0.42rem]">SHIFT</span>
                  <span class="grid h-5 w-5 place-items-center border border-[#8d8064]/45">A</span>
                  <span class="grid h-5 w-5 place-items-center border border-[#8d8064]/45">S</span>
                  <span class="grid h-5 w-5 place-items-center border border-[#8d8064]/45">D</span>
                </div>
                <div
                  v-else-if="visibleControlKind(card) === 'arrows'"
                  class="grid grid-cols-[2.25rem_repeat(3,1.1rem)] gap-1 text-center text-[0.52rem] font-black"
                  :class="localSeatControlClass(card)"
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

              <p class="mt-1 truncate text-center text-[0.62rem] font-black uppercase leading-4 tracking-[0.04em]" :class="card.player ? 'text-[#f4f0df]' : 'text-[#8d8064]'">
                {{ rosterCardPrimaryLabel(card) }}
              </p>
              <p
                v-if="card.kind === 'invite-player'"
                class="mt-0.5 truncate text-center text-[0.58rem] font-bold uppercase tracking-[0.08em] text-[#b9c7a7]"
              >
                {{ card.statusLabel }}
              </p>
            </div>
          </div>
        </div>
      </section>

      <footer class="grid shrink-0 gap-3 border border-[#8d8064]/35 bg-[#11150f]/85 p-3 sm:grid-cols-[14rem_minmax(0,1fr)_minmax(16rem,22rem)] sm:items-center">
        <button
          type="button"
          class="flex items-center justify-center gap-3 border border-[#8d8064]/55 bg-[#070907]/80 px-4 py-4 text-lg font-black uppercase tracking-[0.08em] text-[#f4f0df] transition hover:border-[#f65b4a] hover:text-[#f65b4a]"
          @click="emit('leave')"
        >
          <LogOut class="h-5 w-5" :stroke-width="2.4" aria-hidden="true" />
          Leave Room
        </button>

        <p class="border-l border-[#8d8064]/35 px-4 py-2 text-center">
          <span class="block text-2xl font-black text-[#f4f0df]">{{ fighterCount }}</span>
          <span class="text-xs font-black uppercase tracking-[0.14em] text-[#b9c7a7]">In Room</span>
        </p>

        <button
          v-if="isHost"
          type="button"
          :disabled="startDisabled"
          class="flex items-center justify-center gap-3 border border-[#ff7a66] bg-[#e64f3f] px-5 py-4 text-lg font-black uppercase tracking-[0.08em] text-[#fff3da] transition hover:bg-[#ff6757] disabled:cursor-not-allowed disabled:border-[#8d8064]/35 disabled:bg-[#1a1d17] disabled:text-[#8d8064]"
          @click="emit('start')"
        >
          <Swords class="h-5 w-5" :stroke-width="2.5" aria-hidden="true" />
          Start Match
        </button>
        <p
          v-else
          class="border border-[#8d8064]/45 bg-[#070907]/80 px-5 py-4 text-center text-sm font-black uppercase tracking-[0.12em] text-[#d9d0b8]"
        >
          Waiting for the host
        </p>
      </footer>
    </section>
  </main>
</template>
