# Block & Horde Gameplay

This document defines the player rules for Block & Horde. Architecture and
transport are defined in [stack.md](stack.md), simulation behavior in
[simulation.md](simulation.md), and wire contracts in [protocol.md](protocol.md).
The end-to-end player, operator, quality, boundary, and acceptance contract is
defined in [business-requirements.md](business-requirements.md).

## Player Promise

Block & Horde is a browser-first cooperative survival game. Players fight an
escalating horde while placing temporary defenses and hazards during live
combat. The players are the objective: there is no base to protect, prescribed
lane, tower pad, visible construction grid, or separate build phase.

A run follows one continuous loop:

```text
join -> fight -> build -> adapt -> recover -> fall -> restart
```

Runs continue through endless waves until every active player is down and no
revive can complete. There are no bosses or final victory state.

## Players And Rooms

The host browser owns the room and all gameplay state. Local play and online
play use the same authority contract: controls submit input, the host advances
the match, and every view presents host-authored snapshots and events.

- Local play supports one through sixteen fighters in one browser.
- An online room has one host browser and any number of guest browsers. The
  protocol has no admission cap.
- Release support targets are eight real browser clients and one hundred
  synthetic transport peers. These are validation targets, not room limits.
- Runtime entity and payload budgets protect host work without becoming room
  seat limits. Existing authored entities are never removed to admit a new
  projectile or pickup.
- Each online guest controls one fighter. The host may also contribute local
  fighters from the host computer.
- Accounts, matchmaking, spectators, running-match joins, and running-match
  rejoins are not supported.

The supported player-facing views are:

- home
- local ready room
- host lobby
- invite lobby
- arena
- pause
- results
- room ended
- unsupported network

### Room Lifecycle

The host opens a lobby, claims any local controls, shares the invite, and starts
when at least one fighter is active. Guests may join only while the room is in
the lobby. Starting a run locks admission.

If a lobby host disconnects accidentally, the room waits for the same browser
session for 60 seconds. Guests remain guests during that recovery window. If the
host intentionally leaves the lobby, the first accepted guest becomes host. If
the host is lost during a running match, the room ends. Guest disconnects remove
that fighter and the remaining fighters continue. If no fighters remain, the
run ends immediately and the results record that no players remained.

`Fight Again` resets the run on the existing room authority and immediately
starts with the connected fighters. `Ready Room` returns everyone to the lobby
and reopens admission before the host starts another run.

### Local Controls

A local ready room starts with no fighters. One computer seats up to sixteen
fighters in any combination of these controls, and each claimed control drives
exactly one fighter:

- Four keyboard layouts share one keyboard. A layout joins when its fire key is
  pressed or its slot is clicked.
- One mouse fighter joins by clicking its slot.
- One touch fighter joins by tapping its slot on a touchscreen.
- Gamepad fighters join by pressing any button on an unclaimed gamepad.

Any fighter can be removed from its slot. A claimed gamepad keeps its player
slot if it is temporarily disconnected; the ready room shows that slot as
disconnected until the same gamepad index returns or the player removes the
slot. A local match can start only with at least one fighter and while every
claimed control is connected.

The keyboard layouts are fixed:

| Layout | Move | Fire | Previous / Next item |
| --- | --- | --- | --- |
| Keyboard 1 | W A S D | Left Shift | Q / E |
| Keyboard 2 | I J K L | H | U / O |
| Keyboard 3 | Arrow keys | Right Shift | Comma / Period |
| Keyboard 4 | Numpad 8 4 5 6 | Numpad 0 | Numpad 7 / Numpad 9 |

- A keyboard fighter moves in the eight 45-degree directions produced by its
  held movement keys and always aims where it moves. Releasing every movement
  key keeps the last aim direction. Keyboard 1 may also select the ten
  canonical weapon and tool IDs directly with number keys 1 through 0 in
  arsenal order.
- The mouse fighter aims at the cursor in any direction. Holding the right
  button moves the fighter toward the cursor at full speed until it arrives,
  the left button fires, and the wheel selects the previous and next unlocked
  item.
- Gamepad: the left stick moves, the right stick aims, the right trigger fires,
  and the left and right bumpers select the previous and next unlocked item.
  The Start button pauses or resumes the fight.
- Touchscreen: the left control moves and the right control aims and fires.
  Previous and next controls change the selected item, and the pause control
  holds the fight.
- Keyboard and mouse players pause or resume with Escape.

An online guest browser drives its single fighter with that computer's own
controls together: the Keyboard 1 movement and fire keys, the cursor for aim
with left-button fire and right-button cursor movement, and the touch controls.

Stick input uses a deadzone. Releasing an aim stick retains the fighter's last
valid aim so firing and placement never fall back to a zero direction. The same
retention applies to keyboard and cursor aim.

### Pause And Results

