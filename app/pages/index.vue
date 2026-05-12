<script setup lang="ts">
import { computed, ref } from 'vue'

const inviteText = ref('')
const invitePath = computed(() => {
  const value = inviteText.value.trim()

  if (!value) {
    return ''
  }

  try {
    const url = new URL(value)
    const inviteCode = url.pathname.split('/').filter(Boolean).at(-1)

    return inviteCode ? `/invite/${encodeURIComponent(inviteCode)}` : ''
  } catch {
    return `/invite/${encodeURIComponent(value)}`
  }
})

function joinInvite(): void {
  if (invitePath.value) {
    void navigateTo(invitePath.value)
  }
}
</script>

<template>
  <main class="min-h-screen overflow-hidden px-4 py-4 text-[#f4f0df] sm:px-8 lg:px-12">
    <section class="relative mx-auto flex min-h-[calc(100vh-2rem)] w-full max-w-7xl flex-col gap-6 border border-[#8d8064]/35 bg-[#0c100d]/80 p-4 shadow-2xl shadow-black/40 sm:p-7 lg:p-10">
      <div class="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(circle_at_20%_20%,rgba(246,91,74,0.2),transparent_19rem),radial-gradient(circle_at_82%_35%,rgba(185,199,167,0.12),transparent_22rem),linear-gradient(135deg,#10130f,#070907)]" />
      <div class="pointer-events-none absolute inset-0 opacity-[0.12] [background-image:linear-gradient(#f4f0df_1px,transparent_1px),linear-gradient(90deg,#f4f0df_1px,transparent_1px)] [background-size:2.2rem_2.2rem]" />

      <nav class="relative z-10 flex flex-wrap items-center justify-between gap-4 text-xs font-black uppercase tracking-[0.18em] text-[#b9c7a7]">
        <span>Block & Horde</span>
        <NuxtLink
          to="/lobby/host"
          class="border border-[#8d8064]/60 bg-[#11150f]/85 px-3 py-2 text-[#f4f0df] transition hover:border-[#f65b4a] hover:text-[#f65b4a]"
        >
          Host
        </NuxtLink>
      </nav>

      <div class="relative z-10 grid flex-1 items-center gap-8 lg:grid-cols-[minmax(0,1fr)_26rem]">
        <section class="max-w-4xl">
          <p class="mb-3 text-xs font-black uppercase tracking-[0.22em] text-[#f65b4a]">
            Chaotic survival rooms
          </p>
          <h1 class="bh-logo max-w-3xl text-6xl font-black uppercase leading-[0.82] sm:text-8xl lg:text-9xl" aria-label="Block and Horde">
            <span class="bh-logo-word bh-logo-word--bone" data-word="Block">Block</span>
            <span class="bh-logo-amp">&amp;</span>
            <span class="bh-logo-word bh-logo-word--red" data-word="Horde">Horde</span>
          </h1>
          <p class="mt-5 max-w-2xl text-lg font-semibold leading-8 text-[#d9d0b8] sm:text-xl">
            Host a room, invite everyone, and survive the horde together.
          </p>

          <div class="mt-6 grid max-w-2xl gap-3">
            <NuxtLink
              to="/game"
              class="group border border-[#ff7a66] bg-[#e64f3f] px-5 py-4 text-center text-[#fff3da] shadow-lg shadow-[#220907]/60 transition hover:bg-[#ff6757] sm:px-7"
            >
              <span class="block text-2xl font-black uppercase tracking-[0.08em]">
                Quick Play
              </span>
              <span class="mt-1 block text-sm font-bold text-[#fff7e8]">
                Jump into an open room
              </span>
            </NuxtLink>

            <div class="grid gap-3 sm:grid-cols-2">
              <NuxtLink
                to="/lobby/host"
                class="border border-[#8d8064]/75 bg-[#11150f]/90 px-5 py-4 text-center transition hover:border-[#f4f0df] hover:bg-[#171c14]"
              >
                <span class="block text-xl font-black uppercase tracking-[0.08em] text-[#f4f0df]">
                  Host a Room
                </span>
                <span class="mt-1 block text-sm font-semibold text-[#d9d0b8]">
                  Create a room and invite friends
                </span>
              </NuxtLink>

              <form
                class="border border-[#8d8064]/75 bg-[#11150f]/90 px-4 py-4"
                @submit.prevent="joinInvite"
              >
                <label for="invite-code" class="block text-xl font-black uppercase tracking-[0.08em] text-[#f4f0df]">
                  Join an Invite
                </label>
                <div class="mt-3 flex min-w-0 gap-2">
                  <input
                    id="invite-code"
                    v-model="inviteText"
                    type="text"
                    inputmode="text"
                    autocomplete="off"
                    placeholder="Room code or link"
                    class="min-w-0 flex-1 border border-[#8d8064]/55 bg-[#070907] px-3 py-2 text-sm font-bold text-[#f4f0df] outline-none transition placeholder:text-[#8d8064] focus:border-[#f65b4a]"
                  >
                  <button
                    type="submit"
                    :disabled="!invitePath"
                    class="border border-[#f65b4a] bg-[#211c16] px-3 py-2 text-sm font-black uppercase text-[#f65b4a] transition hover:bg-[#2c2118] disabled:cursor-not-allowed disabled:border-[#8d8064]/35 disabled:text-[#8d8064]"
                  >
                    Join
                  </button>
                </div>
              </form>
            </div>
          </div>
        </section>

        <aside class="grid gap-4">
          <div class="relative min-h-56 overflow-hidden border border-[#8d8064]/45 bg-[#11150f]/80 p-4">
            <div class="absolute inset-4 grid grid-cols-7 grid-rows-5 border border-[#f4f0df]/10">
              <span
                v-for="tile in 35"
                :key="tile"
                class="border border-[#f4f0df]/5"
                :class="tile % 9 === 0 ? 'bg-[#293421]/80' : tile === 18 ? 'bg-[#e64f3f]/35' : 'bg-[#171c14]/85'"
              />
            </div>
            <img
              src="/assets/game/v1/characters/player-host.png"
              alt=""
              class="absolute bottom-10 left-12 h-16 w-16 [image-rendering:auto]"
            >
            <img
              src="/assets/game/v1/characters/enemy-zombie.png"
              alt=""
              class="absolute top-10 right-16 h-14 w-14 opacity-90"
            >
            <img
              src="/assets/game/v1/characters/enemy-brute.png"
              alt=""
              class="absolute right-28 bottom-12 h-16 w-16 opacity-90"
            >
            <p class="relative z-10 text-xs font-black uppercase tracking-[0.18em] text-[#b9c7a7]">
              Hold the arena
            </p>
          </div>

          <div class="border border-[#8d8064]/50 bg-[#11150f]/90 p-5 shadow-xl shadow-black/30">
            <p class="text-sm font-black uppercase tracking-[0.18em] text-[#b9c7a7]">
              How rooms work
            </p>
            <dl class="mt-4 grid gap-4 text-sm">
              <div class="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-3 border-t border-[#8d8064]/35 pt-4">
                <dt class="font-black uppercase tracking-[0.12em] text-[#f65b4a]">
                  Host
                </dt>
                <dd class="leading-6 text-[#d9d0b8]">
                  Open the room and start the game.
                </dd>
              </div>
              <div class="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-3 border-t border-[#8d8064]/35 pt-4">
                <dt class="font-black uppercase tracking-[0.12em] text-[#f65b4a]">
                  Invite
                </dt>
                <dd class="leading-6 text-[#d9d0b8]">
                  Friends join as fighters from their own computers.
                </dd>
              </div>
              <div class="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-3 border-t border-[#8d8064]/35 pt-4">
                <dt class="font-black uppercase tracking-[0.12em] text-[#f65b4a]">
                  Goal
                </dt>
                <dd class="leading-6 text-[#d9d0b8]">
                  Survive longer, clear more waves, and keep each other standing.
                </dd>
              </div>
            </dl>
          </div>
        </aside>
      </div>
    </section>
  </main>
</template>

<style scoped>
.bh-logo {
  letter-spacing: 0.04em;
  text-shadow: 0 0.04em 0 #000, 0.035em 0.04em 0 #000;
}

.bh-logo-word {
  position: relative;
  display: block;
  width: fit-content;
  color: #e2d6bc;
}

.bh-logo-word::after {
  position: absolute;
  inset: 0;
  content: attr(data-word);
  color: transparent;
  background-image:
    radial-gradient(circle at 12% 22%, #000 0 0.12em, transparent 0.13em),
    radial-gradient(circle at 38% 66%, #000 0 0.1em, transparent 0.11em),
    radial-gradient(circle at 72% 34%, #000 0 0.08em, transparent 0.09em),
    radial-gradient(circle at 84% 78%, #000 0 0.14em, transparent 0.15em);
  background-clip: text;
  opacity: 0.38;
}

.bh-logo-word--red {
  color: #ce4237;
}

.bh-logo-amp {
  display: block;
  margin-block: -0.14em -0.08em;
  margin-left: 2.35em;
  color: #f1e2c5;
  font-size: 0.32em;
  line-height: 1;
}
</style>
