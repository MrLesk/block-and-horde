<div align="center">

<a href="https://blockandhorde.com/">
  <img src="assets/share/home.jpg" alt="Hundreds of players defend a fortress as the six-eyed Leviathan rises above a zombie horde." width="100%" />
</a>

<h1>Block &amp; Horde</h1>

<p>
  <strong>Build a camp. Fight endless waves of zombies. Invite friends mid-wave.</strong><br />
  A browser-native, decentralized multiplayer survival game where players' browsers split and run one shared arena over WebRTC, with zero dedicated game servers.
</p>

<p>
  <a href="https://blockandhorde.com/"><img src="https://img.shields.io/badge/PLAY_LIVE-blockandhorde.com-ffca53?style=for-the-badge&labelColor=181222" alt="Play Live at blockandhorde.com" /></a>
  <a href="https://blockandhorde.com/architecture"><img src="https://img.shields.io/badge/ARTICLE-Behind_the_Game-74d9b4?style=for-the-badge&labelColor=181222" alt="Behind the Game Architecture Article" /></a>
  <a href="https://blockandhorde.com/map"><img src="https://img.shields.io/badge/MAP-Groma_Atlas-a992f8?style=for-the-badge&labelColor=181222" alt="Interactive Architecture Map" /></a>
  <a href="https://blockandhorde.com/#guide"><img src="https://img.shields.io/badge/GUIDE-Field_Guide-ef5b43?style=for-the-badge&labelColor=181222" alt="Interactive Field Guide" /></a>
  <a href="https://blockandhorde.com/#leaderboard"><img src="https://img.shields.io/badge/TOP_100-Leaderboard-f4a261?style=for-the-badge&labelColor=181222" alt="Global Leaderboard" /></a>
  <a href="https://blockandhorde.com/#debug"><img src="https://img.shields.io/badge/DEBUG-Test_Failover-5cb8ff?style=for-the-badge&labelColor=181222" alt="Try Live Host Failover in Debug Room" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/LICENSE-MIT-e8dcc4?style=for-the-badge&labelColor=181222" alt="MIT License" /></a>
</p>

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/article/build.png" alt="Three players building barricades at the crossroads" width="100%" /><br />
      <strong>1. Fortify the crossroads</strong><br />
      <sub>Build barricades while the horde approaches.</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/article/siege.png" alt="Players fighting a surrounding zombie siege with blasts and a gold crate" width="100%" /><br />
      <strong>2. Hold the line</strong><br />
      <sub>Pierce crowds, chain blast walls, and race for gold crates.</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/article/revive.png" alt="Reviving a fallen teammate inside the barricade" width="100%" /><br />
      <strong>3. Pull friends back up</strong><br />
      <sub>Follow the pink arrow and hold ground for 2s to revive.</sub>
    </td>
  </tr>
</table>

</div>

---

## Why Block & Horde

