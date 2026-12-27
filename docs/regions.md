# One arena, independent areas

Version 40 runs every co-op game as a set of independently owned rectangles. The first rectangle can cover the entire arena. Each one has a single writer, called an area owner or coordinator. It runs movement, combat, construction, loot and spawning within its boundaries.

The area containing the center tile of a vehicle, fuel barrel group or wooden box owns its damage. Other areas forward hits to that owner. When a box or barrel group breaks, the owner tells every area to open those tiles for movement and routing. A wreck keeps its original collision tiles.

Suppose two teams are fighting on opposite sides of the map. A player in the west takes a crate at the same time as another player reaches it. The browser responsible for that tile awards the pickup once. The east side can keep fighting without waiting for that decision.

![A paused 100-player match showing the areas, their owners and the state of their backups](regions-100.png)

In an online match, the room owner can press **Shift+F8**, then **Escape → Area map**. Select a rectangle or use the arrows. **Save report** writes the counts and boundaries to a local JSON file. The report uses player numbers. It excludes names, internet addresses and the invite code.

## Which browser does what?

```mermaid
flowchart TB
    S["Room service"] -.->|WebSocket| R["Room owner"]
    R -.->|Membership and assignments| W["West area"]
    R -.->|Membership and assignments| E["East area"]
    R <-->|Own controls and view| W
    P["Player in the west"] <-->|Controls and view| W
    Q["Player in the east"] <-->|Controls and view| E
    W <-->|Nearby changes and crossings| E
    W -->|Private changes| A["West backup"]
    A -->|Saved| W
    E -->|Private changes| B["East backup"]
    B -->|Saved| E
```

This diagram shows two neighboring areas after the first split. Dotted lines handle the room. Solid lines use WebRTC data channels for play. A browser can have more than one role. The diagram shows one backup per area for clarity.

| Role | Work during an area game |
| --- | --- |
| Room service | Introduce players, remember room membership and elect a new room owner after a failure. No game simulation. |
| Room owner | Maintain the room, select capable browsers, arrange connections, renew assignments, handle pause and run recovery. Runs the whole arena while the room has one area. After a split it plays as a regular viewer. |
| Area owner | Run 30 local steps per second for owned players, zombies, construction, loot and combat. An area owner also serves player views. |
| Backup | Keep a recent copy of a specific area and acknowledge saved changes. It never advances that copy on its own. |
| Regular player | Send input, predict their own movement and shot effects, display a nearby view and the team totals. |
| Area zero | Run its own fight and keep the shared wave counters, team rewards and limits on drops. Its backups include those counters. |

After an online guest connects, the existing room protocol can release the guest's WebSocket. The browser keeps a room link for membership and recovery, sometimes through another player. In one area the existing room links carry the game too. After a split, **one gameplay connection** for a regular player means one extra WebRTC link to a browser serving their view. It can forward controls to another area as the player travels. This keeps moving across a boundary independent of WebRTC setup.

If a guest needed TURN, a service that relays WebRTC packets, its existing temporary settings can also be used for that player's view connection. Area owners need a direct room connection. A failed connection between two area owners during setup can use a common neighbor. No new relay service or paid allocation pool is required. Relay traffic can still have a cost.

## Match scores and player roles

The gold crown marks the current room owner. A mint crown marks an active area owner. One gold crown with a mint center marks someone doing both jobs. A browser keeping a backup alone has no crown. Each browser reads the current assignments from its copy of the room layout.

A player carries three cumulative counters through every transfer and recovery. Kills credit the attacker, blocks credit the builder when a placement succeeds, and crates credit only the collector. A repair, a failed placement or a share of someone else’s ammunition adds nothing to these totals.

The personal crate count sets the armor limit. Pickups 1, 3 and 6 raise it to 10, 20 and 30 points. Player records store current armor with health. The low seven bits hold health. The high bits hold armor plus one so that a broken vest is distinct from no vest. A downed player always has a zero in this field. Recovery uses the crate count to restore an empty vest. Nearby cameras receive current armor without the private count.

When the host pauses or the game ends, [each active area reports its own rows](../src/match.ts) through the existing room connections. An outbound transfer can appear at the old and new owners. For each player the host takes the maximum of each counter, then filters the result by current membership. Reports carry a request number and an assignment version so a late reply from an old pause cannot replace a fresh result. The host waits up to 1.6 seconds for the areas. Missing rows show a dash.

The host shares each player’s optional name and survivor choice over the room link. A late arrival gets the same [roster](../src/names.ts) as everyone else. Each camera draws the chosen survivor or uses the player number for automatic selection. Changing your look leaves the simulation and public score unchanged.

When a player leaves, the host keeps their name and asks the area running that player for their last counters. If the room has to change owners, it reads those counters from the saved game before removing the player. The [local table](../src/match-board.ts) shows these scores with a **Left** label, including for people who join later. Guests can sort the final table even after losing the host. A rematch starts with a fresh table. The public score still uses the team present at the end.

## When a run counts

The hosted game keeps an ID and start time for the current run in the room owner’s connection record. An election carries them to the new owner. The final owner sends the room roster and match totals once. A player camera contains only nearby characters, so it cannot supply the roster. A solo browser gets a signed start time without opening a room. Both paths leave the simulation in the players’ browsers.

Each new match gets a public ID. The room sends it with the opening state and with late joins. A same-tab refresh also has a private return ticket in session storage. The new page authenticates over signaling, resumes its input numbers and gets a fresh view. If the owner reloads, a teammate can take over while the room briefly reserves the old owner's fighter. Choosing **Leave game** releases that seat.

When the player is alone, the tab can save a complete snapshot on page exit. A lone co-op owner running a worker keeps a local copy of its change log for that purpose. A partial camera view is never a save. Neither case needs a database write during play.

From wave 1, a defeat or the last player leaving can finish a ranked run. Restarting discards the old run. When a host leaves, the room holds a small summary with that host’s name and the team totals. If the host reconnects or a teammate takes over, the room drops that summary. If nobody takes over, it records the score with one player.

In solo play, **Back to menu** sends the result immediately. On a tab close, the browser tries to send a small beacon to `/api/exit`. A separate Durable Object for that signed run waits 15 seconds before saving. Reloading sends a cancellation with the same attempt number. A cancellation wins even if it arrives first. Switching tabs only pauses the solo game. If the browser stops without sending a message, the server has no final score to save.

The [score handler](../worker/leaderboard.ts) checks the start time, membership and possible wave totals. D1 stores the top 1,000 runs with their final player numbers and names. The public query selects only host, count, wave, kills and duration for the top 100. A unique run ID prevents a retried result from replacing its original score. These checks do not prove honest play on a modified client.

## Inside one browser

