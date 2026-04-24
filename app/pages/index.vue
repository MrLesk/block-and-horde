<template>
  <main class="min-h-screen px-6 py-8 text-[#f4f0df] sm:px-10">
    <section class="mx-auto flex min-h-[calc(100vh-4rem)] max-w-5xl flex-col justify-between gap-10">
      <nav class="flex items-center justify-between text-sm uppercase tracking-[0.18em] text-[#b9c7a7]">
        <span>Block & Horde</span>
        <NuxtLink
          to="/game"
          class="border border-[#f4f0df]/30 px-3 py-2 text-[#f4f0df] transition hover:border-[#f65b4a] hover:text-[#f65b4a]"
        >
          Play
        </NuxtLink>
      </nav>

      <div class="grid items-end gap-10 lg:grid-cols-[1.1fr_0.9fr]">
        <div class="space-y-7">
          <p class="text-sm font-semibold uppercase tracking-[0.22em] text-[#f65b4a]">
            Browser co-op arena
          </p>
          <h1 class="max-w-3xl text-5xl font-black leading-[0.95] sm:text-7xl">
            Hold the room together.
          </h1>
          <p class="max-w-xl text-lg leading-8 text-[#d9d0b8]">
            Host a match, invite friends, and survive waves in a fast top-down arena.
          </p>
        </div>

        <div class="grid aspect-square max-h-[26rem] grid-cols-8 grid-rows-8 border border-[#f4f0df]/20 bg-[#1c2118] shadow-2xl shadow-black/30">
          <div
            v-for="tile in 64"
            :key="tile"
            class="border border-[#f4f0df]/5"
            :class="tile % 9 === 0 || tile % 13 === 0 ? 'bg-[#2e3f2c]' : 'bg-[#161a14]'"
          />
        </div>
      </div>
    </section>
  </main>
</template>
