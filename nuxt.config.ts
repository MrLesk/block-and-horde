import tailwindcss from '@tailwindcss/vite'

const isLocalNuxtDevOrigin = process.env.BLOCK_AND_HORDE_NUXT_DEV_ORIGIN === '1'
const localDevPublicPort = Number(process.env.BLOCK_AND_HORDE_DEV_PORT ?? 8787)

export default defineNuxtConfig({
  compatibilityDate: '2026-04-24',
  devtools: { enabled: true },
  modules: ['@nuxt/eslint'],
  css: ['~/assets/css/main.css'],
  sourcemap: {
    client: false,
    server: false,
  },
  routeRules: {
    '/game': { ssr: false },
  },
  nitro: {
    entry: isLocalNuxtDevOrigin ? undefined : 'cloudflare/signaling/worker-entry.ts',
    preset: 'cloudflare_module',
    cloudflare: {
      deployConfig: true,
      nodeCompat: true,
      wrangler: {
        name: 'block-and-horde',
        durable_objects: {
          bindings: [
            {
              name: 'ROOM_SIGNALING',
              class_name: 'RoomSignalingDurableObject',
            },
          ],
        },
        migrations: [
          {
            tag: 'v1_room_signaling',
            new_sqlite_classes: ['RoomSignalingDurableObject'],
          },
        ],
        observability: {
          enabled: true,
        },
      },
    },
  },
  typescript: {
    strict: true,
  },
  vite: {
    plugins: [tailwindcss()],
    server: {
      hmr: {
        protocol: 'ws',
        host: '127.0.0.1',
        clientPort: localDevPublicPort,
      },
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
