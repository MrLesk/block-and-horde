# Block & Horde Setup

The web application is a Nuxt 4 app built for Cloudflare Workers. Use Bun from
the repository root.

## Selected Package Versions

These selected versions describe the canonical local stack. Exact installed
versions for package-managed dependencies are pinned in `package.json` and
`bun.lock`; project-local components point to their source manifest.

| Package | Version | Role |
| --- | ---: | --- |
| Bun | 1.3.11 | Package manager and script runner |
| Nuxt | 4.4.2 | Web application framework |
| Vue | 3.5.33 | UI runtime |
| Vue Router | 5.0.6 | Nuxt route runtime |
| TypeScript | 6.0.3 | Type checking |
| Tailwind CSS | 4.2.4 | Utility CSS |
| @tailwindcss/vite | 4.2.4 | Tailwind CSS 4 Nuxt/Vite integration |
| Bevy runtime | `game-bevy/Cargo.toml` | Browser gameplay runtime, Lightyear integration, and canonical game-scene presentation |
| Wrangler | 4.85.0 | Cloudflare Workers build and preview tooling |

The Cloudflare Workers compatibility date is `2026-04-24`. Nuxt builds through
Nitro's `cloudflare_module` preset.

## Local Development

Run the canonical local development server:

```bash
bun run dev
```

The public local app URL is `http://127.0.0.1:8787`. The dev command starts
Nuxt with HMR on an internal local origin and exposes the app through a local
Wrangler Worker configured by `wrangler.dev.jsonc`. The Worker handles
`/api/signaling` with the same room signaling router and
`RoomSignalingDurableObject` used by the Cloudflare Worker build, then proxies
page and asset requests to Nuxt.

The internal Nuxt origin defaults to `http://127.0.0.1:3000`, and the public
Worker origin defaults to `http://127.0.0.1:8787`. Set
`BLOCK_AND_HORDE_NUXT_DEV_PORT` or `BLOCK_AND_HORDE_DEV_PORT` only when those
ports are unavailable.

## Bevy Presentation

The game route mounts the Bevy presentation path for Local Quick Play and
browser-created rooms. The runtime appends one Bevy presentation canvas, loads
committed PNG references from `/assets/game/v1`, follows the same-computer
fighters for camera framing, and destroys its canvas and Bevy presentation
state on unmount.

Run the focused Bevy presentation checks with:

```bash
bunx vitest run tests/bevy-presentation-proof.test.ts
```

## Cloudflare Workers Deployment

The application deploys as a Cloudflare Worker. Nuxt generates the Worker bundle
and Wrangler configuration in `.output/` from `nuxt.config.ts`. The generated
configuration binds static assets to the Worker, binds the `ROOM_SIGNALING`
Durable Object namespace, and applies the `v1_room_signaling` Durable Object
migration for `RoomSignalingDurableObject`.

Cloudflare Pages is not part of the deployment path.

Required Cloudflare services:

- Cloudflare Workers for the Nuxt application and HTTP/WebSocket endpoints.
- Cloudflare Durable Objects for room signaling coordination.

Workers and Durable Objects never run gameplay simulation and never relay
gameplay traffic. The host browser owns simulation state and peers exchange game
traffic over direct WebRTC DataChannels.

Deployment prerequisites:

- A Cloudflare account with Workers and Durable Objects enabled.
- Wrangler authenticated for the target account, either through the local
  Wrangler login flow or a Cloudflare API token in the environment.
- A selected Worker name, route, or custom domain for the deployed game. The
  generated Worker name is `block-and-horde`; routes and custom domains are
  attached in Cloudflare account configuration.

Build and validate the Worker deployment package:

```bash
bun run build:cloudflare
bun run validate:cloudflare
```

Deploy the Worker:

```bash
bun run deploy:cloudflare
```

Run a local Worker smoke test:

```bash
bun run smoke:worker
```

The smoke test starts the built Worker with Wrangler, verifies the public page,
the host lobby route, the signaling endpoint, and a WebSocket room-creation
request routed into the Durable Object. Room creation must return a room id and
the canonical direct WebRTC ICE configuration.

Commands that deploy or validate deployed network behavior require an
authenticated Cloudflare account with the required services. The local checks in
this repository verify the generated Worker configuration, Wrangler command
shape, HTTP/WebSocket routes, Durable Object room path, and direct WebRTC room
flow.

## Room Signaling

Room signaling uses a Cloudflare Durable Object namespace named
`ROOM_SIGNALING`. Each room id maps to one `RoomSignalingDurableObject`
instance. Hosts open a WebSocket to `/api/signaling?intent=create` to create a
room. Guests open a WebSocket to `/api/signaling?intent=join&roomId=<roomId>` to
join an existing room. The first WebSocket message must use the canonical
`docs/protocol.md` signaling envelope.

Signaling Durable Objects use Cloudflare's WebSocket hibernation API. Socket
attachments hold peer identity for reconstruction after hibernation, and Durable
Object storage holds only short-lived room metadata.

Accepted host and guest peers receive an `iceServers` entry for
`stun:stun.cloudflare.com:3478`. Browsers use STUN to discover public candidates
and attempt a direct WebRTC connection. No TURN server or gameplay relay is
configured. LAN, local, and online rooms use the same signaling and WebRTC code
path.

## Multi-client Validation

