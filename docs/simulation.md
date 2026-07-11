# Block & Horde Simulation

The Rust/WASM Bevy crate owns authoritative gameplay. Local matches run the
authority in the local browser; online matches run it in the host browser.
Guests never run a competing authority.

## Module Boundary

The crate exposes four public modules with one-way ownership:

| Module | Responsibility |
| --- | --- |
| `simulation` | Fixed-tick match state, rules, physics, collision, navigation, waves, and public gameplay contracts. |
| `presentation` | Bevy scene state derived from immutable snapshots and gameplay events. |
| `network` | Lightyear raw links, input receipt, snapshot publication, and channel constants. |
| `web` | The wasm-bindgen boundary used by the Nuxt browser shell. |

`simulation` never imports browser UI or Cloudflare code. `presentation` cannot
mutate simulation state. `network` transports public contracts and does not
decide gameplay. `web` translates browser calls without owning match state.

## Time And Determinism

The simulation runs at 60 fixed ticks per second. Host snapshots are emitted at
20 Hz, once every three simulation ticks. Rendering may run at any frame rate
without changing gameplay results.

Every run records one host-authored seed. Random choices derive from that seed
and explicit deterministic counters. Gameplay timers use integer ticks. Entity
IDs are stable public values allocated by host-owned counters and never depend
on Bevy entity values, hash-map order, render frames, wall-clock time, or ECS
iteration order.

Human-readable serialization represents public 64-bit seeds, IDs, ticks,
sequences, and scores as canonical decimal strings. Binary gameplay
serialization keeps them as native unsigned 64-bit integers.

Input is applied in monotonic sequence order per player. Stale or unauthorized
input is rejected before mutation. Tests can advance an exact number of ticks
and compare complete public snapshots and event streams.

`MatchAuthority` directly registers and removes fighters, starts, pauses,
resumes, ends, and restarts runs, queues authorized input, returns the current
snapshot, and drains pending output. `step_ticks` is the canonical clock API. A
call advances at most 120 exact ticks and atomically returns one `StepOutput`
containing every pending complete 20 Hz publication and ordered gameplay event
through those ticks. The Web boundary exposes the same value through `step()`
and exposes `drainOutput()` for lifecycle output that advances no ticks. Reading
a snapshot does not advance publication sequence or drain output.

Starting, ending, and removing the final fighter may emit lifecycle events.
These events remain pending until returned exactly once by `step()` or
`drainOutput()`. Restart preserves undrained publications and events from the
finished run, continues event IDs, and creates the new run without mixing its
authority state into the preserved snapshots. A rejected public command changes
neither authority state nor pending output.

## Authoritative State

The simulation owns:

- match ID, run seed, phase, tick, wave, score, and survival time
- Team Momentum credits, chain state, and milestone unlocks
- players, input acknowledgement, health, inventory, cooldowns, downed state,
  and revive state
- enemies, targeting, navigation, attacks, health, and wave membership
- projectiles, pickups, arena objects, placed objects, collision, and damage
- placement validation, build budget, destruction, explosions, and chain
  reactions
- gameplay snapshots and ordered gameplay events

Browser input devices, DOM state, cameras, sprites, audio, particles, WebRTC,
signaling, and Cloudflare storage are outside this state.

## Operational Budgets

The host enforces these deterministic work and payload budgets:

- 128 active or spawning enemies
- 1,024 active projectiles
- 256 active pickups
- 256 active player-built objects, still further limited by
  `min(24 × active fighters, 256)`
- 64 queued inputs per fighter
- 4 KiB per binary input packet and 2 MiB per binary snapshot packet
- 16 KiB per browser command
- 120 ticks per browser step call

These are operational budgets, not player admission limits. Registered players
are uncapped by the simulation protocol. A projectile action reserves its full
projectile count before firing; Scattergun therefore requires five free slots.
If capacity is insufficient, the action creates no projectile or event, spends
no ammunition, and starts no cooldown. A Spitter at projectile capacity also
creates nothing and starts no cooldown. A full pickup budget suppresses a new
drop without removing an existing pickup.