Pausing is an authoritative room state. Local play pauses when the player uses
Escape, controller Start, the touch pause control, or leaves the browser tab.
No simulation tick advances while paused. Returning to a hidden local fight
keeps it paused until a player resumes.

The pause view lets the player resume, end the fight, or return home. Ending a
fight produces the same results state as any other match end. Results show the
match-end reason, score, wave reached, survival time, and enemy defeats.
`Fight Again` resets the run progress and arena on the existing match authority,
keeps the local fighter roster, resets input sequences, and starts the next run.
Players may instead return to the same local ready room or go home.

## Arena And Combat

The game uses one top-down arena with solid boundaries, enemy entrances, a spawn
footprint, fixed structures, three breakable supply crates, and volatile arena
objects. The fixed crates drop Health, Ammunition, and Build Uses respectively.
Players move and aim freely; movement, projectiles, actors, defenses, hazards,
and explosions use host-authored collision.

Direct weapon fire never damages another player. Environmental explosions can
damage players, enemies, structures, crates, and volatile objects.

An alive player revives a downed teammate by remaining within 1.25 world units
for 180 consecutive simulation ticks. An active enemy within 2.25 world units
of the downed player blocks and resets the revive. Leaving the revive radius,
removing or downing the reviver, or changing which teammate is reviving also
resets progress. When several teammates are in range, the stable fighter order
chooses one reviver. A completed revive restores 35 health and clears movement,
firing, and knockback intent.

## Arsenal

Weapon and tool identifiers are part of the public contract and use these exact
values:

| ID | Player name | Role |
| --- | --- | --- |
| `sidearm` | Sidearm | Unlimited-ammo starting weapon. |
| `scattergun` | Scattergun | Close-range spread weapon. |
| `grenade` | Grenade | Thrown timed explosive. |
| `repeater` | Repeater | Sustained precision fire. |
| `barricade` | Barricade | Placeable blocking defense. |
| `volatileDrum` | Volatile Drum | Placeable chain-reactive explosive obstacle. |
| `tripCharge` | Trip Charge | Triggered explosive hazard. |
| `boltDriver` | Bolt Driver | Heavy penetrating weapon. |
| `remoteCharge` | Remote Charge | Player-triggered explosive hazard. |
| `breachLauncher` | Breach Launcher | Launched area-breach explosive. |

Every run starts with the Sidearm unlocked with unlimited ammo, six Barricade
uses, and three Volatile Drum uses. Other weapons and tools unlock for the whole
team through Team Momentum. Automated turrets are not part of the arsenal.
Next and previous selection cycle through unlocked equipment only. Selecting a
locked item directly does not select or unlock it.

An equipment milestone unlocks that item at its full capacity for every active
fighter. The authoritative item definitions use these actions:

- The Scattergun fires five deterministic pellets in a fixed close-range fan.
- The Grenade travels until its 45-tick fuse expires. It stops at the first
  solid surface, remains there, and then explodes; touching an enemy does not
  shorten the fuse.
- The Repeater fires one fast precision round per action.
- The Trip Charge is a non-solid hazard that arms immediately and explodes when
  an active enemy comes within 1.25 world units.
- The Bolt Driver penetrates every enemy it crosses once and stops at the first
  solid object.
- The Remote Charge uses distinct presses of the normal fire action. A press
  with no owned active Remote Charge places one and spends one use. After the
  item cooldown, a later press while an owned charge is active detonates all of
  that fighter's active Remote Charges in stable object order, starts the item
  cooldown, and spends no additional use. Holding fire is one press; the player
  must release it before another action.
- The Breach Launcher round explodes on its first enemy or solid-object impact,
  or when its 30-tick lifetime ends.

Grenades, Trip Charges, Remote Charges, and Breach Launcher rounds use the same
ordered explosion and chain-reaction resolution as other volatile objects.
Trip Charges and Remote Charges do not block movement. Every active
player-built object consumes the same build budget.

## Live Construction

Build tools use the normal weapon selection and fire actions. There is no
construction screen.

### Placement

- A Barricade is projected ahead of the player. Aim defines the Barricade's
  outward face normal, quantized to the nearest 45-degree direction; the long
  edge spans perpendicular across that aim direction.
- A projected Barricade endpoint snaps to the nearest existing Barricade
  endpoint within 0.25 world units. Equal-distance candidates use stable object
  ID and endpoint order. Connected endpoints may touch, but overlapping wall
  material remains invalid. The arena never exposes a placement grid.
- A placement is rejected only when it overlaps the arena boundary, overlaps a
  solid object, overlaps an active actor, overlaps the exact spawn footprint, or
  exceeds the active player-built-object budget.
- Placement never checks whether players or enemies still have a route.
- A rejected placement consumes no use and starts no cooldown.
- Build-cap rejection is shown to the player as `Build limit reached`.

