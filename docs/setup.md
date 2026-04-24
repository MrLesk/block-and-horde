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