The supported 100-peer fixture with 100 fighters, 96 enemies, 1,024
projectiles, 256 pickups, and 256 player-built objects encodes one binary
snapshot to 69,254 bytes under the 2 MiB state-packet limit. This fixture is a
release validation target, not a player maximum. Admission remains uncapped;
larger rooms are best-effort and must still fit each complete snapshot inside
the packet limit.

Browser `StepOutput` has no hard byte ceiling: it is a local authority return,
not a network packet, and it must remain complete after the simulation advances.

## Public Gameplay Contracts

Rust definitions use `snake_case`. Serialized wire fields use explicit serde
renames to `camelCase`.

### `PlayerInput`

- `playerId`
- monotonic `sequence`
- movement vector
- aim vector
- fire state
- weapon-switch intent: `none`, `next`, `previous`, or one of the ten canonical
  weapon and tool IDs

The canonical IDs are `sidearm`, `scattergun`, `grenade`, `repeater`,
`barricade`, `volatileDrum`, `tripCharge`, `boltDriver`, `remoteCharge`, and
`breachLauncher`.

### `GameplaySnapshot`

- match ID, run seed, host tick, snapshot sequence, phase, and acknowledged
  input sequences
- wave, score, and survival time
- Team Momentum state and weapon definitions
- players, enemies, projectiles, pickups, and arena objects

Each player inventory contains all ten items in canonical ID order. Every item
directly exposes `unlocked`, `ammoOrUses`, `capacity`, and
`cooldownTicksRemaining`; unlimited values use `null`. Cooldowns remain attached
to their items when selection changes.

Projectile snapshots identify their direct projectile kind, optional owning
player and enemy, optional weapon ID, remaining lifetime, optional remaining
fuse, and whether they penetrate enemies. Trip and Remote Charge arena objects
expose their trigger kind and optional proximity radius directly.

Published weapon definitions include current effective cooldown, damage,
projectile count, speed and lifetime, explosion radius and knockback, trigger
radius, and enemy penetration wherever those values apply.

Arena objects directly expose their position, local half extents, orientation
step, optional Barricade endpoints, solid and destructible flags, current and
maximum health, player-built flag, owner player ID, and active or destroyed
status. Orientation step `0` faces east and each following step rotates 45
degrees counterclockwise.

### `GameplayEvent`

Event kinds cover weapon fire, damage, explosion, pickup, placement rejection,
structure destruction, enemy defeat, milestone unlock, wave transition, player
down, player revive, and match end.

### Canonical Enums

- `EnemyKind`: `zombie`, `runner`, `brute`, `spitter`
- `ArenaObjectKind`: `staticWall`, `entrance`, `spawnMarker`, `crate`,
  `arenaDrum`, `barricade`, `volatileDrum`, `tripCharge`, `remoteCharge`
- `PlacementRejectedReason`: `outOfBounds`, `overlap`, `actorBlocked`,
  `spawnFootprint`, `buildLimit`

`RunProgress` contains Momentum credits, chain count, last defeat tick, and
unlocked milestone IDs.

## Players, Damage, And Revives

Alive players move, aim, fire, switch equipment, collect eligible pickups, and
place objects. Direct weapon fire ignores friendly players. Authoritative
environmental explosions may damage players and enemies.

A downed player cannot move, fire, collect, or block enemies. An alive teammate
within 1.25 world units advances revive progress for 180 consecutive ticks.
An active enemy within 2.25 world units blocks the revive. Losing proximity,
removing or downing the reviver, changing the stable-ID-selected reviver, or
becoming blocked resets progress. Completion restores 35 health and clears
movement, fire, and knockback state. Spawning enemies do not block revives.

The match ends when every active player is down and no revive can complete.
The run result records score, wave reached, survival time, and enemy defeats.
Restart creates a new run seed and resets all run progress.

