import { computed, ref, shallowRef } from 'vue'

import { browserGamepads, LocalPlayerRoster } from '~/game/runtime/local-roster'
import type { ClaimableControlId, LocalFighter } from '~/game/runtime/contracts'

import {
  ProtocolViolation,
  type ConnectionOutcome,
  type ControlEnvelope,
  type ControlMessageType,
  type PeerIdentity,
  type RoomIdentity,
  type RoomRole,
  type SignalingEnvelope,
} from './contracts'
import { DirectRoomSession } from './room-session'

interface GameHandlers {
  control: (peer: PeerIdentity, message: ControlEnvelope) => void
  peerLeft: (peerId: string) => void
  state: (peer: PeerIdentity, packet: ArrayBuffer) => void
}

const roster = new LocalPlayerRoster()
const identity = shallowRef<RoomIdentity | null>(null)
const peers = ref<PeerIdentity[]>([])
const readyPeerIds = ref<string[]>([])
const localFighters = ref<LocalFighter[]>(roster.fighters())
const roomPhase = ref<'connecting' | 'lobby' | 'running' | 'ended'>('connecting')
const connectionOutcome = ref<ConnectionOutcome | null>(null)
const error = ref('')
const roomEndedReason = ref('')
let session: DirectRoomSession | null = null
let handlers: GameHandlers | null = null
let pendingControls: Array<{ peer: PeerIdentity, message: ControlEnvelope }> = []
const pendingState = new Map<string, { peer: PeerIdentity, packet: ArrayBuffer }>()
let runningRequested = false
let connectionGeneration = 0
let reconnectTimer: ReturnType<typeof setTimeout> | null = null

export const onlineRoom = {
  identity,
  peers,
  readyPeerIds,
  localFighters,
  roomPhase,
  connectionOutcome,
  error,
  roomEndedReason,
  roomId: computed(() => identity.value?.roomId ?? ''),
  role: computed(() => identity.value?.role ?? null),
  allPeersReady: computed(() => peers.value.every(peer => readyPeerIds.value.includes(peer.peerId))),
  allLocalFightersConnected: computed(() => localFighters.value.every(fighter => fighter.connected)),

  connect(role: RoomRole, roomId: string | null): void {
    clearReconnect()
    if (session) {
      const current = identity.value
      if (current?.role === role && (roomId === null || current.roomId === roomId)) return
      this.leave()
    }
    resetRoomState()
    const generation = ++connectionGeneration
    const nextSession = new DirectRoomSession({
      role,
      roomId,
      browserSessionId: browserSessionId(),
      onRoom: nextIdentity => {
        identity.value = { ...nextIdentity }
        roomPhase.value = 'lobby'
      },
      onPeerAdded: addPeer,
      onPeerReady: peer => {
        if (!readyPeerIds.value.includes(peer.peerId)) readyPeerIds.value = [...readyPeerIds.value, peer.peerId]
        enterRunningIfReady()
      },
      onPeerLeft: peerId => {
        peers.value = peers.value.filter(peer => peer.peerId !== peerId)
        readyPeerIds.value = readyPeerIds.value.filter(id => id !== peerId)
        handlers?.peerLeft(peerId)
        enterRunningIfReady()
      },
      onControl: (peer, message) => {
        if (handlers) handlers.control(peer, message)
        else if (pendingControls.length < 64) pendingControls.push({ peer, message })
        else endOverloadedRoom()
      },
      onState: (peer, packet) => {
        if (handlers) handlers.state(peer, packet)
        else pendingState.set(peer.peerId, { peer, packet })
      },
      onOutcome: outcome => {
        if (session !== nextSession) return
        session = null
        connectionOutcome.value = outcome
      },
      onFailure: () => {
        if (session !== nextSession) return
        const current = identity.value
        session = null
        if (current?.role === 'host' && roomPhase.value === 'lobby') {
          error.value = 'Reconnecting the room.'
          reconnectTimer = setTimeout(() => {
            reconnectTimer = null
            if (generation === connectionGeneration && !session) onlineRoom.connect('host', current.roomId)
          }, 250)
        } else {
          error.value = 'The room connection ended.'
          if (roomPhase.value === 'running') roomPhase.value = 'ended'
        }
      },
      onLifecycle: applyLifecycle,
    })
    session = nextSession
    nextSession.connect()
  },

  pollLocalControls(): void {
    if (roster.refresh(browserGamepads())) localFighters.value = roster.fighters()
  },

  claimLocalControls(controls: ClaimableControlId): void {
    if (roster.claim(controls)) localFighters.value = roster.fighters()
  },

  removeLocalFighter(playerId: string): void {
    if (roster.remove(playerId)) localFighters.value = roster.fighters()
  },

  start(): void {
    requireSession().lock()
  },

  returnToLobby(): void {
    requireSession().returnToLobby()
  },

  sendControl(peerId: string, type: ControlMessageType, body?: Record<string, unknown>): void {
    requireSession().sendControl(peerId, type, body)
  },

  sendState(peerId: string, packet: ArrayBuffer): void {
    requireSession().sendState(peerId, packet)
  },

  bindGame(nextHandlers: GameHandlers): () => void {
    handlers = nextHandlers
    for (const pending of pendingControls.splice(0)) nextHandlers.control(pending.peer, pending.message)
    for (const pending of pendingState.values()) nextHandlers.state(pending.peer, pending.packet)
    pendingState.clear()
    return () => {
      if (handlers === nextHandlers) handlers = null
    }
  },

  leave(): void {
    connectionGeneration += 1
    clearReconnect()
    handlers = null
    session?.leave()
    session = null
    resetRoomState()
  },
}

