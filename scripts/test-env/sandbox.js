const params = new URLSearchParams(location.search)
const seed = BigInt(params.get('seed') ?? '7')
const playerCount = Math.min(Math.max(Number(params.get('players') ?? '2') || 1, 1), 16)
const millisecondsPerTick = 1000 / 60

const runtime = await import('/game-runtime/block_and_horde_game.js')
await runtime.default()
runtime.setPresentationActive(true)
runtime.startPresentation()

const authority = runtime.createMatchAuthority(seed)
const playerIds = Array.from({ length: playerCount }, (_, index) => `player-${index + 1}`)
for (const [index, playerId] of playerIds.entries()) {
  authority.registerPlayer(JSON.stringify({ playerId, inputSourceId: `sandbox-input-${index + 1}` }))
}
runtime.setPresentationFocus('[]')
authority.start()

const canvas = document.querySelector('#block-and-horde-canvas')
const statusView = document.querySelector('#status')
const toolsView = document.querySelector('#tools')
const actionsView = document.querySelector('#actions')
const autoHealBox = document.querySelector('#auto-heal')

let latest = JSON.parse(authority.snapshot())
let phase = latest.phase
let wavesEnabled = false
let orientationSteps = 0
let accumulatedMilliseconds = 0
let previousFrameTime
let autoHealCountdown = 60

function accept(snapshot) {
  latest = snapshot
  phase = snapshot.phase
  renderStatus()
}

function forward(outputJson) {
  runtime.presentStepOutput(outputJson)
  const output = JSON.parse(outputJson)
  const publication = output.publications.at(-1)
  if (publication) {
    accept(publication)
  } else if (output.events.some(event => event.kind.type === 'matchEnd')) {
    refreshPresentation()
  }
}

function refreshPresentation() {
  const snapshotJson = authority.snapshot()
  runtime.presentSnapshot(snapshotJson)
  accept(JSON.parse(snapshotJson))
}

function dev(command) {
  const outcome = JSON.parse(authority.devCommand(JSON.stringify(command)))
  refreshPresentation()
  return outcome
}

function pause() {
  if (phase !== 'running') return
  authority.pause()
  accumulatedMilliseconds = 0
  refreshPresentation()
}

function resume() {
  if (phase !== 'paused') return
  authority.resume()
  accumulatedMilliseconds = 0
  refreshPresentation()
}

function restart() {
  if (phase === 'running' || phase === 'paused') authority.end()
  forward(authority.drainOutput())
  authority.restart()
  authority.start()
  accumulatedMilliseconds = 0
  dev({ type: 'setWaveSpawning', enabled: wavesEnabled })
  forward(authority.drainOutput())
}

function step(ticks) {
  forward(authority.step(ticks))
  return latest
}

function worldFromClient(clientX, clientY) {
  const bounds = canvas.getBoundingClientRect()
  const diagnostics = JSON.parse(runtime.presentationDiagnostics())
  const scale = diagnostics.cameraVerticalWorldSize / bounds.height
  return {
    x: diagnostics.cameraCenter.x + (clientX - bounds.left - bounds.width / 2) * scale,
    y: diagnostics.cameraCenter.y + (bounds.top + bounds.height / 2 - clientY) * scale,
  }
}

window.sandbox = {
  runtime,
  authority,
  dev,
  spawnEnemy: (kind, x, y) => dev({ type: 'spawnEnemy', kind, position: { x, y } }),
  place: (kind, x, y, steps = 0) => dev({ type: 'placeObject', kind, position: { x, y }, orientationSteps: steps }),
  movePlayer: (playerId, x, y) => dev({ type: 'movePlayer', playerId, position: { x, y } }),
  grantCredits: credits => dev({ type: 'grantCredits', credits }),
  heal: () => dev({ type: 'healPlayers' }),
  waves: (enabled) => {
    wavesEnabled = enabled
    renderActions()
    return dev({ type: 'setWaveSpawning', enabled })
  },
  pause,
  resume,
  restart,
  step,
  snapshot: () => JSON.parse(authority.snapshot()),
  focus: ids => runtime.setPresentationFocus(JSON.stringify(ids)),
}