Removing a fighter clears every enemy target that references that player. If a
running or paused match has no registered fighters afterward, it ends
immediately with the `noPlayersRemaining` result. If downed fighters remain but
the removed fighter was the last alive fighter, revive progress resets and the
match ends immediately with `allPlayersDown`, including while paused.

## Weapons, Tools, And Pickups

Players start with unlimited Sidearm ammo, six Barricade uses, and three
Volatile Drum uses. Equipment that has not reached its Team Momentum milestone
cannot be selected or refilled.

When a weapon or tool unlocks, every active fighter receives its full defined
capacity. Scattergun spread uses a fixed ordered five-direction fan. Grenades
stop at the first solid and explode on tick 45. Bolt Driver projectiles damage
each crossed enemy at most once and stop at solids. Trip Charges arm on
placement and test active enemies in stable-ID order against a 1.25-unit
trigger radius. Remote Charge placement and detonation use rising fire edges;
detonation visits every active charge owned by the firing player in stable-ID
order, spends no use, and starts the normal cooldown. Breach Launcher rounds
explode on the first enemy or solid hit or at their 30-tick lifetime boundary.

Weapon and tool actions are tick-driven. A valid action spends ammo or a use and
starts its cooldown on the authoritative tick. A rejected placement spends
nothing and starts no cooldown.

Pickups only restore health, ammunition, or build uses for equipment already
unlocked by the team. Expanded Supplies increases eligible refill amounts by
50%. A pickup never grants an unlock.

## Placement And Build Budget

Barricades project ahead of the player. Quantized aim is the wall face normal;
the long edge spans perpendicular across aim. Orientation step `0` faces east
and the eight exact steps rotate counterclockwise. A projected endpoint snaps to
the nearest existing Barricade endpoint within 0.25 world units. Equal-distance
candidates use stable object ID, existing endpoint order, then projected
endpoint order. Connected snapped endpoints may touch without counting as
solid overlap, while material overlap remains invalid. Snapping does not expose
a gameplay grid.

Placement is rejected only for:

- overlap with the arena boundary
- overlap with a solid arena object
- overlap with an active actor
- overlap with the exact spawn footprint
- exhaustion of the player-built-object budget

The budget is `min(24 × active fighters, 256)`. Placement does not perform a
path-existence check. Build-limit rejection emits `buildLimit`; the player
interface presents `Build limit reached`.

Every active player-built Barricade, Volatile Drum, Trip Charge, and Remote
Charge counts against the same budget. Destroyed objects leave collision and
the active budget. Destroying a misplaced object does not refund a use.

## Collision, Navigation, And Structures

The simulation owns collision for players, enemies, projectiles, arena
boundaries, fixed structures, crates, and placed objects.

Projectile collision sweeps from the previous position through the next
position, including overlap at the segment start. The nearest hit wins; equal
hit distances use stable entity ID. A nearer solid object therefore blocks a
farther enemy on the same path.

Barricades block players, enemies, and projectiles. Players and enemies can
damage them. The reinforced-barricade milestone increases their maximum health
by 50%. Brutes apply twice normal structure damage; runners have no structure
bonus.

Enemy navigation caches one clearance grid for each role's body radius. All
role grids rebuild together only when blocking topology changes, such as
placement or destruction of a blocking object. Each enemy pursues an alive
player when its role-specific route exists. If no route exists, it attacks the
first blocking structure. Runners favor open routes. Spitters keep ranged
distance, attack visible players, and attack blocking structures when no player
shot is available.

The grid uses one-world-unit cells and four neighbors in north, east, south,
west tie order. A topology revision increments only after an active solid is
placed or destroyed. Target selection uses distance then stable player ID.
For each tick, topology revision, role clearance, and precise target position,
one reverse flow field is shared by every matching enemy. Flow sources are
selected from the deterministic radius-two neighborhood around the target and
are limited to unblocked cells with exact body-clear sight; no field performs
more than 25 target-sight checks. Blocked target cells are never traversable.
Route search follows decreasing distances in stable north, east, south, west
order. When no player route exists, the attempted
straight route selects the nearest destructible solid by hit distance and then
stable object ID; an enemy approaches and attacks that blocker.

