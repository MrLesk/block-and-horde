# Block & Horde Gameplay

This document defines the first playable Block & Horde room experience. It
describes product rules and gameplay behavior. Stack, rendering, physics,
multiplayer, and Cloudflare architecture decisions remain authoritative in
[docs/stack.md](stack.md).

## Core Experience

Block & Horde is a cooperative top-down survival arena game. Active players
fight waves of zombies, use weapons and pickups to manage pressure, and survive
until every active player is down.

The match has no final victory condition. A completed run records the wave
reached, survival time, and score. The player goal is to survive longer and
clear more waves on each run.

The standalone `/game` route is the first playable local room. It starts in a
ready room where local players join from their controls before entering the
canonical arena. Enter Arena creates the host-owned browser match for the active
local players and begins wave 1. The arena HUD owns pause, resume, end, failure,
and restart flow after the run has started.

## Player Model

Invite rooms are built from four terms:

- A connected client is one browser in the room. The host client owns the room;
  invited clients join through the invite link.
- An available local input is a supported keyboard, mouse, touchscreen, or
  gamepad control setup on one connected client.
- A fighter is an active combat participant in the ordered roster. A connected
  client may contribute zero fighters, one fighter, or, for the host client, up
  to sixteen same-computer fighters.
- Host authority is the host browser's game authority. It owns match state for
  every fighter after the match starts.

Invite rooms support unbounded invited fighters.

- The host browser can open a lobby with zero host-computer fighters, but a
  match starts only after at least one active host-computer or invited fighter is
  in the roster.
- The host computer can also claim up to sixteen fighters from supported input
  devices before starting the same invite room.
- Each accepted invite joiner receives a generated player id, chooses one
  supported input on their computer, and then becomes an active fighter.
- Invite rooms do not reject additional joiners because a gameplay seat is full.
- Spectators are not supported.
- A browser session may occupy only one invited fighter in a room. Opening the
  same room again in the same browser is treated as a duplicate join.

The active game authority owns authoritative gameplay state for every active
fighter. In invite rooms that authority runs in the host browser. A guest
controls only their fighter, sends input to the host, and renders the host's room
state. Player-facing screens should describe this as hosting, joining, and
playing together, not as backend ownership.

The standalone local `/game` route and the host side of an invite room support
up to sixteen same-screen players from one browser. Host-computer players join
automatically from supported input devices before the arena starts. They do not
create guest connections.

## Controls

The left-side keyboard control set uses:

- Move: `W`, `A`, `S`, `D`
- Aim: movement direction; when standing still, keep the last facing direction
- Fire: left `Shift`
- Switch weapon: `Q` for previous weapon and `E` for next weapon

The right-side keyboard control set uses:

- Move: arrow keys
- Aim: `I`, `J`, `K`, `L`
- Fire: right `Shift`
- Switch weapon: `,` for previous weapon and `.` for next weapon

The mouse control set uses:

- Move: hold left mouse button
- Aim: follow the cursor while moving or firing
- Fire: right mouse button or `Space`
- Switch weapon: mouse wheel

Touchscreen controls are available in touch-capable game views:

- Move: left touch stick
- Aim and fire: right touch stick
- Switch weapon: compact previous-weapon and next-weapon buttons near the
  right touch stick
- Current weapon and ammo: shown near the right touch stick during active play

Local gamepads use the browser Gamepad API:

- Gamepads 1 through 16 can claim local player slots in the local `/game` route
  and in the host side of an invite lobby.
- Left stick or directional pad moves.
- Right stick aims when present.
- South face button fires.
- Left and right shoulder buttons switch weapons.
- Start enters the arena from the local ready room after at least one local
  player has joined.

Local keyboard players can enter the arena with `Enter` after at least one
local player has joined. Gamepad Start also enters the arena. Touchscreen
players can tap `Enter Arena` after joining from the touch controls. Pause is
`Escape`.

Same-browser local co-op uses the same game authority contract as invite play.
The local UI sends input commands to the local authority and renders the
returned snapshots and events. The local camera centers between the active local
players. It uses a wide close-range zoom when active players are close together
and zooms out when they separate, so the group stays visible instead of
following a single player.

During invite matches, each browser camera follows only the fighters controlled
from that computer. The host view follows host-computer fighters. Each invited
player's view follows that invited player's fighter. If the host has no
host-computer fighter, the host view stays on the arena overview.

The local `/game` ready room starts with no active player. With no active player
it shows one open player square. With one or more active players it shows every
active player square plus the next open square, until all sixteen slots are
active. At full capacity the local ready room uses two rows of eight player
squares. There is no manual seat selection: a supported keyboard, mouse,
gamepad, or touchscreen input claims the next open local player square. Mouse
claims the mouse player while the left mouse button, right mouse button, or
`Space` is held. Touchscreen controls claim a local player from the movement or
aim/fire touch stick.