The shared active player-built-object budget is:

```text
min(24 × active fighters, 256)
```

### Barricades And Navigation

Barricades block players, enemies, and projectiles. Players and enemies can
damage them. Destroying a badly placed Barricade is the recovery action; no use
is refunded.

Enemy navigation uses internal role-clearance grids that are never shown to
players. All role grids are rebuilt together only when blocking topology
changes. Each role pursues an alive player through gaps wide enough for its
body. When no route exists for that role, it attacks the first blocking
structure on its route.

### Volatile Objects

Volatile Drums block movement. Any attack can detonate one. Their explosions
damage players and enemies and can trigger other volatile objects. Trip Charges,
Remote Charges, Grenades, and the Breach Launcher participate in the same
authoritative explosion and chain-reaction rules appropriate to their trigger.

## Enemies And Waves

The enemy identifiers are `zombie`, `runner`, `brute`, and `spitter`.

- Zombies are the baseline pursuing horde.
- Runners exploit open routes and rapidly close distance. They have no bonus
  against structures.
- Brutes are slower, heavier attackers and deal twice normal damage to
  structures.
- Spitters prefer ranged distance. They shoot players they can see; when no
  player shot is available, they attack blocking structures. Their attacks can
  detonate volatile objects.

The Spitter's preferred ranged band is 4 through 7.5 world units. It backs away
inside the minimum, approaches beyond the maximum, and fires within the band
when it has an unobstructed shot. Its projectile is authoritative and may
damage or detonate the first structure or volatile object it reaches.

Wave introductions are fixed:

| Wave | Enemy mix change |
| ---: | --- |
| 1 | Zombies only. |
| 2 | Runners enter. |
| 3 | Brutes enter. |
| 4 | Spitters enter. |
| 5+ | Budgets, health pressure, and mixed-role density increase within authoritative caps. |

Enemies enter through readable warnings, choose living players as targets, and
interact with the structures players place. Waves continue without bosses.
Each cleared wave has a 120-tick intermission. Wave enemy budget is
`min(4 + 2 x (wave - 1), 96)`, the interval between spawn warnings falls from
45 ticks by two ticks per wave to a minimum of 15. An independent operational
safety cap allows no more than 128 enemies to be active or spawning at once.
Each wave raises enemy maximum health by 5%
of base health, using integer floor and capping at 300% of base health. The
first spawn of wave two, wave three, and wave four is guaranteed as Runner,
Brute, and Spitter respectively. Every other spawn, including every spawn in
wave five and later, is seeded among the roles introduced by that wave. The run
seed, wave number, and wave-local spawn index determine the choice, so earlier
spawn history cannot alter a wave's role sequence.

## Team Momentum

Team Momentum is shared run progress. Every enemy defeat grants credits:

| Enemy | Credits |
| --- | ---: |
| Zombie | 1 |
| Runner | 2 |
| Spitter | 3 |
| Brute | 4 |

A defeat within three seconds of the previous team defeat extends the chain.
Every five chained defeats adds one bonus credit to every subsequent defeat in
that chain, up to a maximum bonus of four credits per defeat. Missing the
three-second window resets the chain count. It never removes earned credits or
unlocks.

Milestones unlock automatically for the whole team:

| Credits | Milestone |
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
| 500 | Overpressure: +20% explosion radius and knockback, with no damage increase |
| 620 | Rapid Handling: -20% weapon and tool cooldowns, with a minimum of 1 tick |

Pickups never unlock weapons, tools, or milestones. They restore health, ammo,
or build uses only for items the team has already unlocked. The run remains
endless after the 620-credit milestone.

Reinforced Barricades add half of base Barricade health to both maximum and
current health for every active Barricade, preserving damage already taken;
new Barricades use the reinforced maximum. Expanded Supplies multiplies pickup
refill amounts by three and divides by two using integer floor. Overpressure
applies the same integer rule to the radius and knockback of player-attributable
explosions and never changes damage. Rapid Handling multiplies base cooldowns
by four and divides by five using integer floor, with a one-tick minimum.
Cooldowns already in progress receive the same reduction when the milestone
unlocks.

## Unsupported Networks

If a guest cannot establish the direct connection required by a room, the guest
does not enter the lobby. The view uses exactly this player-facing copy:

- Heading: `This network can't connect to the room`
- Message: `Try another network, turn off a VPN, or play together on the same Wi-Fi.`
- Actions: `Try Again` and `Back Home`

`Try Again` creates a fresh connection attempt for the same room. The view does
not expose transport or signaling terminology.

## Product Boundaries

Block & Horde has no base, lanes, tower pads, visible build grid, build phase,
accounts, matchmaking, spectators, running joins or rejoins, automated turrets,
gameplay relay, or authoritative backend. Player actions and arena interactions
remain the source of the team's plan.
