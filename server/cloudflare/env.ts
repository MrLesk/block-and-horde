export interface CloudflareEnv {
  SIGNALING_ROOMS: DurableObjectNamespace
  ASSETS?: Fetcher
  BLOCK_AND_HORDE_NUXT_DEV_ORIGIN?: string
}

export type RoomPhase = 'lobby' | 'running'

export interface SocketAttachment {
  roomId: string
  admission: 'create' | 'join'
  role: 'pending' | 'host' | 'guest'
  peerId: string | null
  playerId: string | null
  browserSessionId: string | null
  rateWindowStartedAt: number
  rateCount: number
  recentMessageIds: string[]
}