## Room Lifecycle

### Create And Invite

Creating a room makes the current browser the host and opens the lobby. The host
may claim fighters on the host computer, copy an invite link, or start the match
after the roster has at least one active fighter. The host computer does not need
to claim a fighter.

The room invite is valid while the lobby is open and the match has not started.
Refreshing the host lobby keeps the same room for the original host browser
session. If the host disconnects without using Leave Room, no guest becomes host
automatically; guests wait for the original host browser to return.

When the host uses Leave Room before the match starts, the host-computer
fighters leave the room. If invited fighters are present, the first connected
invited client becomes the new host. If no invited fighters are present, the
room closes.

### Join

A guest can join from the invite link while the room is open and has not
started. The guest enters the lobby, chooses a supported input on their
computer, and appears in the active roster after that input is selected. A
connected guest who has not chosen an input is not an active fighter and does not
make the match startable.

Join attempts are rejected when:

- the room does not exist
- the match has started
- the joining browser already owns a connected invited fighter
- the host is temporarily disconnected and the room is waiting for that host to
  return

Rejected joins do not become spectators.

If room signaling succeeds but the guest's browser cannot establish the direct
connection required by the room, the guest does not enter the lobby and sees:

- Heading: `This network can't connect to the room`
- Message: `Try another network, turn off a VPN, or play together on the same Wi-Fi.`
- Actions: `Try Again` and `Back Home`

This outcome does not expose networking implementation terms. `Try Again`
starts a fresh connection attempt to the same room.

### Start

The lobby shows one room roster. Active fighters appear in roster order no
matter which connected client contributed them. A fighter keeps their P-number
while they remain in the room. When a fighter leaves, later fighters shift
forward by one position. Open input cards are available local inputs, not
fighters, and do not show P badges. The host sees invited fighters with a
connected-client icon, not their input setup. In the guest view, occupied
host-computer fighters appear as plain fighter cards without exposing the host's
input setup.
A guest sees compact input choices for their own computer before choosing an
input, and the remaining choices stay visible after their selected input becomes
active. When the room has more cards than fit on the desktop screen, the roster
scrolls inside the lobby; the page itself does not scroll.

Host-computer fighters are claimed automatically by keyboard, right-mouse
movement, or gamepad input. The first four slots are reserved for WASD and left
Shift, arrow keys and right Shift, mouse and Space, and the first gamepad. Later
gamepads claim the remaining gamepad slots before they use any still-open
keyboard or mouse slot. Occupied host-computer slots keep showing the control
setup that claimed them and expose a remove control for the host. Zero
host-computer fighters is valid when at least one invited fighter is active.

The host is the only actor who can start the match. The player-facing action is
`Start Match`. It is unavailable until the roster has at least one active
fighter. The host can start with any mix of active host-computer and invited
fighters, including zero host-computer fighters when invited fighters are present.

Starting the match locks the room. New active fighters cannot join, and rejected
late joins receive a player-facing "match already started" outcome.

After `Start Match`, the host and connected guests leave the lobby view and enter
the arena view for the running room. A host with zero host-computer fighters
still sees the running arena from the host browser when invited fighters are in
the match.

### In Game

The host game authority starts the wave sequence, applies player inputs, owns
enemy AI, resolves damage and physics, spawns pickups, and emits match state.
Guests send input commands and play from the host's state.

The match can be paused by the host. A guest may request a pause, but the host
browser is the only authority that changes the shared paused state. While paused,
gameplay simulation stops and players may resume or restart from the pause menu.

### Disconnects

If the host disconnects, closes the room, or loses the page, the room ends for
all fighters. Guests return to a room-ended state.

If a guest disconnects in the lobby before choosing an input, no active fighter
leaves the roster. If a guest disconnects in the lobby after choosing an input,
their fighter leaves the roster. If a guest disconnects during a match, their
fighter is removed from active play and the match continues with the
remaining active fighters. Running-match rejoin is not supported.

### Match End And Restart

The match ends when every active player is down and no revive can complete. The
end screen shows score, wave reached, survival time, enemies defeated, and
restart options.

Restart returns the same room to the lobby with the current host and currently
connected invited fighters. The host may start another run, keep inviting
players, or close the room.

## Arena Rules

The arena is a fixed top-down playfield with a square interior, solid outer wall
segments around open enemy entrances, player spawn points near the center,
breakable crates, and explosive barrels. The canonical local arena has
about 35 by 35 world units of playable interior space so players have room to
kite, revive, and use explosives without immediately pinning the horde at the
spawn area.

