<script setup lang="ts">
import { ArrowLeft, Copy, Gamepad2, Link2, Radio, Users } from 'lucide-vue-next'

const props = defineProps<{
  role: 'host' | 'guest'
  roomCode?: string
}>()

const title = computed(() => props.role === 'host' ? 'Gather your crew' : 'Ready to join?')
const eyebrow = computed(() => props.role === 'host' ? 'Host lobby' : 'Room invite')
const actorCopy = computed(() => props.role === 'host'
  ? 'This is where you will invite friends and start together when online rooms are available.'
  : 'This invite cannot open a fighter slot while online rooms are unavailable.')
</script>

<template>
  <main class="min-h-screen p-4 text-[#f4f0df] sm:p-8">
    <section class="mx-auto grid min-h-[calc(100vh-2rem)] w-full max-w-6xl overflow-hidden border border-[#8d8064]/55 bg-[#0a0d0a]/94 shadow-2xl shadow-black/50 lg:min-h-[calc(100vh-4rem)] lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div class="flex min-w-0 flex-col">
        <header class="relative overflow-hidden border-b border-[#8d8064]/35 p-6 sm:p-9">
          <div class="pointer-events-none absolute inset-y-0 right-0 w-2/5 opacity-20 [background-image:linear-gradient(135deg,transparent_35%,#f65b4a_35%,#f65b4a_37%,transparent_37%)] [background-size:1.5rem_1.5rem]" />
          <p class="relative text-xs font-black uppercase tracking-[0.24em] text-[#f65b4a]">{{ eyebrow }}</p>
          <h1 class="relative mt-2 text-4xl font-black uppercase tracking-[0.035em] sm:text-6xl">{{ title }}</h1>
          <p class="relative mt-4 max-w-2xl font-semibold leading-7 text-[#c9c0aa]">{{ actorCopy }}</p>
        </header>

        <div class="grid flex-1 place-items-center p-6 sm:p-10">
          <section class="w-full max-w-2xl border border-[#8d8064]/45 bg-[#10140f]">
            <div class="flex items-start gap-4 border-b border-[#8d8064]/30 p-5 sm:p-6">
              <span class="grid size-11 shrink-0 place-items-center border border-[#f65b4a]/55 bg-[#2c1714] text-[#f65b4a]"><Radio :size="22" /></span>
              <div>
                <h2 class="text-lg font-black uppercase tracking-[0.08em]">Online rooms are unavailable right now</h2>
                <p class="mt-2 font-semibold leading-6 text-[#b9c7a7]">You can still bring up to sixteen fighters together on this device.</p>
              </div>
            </div>
            <div class="grid gap-3 p-5 sm:grid-cols-2 sm:p-6">
              <NuxtLink to="/game" class="arena-action arena-action-primary"><Gamepad2 :size="18" /> Play Together Here</NuxtLink>
              <NuxtLink to="/" class="arena-action"><ArrowLeft :size="18" /> Back Home</NuxtLink>
            </div>
          </section>
        </div>
      </div>

      <aside class="border-t border-[#8d8064]/35 bg-[#0d100c] p-6 lg:border-t-0 lg:border-l">
        <section v-if="roomCode" class="border border-[#8d8064]/45 bg-black/20 p-4">
          <div class="flex items-center gap-2 text-xs font-black uppercase tracking-[0.16em] text-[#a89f89]"><Link2 :size="15" /> Room</div>
          <p class="mt-3 break-all font-mono text-xl font-black tracking-[0.08em] text-[#f4f0df]">{{ roomCode }}</p>
          <button type="button" class="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 border border-[#8d8064]/35 text-xs font-black uppercase tracking-[0.12em] text-[#716a5b]" disabled>
            <Copy :size="15" /> Invite link unavailable
          </button>
        </section>
        <section class="mt-5 border border-[#8d8064]/35 p-4">
          <div class="flex items-center gap-2 text-xs font-black uppercase tracking-[0.16em] text-[#f65b4a]"><Users :size="16" /> Fighters</div>
          <div class="mt-4 border border-dashed border-[#8d8064]/35 px-4 py-8 text-center text-sm font-semibold leading-6 text-[#928a77]">
            {{ role === 'host' ? 'No online fighter list is available.' : 'No online fighter slot is available.' }}
          </div>
        </section>
      </aside>
    </section>
  </main>
</template>
