# Developing, Testing & Hosting Block & Horde

This guide holds the full developer reference for Block & Horde: local setup, balance and multiplayer benchmarks, TypeScript vs. Rust/WASM comparisons, updating the Groma architecture map, Cloudflare deployment, static hosting, signaling protocol details, and the complete verification matrix.

**Contents**

- [Local development](#local-development)
- [Try a live host handoff](#try-a-live-host-handoff)
- [Benchmarks and experiments](#benchmarks-and-experiments)
  - [Character art and rendering speed](#character-art-and-rendering-speed)
  - [Original Colossus experiment](#original-colossus-experiment)
  - [Game balance](#game-balance)
  - [Multiplayer areas and Web Worker](#multiplayer-areas-and-web-worker)
  - [TypeScript vs. Rust (WASM)](#typescript-vs-rust-wasm)
  - [Earlier multiplayer comparisons](#earlier-multiplayer-comparisons)
- [Update the architecture map](#update-the-architecture-map)
- [Update share cards and the architecture article](#update-share-cards-and-the-architecture-article)
- [Cloudflare deployment](#cloudflare-deployment)
  - [Costs and spending limits](#costs-and-spending-limits)
- [Other static hosting and signaling protocol](#other-static-hosting-and-signaling-protocol)
- [Verification matrix](#verification-matrix)

---

## Local development

Use **Node 24.22+** on the Node 24 line for npm and the Cloudflare CLI. From the repository root:

```sh
npm ci
npm run dev
```

Open [http://127.0.0.1:5173/](http://127.0.0.1:5173/). Edits in `src/` rebuild the page automatically; refresh the browser to load changes. Restart `npm run dev` after changing build scripts or config files.

For playtesting across devices on a trusted LAN:

```sh
HOST=0.0.0.0 PORT=5173 npm run dev
```

Open the machine's LAN IP on both devices so generated invites and QR codes use a reachable address (loopback links only work on the same device).

To build a single standalone offline HTML file (`dist/index.html`) containing the game, cover art, embedded fonts, Web Worker bundle, and procedural audio:

```sh
npm run build
```

---

## Try a live host handoff

Open the [Debug room](https://blockandhorde.com/#debug) from **Play co-op**, or use [http://127.0.0.1:5173/#debug](http://127.0.0.1:5173/#debug) with `npm run dev`. Switching hosts requires the signaling service (the offline HTML file cannot switch hosts).

1. Choose **Quick test** to spawn two moving local test players on this device, or **Invite friends** to use a code, link, or QR code. Everyone joining a debug room gets the debug tools.
2. Walk across a dotted area border. A label like **A2 / P3** means player 3 runs area 2. The overview shows the full map, your camera, and players in view. **Input via** shows which browser receives your controls (this can stay the same even as you cross a border).
3. Select **Pass** beside any player to hand off hosting while keeping every seat intact. Pass back to yourself or select **Drop host** on a local test player to watch the remaining browsers elect a replacement. **Drop** can also disconnect an area owner. Only the device that created a test player can disconnect it; to test a real host leaving, close its tab.
4. To simulate a vanished host, pass to a test player and choose **Cut host link**. The room waits about nine seconds for reconnection before electing a new owner.
5. Add up to four local test players to watch the map split again. Inspect **Room events** for transition ordering and recovery times, or open **Pause -> Area map -> Save report** to download a JSON snapshot of area owners, backups, and workload.

Press **F8** (or tap **Debug**) to toggle the debug panel. The host can start wave 1 anytime during the five-minute debug build window, and debug runs never overwrite your best score. Debug rooms can split with 3 players and request additional areas at 4 and 5 players while applying the usual speed and connection checks. A **term** counts host changes; the **map** number increments on each new area assignment.

In a regular online match, the room owner can also press **Shift+F8** while playing, then **Escape -> Area map** to inspect live area workloads and backup status or save a JSON report.

---

## Benchmarks and experiments

### Character art and rendering speed

The game draws six survivors and eight zombie types from one lossless WebP sheet. Each body has 16 views. The Colossus braces and charges along the four possible lanes. Held weapons rotate independently with the exact aim. Other players turn based on movement and confirmed shots already available in the browser. Turning and walking need no extra network messages.

The survivors share [one palette list](../src/survivors.ts) across the exporter, picker and fallback sprites. The browser saves a chosen preset in `bh-preset` with the same storage helpers as `bh-name`. Auto uses the room seat number. The host shares each choice with the name, including for unnamed players. Scores exclude presets.

The hosted game loads `assets/actors.webp` separately. The offline and OpenGame builds embed the sheet. All builds include the coordinates from `assets/actors.json`. While the image loads, or if it fails to decode, the original pixel drawings work offline. To change the art, edit the models under `scripts/sprites/` and run the exporter. Only the exporter needs the `cwebp` and `dwebp` commands from libwebp. On first use it downloads a pinned copy of Daniel White's [Sprite Stacking](https://github.com/danielwh2/sprite-stacking) tools and license, then checks their hashes. Regular game builds use the files in the repository.

```sh
npm run sprites:build
npx playwright install chromium webkit
npm run test:guide
npm run bench:sprites:cast -- pairs 4
npm run bench:sprites:cast -- blocks 4
```

The exporter verifies 1,936 frames, including damage flashes, checks for clipped outlines and compares the decoded pixels with the source. Keep the two generated files together.

The cast benchmark reads the earlier renderer from Git revision `16dbfe9` and builds it alongside the current renderer. It uses the same scene, game state, font and canvas for both. The preflight checks world checksums, sprite counts, all 16 player directions and every zombie type. The opening scene has two players and 40 Walkers. The other three scenes are described below. Offscreen characters still count toward the total. The report also gives the largest number drawn in one frame.

`pairs` alternates the order for each pair of frames. `blocks` runs each renderer through a 96-frame sequence before switching. The number sets the repetitions. Set `BROWSER=chromium` or `BROWSER=webkit` to run a single engine. Set `VIEW=desktop` or `VIEW=phone` to run one layout. Reports in `tmp/sprites/roster/` contain every sample. Draw time covers the calls to the canvas. Frame gaps also include work the browser schedules between draws. Phone layouts use touch settings on the test computer. The benchmark excludes networking, sound and the game simulation.

To compare the two versions on a real device, run `npm run bench:sprites:cast -- --build-only` and open `tmp/sprites/roster/index.html`. The buttons show the same frame with the old and new art. **Test this browser** runs four full sequences per version in the Horde scene. It reports mean draw time, the 95th percentile of frame gaps and the number of gaps over 25 ms. Keep the tab visible and the screen orientation fixed.

On trusted Wi-Fi you can also run `HOST=0.0.0.0 npm run bench:sprites:cast -- --serve` and open the computer’s LAN address on port 5174. The server exposes only the test page.

### Original Colossus experiment

This older experiment changes just the charging Colossus. **PNG** uses prototype images exported before play. **Live** draws the layers again for each visible charging Colossus. The other actors use the original pixel drawings. This experiment shares the exporter's cache of Sprite Stacking tools.

```sh
npm run bench:sprites                         # Chromium, desktop and phone layouts
BROWSER=chromium,webkit npm run bench:sprites -- --full  # All six rendering orders
npm run bench:sprites -- --build-only         # Standalone preview without browser tests
```

Open `tmp/sprites/index.html` to scrub through a charge, compare directions, or run the test in your own browser. The automated test checks pixel equality and saves all frame samples to `tmp/sprites/report.json`. To measure a physical phone on trusted Wi-Fi, run `HOST=0.0.0.0 npm run bench:sprites -- --serve` and open the computer’s LAN address on port 5174. This serves only the test page.

Duo has two players and 112 zombies including one charging Colossus. Horde has 100 players and 1,400 zombies including four charging giants. Stress forces 24 charges into the same crowd. Both benchmarks use the normal camera.

### Game balance

Run repeatable solo, two-player, and four-player simulations:

```sh
npm run bench:balance
```

See the [balance guide](balance.md) to compare weapons, camps, supply runs, and larger groups across builds.

### Multiplayer areas and Web Worker

Version 40 runs all co-op sessions across [one or more independently owned areas](regions.md) inside a [Web Worker](regions.md#inside-one-browser) on a separate browser thread (falling back to the main thread if workers are blocked).

- **Build, backup loss, owner change, and rematch:**
  ```sh
  npm run test:first -- --lost-save --rematch
  ```
- **Live split and collapse (20 -> 21 -> 16 players under combat at 40 ms RTT):**
  ```sh
  npm run test:regions -- --auto --players=21 --links=100 --start-with=20 --collapse --render=10 --seconds=4 --combat --rtt=40
  ```
- **Web Worker startup, busy page, recovery, and offline build:**
  ```sh
  npm run test:coordinator
  ```
- **Cross-engine handoff (Chromium -> WebKit; set `BROWSER=webkit` to reverse):**
  ```sh
  npm run test:first -- --mixed --abrupt --rematch
  ```
- **Worker vs. main-thread comparison** (see [worker measurements](regions.md#measuring-the-web-worker)):
  ```sh
  npm run bench:coordinator -- --players=20 --warm=120 --rounds=4
  ```
- **Repeatable 100-player in-memory benchmark:**
  ```sh
  npm run bench:regions -- --players=100 --profile --gate
  ```
- **Zero-dependency crate race experiment** (Node 24 only):
  ```sh
  node docs/examples/area-crate.mjs
  ```

See the [region test guide](regions.md#repeat-the-tests) for the split between browser tests and in-memory simulations.

### TypeScript vs. Rust (WASM)

An experimental zero-dependency Rust/WASM zombie engine lives in [game-core/src/lib.rs](../game-core/src/lib.rs). Open the [offline performance report](benchmarks/wasm.html) in a browser to compare zombie decisions, multiplayer replays, and local WebRTC matches. The Bun numbers cover native runs only. See the [WASM experiment guide](wasm.md) for methodology and reproduction steps. Normal game builds and test suites require only Node and npm dependencies.

### Earlier multiplayer comparisons

Saved HTML reports can be opened directly in a local browser:

- **Input queue replay (~2 seconds offline, includes real TURN delivery timing):**
  ```sh
  npm run bench:queue -- --against=docs/benchmarks/replay-routed.json --gate
  ```
  Compare against `docs/benchmarks/replay-before.json` to see changes from the original queue. See [the replay guide](benchmarks.md#quick-check-for-input-changes).
- **Paired 10-player / 100-player comparison:**
  ```sh
  npm run bench:multiplayer
  npm run bench:multiplayer -- --players=10,100 --dry-run
  npm run bench:multiplayer -- --players=10,100 --against=docs/benchmarks/routed-rooms.json --gate
  ```
  On a different machine, [record a reference first](benchmarks.md#run-a-comparison). To compare live zombie decisions, see the [sharding tests](sharding.md#reproduce-the-checks).
- **Offline diff and limit checks on saved reports:**
  ```sh
  npm run bench:compare -- docs/benchmarks/areas-before.json docs/benchmarks/areas.json
  npm run bench:limits -- docs/benchmarks/areas.json --delay=120 --frame=16
  ```
- **Saved HTML reports:** [local direct](benchmarks/routed-direct.html), [public TURN](benchmarks/routed-turn.html), [two camps at 10 & 100 players](benchmarks/routed-rooms.html), [one crowd at 100 players with coordinator exits](benchmarks/routed-crowd.html), [ten-player CPU repeat](benchmarks/routed-ten.html), [100-player area repeat](benchmarks/routed-preview.html), and the [two-minute 100-copy sustained run](benchmarks/routed-sustained.html). See [benchmarks.md](benchmarks.md#results-with-shorter-updates) and the [1,000 / 1,100 participant tests](multiplayer.md#sustained-local-connections).
- **Legacy model comparisons:** Older gameplay paths are confined to [version 8 test builds](sharding.md). Compare models locally with:
  ```sh
  npm run bench:models -- --players=10 --models=owner,planner,first,areas
  ```
  No query parameter on the published game changes the authority model.

---

## Update the architecture map

The [Groma project](../groma/index.md) maps the browser game, static site, and room service. Its TypeScript scanner excludes tools, tests, and older benchmark paths. Normal builds use the reviewed static export in [assets/atlas/](../assets/atlas/); only the hosted build includes `/map` and `/atlas/` (the game and article never download the viewer until someone opens the map).

To refresh the map, install or run the [Groma.md CLI](https://groma.md/) (this release used v0.8.0; run `groma plugin install` to restore the scanner if needed):

```sh
groma scan
groma view --plain
groma view game-browser --plain
groma view claim-a-crate
```

Review new files and update descriptions, relationships, and walkthroughs with `groma edit` and `groma add`, then export and verify:

```sh
groma scan
npm run map:export
npm run build -- --hosted
npm run test:map
```

The [export script](../scripts/export-map.mjs) copies reviewed map records and themes into a clean temporary directory before running `groma export` (so game source, history, and tasks are stripped), disables polling, routes selections back to the host page for clean browser history, and compresses the viewer. [The hosted build](../scripts/atlas.mjs) expands these files under `/atlas/` and checks parity with the records. [The page at /map](../src/map/index.html) syncs navigation over iframe messages and provides full text walkthroughs inside `<noscript>`.

---

## Update share cards and the architecture article

- The **Open Graph and X previews** for the game, room invites, wave challenges, article and map use [one set of tags](../src/share.ts). Each has its own [original artwork](../assets/share/README.md). Keep captions and scores in the tags so the artwork also works in square crops. Run `npm run cards` to rebuild the five 1200 × 630 JPEGs. Bump the image version in `src/share.ts` when changing the artwork. Rebuild the article after changing its tags. Run `npm run test:share` to check the HTML without JavaScript and verify the actual image responses.
- **Architecture article:** Edit the [article manuscript](architecture-article.md) and the [illustrations/layout scripts](../scripts/article/).
  1. Run `npm run article:capture` if game art or camp scenes change. Run `node scripts/site-art.mjs` after updating the title background or article sky.
  2. Run `npm run article` to regenerate diagrams and the standalone page ([architecture-article.html](architecture-article.html)).
  3. Run `npm run cards -- --article` to refresh its share preview.
  4. Verify with `npm test` (validates examples against game rules and saved measurements) and `npm run test:article` (or `npm run test:article -- https://blockandhorde.com/architecture`; set `BROWSER=webkit` for WebKit).

---

## Cloudflare deployment

Cloudflare serves `dist/index.html`, the article at `/architecture`, the interactive map at `/map`, and five preview images from `dist/share/`. The Worker accepts WebSockets at `/signal` from the site and the configured [OpenGame origin](#opengame). It routes each connection to [one Durable Object per room](../worker/index.ts), which keeps socket identities and setup state through hibernation and runs automatic owner elections. All gameplay runs strictly in player browsers (see [regions.md](regions.md)).

The homepage, co-op invites (`/join/ABC234`) and challenges (`/beat/12`) serve distinct [Open Graph](https://ogp.me/) and X preview cards. Link previews never contact the room. Opening an invite in a browser starts the normal join flow (legacy `/#room=ABC234` links also continue to work). On browsers with native sharing, the host can use **Share** in the lobby and during a match. **Copy link** and the QR code still work. Only the public room link goes into the invitation.

After a hosted match, **Challenge friends** opens the system share sheet. When sharing is unavailable, the game copies a short message and link or lets the player select the text. Cancelling leaves the clipboard alone. The address contains only a target wave, with no identity, room or match data. Opening it sets the solo button to **Beat wave 12**, for example. Players start at wave 1 and must reach wave 13 to beat that target. The target is a friendly challenge and carries no proof of a leaderboard result.

Publish the complete `dist/` directory from `npm run build -- --hosted`. The homepage loads `home.css`, `game.css`, `silk.woff2` and a [background sized for the screen](../assets/README.md#hosted-images). The scripts `main.js` and `menu.js` share `shared.js` and `actors.webp`. Direct links to the guide and leaderboard work without downloading the full game. The hosted article loads its larger illustrations from `article/` as readers scroll. Standalone HTML exports still include their own artwork and code.

Keeping the game assets outside the hosted HTML lets preview readers fetch the complete page. [WhatsApp](https://developers.facebook.com/documentation/business-messaging/whatsapp/link-previews/) expects the full `<head>` within the first 300 KB and [Apple Messages](https://developer.apple.com/documentation/technotes/tn3156-create-rich-previews-for-messages) limits the main page to 1 MB.

**Hosting a fork:**
1. Set a unique Worker name in [cloudflare.config.ts](../cloudflare.config.ts) and replace `domains` with your own hostnames (or remove `domains` to use `workers.dev`).
2. Update the public origin in [src/share.ts](../src/share.ts) and the article links in [docs/architecture-article.md](architecture-article.md). Regenerate the standalone article with `npm run article`.
3. Create the D1 leaderboard database once and apply [migrations/0001_leaderboard.sql](../migrations/0001_leaderboard.sql) using the database ID returned by `d1 create` (the binding in [cloudflare.config.ts](../cloudflare.config.ts) selects it by name):
   ```sh
   npx cf d1 create --name block-and-horde-scores
   npx cf d1 migrations apply "$SCORES_ID" --dir migrations
   ```
4. Test locally with `npm run dev:cloud`.
5. Check the build with `npm run deploy -- --dry-run`, confirm `dist/` has no stray files, and deploy with `npm run deploy`.

**Direct-first WebRTC & TURN fallback:**
Direct play works without a TURN key using Cloudflare STUN. Pairs try a direct WebRTC connection first; if it stays closed two seconds after signaling exchange (or immediately when neither side gathers a viable candidate), the coordinator requests short-lived (2-hour) TURN credentials and retries over a relay-only channel. There is no gameplay fallback over WebSockets.

To enable TURN on a separate deployment, configure `TURN_KEY_ID` and `TURN_KEY_API_TOKEN` as **Worker secrets** (never include tokens in the client bundle). The Worker [generates temporary credentials](https://developers.cloudflare.com/realtime/turn/generate-credentials/) per negotiated pair.

Room codes allow anyone with the code to join. The Worker rate-limits connection attempts to 48 per minute per IP per Cloudflare location, and each room caps incoming message rates and sizes.

### Costs and spending limits

- **Leaderboard (D1):** The hosted leaderboard uses [Cloudflare D1](https://developers.cloudflare.com/d1/platform/pricing/), billed separately from Workers and Durable Objects spending limits. Opening the board queries up to 100 rows; a finished match submits its result once, and scores below the top-1,000 cutoff skip the insert. The 1,000-game limit caps retained rows, not total requests.
- Closing a solo game tab after wave 1 begins sends a small score summary to a temporary Durable Object. A refresh cancels the pending score. The object clears its storage after the [reconnect window](regions.md#when-a-run-counts). Co-op uses the existing room connection. Neither mode sends regular score updates to D1.
- [Static asset requests are free](https://developers.cloudflare.com/workers/platform/pricing/).
- WebSocket setup and elections use [Durable Object requests and active time](https://developers.cloudflare.com/durable-objects/platform/pricing/). Only the room owner keeps a WebSocket open during normal play; its 2-second heartbeat uses a [WebSocket auto-response](https://developers.cloudflare.com/durable-objects/api/state/#setwebsocketautoresponse) so the object stays hibernated. Guests detach after WebRTC setup.
- **TURN is billed separately:** [Cloudflare's TURN pricing](https://developers.cloudflare.com/realtime/turn/faq/) lists $0.05 per GB after the shared monthly 1,000 GB allowance. Workers and Durable Objects limits do not cap TURN usage. Monitor actual TURN traffic in Cloudflare (application payload counters exclude transport overhead and retries) and configure [Cloudflare spending limits](https://developers.cloudflare.com/billing/manage/spend-management/) before hosting publicly.

---

## OpenGame

[opengame.json](../opengame.json) builds one self-contained game at `tmp/opengame/index.html`. The website, source files, server credentials and local CLI state stay out of the upload. Solo play works offline. Co-op rooms and ranked runs use the Cloudflare service at the site address in [src/share.ts](../src/share.ts).

```sh
npm run test:opengame
opengame check . --build --json
opengame dev .
```

The browser test runs the export and a phone-sized website guest against an isolated Worker and score database. The CLI preview uses the real server address. The live server rejects local preview addresses. To check the SDK's default player name, open the local preview with `?og-dev-player=signed-in`.

Before signing in, get the creator's approval. Before **each** deploy or publish, show the build and title and wait for separate approval. An update to a live game can go live automatically after review. Use `opengame status --watch --json` to follow review and `opengame listing --json` to confirm visibility. The private preview link stays available even after a release goes public.

For a new game or fork, put the exact `data.gameOrigin` returned by OpenGame in `OPENGAME_ORIGIN` in [cloudflare.config.ts](../cloudflare.config.ts). Update the live Cloudflare service separately. This address authorizes WebSocket room connections and cross-origin score requests. Never allow the entire sandbox domain or a `null` origin. [Private previews](https://docs.opengame.io/guides/multiplayer) run at temporary addresses. Keep those addresses out of version control and logs. They have no access to the live service by default.

---

## Other static hosting and signaling protocol

`npm run build` outputs a single `dist/index.html` using `#room=` invites for ordinary static hosts, with no asset CDN or external library requests. Other hosts can build with `npm run build -- --hosted` if they also serve the `/join/` and `/beat/` handlers from [src/share.ts](../src/share.ts).

For cross-device co-op, route `/signal` to a WebSocket server running [scripts/signal.mjs](../scripts/signal.mjs) (or an equivalent service), or bake a separate signaling URL into the bundle:

```sh
SIGNAL_URL=wss://example.org/signal npm run build
```

You can also pass `STUN_URL` at build time for public address discovery. Without a signaling endpoint, static builds can still play across tabs in the same browser via `BroadcastChannel`. No session data persists across signaling restarts.

**Signaling & failover flow ([game version 40](../src/version.ts)):**

Everyone in a room must match game rules and wire formats; deploy website and signaling updates together. Existing rooms finish on their version; joining with a mismatched version prompts a refresh.

1. **Connect:** The creator opens `/signal?room=ABC234&role=host&v=38`. Guests connect with `role=join`. The service sends `ready` with a stable player number (the initial owner is P1 and later owners keep their own numbers).
2. **Negotiate:** The owner receives `hello` and sends an `offer`; each guest returns an `answer`. Direct peers can negotiate on behalf of assigned children, and bounded `restart` requests allow re-routing broken links.
3. **TURN retry (if configured):** The service supplies ICE/STUN settings upfront. After a direct answer, one `turn` request can issue temporary credentials to the pair for a relay-only retry. Game frames never touch the signaling service.
4. **Detach:** After receiving lobby state or a first view, guests send `standby` with `detach: true`. The service saves their seat and closes the WebSocket while gameplay and idle checks run over WebRTC. Guests reconnect with a private key (kept out of URLs and invites) if links fail or an election starts. The owner sends `release` when a player leaves. A fresh guest sends `readyUp` over the ordered game link when they select **Mark as ready** or **Join**. The host starts with ready players and admits later arrivals when they choose to join. Returning players with a reserved seat skip this step.
5. **Leases & elections:** The room owner heartbeats every 2 seconds. After 7.5 seconds without confirmation it loses authority to advance play or renew assignments; an unexpected WebSocket drop allows 8.5 seconds to reconnect before returning players vote automatically.
6. **Recovery:** The newly elected room owner collects surviving area reports and moves the latest verifiable copies to new area owners, or reassembles one area if too few browsers remain. See [recovery and limits](regions.md#recovery-and-limits).

Safety limits cap each room at 100 direct connections and 16 children per helper (up to 1,701 seats including the coordinator); real-world scale depends on devices, networks, and game load.

---

## Verification matrix

### Lighthouse

Install the separate audit tools once, then run the checks with a local Chrome installation. Set `CHROME` to its executable path if Chrome is outside the standard location.

```sh
npm ci --prefix test/lighthouse
npm run test:lighthouse
```

Open `tmp/lighthouse/index.html` for the scores and links to the full reports. The test uses muted headless Chrome and the local Cloudflare worker. It runs the standard mobile and desktop audits for the homepage, wave challenge, direct menu links, article, map, and active and expired room invites. The local leaderboard contains 100 sample results. The invite's first response stays out of search results. The browser continues to the game and shows the lobby.

Lighthouse snapshots check open menus and game controls. They have no page-load score. A separate timespan measures switching between menus. The command fails on a scored category below 100 or an unexpected browser error. Performance can vary with CPU load, so run this separately from other browser tests.

### Local suite

Run the full local suite:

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
npm run test:survivors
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

Check a live deployment:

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

**Notes on specific suites:**

- `npm run test:pacing` checks first-wave visual smoothness in co-op with an 8 ms RTT and 110 ms packet delay spikes every 2.2 seconds, measuring camera motion and animation separately from FPS (set `BROWSER=webkit` to test a WebKit guest).
- `npm run test:network` bundles latency, branch, migration, resilience (`--worker` targets the local Cloudflare emulator), frozen/background tabs (`test:background`), and 98-player simultaneous join bursts (`test:joins`).
- `npm run test:survivors` checks saved choices, the six sprites in solo play and what three co-op cameras draw after an appearance change or a late join.
- `npm run test:qr` decodes QR screenshots across viewport sizes and joins from a second browser session.
- `npm run test:mobile` validates touch aiming, selection blocking, held controls across waves, build lenses, grenade arcs, bazooka release, pinch blocking, two-thumb play, and rotation.
- `npm run test:cloud` creates and closes a fresh live room; add `--relay` to force real TURN traffic, `--touch` for mobile guest controls, or `BROWSER=webkit` for WebKit guests.
- `npm run bench` times pure simulation with 1,000 active zombies.
- `npm run test:browser` tests the offline bundle and a local build end to end across solo play, unlocks, ammo, building, invites, co-op, live joins/leaves, state mismatch recovery, signaling loss, restarts, touch controls, and a dense-crowd run.
