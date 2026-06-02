# Block & Horde Simulation

The active game authority owns the authoritative simulation. The authority is
the Rust/WASM Bevy gameplay runtime loaded by the browser client. It keeps
gameplay state separate from presentation entities, Vue component state, WebRTC
messages, and Cloudflare Worker room coordination.

Offline local play creates the authority in the local browser. Online play
creates the authority in the host browser, and guests connect to it through the
host's input, snapshot, and event stream.

## Boundary

The simulation owns canonical match state:

- match lifecycle, tick clock, score, wave number, and run result data
- players, enemies, arena objects, projectiles, and pickups as serializable data
- player input commands queued as data and applied on simulation ticks
- snapshots and gameplay events for renderers, presentation effects, and network
  publication

The simulation does not mount UI, capture browser input, render game-scene
presentation entities, run WebRTC, coordinate signaling, or execute Cloudflare
Worker logic.
TypeScript does not reach into gameplay state directly; it submits commands and
consumes snapshots/events through the browser authority bridge.

Terrain floor tiles are presentation-only renderer objects. They are not
simulation entities, do not appear in authoritative snapshots, and do not affect
movement, collision, damage, pickups, wave spawning, or placement validation.
Bevy presentation also emits deterministic floor decals and visual wall-corner
sprites outside the simulation. Arena wall segments, entrances, spawn marker,
crates, barrels, player-placed walls, and player-placed barrels are rendered
from authoritative arena object snapshots, and presentation systems do not add,
remove, or mutate those gameplay objects.
Directional actors, projectiles, pickups, in-world player indicators, and
transient combat effects are also presentation output derived from
authoritative snapshots and gameplay events. They do not create players,
enemies, projectiles, pickups, arena objects, network messages, or simulation
events.

## Tick Model

The simulation runs at 60 fixed ticks per second. Runtime render frames provide
elapsed milliseconds to the simulation, and the core advances only when enough
time has accumulated for one or more fixed ticks. Paused, lobby, and ended
matches do not advance gameplay ticks.

## API Shape

The browser shell initializes a match authority through the Rust/WASM bridge. The
authority exposes explicit APIs to:

- `start()`, `pause()`, `resume()`, `end()`, and `reset()` the match lifecycle
- `queueCommand()` player input samples
- `step(elapsedMs)` by accumulated runtime time
- `stepTicks(count)` by exact ticks for deterministic host and test loops
- register and remove players, enemies, arena objects, projectiles, and pickups
- `inspect()` current simulation state, queued commands, and emitted events
- `snapshot()` serializable state for rendering and host-authored publication

The core applies movement, aim, fire intent, weapon switching, weapon
availability, ammo, cooldowns, projectile spawning, pickup collection, damage,
knockback, explosions, enemy targeting, contact attacks, wave spawning, wave
intermissions, authority-owned pickup spawning, cooperative revives, failure
state, and entity registration/removal.

Local UI and online host UI both use this bridge. Local play sends input to the
local authority and presents the returned snapshots/events. Online hosts do the
same locally and publish the returned snapshots/events to guests. Guests send
input commands and present host-authored snapshots/events; they do not run
authoritative gameplay.

## Performance Budgets And Diagnostics

The first playable room uses bounded host-browser budgets so gameplay state,
physics bodies, and network snapshots stay readable and playable on ordinary
browsers.

| Budget | Canonical limit | When the limit is reached |
| --- | ---: | --- |
| Fixed simulation rate | 60 ticks per second | The host continues fixed-step simulation and records tick pressure in room health diagnostics. |
| Average simulation tick cost | 6 ms | The HUD can warn that the host browser is under pressure. |
| Worst recent simulation tick cost | 12 ms | The HUD can show a stronger host-pressure warning. |
| Render frame rate | 50 frames per second minimum | The HUD can warn that the view is running choppy. |
| Active players | Unbounded by the room contract | Online joiners become combat players after choosing a supported input in the lobby; practical pressure is reported through diagnostics. |
| Remote peers | 100-peer diagnostic budget | Online rooms do not reject peers because this budget is reached; the host can surface pressure if the room becomes heavy. |
| Active enemies | 24 | Wave spawning waits until active enemies drop below the cap. |
| Dynamic gameplay bodies | 96 | Enemy and projectile spawning waits until body pressure drops. |
| Active projectiles | 96 | Weapon fire that would exceed the projectile budget waits instead of consuming ammo or cooldown. |
| Host room traffic cadence | Binary Lightyear raw-link flush cadence | Peer sessions track outbound gameplay publication pressure from host-authored gameplay packets. |
| Encoded gameplay payload size | 65,536 bytes | Peer sessions report outbound gameplay payload pressure in diagnostics. |

