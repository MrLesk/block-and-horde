import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'

import { activateBrowserPresentation } from '~/game/runtime/browser'
import type {
  ClaimableControlId,
  GameplaySnapshot,
  LocalFighter,
  WeaponSwitchIntent,
} from '~/game/runtime/contracts'
import { BrowserInputHub, type TouchControlsState } from '~/game/runtime/input'
import { LocalMatchRunner, LocalMatchSession } from '~/game/runtime/local-match'
import { browserGamepads, LocalPlayerRoster } from '~/game/runtime/local-roster'

export function useLocalGame() {
  const roster = new LocalPlayerRoster()
  const input = new BrowserInputHub()
  const fighters = ref<LocalFighter[]>(roster.fighters())
  const starting = ref(false)
  const error = ref('')
  const snapshot = shallowRef<GameplaySnapshot>()
  const phase = computed<'ready' | 'running' | 'paused' | 'results'>(() => {
    const authoritativePhase = snapshot.value?.phase
    return authoritativePhase && authoritativePhase !== 'lobby'
      ? authoritativePhase
      : 'ready'
  })
  const allFightersConnected = computed(() => fighters.value.every(fighter => fighter.connected))
  let scanTimer: ReturnType<typeof setInterval> | undefined
  let session: LocalMatchSession | undefined
  let runner: LocalMatchRunner | undefined
  let disposed = false

  function pollControls(): void {
    if (phase.value === 'ready' && roster.refresh(browserGamepads())) {
      fighters.value = roster.fighters()
      return
    }
    if (session?.active() && input.consumePauseRequest(browserGamepads())) {
      togglePause()
    }
  }

  function claimControls(controls: ClaimableControlId): void {
    if (phase.value === 'ready' && roster.claim(controls)) {
      fighters.value = roster.fighters()
    }
  }

  function removeFighter(playerId: string): void {
    if (roster.remove(playerId)) {
      fighters.value = roster.fighters()
    }
  }

  async function startMatch(): Promise<void> {
    if (starting.value || fighters.value.length === 0 || !allFightersConnected.value) {
      return
    }
    starting.value = true
    error.value = ''
    try {
      const canvas = document.querySelector<HTMLCanvasElement>('#block-and-horde-canvas')
      if (!canvas) {
        throw new Error('The arena is not ready yet.')
      }
      const runtime = await activateBrowserPresentation()
      if (disposed) {
        return
      }
      input.attach(canvas)
      session = new LocalMatchSession({
        runtime,
        fighters: fighters.value,
        input,
        readGamepads: browserGamepads,
        onSnapshot: nextSnapshot => snapshot.value = nextSnapshot,
      })
      session.start(randomSeed())
      runner = new LocalMatchRunner(session)
      runner.start()
    } catch (cause) {
      cleanupMatch()
      if (!disposed) {
        error.value = cause instanceof Error ? cause.message : 'The fight could not start.'
      }
    } finally {
      starting.value = false
    }
  }

  function returnToReadyRoom(): void {
    cleanupMatch()
    snapshot.value = undefined
    pollControls()
  }

  function pauseMatch(): void {
    if (phase.value !== 'running') {
      return
    }
    input.releaseHeldControls()
    session?.pause()
  }

  function resumeMatch(): void {
    if (phase.value !== 'paused') {
      return
    }
    input.releaseHeldControls()
    session?.resume()
  }

  function togglePause(): void {
    if (phase.value === 'running') {
      pauseMatch()
    } else if (phase.value === 'paused') {
      resumeMatch()
    }
  }

  function endFight(): void {
    if (phase.value !== 'running' && phase.value !== 'paused') {
      return
    }
    input.releaseHeldControls()
    session?.finish()
  }

  function fightAgain(): void {
    if (phase.value !== 'results') {
      return
    }
    input.releaseHeldControls()
    session?.restart()
    runner?.start()
  }

  function setTouchControls(state: TouchControlsState): void {
    input.setTouch(state)
  }

  function switchWeapon(intent: Exclude<WeaponSwitchIntent, 'none'>): void {
    input.switchTouchWeapon(intent)
  }

  function requestTouchPause(): void {
    input.requestPause()
  }

  function pauseWhenHidden(): void {
    if (document.visibilityState === 'hidden' && phase.value === 'running') {
      pauseMatch()
    }
  }

  onMounted(() => {
    pollControls()
    scanTimer = setInterval(pollControls, 100)
    document.addEventListener('visibilitychange', pauseWhenHidden)
  })

  onBeforeUnmount(() => {
    disposed = true
    if (scanTimer) {
      clearInterval(scanTimer)
    }
    document.removeEventListener('visibilitychange', pauseWhenHidden)
    cleanupMatch()
  })

  function cleanupMatch(): void {
    runner?.stop()
    runner = undefined
    session?.dispose()
    session = undefined
    input.detach()
  }

  return {
    fighters,
    phase,
    starting,
    error,
    snapshot,
    allFightersConnected,
    claimControls,
    removeFighter,
    startMatch,
    returnToReadyRoom,
    pauseMatch,
    resumeMatch,
    endFight,
    fightAgain,
    setTouchControls,
    switchWeapon,
    requestTouchPause,
  }
}

function randomSeed(): bigint {
  return crypto.getRandomValues(new BigUint64Array(1))[0]!
}
