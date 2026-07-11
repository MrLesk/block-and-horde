import tailwindcss from '@tailwindcss/vite'

const isLocalNuxtDevOrigin = process.env.BLOCK_AND_HORDE_NUXT_DEV_ORIGIN === '1'
const localDevPublicPort = Number(process.env.BLOCK_AND_HORDE_DEV_PORT ?? 8787)

export default defineNuxtConfig({
  compatibilityDate: '2026-04-24',
  devtools: { enabled: true },
  ssr: false,
  experimental: {
    payloadExtraction: 'client',
  },
  modules: ['@nuxt/eslint'],
  css: ['~/assets/css/main.css'],
  sourcemap: {
    client: false,
    server: false,
  },
  nitro: {
    preset: 'static',
    prerender: {
      routes: ['/'],
    },
  },
  typescript: {
    strict: true,
  },
  vite: {
    plugins: [tailwindcss()],
    server: {
      hmr: isLocalNuxtDevOrigin ? {
        protocol: 'ws',
        host: '127.0.0.1',
        clientPort: localDevPublicPort,
      } : undefined,
    },
  },
  app: {
    head: {
      title: 'Block & Horde',
      htmlAttrs: {
        lang: 'en',
      },
      meta: [
        { charset: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        {
          name: 'description',
          content: 'Block & Horde is a browser-first cooperative arena game.',
        },
      ],
      link: [
        { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
      ],
    },
  },
})
