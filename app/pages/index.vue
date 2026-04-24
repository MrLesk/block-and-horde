<template>
  <main class="min-h-screen overflow-hidden px-5 py-5 text-[#f4f0df] sm:px-8 lg:px-12">
    <section class="relative mx-auto flex min-h-[calc(100vh-2.5rem)] w-full max-w-7xl flex-col gap-10">
      <div class="absolute inset-x-0 top-20 -z-10 mx-auto grid max-w-5xl grid-cols-10 border border-[#f4f0df]/10 opacity-55 lg:right-0 lg:left-auto lg:w-[44rem]">
        <div
          v-for="tile in 100"
          :key="tile"
          class="aspect-square border border-[#f4f0df]/5"
          :class="[
            tile === 45 || tile === 56 ? 'bg-[#f65b4a]/45' : '',
            tile % 11 === 0 || tile % 17 === 0 ? 'bg-[#2e3f2c]/85' : 'bg-[#151a13]/70',
          ]"
        />
      </div>

      <nav class="flex flex-wrap items-center justify-between gap-4 text-sm font-semibold uppercase tracking-[0.18em] text-[#b9c7a7]">
        <span>Block & Horde</span>
        <NuxtLink
          to="/lobby/host"
          class="border border-[#f4f0df]/30 bg-[#10130f]/80 px-3 py-2 text-[#f4f0df] transition hover:border-[#f65b4a] hover:text-[#f65b4a]"
        >
          Host
        </NuxtLink>
      </nav>

      <div class="grid flex-1 items-end gap-12 pb-8 lg:grid-cols-[minmax(0,1fr)_25rem]">
        <div class="max-w-4xl space-y-8">
          <p class="text-sm font-black uppercase tracking-[0.22em] text-[#f65b4a]">
            Two-player survival rooms
          </p>
          <h1 class="text-5xl font-black leading-[0.92] sm:text-7xl lg:text-8xl">
            Block & Horde
          </h1>
          <p class="max-w-2xl text-lg leading-8 text-[#d9d0b8] sm:text-xl">
            Host a room, invite one teammate, and hold the arena through wave after wave of zombies.
          </p>

          <div class="grid max-w-3xl gap-4 sm:grid-cols-2">
            <NuxtLink
              to="/lobby/host"
              class="group border border-[#f65b4a] bg-[#f65b4a] px-5 py-5 text-[#10130f] transition hover:bg-[#ff725f]"
            >
              <span class="block text-sm font-black uppercase tracking-[0.18em]">
                Host a room
              </span>
              <span class="mt-3 block text-base font-semibold leading-7">
                Create player 1, share an invite, or start solo.
              </span>
            </NuxtLink>

            <NuxtLink
              to="/invite/ember-27"
              class="group border border-[#f4f0df]/25 bg-[#151914]/90 px-5 py-5 text-[#f4f0df] transition hover:border-[#b9c7a7] hover:bg-[#1e271b]"
            >
              <span class="block text-sm font-black uppercase tracking-[0.18em] text-[#b9c7a7]">
                Join an invite
              </span>
              <span class="mt-3 block text-base font-semibold leading-7 text-[#d9d0b8]">
                Open a room link from your host and take player 2.
              </span>
            </NuxtLink>
          </div>
        </div>

        <aside class="border border-[#f4f0df]/20 bg-[#10130f]/85 p-5 shadow-2xl shadow-black/30">
          <p class="text-sm font-black uppercase tracking-[0.2em] text-[#b9c7a7]">
            Room shape
          </p>
          <dl class="mt-5 grid gap-4 text-sm">
            <div class="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-3 border-t border-[#f4f0df]/15 pt-4">
              <dt class="font-black uppercase tracking-[0.16em] text-[#f65b4a]">
                Player 1
              </dt>
              <dd class="leading-6 text-[#d9d0b8]">
                The host starts here.
              </dd>
            </div>
            <div class="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-3 border-t border-[#f4f0df]/15 pt-4">
              <dt class="font-black uppercase tracking-[0.16em] text-[#f65b4a]">
                Player 2
              </dt>
              <dd class="leading-6 text-[#d9d0b8]">
                A guest joins from the invite, or the host adds a same-keyboard partner.
              </dd>
            </div>
            <div class="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-3 border-t border-[#f4f0df]/15 pt-4">
              <dt class="font-black uppercase tracking-[0.16em] text-[#f65b4a]">
                Goal
              </dt>
              <dd class="leading-6 text-[#d9d0b8]">
                Survive longer, clear more waves, and keep each other standing.
              </dd>
            </div>
          </dl>
        </aside>
      </div>
    </section>
  </main>
</template>
