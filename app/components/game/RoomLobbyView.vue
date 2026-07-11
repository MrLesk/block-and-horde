<script setup lang="ts">
import { ArrowLeft, Copy, Gamepad2, Keyboard, Link2, LoaderCircle, Play, Radio, Users, X } from 'lucide-vue-next'

import type { PeerIdentity } from '~/game/online/contracts'
import type { LocalFighter } from '~/game/runtime/contracts'

const props = defineProps<{
  role: 'host' | 'guest'
  roomCode: string
  localFighters: LocalFighter[]
  peers: PeerIdentity[]
  readyPeerIds: string[]
  connecting: boolean
  canStart: boolean
  error: string
}>()

const emit = defineEmits<{
  start: []
  remove: [playerId: string]
  leave: []
}>()

const copied = ref(false)
const title = computed(() => props.role === 'host' ? 'Gather your crew' : 'Joining the fight')
const actorCopy = computed(() => props.role === 'host'
  ? 'Share this room, add controllers from this computer, and start when everyone is ready.'
  : 'Keep this page open while a direct connection to the host is prepared.')
const guestReady = computed(() => props.peers.some(peer => peer.role === 'host' && props.readyPeerIds.includes(peer.peerId)))

async function copyInvite(): Promise<void> {
  if (!props.roomCode) return
  await navigator.clipboard.writeText(`${location.origin}/invite/${props.roomCode}`)
  copied.value = true
  setTimeout(() => copied.value = false, 1500)
}
</script>

