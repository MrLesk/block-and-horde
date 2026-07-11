import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'

import { activateBrowserPresentation } from '~/game/runtime/browser'
import type { GameplaySnapshot, LocalFighter, WeaponSwitchIntent } from '~/game/runtime/contracts'
import { BrowserInputHub, type TouchControlsState } from '~/game/runtime/input'
import { browserGamepads } from '~/game/runtime/local-roster'
import { onlineRoom } from '~/game/online/browser-room'
import { OnlineGuestMatch, OnlineHostMatch, OnlineMatchRunner } from '~/game/online/online-match'

export function useOnlineGame() {
  const input = new BrowserInputHub()
  const snapshot = shallowRef<GameplaySnapshot>()
  const fighters = ref<LocalFighter[]>([])
  const error = ref('')
  const phase = computed(() => snapshot.value?.phase ?? 'running')
  const isHost = computed(() => onlineRoom.identity.value?.role === 'host')
  let hostMatch: OnlineHostMatch | null = null
  let guestMatch: OnlineGuestMatch | null = null
  let runner: OnlineMatchRunner | null = null
  let unbind: (() => void) | null = null
  let pollTimer: ReturnType<typeof setInterval> | null = null
  let keepRoom = false

  onMounted(async () => {
    const identity = onlineRoom.identity.value
    if (!identity || onlineRoom.roomPhase.value !== 'running') {
      error.value = 'This room is not ready to fight.'
      return
    }
    try {
      const canvas = document.querySelector<HTMLCanvasElement>('#block-and-horde-canvas')
      if (!canvas) throw new Error('The arena is not ready yet.')
      const runtime = await activateBrowserPresentation()
      input.attach(canvas)
      if (identity.role === 'host') {
        hostMatch = new OnlineHostMatch({
          runtime,
          identity,
          localFighters: onlineRoom.localFighters.value,
          peers: onlineRoom.peers.value,
          input,
          readGamepads: browserGamepads,
          sendControl: (peerId, type, body) => onlineRoom.sendControl(peerId, type, body),
          sendState: (peerId, packet) => onlineRoom.sendState(peerId, packet),
          onSnapshot: value => snapshot.value = value,
        }, randomSeed())
        fighters.value = hostMatch.fighters()
        unbind = onlineRoom.bindGame({
          state: (peer, packet) => hostMatch?.acceptGuestInput(peer, packet),
          control: () => {},
          peerLeft: peerId => hostMatch?.peerLeft(peerId),
        })
        runner = new OnlineMatchRunner(hostMatch)
      } else {
        const host = onlineRoom.peers.value.find(peer => peer.role === 'host')
        if (!host) throw new Error('The host is not connected.')
        const fighter = guestFighter(identity.playerId)
        fighters.value = [fighter]
        guestMatch = new OnlineGuestMatch({
          runtime,
          identity,
          host,
          fighter,
          input,
          readGamepads: browserGamepads,
          sendControl: (peerId, type, body) => onlineRoom.sendControl(peerId, type, body),
          sendState: (peerId, packet) => onlineRoom.sendState(peerId, packet),
          onSnapshot: value => snapshot.value = value,
        })
        unbind = onlineRoom.bindGame({
          state: (peer, packet) => {
            if (peer.peerId === host.peerId) guestMatch?.acceptSnapshot(packet)
          },
          control: (peer, message) => {
            if (peer.peerId === host.peerId) {
              guestMatch?.acceptControl(message)
              if (message.type === 'control.restart') runner?.start()
            }
          },
          peerLeft: peerId => {
            if (peerId === host.peerId) {
              stopForRoomEnd()
              void navigateTo('/room-ended')
            }
          },
        })
        runner = new OnlineMatchRunner(guestMatch)
      }
      runner.start()
      pollTimer = setInterval(pollPause, 100)
      document.addEventListener('visibilitychange', pauseWhenHidden)
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : 'The fight could not start.'
    }
  })

  watch(onlineRoom.roomPhase, value => {
    if (value === 'ended') {
      stopForRoomEnd()
      void navigateTo('/room-ended')
    }
    if (value === 'lobby') {
      keepRoom = true
      const identity = onlineRoom.identity.value
      void navigateTo(identity?.role === 'host' ? '/lobby/host' : `/invite/${identity?.roomId ?? ''}`)
    }
  })

  function pollPause(): void {
    if (isHost.value && hostMatch?.active() && input.consumePauseRequest(browserGamepads())) togglePause()
  }

  function stopForRoomEnd(): void {
    input.releaseHeldControls()
    runner?.stop()
  }

  function pauseWhenHidden(): void {
    if (document.visibilityState === 'hidden' && isHost.value && phase.value === 'running') pauseMatch()
  }

  function pauseMatch(): void {
    input.releaseHeldControls()
    hostMatch?.pause()
  }

  function resumeMatch(): void {
    input.releaseHeldControls()
    hostMatch?.resume()
  }

  function togglePause(): void {
    if (phase.value === 'running') pauseMatch()
    else if (phase.value === 'paused') resumeMatch()
  }

  function endFight(): void {
    input.releaseHeldControls()
    hostMatch?.finish()
  }

  function fightAgain(): void {
    input.releaseHeldControls()
    hostMatch?.restart()
    runner?.start()
  }

  function returnToReadyRoom(): void {
    if (!isHost.value) return
    keepRoom = true
    onlineRoom.returnToLobby()
  }

  function setTouchControls(state: TouchControlsState): void {
    input.setTouch(state)
  }

  function switchWeapon(intent: Exclude<WeaponSwitchIntent, 'none'>): void {
    input.switchWeapon(intent)
  }

  function requestTouchPause(): void {
    if (isHost.value) input.requestPause()
  }

  onBeforeUnmount(() => {
    if (pollTimer) clearInterval(pollTimer)
    document.removeEventListener('visibilitychange', pauseWhenHidden)
    runner?.stop()
    hostMatch?.dispose()
    guestMatch?.dispose()
    unbind?.()
    input.detach()
    if (!keepRoom) onlineRoom.leave()
  })

  return {
    error,
    fighters,
    isHost,
    phase,
    snapshot,
    pauseMatch,
    resumeMatch,
    endFight,
    fightAgain,
    returnToReadyRoom,
    setTouchControls,
    switchWeapon,
    requestTouchPause,
  }
}

function guestFighter(playerId: string): LocalFighter {
  const playerNumber = Number(playerId.split('-').at(-1)) || 1
  return {
    playerId,
    inputSourceId: 'online-guest-input',
    playerNumber,
    controls: 'keyboard-touch',
    connected: true,
  }
}

function randomSeed(): bigint {
  return crypto.getRandomValues(new BigUint64Array(1))[0]!
}
