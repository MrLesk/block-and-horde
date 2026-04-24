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

The current core applies movement, aim, fire intent, weapon switching, weapon
availability, ammo, cooldowns, projectile spawning, pickup collection, damage,
knockback, explosions, and entity registration/removal.

## Physics And Destruction

The simulation initializes Rapier 2D through an explicit asynchronous game
physics loader. The loader is called by the simulation creation path, so the WASM
module is not initialized by server-side module evaluation.

Rapier advances at the same 60 Hz fixed tick as the simulation. The host
simulation registers players, enemies, projectiles, walls, crates, barrels, and
gameplay-relevant debris as physics bodies and then copies body positions and
velocities back into serializable simulation state after each physics step.

Explosions are authoritative simulation events. They carry position, radius,
damage, knockback impulse, and affected entity ids so the host can publish and
render the outcome consistently. Knockback is stored on affected gameplay
entities and decays during fixed ticks.

Weapon firing is authoritative simulation behavior. Player input commands carry
movement, aim, fire state, and a weapon switch intent of `none`, `next`,
`previous`, `pistol`, `shotgun`, or `grenade`. The host simulation validates
those commands, applies the newest queued input on the next fixed tick, and then
fires only when the selected weapon is available, has ammo or unlimited ammo, and
has no cooldown remaining.

Players start with a pistol in their weapon inventory. Pistol ammo is unlimited
and represented as `null`. Shotgun ammo and grenade uses are finite numbers.
Weapon pickups grant unavailable limited weapons and add ammo or uses. Ammo
pickups refill limited weapons already held.

Crates and barrels transition from intact to destroyed in simulation state.
Destroyed crates can spawn gameplay-relevant dynamic debris, which remains in
the simulation and participates in physics. Purely cosmetic particles, gore, and
visual-only debris are renderer-owned effects and are not represented in
simulation state or authoritative snapshots.

Enemy waves, networking, signaling, and lobby UI are outside this boundary.
