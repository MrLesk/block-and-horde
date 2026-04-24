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