The Bevy arena presentation draws the playable interior from deterministic floor
tiles, floor decals, visual corner blocks, and the authoritative arena object
snapshots for walls, entrances, spawn marker, crates, barrels, player-placed
walls, and player-placed barrels. Floor tiles, decals, and visual corner blocks
are not gameplay objects.
The Bevy combat presentation draws fighters, enemies, projectiles, pickups,
event effects, and compact in-world player indicators from authoritative
snapshots and gameplay events.

Players, enemies, projectiles, solid walls, breakables, and barrels participate
in authoritative collision and physics. Purely visual particles, flashes,
pulses, and labels do not affect gameplay state.

Enemy entrances are not safe zones. Players may move near them, but enemies
continue to spawn from valid edge entrances during waves. Entrance and spawn
markers define gameplay positions; they do not block movement and are not
destroyed by combat damage.

During a running match, the host periodically adds new crates and barrels in
open arena space. Timed prop spawns avoid walls, entrances, the central spawn
area, immediate player space, and the active prop cap.

## Combat Loop

Players survive by moving, aiming, firing, collecting pickups, using barrels and
breakables, and clearing waves before the arena is overrun.

### Movement And Aiming

Players move freely in eight directions, collide with solid objects, and cannot
leave the arena. Firing uses the current aim direction at the time the host
applies the input.

Player facing follows the active aim source. The left-side keyboard control set
aims with movement direction and keeps the last facing direction while standing
still. The right-side keyboard control set uses explicit keyboard aim. When no
active aim source is present, movement direction sets the player's facing
direction.

Players have full control while alive. A downed player cannot move, fire, collect
pickups, or block enemies.

### Revives

The host owns cooperative revive timing and eligibility. An alive teammate
revives a downed player by staying within 1.25 world units of the downed player
for 180 consecutive simulation ticks. At 60 ticks per second, the required hold
is 3 seconds.

Revive progress resets when the alive teammate leaves the revive radius, the
reviving teammate is downed, or combat blocks the revive. Combat blocks a revive
while any active enemy is within 2.25 world units of the downed player. Spawning
enemies do not block revives because they cannot move, target, or deal contact
damage.

A completed revive restores the downed player to alive with 35 health, capped by
the player's maximum health. The revived player resumes with no movement intent,
no firing intent, and no knockback velocity. The host emits a `player-revived`
gameplay event when the revive completes.

### Weapons

Every player starts each run with a pistol.

- Pistol: unlimited ammo, 20 damage per round, 18-tick cooldown, reliable at
  medium range, and light bullet-mass pushback.
- Shotgun: limited ammo, focused five-pellet spread, 16 damage per pellet, 42-tick
  cooldown, short range, high close damage, and strong pellet-mass enemy
  knockback.
- Grenades: limited uses, thrown projectile, 60-tick throw cooldown, 90-tick
  fuse, wall and arena-object bounce, 3-unit blast radius, 80 base explosion
  damage, and heavy projectile-mass explosion knockback.
- Walls: limited uses, selected with the same weapon controls, placed directly
  in front of the player, solid for players, enemies, and shots, and blocked
  when the target space overlaps the arena edge, another arena object, a player,
  or an enemy.
- Barrels: limited uses, selected with the same weapon controls, placed directly
  in front of the player, solid until destroyed, and then resolved with the same
  explosion behavior as arena barrels.

Weapon pickups grant shotgun ammo or grenade uses. Wall and barrel uses are
starting build resources for the run.
Weapons do not damage other players directly. Environmental explosions can damage
players, enemies, barrels, and breakables.

Weapon projectile knockback is intentionally arcade-exaggerated from projectile
mass and projectile speed. These masses tune game feel rather than model
real-world ballistics.

Active players show health, selected weapon, and ammo above the character in the
arena. Combat presentation does not depend on player panels around the screen
edge, so fighter counts can scale without consuming the combat border.
Local aim presentation distinguishes the current weapon
without adding a second generic crosshair: the pistol keeps a tight endpoint cue,
the shotgun uses spread pips, and grenades show a throw arc, landing core, and
blast-area cue. Wall and barrel slots use their arena-object icons and placement
distance cue.
These cues communicate host-authored weapon state; they do not change firing,
damage, cooldown, projectile, fuse, or blast rules.

### Enemies

The first playable enemy set contains basic zombies, brutes, and runners.

- Zombies steer toward the nearest alive player and deal
  10 contact damage when close enough. Zombies have 60 health, move at 1.45
  units per second, attack every 36 ticks, and award 25 score when defeated.
- Brutes move slower, have more health, push harder on contact, and deal more
  damage. Brutes have 140 health, move at 1.15 units per second, deal 22 contact
  damage, attack every 48 ticks, and award 75 score when defeated.
- Runners are the late-wave fast pressure enemy. Runners have 45 health, move at
  2.35 units per second, deal 8 contact damage, attack every 30 ticks, and award
  35 score when defeated.