Entrance and spawn-marker objects define spawning and placement exclusion but
do not become destructible defenses.

## Explosions And Destruction

An authoritative explosion records its source, tick, position, radius, damage,
knockback, owner player ID when attributable, and sorted affected stable IDs.
Damage events carry both the immediate source stable ID and attributable player
ID. Overpressure increases radius and knockback by 20% without changing damage.

Volatile Drums and arena drums block movement and can be detonated by any
attack. Explosions can damage players, enemies, structures, crates, and other
volatile objects. Secondary detonations are resolved deterministically in
stable-ID order, so a chain reaction produces the same event order on every
replay. Spitter attacks may detonate volatile objects.

Destroyed structures and crates stop blocking immediately on the destruction
tick. Presentation debris and effects are never simulation objects. Crate drops
remain host-authored pickups and cannot unlock equipment.

## Enemies And Waves

Wave 1 contains Zombies only. Runners enter on wave 2, Brutes on wave 3, and
Spitters on wave 4. Later waves increase enemy budget, health pressure, and
mixed-role density within authoritative enemy and body caps. The run has no boss
wave and never reaches a victory phase.

The wave budget is `min(4 + 2 x (wave - 1), 96)`. A 120-tick intermission begins
on the exact clear tick. Spawn-warning intervals start at 45 ticks and decrease
by two per wave to 15 ticks. Active and spawning enemies share an independent
operational safety cap of 128; spawning waits without consuming budget while
that cap is full. Enemy maximum
health scales by `min(100 + 5 x (wave - 1), 300)` percent with integer floor.
Only the first spawn guarantees Runner on wave 2, Brute on wave 3, and Spitter
on wave 4. Every other spawn, including wave 5 and later, uses capped weights
for roles introduced by that wave. Role selection uses only the run seed, wave
number, and wave-local spawn index; the global spawn counter and earlier wave
history cannot alter it.

Entrance choice, target tie-breaking, and navigation tie-breaking use explicit
deterministic counters and stable ordering. Mixed-role selection uses the
wave-local inputs defined above.
Spawning enemies cannot move, attack, or block revives until their activation
tick.

## Team Momentum

Enemy defeats grant base credits: Zombie 1, Runner 2, Spitter 3, and Brute 4.
A defeat within 180 ticks of the previous team defeat extends the chain. Every
five chained defeats adds one credit to each subsequent defeat, capped at a
four-credit chain bonus. Missing the window resets only the chain.

The simulation unlocks milestones at 12, 30, 55, 85, 125, 175, 240, 320, 400,
500, and 620 credits using the exact milestone table in
[gameplay.md](gameplay.md). Rapid Handling reduces cooldowns by 20% with a
minimum of one tick. Progress continues after the final milestone.

The chain bonus is `(chainCount - 1) / 5`, capped at four, so defeats one
through five have no bonus and defeat six receives one. An item unlock fills
that item to capacity. Reinforcement adds 50 base health to current and maximum
health on active Barricades and gives new Barricades 150 health. Expanded
Supplies uses integer floor for `amount x 3 / 2`. Overpressure uses integer
floor for player-attributable radius and knockback `x 6 / 5` and does not alter
damage. Rapid Handling uses integer floor for `baseCooldown x 4 / 5`, then
clamps to at least one tick. Remaining nonzero cooldowns receive the same
integer reduction on the unlock tick.

## Snapshot And Event Rules

Snapshots contain complete authoritative state needed by presentation and
guests. Events describe discrete results that must be presented once. A
snapshot never contains Bevy presentation entities, DOM state, connection
objects, or Cloudflare state.

Presentation interpolates snapshots. A guest layers local prediction on its own
movement, aim, and immediate fire-edge feedback only. It removes acknowledged
input sequences and reapplies the bounded unacknowledged remainder from the
newest host position. Prediction cannot add authoritative entities or outcomes.

Unknown fields, unknown enum values, invalid numbers, stale input sequences,
and sender/player mismatches are rejected before gameplay state changes.
