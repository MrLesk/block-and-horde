import { SIGNALING_ENDPOINT_PATH } from '../signaling/protocol'
import {
  type SignalingEnv,
  handleSignalingRequest,
} from '../signaling/worker-routing'
export { RoomSignalingDurableObject } from '../signaling/room-durable-object'

interface DevWorkerEnv extends SignalingEnv {
  BLOCK_AND_HORDE_NUXT_DEV_ORIGIN?: string
}

export default {
  fetch(request: Request, env: DevWorkerEnv): Response | Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname === SIGNALING_ENDPOINT_PATH) {
      return handleSignalingRequest(request, env, url)
    }

    if (!env.BLOCK_AND_HORDE_NUXT_DEV_ORIGIN) {
      return new Response('Nuxt dev origin is not configured.', { status: 500 })
    }

    const target = new URL(url.pathname + url.search, env.BLOCK_AND_HORDE_NUXT_DEV_ORIGIN)
    return fetch(new Request(target, request))
  },
}