function addPeer(peer: PeerIdentity): void {
  if (!peers.value.some(candidate => candidate.peerId === peer.peerId)) peers.value = [...peers.value, peer]
}

function applyLifecycle(message: SignalingEnvelope): void {
  if (message.type === 'room.phase') {
    const phase = message.body.phase as 'lobby' | 'running'
    runningRequested = phase === 'running'
    if (phase === 'lobby') roomPhase.value = 'lobby'
    else enterRunningIfReady()
  } else if (message.type === 'room.ended') {
    roomPhase.value = 'ended'
    roomEndedReason.value = message.body.reason as string
  } else if (message.type === 'room.hostRecovering') {
    error.value = 'The host is reconnecting.'
  } else if (message.type === 'room.hostPromoted') {
    error.value = ''
    const peerId = message.body.peerId as string
    peers.value = peers.value.map(peer => peer.peerId === peerId ? { ...peer, role: 'host' } : peer)
  }
}

function enterRunningIfReady(): void {
  if (!runningRequested || !identity.value) return
  const requiredPeers = identity.value.role === 'host'
    ? peers.value
    : peers.value.filter(peer => peer.role === 'host')
  if (requiredPeers.every(peer => readyPeerIds.value.includes(peer.peerId))) roomPhase.value = 'running'
}

function endOverloadedRoom(): void {
  const current = session
  session = null
  connectionGeneration += 1
  error.value = 'The room received more updates than this browser could process.'
  roomEndedReason.value = 'connection-problem'
  roomPhase.value = 'ended'
  current?.close()
}

function clearReconnect(): void {
  if (!reconnectTimer) return
  clearTimeout(reconnectTimer)
  reconnectTimer = null
}

function requireSession(): DirectRoomSession {
  if (!session) throw new ProtocolViolation('The room is not connected.')
  return session
}

function browserSessionId(): string {
  const key = 'block-and-horde-browser-session'
  const existing = sessionStorage.getItem(key)
  if (existing) return existing
  const created = crypto.randomUUID()
  sessionStorage.setItem(key, created)
  return created
}

function resetRoomState(): void {
  identity.value = null
  peers.value = []
  readyPeerIds.value = []
  roomPhase.value = 'connecting'
  connectionOutcome.value = null
  error.value = ''
  roomEndedReason.value = ''
  pendingControls = []
  pendingState.clear()
  runningRequested = false
}