const tools = [
  ...['zombie', 'runner', 'brute', 'spitter'].map(kind => ({
    label: kind[0].toUpperCase() + kind.slice(1),
    apply: at => window.sandbox.spawnEnemy(kind, at.x, at.y),
  })),
  {
    label: () => `Barricade ↻${orientationSteps}`,
    apply: at => window.sandbox.place('barricade', at.x, at.y, orientationSteps),
  },
  { label: 'Drum', apply: at => window.sandbox.place('volatileDrum', at.x, at.y) },
  { label: 'Trip charge', apply: at => window.sandbox.place('tripCharge', at.x, at.y) },
  { label: 'Remote charge', apply: at => window.sandbox.place('remoteCharge', at.x, at.y) },
  ...playerIds.map(playerId => ({
    label: `Move ${playerId.replace('player-', 'P')}`,
    apply: at => window.sandbox.movePlayer(playerId, at.x, at.y),
  })),
]
let armedTool = 0

function renderTools() {
  toolsView.replaceChildren(...tools.map((tool, index) => {
    const button = document.createElement('button')
    button.textContent = typeof tool.label === 'function' ? tool.label() : tool.label
    button.classList.toggle('armed', index === armedTool)
    button.addEventListener('click', () => {
      armedTool = index
      renderTools()
    })
    return button
  }))
}

function renderActions() {
  const actions = [
    [phase === 'paused' ? 'Resume' : 'Pause', () => (phase === 'paused' ? resume() : pause())],
    ['Restart', restart],
    ['+100 credits', () => window.sandbox.grantCredits(100)],
    ['Heal now', () => window.sandbox.heal()],
    [`Waves: ${wavesEnabled ? 'on' : 'off'}`, () => window.sandbox.waves(!wavesEnabled)],
  ]
  actionsView.replaceChildren(...actions.map(([label, run]) => {
    const button = document.createElement('button')
    button.textContent = label
    button.addEventListener('click', run)
    return button
  }))
}

function renderStatus() {
  const fighters = latest.players
    .map(player => `${player.playerId.replace('player-', 'P')} ${player.health}/${player.maximumHealth} ${player.status}`)
    .join(' · ')
  statusView.textContent = [
    `phase ${latest.phase} · tick ${latest.hostTick}`,
    `wave ${latest.wave.number} (${latest.wave.status}) · enemies ${latest.enemies.length}`,
    `credits ${latest.runProgress.momentumCredits} · score ${latest.score}`,
    fighters,
  ].join('\n')
  renderActions()
}

canvas.addEventListener('click', (event) => {
  if (phase !== 'running' && phase !== 'paused') return
  tools[armedTool].apply(worldFromClient(event.clientX, event.clientY))
})

window.addEventListener('keydown', (event) => {
  if (event.code === 'KeyR') {
    orientationSteps = (orientationSteps + 1) % 8
    renderTools()
  }
})

autoHealBox.addEventListener('change', () => {
  autoHealCountdown = 60
})

// A timer drives the clock instead of requestAnimationFrame, and each fire may
// catch up a full second, so the sandbox keeps near-real-time pace even inside
// embedded and automated browsers that suspend rAF and throttle timers to 1 Hz.
function frame() {
  const time = performance.now()
  if (previousFrameTime !== undefined && phase === 'running') {
    accumulatedMilliseconds = Math.min(
      accumulatedMilliseconds + (time - previousFrameTime),
      millisecondsPerTick * 60,
    )
    const ticks = Math.floor(accumulatedMilliseconds / millisecondsPerTick)
    accumulatedMilliseconds -= ticks * millisecondsPerTick
    if (ticks > 0) {
      forward(authority.step(ticks))
      autoHealCountdown -= ticks
      if (autoHealBox.checked && autoHealCountdown <= 0) {
        autoHealCountdown = 60
        dev({ type: 'healPlayers' })
      }
    }
  }
  previousFrameTime = time
}

dev({ type: 'setWaveSpawning', enabled: false })
forward(authority.drainOutput())
renderTools()
renderStatus()
setInterval(frame, millisecondsPerTick)