<template>
  <main class="min-h-screen p-4 text-[#f4f0df] sm:p-8">
    <section class="mx-auto grid min-h-[calc(100vh-2rem)] w-full max-w-6xl overflow-hidden border border-[#8d8064]/55 bg-[#0a0d0a]/94 shadow-2xl shadow-black/50 lg:min-h-[calc(100vh-4rem)] lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div class="flex min-w-0 flex-col">
        <header class="relative overflow-hidden border-b border-[#8d8064]/35 p-6 sm:p-9">
          <div class="pointer-events-none absolute inset-y-0 right-0 w-2/5 opacity-20 [background-image:linear-gradient(135deg,transparent_35%,#f65b4a_35%,#f65b4a_37%,transparent_37%)] [background-size:1.5rem_1.5rem]" />
          <p class="relative text-xs font-black uppercase tracking-[0.24em] text-[#f65b4a]">{{ role === 'host' ? 'Host lobby' : 'Room invite' }}</p>
          <h1 class="relative mt-2 text-4xl font-black uppercase tracking-[0.035em] sm:text-6xl">{{ title }}</h1>
          <p class="relative mt-4 max-w-2xl font-semibold leading-7 text-[#c9c0aa]">{{ actorCopy }}</p>
        </header>

        <div class="flex-1 p-6 sm:p-9">
          <section class="border border-[#8d8064]/45 bg-[#10140f]">
            <div class="flex items-start gap-4 border-b border-[#8d8064]/30 p-5 sm:p-6">
              <span class="grid size-11 shrink-0 place-items-center border border-[#f65b4a]/55 bg-[#2c1714] text-[#f65b4a]">
                <LoaderCircle v-if="connecting" :size="22" class="motion-safe:animate-spin motion-reduce:animate-none" />
                <Radio v-else :size="22" />
              </span>
              <div>
                <h2 class="text-lg font-black uppercase tracking-[0.08em]">{{ connecting ? 'Opening room' : 'Room connected' }}</h2>
                <p class="mt-2 font-semibold leading-6 text-[#b9c7a7]">
                  {{ role === 'host' ? 'Friends appear here as their connections become ready.' : (guestReady ? 'You are ready. Waiting for the host to start.' : 'Connecting directly to the host.') }}
                </p>
              </div>
            </div>

            <div v-if="role === 'host'" class="grid gap-px bg-[#8d8064]/25 sm:grid-cols-2">
              <article v-for="fighter in localFighters" :key="fighter.playerId" class="bg-[#0d100c] p-5">
                <div class="flex items-start justify-between gap-3">
                  <component :is="fighter.controls === 'gamepad' ? Gamepad2 : Keyboard" :size="22" class="text-[#f65b4a]" />
                  <button v-if="fighter.controls === 'gamepad'" type="button" :aria-label="`Remove Player ${fighter.playerNumber}`" class="grid size-8 place-items-center border border-[#8d8064]/40 text-[#b9c7a7] hover:text-[#f65b4a]" @click="emit('remove', fighter.playerId)"><X :size="15" /></button>
                </div>
                <p class="mt-4 font-black uppercase tracking-[0.08em]">Player {{ fighter.playerNumber }} · This computer</p>
                <p class="mt-2 text-sm font-bold" :class="fighter.connected ? 'text-[#9ccc82]' : 'text-[#ff9b72]'">{{ fighter.connected ? 'Ready' : 'Reconnect controller' }}</p>
              </article>
              <div class="grid min-h-36 place-items-center bg-[#0d100c] p-5 text-center text-[#8e9781]">
                <div><Gamepad2 :size="24" class="mx-auto" /><p class="mt-3 text-xs font-black uppercase tracking-[0.14em]">Press any controller button to add a fighter</p></div>
              </div>
            </div>

            <footer class="flex flex-col gap-4 border-t border-[#8d8064]/30 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
              <p v-if="error" role="alert" class="text-sm font-bold text-[#ff9b72]">{{ error }}</p>
              <p v-else class="text-sm font-bold text-[#b9c7a7]">{{ role === 'host' ? `${localFighters.length + peers.length} fighters in the room` : (guestReady ? 'Ready to fight' : 'Still connecting') }}</p>
              <button v-if="role === 'host'" type="button" class="arena-action arena-action-primary min-w-44" :disabled="!canStart" @click="emit('start')"><Play :size="18" fill="currentColor" /> Start Fight</button>
            </footer>
          </section>
        </div>
      </div>

      <aside class="border-t border-[#8d8064]/35 bg-[#0d100c] p-6 lg:border-l lg:border-t-0">
        <section class="border border-[#8d8064]/45 bg-black/20 p-4">
          <div class="flex items-center gap-2 text-xs font-black uppercase tracking-[0.16em] text-[#a89f89]"><Link2 :size="15" /> Room</div>
          <p class="mt-3 min-h-7 break-all font-mono text-xl font-black tracking-[0.08em] text-[#f4f0df]">{{ roomCode || 'Opening…' }}</p>
          <button v-if="role === 'host'" type="button" class="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 border border-[#8d8064]/45 text-xs font-black uppercase tracking-[0.12em] text-[#b9c7a7] disabled:text-[#716a5b]" :disabled="!roomCode" @click="copyInvite"><Copy :size="15" /> {{ copied ? 'Copied' : 'Copy Invite Link' }}</button>
        </section>
        <section class="mt-5 border border-[#8d8064]/35 p-4">
          <div class="flex items-center gap-2 text-xs font-black uppercase tracking-[0.16em] text-[#f65b4a]"><Users :size="16" /> Online fighters</div>
          <div v-if="peers.length === 0" class="mt-4 border border-dashed border-[#8d8064]/35 px-4 py-8 text-center text-sm font-semibold leading-6 text-[#928a77]">{{ role === 'host' ? 'Waiting for friends to join.' : 'Finding the host.' }}</div>
          <ul v-else class="mt-4 space-y-2">
            <li v-for="peer in peers" :key="peer.peerId" class="flex items-center justify-between gap-3 border border-[#8d8064]/30 px-3 py-3 text-sm font-bold">
              <span>{{ peer.role === 'host' ? 'Host' : `Player ${peer.playerId.split('-').at(-1)}` }}</span>
              <span :class="readyPeerIds.includes(peer.peerId) ? 'text-[#9ccc82]' : 'text-[#d5a66f]'">{{ readyPeerIds.includes(peer.peerId) ? 'Ready' : 'Connecting' }}</span>
            </li>
          </ul>
        </section>
        <button type="button" class="mt-8 inline-flex items-center gap-2 text-sm font-black uppercase tracking-[0.13em] text-[#b9c7a7] transition hover:text-[#f4f0df]" @click="emit('leave')"><ArrowLeft :size="17" /> Back Home</button>
      </aside>
    </section>
  </main>
</template>
