<script setup lang="ts">
import { AlertTriangle } from 'lucide-vue-next'

defineProps<{
  eyebrow: string
  title: string
  message: string
}>()
</script>

<template>
  <main class="grid min-h-screen place-items-center p-4 text-[#f4f0df] sm:p-8">
    <section class="w-full max-w-2xl overflow-hidden border border-[#8d8064]/65 bg-[#0a0d0a]/96 shadow-2xl shadow-black/60">
      <div class="h-2 bg-[repeating-linear-gradient(135deg,#f65b4a_0,#f65b4a_1rem,#17120f_1rem,#17120f_2rem)]" />
      <div class="p-6 sm:p-10">
        <span class="grid size-12 place-items-center border border-[#f65b4a]/60 bg-[#2c1714] text-[#f65b4a]"><AlertTriangle :size="24" /></span>
        <p class="mt-6 text-xs font-black uppercase tracking-[0.22em] text-[#f65b4a]">{{ eyebrow }}</p>
        <h1 class="mt-2 text-3xl font-black uppercase leading-tight tracking-[0.025em] sm:text-5xl">{{ title }}</h1>
        <p class="mt-4 max-w-xl text-base font-semibold leading-7 text-[#c9c0aa] sm:text-lg">{{ message }}</p>
        <div class="mt-8 grid gap-3 sm:grid-cols-2">
          <slot />
        </div>
      </div>
    </section>
  </main>
</template>
