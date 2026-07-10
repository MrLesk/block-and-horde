interface DevWorkerEnv {
  BLOCK_AND_HORDE_NUXT_DEV_ORIGIN?: string
}

export default {
  fetch(request: Request, env: DevWorkerEnv): Response | Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname === '/api/signaling') {
      return Response.json({ outcome: 'signaling-unavailable' }, { status: 503 })
    }

    if (!env.BLOCK_AND_HORDE_NUXT_DEV_ORIGIN) {
      return new Response('Nuxt dev origin is not configured.', { status: 500 })
    }

    const target = new URL(url.pathname + url.search, env.BLOCK_AND_HORDE_NUXT_DEV_ORIGIN)
    return fetch(new Request(target, request))
  },
}
