# Block & Horde

Block & Horde is a browser-first cooperative arena game for one host and one
teammate. The host browser owns gameplay state, and Cloudflare hosts the
website, coordinates room setup, and provides TURN relay credentials.

## Deploy On Cloudflare Workers

Required Cloudflare services:

- Cloudflare Workers
- Cloudflare Durable Objects
- Cloudflare Realtime TURN

Install dependencies and build the Worker package:

```bash
pnpm install
pnpm build:cloudflare
```

Configure the Worker secrets used for Cloudflare Realtime TURN:

```bash
pnpm exec wrangler secret put --cwd .output CLOUDFLARE_REALTIME_TURN_KEY_ID
pnpm exec wrangler secret put --cwd .output CLOUDFLARE_REALTIME_TURN_KEY_API_TOKEN
pnpm exec wrangler secret put --cwd .output CLOUDFLARE_REALTIME_TURN_TTL_SECONDS
```

Validate and deploy:

```bash
pnpm validate:cloudflare
pnpm deploy:cloudflare
```

The deployment path is Cloudflare Workers only. Cloudflare Pages is not used.

## Canonical Docs

- [Stack](docs/stack.md)
- [Setup and deployment](docs/setup.md)
- [Multiplayer protocol](docs/protocol.md)
