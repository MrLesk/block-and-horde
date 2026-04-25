import nitroHandler from 'nitropack/presets/cloudflare/runtime/cloudflare-module'
import { SIGNALING_ENDPOINT_PATH } from './protocol'
import {
  type SignalingEnv,
  handleSignalingRequest,
} from './worker-routing'
export { RoomSignalingDurableObject } from './room-durable-object'

export default {
  async fetch(request: Request, env: SignalingEnv, context: ExecutionContext): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname === SIGNALING_ENDPOINT_PATH) {
      return handleSignalingRequest(request, env, url)
    }
    return nitroHandler.fetch(request, env, context)
  },
}