Simulation snapshots include a `health` object with recent tick duration,
render frame rate, dynamic body count, active enemy count, projectile count,
peer count, outbound gameplay traffic cadence, last outbound gameplay payload
size, and current health issues. Browser-created Bevy Lightyear rooms report
Bevy fixed-tick cost and binary raw-link traffic for the outbound gameplay
traffic fields. These metrics are diagnostics only; they do not make guests or
Cloudflare authoritative over gameplay.

Defeated enemies and collected pickups are removed from authoritative snapshots
after their gameplay event is emitted. Projectiles leave the simulation when
they collide or reach their lifetime. Cosmetic particles, flashes, pulses, and
break feedback remain renderer-owned and are not part of simulation state or
host snapshots.

## Physics And Destruction

The Rust/WASM Bevy gameplay runtime is loaded asynchronously through the
TypeScript authority bridge, so gameplay code is not initialized by server-side
module evaluation.

Bevy advances gameplay at the same 60 Hz fixed tick as the simulation. The game
authority owns player, enemy, projectile, wall, crate, and barrel movement and
collision in ECS state, then exposes the result as serializable snapshots and
gameplay events. Enemy projectile hitboxes cover the visible combat silhouette,
including arms and shoulders, so projectiles that visually cross an enemy count
as hits.

Explosions are authoritative simulation events. They carry position, radius,
damage, knockback impulse, and affected entity ids so the host can publish and
render the blast radius, impulse, and affected objects consistently. Knockback is
stored on affected gameplay entities and decays during fixed ticks.

Presentation systems may run local motion for effects that do not affect
gameplay. That motion reads authority snapshots/events in the same way it would
read snapshots/events from a remote host. It does not decide collisions, damage,
body state, pickups, waves, score, or match results.

Weapon firing is authoritative simulation behavior. Player input commands carry
movement, aim, fire state, and a weapon switch intent of `none`, `next`,
`previous`, `pistol`, `shotgun`, `grenade`, `wall`, or `barrel`. The game
authority validates those commands, applies the newest queued input on the next
fixed tick, and then fires or places only when the selected slot is available,
has ammo, uses, or unlimited ammo, and has no cooldown remaining.

Players start with a pistol in their weapon inventory. Pistol ammo is unlimited
and represented as `null`. Shotgun ammo, grenade uses, wall uses, and barrel
uses are finite numbers. Shotgun and grenade pickups grant unavailable limited
weapons and add ammo or uses. Ammo pickups refill shotgun and grenade resources
already held.

Wall and barrel slots are buildable placement slots in the weapon inventory.
Using a wall or barrel slot places the object directly in front of the player
instead of spawning a projectile. The authority validates arena bounds and
clearance against intact arena objects, alive players, and active or spawning
enemies before spending the use and applying cooldown. Valid wall placements
register solid wall arena objects. Valid barrel placements register solid barrel
arena objects that use the same damage and explosion behavior as other barrels.

Weapon projectiles have canonical projectile mass values in the game authority.
When a weapon fires, the authority derives projectile `knockbackImpulse` from
projectile mass, projectile speed, and a 2.2x arcade exaggeration multiplier.
Pistol rounds therefore produce a light shove, shotgun pellets produce stronger
per-pellet enemy knockback, and grenade projectiles use the same mass-derived
impulse as their explosion knockback.
Grenade projectiles are fuse-driven explosives: collisions with enemies or
arena objects bounce and damp their velocity, but do not detonate them. The
authority keeps wall-thrown grenades on the playable side of solid walls. The
grenade explodes only when its fuse/lifetime expires.

Crates and barrels transition from intact to destroyed in simulation state.
Destroyed crates spawn one pickup and emit destruction feedback, but they do not
create persistent arena-object fragments.
After the run has been active for 360 ticks, the authority evaluates timed
breakable prop spawns every 480 ticks. The spawn choice and candidate position
are deterministic from the match id and simulation tick. The authority registers
a new crate or barrel only when the active breakable prop cap has room and the
chosen open arena position avoids walls, entrances, the spawn marker, players,
and nearby enemies.
Destroyed barrels emit authoritative explosion and destruction events but do not
spawn persistent fragments. Barrel explosions defeat any active basic zombie
caught inside the blast; brutes and runners receive the normal scaled explosion
damage from the same event. Purely cosmetic particles, flashes, pulses, and
break feedback are renderer-owned effects and are not represented in simulation
state or authoritative snapshots.

Entrance and spawn markers are serializable arena objects for placement. They do
not block movement or take combat damage.

## Enemies And Waves

Enemy state is authoritative simulation data. Each enemy snapshot includes its
kind, status, wave number, spawn start tick, spawn activation tick, health,
movement speed, contact damage, contact radius, attack cooldown, score value,
knockback velocity, and current target player id. The renderer may use those
fields for presentation, but display objects do not choose targets, apply
damage, or advance waves.