The room owner chooses **which browser** is responsible for a rectangle. Inside that browser, one **Web Worker** runs the area on a separate thread. A browser can own one area and keep backups for others in that same worker. A backup only saves and acknowledges the changes it receives. Solo players and co-op players who only receive a view need no worker.

```mermaid
flowchart LR
    P["Page · controls, prediction, canvas and audio"]
    W["Web Worker · area clock, rules, backups and views"]
    N["Page · WebRTC connections"]
    F["Other players"]
    P -->|Input and screen size| W
    W -->|Local view and score| P
    N -->|Incoming game data| W
    W -->|Outgoing packets| N
    N <-->|Game and receipts| F
```

The worker owns the entire area runtime. It accepts input, takes fixed steps, handles crossings and applies the rules. It records changes, waits for enough backup receipts and prepares views for players. Its own player sees the same binary camera updates as a remote teammate. The page can predict local movement immediately. It never needs a fresh copy of the whole area to paint a frame.

The page still handles the room connection, membership, assignments, elections and WebRTC. It passes small messages directly and transfers ownership of large buffers. In a short page stall the worker can still take steps. Messages to other players wait for the page to run again. A full backup queue stops speculative steps, and the worker checks the original assignment deadline before advancing. A late message cannot extend the deadline.

When an assignment changes, the old worker stops, returns its saved records and exits. A new assignment gets a fresh worker and message channel. A worker that stops answering gets a final health check before the room starts recovery. If a browser cannot start a worker, the same runtime runs on the page. Both paths use the same game packets.

If the worker crashes and the tab survives, the player can stay in the fight. The tab reports its own failure. The room owner holds that browser out of new area assignments for 30 seconds. When enough copies and another capable player are available, the room can keep the same map boundaries and transfer the affected area directly from a backup. The usual evidence rules still apply. Recovery stops if too few valid records survive.

The standalone HTML includes the worker code. The browser starts it locally without a second download. This Web Worker runs on a player's device. The separate Cloudflare Worker routes room requests.

## How the map changes

- **First area.** The owner uses the same `Sector`, journal, input queue and cameras as any other assignment. Up to three passive backups store changes. Only the assigned writer steps the game. A game with one person can continue and accept more players. The separate solo button runs `Game` locally.
- **When to split.** The owner normally runs one area through 20 players. A lobby with 21 or more and enough recently measured volunteers can start already divided. A match with eight or more can also divide early after three bad load samples. A hidden tab, 16 ms of work, less than 70% of the expected tick rate or multiple slow outgoing links can trigger this. The measured policy is in [policy.ts](../src/regions/policy.ts).
- **Eligibility.** Area owners after the split must be direct, visible, responsive peers. Lobby candidates need two successful trials that run real game steps. The initial limits are 90 ms for a round trip and under 16 ms for the trial. During play the checks include observed step and camera work, pending network data and timer stalls. Repeated problems can move the work to someone else while the original player stays.
- **Placement.** The 168 × 120 tile arena has 480 camera pages of 7 × 6 tiles. The planner checks 48 columns and 40 rows of possible splits. Each cut falls on an even tile boundary, so all four tiles of a Colossus always belong to one browser. A first cut weighs player positions, zombie positions and the cost of covering empty ground. A deterministic rendezvous hash and distance favor owners near their own characters. The target after splitting is one area per eight players, rounded up, with at least two areas and at most 100. Only qualified browsers count. A first cut can wait for more candidates. If fewer than two are available the first area continues.
- **Growth.** A joining player gets a view and adds to the current wave before the next change of boundaries. A single writer already holds the full checkpoint for the first cut. Later, the room asks each owner for an estimated load and proposed split. Busy areas can divide together. Owners open the new connections first. During a short stop they finish transfers and compare the last sent and received message numbers. Only a consistent set of boundaries can replace the old assignment. A player leaving during preparation can cancel the proposal.
- **Shrink.** Quieter neighboring rectangles can merge. A margin around each threshold prevents repeated splits and merges. A normal split returns to one area at 16 players. A split due to an overloaded owner can stay divided until five remain. Insufficient capacity can bring the work back to the owner sooner. Leaving never reduces the current wave's peak population.

Up to 12 volunteers can connect directly to each other. In larger groups each has links along one row and column of a logical grid, plus adjacent owners and backups. An ordinary route needs at most one intermediate owner. Several recipients that need the same update share the first hop.

## A player crosses a boundary

```mermaid
sequenceDiagram
    participant P as Player
    participant V as View browser
    participant W as West
    participant A as West backup
    participant E as East
    participant B as East backup
    P->>V: Numbered input
    V->>W: Move east
    W->>A: Save departure, inventory and pending transfer
    A-->>W: Saved
    W->>E: Transfer once with sequence number
    E->>B: Save arrival and last accepted number
    B-->>E: Saved
    E-->>W: Receipt releases return tile
    E-->>V: New owner and last input applied
    V->>E: Replay only newer inputs
    V-->>P: Confirmed view and input number
```

The west area removes its writable copy before the east accepts it. The west keeps the transfer until the receipt arrives. A repeated message has the same number and cannot create a second player. A blocked crossing can return to the reserved tile. Several players can share that tile. Each must finish the crossing before the reservation disappears.

During a handoff, the player’s browser predicts their movement. A short input history covers messages sent toward the old owner. A browser normally predicts at most 15 samples. If delayed confirmations keep advancing it can extend the estimate up to 24 samples, allowing four extra for jitter. Repeated receipts and silence cannot extend it. As the west starts saving the transfer, it can send a short hint to queue new controls in the east. Those controls can only run after the east accepts the player. A new ownership number prevents delayed messages from redirecting the player back. Corrections can still be visible under high delay.

A teammate looking across the line used to see a player disappear for seven steps in a test. The browser preparing the teammate's view now keeps the last confirmed pose near the border for up to eight steps. This only affects the display. The extra pose cannot block a tile, take a hit, revive a friend or claim a crate. [The test](../test/region-visual.test.mjs) crosses both ways and also checks when the pose must disappear.

## What must cross a boundary?

Membership gossip is directed. A change of owner reaches the relevant camera service. A player moving within the same area generates no transfer messages. The fight also needs the following data.

