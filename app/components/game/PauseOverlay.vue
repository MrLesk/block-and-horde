<script setup lang="ts">
import { DoorOpen, Home, Play, Square } from 'lucide-vue-next'

withDefaults(defineProps<{ controls?: boolean }>(), { controls: true })

const emit = defineEmits<{
  resume: []
  end: []
}>()
</script>

<template>
  <div class="pointer-events-auto fixed inset-0 z-40 grid place-items-center bg-[#050605]/78 p-4 backdrop-blur-[2px]" role="dialog" aria-modal="true" aria-labelledby="pause-title">
    <section class="w-full max-w-md border border-[#8d8064]/70 bg-[#0b0e0b] shadow-2xl shadow-black/70">
      <header class="border-b border-[#8d8064]/35 p-6 sm:p-8">
        <p class="text-xs font-black uppercase tracking-[0.22em] text-[#f65b4a]">Fight paused</p>
        <h1 id="pause-title" class="mt-2 text-4xl font-black uppercase tracking-[0.04em]">Catch your breath</h1>
        <p class="mt-3 font-semibold leading-6 text-[#b9c7a7]">The arena is holding exactly where you left it.</p>
      </header>
      <div class="grid gap-3 p-6 sm:p-8">
        <button v-if="controls" type="button" class="arena-action arena-action-primary" autofocus @click="emit('resume')">
          <Play :size="18" fill="currentColor" /> Resume Fight
        </button>
        <button v-if="controls" type="button" class="arena-action" @click="emit('end')">
          <Square :size="17" /> End Fight
        </button>
        <NuxtLink to="/" class="arena-action">
          <Home :size="18" /> Back Home
        </NuxtLink>
        <p v-if="!controls" class="py-3 text-center text-sm font-bold text-[#b9c7a7]">Waiting for the host to continue.</p>
      </div>
      <footer class="flex items-center gap-2 border-t border-[#8d8064]/25 px-6 py-4 text-xs font-bold text-[#938a76] sm:px-8">
        <DoorOpen :size="15" /> {{ controls ? 'Escape or controller Start also resumes.' : 'The arena will continue for everyone together.' }}
      </footer>
    </section>
  </div>
</template>
