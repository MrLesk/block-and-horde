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
wrangler secret put CLOUDFLARE_REALTIME_TURN_KEY_ID
wrangler secret put CLOUDFLARE_REALTIME_TURN_KEY_API_TOKEN
wrangler secret put CLOUDFLARE_REALTIME_TURN_TTL_SECONDS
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
pnpm validate:cloudflare
```

Run the full local validation chain:

```bash
pnpm validate
```
