---
id: TASK-103
title: Fix online camera local ownership
status: Done
assignee:
  - Codex
created_date: '2026-06-02 05:51'
updated_date: '2026-06-02 06:07'
labels:
  - runtime
  - camera
  - multiplayer
dependencies: []
documentation:
  - docs/gameplay.md
modified_files:
  - app/components/game/runtime/OnlineHostRuntimeShell.vue
  - app/components/game/runtime/OnlineGuestRuntimeShell.vue
  - app/game/runtime/index.ts
  - app/game/runtime/local-playable-match.ts
  - docs/gameplay.md
  - tests/game-local-playable.test.ts
  - tests/game-runtime.test.ts
priority: high
ordinal: 115000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Runtime camera framing should only consider fighters controlled from the current computer/browser context. Host views should follow host-computer fighters only. Guest views should follow the guest fighter controlled by that browser context, not host-computer fighters or other remote guests.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Host camera framing follows host-computer fighters only and ignores online guest fighters for camera target and zoom calculations.
- [x] #2 Guest camera framing follows the fighter controlled by that guest context and ignores host-computer fighters and other remote guests.
- [x] #3 Runtime input-camera calculations use the same local fighter subset as the rendered camera so pointer movement and aiming stay aligned.
- [x] #4 Focused tests cover host and guest camera subject selection.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend the existing local camera helper surface in `app/game/runtime/local-playable-match.ts` so camera target and subject calculations can be limited to a provided same-computer player id list while preserving existing local-only behavior.
2. Update `OnlineHostRuntimeShell.vue` rendering and input-camera construction to use only `props.localPlayers` as camera subjects.
3. Update `OnlineGuestRuntimeShell.vue` rendering and input-camera construction to use only the current guest `peer.playerId` as the camera subject.
4. Add focused tests that inspect the host/guest runtime wiring and helper behavior so remote players cannot enter camera target or zoom calculations.
5. Run targeted runtime tests, then typecheck/lint/full tests/format before committing and pushing this task separately.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented camera subject filtering through the existing local co-op camera helper surface. Online host rendering and pointer input camera now use host-computer fighter ids only. Online guest rendering and pointer input camera now use the guest fighter id only. Validation passed: targeted Vitest runtime/local-playable tests, typecheck, lint, full test suite, and format check.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Summary:
- Added local camera subject filtering so camera target and zoom calculations can be scoped to a specific same-computer player id set while preserving existing local-only behavior.
- Updated online host rendering and input-camera construction to frame host-computer fighters only.
- Updated online guest rendering and input-camera construction to frame the current guest fighter only.
- Documented invite-match camera behavior in gameplay docs.

Validation:
- `bunx vitest run tests/game-local-playable.test.ts tests/game-runtime.test.ts`
- `bun run typecheck`
- `bun run lint`
- `bun run test`
- `bun run format:check`
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Whitespace/diff check passes or limitation documented
- [x] #6 Task final summary captures changes and verification
<!-- DOD:END -->
