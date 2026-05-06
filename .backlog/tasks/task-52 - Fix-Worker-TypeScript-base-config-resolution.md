---
id: TASK-52
title: Fix Worker TypeScript base config resolution
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-05 21:16'
updated_date: '2026-05-05 21:21'
labels:
  - tooling
  - nuxt
  - typescript
dependencies: []
documentation:
  - tsconfig.json
  - package.json
  - nuxt.config.ts
modified_files:
  - wrangler.dev.jsonc
  - tsconfig.worker.json
  - package.json
  - bun.lock
  - tests/bootstrap.test.ts
  - .backlog/tasks/task-52 - Fix-Worker-TypeScript-base-config-resolution.md
priority: medium
ordinal: 20000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Fix the Worker/dev TypeScript configuration error where tooling reports `Cannot find base config file "./.nuxt/tsconfig.json"` from the root `tsconfig.json`. Keep the fix aligned with Nuxt-generated config behavior and avoid committing generated `.nuxt` artifacts.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The Worker/dev tooling no longer reports a missing `./.nuxt/tsconfig.json` base config from the root `tsconfig.json`.
- [x] #2 The root TypeScript configuration remains compatible with Nuxt type generation and local typecheck.
- [x] #3 No generated `.nuxt` files are committed as source.
- [x] #4 Local validation passes for the affected config path, plus lint/typecheck/tests as appropriate.
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Added a dedicated local Worker TypeScript config at `tsconfig.worker.json` and pointed `wrangler.dev.jsonc` to it with Wrangler's `tsconfig` option so local Worker bundling no longer reads the root Nuxt `tsconfig.json`.

Added `@cloudflare/workers-types@4.20260424.1` so the Worker config has stable Cloudflare runtime globals when checked directly.

Updated bootstrap tests to assert the local Worker config uses the dedicated tsconfig and that the Worker tsconfig does not extend the generated `.nuxt` config.

Verified the reported failure mode by temporarily moving `.nuxt` aside and starting `wrangler dev` directly on port 8798. Wrangler reached `Ready on http://127.0.0.1:8798` and did not emit `Cannot find base config file "./.nuxt/tsconfig.json"`. Log saved at `tmp/task52-wrangler-dev.log`.

Validation passed: `bun x tsc -p tsconfig.worker.json --noEmit`, `bun test tests/bootstrap.test.ts`, `bun run lint`, `bun run typecheck`, `bun run test`, and `git diff --check`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Fixed the local Worker TypeScript config resolution by adding `tsconfig.worker.json` and configuring `wrangler.dev.jsonc` to use it instead of falling back to the root Nuxt `tsconfig.json`, which extends generated `.nuxt/tsconfig.json`. Added Cloudflare Workers runtime types for direct Worker config checks and bootstrap coverage for the new config boundary. Verified the reported `.nuxt`-missing failure mode by temporarily moving `.nuxt` away and starting Wrangler successfully without the base-config error. Validation passed: Worker tsc, targeted bootstrap test, lint, typecheck, full test suite, and whitespace check.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