- **Zero installs, zero accounts, zero game servers:** Send a link, 6-character code, or scannable QR code and drop friends straight into an active wave on desktop or mobile.
- **Decentralized multiplayer that scales with its players:** One browser runs the arena up to 20 players. Beyond that, the map dynamically splits across players' Web Workers with 2-of-3 quorum backups and automatic host election.
- **Single-file offline build:** `npm run build` packs the entire game, pixel art, embedded fonts, Web Worker, and a procedural 150 BPM adaptive synth soundtrack into one standalone `dist/index.html`, with only two runtime dependencies (`uqr` and `ws`).
- **Playable distributed-systems lab:** Open the [Debug Room](https://blockandhorde.com/#debug) (or press `Shift+F8` as room owner) to watch area borders split, pass hosting, or cut the host link mid-match and see quorum recovery live.

---

## Under the Hood: One Arena, Many Browsers

<a href="https://blockandhorde.com/architecture">
  <img src="assets/share/architecture.jpg" alt="How we built a peer-to-peer multiplayer game that scales with its players" width="100%" />
</a>

Read **[How we built a peer-to-peer multiplayer game that scales with its players](https://blockandhorde.com/architecture)** (or the [offline HTML edition](docs/architecture-article.html)) to inspect a recorded 100-player match and step through an interactive crate-race disconnect replay.

- **Dynamic spatial sharding:** Stays in 1 area through 20 players, then partitions busy streets into smaller rectangles (roughly 1 area per 8 players, up to 100 areas) assigned via rendezvous hashing to visible, low-latency, direct-connected peers. Row/column routing keeps any two of up to 100 owners within one hop.
- **Web Worker simulation:** Area clocks tick at 30 steps/sec off the main thread while players get instant local movement prediction and smooth camera updates.
- **2-of-3 quorum backups:** Each area streams numbered records to up to 3 in-memory backups before confirming state, so a newly built wall or claimed crate never vanishes when a peer disappears.
- **Automatic host failover:** Cloudflare Durable Objects handle WebSocket signaling, guest detachment, 7.5s authority leases, and term-fenced elections. Gameplay runs strictly over direct-first WebRTC (with automatic Cloudflare TURN fallback).

<table>
  <tr>
    <td align="center" width="49%">
      <img src="docs/article/region-report.png" alt="Area Map pause screen showing 100 players across 13 areas with 39 of 39 backups up to date" width="100%" /><br />
      <sub><strong>100-player live pause screen:</strong> P1 ran <strong>0 game steps</strong> while 13 other browsers ran 1,378 zombies and kept <strong>39 / 39 backups</strong> current.</sub>
    </td>
    <td align="center" width="51%">
      <img src="docs/article/crowd.png" alt="Player camera view of a crowded camp during a 1,000-player replay" width="100%" /><br />
      <sub><strong>1,000-player / 100-area replay:</strong> Verified byte-for-byte across three live owner removals.</sub>
    </td>
  </tr>
</table>

| Scale tested | Areas | Simulation | Gameplay links | Slow-end p95 reply | Notes |
| --- | ---: | ---: | ---: | ---: | --- |
| **20 players** (10 views) | 1 | 30 steps/s | 19 | 132 ms | Single-area room owner, target `< 500 ms` met |
| **100 players** (10 views) | 13 | 30 steps/s | 148 *(vs 4,950 full mesh)* | 263 ms | `P1` ran 0 steps; 1,378 active zombies; target met |
| **200 players** (2 views) | 25 | 30 steps/s | Sharded grid | 258 ms | Target met on 1 Mac (10 drawing views hit 1,041 ms) |
| **1,000 players** (simulated) | 100 | 30 steps/s | Sharded grid | Offline replay | Survived 3 owner removals with full recovery |

**Try it yourself:**

```sh
# Zero-dependency Node 24 crate-race disconnect experiment
node docs/examples/area-crate.mjs
```

Or launch [`https://blockandhorde.com/#debug`](https://blockandhorde.com/#debug) -> **Quick test** to spawn local WebRTC peers, walk across dotted borders, and click **Cut host link**. Deep dives: [docs/regions.md](docs/regions.md), [docs/benchmarks.md](docs/benchmarks.md), and [docs/wasm.md](docs/wasm.md).

---

## Interactive Architecture Map

Explore the entire system in 3D isometric or 2D blueprint view in the **[Groma Architecture Map](https://blockandhorde.com/map)** (automatically adapts to your theme):

<a href="https://blockandhorde.com/map">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/atlas/cover-dusk.png" />
    <source media="(prefers-color-scheme: light)" srcset="assets/atlas/cover-paper.png" />
    <img alt="Block & Horde interactive architecture map in Groma" src="assets/atlas/cover-dusk.png" width="100%" />
  </picture>
</a>

| Walkthrough | What you follow | Jump straight in |
| --- | --- | --- |
| **Join a friend** | Invite link -> Durable Object signaling -> WebRTC handshake -> guest socket detach | [Open flow ->](https://blockandhorde.com/map?flow=join-a-friend) |
| **Split the arena** | 21st player arrives -> peer health checks -> weighted layout -> Web Worker handoff | [Open flow ->](https://blockandhorde.com/map?flow=split-the-arena) |
| **Claim a crate** | Two players race across a border -> owner decides -> 2-of-3 quorum confirms | [Jump to step 3 ->](https://blockandhorde.com/map?flow=claim-a-crate&step=3) |
| **Cross a border** | Character handoff between east and west owners with membership gossip | [Open flow ->](https://blockandhorde.com/map?flow=cross-a-border) |
| **Build across areas** | Set aside one defense → request the build → return any unused defense → update neighboring areas | [Open flow ->](https://blockandhorde.com/map?flow=build-across-areas) |
| **Replace the host** | Lease expiry -> automatic peer vote -> new term -> backup state recovery | [Open flow ->](https://blockandhorde.com/map?flow=replace-the-host) |
| **Save a score** | Final host reports match stats -> room verifies sender & limits -> Cloudflare D1 ranks top 1,000 | [Open flow ->](https://blockandhorde.com/map?flow=save-a-score) |

---

## How to Play

Open **[blockandhorde.com](https://blockandhorde.com/)** to play immediately, or check the interactive **[Field Guide](https://blockandhorde.com/#guide)** to inspect animated sprites and deep-linkable stats.

### Core rules

- **Choose a survivor** — Select the portrait on the main menu or beside your name in co-op or pause. Enter an optional public name and try different characters. Each choice takes effect right away. Press **Done** to close the picker. Your browser remembers both settings. **Auto** assigns one of six looks by player number. All six play the same.
- **Resume on refresh:** Every match has its own URL. Refresh the same tab to resume a solo run or return to your character in an online room (a teammate can take over hosting while you refresh). Starting another match rotates the address for everyone; leaving clears it.
- **If your connection times out while hosting**, a teammate can take over. Choose **Rejoin as guest** in the same tab to return to your character and gear. The room holds your place for up to 2 minutes. If your place expires, the game asks before you join as a new player.
- **Continuous waves** — Wave 1 starts immediately. When you clear a wave, the team gets its refills and the next horde starts walking toward you. Use the approach to build barricades and repair your camp.
- **Minimap** — The gold triangle marks your position. Blue squares show allies, pink crosses show downed allies, red dots show zombies and white lines show barricades. The frame follows the part of the arena you see.
- **Bird view** — Expand the minimap to see the whole arena, teammate names, health and recent actions. Your character stays in place and can take damage. You can only send map commands until you close it.
- **Personal defenses** — Start with **16 barricades**, **12 fortified walls** and **3 snares**. Each defense has its own supply. Build shows how many you have left. Use **one matching defense** to fully repair a damaged wall or turret, including a teammate’s. You can remove your own defenses and the starting walls. Only intact defenses return to your supply, up to the limit for that type.
- **Snares** — Place one in a zombie’s path. The first zombie to step on it cannot move or attack for 30 seconds. You can still shoot it. Killing it breaks the snare immediately. Otherwise the snare wears out and releases it. You can salvage an unused snare.
- **Turrets** — After you clear **wave 8**, each gold crate you collect gives you **1 turret**. You can carry 2. A zombie targets the nearest turret if it is closer than any living player. Players win ties. Place turrets behind barricades so they can fire over the walls while you fight elsewhere. A single Brute hit can destroy an exposed turret. The blue outline shows where it can shoot.
- **Armor** — Your first gold crate gives you **10 armor**. Your third raises the limit to **20**, and your sixth raises it to **30**. Every crate you collect refills your armor. Damage uses armor first. Your level lasts until the match ends.
- **Cars and red barrels** — Shoot them to blast nearby zombies. Cars and trucks leave solid wrecks. Barrels clear the way when they explode.
- **Wooden boxes** — Break each box separately to open a path. Each has a **25% chance** to drop a gold crate if there is room.
- **Gold crates** — Your team’s first kill always drops a crate. Quick streaks of 6 or 16 kills in two seconds earn bonus drops. Move close to a crate within **12 seconds** for **+25 health**, ammo, **a refill of each unlocked wall and snare** and **5 seconds of double fire rate**. Teammates get a smaller ammo refill.
- **Revives & friendly fire:** Follow the **pink arrow** to a downed teammate and stay close without taking a hit for **2 seconds** to revive (downed players spectate teammates after 4 seconds with `←` / `→`). Friendly fire starts off; the host can toggle **Pause -> Friendly fire** (survives host handoff, resets next game) to let teammate shots hurt players and let explosions damage both you (even in solo) and friendly walls (one rocket or two grenades within 2 tiles breaks a barricade; half damage farther out; gold crates stay safe; blast walls still chain in either mode).
- **Adaptive soundtrack:** Procedural Web Audio music builds as zombies close in or health drops and eases off as you clear the area. Use the sliders icon on the title screen or open the pause menu to set music and sound effects from 0% to 100% independently. The top bar lets you mute either one without losing your saved levels.

### Controls

Press `F` for **Fight** (weapons), `B` for **Build** (buildings and salvage), or `M` for **Mark** (private markers). Number keys and scrolling work within the active group. Locked and empty items keep their positions.

**Build** and the [Field Guide](https://blockandhorde.com/#guide/defenses/barricade) group buildings by what they do. **Defensive** covers the barricade and fortified wall. **Traps** includes the spike wall, blast wall and snare. **Offensive** includes the turret. Pick a building directly or use the wheel. **Salvage** stays separate.

| Action | Desktop | Touch | Standard gamepad |
| --- | --- | --- | --- |
| Move | WASD or arrow keys | Left stick | Left stick |
| Aim and fire | Left click, hold Space for auto-fire | Drag the right stick | Aim with right stick and press RT |
| Pick an item | Number keys, scroll or brackets | Use the arrows above the current item or tap its name to open the wheel | Tap LB / RB |
| Pick by direction | Hold Q, point and release | Slide from the current item and lift | Hold RB, point the right stick and release RB |
| Swap guns in Fight | Tap Q | Tap the active Fight button | X |
| Fire the grenade launcher | Aim at the landing spot. Hold left click to fire in sequence. | Tap the ground or aim and release the right stick | Position the marker with the right stick and hold RT |
| Throw a grenade | G at cursor or 3 then click | Tap ground or aim and release right stick | Select grenade, aim and press RT |
| Choose a building | B, then 1–6. T selects a turret and N selects a snare. | Tap Build, then choose a building | Hold LT and select a building |
| Place or repair | Click or drag a row, right-click for quick build | Tap nearby, drag a row or aim and release the hammer | Aim at a tile and press RT |
| Salvage | X over a building or Build 7 | Choose Salvage in Build and tap a defense | Choose Salvage in Build and press RT |
| Return to Fight | F from Build or Mark. B and Esc also work in Build. | Tap Fight | Release LT |
| Expand or collapse the minimap | Click the minimap or press V. Esc also closes it. | Tap the minimap or the collapse button | View opens or closes it. B also closes it. |
| Signal the team in bird view | Choose Attack (1) or Defend (2) and click a point. You can also use arrows and Enter. | Choose Attack or Defend and tap a point | LB for Attack, RB for Defend, left stick to aim, A to signal |
| Place a personal marker | M, then 1–3 and click | Tap Mark, choose a marker and tap the ground | Y, select with LB / RB, aim and press RT |
| Spectate / Pause | Left and right arrows while down / Esc | On-screen arrows / Pause | D-pad left and right / Menu |

A team order marks a point in the arena and on both maps for **10 seconds**. The letter and number identify a grid square. A new order replaces your previous one. The team sees up to eight recent orders. Each player decides how to respond.

Only you can see markers placed with **Mark**. After placing one, you return to your previous tool. On touch, release the right stick to fire the bazooka or grenade launcher, or to throw a hand grenade. Slide back to the center to cancel.

The [classic controls](https://blockandhorde.com/?controls=classic) are still available. Press `L` for the grenade launcher in that layout. Players in one room can use either layout.

<details>
<summary>More control tips (auto-step-down, touch build lens, pinch guard)</summary>

- **Automatic weapon fallback:** When a gun runs dry, you automatically step down to the next loaded gun to its left (skipping grenades, never wrapping) down to the infinite-ammo Pistol.
- **Touch build lens** — Hold to magnify the target. Green means you can build there. Red means the square is blocked. Drag to build a row, using one defense per empty square. To aim with the hammer, drag and release to place or repair. Slide back to the center to cancel. Tap Fight to return to your last gun.
- **Touch guards:** Accidental pinch zoom, double-tap zoom, and text selection are blocked during active play while menus, names, and invite copy stay interactive.

</details>

### Arsenal & defenses

Everyone unlocks new slots together as waves are cleared. Guns and grenades start full, including for late joiners. Their starting amounts are their **carry limits**. Everyone starts with zero turrets, even when joining after wave 8.

| Key | Unlock | Item | Role & stats |
| :---: | --- | --- | --- |
| `1` | Start | **Pistol** | Unlimited ammo, 1 dmg, 3 shots/s. Reliable fallback. |
| `2` | Start | **Uzi** | Automatic submachine gun. Hits 2 zombies in a line (2 dmg each), 7.5 shots/s. Starts 60, +32/wave, +32 crate (+4 team). |
| `3` / `G` | Start | **Grenade** | 3 dmg in 5-tile blast radius after 0.47s flight. Starts with 6, +1 per wave, +2 per personal crate. |
| `4` | Wave 1 | **Shotgun** | Wide 7-pellet spread (1 dmg/pellet) at close range. Starts 20, +10/wave, +10 crate (+1 team). |
| `5` | Wave 3 | **Bazooka** | Rocket explodes for 5 dmg in 6-tile radius; triggers blast walls. Starts 5, +2/wave, +2 crate. |
| `6` | Wave 5 | **Minigun** | 30 shots/s rapid fire piercing 2 zombies (1 dmg each). Starts 180, +84/wave, +84 crate (+10 team). |
| `7` | Wave 6 | **Flamethrower** | Damages every zombie in a narrow 8-tile cone (1 dmg each, 10 times/s). Starts 90 fuel, +42/wave, +48 crate (+6 team). |
| `8` / `R` | Wave 7 | **Sniper** | Fires once per second and pierces up to 8 zombies in a line for 5 damage each. Starts with 12 rounds, +6/wave, +6 crate (+1 team). |
| `9` | Wave 15 | **[Grenade Launcher](https://blockandhorde.com/#guide/weapons/grenade-launcher)** | Sweep a crowd with six aimed rounds. Each flies over cover up to 24 tiles and deals 6 damage within 4 tiles. Starts with 6, +2 per wave, +2 per personal crate. Hand grenades stay separate. |
| Build `1` | Start | **Barricade** | 360 HP. Carry 16. Get 6 per wave or crate and 1 every 10 kills. |
| Build `2` | Start | **Fortified wall** | 1,000 HP. Carry 12. Get 2 per wave or crate. |
| Build `3` | Wave 2 | **Spike wall** | 40 HP. Carry 8. Get 1 per wave or crate. Deals 1 damage to each attacker per hit. |
| Build `4` | Wave 4 | **Blast wall** | Carry 4. Get 1 per wave or crate. A hit or nearby blast starts a 0.3s fuse. Deals 4 damage within 5 tiles and triggers nearby blast walls. |
| Build `5` or `T` | Wave 8 | **[Turret](https://blockandhorde.com/#guide/defenses/turret)** | 24 HP. Carry 2. Get 1 per gold crate only. Fires twice per second at the nearest visible zombie within 8 tiles. Each shot deals 1 damage and uses no player ammo. |
| Build `6` or `N` | Start | **[Snare](https://blockandhorde.com/#guide/defenses/snare)** | Holds one zombie for up to 30 seconds. Carry 3. Get 1 per wave or gold crate. |

---

## Zombie waves

Zombies normally appear 26–32 tiles from the nearest living player. When players cover the map or the approach is blocked, the horde enters from the safest open stretches of the map edges. Zombies walk at their normal speed. The outermost row stays clear of defenses. You can build one tile in. Each type keeps its stats throughout the run. Wave 1 starts with **38 Walkers per player**. Late joiners increase remaining wave pressure immediately; departures ease the next wave.

| | Zombie | Wave | HP | Bite | Wall dmg | Speed (tiles/s) | Crate % | Behavior |
| :---: | --- | :---: | ---: | ---: | ---: | ---: | ---: | --- |
| <img src="docs/article/walker.png" alt="Walker" width="28" /> | **Walker** | 1 | 1 | 10 | 4 | 1.50 | 2% | Fills remaining spawns; crowds smash walls faster. |
| <img src="docs/article/runner.png" alt="Runner" width="28" /> | **Runner** | 3 | 1 | 8 | 4 | 3.75 | 5% | Fastest zombie; slips through open camp gaps. |
| <img src="docs/article/lasher.png" alt="Lasher" width="28" /> | **Lasher** | 4 | 2 | 12 | 6 | 1.67 | 7% | Strikes up to 3 tiles away over a single row of defenses without damaging it; double-wall or step back. |
| <img src="docs/article/brute.png" alt="Brute" width="28" /> | **Brute** | 5 | 3 | 24 | 24 | 1.30 | 9% | Heavy wall-breaker; resists knockback. |
| <img src="docs/article/bloater.png" alt="Bloater" width="28" /> | **Bloater** | 7 | 3 | 18 | 14 | 1.43 | 12% | Bursts on death for 30 dmg to players & 3 to zombies within 3 tiles (even with friendly fire off); chains Bloaters & blast walls. |
| <img src="docs/article/armored.png" alt="Armored" width="28" /> | **Armored** | 8 | 5 | 14 | 8 | 1.67 | 13% | Tough frontline tank; resists knockback. |
| <img src="docs/article/colossus.png" alt="Colossus" width="46" /> | **Colossus** | 10 | 40 | 42 | 120 | 1.43 | 100% | This 2×2 giant smashes two blocks at once, charges up to 12 tiles in eight directions and always drops a crate. One more joins every five waves. |
| <img src="docs/article/ravager.png" alt="Ravager" width="28" /> | **Ravager** | 12 | 3 | 20 | 10 | 3.00 | 18% | Fast, durable, and lethal up close. |

**Colossus charge:** Marks a lane for **1.1 seconds** (dodge sideways), then charges **12 tiles** horizontally or vertically, or **8 tiles along each axis** diagonally, throwing players aside for **70 damage** once. It smashes straight through a single fortified row, while a **second fortified row stops the charge** (650 damage per block in range) and **dazes the giant for 3 seconds (2x damage taken)**. It waits six normal turns before charging again.

The six-eyed giant in the cover art is [**Leviathan**](https://blockandhorde.com/#guide/zombies/leviathan). This 4×4 boss appears only in the Field Guide preview. Choose **Compare sizes** to see it next to a Colossus, or **Watch Devour** to see it swallow a wall.

See the interactive [Field Guide](https://blockandhorde.com/#guide) and [docs/balance.md](docs/balance.md) for wave math, spawn shares, and solo/group tuning benchmarks.

---

## Leaderboards

On the website, choose **Challenge friends** after a game to share the wave you reached. Your friends start at wave 1 and try to get further. The link leaves out your name and room code.

- **Match leaderboard (`This game`)** — Pause as host to show the table to everyone. Players who leave keep their scores and get a **Left** label. The table stays available at game over until you start a new match or return to the menu. Sort by name, kills, blocks placed, or crates collected, and use **You** to jump straight to your row. A **gold crown** marks the host, a **mint crown** marks an area coordinator, and a **gold crown with a mint center** marks both.
- **[Global leaderboard](https://blockandhorde.com/#leaderboard)** counts hosted games from wave 1 when the team falls or the last player leaves. A restart discards the current run. Closing a tab allows a short time to reconnect. Debug rooms and local files do not submit scores. Cloudflare D1 keeps the best **1,000** games and shows the **top 100** by wave, team kills, then earliest finish. Only the final host's name or player number is public. The server checks whether the scores are possible, but browsers run the game.

---

## Co-op & Connection Markers

Open **Play co-op -> Create game** (or **Pause -> Invite friends** mid-run) to share an invite link, a 6-character code, or a scannable QR code. Set an optional display name of up to 20 characters in the survivor picker, lobby or pause menu. Only the host’s name appears on the public leaderboard.

Choose **Mark as ready** to let the host know you’re ready. The host can start at any time. Ready guests enter together. If the game has already started, choose **Join** to enter right away. You can also return to the main menu from the lobby.

Your own marker is gold. Teammates display a live WebRTC connection indicator (hover in crowded rooms to inspect names and ping):

| Indicator | Connection type |
| --- | --- |
| Green network | **LAN:** direct peer connection over a local network (estimated via ICE candidate type). |
| Blue network | **Online:** direct peer-to-peer WebRTC link discovered via Cloudflare STUN. |
| Purple globe | **Relayed:** encrypted WebRTC traffic forwarded via Cloudflare TURN. |
| Gray network | **Direct:** direct WebRTC link whose locality cannot be determined. |

Game inputs and world frames never travel over the WebSocket signaling channel.

---

## Develop

Requires **Node 24.22+** (Node 24 line).

```sh
npm ci
npm run dev       # Local dev server at http://127.0.0.1:5173/
npm run build     # Standalone single-file dist/index.html
npm run check     # Type-check client and Cloudflare Worker
npm test          # Core unit & article consistency tests
```

For LAN playtesting across devices, run `HOST=0.0.0.0 PORT=5173 npm run dev` and open your machine's LAN IP so generated QR codes and invite links are reachable.

### Repository layout

| Path | What lives here |
| --- | --- |
| [`src/`](src/) | Game simulation, canvas renderer, procedural audio/music, Field Guide, desktop, touch & gamepad controls |
| [`src/regions/`](src/regions/) | Spatial sharding, Web Worker coordinator, 2-of-3 quorum journals, border handoffs, recovery |
| [`worker/`](worker/) & [`migrations/`](migrations/) | Cloudflare Worker + Durable Object room signaling, host elections, and D1 leaderboard schema |
| [`groma/`](groma/) & [`src/map/`](src/map/) | Groma architecture atlas records, themes, and the `/map` interactive walkthrough page |
| [`game-core/`](game-core/) | Experimental zero-dependency Rust/WASM zombie pathing & horde engine ([report](docs/wasm.md)) |
| [`docs/`](docs/) | Deep technical docs: [developing.md](docs/developing.md), [architecture-article.md](docs/architecture-article.md), [regions.md](docs/regions.md), [benchmarks.md](docs/benchmarks.md), [balance.md](docs/balance.md), [wasm.md](docs/wasm.md), [multiplayer.md](docs/multiplayer.md) |

For the full **Debug room walkthrough**, **multiplayer/balance/WASM benchmarks**, **updating the Groma map & article**, **Cloudflare Workers + D1 + TURN deployment & cost limits**, **signaling protocol v40**, and the **complete test suite matrix**, see **[docs/developing.md](docs/developing.md)**.

---

## License

Licensed under the [MIT License](LICENSE), covering the Block & Horde source code, documentation, and original game assets (including the [title art](assets/README.md)).

Third-party components retain their own licenses: notices for Jersey 10, Silkscreen, and `uqr` are embedded in the built bundle, and the [Groma viewer](assets/atlas/LICENSE) carries its own MIT notice.
