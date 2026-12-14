# Block & Horde Business Requirements

This document is the complete entry point for what Block & Horde must deliver
to players and self-hosters. It defines product outcomes, functional behavior,
quality standards, business boundaries, and acceptance evidence. It does not
choose a programming language, renderer, framework, asset format, or network
library unless the player or operating model depends on that choice.

The [manifesto](../MANIFESTO.md) owns the durable product promise. The detailed
[gameplay rules](gameplay.md) own exact values and interactions. This document
makes those rules usable as an end-to-end acceptance contract and adds the
player-visible quality bar required for a complete implementation.

`Must` and `must not` are binding. `Should` describes a preferred outcome that
may be changed only with a recorded product decision.

## Requirement Classes

| Prefix | Class | Meaning |
| --- | --- | --- |
| `PO` | Player outcome | What a player can do, understand, or experience. |
| `OO` | Operator outcome | What a self-hoster can deploy, run, and support. |
| `QA` | Quality attribute | How well the product must behave or present itself. |
| `BB` | Business boundary | What the product intentionally does not become. |
| `IC` | Implementation constraint | A technical boundary required to protect a player or operating outcome. |

Automated tests, screenshots, and asset manifests are evidence. They are not
requirements by themselves and never override this document or the canonical
sources.

## Product Definition

- **PO-PROD-001:** Block & Horde must be a browser-first cooperative arena
  survival game about fighting an escalating horde while building improvised
  defenses during live combat.
- **PO-PROD-002:** The fighters must be the objective. The game must not ask
  players to protect a base, crystal, lane endpoint, or other external objective.
- **PO-PROD-003:** A run must use one continuous loop: join, fight, build,
  adapt, recover, fall, and restart.
- **PO-PROD-004:** Runs must continue through endless waves. There is no boss,
  final wave, or victory state.
- **PO-PROD-005:** The run must end when every active fighter is down and no
  revive can complete, when no fighters remain, or when a player deliberately
  ends the fight.
- **PO-PROD-006:** Players must be able to start locally or invite friends
  without an account or matchmaking queue.
- **PO-PROD-007:** Defenses must be placed freely in the live arena. They must
  have physical presence, take damage, affect movement and fire, and create
  consequences for poor placement.
- **PO-PROD-008:** Cooperation must emerge from readable weapons, threats,
  positioning, revives, and construction. The game must not assign fixed
  character classes.
- **PO-PROD-009:** Failure must lead back to another run quickly. Restarting
  must not require account flow, progression screens, or room recreation.
- **PO-PROD-010:** The product must have an original identity expressed through
  its own world, rules, shapes, motion, sound, interface, and language.

### Visual Promise

At normal combat zoom, Block & Horde must read as a clean top-down action scene
populated by screen-facing stick figures. The arena is viewed directly from
above, while each fighter and enemy shows a complete readable pose made from a
head, compact body, limbs, and held item. Arena geometry, actor outlines, and
surface marks remain crisp and stable. Movement comes from deliberate pose
changes and effects, not from wobbling or redrawing the scene.

## Actors

| Actor | Goal | What the actor already knows |
| --- | --- | --- |
| Local player group | Claim controls on one computer and survive together. | They are sharing one screen and choosing who controls each fighter. |
| Online host | Create a room, invite friends, optionally add local fighters, and start the run. | They own the room and decide when the lobby starts. |
| Online guest | Open an invite, join the lobby, and control one fighter. | They received a room invite and do not need network implementation details. |
| Self-hoster | Deploy and operate the website and room coordination on a Cloudflare account. | They can install the documented toolchain and authenticate Wrangler. |

There is no spectator, account administrator, matchmaking operator, or
authoritative gameplay-server actor.

## End-To-End Player Journeys

### Local Play

- **PO-FLOW-001:** Home must offer a direct path to a local ready room.
- **PO-FLOW-002:** The local ready room must start with no fighters and must
  show the available control types before anyone joins.
- **PO-FLOW-003:** Players must be able to claim, inspect, disconnect, reconnect,
  or remove control slots before the run starts.
- **PO-FLOW-004:** The run may start only when at least one fighter is active
  and every claimed control is connected.
