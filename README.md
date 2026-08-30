# Block & Horde

This repository deploys Block & Horde as a static Nuxt browser game with a
small Cloudflare signaling control plane. The host browser owns gameplay;
Cloudflare serves the site and coordinates direct room connections without
simulating or relaying a match.

## Requirements

- Node.js `>=22.12.0`
- Bun `>=1.3.11`
- Rust `>=1.89`
- Rust target `wasm32-unknown-unknown`
- `wasm-bindgen-cli` 0.2.121
- A Cloudflare account with Workers access
- Wrangler authenticated for that account

Wrangler is installed through the project dependencies and runs through Bun.

## Install

```bash
bun install
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.121 --locked
bun x wrangler login
```

## Run Locally

```bash
bun run dev
```

The public local URL is `http://127.0.0.1:8787`. It serves Nuxt HMR through a
local Wrangler proxy and runs the same SQLite Durable Object signaling room as
the deployed Worker.

## Validate

```bash
bun run validate
```

Validation covers lint, strict browser and Worker typechecks, Rust and
application tests, Durable Object eviction/alarm tests, the WASM build, a
deployment dry-run, static-route bypass, real WebSocket signaling, rendered
browser play, formatting, and diff whitespace.

The browser gate includes a real direct host-and-guest room with movement,
pause, results, restart, and disconnect coverage; an eight-client Chromium room;
and a one-hundred-fighter synthetic transport fixture. The package checks
Workers Free asset limits and proves that normal pages never invoke Worker code.

## Deploy To Cloudflare Workers

Build and inspect the generated package:

```bash
bun run build:cloudflare
bun run validate:cloudflare
```

Deploy after Wrangler is authenticated:

```bash
bun run deploy:cloudflare
```

The deployment serves generated Nuxt and game assets with single-page-
application route fallback. Only `/api/signaling` invokes Worker code before
static asset lookup. Every room maps to one hibernating SQLite Durable Object;
SDP and ICE are relayed transiently and gameplay never enters Cloudflare.

Cloudflare Pages is not used.

## Connectivity

Online rooms use Cloudflare's public STUN endpoint to discover a direct browser
connection. There is no TURN service or gameplay relay to configure or pay for.
Networks that block direct browser connections receive the in-game connection
problem screen and can retry with a fresh connection or use another network.
Local play remains available after the site and game assets have loaded.

Static assets are free and unlimited on Workers. Room signaling uses the
Workers Free SQLite Durable Object allowance and hibernates while idle. Current
package limits and request/storage boundaries are recorded in
[the setup guide](docs/setup.md#workers-free-boundaries).

## Documentation

- [Product manifesto](MANIFESTO.md)
- [Business requirements](docs/business-requirements.md)
- [Setup and deployment](docs/setup.md)
- [Stack and architecture](docs/stack.md)
- [Multiplayer protocol](docs/protocol.md)
- [Gameplay rules](docs/gameplay.md)
- [Simulation boundary](docs/simulation.md)
- [Visual language](docs/visual-language.md)

Contributor setup and validation commands live in
[DEVELOPMENT.md](DEVELOPMENT.md).
