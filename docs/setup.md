# Block & Horde Setup

Block & Horde is a Nuxt 4 browser application built for Cloudflare Workers.
Bun runs project scripts and the game crate compiles to
`wasm32-unknown-unknown`.

## Selected Versions

| Package | Version |
| --- | ---: |
| Node.js | >=22.12.0 |
| Bun | 1.3.11 |
| Rust | >=1.89 |
| Nuxt | 4.4.2 |
| Vue | 3.5.33 |
| Vue Router | 5.0.6 |
| TypeScript | 6.0.3 |
| Tailwind CSS | 4.2.4 |
| Bevy | 0.18.0 |
| Lightyear | 0.26.4 |
| wasm-bindgen Rust crate | 0.2.121 |
| Wrangler | 4.105.0 |

The Cloudflare compatibility date is `2026-04-24`. Nuxt generates static
output. The root `wrangler.jsonc` owns the Worker, static assets, Durable Object
binding, and SQLite migration.

## Install

```bash
bun install
rustup target add wasm32-unknown-unknown
```

## Local Development

```bash
bun run dev
```

The command runs Nuxt with HMR on an internal origin and exposes it through a
local Wrangler Worker at `http://127.0.0.1:8787`. The internal Nuxt origin
defaults to `http://127.0.0.1:3000`.

Use `BLOCK_AND_HORDE_DEV_PORT` or `BLOCK_AND_HORDE_NUXT_DEV_PORT` to change
those ports. `/api/signaling` runs the same hibernating room coordination used
by the deployed Worker.

## Cloudflare Package

Build the package:

```bash
bun run build:cloudflare
```

Nuxt writes the static browser shell under `.output/public`. Wrangler bundles
`server/cloudflare/worker.ts` and binds that output as static assets with
single-page-application route fallback. Only `/api/signaling` runs Worker code
before static asset lookup.

Validate the generated configuration and deployment bundle:

```bash
bun run validate:cloudflare
```

This runs the build, verifies static-asset routing and the signaling-only Worker
route, and executes `wrangler deploy --dry-run`.

Run the generated Worker locally:

```bash
bun run smoke:worker
bun run smoke:online
bun run smoke:scale
```

The smoke covers `/`, `/game`, `/lobby/host`, `/invite/[roomCode]`, generated
Nuxt/game assets, static Worker bypass, and a real create/join/SDP signaling
exchange.

The online smoke opens isolated host and guest browsers against the local
Worker, establishes the direct room, and verifies binary guest input,
host-authored state, pause, results, restart, and guest departure.

The scale smoke opens one host and seven guests in isolated Chromium contexts.
Every browser must establish its own direct channel pair and present all eight
host-authored fighters.

Deploy after authenticating Wrangler for the target Cloudflare account:

```bash
bun run deploy:cloudflare
```

The deployed signaling room is the hibernating SQLite Durable Object defined in
[protocol.md](protocol.md). Cloudflare hosts static assets and signaling only;
it never simulates or relays gameplay.

### Workers Free Boundaries

The generated package is checked against the current Workers Free static limits:

| Resource | Validated boundary |
| --- | ---: |
| Worker requests | 100,000 per day |
| Worker bundle | 3 MB |
| Static asset files | 20,000 per version |
| Individual static asset | 25 MiB |
| SQLite Durable Object requests | 100,000 per day |
| SQLite rows written | 100,000 per day |
| SQLite stored data | 5 GB total |

Static asset requests are free and unlimited and do not invoke the Worker. An
idle room uses the WebSocket Hibernation API, has no active timer or outbound
connection, and incurs no idle duration work. Incoming signaling messages count
toward Durable Object request usage at Cloudflare's 20-to-1 WebSocket message
billing ratio; outgoing WebSocket messages are not counted as requests. The
room keeps signaling idle after direct channels open, so gameplay duration and
packet rate do not consume those limits.

These values come from Cloudflare's current
[Workers limits](https://developers.cloudflare.com/workers/platform/limits/),
[static asset billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/),
and [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/).

## Game Crate

The single Rust crate lives in `game-bevy/`.

```bash
bun run check:game
bun run test:game
bun run build:game
```

`build:game` produces the release WASM artifact under the ignored Cargo target
directory. Generated JavaScript or TypeScript bridge files are not committed.

## Validation

```bash
bun run validate
```

The command runs lint, strict typecheck, Rust checks and tests, application
tests, the WASM build, Cloudflare dry-run, Worker smoke, direct multi-browser
play, Rust formatting, and the diff whitespace check.