- **PO-FLOW-005:** Starting must enter the arena with the claimed roster and
  the starting inventory defined in [Gameplay](gameplay.md#arsenal).
- **PO-FLOW-006:** A local player must be able to pause, resume, end the fight,
  return home, or return to the same ready room as defined by the current match
  state.
- **PO-FLOW-007:** Results must let the group fight again immediately, return
  to the ready room, or go home.

### Online Hosting

- **PO-FLOW-010:** A host must be able to create a room without an account.
- **PO-FLOW-011:** The host lobby must expose an invite that another browser
  can open directly.
- **PO-FLOW-012:** The host may claim local controls in the same room that
  online guests join.
- **PO-FLOW-013:** The host may start when at least one fighter is active.
  Friends may join during a run with the same invite.
- **PO-FLOW-014:** The lobby shows the ready count, optional name, invitation
  and main action. It must remain usable with hundreds of connected players.
- **PO-FLOW-015:** After results, `Fight Again` must restart with connected
  fighters on the existing room authority. `Ready Room` must return everyone
  to the lobby and reopen admission.

### Online Joining

- **PO-FLOW-020:** Opening a valid invite must lead a guest to the invite lobby
  without an account, installation, or matchmaking step.
- **PO-FLOW-021:** Each guest browser must control exactly one fighter.
- **PO-FLOW-022:** Players may join a running room. Difficulty increases on
  arrival and decreases at the next wave after someone leaves.
- **PO-FLOW-023:** If a direct game connection fails, try TURN when configured.
  Explain a connection problem in plain language if both attempts fail.
- **PO-FLOW-024:** `Try Again` must make a fresh connection attempt for the same
  room. `Back Home` must leave the failed attempt cleanly.

### Fight, Failure, And Restart

- **PO-FLOW-030:** The arena must remain the primary surface throughout active
  play. HUD, warnings, and effects must support the fight without replacing it.
- **PO-FLOW-031:** Players must be able to understand the current wave, their
  fighter, health, selected equipment, available ammo or uses, cooldown, Team
  Momentum, downed state, and revive progress while playing.
- **PO-FLOW-032:** Match-ending state must stop gameplay and produce one
  authoritative result for every connected view.
- **PO-FLOW-033:** Results must show the end reason, score, wave reached,
  survival time, and enemy defeats.
- **PO-FLOW-034:** A new run must reset run-scoped arena, inventory, cooldown,
  wave, score, Momentum, damage-mark, and effect state while retaining the
  applicable local or connected roster.

## Views And Player Language

- **PO-UI-001:** The supported player-facing views are home, local ready room,
  host lobby, invite lobby, arena, pause, results, room ended, and unsupported
  network.
- **PO-UI-002:** Views must use the player's language: hosting, joining,
  inviting friends, starting a match, surviving waves, weapons, build uses,
  and connection problems.
- **PO-UI-003:** Player-facing copy must not expose authority, ticks, codecs,
  peer connections, data channels, WebRTC, ICE, STUN, signaling, Workers, or
  Durable Objects.
- **PO-UI-004:** Primary actions must remain visible without requiring the
  player to understand internal room or simulation state.
- **PO-UI-005:** The unsupported-network view must use exactly:

  - heading: `This network can't connect to the room`
  - message: `Try another network, turn off a VPN, or play together on the same Wi-Fi.`
  - actions: `Try Again` and `Back Home`

## Players, Capacity, And Room Lifecycle

- **PO-ROOM-001:** Local play must support one through sixteen fighters in one
  browser.
- **PO-ROOM-002:** An online room must have one host browser and may have any
  number of guest browsers. The admission protocol must not impose a seat cap.
- **QA-CAP-001:** Release validation must prove one through sixteen local
  fighters, eight real browser clients in one room, and one hundred synthetic
  transport peers. These are support tests, not room limits.
- **PO-ROOM-003:** Each online guest controls one fighter. A host browser may
  also contribute local fighters.
- **PO-ROOM-004:** Players need no accounts or matchmaking. A broken connection
  can recover while its browser retains the room session.
- **PO-ROOM-005:** Losing signaling alone must not end a healthy match.
- **PO-ROOM-006:** If the creator leaves, an eligible remaining player must be
  able to continue the lobby under the same invite.
- **PO-ROOM-007:** A running or paused match must survive the coordinator
  leaving when signaling and a healthy replacement are available. Keep the
  surviving fighters, camp and wave progress. See [handoff](peer-world.md).
- **PO-ROOM-008:** Losing a guest during a running match must remove only that
  fighter while the remaining fighters continue.
- **PO-ROOM-009:** Removing the final fighter must end a running or paused run
  immediately and report that no players remained.
- **PO-ROOM-010:** An empty lobby must close cleanly.

## Controls

- **PO-CTRL-001:** A local control may drive exactly one fighter, and a fighter
  may have exactly one claimed local control.
- **PO-CTRL-002:** Four keyboard layouts, one mouse fighter, one touch fighter,
  and unclaimed gamepads must be available in any combination up to sixteen
  fighters.
- **PO-CTRL-003:** A gamepad joins when any button is pressed. A temporarily
  disconnected gamepad must retain its claimed slot until the same gamepad
  index returns or a player removes the slot.
- **PO-CTRL-004:** Removing a fighter must renumber the remaining local roster
  consistently and must require a released button before the removed gamepad
  can join again.

The keyboard layouts are binding:

| Layout | Move | Fire | Previous / next item |
| --- | --- | --- | --- |
| Keyboard 1 | W A S D | Left Shift | Q / E |
| Keyboard 2 | I J K L | H | U / O |
| Keyboard 3 | Arrow keys | Right Shift | Comma / Period |
| Keyboard 4 | Numpad 8 4 5 6 | Numpad 0 | Numpad 7 / Numpad 9 |

- **PO-CTRL-005:** A keyboard fighter moves in eight 45-degree directions and
  aims where it moves. Releasing movement retains the last valid aim.
- **PO-CTRL-006:** Keyboard 1 may select the ten canonical equipment IDs with
  number keys 1 through 0 in arsenal order.
- **PO-CTRL-007:** The mouse fighter aims at the cursor, fires with the left
  button, moves toward the cursor while the right button is held, and selects
  previous or next unlocked equipment with the wheel.
- **PO-CTRL-008:** A gamepad uses the left stick to move, right stick to aim,
  right trigger to fire, bumpers to change equipment, and Start to pause or
  resume.
- **PO-CTRL-009:** Touch uses one movement control, one aim-and-fire control,
  previous and next equipment controls, and a pause control.
- **PO-CTRL-010:** Keyboard and mouse players use Escape to pause or resume.
- **PO-CTRL-011:** An online guest may use Keyboard 1, mouse and cursor, or
  touch for its single fighter.
- **PO-CTRL-012:** Stick input must use a deadzone. Releasing keyboard, stick,
  or cursor aim must retain the last valid aim so fire and placement never use
  a zero direction.
- **QA-CTRL-001:** Movement, aim, selection, fire, placement, and pause feedback
  must feel immediate at the supported frame rate. Input acknowledgement must
  not depend on a visible interface transition.

## Pause And Results

- **PO-STATE-001:** Pause must be an authoritative match state. No simulation
  tick may advance while a match is paused.
- **PO-STATE-002:** Local play must pause when requested by Escape, controller
  Start, touch pause, or when the browser tab becomes hidden.
- **PO-STATE-003:** Returning to a hidden local fight must leave it paused until
  a player resumes.
- **PO-STATE-004:** Pause must offer resume, end fight, and home actions.
- **PO-STATE-005:** Deliberately ending a fight must produce the same results
  contract as other match ends.
- **PO-STATE-006:** `Fight Again` must create a new run, reset run-scoped state,
  preserve the applicable roster, and start immediately. Transport and local
  authority sequences follow their respective canonical session contracts.
- **PO-STATE-007:** The authoritative end reason must be `allPlayersDown`,
  `noPlayersRemaining`, or `hostEnded`, matching the roster and player action
  that ended the run.

## Arena And Combat

- **PO-ARENA-001:** Play must occur in one top-down arena with solid boundaries,
  enemy entrances, a spawn footprint, fixed structures, three breakable supply
  crates, and volatile arena objects.
- **PO-ARENA-002:** The three fixed crates must drop Health, Ammunition, and
  Build Uses respectively.
- **PO-ARENA-003:** Players must move and aim freely. Collision for actors,
  projectiles, structures, hazards, and explosions must be authored by the
  match authority.
- **PO-COMBAT-001:** Direct player weapon fire must never damage another player.
- **PO-COMBAT-002:** Environmental explosions may damage players, enemies,
  structures, crates, and volatile objects.
- **PO-COMBAT-003:** An alive fighter must revive a downed teammate by staying
  within 1.25 world units for 180 consecutive simulation ticks.
- **PO-COMBAT-004:** An active enemy within 2.25 world units of the downed
  fighter must block and reset the revive.
- **PO-COMBAT-005:** Leaving range, removing or downing the reviver, or changing
  the selected reviver must reset progress. Stable fighter order chooses one
  reviver when several qualify.
- **PO-COMBAT-006:** A completed revive must restore 35 health and clear
  movement, firing, and knockback intent.
- **PO-COMBAT-007:** A downed fighter must not move, fire, place, collect, block
  enemy pursuit, or revive another fighter.

## Arsenal, Tools, And Pickups

The public equipment order and names are binding:

| Order | ID | Player name | Role |
| ---: | --- | --- | --- |
| 1 | `sidearm` | Sidearm | Unlimited-ammo starting weapon. |
| 2 | `scattergun` | Scattergun | Close-range spread weapon. |
| 3 | `grenade` | Grenade | Thrown timed explosive. |
| 4 | `repeater` | Repeater | Sustained precision fire. |
| 5 | `barricade` | Barricade | Placeable blocking defense. |
| 6 | `volatileDrum` | Volatile Drum | Chain-reactive explosive obstacle. |
| 7 | `tripCharge` | Trip Charge | Triggered explosive hazard. |
| 8 | `boltDriver` | Bolt Driver | Heavy penetrating weapon. |
| 9 | `remoteCharge` | Remote Charge | Player-triggered explosive hazard. |
| 10 | `breachLauncher` | Breach Launcher | Launched area-breach explosive. |

- **PO-ITEM-001:** Every run must start with the Sidearm unlocked with unlimited
  ammo, six Barricade uses, and three Volatile Drum uses.
- **PO-ITEM-002:** Other items must unlock for the whole team through Team
  Momentum. Automated turrets must not be part of the arsenal.
- **PO-ITEM-003:** Previous and next selection must cycle through unlocked
  equipment only. Directly selecting a locked item must not select or unlock it.
- **PO-ITEM-004:** An equipment milestone must unlock that item at full capacity
  for every active fighter.
- **PO-ITEM-005:** The Scattergun must fire five deterministic pellets in a
  fixed close-range fan.
- **PO-ITEM-006:** A Grenade must travel until its 45-tick fuse ends. It must
  stop on the first solid surface, remain there, and then explode. Enemy contact
  must not shorten the fuse.
- **PO-ITEM-007:** The Repeater must fire one fast precision round per action.
- **PO-ITEM-008:** A Trip Charge must be non-solid, arm immediately, and explode
  when an active enemy comes within 1.25 world units.
- **PO-ITEM-009:** The Bolt Driver must hit each crossed enemy once and stop at
  the first solid object.
- **PO-ITEM-010:** A Remote Charge press with no owned active charge must place
  one and spend one use. After cooldown, a later distinct press must detonate
  every owned active charge in stable object order, start cooldown, and spend
  no extra use. Holding fire counts as one press until released.
- **PO-ITEM-011:** A Breach Launcher round must explode on the first enemy or
  solid-object impact, or when its 30-tick lifetime ends.
- **PO-ITEM-012:** Grenades, Trip Charges, Remote Charges, Breach Launcher
  rounds, and volatile objects must share one stable explosion and chain-
  reaction order.
- **PO-ITEM-013:** Pickups may restore health, ammo, or build uses only for
  eligible unlocked items. They must never unlock equipment or milestones.

## Live Construction

- **PO-BUILD-001:** Build tools must use normal selection and fire actions.
  There must be no separate construction screen or build phase.
- **PO-BUILD-002:** A Barricade preview must project ahead of the fighter. Aim
  defines its outward face normal in the nearest 45-degree direction, and its
  long edge spans across that direction.
- **PO-BUILD-003:** A projected endpoint must snap to the nearest existing
  Barricade endpoint within 0.25 world units. Equal candidates use stable object
  and endpoint order. Connected endpoints may touch, but wall material may not
  overlap.
- **PO-BUILD-004:** The arena must never expose a placement grid, navigation
  grid, lane, pad, or route overlay.
- **PO-BUILD-005:** Placement may be rejected only for arena-boundary overlap,
  solid-object overlap, active-actor overlap, exact spawn-footprint overlap, or
  the active player-built-object budget.
- **PO-BUILD-006:** Placement must not test whether a player or enemy route
  remains open.
- **PO-BUILD-007:** Rejection must spend no use and start no cooldown. A cap
  rejection must say `Build limit reached`.
- **PO-BUILD-008:** The shared active built-object budget must be
  `min(24 × active fighters, 256)`. Every active player-built object uses it.
- **PO-BUILD-009:** Barricades must block players, enemies, and projectiles and
  must be damageable by both sides. Destruction releases budget but refunds no
  use.
- **PO-BUILD-010:** Volatile Drums must block movement. Any attack may detonate
  one, and its explosion may hurt both sides and trigger other volatile objects.
- **PO-BUILD-011:** Trip Charges and Remote Charges must not block movement.
- **PO-BUILD-012:** When an enemy has no valid route for its body size, it must
  attack the first blocking structure instead of ignoring or passing through it.

## Enemies And Waves

| ID | Player-readable role |
| --- | --- |
| `zombie` | Baseline pursuing horde. |
| `runner` | Fast threat that exploits open routes. |
| `brute` | Slow, heavy threat that breaks structures. |
| `spitter` | Ranged threat that pressures open lines and blockers. |

- **PO-ENEMY-001:** A Zombie must pursue living fighters as the baseline enemy.
- **PO-ENEMY-002:** A Runner must close distance quickly through open routes and
  must have no structure-damage bonus.
- **PO-ENEMY-003:** A Brute must be slower and heavier and deal twice normal
  contact damage to structures.
- **PO-ENEMY-004:** A Spitter must prefer a range of 4 through 7.5 world units,
  back away inside the minimum, approach beyond the maximum, and fire within
  the band when it has an unobstructed shot.
- **PO-ENEMY-005:** A Spitter must shoot a visible fighter when possible and
  otherwise attack a blocking structure. Its projectile may damage or detonate
  the first structure or volatile object it reaches.
- **PO-WAVE-001:** Wave one must contain Zombies only. Runners enter on wave two,
  Brutes on wave three, and Spitters on wave four. Wave five and later use the
  complete introduced mix.
- **PO-WAVE-002:** The first spawn of waves two, three, and four must guarantee
  the newly introduced role.
- **PO-WAVE-003:** Other role choices must be deterministic from the run seed,
  wave number, and wave-local spawn index.
- **PO-WAVE-004:** Enemies must enter through readable warnings at arena
  entrances, target living fighters, and interact with player structures.
- **PO-WAVE-005:** A cleared wave must wait exactly 120 simulation ticks before
  the next wave continues.
- **PO-WAVE-006:** Wave budget must be `min(4 + 2 × (wave - 1), 96)`.
- **PO-WAVE-007:** The spawn-warning interval must begin at 45 ticks, fall by
  two ticks per wave, and stop falling at 15 ticks.
- **QA-CAP-002:** No more than 128 enemies may be active or spawning at once.
- **PO-WAVE-008:** Each wave must add 5% of base maximum health using integer
  floor, capped at 300% of base health.
- **PO-WAVE-009:** Waves must continue after every role and upgrade has appeared.

## Team Momentum

- **PO-MOM-001:** Team Momentum must be shared run progress.
- **PO-MOM-002:** Enemy defeats must award Zombie 1, Runner 2, Spitter 3, and
  Brute 4 credits.
- **PO-MOM-003:** A defeat within three seconds of the prior team defeat must
  extend the chain. Every five chained defeats must add one bonus credit to
  subsequent defeats, capped at four bonus credits.
- **PO-MOM-004:** Missing the three-second window must reset only the chain. It
  must not remove credits, items, or upgrades.

| Credits | Team milestone |
| ---: | --- |
| 12 | Scattergun |
| 30 | Grenade |
| 55 | Repeater |
| 85 | Trip Charge |
| 125 | Bolt Driver |
| 175 | Remote Charge |
| 240 | Breach Launcher |
| 320 | Reinforced Barricades: +50% maximum health |
| 400 | Expanded Supplies: +50% pickup refill |
| 500 | Overpressure: +20% explosion radius and knockback, no damage increase |
| 620 | Rapid Handling: -20% cooldowns, minimum 1 tick |

- **PO-MOM-005:** Milestones must unlock automatically and in order for the
  whole team. The run must remain endless after 620 credits.
- **PO-MOM-006:** Reinforced Barricades must add half of base Barricade health
  to maximum and current health while preserving damage already taken.
- **PO-MOM-007:** Expanded Supplies must multiply refill amounts by three and
  divide by two using integer floor.
- **PO-MOM-008:** Overpressure must apply the same integer rule to radius and
  knockback of player-attributable explosions and must not increase damage.
- **PO-MOM-009:** Rapid Handling must multiply base cooldowns by four and divide
  by five using integer floor, with a one-tick minimum, including cooldowns in
  progress when the milestone unlocks.

## Player-Visible Quality

Feature completeness is not presentation quality. The product passes this
section only through real gameplay at normal viewing scale. Source-sheet beauty,
asset counts, transparent pixels, manifest entries, and isolated screenshots
cannot replace that evidence.

### One Coherent Scene

- **QA-VIS-001:** Terrain, structures, actors, held equipment, projectiles,
  effects, damage marks, and interface must look like parts of one original
  clean-line, top-down visual system. Actors must use a simple stick-figure
  construction. Shape language, line treatment, color, material response,
  lighting, scale, and motion must not make any category look pasted in from a
  different asset set.
- **QA-VIS-002:** The arena must have a clear visual hierarchy: fighters and
  immediate threats first, interactable objects second, boundaries and routes
  third, decorative ground last.
- **QA-VIS-003:** Every gameplay-relevant object must be recognizable by shape
  and state at normal combat zoom without relying on a text label.
- **QA-VIS-004:** Decorative detail must not resemble a projectile, pickup,
  placement preview, hazard, enemy entrance, or player marker.
- **QA-VIS-005:** Repeated gameplay objects may share a design, but controlled
  variation in orientation, wear, timing, or secondary detail must prevent an
  obvious copy-and-paste field.
- **QA-VIS-006:** Outlines must remain crisp and stable in stillness and motion.
  Sketch wobble, animated line boil, jittered contours, noisy hand-drawn edges,
  and frame-to-frame changes that do not express gameplay motion fail review.

### Arena, Ground, And Boundaries

- **QA-MAP-001:** The arena must read as one continuous designed place with
  stable, clean geometry, not as a carpet of square images or a loose sketch.
  An internal tile system is allowed only when tile borders, seams, short
  repeating patterns, and wobbly boundary lines are not visible at normal zoom.
- **QA-MAP-002:** Ground variation must work at three scales: large composition
  and landmarks, medium paths, wear, or material changes, and small restrained
  cracks, stains, or surface detail.
- **QA-MAP-003:** Large-scale composition must give players stable landmarks
  for entrances, the spawn area, fixed structures, open fighting space, and
  defensible areas. Players must be able to describe where pressure is coming
  from without reading coordinates or a grid.
- **QA-MAP-004:** The arena edge must be obvious before contact. Enemy entrances
  must read as openings in that boundary, not accidental gaps in art.
- **QA-MAP-005:** The spawn footprint must be readable during placement without
  becoming a permanent visible construction grid.
- **QA-MAP-006:** Ground color and contrast must support blood, shadows,
  placement previews, projectiles, and fighters without making them disappear.
- **QA-MAP-007:** Terrain must remain visually coherent when the camera frames
  one fighter, a spread local group, or a dense full-arena scene.

### Actors And Motion

- **QA-ANIM-001:** Fighters, Zombies, Runners, Brutes, and Spitters must share a
  consistent stick-figure construction while each retains a stable combat-scale
  silhouette and a distinct motion character.
- **QA-ANIM-002:** Locomotion must match authoritative translation closely
  enough to avoid visible foot sliding, frozen poses moving across the floor,
  or animation speed that conflicts with movement speed.
- **QA-ANIM-003:** Aim and facing changes must be continuous or intentionally
  stepped. They must not flicker between directions when input or target
  direction is stable.
- **QA-ANIM-004:** Idle, movement, attack, damage, downed or defeat, and revive
  states must be visually distinct where that state applies.
- **QA-ANIM-005:** Attack motion and effects must align with the held item,
  firing direction, authoritative event time, projectile origin, and impact.
- **QA-ANIM-006:** Animation may add anticipation, follow-through, recoil,
  stagger, secondary movement, and personality, but it must never delay or
  decide authoritative gameplay.
- **QA-ANIM-007:** State transitions must not pop, teleport, change scale, or
  swap registration points unless the authoritative state itself teleports or
  changes scale.
- **QA-ANIM-008:** Repeated actors must not move in perfect visual lockstep.
  Safe phase, pose, and secondary-motion variation must preserve horde life
  without changing gameplay timing.
- **QA-ANIM-009:** Limbs, heads, held items, and effects must keep stable
  attachment and registration points through every pose. Animation must create
  motion through controlled pose changes, not unstable redrawing of outlines.

### Arsenal, Defenses, And Combat Impact

- **QA-COMBAT-001:** All ten equipment items must have distinct held, pickup,
  projectile, preview, placed, or trigger silhouettes as applicable.
- **QA-COMBAT-002:** Each weapon must have a recognizable visual and audio
  response for its role. The response must make rate, spread, penetration,
  launch, impact, or explosive reach understandable during play.
- **QA-COMBAT-003:** Damage must produce a short bounded response on the affected
  entity. The response must not hide the next threat or imply damage that the
  authority did not confirm.
- **QA-COMBAT-004:** Explosions must show their authoritative center and reach,
  affected directions, and chain order with a brief core, ring, sparks, smoke,
  or equivalent treatment from the chosen visual system.
- **QA-COMBAT-005:** Explosion, muzzle, impact, destruction, pickup, unlock,
  wave, down, and revive effects must have bounded lifetimes and density.
  Frequent events must not turn the arena into a persistent opaque layer.
- **QA-COMBAT-006:** Barricade endpoints, facing, damage, reinforcement, and
  destruction state must be readable. Volatile objects must remain distinct
  from supply crates and from each other.
- **QA-COMBAT-007:** A valid, snapped, blocked, spawn-blocked, and build-limit
  placement must be distinguishable before the player commits the action.

### Blood, Scorch, And Battle History

- **QA-MARK-001:** Blood and surface damage must be caused by authoritative
  damage, defeat, explosion, or destruction events. Marks are presentation-only
  and must never affect collision, navigation, placement, damage, or networking.
- **QA-MARK-002:** Blood must read as contact with the arena surface. It must not
  look like a floating sprite, hard-edged square decal, uniform red circle, or
  unrelated image placed under an actor.
- **QA-MARK-003:** Marks must vary in outline, scale, orientation, opacity,
  droplets, and secondary detail within one art system. Repeated identical
  stamps in the same viewport fail this requirement.
- **QA-MARK-004:** Position and shape should reflect the source and direction of
  the event when that information exists. A projectile hit, close attack,
  defeat, and explosion must not all leave the same mark.
- **QA-MARK-005:** Marks may build a readable history of the current run, but
  they must be capped, combined, faded, or culled so they do not reduce
  performance or hide actors, pickups, hazards, placement previews, or routes.
- **QA-MARK-006:** Blood, scorch, and debris effects must use correct depth.
  Surface marks stay behind actors and world-space controls; transient debris
  may pass above them briefly and then clear.
- **QA-MARK-007:** A new run must clear the prior run's blood, scorch, corpses,
  fragments, and other run-scoped battle history.
- **QA-MARK-008:** Persistent visual marks must remain cosmetic. Persistent
  gameplay debris that changes movement or collision is not allowed.

### Camera And Dense Combat

- **PO-CAM-001:** The camera must be top-down, screen aligned, and must not
  rotate during play.
- **PO-CAM-002:** Local play must frame every fighter controlled by that browser
  and expand as they spread out.
- **PO-CAM-003:** An online guest must frame its own fighter. An online host must
  frame host-local fighters, or show an arena overview when it has none.
- **QA-CAM-001:** Camera motion must be stable and predictable. Routine fire
  must not shake the view. Heavy impact, nearby explosions, or a player-down
  event may add one brief proportional impulse with fast recovery.
- **QA-DENSE-001:** A player must be able to find every local fighter, recognize
  enemy roles, see nearby hazards, and read the intended attack direction in a
  supported dense-horde scene.
- **QA-DENSE-002:** Effects, health markers, identity markers, shadows, and HUD
  must use a clear priority order. Low-priority decoration must yield first as
  density grows.
- **QA-DENSE-003:** Culling, batching, reduced secondary motion, or simplified
  distant detail may protect performance, but must not remove authoritative
  threats, player identity, active hazards, placement feedback, or revive state.

### HUD, Touch, And Copy

- **QA-HUD-001:** The arena must remain visually dominant. Global HUD must be
  compact and must not cover the primary fight area.
- **QA-HUD-002:** Local play must use a narrow global status rail and a
  horizontally scrollable fighter rail. Every one of sixteen fighter cards
  must remain reachable without expanding over the arena center.
- **QA-HUD-003:** Each fighter card must show identity, health, downed or revive
  state, selected item, ammo or uses, capacity, and cooldown.
- **QA-HUD-004:** Global status must show wave state, Team Momentum credits and
  chain, score, time, and wave pressure.
- **QA-TOUCH-001:** Touch controls must keep the focused fighter and combat
  center visible. Movement, aim and fire, selection, pause, health, and ammo or
  uses must remain reachable without unsafe hand overlap.
- **QA-TOUCH-002:** Desktop, gamepad, and touch players must receive the same
  gameplay information even when controls are arranged differently.
- **QA-COPY-001:** Labels, error messages, and actions must describe what the
  player can do next. Internal implementation terms must remain in technical
  diagnostics and documentation only.

### Audio

- **QA-AUDIO-001:** Weapons, impacts, explosions, pickups, wave changes, downed
  fighters, revives, placement rejection, and Momentum unlocks must use short,
  distinct cues.
- **QA-AUDIO-002:** Frequent sound must be mixed and rate-limited so critical
  danger, down, revive, and wave cues remain audible during dense play.
- **QA-AUDIO-003:** Audio must begin only after a browser gesture permits it and
  must never control simulation or network behavior.
- **QA-AUDIO-004:** Visual and audio impact must agree on event timing, position,
  scale, and weapon identity.
- **QA-AUDIO-005:** Active play must use an original adaptive soundtrack. Its
  musical layers must build and release with wave pressure while remaining
  presentation-only and never controlling gameplay timing or outcomes.
- **QA-AUDIO-006:** Soundtrack loops and layer transitions must be smooth. Wave
  changes and pressure shifts must not cause clicks, gaps, repeated restarts, or
  abrupt changes unrelated to the fight.
- **QA-AUDIO-007:** Music must remain below critical danger, down, revive, wave,
  placement, and weapon cues. Musical elements must not imitate a gameplay cue
  closely enough to create false information.
- **QA-AUDIO-008:** Pause, match end, leaving the arena, and starting a new run
  must transition or stop the soundtrack cleanly. Returning or restarting must
  never create overlapping soundtrack instances.

### Original Assets And Authorship

- **BB-ORIG-001:** Production art, animation, audio, maps, interface, branding,
  and copy must be project-owned or use an explicitly recorded compatible
  license.
- **BB-ORIG-002:** The product must not copy, trace, recolor, imitate, or ship
  protected third-party art, characters, maps, interfaces, audio, branding, or
  exact progression structures.
- **QA-ASSET-001:** Source and runtime assets must have stable ownership,
  orientation, scale, transparency, export, attribution, and registration
  records.
- **QA-ASSET-002:** An asset is not accepted because it exists in a manifest.
  It must pass combat-scale, in-motion, in-context, and dense-scene review.

## Reliability, Capacity, And Correctness

- **QA-SIM-001:** The host must produce one authoritative outcome for movement,
  collision, damage, inventory, placement, enemies, waves, Momentum, match
  state, and score.
- **QA-SIM-002:** Equal run seed, fighter registration, and ordered inputs must
  replay the same gameplay result.
- **QA-SIM-003:** Gameplay must use fixed simulation time. Wall-clock pause,
  backgrounding, rendering rate, and network delay must not change game rules.
- **QA-SIM-004:** Invalid, stale, duplicated, oversized, malformed, or
  unauthorized input must be rejected before it changes authoritative state.
- **QA-SIM-005:** Operational capacity must reject a new action atomically when
  full. Existing enemies, projectiles, pickups, or structures must not be
  removed merely to admit a new one.
- **QA-SIM-006:** Snapshots must completely describe current gameplay state and
  events must describe one-time changes without duplication.
- **QA-NET-001:** A guest must keep responsive presentation of its own movement,
  aim, and fire edge while host state is delayed, dropped, or reordered, but
  must never predict authoritative damage, pickups, placement, inventory,
  structures, waves, score, or match lifecycle.
- **QA-NET-002:** Reliable lifecycle and gameplay events must remain ordered
  even when replaceable state updates are lost or reordered.
- **QA-NET-003:** A failed or closed online connection must retire its room
  membership and show the correct player outcome without corrupting the other
  participants' match.
- **QA-PERF-001:** The supported local, online, and enemy-density scenarios must
  stay responsive without simulation slowdown, unbounded catch-up, unbounded
  effect growth, or visible input backlog.
- **QA-PERF-002:** Presentation quality reductions under pressure must be
  deterministic in priority and must preserve gameplay readability.

Exact entity, payload, input, and publication budgets are owned by
[simulation.md](simulation.md#operational-budgets). Exact signaling and packet
validation are owned by [protocol.md](protocol.md).

## Operator Outcomes

- **OO-DEPLOY-001:** A self-hoster must be able to clone the repository, install
  the documented tools, run locally, validate, and deploy to their own
  Cloudflare account from the documented commands.
- **OO-DEPLOY-002:** The deployed product must serve the browser game and invite
  routes as static assets with room coordination available at the documented
  endpoint.
- **OO-DEPLOY-003:** Normal page and asset requests must not invoke room
  coordination code.
- **OO-DEPLOY-004:** The deployment must remain inside the documented
  Cloudflare Workers Free static-file, per-file, bundle, and Durable Object
  boundaries.
- **OO-DEPLOY-005:** The game must work without a dedicated simulation
  server, accounts or permanent gameplay storage. Operators can enable
  Cloudflare TURN for networks that block direct connections.
- **OO-DEPLOY-006:** Local development must exercise the deployed room-
  coordination shape rather than a separate fake multiplayer product.
- **OO-DEPLOY-007:** Validation must cover browser play, the game runtime,
  signaling, deployment packaging, direct-room behavior, supported capacity,
  and presentation evidence.
- **OO-DEPLOY-008:** Setup and failure documentation must explain operator
  actions precisely while player-facing views keep infrastructure details out.

## Implementation Constraints That Protect The Product

These constraints remain binding because they protect a player promise or the
self-hosted operating model. They are not permission to preserve the current
code structure without review.

| ID | Constraint | Protected outcome |
| --- | --- | --- |
| **IC-AUTH-001** | The host browser owns authoritative gameplay in local and online play. | The same game runs without an authoritative service. |
| **IC-AUTH-002** | Gameplay state is separate from presentation and application interface state. Rendering never authors rules. | Visual iteration cannot change combat outcomes. |
| **IC-AUTH-003** | There is one canonical gameplay behavior path for local hosts and online hosts. | Local and online players receive the same rules. |
| **IC-NET-001** | WebRTC carries all game data between browsers. Players may help forward updates. | WebSocket signaling never carries the game. |
| **IC-NET-002** | LAN and internet rooms use the same connection path. | One invite works for both. |
| **IC-NET-003** | Try direct WebRTC first. Offer temporary TURN credentials after a failed direct attempt. | Direct play needs no relay bandwidth. |
| **IC-CLOUD-001** | The room directory handles setup and handoff. TURN can forward encrypted traffic. | Cloudflare never runs the simulation or stores the battle. |
| **IC-CONTRACT-001** | Public input, snapshot, event, identifier, sequence, and lifecycle contracts are strict and versioned by the current canonical protocol. | Invalid or ambiguous peer data cannot mutate a match. |

The current Bun, Nuxt, Vue, Rust, Bevy, Lightyear, wasm-bindgen, renderer,
module layout, two-channel packet layout, exact snapshot frequency, and asset
pipeline are architecture decisions in [stack.md](stack.md),
[simulation.md](simulation.md), and [protocol.md](protocol.md). They are not
business requirements merely because the current implementation uses them.
Any replacement architecture must still satisfy every protected outcome above
and must update those technical documents directly.

## Business Boundaries

- **BB-SCOPE-001:** Block & Horde must not become a conventional lane-defense
  game, base-defense game, pure arena shooter, cloud-simulated game, or account-
  progression economy.
- **BB-SCOPE-002:** It must have no base objective, lanes, tower pads, visible
  build grid, separate build phase, or prescribed defensive layout.
- **BB-SCOPE-003:** It must have no accounts, matchmaking, spectators,
  automated turrets, or permanent player progression.
- **BB-SCOPE-004:** It must have no authoritative game backend or cloud
  gameplay persistence. Signaling and TURN are allowed.
- **BB-SCOPE-005:** Content volume must not replace system depth. New enemy,
  weapon, arena, or upgrade content is not required unless the product contract
  is deliberately changed.
- **BB-SCOPE-006:** Technical room concepts must not become the lobby's player
  language or primary interaction model.
- **BB-SCOPE-007:** A compatibility runtime, parallel renderer, legacy adapter,
  or duplicate authority path must not be preserved without an explicit product
  and architecture requirement.

## Acceptance Evidence

An implementation is accepted only when all applicable gates pass. A functional
test cannot waive a visual failure, and a visual review cannot waive incorrect
gameplay.

### Gate 1: Requirement Traceability

- Every `PO`, `OO`, `QA`, `BB`, and `IC` requirement must map to implementation
  evidence, a deliberate not-applicable decision, or an explicitly unresolved
  decision.
- Exact gameplay values must trace to [gameplay.md](gameplay.md).
- Exact authority behavior must trace to [simulation.md](simulation.md).
- Exact room and wire behavior must trace to [protocol.md](protocol.md).
- Exact presentation behavior must trace to
  [visual-language.md](visual-language.md).

### Gate 2: Automated Behavior

- Deterministic tests must cover combat, collision, placement, construction,
  revives, all ten equipment items, all four enemies, waves, Momentum,
  pickups, pause, match ending, and restart.
- Browser tests must cover every player-facing view, local control claims,
  touch and gamepad input, room lifecycle, unsupported-network behavior, and
  host plus guest play.
- Protocol tests must reject malformed, unauthorized, stale, replayed,
  oversized, and gameplay-shaped signaling data before side effects.
- Capacity tests must cover sixteen local fighters, eight browser clients,
  one hundred synthetic peers, and the documented entity and payload budgets.

### Gate 3: Representative Real Play

The same reviewed build must capture these scenarios from live browser play:

| Scenario | Required evidence |
| --- | --- |
| Solo opening | Continuous play through the first four enemy introductions, including movement, every early weapon available in the scenario, damage, a pickup, construction, and a wave transition. |
| Four-player local fight | Mixed keyboard, mouse, and gamepad control; spread camera; HUD; simultaneous combat and revive. |
| Sixteen-player local room | Complete ready-room claims, start, arena camera, reachable fighter rail, identity readability, pause, and results. |
| Touch fight | Movement, aim and fire, equipment change, placement, pause, and HUD without covering the focused fighter. |
| Dense horde | Supported maximum active-or-spawning enemy pressure with all four enemy roles, multiple fighters, structures, projectiles, and pickups visible. |
| Construction pressure | Valid, 45-degree, endpoint-snapped, overlapping, actor-blocked, spawn-blocked, sealed, destroyed, and build-limit placements. |
| Explosion chain | Volatile objects, launched or placed explosives, player and enemy effects, structure damage, and readable chain order. |
| Down and revive | Downed readability, blocked progress, reset progress, successful revive, and match failure when no revive can complete. |
| Battle history | Several minutes of damage, defeats, blood, scorch, and destruction without obvious stamps, hidden threats, or unbounded mark growth. |
| Online room | Host and guest movement, delayed or dropped state, pause, guest removal, results, fight again, ready room, repeated coordinator handoffs, and connection retry. |

Motion requirements must be reviewed in clips or live play, not still images.
Still captures must use normal gameplay zoom and agreed desktop and touch
viewports. Seeds and scripted inputs should be repeatable so revisions can be
compared on the same scene.

### Gate 4: Visual And Audio Review

| Area | Pass condition | Fails review when |
| --- | --- | --- |
| Whole scene | One clear original clean-line, top-down visual grammar with readable stick-figure actors and a strong hierarchy. | Actors, floor, props, effects, or HUD look like unrelated packs, or linework wobbles and boils without expressing gameplay motion. |
| Ground | Continuous arena with clean stable geometry and readable large, medium, and small variation. | Square seams, short repeating motifs, loose sketch lines, uniform carpet, or noisy detail dominate normal zoom. |
| Landmarks | Entrances, spawn, boundaries, fixed structures, and useful areas are easy to remember. | Players need a grid or coordinates to describe where pressure is coming from. |
| Motion | Movement speed, facing, state, and attack timing agree with gameplay. | Foot sliding, frozen translation, flickering direction, popping state, or mismatched impact is visible. |
| Combat impact | Weapons and hazards have distinct, timely, bounded feedback. | Effects imply false damage, hide the next threat, or all weapons feel identical. |
| Blood and damage | Marks are event-specific, varied, surface-aligned, layered, and bounded. | Marks look square, stamped, floating, identical, unrelated to impact, or obscure play. |
| Dense readability | Fighters, enemy roles, hazards, attack direction, and revive state stay legible. | Important state disappears in effects, markers, shadows, or HUD. |
| Camera | Framing supports the controlled fighters with stable motion. | Routine action shakes, fighters leave usable framing, or zoom changes make combat unreadable. |
| Touch and HUD | Controls and status remain reachable without hiding the fight. | A hand, control, card, or overlay covers the focused action. |
| Audio | Critical events remain distinct under pressure, and the adaptive score builds and releases smoothly without hiding them. | Dense fire becomes an unbounded wall of sound, music masks or imitates gameplay cues, transitions break, or soundtrack instances overlap. |

The product owner must approve the reviewed real-play evidence. Asset presence,
test pass counts, isolated contact sheets, and a single favorable screenshot do
not satisfy this gate.

### Gate 5: Performance And Operations

- The representative scenarios must include frame-time, simulation-time,
  memory-growth, effect-count, and network-health evidence appropriate to the
  chosen architecture.
- No supported scenario may rely on removing existing gameplay state, reducing
  room rules, hiding active threats, or changing authoritative timing to pass.
- A clean operator environment must complete install, local run, validation,
  package inspection, and deployment dry-run from the public documentation.
- Static routes and assets must bypass room coordination, and gameplay data must
  never appear in Cloudflare signaling or storage evidence.

## Canonical Detail Index

| Requirement area | Controlling detail source |
| --- | --- |
| Durable promise, principles, risks, and boundaries | [MANIFESTO.md](../MANIFESTO.md) |
| Players, rooms, controls, pause, arena, arsenal, building, enemies, waves, Momentum, and connection copy | [gameplay.md](gameplay.md) |
| Fixed-tick authority, entity budgets, public state, collision, navigation, explosions, snapshots, and events | [simulation.md](simulation.md) |
| Identifiers, strict envelopes, room messages, connection behavior, packets, admission, and disconnects | [protocol.md](protocol.md) |
| Camera, actor and item readability, combat feedback, HUD, touch, audio, assets, and presentation scenarios | [visual-language.md](visual-language.md) |
| Current framework, runtime, rendering, networking, deployment, capacity, and validation architecture | [stack.md](stack.md) |
| Self-host installation, package limits, local run, validation, and deployment | [setup.md](setup.md) and [README](../README.md) |

## Unresolved Product And Architecture Questions

The requirements above use the current product rules as their baseline. These
choices materially affect the product or architecture and must be resolved
before either contract changes:

1. **Gameplay preservation:** confirm whether every detailed rule in
   [gameplay.md](gameplay.md) remains binding, or whether only the manifesto's
   core promise remains fixed while equipment, enemy, wave, control, and room
   details are redesigned.
2. **Technology:** confirm whether the current [stack](stack.md) remains a
   constraint, or whether architecture is selected again from these business
   requirements and the protected `IC` outcomes.
3. **Arena scope:** confirm whether one fixed arena remains the product, or
   whether authored variants or generated layouts become a requirement. A poor
   current map does not by itself decide this scope.
4. **Support matrix:** record the required browsers, minimum desktop and touch
   devices, viewports, frame-rate targets, load-time target, and memory budget.
   The current documents define capacity but not a complete device-quality bar.
5. **Balance baseline:** decide whether implementation values that are not
   currently product rules—such as exact fighter and enemy speed, health,
   damage, cooldowns, projectile speed, object health, pickup refill, fixed
   arena coordinates, and role-selection weights—must be preserved or retuned.
   A current code constant is not a business requirement until this decision or
   [gameplay.md](gameplay.md) makes it one.
6. **Audience and content:** define the intended player age, content rating,
   acceptable blood and gore intensity, and any restrictions on flashes,
   camera shake, or distressing audio. The current documents set an art tone but
   no audience or content-safety boundary.
7. **Accessibility and localization:** decide requirements for remappable
   controls, keyboard navigation outside the arena, color-vision support,
   reduced motion, screen-reader structure, captions, language support, and
   text expansion. None is currently a complete product contract.
8. **Commercial, data, and legal model:** record whether the product is only a
   free self-hosted project or also an operated public service, the repository
   and game-content licenses, allowed analytics or telemetry, privacy terms,
   and ownership rules for contributed assets.
9. **Product success:** define playtest outcomes for first-run understanding,
   combat and construction readability, difficulty, expected run length, and
   cooperative value. The repository defines correctness and capacity but no
    player-success or commercial metric.

Until these decisions are recorded, the current detailed gameplay, visual, and
stack documents remain authoritative. No implementation may assume a different
answer silently.