| Situation | What travels |
| --- | --- |
| Finding a distant camp | About twice a second, each area checks its confirmed positions. It shares occupied tiles for walls, living players and downed players, plus one dot per occupied 4 × 4 group of zombie tiles. Camera workers merge the areas and send changes relative to each viewer’s last update. The minimap uses live positions inside the camera. |
| Opening bird view | The same camera can ask for player IDs, health and recent actions in place of anonymous teammate dots. It keeps its usual field of view. The player sends idle input while looking at the map, so combat and damage continue. |
| Giving an order | A player marks a tile with Attack or Defend. The room host checks the sender, match, command and tile, then shares the signal with the team. The marker expires after ten seconds. It never changes the simulation or a saved game. |
| Looking across a boundary | Changed pieces of subscribed 7 × 6 tile pages. The view browser trims players and zombies beyond a four-tile prediction margin, or six tiles while prediction is extended. A flag in the screen-size message requests the two extra tiles. To avoid repeated subscriptions the view stays wider for two seconds of input after the delay settles. The area owner supplies the camera center. |
| Moving or fighting nearby | Read-only observations around each area for navigation, contact, revives and collisions. A distant group can attract zombies through a single target tile. |
| A zombie steps on a snare | The area that accepts the zombie owns the trap on its tile. It spends one point of health per occupied tick. A kill removes the trap in the same step. Recovery uses the zombie position and remaining trap health. |
| A zombie targets a turret | The owner shares each turret placement and removal with all areas. Zombies prefer the nearest turret when it is closer than every living player they track. Players win ties. The turret’s owner applies damage, including strikes sent from across a border. |
| A turret fires across a boundary | The turret’s area uses the existing nearby pages to find the nearest visible zombie within eight tiles. It sends the target’s ID and position with the builder’s ID. The zombie’s area checks the hit, applies damage and credits the builder. The turret’s tile and the simulation tick determine when it fires, so recovery needs no extra timer. |
| A shot crosses into another area | The remaining path or a request to hit a specific observed zombie. Piercing shots carry the remaining hit count and the IDs of zombies already hit. A sniper round can hit eight zombies in total across all areas. A rocket transfers to the next owner as it moves. Hand grenades and launcher rounds stay with the firing area until they land. Their type and landing time travel with the saved scene. An explosion reaches areas in range with one event ID and the friendly fire setting at the moment of impact. The setting shares a byte with the blast type. |
| Two players build near a boundary | The player’s area reserves one defense. For repairs it uses the type of wall on the tile. The target area checks the tile, applies the first valid build, tells its neighbors about the wall and returns any unused defense. Anyone can repair a teammate’s wall. Only the builder can remove it. |
| A crate drops | The local owner checks the zombie type and counts kills in a two-second window. At 6 and 16 kills a higher tier can pass the usual cooldown once. Area zero enforces the cooldown, minimum distance and total number of crates. |
| A crate is claimed | The tile owner picks one winner. The collector gets extra ammo, health, a full armor refill, rapid fire and one wave’s refill of unlocked walls and snares. After wave 8, only the collector also gets one turret, up to two carried. Area zero sends one short message to each area for the shared ammo. Each supply stops at its carry limit. Each player carries the last pickup count applied to them through transfers and recovery. |
| A teammate falls | Areas announce a change in downed status and the position. Each camera gets only its nearest rescue marker. Reviving or leaving removes it. No offscreen crowd needs to travel with it. |
| Friendly fire changes | The host sends one ordered instruction on the room links while paused. Area workers apply the setting before resuming. New and returning players get the current value with the area plan. |
| Starting a wave | Wave one starts on the first step. Area zero divides zombie IDs and slots in proportion to area size. Areas can pass pending spawns and unused slots to others with room. Each active or traveling zombie uses one of 1,400 slots. |
| Choosing where to spawn | Owners within 32 tiles share the tiles occupied by living players on each change. The list has no player IDs. During a crossing, the old owner protects the last tile until the new owner confirms the move. An area waits for its neighbors’ first reports before choosing open spots 26–32 steps from the nearest living player. If the team covers the map, zombies enter from the safest stretches of the outer edge. |
| Ending a wave | Areas send changed counts at roughly five reports per second during combat, with extra reports at transitions. Once the remaining budget reaches zero and every area finishes pending work, one message per area refills players and assigns the next wave. There is no build timer. A separate check confirms a team defeat. |

The area owners exchange these messages over the gameplay graph. They keep separate message numbers for every pair of areas. There is no room-wide order for unrelated actions. Each sender keeps its outstanding actions in the saved copy until the other side has recorded the effect and the message number. Lost receipts can cause a repeat delivery. The receiver discards numbers it has already applied.

In groups of more than 12 workers, small updates to the same neighbor can share a packet for up to 8 ms. A player's first input hop, a confirmed view, a crossing hint and backup traffic can leave immediately. After the split, the room owner receives membership and occasional load or recovery reports. It does not collect every movement, individual kill or region image during ordinary play.

A Lasher can hit a player up to three tiles away for 12 damage. Its tentacle can reach over one row of defenses without hitting them. A second row or solid scenery stops the strike. If the attack crosses a boundary, the area that owns the player checks the path again. A second row built while the message was in flight still protects the player.

A Colossus moves two tiles at a time. The owner searches only positions where the full two-by-two footprint fits. If a move crosses a boundary, the old owner reserves all four return tiles. The new owner must accept all four destination tiles together. One occupied corner sends the giant back.

The Colossus marks one of eight directions for 1.1 seconds. A horizontal or vertical charge covers 12 tiles in six strides, with three simulation steps between strides. A diagonal charge covers eight tiles along each axis in four strides, with four simulation steps between strides. It checks the space between strides so it cannot jump over a corner. Solid scenery and the arena edge can shorten the lane. The first fortified layer breaks. Side-by-side blocks in a straight wall count as one layer even when hit diagonally. The second layer stops the charge, takes 650 damage per block in range and shields anyone behind it.

Players in the lane fly sideways up to three tiles. The final slam hits out to 2.25 tiles. A player takes up to 70 damage once per charge, including any recent bite during the same protection window. The throw uses normal collision checks, so a wall can cut it short. Only a wall that stops the giant triggers the three-second daze and double damage. Otherwise it acts on its next ordinary turn. Either way it takes six ordinary turns before it can charge again.

The charge adds one integer to the giant’s row while active. It carries the phase, the end of the lane, whether solid scenery cuts the run short and whether the first fortified layer gave way. A crossing keeps the remaining time on the receiving clock. Strikes reach the next owner before the giant moves in. When a stride touches an area boundary the receiving browser checks its own players. A thrown player carries the giant’s ID, the direction and the elapsed steps across handoffs. This lets a new owner finish the throw and ignore a second hit from the same charge. The area where the charge ends sends one impact effect to viewers in range. Each affected area applies the slam to its own players and defenses.

The wave assigns one Colossus at wave 10 and adds one every five waves. Its place in the spawn order is shared across the match. If browsers advance at different speeds, recovery keeps the unused ranges in that order.

Each explosion has its own number, so retries cannot hit the same target twice. Each area checks its own players, zombies and walls. A Bloater bursting within three tiles can take 30 HP from any player, even with friendly fire off. With friendly fire on, explosions can damage the team's defenses. Shots still pass over the blocks. A nearby hand grenade deals 180 damage to a wall, a rocket deals 360, a launcher round or blast wall deals 240 and a Bloater deals 120. Beyond two tiles, walls take half damage up to the edge of the blast. Blast walls always light their own fuse. Each area sends one breach warning per explosion even when several blocks break.

