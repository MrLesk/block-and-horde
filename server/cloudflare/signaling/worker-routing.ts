import {
  ROOM_SIGNALING_BINDING,
  createRoomId,
  isRoomId,
} from './protocol'

export interface SignalingEnv {
  ROOM_SIGNALING?: DurableObjectNamespace
}

export function handleSignalingRequest(request: Request, env: SignalingEnv, url: URL): Response | Promise<Response> {
  if (request.method !== 'GET') {
    return new Response('Method Not Allowed', { status: 405 })
  }
  if (request.headers.get('Upgrade') !== 'websocket') {
    return new Response('Expected Upgrade: websocket', { status: 426 })
  }
  const binding = env[ROOM_SIGNALING_BINDING]
  if (!binding) {
    return new Response('Room signaling binding unavailable', { status: 500 })
  }

  const intent = url.searchParams.get('intent')
  if (intent !== 'create' && intent !== 'join') {
    return new Response('Invalid signaling intent', { status: 400 })
  }

  const requestedRoomId = url.searchParams.get('roomId')
  if (intent === 'create' && requestedRoomId) {
    return new Response('Room creation must not include a room id', { status: 400 })
  }
  if (intent === 'join' && !requestedRoomId) {
    return new Response('Room join requires a room id', { status: 400 })
  }

  const roomId = requestedRoomId ?? createRoomId()
  if (!isRoomId(roomId)) {
    return new Response('Invalid room id', { status: 400 })
  }

  url.searchParams.set('roomId', roomId)
  url.searchParams.set('intent', intent)

  const id = binding.idFromName(roomId)
  return binding.get(id).fetch(new Request(url, request))
}
