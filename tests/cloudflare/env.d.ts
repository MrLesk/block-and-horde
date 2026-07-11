declare module 'cloudflare:workers' {
  interface ProvidedEnv {
    SIGNALING_ROOMS: DurableObjectNamespace
    ASSETS?: Fetcher
    BLOCK_AND_HORDE_NUXT_DEV_ORIGIN?: string
  }
}
