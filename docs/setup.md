# Block & Horde Setup

The web application is a Nuxt 4 app built for Cloudflare Workers. Use pnpm from
the repository root.

## Selected Package Versions

These versions are selected for the current bootstrap and pinned in
`package.json` and `pnpm-lock.yaml`.

| Package | Version | Role |
| --- | ---: | --- |
| Nuxt | 4.4.2 | Web application framework |
| Vue | 3.5.33 | UI runtime |
| Vue Router | 5.0.6 | Nuxt route runtime |
| TypeScript | 6.0.3 | Type checking |
| Tailwind CSS | 4.2.4 | Utility CSS |
| @tailwindcss/vite | 4.2.4 | Tailwind CSS 4 Nuxt/Vite integration |
| PixiJS | 8.18.1 | Future 2D renderer |
| Rapier 2D | 0.19.3 | Future gameplay physics |
| Wrangler | 4.85.0 | Cloudflare Workers build and preview tooling |

The Cloudflare Workers compatibility date is `2026-04-24`. Nuxt builds through
Nitro's `cloudflare_module` preset.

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
- Cloudflare Realtime TURN for WebRTC relay credentials.

Workers and Durable Objects never run gameplay simulation. The host browser owns
simulation state. Cloudflare Realtime TURN is Cloudflare-managed relay
infrastructure and is not self-hosted inside Workers.

Deployment prerequisites:

- A Cloudflare account with Workers, Durable Objects, and Realtime TURN enabled.
- Wrangler authenticated for the target account, either through the local
  Wrangler login flow or a Cloudflare API token in the environment.
- A Cloudflare Realtime TURN key id and API token that can generate short-lived
  ICE server credentials for that key.
- A selected Worker name, route, or custom domain for the deployed game. The
  generated Worker name is `block-and-horde`; routes and custom domains are
  attached in Cloudflare account configuration.

Build and validate the Worker deployment package:

```bash
pnpm build:cloudflare
pnpm validate:cloudflare
```

Deploy the Worker:

```bash
pnpm deploy:cloudflare
```

Set Worker secrets after a Cloudflare build so Wrangler can use the generated
Worker configuration:

```bash
pnpm build:cloudflare
pnpm exec wrangler secret put --cwd .output CLOUDFLARE_REALTIME_TURN_KEY_ID
pnpm exec wrangler secret put --cwd .output CLOUDFLARE_REALTIME_TURN_KEY_API_TOKEN
pnpm exec wrangler secret put --cwd .output CLOUDFLARE_REALTIME_TURN_TTL_SECONDS
```

Run a local Worker smoke test:

```bash
pnpm smoke:worker
```

The smoke test starts the built Worker with Wrangler, verifies the public page,
the host lobby route, the signaling endpoint, and a WebSocket room-creation
request routed into the Durable Object. When real Cloudflare Realtime TURN
secrets are exported in the shell, room creation must return a room id. Without
real secrets, the smoke test injects structurally valid placeholder TURN values
and expects the Durable Object room-creation request to fail with the canonical
operator configuration error after it reaches TURN credential generation.

Commands that deploy, write Worker secrets, or validate real relay behavior
require an authenticated Cloudflare account with those services and secrets. The
local checks in this repository verify the generated Worker configuration,
Wrangler command shape, HTTP/WebSocket routes, Durable Object room path, and the
operator configuration error produced by placeholder TURN values.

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

## Cloudflare Realtime TURN

Room signaling requires Cloudflare Realtime TURN credentials in the Worker
environment. The Worker uses these server-side values to generate short-lived
browser-safe `RTCIceServer` entries for each accepted room peer:

| Variable | Purpose |
| --- | --- |
| `CLOUDFLARE_REALTIME_TURN_KEY_ID` | Cloudflare Realtime TURN key id used by the Worker when generating client credentials. |
| `CLOUDFLARE_REALTIME_TURN_KEY_API_TOKEN` | Cloudflare API token authorized to generate credentials for the TURN key. |
| `CLOUDFLARE_REALTIME_TURN_TTL_SECONDS` | Positive integer TTL for generated TURN credentials, capped at `172800` seconds or 48 hours. Use the shortest value that still covers expected room duration. |

Set these values as Worker secrets for deployed environments:

```bash
pnpm exec wrangler secret put --cwd .output CLOUDFLARE_REALTIME_TURN_KEY_ID
pnpm exec wrangler secret put --cwd .output CLOUDFLARE_REALTIME_TURN_KEY_API_TOKEN
pnpm exec wrangler secret put --cwd .output CLOUDFLARE_REALTIME_TURN_TTL_SECONDS
```

For local Worker preview, place the same names in an uncommitted `.dev.vars`
file before running `pnpm preview:cloudflare`.