Enemies choose targets from alive active players. When their target is downed,
they retarget to another alive player. Intact solid arena objects do not make an
alive player untargetable. Enemies can be damaged by weapons, grenades, barrel
explosions.

Enemy movement is horde steering, not single-file pursuit. Direct pursuit toward
the selected target remains the primary movement input. Active enemies also keep
spacing from nearby active enemies inside a 1.1-unit radius, with the spacing
contribution capped below pursuit strength so they continue closing on players.
When an enemy's projected movement would clip a solid wall, crate, or barrel, it
adds a short local slide along that object while the game authority still
resolves the authoritative collision.

### Waves

The match begins on wave 1. Wave 1 has a budget of 6 enemies, and each later
wave adds 4 enemies. Enemies spawn from arena edge entrances at a fixed cadence
until the wave budget is spent. Wave 1 starts with an active cap of 8 enemies;
the cap increases by 2 every 2 waves and stops at 24 active enemies.

Wave 1 starts one enemy entrance every 50 ticks. Each later wave reduces the
entrance cadence by 4 ticks until the cadence reaches a 20-tick minimum. Brutes
enter the spawn mix on wave 3, with every fifth spawned enemy becoming a brute.
Runners enter on wave 4, with every fourth spawned enemy becoming a runner unless
that spawn is already a brute.

An enemy entrance begins with a 30-tick spawn warning at the selected edge
entrance. During this warning the enemy is present in host snapshots with
`spawning` status, but it does not choose targets, move, or deal contact damage.
After the warning, the enemy becomes `active`. Newly active wave enemies have a
12-tick contact grace so a player standing near an entrance does not take an
instant unreadable hit on the activation tick.

A wave clears when its full budget has spawned and all enemies from that wave are
defeated. Clearing a wave awards `100 * wave` score. The next wave starts after
an intermission. The first intermission lasts 240 ticks, each later intermission
is 15 ticks shorter, and intermissions do not shrink below 90 ticks.

The host owns spawn timing, active enemy caps, escalation state, intermissions,
wave clear scoring, and failure state.

The match is a survival run. Clearing a wave is progress, not a win condition.
The wave sequence continues until every active player is down and no revive can
complete. When that happens, the current wave is marked failed and the match
ends.

### Damage And Health

Players start with full health. Enemy contact attacks reduce player health on a
short attack cooldown. Explosions reduce player health when players are inside
the blast. A player is down when health reaches zero and can return only through
a completed revive or a restarted run.

Enemies have health, can receive knockback, and are removed when defeated.
Breakables and barrels have their own health and react to weapon hits and
explosions.

### Pickups

Pickups are spawned by the host during wave intermissions, from selected enemy
drops, and from broken crates. Clearing a wave spawns one intermission pickup
near the player spawn area; intermission pickups cycle through shotgun ammo,
ammo refills, grenades, and health. Every fifth defeated enemy drops an ammo or
health pickup. Destroyed crates spawn one pickup.

- Health pickups restore health up to the player's maximum.
- Ammo pickups refill limited weapons already held. Shotguns receive the pickup
  amount as shells. Grenades receive one use per six ammo, with a minimum of one
  use when grenades are already held.
- Weapon pickups grant or refill shotgun ammo or grenades.

Only alive players can collect pickups. Pickups are shared arena resources; the
first eligible player to touch one consumes it.

### Breakables And Barrels

Crates block movement and shots until destroyed. Destroying a crate spawns one
pickup and emits short break feedback. Break feedback is presentation-only; it
does not create gameplay bodies and does not appear in authoritative snapshots.

New crates and barrels can appear over time while the run is active. Spawned
props use the same health, collision, destruction, pickup, and explosion rules
as props present at match start. Player-placed barrels use these same barrel
rules. Player-placed walls use solid wall collision and projectile-blocking
rules.

Barrels explode when destroyed. Barrel explosions kill basic zombies caught in
the blast, damage players, stronger enemy variants, crates, and other barrels
inside the blast radius, and apply knockback. Brutes and runners use their
normal health and scaled explosion damage. Chain explosions are allowed when one
barrel blast destroys another barrel. Destroyed barrels communicate physical
breakup through renderer-owned blast feedback; they do not add persistent arena
objects.

## Scoring And Run Results

Score is match-local and owned by the game authority.

- Defeating enemies awards score.
- Clearing a wave awards a wave bonus.
- Surviving longer contributes to the final run summary.
- Player damage, friendly obstruction, and pickup use do not subtract score.

The run result records the room's shared score, wave reached, survival time, and
enemy defeat count. There is no persistent account progression in this gameplay
definition.

## Unresolved Product Questions

None. The first playable gameplay rules above are the current product contract.