The multi-client harness launches two isolated Chrome browser contexts against a
local dev server or deployed app URL. It validates the host lobby route, room
creation, invite join, signaling, WebRTC DataChannel connection, guest ready
state, match-start state, Bevy Lightyear binary state traffic, and running host
and guest render loops. After the arena starts, it also drives sustained guest
movement and firing to prove the guest-controlled fighter moves while binary
state traffic continues. It then restarts the room back to the lobby, starts a
second match in the same room, and verifies a guest can leave the restarted
lobby without closing the host room.

Run the harness against an already running app:

```bash
bun run validate:multi-client -- --url http://127.0.0.1:8787
```

If `--url` is omitted, the harness starts the canonical local development server
with `bun run dev` and uses `http://127.0.0.1:8787`.

Run the latency profile:

```bash
bun run validate:multi-client:latency
```

That command uses the same browser room flow with harness-only DataChannel
impairment: 110 ms one-way delay, up to 45 ms jitter in either direction, and
2% random loss on the unreliable `bh-state-v1` state channel. The reliable
control channel is delayed and jittered but not dropped. The lower-level script
also accepts `--network-profile wifi`, `--network-profile wan`,
`--network-profile rough`, and explicit `--network-latency-ms`,
`--network-jitter-ms`, `--network-state-loss-percent`, and `--network-seed`
overrides.

The harness uses Chrome DevTools Protocol directly and does not run as part of
`bun run test` or `bun run validate`. Browser validation is intentionally
separate because it starts Chrome, depends on WebRTC timing, and requires a
local dev server or deployed app.

## Room Scale Validation

The room scale harness runs host and guest room clients in-process with fake
signaling and fake peer connections, but uses the real Bevy Lightyear gameplay
sessions and binary room transport. It creates many online fighters, starts a
match, sends input from every guest, verifies every fighter reaches the host,
and requires each guest state channel to receive binary gameplay traffic.

Run the stable scale target:

```bash
bun run validate:room-scale
```

The default target is 100 online fighters with a 100 ms maximum host-step
budget. Use `BLOCK_AND_HORDE_ROOM_SCALE_GUESTS` to probe other counts:

```bash
BLOCK_AND_HORDE_ROOM_SCALE_GUESTS=120 bun run validate:room-scale
```

The harness uses fake signaling and fake peer connections with asynchronous
DataChannel delivery, plus the real Bevy Lightyear gameplay sessions and binary
room transport. Failing scale runs print the fighter count, tick count, maximum
host-step duration, and average host-step duration so the current ceiling is
visible. Real browser sessions still depend on the host machine and network.

Set `CHROME_PATH` or pass `--chrome` if Chrome is not installed in a standard
location:

```bash
CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" bun run validate:multi-client -- --url http://127.0.0.1:8787
```

Chrome normally hides local host ICE candidates behind mDNS names and can
throttle backgrounded tabs. The harness launches Chrome with local-validation
flags so two browser contexts can resolve host candidates and keep both arenas
advancing during the smoke. These are harness-only browser launch flags; the
application does not add an alternate network path or fallback mode for local
testing.

The harness reports failures by stage:

| Stage | Meaning |
| --- | --- |
| `routing` | The public, host lobby, invite, or game route did not load or render the expected page. |
| `signaling` | The host did not create an invite or the guest could not join through the room WebSocket. |
| `peer-connection` | Signaling succeeded, but the WebRTC DataChannels did not reach the connected lobby state. |
| `gameplay-startup` | The lobby connected, but match start, the game route mount, Bevy Lightyear binary state traffic, render-loop progress, sustained guest movement/firing responsiveness, restart-to-lobby, second start, or guest leave did not complete. |

During the sustained movement check, each arena must render at least 10 sampled
frames per second with no sampled render-frame gap above 300 ms, and the guest
fighter must move at least 0.35 world units while input is held. These thresholds
are local smoke-test gates for catching stalls and severe lag, not final product
performance budgets. Passing runs print host and guest sampled frame rate, guest
movement distance, binary state packet count, and delivered/dropped/delayed
message totals for the active network profile.

Limitations:

- Local automation uses the host machine's Chrome, certificate trust, firewall,
  and network permissions. Browser, OS, VPN, and firewall policies can block
  direct WebRTC candidates or the local dev server.
- Deployed online play still uses direct WebRTC. Some network pairs cannot
  establish a direct browser-to-browser connection. The joining player receives
  the canonical unsupported-network message and may retry, change networks,
  disable a VPN, or play on the same Wi-Fi as the host.

Manual LAN smoke:

1. Start `bun run dev`.
2. Open `/lobby/host` on the host machine and copy the invite link.
3. From a second browser profile or another device on the same LAN, open the
   invite link using the host machine's reachable LAN address.
4. Choose an input in the guest browser, confirm the guest appears in the room
   roster, and start the match.
5. Move or fire briefly from the guest browser and confirm both arenas keep
   updating without console errors.

Manual online smoke:

1. Deploy the Worker.
2. Open `/lobby/host` from one browser profile and share the generated invite
   link with a browser on a different network.
3. Choose an input in the guest browser, confirm the guest appears in the room
   roster, and start the match.
4. Move or fire briefly from the guest browser and confirm both arenas keep
   updating without console errors.
5. Confirm developer tools show a valid selected WebRTC candidate pair.
6. Close the host tab and confirm the guest sees the room-ended state in plain
   player-facing language.

## Commands

Install dependencies:

```bash
bun install
```

Run local development:

```bash
bun run dev
```

Run validation:

```bash
bun run lint
bun run typecheck
bun run test
bun run validate:multi-client -- --url http://127.0.0.1:8787
bun run validate:cloudflare
bun run smoke:worker
```

Run the full local validation chain:

```bash
bun run validate
```