The Worker calls Cloudflare Realtime TURN's
`generate-ice-servers` endpoint and passes only returned STUN/TURN URLs plus
short-lived TURN username and credential values to browsers. Long-term TURN key
ids and API tokens remain server-side. If these variables are missing, invalid,
larger than Cloudflare's 48-hour TTL limit, or rejected by Cloudflare, room
signaling fails as a deployment configuration error.

Browsers receive `iceServers` and `iceConfigExpiresAt` when creating or joining
a room. While the room signaling socket remains connected, each peer requests a
refresh before expiration and applies the new `iceServers` to active peer
connections with `RTCPeerConnection.setConfiguration()`. If credentials expire
before a valid refresh is applied, the player sees a plain room connection
failure.

Manual restrictive-network validation:

1. Configure the TURN variables above in a Cloudflare Worker preview or deployed
   environment.
2. Host a room in one browser profile and join the invite from a second profile
   on a network that blocks direct peer-to-peer connectivity, or by using
   browser/network tooling that prevents host and server-reflexive candidate
   success.
3. Confirm the guest reaches the lobby, the host sees Player 2 joined, ready
   state changes propagate, and starting the match reaches both browsers.
4. Confirm browser developer tools show relay candidates selected for the peer
   connection and that player-facing error copy stays plain if the connection
   cannot be established.

## Multi-client Validation

The multi-client harness launches two isolated Chrome browser contexts against a
local Worker preview or deployed app URL. It validates the host lobby route,
room creation, invite join, signaling, WebRTC DataChannel connection, guest
ready state, match-start state, and the game route mount.

Run the harness against an already running app:

```bash
pnpm validate:multi-client -- --url http://127.0.0.1:8787
```

If `--url` is omitted, the harness starts the canonical local Worker preview
with `pnpm preview:cloudflare` and uses `http://127.0.0.1:8787`.

The harness uses Chrome DevTools Protocol directly and does not run as part of
`pnpm test` or `pnpm validate`. Browser validation is intentionally separate
because it starts Chrome, depends on WebRTC timing, and requires a Worker
preview or deployed app with valid Cloudflare Realtime TURN configuration.

Set `CHROME_PATH` or pass `--chrome` if Chrome is not installed in a standard
location:

```bash
CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" pnpm validate:multi-client -- --url http://127.0.0.1:8787
```

Chrome normally hides local host ICE candidates behind mDNS names. The harness
launches Chrome with `--disable-features=WebRtcHideLocalIpsWithMdns` so two
local browser contexts can resolve host candidates during local validation. This
is a harness-only browser launch flag; the application does not add an alternate
network path or fallback mode for local testing.

The harness reports failures by stage:

| Stage | Meaning |
| --- | --- |
| `routing` | The public, host lobby, invite, or game route did not load or render the expected page. |
| `signaling` | The host did not create an invite or the guest could not join through the room WebSocket. Missing or invalid TURN Worker configuration appears here. |
| `peer-connection` | Signaling succeeded, but the WebRTC DataChannels did not reach the connected or ready lobby state. |
| `gameplay-startup` | The lobby connected, but match start or the game route mount did not complete. |

Limitations:

- The Worker must have valid Cloudflare Realtime TURN variables. The harness
  does not provide fake ICE configuration or change application behavior when
  TURN credentials are missing.
- Local automation uses the host machine's Chrome, certificate trust, firewall,
  and network permissions. Browser, OS, VPN, and firewall policies can block
  local WebRTC candidates or the local Worker preview.
- Full relay behavior requires a deployed or preview Worker with real
  Cloudflare Realtime TURN credentials and a network path that exercises relay
  candidates.

Manual LAN smoke:

1. Configure TURN variables for the local Worker preview.
2. Start `pnpm preview:cloudflare`.
3. Open `/lobby/host` on the host machine and copy the invite link.
4. From a second browser profile or another device on the same LAN, open the
   invite link using the host machine's reachable LAN address.
5. Confirm the guest reaches player 2, can ready up, the host sees player 2
   ready, and starting the match moves both browsers to the arena entry state.
6. Open the arena from both browsers and confirm the game route mounts without
   console errors.

Manual online smoke:

1. Deploy or preview the Worker with the TURN variables configured.
2. Open `/lobby/host` from one browser profile and share the generated invite
   link with a browser on a different network.
3. Confirm the guest joins as player 2, ready state propagates to the host, and
   starting the match moves both browsers to the arena entry state.
4. Confirm developer tools show a valid selected WebRTC candidate pair. In a
   restrictive-network test, confirm relay candidates are used.
5. Close the host tab and confirm the guest sees the room-ended state in plain
   player-facing language.

## Commands

Install dependencies:

```bash
pnpm install
```

Run local development:

```bash
pnpm dev
```

Run validation:

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm validate:multi-client -- --url http://127.0.0.1:8787
pnpm validate:cloudflare
pnpm smoke:worker
```

Run the full local validation chain:

```bash
pnpm validate
```
