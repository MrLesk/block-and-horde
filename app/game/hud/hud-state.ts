import type {
  SimulationLifecycle,
  SimulationHealthIssue,
  SimulationHealthIssueKind,
  SimulationPlayerId,
  SimulationPlayerState,
  SimulationRunResult,
  SimulationSnapshot,
  SimulationWeaponKind,
} from '../simulation'

export type GameHudAction = 'start' | 'pause' | 'resume' | 'restart' | 'end'
export type GameHudActionTone = 'primary' | 'secondary' | 'danger'
export type GameHudFlowKind = 'lobby' | 'paused' | 'failure' | 'ended'
export type GameHudStatusTone = 'ready' | 'active' | 'paused' | 'danger' | 'ended'

export interface GameHudActionButton {
  action: GameHudAction
  label: string
  tone: GameHudActionTone
}

export interface GameHudStat {
  label: string
  value: string
}

export interface GameHudPlayerState {
  id: SimulationPlayerId
  label: string
  health: number
  maxHealth: number
  healthPercent: number
  statusLabel: string
  isDown: boolean
  isLocal: boolean
  weaponLabel: string
  ammoLabel: string
}

export interface GameHudEnemyPressureState {
  activeCount: number
  waveBudget: number
  remainingCount: number
  defeatedCount: number
  label: string
  detailLabel: string
}

export interface GameHudFlowPanel {
  kind: GameHudFlowKind
  badgeLabel: string
  title: string
  body: string
  actions: GameHudActionButton[]
  resultStats: GameHudStat[]
}

export interface GameHudRoomHealthState {
  visible: boolean
  tone: 'warning' | 'danger'
  title: string
  detail: string
}

export interface GameHudState {
  statusLabel: string
  statusTone: GameHudStatusTone
  waveLabel: string
  scoreLabel: string
  survivalTimeLabel: string
  enemyPressure: GameHudEnemyPressureState
  players: GameHudPlayerState[]
  localPlayer: GameHudPlayerState
  roomHealth: GameHudRoomHealthState
  topActions: GameHudActionButton[]
  flowPanel: GameHudFlowPanel | null
}

const playerLabels = {
  player1: 'Player 1',
  player2: 'Player 2',
} satisfies Record<SimulationPlayerId, string>

const weaponLabels = {
  pistol: 'Pistol',
  shotgun: 'Shotgun',
  grenade: 'Grenades',
} satisfies Record<SimulationWeaponKind, string>

export function buildGameHudState(
  snapshot: SimulationSnapshot,
  localPlayerId: SimulationPlayerId = 'player1',
): GameHudState {
  const allPlayersDown = snapshot.players.length > 0
    && snapshot.players.every(player => player.status === 'down')
  const flowPanel = buildFlowPanel(snapshot, allPlayersDown)
  const players = snapshot.players.map(player => playerHudState(player, localPlayerId))
  const localPlayer = players.find(player => player.id === localPlayerId)

  if (!localPlayer) {
    throw new Error(`HUD snapshot is missing ${playerLabels[localPlayerId]}.`)
  }

  return {
    statusLabel: statusLabel(snapshot.lifecycle, allPlayersDown),
    statusTone: statusTone(snapshot.lifecycle, allPlayersDown),
    waveLabel: `Wave ${snapshot.match.wave}`,
    scoreLabel: String(snapshot.match.score),
    survivalTimeLabel: formatTicks(survivalTicks(snapshot), snapshot.tickRate),
    enemyPressure: enemyPressure(snapshot),
    players,
    localPlayer,
    roomHealth: roomHealth(snapshot.health.issues),
    topActions: snapshot.lifecycle === 'running' && !allPlayersDown
      ? [{ action: 'pause', label: 'Pause', tone: 'secondary' }]
      : [],
    flowPanel,
  }
}

function roomHealth(issues: readonly SimulationHealthIssue[]): GameHudRoomHealthState {
  const issue = highestPriorityHealthIssue(issues)

  if (!issue) {
    return {
      visible: false,
      tone: 'warning',
      title: '',
      detail: '',
    }
  }

  return {
    visible: true,
    tone: issue.severity,
    ...roomHealthCopy(issue.kind),
  }
}

function highestPriorityHealthIssue(issues: readonly SimulationHealthIssue[]): SimulationHealthIssue | null {
  const visibleIssues = issues.filter(issue => issue.kind !== 'peer-budget-full')

  return visibleIssues.find(issue => issue.severity === 'danger') ?? visibleIssues[0] ?? null
}

function roomHealthCopy(kind: SimulationHealthIssueKind): Pick<GameHudRoomHealthState, 'title' | 'detail'> {
  switch (kind) {
    case 'slow-simulation':
      return {
        title: 'Host under pressure',
        detail: 'This browser is struggling to keep the room smooth.',
      }
    case 'slow-render':
      return {
        title: 'View running choppy',
        detail: 'The fight is still on, but this screen may feel less smooth.',
      }
    case 'crowded-arena':
    case 'enemy-budget-full':
      return {
        title: 'Arena is packed',
        detail: 'The room is holding back extra threats until space opens up.',
      }
    case 'projectile-budget-full':
      return {
        title: 'Too much fire at once',
        detail: 'Shots will resume as soon as the arena catches up.',
      }
    case 'debris-budget-full':
      return {
        title: 'Debris limit reached',
        detail: 'Broken pieces are being kept in check so the fight stays playable.',
      }
    case 'snapshot-budget-full':
      return {
        title: 'Room is overloaded',
        detail: 'The host is carrying too much at once, so play may feel rough.',
      }
    case 'peer-budget-full':
      return {
        title: 'Room is full',
        detail: 'This room supports the host and one teammate.',
      }
  }
}

