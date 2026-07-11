import type { CloudflareEnv } from './env'
import { isRoomId, randomToken } from './protocol'
export { RoomSignalingDurableObject } from './signaling-room'

const signalingPath = '/api/signaling'

export default {
  async fetch(request: Request, env: CloudflareEnv): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname !== signalingPath) {
      if (env.BLOCK_AND_HORDE_NUXT_DEV_ORIGIN) {
        const target = new URL(url.pathname + url.search, env.BLOCK_AND_HORDE_NUXT_DEV_ORIGIN)
        return markWorkerResponse(await fetch(new Request(target, request)))
      }
      return markWorkerResponse(
        await env.ASSETS?.fetch(request) ?? new Response('Not found.', { status: 404 }),
      )
    }
    if (request.method !== 'GET' || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return Response.json({ outcome: 'websocket-required' }, { status: 426 })
    }
    if ([...url.searchParams.keys()].some(key => key !== 'roomId')) {
      return Response.json({ outcome: 'invalid-request' }, { status: 400 })
    }
    const roomIds = url.searchParams.getAll('roomId')
    if (roomIds.length > 1) {
      return Response.json({ outcome: 'invalid-request' }, { status: 400 })
    }
    const requestedRoomId = roomIds[0] ?? null
    if (requestedRoomId !== null && !isRoomId(requestedRoomId)) {
      return Response.json({ outcome: 'invalid-room' }, { status: 400 })
    }
    const roomId = requestedRoomId ?? randomToken(16)
    const forwarded = new Request(`https://room.internal/connect`, {
      headers: {
        Upgrade: 'websocket',
        'x-block-and-horde-room-id': roomId,
        'x-block-and-horde-admission': requestedRoomId === null ? 'create' : 'join',
      },
    })
    return env.SIGNALING_ROOMS.getByName(roomId).fetch(forwarded)
  },
}

function markWorkerResponse(response: Response): Response {
  const marked = new Response(response.body, response)
  marked.headers.set('x-block-and-horde-worker', '1')
  return marked
}
