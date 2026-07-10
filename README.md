# Block & Horde

This repository deploys a static Nuxt browser shell for Block & Horde to
Cloudflare Workers. The shell serves the home page and route entry points for
local play, hosting, and invites. Gameplay and room coordination are not
operational: `/api/signaling` returns `503` with the
`signaling-unavailable` outcome, and the generated Worker has no Durable Object
binding.

## Requirements

- Node.js `>=22.12.0`
- Bun `>=1.3.11`
- Rust `>=1.89`
- Rust target `wasm32-unknown-unknown`
- `wasm-bindgen-cli` `0.2.121`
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

The public local URL is `http://127.0.0.1:8787`. It serves the Nuxt shell through
a local Wrangler Worker proxy. The routes `/`, `/game`, `/lobby/host`, and
`/invite/<roomCode>` load the browser shell. `/api/signaling` reports that room
signaling is unavailable.

## Validate

```bash
bun run validate
```

Validation covers lint, strict typecheck, the Rust checks and tests, the WASM
build, application tests, Cloudflare configuration, a deployment dry-run,
static route and Nuxt client-asset delivery, the signaling response, Rust
formatting, and diff whitespace.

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

The deployment serves static assets with single-page-application route fallback.
Only `/api/signaling` invokes Worker code before static asset lookup, and that
endpoint returns the unavailable response. The deployment does not provide a
playable local match or online multiplayer room.

Cloudflare Pages is not used.

## Documentation

- [Product manifesto](MANIFESTO.md)
- [Setup and deployment](docs/setup.md)
- [Stack and architecture](docs/stack.md)
- [Multiplayer protocol](docs/protocol.md)
- [Gameplay rules](docs/gameplay.md)
- [Simulation boundary](docs/simulation.md)
- [Visual language](docs/visual-language.md)

Contributor setup and validation commands live in
[DEVELOPMENT.md](DEVELOPMENT.md).
