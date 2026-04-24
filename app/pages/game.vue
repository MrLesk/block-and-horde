<template>
  <main class="flex min-h-screen items-center justify-center px-6 py-8 text-[#f4f0df]">
    <ClientOnly>
      <section class="w-full max-w-4xl border border-[#f4f0df]/20 bg-[#151914] p-6">
        <div class="aspect-video border border-dashed border-[#f65b4a]/70 bg-[#0d100c]">
          <div class="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
            <p class="text-sm font-semibold uppercase tracking-[0.22em] text-[#b9c7a7]">
              Game shell
            </p>
            <h1 class="text-3xl font-black sm:text-5xl">
              Arena loading point
            </h1>
            <p class="max-w-md text-[#d9d0b8]">
              The playable match surface mounts here when the game runtime lands.
            </p>
          </div>
        </div>
      </section>
    </ClientOnly>
  </main>
</template>
