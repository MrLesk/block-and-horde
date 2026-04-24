# Block & Horde Simulation

The host browser owns the authoritative simulation. The simulation core is a
fixed-tick TypeScript module under `app/game/simulation/` and keeps gameplay
state separate from Pixi display objects, Vue component state, WebRTC messages,
and Cloudflare Worker room coordination.

## Boundary

The simulation owns canonical match state:

- match lifecycle, tick clock, score, wave number, and run result data
- players, enemies, arena objects, projectiles, and pickups as serializable data
- player input commands queued as data and applied on simulation ticks
- snapshots and gameplay events for renderers, physics integration, and network
  publication

The simulation does not mount UI, capture browser input, render Pixi objects,
run WebRTC, coordinate signaling, or execute Cloudflare Worker logic.

## Tick Model

The simulation runs at 60 fixed ticks per second. Runtime render frames provide
elapsed milliseconds to the simulation, and the core advances only when enough
time has accumulated for one or more fixed ticks. Paused, lobby, and ended
matches do not advance gameplay ticks.

## API Shape

`createGameSimulation(config)` initializes a `GameSimulationCore` for a match.
The core exposes explicit APIs to:

- `start()`, `pause()`, `resume()`, `end()`, and `reset()` the match lifecycle
- `queueCommand()` player input samples
- `step(elapsedMs)` by accumulated runtime time
- `stepTicks(count)` by exact ticks for deterministic host and test loops
- register and remove players, enemies, arena objects, projectiles, and pickups
- `inspect()` current simulation state, queued commands, and emitted events
- `snapshot()` serializable state for rendering and host-authored publication

The current core applies movement, aim, fire intent, selected weapon intent, and
entity registration/removal. Full weapon behavior, enemy waves, Rapier physics,
destruction, networking, signaling, and lobby UI are outside this boundary.