### Spectating

After a player falls, the browser serving their view keeps the camera on that player for four seconds of game time. It sends the countdown only to that player. A revive or wave clear cancels the countdown. Once the camera moves, the spectator can request the previous or next living teammate. The browser serving the view checks the player’s own confirmed health before accepting a change. It chooses the target in player number order. A guest cannot send camera coordinates or control another player.

While it serves any spectators, that browser subscribes to changes in who is alive. Each peer reports only the players it serves. After the initial list, it sends a page change only for targets the subscriber watches. Everyone watching the same player through one peer shares that subscription. The regular page feed carries the action around the target. The viewer’s own page stays subscribed for revive progress. Their input receipts and private supplies stay with their character.

The [version 10 runs](#version-10-on-one-computer) include the spectating code. They measure players moving and firing. The older comparisons used version 9, before spectating.

## Recovery and limits

Each assignment has a room election number, a map version and a short expiry. Old messages cannot restart an earlier clock. A stalled area can prepare at most 12 updates while waiting for backup. Its unrelated neighbors can keep advancing. A single lost viewer link can reopen without stopping the clocks.

A **receipt** confirms that a backup stored every change up to a given record. The room freezes the assignment and asks which records survived. Every possible set of reports required after an owner failure has a copy of every published decision.

| Assigned backups | Receipts needed to publish | Reports needed if the owner is gone |
| ---: | ---: | ---: |
| 0 | 0 | Recovery is impossible |
| 1 | 1 | 1 |
| 2 | 1 | 2 |
| 3 | 2 | 2 |

The primary or the most advanced verified surviving record supplies the state. If evidence is incomplete after 2.8 seconds the room asks the missing browsers again. Recovery stops if a safe copy is unavailable. A replacement can move a single copy between players. Rebuilding the arena once at the room owner is a slower option for a partial admission, too few workers or a failed transfer.

The one-area owner also watches the last confirmed index for each backup. After 4.5 seconds of no progress while records are pending, it can replace the slow copy or start a fresh copy. A second stall can trigger a new room handshake for that player.

Backup records and views share some exact changes. When the same browser needs both, a camera packet can refer to an already stored record and page number. Only identical changes use this shortcut. Transformed rows, new subscriptions and effects still travel in full. An out-of-window reference, wrong step or missing page is rejected.

A live area can still progress with one slow backup. After three recent reports showing it at least ten saves behind over more than 3.4 seconds, the room can move that work elsewhere. A separate 7.5-second check covers an owner that stops reporting or saving. If the same pair of owners loses a connection twice in 30 seconds, the next setup can send that pair's traffic through a third browser.

These copies live in browser memory. A room election needs signaling. Losing too many copies together can end the match. A match can pause during reassignment. Unconfirmed actions can be lost. This design assumes players cooperate. A dishonest browser trusted with an area can cheat.

The limits are real. The room protocol admits at most 1,701 seats. At most 100 browsers can lead areas. A tightly packed crowd can put most of the team on one screen. Rendering, uploading views, forwarding pages, shared counters and recruiting enough direct peers all have costs. Neither the seat limit nor the simulation size is a promise of internet performance.

## Code map

| Concern | Files |
| --- | --- |
| Work inside a browser | [Page connection](../src/regions/thread.ts), [worker](../src/regions/coordinator.worker.ts), [messages](../src/regions/thread-protocol.ts), [fixed clock](../src/regions/clock.ts) |
| Choosing owners and changing areas | [Lobby probes](../src/regions/lobby.ts), [live capacity](../src/regions/capacity.ts), [layout](../src/regions/layout.ts), [resizing](../src/regions/resize.ts) |
| Room connections and recovery | [Session](../src/regions/session.ts), [control messages](../src/regions/control.ts), [WebRTC links](../src/regions/links.ts), [replacement](../src/regions/replacement.ts), [recovery](../src/regions/recovery.ts) |
| Game rules | [Common game](../src/game.ts), [area simulation](../src/regions/sector.ts), [construction](../src/regions/building.ts), [spawn locations](../src/spawn.ts), [waves](../src/regions/waves.ts) |
| Replicas and messages | [Runtime](../src/regions/runtime.ts), [mailbox](../src/regions/state.ts), [journal](../src/regions/journal.ts), [events](../src/regions/events.ts) |
| What a player sees | [Subscriptions](../src/regions/interest.ts), [spectating](../src/regions/spectate.ts), [camera updates](../src/regions/visual.ts), [minimap data](../src/regions/minimap.ts), [minimap display](../src/minimap.ts), [bird view](../src/bird-view.ts), [map commands](../src/map-orders.ts), [prediction](../src/prediction.ts), [interpolation](../src/motion.ts) |

## Repeat the tests

The browser tests use Playwright. Install its Chromium build with `npx playwright install chromium`. The optional WebKit and mixed-browser tests also need `npx playwright install webkit` or an existing Playwright WebKit executable in `WEBKIT_PATH`.

Use Node 24 and the project's dependencies. The first-room test, the browser test with no arguments, and the `--auto` flag exercise the production thresholds. The in-memory benchmark uses one area through 20 players by default. Use `--areas=N` to pin a specific count in that benchmark. Small-room regional fault tests deliberately force a split with as few as eight players. Those overrides only exist in test builds. The browser runs use the local signaling server and Playwright's browser binaries. They do not need a public room, a TURN key or a Cloudflare account.

```sh
npm run check
npm test
npm run test:coordinator
BROWSER=webkit npm run test:coordinator
npm run test:background -- --coordinator
npm run test:regions -- --auto --players=21 --links=100 --render=21 --instant --combat --worker-crash --seconds=4 --rtt=40
node docs/examples/area-crate.mjs
npm run test:hosted -- --touch
npm run test:hosted -- --split
npm run test:first -- --lost-save --rematch
npm run test:first -- --abrupt
npm run test:first -- --mixed --abrupt --rematch
BROWSER=webkit npm run test:first -- --mixed --abrupt --rematch
npm run test:first -- --branch
npm run test:first -- --loopback-turn
npm run test:regions -- --auto --players=10 --natural --steady --seconds=6 --rtt=40 --gate
npm run test:regions -- --auto --players=10 --owner-busy --rtt=40 --links=100 --seconds=3 --combat --steady
npm run test:regions -- --auto --players=21 --links=100 --start-with=20 --collapse --render=10 --seconds=4 --combat --rtt=40
npm run test:regions -- --auto --players=100 --render=10 --links=22 --start-with=1 --combat --steady --seconds=8 --rtt=40 --gate
npm run test:regions -- --instant --combat --rtt=40 --gate
npm run test:regions -- --players=10 --start-with=4 --combat --rtt=40 --steady
npm run test:regions -- --players=16 --render=16 --instant --combat --resize --rtt=40
npm run test:regions -- --players=16 --render=10 --links=15 --browsers=4 --instant --surge=100 --rtt=40 --seconds=2 --combat --group=16
npm run test:regions -- --players=40 --instant --combat --owner-exit --promote --rtt=40
npm run test:regions -- --instant --combat --view-loss --rtt=40
npm run test:regions -- --cold --combat --abrupt --rtt=40
npm run test:regions -- --instant --combat --rematch --rtt=40
npm run test:regions -- --instant --combat --late-index --rtt=40
npm run test:regions -- --instant --combat --flaky --rtt=40
npm run test:regions -- --instant --combat --slow --rtt=40
```

The hosted tests run the release bundle with the real signaling Worker in a local emulator. The 21-player split test reads the same downloaded area report as a player. It deliberately includes old debug options in the address to check the release ignores them. It also checks that only the owner still has a WebSocket.

Use a steady simulation for repeatable comparisons. A comparison rejects a different seed, map, delay, wave or player count. The gate checks progress and backup stalls. With a matching reference it also checks traffic, shot volume and input confirmation delay.

```sh
npm run bench:regions -- --players=100 --ticks=180 --profile --gate --out=before.json
# After changing the game, repeat the same workload.
npm run bench:regions -- --players=100 --ticks=180 --profile --gate --compare=before.json --out=after.json
```

The in-memory driver counts live players, zombies, pending spawns and transfers at each step. It restores a match with one owner missing at each scheduled checkpoint. The browser driver pauses to compare all live area copies with their backups. In a normal run it also admits an extra guest, removes that guest and replaces an area owner. Use `--steady` to skip the membership changes.

## Version 10 on one computer

The [illustrated article](architecture-article.md) uses five local Chromium runs on a single Mac. Automated players moved and fired over WebRTC. The driver added 40 ms of round-trip delay and up to 6 ms of variation in each direction. All players ran the game code. The views column counts those that also drew the arena.

For each player we measured the time by which 95% of their inputs had a reply. The last three columns report the median, 95th percentile and maximum of those per-player times. The target for the 95th percentile across players was 500 ms or less.

| Players and layout | Views | Areas | Seconds | Median | 95th percentile | Slowest |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [20, two camps](benchmarks/regions-v10-20.json) | 10 | 1 | 8 | 127.4 ms | 131.6 ms | 132.3 ms |
| [100, two camps](benchmarks/regions-v10-100.json) | 10 | 13 | 12 | 201.1 ms | 263.2 ms | 314.7 ms |
| [100, one crowd](benchmarks/regions-v10-100-crowd.json) | 10 | 13 | 10 | 192.7 ms | 243.3 ms | 253.8 ms |
| [200, two camps](benchmarks/regions-v10-200.json) | 2 | 25 | 30 | 203.5 ms | 258.4 ms | 278.2 ms |
| [200, two camps](benchmarks/regions-v10-attempts.jsonl) | 10 | 25 | 30 | 651.7 ms | 1,040.9 ms | 1,421.8 ms |

Every area ran at 30 steps per second. The [pause screen](article/region-report.png) in the 100-player, two-camp run shows 1,378 zombies, 39 current backups and zero area steps on the room owner's browser. The last 200-player run missed the timing target. Some players sent too few controls or missed replies or camera updates, and at least one area reached its limit on unsaved records. The [attempt log](benchmarks/regions-v10-attempts.jsonl) preserves all five results and the exact options for `npm run test:regions --`.

The [1,000-player simulation](benchmarks/regions-v10-sim-1000.json) used 100 areas in one process. It took about 32 seconds to calculate six seconds of play and checked recovery after removing an owner at three checkpoints. A [separate replay](benchmarks/regions-v10-endpoint-1000.json) checked outgoing messages one browser at a time. Neither test measures 1,000 simultaneous network clients.

## Measuring the Web Worker

Each pair ran the same co-op code in two places. The first number in each cell is for the main thread. The second is for the Web Worker. We ran four pairs at each size and alternated the order. The table shows medians across the four runs.

| Players | Areas | Area owner's page work, ms/s | Reply p95, ms | Frame p95, ms | Total CPU, ms/step |
| --- | ---: | ---: | ---: | ---: | ---: |
| [10](benchmarks/coordinator-10.json) | 1 | 175 → 161 | 126.9 → 116.4 | 9.85 → 9.9 | 87.3 → 87.5 |
| [20](benchmarks/coordinator-20.json) | 1 | 232 → 173 | 131.8 → 124.8 | 9.85 → 9.85 | 108.3 → 100.7 |
| [100](benchmarks/coordinator-100.json) | 13 | 382 → 402 | 198.2 → 196.1 | 9.6 → 9.6 | 223.7 → 239.6 |

These were real local WebRTC links on one Apple M5 Mac. Ten players drew the game in Chromium. Other players ran in groups without drawing. Each link had 40 ms of added round-trip delay and up to 6 ms of variation each way. After 120 warm-up steps we measured eight seconds of movement and combat. All areas stayed close to 30 steps per second.

Page work is the time Chromium spent running tasks on the main thread of a visible area owner. After a split, the room owner is a regular viewer. Each reply and frame value is the middle player's 95th percentile, the time within which 95% of their samples finished. A reply confirms an input. Local movement prediction starts sooner. CPU includes all the test browsers, their workers, drawing and the simulated network.

At 20 players the room owner's main thread did less work in every pair. At 100 players the workers used about 7% more CPU overall. The frame measurements barely changed. The 100-player test shared ten CPU cores and the game chose different area owners between runs. This test cannot predict the cost on a single phone.

To isolate a page stall we held the page busy for 400 ms in a one-player co-op room. In both Chromium and WebKit the worker took 12 steps while the main thread could take none. The screen and WebRTC still depend on the page. In a separate two-player test the owner was busy for 700 ms. The worker waited after 12 unsaved steps. Both browsers had identical saved records once the page caught up.

### If an area worker stops

We stopped one worker while keeping its player in the game. A backup sent one checkpoint to the replacement. The other area owners and all boundaries stayed in place. The room owner never needed the whole arena. We paused again and checked the saved copies and the full roster.

| Players | Areas | Players drawing the game | First new view on every rendered page | Areas reassigned |
| --- | ---: | ---: | ---: | ---: |
| [100](benchmarks/regions-worker-crash-100.json) | 13 | 12 | 1.04 s | 1 |
| [200](benchmarks/regions-worker-crash-200.json) | 25 | 4 | 1.48 s | 1 |

Each recovery time is one local measurement with immediate error notification. A worker that silently stops answering takes longer to detect. The game checks again after three seconds of silence and gives the worker another second to respond.

Closing the entire room owner's tab also requires an election. In the mixed-browser test, we closed it while the game was paused. A WebKit guest took over from Chromium in 6.16 seconds. In the reverse test a Chromium guest took over from WebKit in 0.41 seconds. Each restored the same step and wave, then continued the game, accepted a new player and started a rematch. These are individual runs. The test makes every possible successor use the other browser engine.

### Where the single computer struggled

The browser tests below use the same timing requirements at each size. The link opens a full report. The reply time is the middle player's p95. The frame time is the slowest rendered page's p95.

| Players | Drawing the game | Areas | Measured seconds | Slowest area, steps/s | Reply p95 | Frame p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [10](benchmarks/regions-worker-10.json) | 10 | 1 | 8 | 30 | 116 ms | 10 ms |
| [20](benchmarks/regions-worker-20.json) | 10 | 1 | 8 | 30 | 123 ms | 10 ms |
| [100, two camps](benchmarks/regions-worker-100.json) | 10 | 13 | 12 | 30 | 198 ms | 10 ms |
| [100, one crowd](benchmarks/regions-worker-100-crowd.json) | 10 | 13 | 10 | 30 | 195 ms | 10 ms |
| [1 to 100 during a wave](benchmarks/regions-worker-growth-100.json) | 10 | 13 | 8 | 30 | 198 ms | 10 ms |
| [200, two camps](benchmarks/regions-worker-200.json) | 2 | 25 | 30 | 30 | 203 ms | 17 ms |

In the growth test the room owner ran the first 190 steps alone. We admitted 99 players during the fight. Once the map reached 13 areas, those 13 browsers ran the game and the room owner advanced no areas. Everyone received at least 14 input confirmations per second. We timed the eight seconds after the split. Setup and the pauses during reassignment are outside that measurement.

We recorded [all completed 200-player timing samples](benchmarks/regions-worker-attempts.jsonl), including failures. We limited the room owner to 42 direct connections and used eight Chromium processes on one machine. Two players drew the game and 198 ran in groups without drawing. The three eight-second tests with workers passed, as did the three with the same code running on the page. Their median reply p95s were 209 and 199 ms respectively. The worst page's frame p95 ranged from 24 to 26 ms with workers and was 10 ms on the page. In the 30-second worker test the slowest player got 14 confirmations per second. No area had to wait for a full backup queue.

With **ten windows drawing** at 200 players, the worker runs missed the timing checks at both eight and 30 seconds. Each area continued at 30 steps per second, but the slowest player got only three or four confirmations per second. The middle player's reply p95 was 536 and 509 ms respectively. We also tried five Chromium processes with more players per tab. Two slow backups triggered changes of area owners during the worker run, so there was no steady sample. The main-thread run at this setting missed the reply and camera targets. We fixed a 25-second test timeout before collecting the longer samples.

These are local load tests. They cannot establish a player limit for real devices over the internet.

### Reproduce the worker tests

Add `--out=results.json` to save a report. Use `--inline` with the last command to run the same game on the page. Change `--render=2` to `--render=10` to try the heavier workload.

```sh
npm run bench:coordinator -- --players=10 --rounds=4 --warm=120
npm run bench:coordinator -- --players=20 --rounds=4 --warm=120
npm run bench:coordinator -- --players=100 --rounds=4 --warm=120 --links=22 --group=8 --cohost=2 --browsers=5
npm run test:regions -- --auto --players=100 --render=12 --links=22 --group=8 --cohost=2 --browsers=5 --instant --combat --worker-crash --seconds=8 --rtt=40 --gate
npm run test:regions -- --auto --players=200 --render=4 --links=42 --group=8 --cohost=2 --browsers=8 --instant --combat --worker-crash --seconds=8 --rtt=40 --gate
npm run test:regions -- --auto --players=200 --render=2 --links=42 --group=8 --cohost=2 --browsers=8 --instant --steady --combat --seconds=30 --rtt=40 --jitter=6 --gate --attempts=runs.jsonl
```

## Earlier results from one computer

These tests used one Mac. Moving and firing were scripted. Every player had a real local WebRTC connection. Ten players drew the game in Chromium for the 10, 20 and 100 player tests. Other clients shared browser processes and ran the same rules without drawing. The 200-player test used two Chromium pages and 198 clients with native WebRTC. No traffic from these tests went to the public site.

A **reply** is a view that confirms new input. One reply can cover several controls. The timer starts with the latest input that reply covers. For each player we measure the time within which 95% of replies arrived (the p95). The two numbers in the table are the median and maximum of these per-player results. Movement prediction runs before that reply. The frame column is the worst p95 gap between draws on a rendered page. Upload is the busiest area owner's outgoing game data in decimal KB/s, before WebRTC overhead.

| Players and setup | Areas | Steps/s, minimum | Replies/s, minimum | Reply p95 in ms, middle / worst | Frame p95 in ms | Peak upload |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [10, lobby and link stalls](benchmarks/regions-10.json) | 1 | 30 | 20 | 183 / 286 | 17 | 36.4 KB/s |
| [10, one player on TURN](benchmarks/regions-turn-10.json) | 1 | 30 | 24 | 130 / 190 | 17 | 36.2 KB/s |
| [20, two camps](benchmarks/regions-20.json) | 1 | 30 | 22 | 133 / 150 | 17 | 94.3 KB/s |
| [100, two camps](benchmarks/regions-100.json) | 13 | 30 | 9 | 300 / 453 | 34 | 125.7 KB/s |
| [100, crowded](benchmarks/regions-100-crowd.json) | 13 | 30 | 10 | 300 / 475 | 33 | 168.8 KB/s |
| [100, normal start](benchmarks/regions-100-natural.json) | 13 | 30 | 12 | 262 / 377 | 18 | 140 KB/s |
| [100, before two exits](benchmarks/regions-two-exits-100.json) | 13 | 30 | 9 | 321 / 433 | 34 | 126 KB/s |

We added 40 ms of round-trip delay per link, plus or minus 6 ms each way. The 10-player lobby run instead used 64 ms, up to 10 ms variation each way and a 95 ms hold on one message per link every 2.2 seconds. The TURN row used a temporary relay on loopback for one player. Its existing room connection carried the first area as well.

The lobby tests used the normal spawn and wave schedule. The combat tests started wave one with a long queue of zombies and temporary player protection, so everyone kept sending controls. The two camps started apart. In the 100-player camps and crowd tests the room owner had a limit of 22 direct room links. Helpers forwarded the remaining introductions. The natural 100-player setup used the full limit of 100. In all three runs the room owner ran zero simulation steps.

The 100-player camps run had 1,357 active zombies and recorded 8,460 shots and 1,095 player crossings by the pause, including warm-up. All 39 backup copies had caught up. After a later departure, one area moved to a new owner. Its new clocks and views were running after 1.64 seconds. The roster and at least 16 received frames were ready after 2.77 seconds. In the [two-owner failure test](benchmarks/regions-two-exits-100.json) we used the full 100-link setting. We cut an area owner and a backup at once. Two areas changed hands. New views arrived after 3.70 seconds, and all 98 survivors were accounted for at 8.99 seconds. The final pause confirmed the copies matched.

A [separate run](benchmarks/regions-slow-viewer.json) added 460 ms to one viewer’s outgoing path in a 32-player game. Its confirmation p95 reached 656 ms. Of 180 control samples waiting behind at least 15 others, 166 moved the predicted position immediately. The prediction limit stayed at 24 samples.

### What varied between runs

The timing gate requires every area to reach 29 steps/s, every player to submit 27 controls/s and receive 8 new replies and 10 camera updates per second, and every rendered page to keep p95 frame time at or below 50 ms. It allows no backup stalls. The 95th percentile across players of their individual p95 reply times must be at most 500 ms. A pass still allows slower individual players. Rates are rounded to the nearest whole number.

The [individual stress samples](benchmarks/regions-attempts.jsonl) include failed attempts. Use `--attempts=runs.jsonl` to append timing data before the gate runs, including all missed targets. Use `--out=report.json` for the fuller report saved after the entire scenario has passed. A timing sample alone says nothing about a later recovery.

Before the successful two-exit test, two 100-player attempts with a 22-link limit held 30 steps per second but failed the input or camera targets. Those runs stopped before the two exits. The 100-link test also changed how clients shared browser processes, so the results cannot isolate the effect of a single setting.

The 200-player run with **42 direct room links** missed the gate six times. The 95th percentile of the players’ p95 reply times was 527, 1,035, 1,553, 1,344, 1,188 and 884 ms. The slowest area in each run averaged 29, 26, 22, 23, 26 and 27 steps/s. The first run missed only the reply target. On the other five, callbacks in the test’s network simulator ran 70–117 ms late at p95. All 200 clients shared one computer, so this test mixes delays in the game with delays in the test machine.

Two more 200-player attempts used the full 100-link setting and groups of six clients. The same reply measure reached 1,413 ms across eight native processes and 734 ms across six. The slowest area ran at 19 and 29 steps/s respectively. Both attempts also missed the camera and confirmation targets. **None of these eight 200-player runs passed all the checks.**

### Comparing the previous game with the current one

The current game uses the first area through 20 players in these tests and divides larger games. Earlier versions and a forced early split are available only in the test build. Each row uses fresh Chromium processes, the same starting seed, two camps, 40 ms per round trip and up to 6 ms of variation in each direction. We ran twice, reversing order on the second pass. Ten pages drew the game. The driver requests eight seconds after warm-up and uses the actual interval for each player. Reading counters from busy browser processes can extend that interval. The 100-player comparison limited direct room links to 15 so that all runs included helper connections.

The reply and download columns compare the same ordinary players in each round. They exclude anyone doing extra work in any of the runs in that round. Each value is the median across those two rounds. Room traffic sums outgoing game data across all peers, including forwarded messages. Owner upload measures the one browser that opened the room. Individual matches can diverge after starting.

| Players | Work assignment | Steps/s | Reply p95 | Viewer download | Owner upload | Total room upload |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| [10](benchmarks/models-10.json) | Earlier owner | 29.96 | 97 ms | 0.7 KB/s | 6.38 KB/s | 9.32 KB/s |
| [10](benchmarks/models-10.json) | Earlier game leader | 30.05 | 94 ms | 0.7 KB/s | 0.25 KB/s | 9.65 KB/s |
| [10](benchmarks/models-10.json) | **First area** | 30.01 | 145 ms | 2.75 KB/s | 45.01 KB/s | 51.47 KB/s |
| [10](benchmarks/models-10.json) | Divided areas | 30.08 | 134 ms | 2.51 KB/s | 0.37 KB/s | 48.72 KB/s |
| [16](benchmarks/models-16.json) | Earlier owner | 29.95 | 94 ms | 0.94 KB/s | 14.24 KB/s | 19.01 KB/s |
| [16](benchmarks/models-16.json) | Earlier game leader | 30.01 | 151 ms | 0.96 KB/s | 0.25 KB/s | 21.81 KB/s |
| [16](benchmarks/models-16.json) | **First area** | 29.99 | 142 ms | 3.47 KB/s | 84.08 KB/s | 93.98 KB/s |
| [16](benchmarks/models-16.json) | Divided areas | 29.94 | 134 ms | 3.49 KB/s | 0.37 KB/s | 88.81 KB/s |
| [20](benchmarks/models-20.json) | Earlier owner | 29.94 | 95 ms | 1.12 KB/s | 21.63 KB/s | 27.63 KB/s |
| [20](benchmarks/models-20.json) | Earlier game leader | 30.04 | 156 ms | 1.11 KB/s | 0.25 KB/s | 31.19 KB/s |
| [20](benchmarks/models-20.json) | **First area** | 29.99 | 135 ms | 4.17 KB/s | 117.39 KB/s | 129.56 KB/s |
| [20](benchmarks/models-20.json) | Divided areas | 30.06 | 154 ms | 3.49 KB/s | 0.38 KB/s | 117.82 KB/s |
| [100](benchmarks/models-100.json) | Earlier owner | 30.09 | 219 ms | 2.87 KB/s | 47.22 KB/s | 345.21 KB/s |
| [100](benchmarks/models-100.json) | Earlier game leader | 29.97 | 200 ms | 2.9 KB/s | 0.24 KB/s | 345.45 KB/s |
| [100](benchmarks/models-100.json) | **Divided areas** | 29.95 | 367 ms | 6.97 KB/s | 0.65 KB/s | 1047.41 KB/s |

The 10-player comparison had three matching regular players in its first round and four in its second. The earlier leader was quicker to confirm their controls. At 16 and 20 the first area had faster replies than that leader. At 20 players the room owner ran the first area at 30 steps per second and uploaded about 117 KB/s. Keeping the map together confirmed controls in 135 ms versus 154 ms for an early split. Smaller teams can reuse their room connections with no new links.

With 100 players the room owner sent 0.65 KB/s and ran none of the 13 area clocks. The earlier owner that ran the whole fight sent 47.22 KB/s. The earlier owner that delegated it to one game leader sent 0.24 KB/s. A client in the current game kept about 50 players in view, compared with 100 in the earlier game. Total room upload rose from about 345 to 1,047 KB/s.

The regular players matched across runs saw slower confirmations after the split. Their middle p95 was 367 ms, compared with 219 ms with the earlier owner and 200 ms with the earlier game leader. We matched 86 viewers on the first pass and 85 on the second. The split results were 292 ms and 442 ms respectively. The p95 delay of the test machine’s packet timers rose from 13 to 37 ms between those passes. The room used several browsers to run the fight, but the model did more work to protect each confirmed result. These measurements do not support a general speed improvement.

These are comparisons of specific workloads. The earlier model sends compact inputs and repeats the whole game on each participant. The current model pays for recoverable records and partial camera feeds. Each participant sees a different number of characters. The two games can spawn and kill a different number of zombies, even with the same starting positions and control script. See the counts, actual sample lengths and timer delays in each report.

### Many players in one process

The in-memory driver models every participant. It runs the game code, backups, message routes and camera filters. It skips WebRTC, game drawing and the room service. Each run used 100 area owners. The delay below is one way per link. Rates count decimal kilobytes per virtual second before transport framing. Crossing counts include players who later return.

| Simulation | Link delay | Game time / elapsed | Shots | Crossings | Kills | Mean area upload | Mean viewer download | Reply p95 |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [1,000, earlier version 9](benchmarks/regions-sim-1000-before.json) | 1 step | 6 / 41.2 s | 39,279 | 6,392 | 8,229 | 610.71 KB/s | 42.34 KB/s | 8 steps |
| [1,000, two camps](benchmarks/regions-sim-1000.json) | 1 step | 6 / 45.4 s | 39,480 | 6,469 | 8,509 | 404.65 KB/s | 26.04 KB/s | 8 steps |
| [1,000, crowd](benchmarks/regions-sim-1000-crowd.json) | 1 step | 4 / 32.1 s | 27,219 | 4,168 | 7,527 | 461.17 KB/s | 26.98 KB/s | 6 steps |
| [1,100, two camps](benchmarks/regions-sim-1100.json) | 1–3 steps | 3 / 18.9 s | 18,027 | 2,033 | 3,515 | 333.09 KB/s | 18.93 KB/s | 18 steps |

Compared with the earlier area implementation for the same 1,000-player setup, mean area upload fell 33.7% and mean viewer download fell 38.5%. The profile took longer and the count of messages before grouping rose 2.3%. Placement, movement updates, the encoded data and crossing behavior changed. The workload and seed match, but the fights can play out differently. Each run could restore the game with an owner missing at each scheduled checkpoint. No area exhausted its backup window.

In the 1,100-player simulation, 18 steps at 30 steps per second is about 600 ms. Extra travel time also reduces how many shots the game can resolve. A lower traffic rate on that workload can mean less useful work.

### Measuring one browser at a time

![A Chromium replay of a camera from the 1,000-player crowd](regions-crowd.png)

A separate test records the binary messages in a crowded simulation. It selects a viewer and a non-wave owner by total game bytes, then includes the owner handling team totals. Chromium plays one role at a time over real local WebRTC links to recorded peers. The browser draws the arena, including effects, and must reproduce every outgoing message byte for byte. It skips the lobby, HUD and audio. The gate requires a p95 frame interval of at most 34 ms. At p95 both the time spent on game logic and the delay past the scheduled step must stay within one 30 Hz step.

| Recording | Browser role | Links | Most players in view | Outgoing messages checked | Game p95 | Canvas p95 | Frame p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [1000](benchmarks/regions-endpoint-1000.json) | Viewer | 1 | 626 | 121 | 1 ms | 1.4 ms | 10 ms |
| [1000](benchmarks/regions-endpoint-1000.json) | Area owner | 33 | 677 | 10895 | 4 ms | 1.4 ms | 10 ms |
| [1000](benchmarks/regions-endpoint-1000.json) | Wave counter owner | 22 | 607 | 11464 | 2.7 ms | 1.3 ms | 10.3 ms |
| [1701](benchmarks/regions-endpoint-1701.json) | Viewer | 1 | 1033 | 91 | 0.8 ms | 1.8 ms | 9.3 ms |
| [1701](benchmarks/regions-endpoint-1701.json) | Area owner | 37 | 1160 | 10146 | 8.4 ms | 2 ms | 9 ms |
| [1701](benchmarks/regions-endpoint-1701.json) | Wave counter owner | 24 | 1060 | 10072 | 3.6 ms | 1.8 ms | 9.3 ms |

The tests use a 1440 × 900 browser window. The canvas draws at the game’s internal pixel size. A camera can include many hundreds of players when the team crowds together. One successful replay shows what that one browser processed. It cannot establish how many players a live room can support over the internet.

### Reproduce these workloads

The TURN tests need Go 1.22 or later. They start a temporary relay on loopback and use the local Worker emulator. For the mixed run, first install the optional native driver with `npm --prefix test/native ci`. The game needs neither tool. Run the tests separately. Larger loads can consume most of a laptop’s CPU and memory. Add `--out=report.json` to save a new result.

```sh
npm run test:regions -- --auto --players=10 --instant --natural --steady --seconds=10 --rtt=64 --jitter=10 --stall=95 --gate
npm run test:regions -- --auto --players=10 --instant --loopback-turn --steady --combat --seconds=6 --gate --rtt=40
npm run test:regions -- --auto --players=20 --links=100 --instant --combat --steady --seconds=8 --gate --rtt=40
npm run test:regions -- --auto --players=100 --instant --combat --rtt=40 --seconds=12 --gate --browsers=5 --group=8
npm run test:regions -- --auto --players=100 --instant --steady --combat --layout=crowd --rtt=40 --gate --seconds=10 --browsers=5 --group=8
npm run test:regions -- --auto --players=100 --render=10 --cohost=6 --links=100 --instant --steady --natural --seconds=10 --rtt=40 --gate
npm run test:regions -- --auto --players=100 --instant --combat --two-exits --abrupt --seconds=10 --rtt=40 --gate --links=100 --cohost=6
npm run test:regions -- --auto --players=32 --instant --steady --combat --slow-viewer --rtt=40 --seconds=6
npm run test:regions -- --auto --players=200 --instant --steady --combat --native=8 --gate --render=2 --group=12 --seconds=8 --rtt=40 --attempts=runs.jsonl
npm run test:regions -- --auto --players=200 --instant --steady --combat --native=6 --gate --render=2 --links=100 --cohost=6 --group=6 --seconds=8 --rtt=40 --attempts=runs.jsonl
npm run bench:regions -- --gate --players=1000 --ticks=180 --profile --compare=docs/benchmarks/regions-sim-1000-before.json
npm run bench:regions -- --gate --layout=crowd --players=1000 --ticks=120 --profile
npm run bench:regions -- --gate --players=1100 --ticks=90 --delay-ticks=2 --jitter-ticks=1 --profile
npm run bench:endpoint -- --gate --players=1000 --ticks=120
npm run bench:endpoint -- --gate --players=1701 --ticks=90
for n in 10 16 20; do npm run bench:models -- --players=$n --models=owner,planner,first,areas; done
npm run bench:models -- --players=100 --links=15 --cohost=2 --warm=420
```
