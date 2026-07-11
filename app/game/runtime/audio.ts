import type { StepOutput, WeaponId } from './contracts'

interface AudioClip {
  volume: number
  play: () => Promise<void>
}

interface GestureTarget {
  addEventListener: (type: string, listener: EventListener, options?: AddEventListenerOptions) => void
}

type CreateAudio = (source: string) => AudioClip

const audioRoot = '/assets/game/v1/audio'

export class PresentationAudio {
  readonly #createAudio: CreateAudio
  #armed = false
  #enabled = false

  constructor(createAudio: CreateAudio = source => new Audio(source)) {
    this.#createAudio = createAudio
  }

  arm(target: GestureTarget): void {
    if (this.#armed) return
    this.#armed = true
    const enable = () => { this.#enabled = true }
    target.addEventListener('pointerdown', enable, { once: true, passive: true })
    target.addEventListener('keydown', enable, { once: true })
  }

  present(outputJson: string): void {
    if (!this.#enabled) return
    const output = JSON.parse(outputJson) as StepOutput
    for (const event of output.events) {
      const source = eventAudio(event.kind)
      if (source) this.#play(source)
    }
  }

  #play(source: string): void {
    const clip = this.#createAudio(`${audioRoot}/${source}.wav`)
    clip.volume = 0.42
    void clip.play().catch(() => {})
  }
}

export const presentationAudio = new PresentationAudio()

function eventAudio(kind: StepOutput['events'][number]['kind']): string | null {
  if (kind.type === 'weaponFire') return weaponAudio((kind.data as { weaponId: WeaponId }).weaponId)
  if (kind.type === 'damage') return 'hit'
  if (kind.type === 'explosion') return 'explosion'
  if (kind.type === 'pickup' || kind.type === 'milestoneUnlock') return 'pickup'
  if (kind.type === 'placementRejected' || kind.type === 'structureDestruction') return 'impact'
  if (kind.type === 'waveTransition') {
    return (kind.data as { status: string }).status === 'cleared' ? 'wave-clear' : 'wave-start'
  }
  if (kind.type === 'playerDown') return 'player-downed'
  if (kind.type === 'playerRevive') return 'revive'
  return null
}

function weaponAudio(weaponId: WeaponId): string {
  if (weaponId === 'scattergun' || weaponId === 'boltDriver') return 'weapon-scattergun'
  if (weaponId === 'grenade' || weaponId === 'breachLauncher') return 'weapon-grenade'
  if (weaponId === 'barricade' || weaponId === 'volatileDrum'
    || weaponId === 'tripCharge' || weaponId === 'remoteCharge') return 'impact'
  return 'weapon-sidearm'
}