function buildFlowPanel(snapshot: SimulationSnapshot, allPlayersDown: boolean): GameHudFlowPanel | null {
  if (snapshot.lifecycle === 'lobby') {
    return {
      kind: 'lobby',
      badgeLabel: 'Ready',
      title: 'Ready to fight',
      body: 'Start the run when everyone is ready.',
      actions: [{ action: 'start', label: 'Start run', tone: 'primary' }],
      resultStats: [],
    }
  }

  if (snapshot.lifecycle === 'paused') {
    return {
      kind: 'paused',
      badgeLabel: 'Paused',
      title: 'Paused',
      body: 'Take a breath, then get back into the arena.',
      actions: [
        { action: 'resume', label: 'Resume', tone: 'primary' },
        { action: 'restart', label: 'Restart', tone: 'secondary' },
        { action: 'end', label: 'End run', tone: 'danger' },
      ],
      resultStats: [],
    }
  }

  if (snapshot.lifecycle === 'ended') {
    const result = endedResult(snapshot.match.result)
    const failed = allPlayersDown

    return {
      kind: failed ? 'failure' : 'ended',
      badgeLabel: 'Run result',
      title: failed ? 'Everyone is down' : 'Run ended',
      body: failed ? 'Every active player is down.' : 'The run is recorded.',
      actions: [{ action: 'restart', label: 'Restart', tone: 'primary' }],
      resultStats: resultStats(result, snapshot.tickRate),
    }
  }

  if (allPlayersDown) {
    return {
      kind: 'failure',
      badgeLabel: 'Run ending',
      title: 'Everyone is down',
      body: 'Every active player is down.',
      actions: [],
      resultStats: [],
    }
  }

  return null
}

function playerHudState(player: SimulationPlayerState, localPlayerId: SimulationPlayerId): GameHudPlayerState {
  const weapon = player.weapons[player.currentWeapon]

  return {
    id: player.id,
    label: playerLabels[player.id],
    health: player.health,
    maxHealth: player.maxHealth,
    healthPercent: healthPercent(player),
    statusLabel: player.status === 'alive' ? 'Standing' : 'Down',
    isDown: player.status === 'down',
    isLocal: player.id === localPlayerId,
    weaponLabel: weaponLabels[player.currentWeapon],
    ammoLabel: weapon.ammo === null ? 'Unlimited' : String(weapon.ammo),
  }
}

function enemyPressure(snapshot: SimulationSnapshot): GameHudEnemyPressureState {
  const activeCount = snapshot.enemies.filter(enemy => enemy.status !== 'defeated').length
  const waveState = snapshot.match.waveState
  const remainingCount = Math.max(activeCount, waveState.budget - waveState.defeated)
  const defeatedCount = snapshot.match.enemyDefeatCount
  const threatWord = activeCount === 1 ? 'threat' : 'threats'

  return {
    activeCount,
    waveBudget: waveState.budget,
    remainingCount,
    defeatedCount,
    label: `${activeCount} ${threatWord}`,
    detailLabel: enemyPressureDetailLabel(snapshot.lifecycle, waveState.phase, remainingCount),
  }
}

function enemyPressureDetailLabel(
  lifecycle: SimulationLifecycle,
  wavePhase: SimulationSnapshot['match']['waveState']['phase'],
  remainingCount: number,
): string {
  if (lifecycle === 'lobby' || wavePhase === 'pending') {
    return 'Wave ready'
  }

  if (lifecycle === 'ended' || wavePhase === 'failed') {
    return 'Run over'
  }

  if (wavePhase === 'intermission') {
    return 'Next wave soon'
  }

  return `${remainingCount} left in wave`
}

function statusLabel(lifecycle: SimulationLifecycle, allPlayersDown: boolean): string {
  if (allPlayersDown && lifecycle === 'running') {
    return 'Everyone down'
  }

  switch (lifecycle) {
    case 'lobby':
      return 'Ready'
    case 'running':
      return 'Fighting'
    case 'paused':
      return 'Paused'
    case 'ended':
      return 'Run over'
  }
}

function statusTone(lifecycle: SimulationLifecycle, allPlayersDown: boolean): GameHudStatusTone {
  if (allPlayersDown && lifecycle === 'running') {
    return 'danger'
  }

  switch (lifecycle) {
    case 'lobby':
      return 'ready'
    case 'running':
      return 'active'
    case 'paused':
      return 'paused'
    case 'ended':
      return 'ended'
  }
}

function healthPercent(player: SimulationPlayerState): number {
  return Math.max(0, Math.min(100, Math.round((player.health / player.maxHealth) * 100)))
}

function survivalTicks(snapshot: SimulationSnapshot): number {
  if (snapshot.match.result) {
    return snapshot.match.result.survivalTicks
  }

  if (snapshot.match.startedAtTick === null) {
    return 0
  }

  return Math.max(0, snapshot.tick - snapshot.match.startedAtTick)
}

function resultStats(result: SimulationRunResult, tickRate: number): GameHudStat[] {
  return [
    { label: 'Score', value: String(result.score) },
    { label: 'Wave', value: String(result.waveReached) },
    { label: 'Time', value: formatTicks(result.survivalTicks, tickRate) },
    { label: 'Defeated', value: String(result.enemiesDefeated) },
  ]
}

function endedResult(result: SimulationRunResult | null): SimulationRunResult {
  if (!result) {
    throw new Error('Ended HUD snapshot is missing a run result.')
  }

  return result
}

export function formatTicks(ticks: number, tickRate: number): string {
  const totalSeconds = Math.floor(ticks / tickRate)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60

  return `${minutes}:${String(seconds).padStart(2, '0')}`
}
