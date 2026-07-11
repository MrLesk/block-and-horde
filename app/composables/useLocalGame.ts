import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'

import { activateBrowserPresentation } from '~/game/runtime/browser'
import type {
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
  const phase = ref<'ready' | 'running'>('ready')
  const starting = ref(false)
  const error = ref('')
  const snapshot = shallowRef<GameplaySnapshot>()
  const allFightersConnected = computed(() => fighters.value.every(fighter => fighter.connected))
  let scanTimer: ReturnType<typeof setInterval> | undefined
  let session: LocalMatchSession | undefined
  let runner: LocalMatchRunner | undefined
  let disposed = false

  function scanControllers(): void {
    if (phase.value === 'ready' && roster.refresh(browserGamepads())) {
      fighters.value = roster.fighters()
    }
  }

  function removeFighter(playerId: string): void {
    if (roster.removeGamepad(playerId)) {
      fighters.value = roster.fighters()
    }
  }

  async function startMatch(): Promise<void> {
    if (starting.value || !allFightersConnected.value) {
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
      phase.value = 'running'
    } catch (cause) {
      cleanupMatch(true)
      if (!disposed) {
        error.value = cause instanceof Error ? cause.message : 'The fight could not start.'
      }
    } finally {
      starting.value = false
    }
  }

  function returnToReadyRoom(): void {
    cleanupMatch(true)
    snapshot.value = undefined
    phase.value = 'ready'
    scanControllers()
  }

  function setTouchControls(state: TouchControlsState): void {
    input.setTouch(state)
  }

  function switchWeapon(intent: Exclude<WeaponSwitchIntent, 'none'>): void {
    input.switchWeapon(intent)
  }

  onMounted(() => {
    scanControllers()
    scanTimer = setInterval(scanControllers, 100)
  })

  onBeforeUnmount(() => {
    disposed = true
    if (scanTimer) {
      clearInterval(scanTimer)
    }
    cleanupMatch(true)
  })

  function cleanupMatch(endAuthority: boolean): void {
    runner?.stop()
    runner = undefined
    if (endAuthority) {
      session?.end()
    }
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
    removeFighter,
    startMatch,
    returnToReadyRoom,
    setTouchControls,
    switchWeapon,
  }
}

function randomSeed(): bigint {
  return crypto.getRandomValues(new BigUint64Array(1))[0]!
}
