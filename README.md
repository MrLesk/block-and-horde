# Block & Horde

[Play in your browser](https://blockandhorde.com/) · [Run locally](#develop) · [Architecture](https://blockandhorde.com/architecture) · [MIT license](LICENSE)

Build a camp, fight endless waves of zombies and invite friends mid-wave. Block & Horde is a browser game written in TypeScript. Players’ browsers share the work of running one arena over WebRTC. No dedicated game server is needed.

![Three players defend a camp while zombies surround the barricades.](docs/article/siege.png)

Choose **Behind the game** on the home screen to read [How we built a peer-to-peer multiplayer game that scales with its players](https://blockandhorde.com/architecture). See how players’ browsers share one arena, inspect a recorded 100-player match and replay two possible disconnections during a race for a crate. The [offline edition](docs/architecture-article.html) has the same controls. See the [manuscript](docs/architecture-article.md), [runnable experiment](docs/examples/area-crate.mjs) and [measurements](docs/regions.md#version-10-on-one-computer).

Open the [interactive architecture map](https://blockandhorde.com/map) from **Map** on the home screen. The seven walkthroughs follow a friend joining, the arena splitting, two players claiming a crate, a border crossing, construction, a change of host and [a score reaching the leaderboard](https://blockandhorde.com/map?flow=save-a-score). [Jump to the crate decision](https://blockandhorde.com/map?flow=claim-a-crate&step=3).

## Play

Open [the live game](https://blockandhorde.com/) on both devices for co-op. For offline play, run `npm run build` after [installing the dependencies](#develop) and open `dist/index.html` in a browser. The single HTML file includes the game, cover, fonts and sounds. A player needs no installation or account.

Each match has its own address. Refresh the same tab to resume a solo game or return to your character in an online room. A teammate can take over as host during a refresh. The room holds your place briefly. If it expires, the game tries to join you as a new player. Solo saves stay in that tab. Starting another match changes the address for everyone, and leaving clears it.

Open the [Field guide](https://blockandhorde.com/#guide) next to **How to play** to compare zombies, weapons and defenses. Select any row for a larger preview and a tip. Copy the address to share that entry. The guide also works offline.

A regular run starts with **15 seconds of Build Time**. Use your 24 planks to put up barricades before any zombies arrive. Right-click nearby, press **B** or tap the hammer to build. The current host can choose **Start wave 1** or press **Enter** to skip the countdown. Friends who join during Build Time see the same walls and time left. After each wave, **Build time** returns with a 10-second countdown.

Use the music note to turn the soundtrack on or off. The speaker controls sound effects. Both switches are also in the pause menu. The browser remembers each setting separately.

Music starts after you interact with the game. It builds as zombies close in or your health drops, eases off while you rebuild and counts down to the next wave with drums.

| Action           | Desktop                                    | Touch                    |
| ---------------- | ------------------------------------------ | ------------------------ |
| Move             | WASD or arrows                             | Left stick               |
| Pick equipment   | 1–6 for weapons, 7–9 and 0 for defenses     | Tap a slot               |
| Cycle equipment  | Mouse wheel or [ and ]                     | Tap a slot               |
| Aim and fire     | Hold left click                            | Drag the right stick     |
| Auto-fire nearby | Hold Space                                 | —                        |
| Bazooka          | Hold left click                            | Aim, release right stick |
| Grenade          | G at the cursor or select 3 and click      | Tap ground or pull stick |
| Toggle building  | B                                          | Hammer                   |
| Place or repair  | Click in build mode or right-click anytime | Tap nearby or drag, lift |
| Build a row      | Hold and drag in build mode or right-drag  | Hold, then drag          |
| Salvage          | X with the cursor over a wall              | Minus, then tap a wall   |
| Revive a friend  | Stay close and avoid hits for two seconds  | Same                     |
| Watch another teammate while down | Left and right arrow keys | Tap the arrows |
| Pause or leave   | Escape or the pause button                 | Pause button             |

When you go down, the camera stays on you for a four-second countdown. A quick revive or wave clear cancels it. Otherwise the camera follows a living teammate. Use the arrows to switch between survivors. If the person you are watching goes down or leaves, the camera finds another survivor. You regain control when a friend revives you or the team clears the wave.

On touch screens, keep moving with the left stick while you tap equipment. Most guns fire as you drag the right stick. Release it or move it back to the center to stop.

When a wave ends, movement and firing stop. Lift and press again to move during build time. You keep your selected item.

With the bazooka or a grenade selected, drag the right stick to aim and release to fire once. Slide back to the center to cancel. A longer pull throws a grenade farther. The dotted arc and circle show where it will land and the area it will hit. You can also tap the ground or drag directly on the map and lift to throw.

Weapons stay on the top row and defenses stay on the bottom row. Tap a lock to see when that item becomes available. The number on each defense shows how many you could build from the same shared supply.

Each defense fills one square. Tap a nearby square to build, or make a quick drag and lift to place one block. For a row, hold for a moment until the close-up says “Drag for a row”, then drag across the map. A row skips existing walls and blocked squares. It spends planks only once per square. Green means you can place or repair there. Red means you can't. Dragging the right stick while building switches back to your last gun.

The game blocks accidental pinch and double-tap zoom on touch screens. During play it also blocks text selection and browser copy menus. You can still scroll through menus, edit names and copy invites. Device accessibility zoom can still take priority.

On desktop, use precise aim for longer range and a faster firing rate. Auto-fire covers nearby enemies while you move or build. B switches between your last weapon and your last building. The bar shows the selected item and its ammo or plank cost.

| Slot | Item | Rules |
| --- | --- | --- |
| 1 | Pistol | Unlimited ammo. Hits one zombie per shot. |
| 2 | Pulse | Hits up to two zombies in a line for 2 damage each. Starts with 60 shots and gets 32 back per wave. |
| 3 | Grenade | Each player starts with 3 and gets 1 back after each wave, up to 3. |
| 7 | Barricade | Costs 2 planks, has 360 health and repairs for 190. Salvage returns 1 plank. |
| 8 | Fortified wall | Costs 5 planks, has 1,000 health and repairs for 300. Salvage returns 2 planks. |

### Gold crates

The first zombie your team kills always drops a [gold crate](docs/gold-crate.png) where it falls. Look for the lightning bolt and the yellow arrow. When every crate is out of view, an arrow near your player points toward the closest one. The bar under a crate turns orange for its last three seconds.

Run over the crate within **12 seconds** to claim it. You cannot reach through a barricade. Leave a gap or salvage a section to get out. The first player there gets up to **25 health**, ammo for unlocked gear and **five seconds of double fire rate**. The boost works even at full health and ammo. Another pickup refreshes it to five seconds. Build breaks pause the boost, but crates on the ground still expire.

The collector gets **32 Pulse shots, 10 shells, 2 grenades, 2 rockets and 84 minigun rounds**. Each teammate gets 4 Pulse shots, 1 shell and 10 minigun rounds. Both rewards apply only to unlocked gear. Joining a game gives no credit for earlier pickups. **Crate ammo stacks without a limit.** The free refill between waves stops at the starting amount. You keep any extra. The brown boxes already on the map are scenery.

### Wave rewards

Every player gets the new slot as soon as the team clears its wave. Click or tap the unlock notice to equip it. You can build during breaks. Firing resumes when the next wave starts. When a gun runs out of ammo, you move left on the top row to the next loaded gun. This skips grenades and never wraps around. An empty shotgun switches to Pulse, then to the pistol if Pulse is empty. Higher guns stay available for manual selection.

A late joiner gets the current set with full ammo. Restarting resets the team to slots 1–3, 7 and 8.

| Clear wave | Key | Unlock | In play |
| --- | --- | --- | --- |
| 1 | 4 | Shotgun | A wide spread of seven pellets at close range. Each pellet stops at the first zombie. Starts with 20 shells and gets 10 back per wave. |
| 2 | 9 | Spike wall | Costs 4 planks, has 56 health and repairs for 14. Each zombie attacking it takes 1 damage. Salvage returns 2 planks. |
| 3 | 5 | Bazooka | A rocket bursts at the target, the first zombie or solid scenery. Deals 5 damage within six cells. Starts with 5 rockets and gets 2 back per wave. |
| 4 | 0 | Blast wall | Costs 5 planks. A zombie attack or nearby explosion starts a 0.3-second countdown. Deals 4 damage within five cells and triggers nearby blast walls. Salvage returns 2 planks before it triggers. |
| 5 | 6 | Minigun | Rapid fire hits up to two zombies in a line for 1 damage each. Starts with 180 rounds and gets 84 back per wave. |

Friendly fire starts off. During a run the host can use **Pause → Friendly fire** to let teammates hurt each other. It also lets your own explosions hurt you, including in solo. Everyone sees the setting. The switch survives a host change and resets for the next game.

Shots fly over all defenses. With friendly fire on, explosions also damage your own and your teammates’ walls. A rocket within two tiles breaks a wooden barricade. It takes two grenades at that distance. Blocks farther out in the blast take half damage. Gold crates are safe. Blast walls can still set each other off in either mode.

A grenade clears the marked area after a short delay. It deals 3 damage to each zombie inside, so a healthy Armored zombie can survive the burst. Holding auto-fire still uses the last selected gun. G works while building and keeps the selected item. Empty slots are skipped until they refill.

Every player starts with 24 planks and earns one plank per five personal kills. Clear a wave for health, ammo, up to six planks per person and ten seconds to rebuild. Free plank rewards pause at 48 per player. Spending below that limit resumes rewards. Only the builder can salvage their wall and get the planks back. The starting walls have no owner. Anyone can repair a wall with their own planks.

Repairing a damaged wall costs one plank. Right-clicking with a weapon selected builds a basic barricade or repairs an existing wall. You can fire over every type of wall. A packed crowd breaks a wall faster.

## Zombie waves

Each type keeps the same stats for the whole game. Most new types start with a 4% share of spawns. Their shares grow by three percentage points per wave up to the limits below. The Colossus has its own count for the whole team. Walkers fill all remaining places. Larger waves keep adding more zombies after the mix reaches its limits.

| First wave | Zombie | Steps per cell at 30 steps per second | Health | Bite | Wall damage | Maximum share | Crate chance |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Walker | 20 | 1 | 10 | 4 | All remaining places | 2% |
| 3 | Runner | 8 | 1 | 8 | 4 | 26% | 5% |
| 4 | Lasher | 18 | 2 | 12 | 6 | 5% | 7% |
| 5 | Brute | 23 | 3 | 24 | 24 | 17% | 9% |
| 7 | Bloater | 21 | 3 | 18 | 14 | 6% | 12% |
| 8 | Armored | 18 | 5 | 14 | 8 | 18% | 13% |
| 10 | Colossus | 42 for two cells | 36 | 42 | 120 | One more every five waves | 100% |
| 12 | Ravager | 10 | 3 | 20 | 10 | 23% | 18% |

After the guaranteed first drop, these chances apply when there is room for a crate. The normal wait is eight seconds solo or four seconds for a team of four. A streak of 6 kills in two seconds in one area can earn an extra crate during that wait. Reaching 16 in the same window can earn another. The spacing and live crate limits still apply. Crates must be at least three cells apart.

- **Lashers** can hit a player up to three cells away for 12 damage. Their tentacles reach over one row of defenses without damaging it. Build a second row or step out of reach.
- **Bloaters** burst when they die. The burst deals 30 damage to players and 3 to zombies within three tiles, even with friendly fire off. It can start a chain of Bloaters and blast walls.
- **Colossi** occupy two cells by two cells. A swing can damage two blocks in the front row. Wave 10 brings one, wave 15 brings two, wave 20 brings three and so on. If the arena has no safe space for a giant, a Brute takes its place.

A **Colossus charge** marks a straight lane for 1.1 seconds. Dodge sideways. The giant runs 12 tiles in the marked direction and throws players aside. Each player can take 70 damage once, even if the final slam reaches them too. The first fortified row breaks. A second row stops the charge and takes 650 damage per block in range. Only a wall that stops the charge dazes the giant. While stars circle its head, it takes double damage for three seconds. It takes six normal turns before it can charge again.

Brutes, Armored zombies, Bloaters and Colossi resist knockback. Zombies can take short detours around abandoned walls. They still attack walls near players and push through a closed perimeter.

Wave one has 38 walkers per player. Later waves grow more slowly for groups above six. A new teammate adds to the remaining wave immediately when the team grows beyond its previous high for the wave. Departures reduce the difficulty from the next wave.

## Match leaderboard

Pause the game as host to show **This game** to everyone. At game over each browser keeps its own copy until the team starts a new match or the player returns to the menu. Select a heading to sort by name, kills, blocks placed or crates collected. Select it again to reverse the order. The **You** shortcut finds your row on longer lists.

A small gold crown marks the host and a mint one marks an area coordinator. A gold crown with a mint center marks someone doing both jobs. Players who only keep backups have no crown.

## Global leaderboard

Open **[Leaderboard](https://blockandhorde.com/#leaderboard)** from the main menu. Finished solo and co-op runs compete by highest wave reached, then team kills. The earlier finish wins an exact tie. Time survived and player count are shown for context. Reordering the top 100 keeps each game’s official rank. Debug games, local files and abandoned runs do not rank.

We keep the best 1,000 games and display 100. The private record includes the player numbers and optional names of everyone still in the game when it ends, including spectators. The public list shows only the final host’s name or player number. The host sees the new rank on the result screen. Player devices run the simulation, so these are community scores. The service checks the submission and basic game limits, but a modified browser can still cheat.

## Co-op

A small pink arrow points to the nearest fallen teammate, even off screen. Recovering from a bite or a revive delays your next rescue. Once you recover, stay close to a fallen friend for two seconds without taking a hit. Clearing a wave brings fallen teammates back too.

Open **Play co-op → Create game**. Friends can scan the QR code with a phone camera, open the invite link or enter the six-character game code. **Pause → Invite friends** shows the same options during a run. Your browser creates the QR code from the invite link. It appears on the public site and on shared LAN addresses. Offline files and localhost links only work on the same device, so those lobbies skip the QR code.

You can set an optional name of up to 12 characters in **Play co-op**, the lobby or **Pause**. Your browser remembers it for future games. The lobby only shows how many players are ready. Teammates see your name in the game. Small groups also have a team health panel. Matching names get a number. Clear your name to use your player number again. Names stay out of invite links and QR codes.

You can start immediately. Whoever leads the game can pause, invite friends and restart. In an online room, **Leave game** lets the others keep playing. If the leader closes their tab, the group can choose a replacement automatically. Expect a short reconnection. Keep using the same invite. When the last player leaves, the run ends.

A co-op game starts with one area unless a large group is ready to divide the map right away. The room owner usually runs the first area for up to 20 players. Other players keep backup copies. As the team grows, a browser with spare capacity and a good connection can run a section of the arena. Only the work changes hands. The team stays in the same game.

A sudden exit can lose unconfirmed actions. The game may pause while the group finds surviving copies. Losing too many copies at once can end the run. Changing the room owner requires a connection to the room service. If your place expires, use **Try again** to rejoin. When playing from an offline file in two tabs, keep the first one open.

Your own marker is gold. Look beside a teammate's name for a network icon (direct WebRTC) or a globe (via TURN). The icon describes their link to the room or to a teammate forwarding their updates. In crowded games, point your mouse at a teammate to see their name and icon.

| Marker | Connection |
| --- | --- |
| Green network | **LAN** — the browsers appear to be using a local network. |
| Blue network | **Online** — the players connected directly using an address discovered through STUN. |
| Purple globe | **Relayed** — Cloudflare TURN forwards encrypted WebRTC traffic. |
| Gray network | **Direct** — the browser can't tell whether the direct link is local. |

LAN detection is an estimate based on the [connection the browser selected](https://developer.mozilla.org/en-US/docs/Web/API/RTCIceCandidate/type). Private networks, VPNs and browser privacy settings can make it hard to tell. The marker updates share only the player number and connection type. Where available, the time in milliseconds measures the round trip from your browser to that player. A relayed connection may add delay. The WebSocket service never carries game inputs or world updates.

Each wave counts the highest number of simultaneous players so far. A new peak adds pressure to the remaining wave immediately. Departures take effect at the start of the next wave. A replacement filling a vacant place cannot increase the same wave twice. Downed players count until they leave and can revive beside a teammate or at the next break.

The results show the wave reached, team kills, time and local best. **Copy result** lets groups compare runs. Scores are local and unverified.

### Try a host handoff

Open [Debug room](https://blockandhorde.com/#debug) from **Play co-op** or use [the local server](http://127.0.0.1:5173/#debug) with `npm run dev`. This requires the room service. The offline HTML file cannot switch hosts.

1. Choose **Quick test** for two moving test players on this device. Choose **Invite friends** to use a code, link or QR instead. Everyone joining that room gets the debug tools.
2. Walk across a dotted border. **A2 / P3** means player 3 runs area 2. The overview shows the whole map, your camera and the players in view. **Input via** shows which player receives your controls. This can stay the same when you cross a border.
3. Use **Pass** beside a player to give them hosting. Everyone keeps their seat. Pass back to yourself or use **Drop host** on a local test player to watch the others choose a replacement. **Drop** can also disconnect an area owner. Only the device that created a test player can disconnect it. To test a real host leaving, close its tab.
4. To simulate a missing host, pass to a test player and choose **Cut host link**. The room waits about nine seconds to give the missing host a chance to reconnect before picking a new one.
5. Add test players to watch the map split again. You can have up to four local test players. Check **Room events** for the order of changes and the time until play resumes. **Pause → Area map → Save report** downloads a snapshot of the area owners, backups and workload.

Press **F8** or tap **Debug** to open the panel. The host can start the first wave at any time during five minutes of build time. Debug runs leave your best score alone. Each test player has its own WebRTC connections and runs the same game code as a guest. They share the browser's hardware and disappear together if you close the tab. Use separate devices to measure network performance.

Debug rooms can split with three players and request another area at four and five players. The usual speed and connection checks still apply. The live stats show this player's area traffic and simulation ticks per second. A **term** counts changes of host. The **map** number changes when the room issues a new area assignment.

## Develop

Use Node 24.22+ on the Node 24 line for the Cloudflare CLI and npm. From the project root run the following commands.

```sh
npm ci
npm run dev
```

Open [the local game](http://127.0.0.1:5173/). Changes to src rebuild the page. Refresh the browser to load them. Restart the command after changing scripts or build settings.

For a trusted local network you can use `HOST=0.0.0.0 PORT=5173 npm run dev`. Open the computer's LAN address on both devices, so the generated invite uses a reachable address. Loopback links only work on that computer.

### Measure game balance

Run `npm run bench:balance` for repeatable solo, two-player and four-player runs. See the [balance guide](docs/balance.md) to compare weapons, camps, supply runs and larger groups across builds.

### Measure multiplayer changes

Version 17 uses [one or more areas](docs/regions.md) for all co-op sessions. Run `npm run test:first -- --lost-save --rematch` to build before wave one, lose backup receipts, change room owners and play again. For a live boundary change, run `npm run test:regions -- --auto --players=21 --links=100 --start-with=20 --collapse --render=10 --seconds=4 --combat --rtt=40`. It checks that 20 players can become 21 and return to 16 with the same wave, kills, wood and peak player count.

Co-op uses a [Web Worker](docs/regions.md#inside-one-browser) to run an area or keep its backups on a separate browser thread. Run `npm run test:coordinator` to test a busy page, worker startup, recovery and the offline build. Run `npm run test:first -- --mixed --abrupt --rematch` to test a handoff from Chromium to WebKit. Set `BROWSER=webkit` to reverse the roles.

The [worker measurements](docs/regions.md#measuring-the-web-worker) cover page work, input timing, recovery and tests from 10 to 200 players. Use `npm run bench:coordinator -- --players=20 --warm=120 --rounds=4` to repeat the comparison with the same game running on the main thread.

Use `npm run bench:regions -- --players=100 --profile --gate` for repeatable comparisons in memory. The [test guide](docs/regions.md#repeat-the-tests) separates browser measurements from simulations. The [crate race](docs/examples/area-crate.mjs) needs only Node 24. Run `node docs/examples/area-crate.mjs`.

On the room owner's keyboard, press **Shift+F8** while playing, then **Escape → Area map**. Select an area to inspect its workload and backup status. **Save report** downloads a local JSON file.

### Compare TypeScript and Rust

Open the [offline performance report](docs/benchmarks/wasm.html) in a browser to compare zombie decisions, multiplayer replays and local WebRTC matches. The Bun results cover native programs only. The [experiment guide](docs/wasm.md) explains the results and how to repeat the tests. The regular game build and test suite need only Node and the project dependencies.

### Earlier multiplayer comparisons

Start with `npm run bench:queue -- --against=docs/benchmarks/replay-routed.json --gate`. This offline test takes about two seconds on the test Mac. It replays the same scripted controls from four 100-player games and flags delays, extra combined commands or extra traffic. It includes a real TURN delivery schedule. To see the change from the original queue, use `replay-before.json` in the same folder. See [the replay guide](docs/benchmarks.md#quick-check-for-input-changes) for what these figures cover.

Run `npm run bench:multiplayer` for three pairs of ten-player games. Each pair compares the original simulation with the measurement-only preview. To compare it with live zombie decisions, use the [sharding tests](docs/sharding.md#reproduce-the-checks). Open the printed `report.html` to compare input delay, frame time, browser CPU, uploads and recovery after the coordinator leaves. Save the matching `report.json` for comparisons with future builds. See [the benchmark guide](docs/benchmarks.md) for the 100-player test, network conditions and regression checks.

Use `npm run bench:multiplayer -- --players=10,100 --dry-run` to check the size of the test without starting browsers. Remove `--dry-run` to run the games locally. Add `--against=path/to/report.json --gate` to compare with the same setup on an earlier build and flag repeated regressions.

Try `npm run bench:compare -- docs/benchmarks/areas-before.json docs/benchmarks/areas.json` to compare the saved results offline in seconds.

The [local comparison](docs/benchmarks/routed-direct.html) and [public TURN comparison](docs/benchmarks/routed-turn.html) test the input queue and shorter updates with 100 players. See [the results](docs/benchmarks.md#results-with-shorter-updates) for the differences between the slowest guest, the typical guest and the predicted movement drawn locally.

Use `npm run bench:limits -- docs/benchmarks/areas.json --delay=120 --frame=16` to check a saved report without rerunning the games. This example flags any ordinary trial with input confirmation over 120 ms or a frame gap above 16 ms at the 95th percentile.

The saved reports cover [two camps with 10 and 100 players](docs/benchmarks/routed-rooms.html) and [one crowd with 100 players, added delay and two coordinator exits](docs/benchmarks/routed-crowd.html). The [ten-player CPU repeat](docs/benchmarks/routed-ten.html) and [100-player area repeat](docs/benchmarks/routed-preview.html) check the two initial warnings. Open the HTML files locally in a browser to use the comparisons.

On the original test Mac, rerun `npm run bench:multiplayer -- --players=10,100 --against=docs/benchmarks/routed-rooms.json --gate`. On other machines, [record a reference first](docs/benchmarks.md#run-a-comparison).

The [two-minute test](docs/benchmarks/routed-sustained.html) runs 100 full game copies. The [1,000 and 1,100 participant tests](docs/multiplayer.md#sustained-local-connections) measure local connections and recovery with three complete games and extra clients sending controls and reading updates.

Older gameplay paths are confined to [version 8 test builds](docs/sharding.md). Use `npm run bench:models -- --players=10 --models=owner,planner,first,areas` for a matched local comparison. No query parameter on the published game changes the authority model.

## Update the architecture map

The [Groma project](groma/index.md) maps the current browser game, static site and room service. The TypeScript scanner excludes tools, tests and the older benchmark paths. Its code links are for local readers. The public page reads the titles, relationships and walkthrough steps from the same export as the interactive map.

For normal builds, use the reviewed export in [assets/atlas](assets/atlas/). Only the hosted build includes the separate map page and viewer. The game and article do not download the viewer until someone opens the map.

To refresh the map, use the [Groma.md CLI](https://groma.md/) with the static export command. This release used version 0.8.0. Restore the scanner with `groma plugin install` if needed.

```sh
groma scan
groma view --plain
groma view game-browser --plain
groma view claim-a-crate
```

Check new files and the meaning of each change. Use `groma edit` and `groma add` to update the descriptions, relationships and walks. Then run the release checks.

```sh
groma scan
npm run map:export
npm run build -- --hosted
npm run test:map
```

The [export script](scripts/export-map.mjs) copies the reviewed map records and themes into an empty temporary directory before running `groma export`. A direct export in the checkout would include the game source. The script verifies that source, history and tasks are absent, removes file references and turns off polling. In the embedded copy, selections go back to the page so only one browser history entry changes per step. It compresses the static page and viewer for storage. [The hosted build](scripts/atlas.mjs) expands these files under `/atlas/` and checks the map still matches its records. [The page at /map](src/map/index.html) uses the viewer’s iframe messages for navigation. Each step has its own link. Readers without JavaScript get all six walkthroughs in text.

## Cloudflare deployment

Cloudflare serves the game from `dist/index.html`, the article at `/architecture`, the map at `/map`, and three static preview images from `dist/share/`. The Worker routes same-origin WebSocket connections at `/signal` to [one Durable Object per room](worker/index.ts). The object keeps socket identities and connection setup state through hibernation. The service also handles a change of room owner. All gameplay runs in player browsers. See the [current design and test results](docs/regions.md).

The homepage and co-op invites have distinct [Open Graph](https://ogp.me/) and X cards. The copy button and QR code use the same address, such as `/join/ABC234`. The Worker serves a small HTML page for this address. It includes the code in the canonical URL so the link still opens the right game. A preview request alone never contacts the room. It can show the same card after a game ends. Opening the link in a browser starts the usual join process. Older `/#room=ABC234` links still work and share the homepage preview.

Edit the game and invite cards in [share.ts](src/share.ts). Run `npm run cards` with Playwright Chromium installed to refresh all three images in [assets/share](assets/share/). Run `npm run test:share` to check the previews without JavaScript.

Edit the [article manuscript](docs/architecture-article.md) and the [illustrations and layout](scripts/article/). Run `npm run article:capture` if the game art or camp scenes change. Run `npm run article` to regenerate the diagrams and standalone page, then `npm run cards -- --article` to update just its share preview. The hosted build reads this standalone page. The article tests in `npm test` compare the published examples to the game rules and saved measurements. Run `npm run test:article` for browser checks or `npm run test:article -- https://blockandhorde.com/architecture` for the deployed page. Set `BROWSER=webkit` to use Playwright WebKit.

If you’re hosting a fork, give the Worker a unique name in [cloudflare.config.ts](cloudflare.config.ts). Replace `domains` with your own hostnames or remove that setting to use the Worker’s `workers.dev` address. Update the public links and sharing metadata for your site.

For a new deployment, create the leaderboard once and apply the [database migration](migrations/0001_leaderboard.sql). Use the database ID from the first command in the second command. The D1 binding in [cloudflare.config.ts](cloudflare.config.ts) selects this database by name.

```sh
npx cf d1 create --name block-and-horde-scores
npx cf d1 migrations apply "$SCORES_ID" --dir migrations
```

Sign in to your Cloudflare account and run `npm run deploy -- --dry-run` to check the build. Check `dist/` for unrelated files before publishing. Run `npm run deploy` to rebuild and publish the game, article and map.

Run `npm run dev:cloud` to test the Worker locally. Direct play works without a TURN key. Cloudflare STUN helps browsers discover their addresses. A pair first tries a direct WebRTC connection. If it is still closed two seconds after the exchange of connection details, the coordinator can ask for temporary TURN credentials. If neither side has a possible address, it can skip the two-second wait. A fresh WebRTC channel then uses Cloudflare TURN. There is no gameplay fallback over WebSockets.

For a separate deployment, configure `TURN_KEY_ID` and `TURN_KEY_API_TOKEN` as Worker secrets to enable this fallback. Only the Worker can use that API token. Never put it in the site bundle. The Worker [generates short-lived credentials](https://developers.cloudflare.com/realtime/turn/generate-credentials/) for the negotiated pair. This implementation uses a two-hour lifetime. Test unusually long sessions on the target networks before relying on them.

Room codes allow anyone with the code to join. The Worker limits connection attempts to 48 per minute per IP at each Cloudflare location. Each room also limits the rate and size of incoming messages.

### Costs

The hosted leaderboard uses [Cloudflare D1](https://developers.cloudflare.com/d1/platform/pricing/). Its usage is separate from the spending limits on Workers and Durable Objects. The public query reads up to 100 results when someone opens the board. The game sends a final result once. Scores below the cutoff skip the insert. The 1,000-game limit bounds retained games, not the number of requests.

[Static asset requests are free](https://developers.cloudflare.com/workers/platform/pricing/). WebSocket setup and elections use [Durable Object requests and active time](https://developers.cloudflare.com/durable-objects/platform/pricing/). The object stores one small record per disconnected guest until they return or leave. Only the coordinator keeps a WebSocket open during normal play. Its check every two seconds uses a [WebSocket auto-response](https://developers.cloudflare.com/durable-objects/api/state/#setwebsocketautoresponse). Guests use WebRTC for both game updates and idle checks.

**TURN is billed separately.** [Cloudflare's TURN pricing](https://developers.cloudflare.com/realtime/turn/faq/) lists $0.05 per GB after the monthly 1,000 GB allowance shared with the Realtime SFU. The Workers and Durable Objects limits do not cover TURN. Direct-first negotiation, temporary credentials, and limits on setup attempts help reduce use. They do not impose a dollar cap. Monitor actual TURN usage in Cloudflare. Application payload counters exclude transport overhead and retries.

Review [Cloudflare spending limits](https://developers.cloudflare.com/billing/manage/spend-management/) before hosting a public game. Configure them separately in your account. Other apps in the same account can also be affected.

## Other static hosting

`npm run build` creates a standalone `dist/index.html` that uses `#room=` invites on ordinary static hosts. No gameplay server, asset CDN or external library requests are needed. Both peers should use the same build. The Cloudflare deploy command and Node development server enable `/join/` invites. Other hosts can use `npm run build -- --hosted` if they also serve the invite handler from [share.ts](src/share.ts). The preview images and canonical links point to `https://blockandhorde.com`.

For invitations between devices, route `/signal` to a WebSocket service running [the signaling handler](scripts/signal.mjs) or an equivalent implementation. The development server is a local example. A separate service address can be baked into the file with `SIGNAL_URL=wss://example.org/signal npm run build`. The URL must be public and contain no secrets. No session data survives a service restart. A static site without signaling can use another tab of the same browser over BroadcastChannel where supported.

The WebSocket setup uses [game version 18](src/version.ts). People in one room need matching rules and message formats. When publishing a build, update the signaling service and website together. Older rooms can finish with the earlier rules. To switch versions, refresh all pages and start a new room.

1. The creator opens `/signal?room=ABC234&role=host&v=10`. A guest uses `role=join`. The service sends `ready` with a stable player number. The first owner is player 1. Later owners keep their own numbers.
2. The owner receives `hello` and sends an `offer`. Each guest returns an `answer`. The service identifies the guest by its socket. A direct peer can negotiate on behalf of assigned children. A bounded `restart` request lets the owner move a broken link.
3. With TURN enabled, the service supplies address discovery settings before negotiation. After a direct answer, one `turn` request can return temporary credentials to the pair for a relay-only retry. The service never receives game frames.
4. After receiving lobby state or a first view, a guest can send `standby` with `detach: true`. The service saves its seat, acknowledges it and closes the socket. Game traffic and idle checks continue over WebRTC. The guest reopens signaling with a private key if the link fails or the room needs another owner. The key stays out of URLs and invites. The owner sends `release` when a player leaves.
5. The room owner checks its connection every two seconds. After 7.5 seconds without a confirmed check it loses permission to advance play or renew assignments. An unexpected WebSocket loss gives that browser 8.5 seconds to reconnect. If the owner leaves or loses its authority, the service collects votes from returning players.
6. The elected owner collects reports on which area records survived. The latest verifiable copies can move directly to new owners. If too few browsers can run the fight, the room owner can reassemble one area. See [recovery and limits](docs/regions.md#recovery-and-limits).

Room creation, joining and recovery share a limit of 100 direct connections and 16 children per helper. This allows up to 1,701 seats including the coordinator. It is a safety limit. Performance depends on the devices, network and game load.

Each [area](docs/regions.md) runs movement, combat, construction and pickups within its boundaries. A player predicts local movement and sees a view around their character. With one area the room owner reuses the room links for play. When several area owners share the arena, the room owner grants each assignment a short period of authority and receives its own camera view. The area browsers exchange updates directly over WebRTC.

The offline file and the Node development server use no external address discovery or relay service by default. You can supply `STUN_URL` at build time to help discover public addresses. A reachable signaling endpoint alone cannot guarantee a connection between browsers.

## Verify

```sh
npm run check
npm test
npm run bench
npm run bench:balance
npx playwright install chromium
npm run test:browser
npm run test:debug
npm run test:debug -- --worker
npm run test:coordinator
npm run test:share
npm run test:map
npm run test:qr
npm run test:mobile
npm run test:guide
npm run test:loot
npm run test:leaderboard
npm run test:music
npm run test:network
npm run bench:repair
npm run test:rewind
npm run test:placement
npm run test:shards
npm run test:authority
npm run test:first -- --rematch
npm run test:pacing
npm run test:spectate
npm run test:spectate -- --loopback-turn
npm run test:hosted -- --touch
npm run test:hosted -- --split --reload --finish
npm run test:refresh -- --slow
npm run test:refresh -- --local
npm run test:regions -- --auto --players=10 --natural --steady --seconds=6 --rtt=40 --gate
npm run test:regions -- --auto --players=32 --instant --combat --rtt=40 --gate
npm run bench:regions -- --players=100 --gate
npm run test:bench-ui
npm run test:load -- --players=10 --seconds=15
```

Run `npm run test:pacing` to check how smooth the first wave looks in co-op. Two browsers move and shoot with an 8 ms round trip and a 110 ms packet delay every 2.2 seconds. The test measures camera movement and animation separately from frame rate, so it catches a frozen scene even if the browser keeps drawing. Set `BROWSER=webkit` to run the guest in WebKit.

The network, placement, authority and rewind suites retain the earlier shared simulation for regression testing. The area and first-room tests exercise the production rules. The network suite includes `npm run test:resilience` for interrupted joins, silent links and split groups. Use `npm run test:resilience -- --worker` to repeat these cases against the local Cloudflare emulator. Run `npm run test:background` for hidden and frozen tabs in a real Chromium window and `npm run test:joins` for 98 simultaneous arrivals. The Worker tests use local mocks for TURN. They cover elections, setup limits, version checks and rejecting invalid messages. See [the load-test commands and results](docs/multiplayer.md) for the larger scenarios. To check a running deployment, use the commands below.

```sh
site=https://blockandhorde.com/
npm run test:share -- "$site"
npm run test:map -- "$site"
npm run test:qr -- "$site"
npm run test:mobile -- "$site"
npm run test:guide -- "$site"
npm run test:music -- "$site"
npm run test:cloud -- "$site"
npm run test:cloud -- "$site" --relay
npm run test:cloud -- "$site" --touch
```

The QR test decodes screenshots from different screen sizes and opens the scanned link in a second browser session. The mobile test checks manual aim and text selection in a phone-sized browser. Local runs also check held controls across wave changes, equipment hit areas, wall previews, grenade distance and bazooka release. Chromium also tests pinch, two-thumb play, interrupted touches, screen rotation and menu scrolling. The music test measures the music and effects separately and checks that the controls keep their settings after a reload.

The cloud tests create and close a fresh room. They require a direct connection by default. Pass `--relay` to force real TURN traffic or `--touch` to test a guest building and firing with mobile controls. You can combine both options. Set `BROWSER=webkit` to use WebKit for the mobile or music test, or for the guest in a cloud or live QR test.

The benchmark measures just the simulation with 1,000 active zombies. The browser test builds the offline file, runs it, then serves a test-only build on a temporary local port. It exercises solo play, wave rewards, equipment switching, ammo, building, invites, co-op, live joins and departures, a forced state mismatch, loss of signaling, restarts, touch controls and a four-second dense crowd run. The latter uses two local browser sessions with invulnerable scripted players. Its frame counts measure browser animation callbacks. Actual screen presentation, longer sessions, remote connections and low-end hardware need separate testing.

## Scope of this build

This is a fresh playable version. The current brief takes priority over [the earlier requirements](docs/business-requirements.md), including features in that document that are still planned. The scope is one arena, five zombie types, six weapons, four wall types, solo and browser co-op. The earlier full release checklist and missing linked documents are outside this milestone.

## License

The [MIT license](LICENSE) covers the Block & Horde source code, documentation and original game assets, including the [title art](assets/README.md). You can use, modify and distribute them, including commercially. Keep the copyright and permission notice with copies or substantial portions.

Third-party components keep their own licenses. The game embeds the notices for Jersey 10, Silkscreen and uqr. The [Groma viewer](assets/atlas/LICENSE) has its own MIT notice.