Wave-created enemies enter snapshots with `spawning` status for 30 ticks before
they become active. Spawning enemies reserve wave pressure and active-cap budget,
but they do not select targets, move, apply contact attacks, or receive damage.
When the spawn activation tick is reached, the authority changes the enemy to
`active` and starts a 12-tick contact grace by setting its attack cooldown.

Each running tick, active enemies select the nearest alive player. Intact solid
arena objects do not make an alive player untargetable. Zombies, brutes, and
runners write fixed-tick movement into simulation state through deterministic
horde steering: direct pursuit is combined with bounded local separation from
active enemies inside a 1.1-unit radius. The
separation vector is capped at 0.85 of direction weight, so target pursuit
remains dominant even in dense groups.

Enemy steering also uses a 0.9-unit local lookahead with 0.4-unit solid-object
padding. When the chosen movement would clip an intact solid wall, crate, or
barrel, the steering adds a tangent slide and clearance bias around that object.
This is local collision-aware movement, not global pathfinding. The Bevy
gameplay tick resolves authoritative collision against players, walls, crates,
and barrels, then publishes the resulting positions in serializable state.

Enemy contact attacks are resolved after physics sync. A zombie moves at 1.45
units per second and deals 10 damage inside a 0.82-unit contact radius every 36
ticks. A brute moves at 1.15 units per second and deals 22 damage inside a
0.9-unit contact radius every 48 ticks. A runner moves at 2.35 units per second
and deals 8 damage inside a 0.74-unit contact radius every 30 ticks. Contact
attacks apply player knockback. Downed players are removed from active movement
and targeting and are not valid enemy targets.

Revives are authoritative simulation state on downed player snapshots. A downed
player records the current reviver player id, progress ticks, required ticks,
revive radius, combat block radius, and any active enemy currently blocking the
revive. An alive teammate must stay within 1.25 world units for 180 consecutive
ticks to complete the revive. Progress resets when proximity is lost, the
reviver is downed, or an active enemy is within 2.25 world units of the downed
player. Completed revives restore the player to alive with 35 health, capped by
max health, clear movement/firing/knockback intent, register the player in
physics again, and emit `player-revived`.

Wave state lives on `match.waveState` and is included in `inspect()` and
`snapshot()` output. It records the current wave, phase, budget, spawned count,
defeated count, active enemy cap, spawn cadence, next spawn tick, intermission
ticks remaining, entrance index, and entrance positions.

Wave 1 starts when the match starts. It has a budget of 6 enemies, an active cap
of 8 enemies, and a 50-tick entrance cadence. Each later wave adds 4 enemies,
increases the active cap by 2 every 2 waves up to 24, and reduces the entrance
cadence by 4 ticks until it reaches 20 ticks. Brutes start on wave 3, with every
fifth spawned enemy becoming a brute. The entrance cadence starts spawn warnings;
active threats appear after the 30-tick warning window.

A wave clears when its full budget has spawned and every enemy from that wave is
defeated. Clearing a wave awards `100 * wave` score and moves the wave state to
intermission. The first intermission lasts 240 ticks, each later intermission is
15 ticks shorter, and intermissions stop shrinking at 90 ticks. After
intermission, the next wave starts automatically. There is no final victory
condition.

Clearing a wave also registers one intermission pickup near the spawn marker.
Intermission pickups cycle through shotgun ammo, ammo refills, grenades, and
health. Every fifth defeated enemy registers an ammo or health pickup at the
enemy position, and destroyed crates register one crate pickup at the crate
position.

When every active player is down and no revive can complete, the simulation
marks the current wave failed and ends the match. The run result records the
score, wave reached, survival ticks, and enemy defeat count.

Networking, signaling, and lobby UI are outside this boundary.

## Browser Performance Checks

Manual browser profiling for a host room uses the built Cloudflare Worker
preview or a local Nuxt dev route:

1. Open `/game`, start the run from the HUD, and keep the browser devtools
   Performance panel recording for at least 60 seconds of active combat.
2. Confirm the game authority stays near 60 fixed ticks per second, render
   frames stay at or above 50 frames per second, and the HUD does not show a
   host-pressure warning during normal wave 1 and wave 2 play.
3. Destroy crates, fire shotgun and grenades repeatedly, and place walls and
   barrels; confirm active projectiles, arena objects, and dynamic bodies stay
   within the budgets in
   `snapshot().health.metrics`.
4. For a hosted room with invited fighters, confirm the host peer sessions report
   the connected peer count, bounded round-robin gameplay publication rate,
   bounded payload size, and recent message cadence. Browser-created rooms
   report binary Lightyear raw-link traffic rather than JSON host snapshots.
