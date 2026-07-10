<script setup lang="ts">
defineProps<{
  eyebrow: string
  title: string
  description: string
}>()
</script>

<template>
  <main class="grid min-h-screen place-items-center px-4 py-8 text-[#f4f0df]">
    <section class="w-full max-w-2xl border border-[#8d8064]/50 bg-[#0c100d]/90 p-8 shadow-2xl shadow-black/40">
      <p class="text-xs font-black uppercase tracking-[0.22em] text-[#f65b4a]">
        {{ eyebrow }}
      </p>
      <h1 class="mt-3 text-4xl font-black uppercase tracking-[0.06em] sm:text-5xl">
        {{ title }}
      </h1>
      <p class="mt-4 max-w-xl text-base font-semibold leading-7 text-[#d9d0b8]">
        {{ description }}
      </p>
      <NuxtLink
        to="/"
        class="mt-8 inline-flex border border-[#f65b4a] bg-[#211c16] px-4 py-3 text-sm font-black uppercase tracking-[0.12em] text-[#f65b4a] transition hover:bg-[#2c2118]"
      >
        Back Home
      </NuxtLink>
    </section>
  </main>
</template>
