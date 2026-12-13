# Block & Horde

One endless 2D zombie siege. Play solo or invite friends mid-wave. The fighters are the objective. A wall buys time, and the crowd behind it keeps growing.

Choose **Behind the game** on the home screen to read [Who gets the crate when the host closes the tab?](https://blockandhorde.com/architecture). It follows a player’s move through a change of host. The [offline edition](docs/architecture-article.html) includes the diagrams. The [Markdown source](docs/architecture-article.md) links to the code and a runnable example.

## Play

Open [the live game](https://blockandhorde.com/) on both devices for co-op. For offline play, open [the standalone game](dist/index.html) in a browser after building. The single HTML file includes the game, cover, fonts and sounds. A player needs no installation or account.

Open the [Field guide](https://blockandhorde.com/#guide) next to **How to play** to compare zombies, weapons and defenses. Select any row for a larger preview and a tip. Copy the address to share that entry. The guide also works offline.

Every run starts with **15 seconds of Build Time**. Use the team's 12 planks to put up barricades before any zombies arrive. Right-click nearby, press **B** or tap the hammer to build. The current host can choose **Start wave 1** or press **Enter** to skip the countdown. Friends who join during Build Time see the same walls and time left. Later breaks last eight seconds.

Use the music note to turn the soundtrack on or off. The speaker controls sound effects. Both switches are also in the pause menu. The browser remembers each setting separately.

Music starts after you interact with the game. It builds as zombies close in or your health drops, eases off while you rebuild and counts down to the next wave with drums.

| Action           | Desktop                                    | Touch                    |
| ---------------- | ------------------------------------------ | ------------------------ |
| Move             | WASD or arrows                             | Left stick               |
| Pick equipment   | 1–9 and 0 or click a slot                        | Tap a slot               |
| Cycle equipment  | Mouse wheel or [ and ]                     | Tap a slot               |
| Aim and fire     | Hold left click                            | Drag the right stick     |
| Auto-fire nearby | Hold Space                                 | —                        |
| Grenade          | G at the cursor or select 5 and click      | Select 5 and tap ground  |
| Toggle building  | B                                          | Hammer                   |
| Place or repair  | Click in build mode or right-click anytime | Tap nearby in build mode |
| Rotate wall      | Q turns left and E turns right in build mode | Turn arrow             |
| Salvage          | X with the cursor over a wall              | Minus, then tap a wall   |
| Revive a friend  | Stay close and avoid hits for two seconds  | Same                     |
| Pause or leave   | Escape or the pause button                 | Pause button             |

On touch screens, the left stick moves you and the right stick fires in the direction you drag. A gold marker shows your aim. Release the stick or return it to the center to stop firing. Dragging it while building or holding a grenade switches back to your last gun. Tap the ground to build, repair, salvage or throw a selected grenade.

The game blocks accidental pinch and double-tap zoom on touch screens. During play it also blocks text selection and browser copy menus. You can still scroll through menus, edit names and copy invites. Device accessibility zoom can still take priority.

On desktop, use precise aim for longer range and a faster firing rate. Auto-fire covers nearby enemies while you move or build. B switches between your last weapon and your last building. The bar shows the selected item and its ammo or plank cost.

| Slot | Item | Rules |
| --- | --- | --- |
| 1 | Pistol | Unlimited ammo. Hits one zombie per shot. |
| 2 | Pulse | Hits up to two zombies in a line for 2 damage each. Holds 60 shots and gets 32 back per wave. |
| 3 | Barricade | Costs 2 planks, has 360 health and repairs for 190. Salvage returns 1 plank. |
| 4 | Fortified wall | Costs 5 planks, has 1,000 health and repairs for 300. Salvage returns 2 planks. |
| 5 | Grenade | Each player starts with 3 and gets 1 back after each wave, up to 3. |

### Gold crates

The first zombie your team kills always drops a [gold crate](docs/gold-crate.png) where it falls. Look for the lightning bolt and the yellow arrow. When every crate is out of view, an arrow near your player points toward the closest one. The bar under a crate turns orange for its last three seconds.

Run over the crate within **12 seconds** to claim it. You cannot reach through a barricade. Leave a gap or salvage a section to get out. The first player there gets up to **25 health**, ammo for unlocked gear and **five seconds of double fire rate**. The boost works even at full health and ammo. Another pickup refreshes it to five seconds. Build breaks pause the boost, but crates on the ground still expire.

Each pickup can restore 16 Pulse shots, 5 shells, 1 grenade, 1 rocket and 42 minigun rounds, up to the normal limits. The brown boxes already on the map are scenery.

### Wave rewards

Every player gets the new slot as soon as the team clears its wave. Click or tap the unlock notice to equip it. You can build during breaks. Firing resumes when the next wave starts. Empty guns switch back to the pistol. A late joiner gets the current set with full ammo. Restarting resets the team to slots 1–5.

| Clear wave | Key | Unlock | In play |
| --- | --- | --- | --- |
| 1 | 6 | Shotgun | A wide spread of seven pellets at close range. Each pellet stops at the first zombie. Holds 20 shells and gets 10 back per wave. |
| 2 | 7 | Spike wall | Costs 4 planks, has 112 health and repairs for 28. Each zombie attacking it takes 1 damage. Salvage returns 2 planks. |
| 3 | 8 | Bazooka | A rocket bursts at the target, the first zombie or solid scenery. Deals 5 damage within six cells. Holds 5 rockets and gets 2 back per wave. |
| 4 | 9 | Blast wall | Costs 5 planks. A zombie attack or nearby explosion starts a 0.3-second countdown. Deals 4 damage within five cells and triggers nearby blast walls. Salvage returns 2 planks before it triggers. |
| 5 | 0 | Minigun | Rapid fire hits up to two zombies in a line for 1 damage each. Holds 180 rounds and gets 84 back per wave. |

Friendly fire is off. Players and ordinary walls are safe from team attacks. Grenades and rockets can trigger blast walls. A grenade clears the marked area after a short delay. It deals 3 damage to each zombie inside, so a healthy Armored zombie can survive the burst. Holding auto-fire still uses the last selected gun. G works while building and keeps the selected item. Empty slots are skipped until they refill.

Eight team kills earn one shared plank. Clear a wave for health, ammo, up to three planks and eight seconds to rebuild. Plank rewards pause at 24 solo, plus 12 per friend. Spending below that limit resumes rewards. Salvage still returns wood and the team keeps its savings if a player leaves.

Repairing a damaged wall costs one plank. Right-clicking with a weapon selected builds a basic barricade or repairs an existing wall. You can fire over every type of wall. A packed crowd breaks a wall faster.

## Zombie waves

Each type keeps the same stats for the whole game. A new type starts with a 4% share of spawns. Its share grows by three percentage points per wave up to the limit below. Walkers fill all remaining places. Larger waves keep adding more zombies after the mix reaches its limits.

| First wave | Zombie | Steps per cell at 30 steps per second | Health | Bite | Wall damage | Maximum share | Crate chance |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Walker | 20 | 1 | 10 | 4 | All remaining places | 2% |
| 3 | Runner | 8 | 1 | 8 | 4 | 26% | 5% |
| 5 | Brute | 23 | 3 | 24 | 24 | 17% | 9% |
| 8 | Armored | 18 | 5 | 14 | 8 | 18% | 13% |
| 12 | Ravager | 10 | 3 | 20 | 10 | 23% | 18% |

After the guaranteed first drop, these chances apply when there is room for a crate. Solo drops are at least eight seconds apart. A larger group gets a shorter wait. Four players wait at least four seconds. Crates must be at least three cells apart.

Brutes and Armored zombies resist knockback. By wave 19, special types account for 84 of every 100 spawns. Zombies can take short detours around abandoned walls. They still attack walls near players and push through a closed perimeter.

Wave one has 38 walkers per player. Later waves grow more slowly for groups above six. A new teammate adds to the remaining wave immediately when the team grows beyond its previous high for the wave. Departures reduce the difficulty from the next wave.

## Co-op

Recovering from a bite or a revive delays your next rescue. Once you recover, stay close to a fallen friend for two seconds without taking a hit. Clearing a wave brings fallen teammates back too.

Open **Play co-op → Create game**. Friends can scan the QR code with a phone camera, open the invite link or enter the six-character game code. **Pause → Invite friends** shows the same options during a run. Your browser creates the QR code from the invite link. It appears on the public site and on shared LAN addresses. Offline files and localhost links only work on the same device, so those lobbies skip the QR code.

You can set an optional name of up to 12 characters in **Play co-op**, the lobby or **Pause**. Your browser remembers it for future games. The lobby only shows how many players are ready. Teammates see your name in the game. Small groups also have a team health panel. Matching names get a number. Clear your name to use your player number again. Names stay out of invite links and QR codes.

You can start immediately. Whoever leads the game can pause, invite friends and restart. In an online room, **Leave game** lets the others keep playing. If the leader closes their tab, the group can choose a replacement automatically. Expect a short reconnection. Keep using the same invite. When the last player leaves, the run ends.

The replacement takes over from their last confirmed copy. A few recent actions can be lost after a sudden exit. Changing leaders requires a working connection to the room service and a surviving browser with a game copy. Short interruptions reconnect automatically. If your place expires, use **Try again** to rejoin the same game. On an offline file shared between tabs, keep the first tab open.

Your own marker is gold. In a small group, check a teammate's marker above their character or beside their health. Crowded games show fewer labels to keep the action visible. A marker describes the player's link to the room or to a teammate forwarding their updates.

| Marker | Connection |
| --- | --- |
| Green diamond | **LAN** — the browsers appear to be using a local network. |
| Blue triangle | **Online** — the players connected directly using an address discovered through STUN. |
| Purple square | **Relayed** — Cloudflare TURN forwards encrypted WebRTC traffic. |
| Gray bar | **Direct** — the browsers are connected but the route is unclear. |

LAN detection is an estimate based on the [connection the browser selected](https://developer.mozilla.org/en-US/docs/Web/API/RTCIceCandidate/type). Private networks, VPNs and browser privacy settings can make it hard to tell. The marker updates share only the player number and connection type. Where available, the time in milliseconds measures the round trip from your browser to that player. A relayed connection may add delay. The WebSocket service never carries game inputs or world updates.

Each wave counts the highest number of simultaneous players so far. A new peak adds pressure to the remaining wave immediately. Departures take effect at the start of the next wave. A replacement filling a vacant place cannot increase the same wave twice. Downed players count until they leave and can revive beside a teammate or at the next break.

The results show the wave reached, team kills, time and local best. **Copy result** lets groups compare runs. Scores are local and unverified.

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

Start with `npm run bench:queue -- --against=docs/benchmarks/replay-routed.json --gate`. This offline test takes about two seconds on the test Mac. It replays the same scripted controls from four 100-player games and flags delays, extra combined commands or extra traffic. It includes a real TURN delivery schedule. To see the change from the original queue, use `replay-before.json` in the same folder. See [the replay guide](docs/benchmarks.md#quick-check-for-input-changes) for what these figures cover.

Run `npm run bench:multiplayer` for three pairs of ten-player games. Each pair tests the ordinary game and an optional area preview. Open the printed `report.html` to compare input delay, frame time, browser CPU, uploads and recovery after the coordinator leaves. Save the matching `report.json` for comparisons with future builds. See [the benchmark guide](docs/benchmarks.md) for the 100-player test, network conditions and regression checks.

Use `npm run bench:multiplayer -- --players=10,100 --dry-run` to check the size of the test without starting browsers. Remove `--dry-run` to run the games locally. Add `--against=path/to/report.json --gate` to compare with the same setup on an earlier build and flag repeated regressions.

Try `npm run bench:compare -- docs/benchmarks/areas-before.json docs/benchmarks/areas.json` to compare the saved results offline in seconds.

The [local comparison](docs/benchmarks/routed-direct.html) and [public TURN comparison](docs/benchmarks/routed-turn.html) test the input queue and shorter updates with 100 players. See [the results](docs/benchmarks.md#results-with-shorter-updates) for the differences between the slowest guest, the typical guest and the predicted movement drawn locally.

Use `npm run bench:limits -- docs/benchmarks/areas.json --delay=120 --frame=16` to check a saved report without rerunning the games. This example flags any ordinary trial with input confirmation over 120 ms or a frame gap above 16 ms at the 95th percentile.

The saved reports cover [two camps with 10 and 100 players](docs/benchmarks/routed-rooms.html) and [one crowd with 100 players, added delay and two coordinator exits](docs/benchmarks/routed-crowd.html). The [ten-player CPU repeat](docs/benchmarks/routed-ten.html) and [100-player area repeat](docs/benchmarks/routed-preview.html) check the two initial warnings. Open the HTML files locally in a browser to use the comparisons.

On the original test Mac, rerun `npm run bench:multiplayer -- --players=10,100 --against=docs/benchmarks/routed-rooms.json --gate`. On other machines, [record a reference first](docs/benchmarks.md#run-a-comparison).

The [two-minute test](docs/benchmarks/routed-sustained.html) runs 100 full game copies. The [1,000 and 1,100 participant tests](docs/multiplayer.md#sustained-local-connections) measure local connections and recovery with three complete games and extra clients sending controls and reading updates.

To see proposed area owners during a real match, open the preview [online](https://blockandhorde.com/?placement=1) or [locally](http://127.0.0.1:5173/?placement=1), create a co-op room and invite another player. Play for a few seconds, then choose **Pause → Area map**. One browser still orders the whole game. The [area preview](docs/placement.md) measures the proposed split without changing who decides what happens.

## Cloudflare deployment

Cloudflare serves the game from `dist/index.html`, the article at `/architecture` from `dist/architecture.html`, and three static preview images from `dist/share/`. The Worker routes same-origin WebSocket connections at `/signal` to [one Durable Object per room](worker/index.ts). The object keeps socket identities and connection setup state through hibernation. The service also handles a change of room owner. All gameplay runs in player browsers. See [the design](docs/peer-world.md) and [the multiplayer tests](docs/multiplayer.md).

The homepage and co-op invites have distinct [Open Graph](https://ogp.me/) and X cards. The copy button and QR code use the same address, such as `/join/ABC234`. The Worker serves a small HTML page for this address. It includes the code in the canonical URL so the link still opens the right game. A preview request alone never contacts the room. It can show the same card after a game ends. Opening the link in a browser starts the usual join process. Older `/#room=ABC234` links still work and share the homepage preview.

Edit the game and invite cards in [share.ts](src/share.ts). The article has its own card in the head of [the reading copy](docs/architecture-article.html). The build uses this copy directly, so keep it in sync with the Markdown. Run `npm run cards` with Playwright Chromium installed to refresh the three images in [assets/share](assets/share/). Run `npm run test:share` to check the previews without JavaScript.

The [Worker configuration](cloudflare.config.ts) connects `blockandhorde.com` and `www.blockandhorde.com` as Cloudflare Custom Domains. Both serve the same game and share rooms with the [original workers.dev address](https://block-and-horde.pirate-labs.workers.dev/). The Cloudflare zone's **Use HTTPS for Block and Horde** redirect rule upgrades HTTP on those two custom hostnames.

With the Cloudflare CLI signed in to the same account, run `npm run deploy` to rebuild and publish updates to all three addresses. Check `dist/` for unrelated files before publishing. To check a build without publishing, run `npm run deploy -- --dry-run`.

Run `npm run dev:cloud` to test the Worker locally. Direct play works without a TURN key. Cloudflare STUN helps browsers discover their addresses. A pair first tries a direct WebRTC connection. If it is still closed two seconds after the exchange of connection details, the coordinator can ask for temporary TURN credentials. If neither side has a possible address, it can skip the two-second wait. A fresh WebRTC channel then uses Cloudflare TURN. There is no gameplay fallback over WebSockets.

For a separate deployment, configure `TURN_KEY_ID` and `TURN_KEY_API_TOKEN` as Worker secrets to enable this fallback. Only the Worker can use that API token. Never put it in the site bundle. The Worker [generates short-lived credentials](https://developers.cloudflare.com/realtime/turn/generate-credentials/) for the negotiated pair. This implementation uses a two-hour lifetime. Test unusually long sessions on the target networks before relying on them.

Room codes allow anyone with the code to join. The Worker limits connection attempts to 48 per minute per IP at each Cloudflare location. Each room also limits the rate and size of incoming messages.

### Costs

[Static asset requests are free](https://developers.cloudflare.com/workers/platform/pricing/). WebSocket setup and elections use [Durable Object requests and active time](https://developers.cloudflare.com/durable-objects/platform/pricing/). Only the coordinator sends a regular connection check, about once every two seconds. The Worker uses a [WebSocket auto-response](https://developers.cloudflare.com/durable-objects/api/state/#setwebsocketautoresponse) for it. Simulation steps still travel only between players.

**TURN is billed separately.** [Cloudflare's TURN pricing](https://developers.cloudflare.com/realtime/turn/faq/) lists $0.05 per GB after the monthly 1,000 GB allowance shared with the Realtime SFU. The Workers and Durable Objects limits do not cover TURN. Direct-first negotiation, temporary credentials, and limits on setup attempts help reduce use. They do not impose a dollar cap. Monitor actual TURN usage in Cloudflare. Application payload counters exclude transport overhead and retries.

As of December 12, 2026, the production account has two [Cloudflare spending limits](https://developers.cloudflare.com/billing/manage/spend-management/), $5 each for Workers and Durable Objects above the included usage. These settings are shared with other apps in the same account. They are managed separately from the deployment. Reaching either limit can interrupt other sites until the next billing period. The $5 base plan, stored data and other services are separate. Enforcement can lag, so the limits do not guarantee a maximum invoice.

## Other static hosting

`npm run build` creates a standalone `dist/index.html` that uses `#room=` invites on ordinary static hosts. No gameplay server, asset CDN or external library requests are needed. Both peers should use the same build. The Cloudflare deploy command and Node development server enable `/join/` invites. Other hosts can use `npm run build -- --hosted` if they also serve the invite handler from [share.ts](src/share.ts). The preview images and canonical links point to `https://blockandhorde.com`.

For invitations between devices, route `/signal` to a WebSocket service running [the signaling handler](scripts/signal.mjs) or an equivalent implementation. The development server is a local example. A separate service address can be baked into the file with `SIGNAL_URL=wss://example.org/signal npm run build`. The URL must be public and contain no secrets. No session data survives a service restart. A static site without signaling can use another tab of the same browser over BroadcastChannel where supported.

The WebSocket setup uses [game version 5](src/version.ts). Each browser runs the simulation, so players in one room need matching rules. An older room can finish with the earlier rules. To switch versions, refresh all pages and start a new room.

1. The creator opens `/signal?room=ABC234&role=host&v=5`. A guest uses `role=join`. The service sends `ready` with a stable player number. The first owner is player 1. Later owners keep their own numbers.
2. The owner receives `hello` and sends an `offer`. Each guest returns an `answer`. The service identifies the guest by its socket. A direct peer can negotiate on behalf of assigned children. A bounded `restart` request lets the owner move a broken link.
3. With TURN enabled, the service supplies address discovery settings before negotiation. After a direct answer, one `turn` request can return temporary credentials to the pair for a relay-only retry. The service never receives game frames.
4. After receiving a lobby or game copy, a guest sends `standby`. Successful setup resets the count of consecutive failures. A private key lets the same page reclaim a dropped signaling connection for up to 8.5 seconds. The key stays out of URLs and invites.
5. The coordinator confirms its connection every two seconds. It stops advancing the game if its last confirmed check is 7.5 seconds old. When the coordinator leaves or its authority expires, the service opens a vote. The [handoff rules](docs/peer-world.md#when-the-creator-closes-the-tab) explain how the service selects a single successor and handles missing votes.
6. The replacement sends a checksum, roster and up to 12 recent steps. Matching copies keep the local game. A browser that is behind can replay missing steps. One that is slightly ahead can replay from a recent local save. A failed check requests a private copy. A player still joining receives their own copy after the others resume.

Room creation, joining and recovery share a limit of 100 direct connections and 16 children per helper. This allows up to 1,701 seats including the coordinator. It is a safety limit. Performance depends on the devices, network and game load. See the [recovery tests](docs/multiplayer.md#recovery-under-faults).

The active coordinator orders 30 simulation steps per second. Every full browser runs the same game, checks for drift, predicts local movement and shot effects, and smooths other players' movement. The large-room forwarding layer reduces the number of copies the coordinator must send. All browsers still simulate the entire arena. The distributed area design in [the architecture notes](docs/peer-world.md) is a later stage.

The offline file and the Node development server use no external address discovery or relay service by default. You can supply `STUN_URL` at build time to help discover public addresses. A reachable signaling endpoint alone cannot guarantee a connection between browsers.

## Verify

```sh
npm run check
npm test
npm run bench
npm run bench:balance
npx playwright install chromium
npm run test:browser
npm run test:share
npm run test:qr
npm run test:mobile
npm run test:guide
npm run test:loot
npm run test:music
npm run test:network
npm run bench:repair
npm run test:rewind
npm run test:placement
npm run test:bench-ui
npm run test:load -- --players=10 --seconds=15
```

The network suite includes `npm run test:resilience` for interrupted joins, silent links and split groups. Use `npm run test:resilience -- --worker` to repeat these cases against the local Cloudflare emulator. Run `npm run test:background` for hidden and frozen tabs in a real Chromium window and `npm run test:joins` for 98 simultaneous arrivals. The Worker tests use local mocks for TURN. They cover elections, setup limits, version checks and rejecting invalid messages. See [the load-test commands and results](docs/multiplayer.md) for the larger scenarios. To check a running deployment, use the commands below.

```sh
site=https://blockandhorde.com/
npm run test:share -- "$site"
npm run test:qr -- "$site"
npm run test:mobile -- "$site"
npm run test:guide -- "$site"
npm run test:music -- "$site"
npm run test:cloud -- "$site"
npm run test:cloud -- "$site" --relay
npm run test:cloud -- "$site" --touch
```

The QR test decodes screenshots from different screen sizes and opens the scanned link in a second browser session. The mobile test checks manual aim and text selection in a phone-sized browser. Chromium also tests pinch, two-thumb play, cancelled touches and menu scrolling. The music test measures the music and effects separately and checks that the controls keep their settings after a reload.

The cloud tests create and close a fresh room. They require a direct connection by default. Pass `--relay` to force real TURN traffic or `--touch` to test a guest building and firing with mobile controls. You can combine both options. Set `BROWSER=webkit` to use WebKit for the mobile or music test, or for the guest in a cloud or live QR test.

The benchmark measures just the simulation with 1,000 active zombies of all five types. The browser test builds the offline file, runs it, then serves a test-only build on a temporary local port. It exercises solo play, wave rewards, equipment switching, ammo, building, invites, co-op, live joins and departures, a forced state mismatch, loss of signaling, restarts, touch controls and a four-second dense crowd run. The latter uses two local browser sessions with invulnerable scripted players. Its frame counts measure browser animation callbacks. Actual screen presentation, longer sessions, remote connections and low-end hardware need separate testing.

## Scope of this build

This is a fresh playable version. The current brief takes priority over [the earlier requirements](docs/business-requirements.md), including features in that document that are still planned. The scope is one arena, five zombie types, six weapons, four wall types, solo and browser co-op. The earlier full release checklist and missing linked documents are outside this milestone.

[Title art and prompt](assets/README.md). Jersey 10 and Silkscreen are bundled from Fontsource with their open font licenses embedded in the HTML.
